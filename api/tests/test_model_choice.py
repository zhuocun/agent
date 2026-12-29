"""Choosing a model and an effort by id, beside the older tier ids."""

from __future__ import annotations

import asyncio
import base64
import json
from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from openai.resources.chat.completions import AsyncCompletions
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.db.models import Conversation, Message, Preferences, Project, UsageRollup
from app.db.repositories import usage as usage_repo
from app.errors import AppError, ErrorEnvelope
from app.providers.anthropic import AnthropicProvider
from app.providers.deepseek_schedule import next_price_change
from app.providers.fake import FakeProvider
from app.providers.openai import OpenAIProvider
from app.providers.pricing import set_pricing_clock
from app.providers.protocol import (
    AnswerDelta,
    Complete,
    CompleteResult,
    ToolCall,
    UsageUpdate,
)
from app.providers.tiers import TIER_BINDINGS
from app.routes import conversations as conversations_route
from app.streaming.turn_money import TurnMoney
from app.streaming.turn_reducer import TurnState
from tests.conftest import sign_in

FLASH = "deepseek-flash"
PRO = "deepseek-v4-pro"
SONNET = "claude-sonnet-4-6"


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Every streamed provider call: the model and the effort knobs it got."""
    recorded: list[dict[str, Any]] = []
    original = FakeProvider.stream

    def _stream(self: FakeProvider, **kwargs: Any) -> Any:
        recorded.append(
            {
                "model": kwargs["model_id"],
                "thinking": kwargs.get("thinking"),
                "effort": kwargs.get("reasoning_effort"),
                "text": kwargs.get("user_text", ""),
            }
        )
        return original(self, **kwargs)

    monkeypatch.setattr(FakeProvider, "stream", _stream)
    return recorded


@pytest.fixture
def deepseek_calls(
    monkeypatch: pytest.MonkeyPatch, env: Any
) -> list[dict[str, Any]]:
    """The production backend with the DeepSeek adapter replaced; no network."""
    recorded: list[dict[str, Any]] = []

    async def _stream(self: OpenAIProvider, **kwargs: Any) -> Any:
        text = kwargs["user_text"]
        recorded.append(
            {
                "model": kwargs["model_id"],
                "thinking": kwargs.get("thinking"),
                "effort": kwargs.get("reasoning_effort"),
                "text": text,
            }
        )
        yield AnswerDelta(
            text="alpha question\nbeta question"
            if "planner for a deep-research run" in text
            else "An answer."
        )
        usage = UsageUpdate(input_tokens=10, output_tokens=5)
        yield usage
        yield Complete(usage=usage)

    async def _complete(self: OpenAIProvider, **_kwargs: Any) -> CompleteResult:
        return CompleteResult(text="A title", usage=UsageUpdate())

    monkeypatch.setattr(OpenAIProvider, "stream", _stream)
    monkeypatch.setattr(OpenAIProvider, "complete", _complete)
    env(PROVIDER_BACKEND="deepseek", DEEPSEEK_API_KEY="test-key")
    return recorded


@pytest.fixture
def env(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    """Set env vars for this test's settings."""

    def _set(**values: str) -> None:
        for key, value in values.items():
            monkeypatch.setenv(key, value)
        get_settings.cache_clear()

    yield _set
    get_settings.cache_clear()


def _frames(text: str) -> list[tuple[str, dict[str, Any]]]:
    frames = []
    for chunk in text.replace("\r\n", "\n").split("\n\n"):
        lines = chunk.splitlines()
        names = [line[6:].strip() for line in lines if line.startswith("event:")]
        data = "".join(line[5:].strip() for line in lines if line.startswith("data:"))
        if names and data:
            frames.append((names[0], json.loads(data)))
    return frames


async def _create(client: AsyncClient, **body: Any) -> dict[str, Any]:
    response = await client.post("/api/conversations", json=body)
    assert response.status_code == 201, response.text
    return response.json()


async def _post(client: AsyncClient, chat_id: str, **body: Any) -> Any:
    body.setdefault("clientMessageId", str(uuid4()))
    body.setdefault("text", "hello")
    return await client.post(f"/api/conversations/{chat_id}/messages", json=body)


async def _send(client: AsyncClient, chat_id: str, **body: Any) -> dict[str, Any]:
    """Send a turn and return the last frame's payload by event name."""
    response = await _post(client, chat_id, **body)
    assert response.status_code == 200, response.text
    return dict(_frames(response.text))


async def _attribution(client: AsyncClient, chat_id: str, **body: Any) -> dict[str, Any]:
    await _send(client, chat_id, **body)
    chat = (await client.get(f"/api/conversations/{chat_id}")).json()
    return chat["messages"][-1]["attribution"]


async def _preferences(client: AsyncClient) -> dict[str, Any]:
    """The preferences object and the model defaults beside it, as one view."""
    boot = (await client.get("/api/bootstrap")).json()
    return {**boot["preferences"], **boot["modelDefaults"]}


async def _save_preferences(client: AsyncClient, **changes: Any) -> Any:
    """A full save as today's web app makes it: all it read, plus the changes."""
    body = {**(await client.get("/api/bootstrap")).json()["preferences"], **changes}
    body.pop("updatedAt")
    return await client.put("/api/preferences", json=body)


async def _add_key(client: AsyncClient, provider: str) -> None:
    response = await client.put(
        "/api/account/byok",
        json={"provider": provider, "apiKey": f"sk-{provider}-fake-12345678"},
    )
    assert response.status_code == 200, response.text


async def test_a_tier_requests_stored_fingerprint_is_the_previous_releases(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    """A retry sent across a deploy or rollback must still match its first send.

    The digest was computed by the release before model ids, for this request.
    """
    chat = await _create(client, selectedTierId="smart")

    await _send(
        client,
        chat["id"],
        tierId="smart",
        effort="max",
        clientMessageId="11111111-1111-4111-8111-111111111111",
    )

    async with session_factory() as session:
        row = (
            await session.execute(select(Message).where(Message.role == "user"))
        ).scalar_one()
        assert row.request_fingerprint == {
            "v": 2,
            "sha256": "347acf62e6cd56ba6ff08bb3ccd73ea478da60d6d68b03b524cd55ca6fcaa1bd",
        }


@pytest.mark.parametrize(
    ("tier", "model", "effort"),
    [
        ("auto", FLASH, "high"),
        ("fast", FLASH, "off"),
        ("smart", PRO, "high"),
        ("pro", FLASH, "max"),
    ],
)
async def test_a_held_tier_reads_as_a_model_until_an_effort_is_chosen(
    client: AsyncClient, tier: str, model: str, effort: str
) -> None:
    await sign_in(client)
    await _add_key(client, "deepseek")  # a `pro` chat needs the plan or a key
    assert (await _save_preferences(client, defaultTierId=tier)).status_code == 204
    project = (
        await client.post("/api/projects", json={"name": "p", "defaultTierId": tier})
    ).json()
    chat = await _create(client, selectedTierId=tier)

    prefs = await _preferences(client)
    assert (prefs["defaultTierId"], prefs["defaultModelId"]) == (tier, model)
    assert (prefs["defaultEffort"], prefs["heldEffort"]) == (None, effort)
    assert (project["defaultModelId"], project["heldEffort"]) == (model, effort)
    assert (chat["selectedModelId"], chat["heldEffort"]) == (model, effort)

    # A saved older effort counts as chosen.
    await _save_preferences(client, defaultReasoningEffortId="minimal")

    prefs = await _preferences(client)
    assert (prefs["defaultEffort"], prefs["heldEffort"]) == ("low", None)
    chat = (await client.get(f"/api/conversations/{chat['id']}")).json()
    assert (chat["selectedTierId"], chat["heldEffort"]) == (tier, None)
    boot = (await client.get("/api/bootstrap")).json()
    assert boot["projects"][0]["heldEffort"] is None


async def test_models_are_stored_so_older_code_and_clients_can_read_them(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await sign_in(client)

    async def _stored() -> tuple[str, str]:
        async with session_factory() as session:
            row = (await session.execute(select(Preferences))).scalar_one()
            return row.default_tier_id, row.default_reasoning_effort_id

    # The DeepSeek models and the efforts with an older id are written as that.
    await _save_preferences(client, defaultModelId=PRO, defaultEffort="max")
    assert await _stored() == ("smart", "extended")
    await _save_preferences(client, defaultModelId=FLASH, defaultEffort="low")
    assert await _stored() == ("auto", "minimal")

    # Only another provider's model and Instant have no older form.
    await _save_preferences(client, defaultModelId=SONNET, defaultEffort="off")
    assert await _stored() == (SONNET, "off")
    prefs = await _preferences(client)
    assert (prefs["defaultTierId"], prefs["defaultReasoningEffortId"]) == (
        "auto",
        "minimal",
    )
    assert (prefs["defaultModelId"], prefs["defaultEffort"]) == (SONNET, "off")

    # An older client saves back what it was shown: nothing is lost.
    assert (await _save_preferences(client, sendOnEnter=False)).status_code == 204
    assert await _stored() == (SONNET, "off")

    # When it picks something else, that wins.
    await _save_preferences(
        client, defaultTierId="fast", defaultReasoningEffortId="standard"
    )
    assert await _stored() == ("fast", "standard")


async def test_a_stale_full_save_keeps_the_newest_tier_and_effort(
    client: AsyncClient,
) -> None:
    await sign_in(client)
    await _save_preferences(client, defaultModelId=PRO, defaultEffort="max")
    # Today's app keeps the object it first read and writes all of it each time.
    held = (await client.get("/api/bootstrap")).json()["preferences"]
    held.pop("updatedAt")
    held.update(defaultTierId="fast", defaultReasoningEffortId="standard")

    await client.put("/api/preferences", json=held)
    await client.put("/api/preferences", json={**held, "sendOnEnter": False})

    after = await _preferences(client)
    assert (after["defaultModelId"], after["defaultEffort"]) == (FLASH, "high")
    assert after["defaultTierId"] == "fast"


async def test_choosing_the_held_model_keeps_the_tier_that_holds_its_effort(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await sign_in(client)
    project = (
        await client.post("/api/projects", json={"name": "p", "defaultTierId": "pro"})
    ).json()

    chat = await _create(client, selectedModelId=FLASH, projectId=project["id"])
    patched = await client.patch(
        f"/api/conversations/{chat['id']}", json={"selectedModelId": FLASH}
    )

    assert chat["heldEffort"] == "max"
    assert patched.json()["selectedTierId"] == "pro"

    # Another model replaces the tier, and a new chat keeps the model it names.
    patched = await client.patch(
        f"/api/conversations/{chat['id']}", json={"selectedModelId": PRO}
    )
    other = await _create(client, selectedModelId=PRO, projectId=project["id"])
    assert patched.json()["selectedTierId"] == "smart"
    assert other["selectedModelId"] == PRO
    async with session_factory() as session:
        rows = (await session.execute(select(Conversation.selected_tier_id))).scalars()
        assert sorted(rows) == ["smart", "smart"]


@pytest.mark.parametrize(
    ("effort", "thinking", "sent"),
    [
        ("off", False, None),
        ("low", True, "low"),
        ("high", True, "high"),
        ("max", True, "max"),
    ],
)
async def test_flash_runs_at_the_effort_asked_for_even_on_a_fast_chat(
    client: AsyncClient,
    calls: list[dict[str, Any]],
    effort: str,
    thinking: bool,
    sent: str | None,
) -> None:
    chat = await _create(client, selectedTierId="fast")

    attribution = await _attribution(client, chat["id"], modelId=FLASH, effort=effort)

    assert (calls[0]["model"], calls[0]["thinking"], calls[0]["effort"]) == (
        FLASH,
        thinking,
        sent,
    )
    assert (attribution["modelId"], attribution["effort"]) == (FLASH, effort)
    assert (attribution["requestedTierId"], attribution["servedTierId"]) == (
        "fast",
        "fast",
    )


async def test_a_send_takes_the_persons_effort_then_the_chats(
    client: AsyncClient, calls: list[dict[str, Any]]
) -> None:
    await sign_in(client)
    await _add_key(client, "deepseek")
    chat = await _create(client, selectedTierId="pro")

    held = await _attribution(client, chat["id"], modelId=FLASH)
    await _save_preferences(client, defaultEffort="low")
    chosen = await _attribution(client, chat["id"], modelId=FLASH)

    assert (held["effort"], chosen["effort"]) == ("max", "low")


async def test_v4_pro_needs_an_account_and_no_plan(client: AsyncClient) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)

    attribution = await _attribution(client, chat["id"], modelId=PRO)

    assert attribution["servedModelLabel"] == "DeepSeek V4 Pro"
    assert (attribution["modelId"], attribution["effort"]) == (PRO, "high")
    assert attribution["servedTierId"] == "smart"
    assert attribution["providerId"] == "deepseek"


async def test_a_tier_request_records_no_model_or_effort(client: AsyncClient) -> None:
    chat = await _create(client, selectedTierId="smart")

    frames = await _send(client, chat["id"], tierId="smart", effort="max")

    attribution = frames["terminal"]["attribution"]
    assert {
        "modelId",
        "effort",
        "requestedModelId",
        "requestedModelLabel",
        "requestedEffort",
    }.isdisjoint(attribution)


@pytest.mark.parametrize(
    "extra",
    [
        {},
        {"regenerate": True},
        {"continueTurn": True},
        {"editMessageId": str(uuid4())},
        {"isTemporary": True},
    ],
)
async def test_a_guest_is_refused_v4_pro_on_every_send(
    client: AsyncClient, calls: list[dict[str, Any]], extra: dict[str, Any]
) -> None:
    chat = await _create(client, selectedModelId=FLASH)
    await _send(client, chat["id"], modelId=FLASH)
    calls.clear()

    response = await _post(client, chat["id"], modelId=PRO, **extra)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "SIGN_IN_REQUIRED"
    assert calls == []
    kept = (await client.get(f"/api/conversations/{chat['id']}")).json()
    assert len(kept["messages"]) == 2


async def test_a_guest_cannot_store_v4_pro_anywhere(client: AsyncClient) -> None:
    chat = await _create(client, selectedModelId=FLASH)
    project = (await client.post("/api/projects", json={"name": "p"})).json()

    refused = [
        await client.post("/api/conversations", json={"selectedModelId": PRO}),
        await client.post(
            "/api/conversations",
            json={"selectedModelId": PRO, "isTemporary": True},
        ),
        await client.patch(
            f"/api/conversations/{chat['id']}", json={"selectedModelId": PRO}
        ),
        await _save_preferences(client, defaultModelId=PRO),
        await client.post("/api/projects", json={"name": "q", "defaultModelId": PRO}),
        await client.patch(
            f"/api/projects/{project['id']}", json={"defaultModelId": PRO}
        ),
    ]

    assert [r.json()["error"]["code"] for r in refused] == ["SIGN_IN_REQUIRED"] * 6


async def test_a_guests_first_send_moves_a_smart_chat_and_default_to_flash(
    client: AsyncClient,
) -> None:
    await _save_preferences(client, defaultTierId="smart")
    chat = await _create(client, selectedTierId="smart")

    await _send(client, chat["id"], modelId=FLASH)

    after = (await client.get(f"/api/conversations/{chat['id']}")).json()
    prefs = await _preferences(client)
    assert (after["selectedModelId"], prefs["defaultModelId"]) == (FLASH, FLASH)


async def test_guest_allotments_on_model_requests(
    client: AsyncClient, env: Any
) -> None:
    env(GUEST_PREMIUM_MESSAGE_LIMIT="1", GUEST_MESSAGE_LIMIT="3")
    chat = await _create(client, selectedModelId=FLASH)

    # Flash at any effort never uses the premium allotment...
    for effort in ("max", "high", "low"):
        attribution = await _attribution(
            client, chat["id"], modelId=FLASH, effort=effort
        )
        assert attribution["servedTierId"] == "fast"
        assert "substitution" not in attribution or attribution["substitution"] is None
    # ...and the total message limit still applies.
    response = await _post(client, chat["id"], modelId=FLASH)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "PLATFORM_GUEST_LIMIT"


async def test_other_providers_need_the_persons_own_key(
    client: AsyncClient, calls: list[dict[str, Any]]
) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=SONNET)

    missing = await _post(client, chat["id"], modelId=SONNET)
    unknown = await _post(client, chat["id"], modelId="gpt-imaginary")
    await _add_key(client, "anthropic")
    attribution = await _attribution(client, chat["id"], modelId=SONNET, effort="max")

    assert missing.json()["error"]["code"] == "MODEL_KEY_REQUIRED"
    assert unknown.json()["error"]["code"] == "INVALID_MODEL"
    assert attribution["servedModelLabel"] == "Claude Sonnet 4.6"
    assert attribution["isByok"] is True
    assert attribution.get("effort") is None
    assert (calls[-1]["model"], calls[-1]["effort"]) == (SONNET, None)


@pytest.mark.parametrize(
    ("configured", "effort", "sent", "recorded"),
    [
        ("gpt-4o", "low", None, None),
        ("o1", "off", "medium", "low"),
        ("o1", "max", "high", "high"),
        ("gpt-5.4", "off", "none", "off"),
        ("gpt-5.4", "low", "medium", "low"),
    ],
)
async def test_openai_models_get_only_the_efforts_they_take(
    client: AsyncClient,
    calls: list[dict[str, Any]],
    env: Any,
    configured: str,
    effort: str,
    sent: str | None,
    recorded: str | None,
) -> None:
    env(OPENAI_MODEL_PRO=configured)
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=configured)

    attribution = await _attribution(
        client, chat["id"], modelId=configured, effort=effort
    )

    assert (calls[0]["effort"], calls[0]["thinking"]) == (sent, None)
    assert attribution.get("effort") == recorded


async def test_bootstrap_lists_models_with_the_price_now(
    client: AsyncClient, env: Any
) -> None:
    env(OPENAI_MODEL_SMART="gpt-5.4", OPENAI_MODEL_AUTO="gpt-5.4")
    # Thursday 31 December 2026, inside the morning peak. 1-3 January is a
    # Chinese public holiday, so the next peak starts on Monday the 4th.
    set_pricing_clock(datetime(2026, 12, 31, 2, 0, tzinfo=UTC))
    boot = (await client.get("/api/bootstrap")).json()
    models = {m["id"]: m for m in boot["models"]}

    assert list(models) == [
        FLASH,
        PRO,
        "claude-haiku-4-5-20251001",
        SONNET,
        "claude-opus-4-7",
        "gpt-4o-mini",
        "gpt-5.4",
        "o1",
    ]
    pro = models[PRO]
    assert (pro["shortName"], pro["name"]) == ("V4 Pro", "DeepSeek V4 Pro")
    assert (pro["priceInPerM"], pro["priceOutPerM"]) == (1.32, 3.96)
    assert pro["cacheReadPerM"] == pytest.approx(0.044)
    assert pro["isPeakPrice"] is True
    assert pro["priceChangesAt"] == "2026-12-31T04:00:00+00:00"
    assert (pro["requiresAccount"], pro["available"]) == (True, True)
    assert models[FLASH]["requiresAccount"] is False
    assert models[SONNET]["available"] is False
    assert [models[i]["efforts"] for i in (FLASH, SONNET, "gpt-4o-mini")] == [
        ["off", "low", "high", "max"],
        [],
        [],
    ]
    assert models["gpt-5.4"]["efforts"] == ["off", "low", "high"]
    assert models["o1"]["efforts"] == ["low", "high"]


@pytest.mark.parametrize(
    ("now", "change"),
    [
        # Off peak between the two windows.
        (datetime(2026, 12, 31, 4, 0), datetime(2026, 12, 31, 6, 0)),
        # After Thursday's last peak: the holiday and weekend are skipped.
        (datetime(2026, 12, 31, 10, 0), datetime(2027, 1, 4, 1, 0)),
        # A seven-day holiday between two weekends.
        (datetime(2027, 9, 30, 10, 0), datetime(2027, 10, 8, 1, 0)),
    ],
)
def test_next_price_change(now: datetime, change: datetime) -> None:
    assert next_price_change(now.replace(tzinfo=UTC)) == change.replace(tzinfo=UTC)


async def test_search_uses_recorded_names_from_the_callers_own_chats(
    client: AsyncClient,
) -> None:
    other = await _create(client, selectedModelId=FLASH)
    await _send(client, other["id"], modelId=FLASH, text="hello")
    client.cookies.clear()
    await sign_in(client)
    assert (await client.get("/api/conversations/search/models")).json() == []

    chat = await _create(client, selectedModelId=PRO)
    await _send(client, chat["id"], modelId=PRO)
    reply = (await client.get(f"/api/conversations/{chat['id']}")).json()
    # A word from the answer: the model filter applies to the matched answer.
    word = next(
        p["text"] for p in reply["messages"][-1]["parts"] if p["type"] == "text"
    ).split()[0]

    names = (await client.get("/api/conversations/search/models")).json()
    assert names == ["DeepSeek V4 Pro"]

    async def _hits(model: str) -> int:
        response = await client.get(
            "/api/conversations/search", params={"q": word, "servedModel": model}
        )
        return len(response.json())

    # A recorded name, or the tier id an older client sends.
    assert [await _hits(m) for m in ("DeepSeek V4 Pro", "smart", "fast")] == [1, 1, 0]
    assert await _hits("DeepSeek V4.1 Flash") == 0


async def test_shared_pages_carry_the_model_and_effort(client: AsyncClient) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)
    await _send(client, chat["id"], modelId=PRO)

    link = (await client.post(f"/api/conversations/{chat['id']}/share")).json()
    shared = (await client.get(f"/api/share/{link['shareToken']}")).json()

    attribution = shared["messages"][-1]["attribution"]
    assert (attribution["modelId"], attribution["effort"]) == (PRO, "high")


async def test_reusing_a_message_id_with_another_model_is_refused(
    client: AsyncClient, calls: list[dict[str, Any]]
) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=FLASH)
    message_id = str(uuid4())
    await _send(client, chat["id"], modelId=FLASH, clientMessageId=message_id)

    replay = await _post(client, chat["id"], modelId=FLASH, clientMessageId=message_id)
    changed = await _post(client, chat["id"], modelId=PRO, clientMessageId=message_id)

    assert replay.status_code == 200
    assert changed.status_code == 409
    assert len(calls) == 1


async def test_a_finished_send_replays_after_its_key_is_removed(
    client: AsyncClient,
) -> None:
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=SONNET)
    message_id = str(uuid4())
    await _send(client, chat["id"], modelId=SONNET, clientMessageId=message_id)
    await client.delete("/api/account/byok/anthropic")

    replay = await _post(client, chat["id"], modelId=SONNET, clientMessageId=message_id)
    fresh = await _post(client, chat["id"], modelId=SONNET)

    assert replay.status_code == 200
    assert fresh.json()["error"]["code"] == "MODEL_KEY_REQUIRED"


async def test_a_model_down_before_the_send_does_not_claim_the_message_was_saved(
    client: AsyncClient, env: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    env(PROVIDER_BACKEND="deepseek")

    response = await _post(client, chat["id"], modelId=PRO)

    assert response.status_code == 503
    error = response.json()["error"]
    assert error["code"] == "MODEL_UNAVAILABLE"
    assert error["body"] == ""
    assert error["meta"] == {"modelId": PRO}
    kept = (await client.get(f"/api/conversations/{chat['id']}")).json()
    assert kept["messages"] == []


@pytest.mark.parametrize(
    ("default", "model"),
    [("fast", PRO), ("pro", PRO), ("fast", FLASH), ("pro", FLASH), ("smart", FLASH)],
)
async def test_a_temporary_chat_runs_at_the_effort_it_was_told(
    client: AsyncClient, default: str, model: str
) -> None:
    await sign_in(client)
    await _save_preferences(client, defaultTierId=default)
    chat = await _create(client, selectedModelId=model, isTemporary=True)

    frames = await _send(client, chat["id"], modelId=model, isTemporary=True)

    assert frames["terminal"]["attribution"]["effort"] == chat["heldEffort"]


@pytest.mark.parametrize("surface", ["chat", "preferences", "project"])
async def test_a_guest_cannot_save_v4_pro_again_over_a_smart_choice(
    client: AsyncClient, surface: str
) -> None:
    """Today's app lets a guest hold Smart; that is not leave to choose V4 Pro."""
    await _save_preferences(client, defaultTierId="smart")
    chat = await _create(client, selectedTierId="smart")
    project = (
        await client.post("/api/projects", json={"name": "p", "defaultTierId": "smart"})
    ).json()

    if surface == "chat":
        response = await client.patch(
            f"/api/conversations/{chat['id']}", json={"selectedModelId": PRO}
        )
    elif surface == "preferences":
        response = await _save_preferences(client, defaultModelId=PRO)
    else:
        response = await client.patch(
            f"/api/projects/{project['id']}", json={"defaultModelId": PRO}
        )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "SIGN_IN_REQUIRED"


@pytest.mark.parametrize("chosen", [PRO, SONNET])
async def test_a_paused_research_worker_resumes_as_research(
    client: AsyncClient, calls: list[dict[str, Any]], env: Any, chosen: str
) -> None:
    _research(env)
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=chosen)
    paused = await _send(
        client,
        chat["id"],
        modelId=chosen,
        agenticMode="deep_research",
        text="DEEP_RESEARCH: TOOL_APPROVE schedule kickoff | sibling housing effects",
    )
    assert paused["terminal"]["status"] == "awaiting_approval"
    saved = (await client.get(f"/api/conversations/{chat['id']}")).json()
    pending = next(
        p
        for p in saved["messages"][-1]["parts"]
        if p["type"] == "tool_call" and p.get("approvalState") == "pending"
    )
    assert pending["name"] != "agentic_plan_approval"  # a worker's own pause
    # A research resume needs no key for the chat's model.
    await client.delete("/api/account/byok/anthropic")
    calls.clear()

    attribution = await _attribution(
        client,
        chat["id"],
        modelId=chosen,
        toolApproval={"toolCallId": pending["id"], "decision": "approve"},
    )

    assert calls and {call["model"] for call in calls} == {FLASH}
    assert attribution["requestedModelId"] == chosen


@pytest.fixture
def openai_requests(
    monkeypatch: pytest.MonkeyPatch, env: Any
) -> list[dict[str, Any]]:
    """The DeepSeek backend with the SDK call stubbed: every outgoing request.

    A request that offers `web_search` is answered with one call to it first.
    """
    sent: list[dict[str, Any]] = []

    async def _create_completion(_self: AsyncCompletions, **kwargs: Any) -> Any:
        sent.append({**kwargs, "messages": list(kwargs["messages"])})
        offered = [t["function"]["name"] for t in kwargs.get("tools") or []]
        searched = any(m["role"] == "tool" for m in kwargs["messages"])
        asks_time = "What time is it?" in str(kwargs["messages"][-1]["content"])
        delta = SimpleNamespace(content="An answer.", tool_calls=None)
        wanted = "get_current_time" if asks_time else "web_search"
        if wanted in offered and not searched:
            arguments = "{}" if asks_time else '{"query": "q"}'
            function = SimpleNamespace(name=wanted, arguments=arguments)
            call = SimpleNamespace(index=0, id="call_1", function=function)
            delta = SimpleNamespace(content=None, tool_calls=[call])
        thought = (
            SimpleNamespace(content=None, tool_calls=None, reasoning_content="Hmm.")
            if kwargs["model"].startswith("deepseek")
            else None
        )

        async def _chunks() -> Any:
            if thought is not None:
                yield SimpleNamespace(
                    choices=[SimpleNamespace(delta=thought)], usage=None
                )
            yield SimpleNamespace(choices=[SimpleNamespace(delta=delta)], usage=None)

        return _chunks()

    async def _complete(self: OpenAIProvider, **_kwargs: Any) -> CompleteResult:
        return CompleteResult(text="A title")

    monkeypatch.setattr(AsyncCompletions, "create", _create_completion)
    monkeypatch.setattr(OpenAIProvider, "complete", _complete)
    env(
        PROVIDER_BACKEND="deepseek",
        DEEPSEEK_API_KEY="test-key",
        TOOLS_ENABLED="true",
    )
    return sent


@pytest.mark.parametrize(
    ("configured", "tools"),
    [
        ("gpt-5.4", False),
        ("gpt-5.4-mini", False),
        ("gpt-5.6-sol", False),
        ("gpt-6-astra", False),
        ("gpt-5.2", True),
        ("o1", True),
        ("gpt-4o", True),
    ],
)
async def test_gpt_5_4_and_later_keep_their_effort_and_get_no_tools(
    client: AsyncClient,
    openai_requests: list[dict[str, Any]],
    env: Any,
    configured: str,
    tools: bool,
) -> None:
    env(OPENAI_MODEL_PRO=configured)
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=configured)

    await _send(client, chat["id"], modelId=configured, effort="low", webSearch=True)

    first = openai_requests[0]
    offered = [t["function"]["name"] for t in first.get("tools", [])]
    assert first["model"] == configured
    assert first.get("reasoning_effort") == (None if configured == "gpt-4o" else "medium")
    assert ("web_search" in offered) is tools
    assert ("get_current_time" in offered) is tools
    if not tools:
        assert all("tools" not in request for request in openai_requests)
    models = (await client.get("/api/bootstrap")).json()["models"]
    listed = next(m for m in models if m["id"] == configured)
    assert listed["supportsWebSearch"] is tools


async def test_a_chat_with_tool_calls_moves_to_a_model_without_tools(
    client: AsyncClient, openai_requests: list[dict[str, Any]], env: Any
) -> None:
    env(OPENAI_MODEL_PRO="gpt-5.4")
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=FLASH)
    await _send(client, chat["id"], modelId=FLASH, webSearch=True)
    saved = (await client.get(f"/api/conversations/{chat['id']}")).json()
    assert "tool_call" in [p["type"] for p in saved["messages"][-1]["parts"]]
    openai_requests.clear()

    frames = await _send(client, chat["id"], modelId="gpt-5.4", webSearch=True)

    assert frames["terminal"]["status"] == "done"
    (request,) = openai_requests
    assert "tools" not in request
    assert all(
        m["role"] != "tool" and "tool_calls" not in m for m in request["messages"]
    )


async def test_approving_a_paused_tool_on_a_model_without_tools(
    client: AsyncClient,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
    request: pytest.FixtureRequest,
) -> None:
    env(TOOLS_ENABLED="true", OPENAI_MODEL_PRO="gpt-5.4")
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=FLASH)
    await _send(client, chat["id"], modelId=FLASH, text="TOOL_APPROVE: a meeting")
    saved = (await client.get(f"/api/conversations/{chat['id']}")).json()
    pending = next(
        p for p in saved["messages"][-1]["parts"] if p["type"] == "tool_call"
    )
    sent: list[dict[str, Any]] = request.getfixturevalue("openai_requests")

    frames = await _send(
        client,
        chat["id"],
        modelId="gpt-5.4",
        toolApproval={"toolCallId": pending["id"], "decision": "approve"},
    )

    assert frames["terminal"]["status"] == "done"
    (outgoing,) = sent
    assert "tools" not in outgoing
    assert all(
        m["role"] != "tool" and "tool_calls" not in m for m in outgoing["messages"]
    )
    # The tool's result still reaches the model, as text.
    assert any("[tool-results]" in str(m["content"]) for m in outgoing["messages"])


@pytest.mark.parametrize(
    "switch",
    [{"modelId": "gpt-4o"}, {"tierId": "smart", "providerId": "openai"}],
    ids=["picked model", "tier with own key"],
)
async def test_openai_is_not_sent_deepseeks_reasoning_field(
    client: AsyncClient,
    openai_requests: list[dict[str, Any]],
    switch: dict[str, str],
) -> None:
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=FLASH)
    await _send(client, chat["id"], modelId=FLASH)
    openai_requests.clear()

    frames = await _send(client, chat["id"], **switch)

    assert frames["terminal"]["status"] == "done"
    sent = openai_requests[0]
    assert sent["model"] == "gpt-4o"
    assert "assistant" in [m["role"] for m in sent["messages"]]
    assert all("reasoning_content" not in m for m in sent["messages"])


async def test_deepseek_is_still_sent_its_reasoning_field(
    client: AsyncClient, openai_requests: list[dict[str, Any]]
) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=FLASH)
    await _send(client, chat["id"], modelId=FLASH)
    openai_requests.clear()

    await _send(client, chat["id"], modelId=FLASH, text="What time is it?")

    first, after_the_tool = openai_requests
    earlier = next(m for m in first["messages"] if m["role"] == "assistant")
    assert earlier["reasoning_content"] == "Hmm."
    tool_turn = next(m for m in after_the_tool["messages"] if "tool_calls" in m)
    assert tool_turn["reasoning_content"] == "Hmm."


@pytest.mark.parametrize("temporary", [False, True])
async def test_only_a_saved_chat_says_a_failed_message_was_saved(
    client: AsyncClient, temporary: bool
) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO, isTemporary=temporary)

    frames = await _send(
        client,
        chat["id"],
        modelId=PRO,
        isTemporary=temporary,
        text="FORCE_FALLBACK_RETRY: x",
    )

    tried = "V4.1 Flash couldn't answer either."
    assert frames["error"]["body"] == (
        tried if temporary else f"{tried} Your message is saved."
    )
    assert frames["error"]["actions"] == [{"label": "Try Again", "kind": "retry"}]


@pytest.mark.parametrize("body", [{}, {"tierId": "fast", "modelId": FLASH}])
async def test_a_send_names_a_tier_or_a_model(
    client: AsyncClient, body: dict[str, str]
) -> None:
    chat = await _create(client, selectedModelId=FLASH)

    response = await _post(client, chat["id"], **body)

    assert response.status_code == 400


def _research(env: Any, **extra: str) -> None:
    env(TOOLS_ENABLED="true", AGENTIC_ENABLED="true", **extra)


_PROMPT = "DEEP_RESEARCH: causes of inflation | effects on housing"


@pytest.mark.parametrize(
    ("effort", "answer", "internal"),
    [
        ("max", (True, "max"), (True, "high")),
        ("off", (False, None), (False, None)),
    ],
)
async def test_deep_research_runs_on_flash_and_holds_internal_calls_down(
    client: AsyncClient,
    deepseek_calls: list[dict[str, Any]],
    env: Any,
    effort: str,
    answer: tuple[bool, str | None],
    internal: tuple[bool, str | None],
) -> None:
    _research(env)
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)

    attribution = await _attribution(
        client,
        chat["id"],
        modelId=PRO,
        effort=effort,
        agenticMode="deep_research",
        text="Compare solar and wind energy tradeoffs",
    )

    assert {call["model"] for call in deepseek_calls} == {FLASH}
    knobs = [(c["thinking"], c["effort"]) for c in deepseek_calls]
    planner_and_workers = [
        knob
        for knob, call in zip(knobs, deepseek_calls, strict=True)
        if "planner for a deep-research run" in call["text"]
        or "focused research sub-agent" in call["text"]
    ]
    summary = [
        knob
        for knob, call in zip(knobs, deepseek_calls, strict=True)
        if "synthesizer for a deep-research run" in call["text"]
    ]
    assert len(planner_and_workers) == 3
    assert set(planner_and_workers) == {internal}
    assert summary == [answer]
    assert (attribution["modelId"], attribution["requestedModelId"]) == (FLASH, PRO)
    assert attribution["requestedModelLabel"] == "DeepSeek V4 Pro"
    kept = (await client.get(f"/api/conversations/{chat['id']}")).json()
    assert kept["selectedModelId"] == PRO


@pytest.mark.parametrize("mode", ["single", None])
async def test_the_call_that_writes_the_answer_gets_the_chosen_effort(
    client: AsyncClient,
    calls: list[dict[str, Any]],
    env: Any,
    mode: str | None,
) -> None:
    _research(env)
    await sign_in(client)
    chat = await _create(client, selectedModelId=FLASH)

    await _send(client, chat["id"], modelId=FLASH, effort="max", agenticMode=mode)

    assert [call["effort"] for call in calls] == ["max"]


@pytest.mark.parametrize("first", [{"modelId": PRO}, {"tierId": "smart"}])
async def test_an_approved_research_plan_resumes_on_flash(
    client: AsyncClient,
    calls: list[dict[str, Any]],
    env: Any,
    first: dict[str, str],
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _research(env, AGENTIC_PLAN_APPROVAL="true")
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)
    paused = await _send(
        client, chat["id"], agenticMode="deep_research", text=_PROMPT, **first
    )
    assert paused["terminal"]["status"] == "awaiting_approval"
    message = (await client.get(f"/api/conversations/{chat['id']}")).json()
    plan = next(
        p for p in message["messages"][-1]["parts"] if p["type"] == "tool_call"
    )
    calls.clear()

    # The resume carries no agenticMode: the paused run says it is research.
    attribution = await _attribution(
        client,
        chat["id"],
        modelId=PRO,
        toolApproval={"toolCallId": plan["id"], "decision": "approve"},
    )

    assert calls and {call["model"] for call in calls} == {FLASH}
    assert attribution["servedModelLabel"] == "DeepSeek V4.1 Flash"


async def test_a_project_holding_another_providers_model_reads_as_auto(
    client: AsyncClient, session_factory: async_sessionmaker[AsyncSession]
) -> None:
    await sign_in(client)
    project = (
        await client.post(
            "/api/projects", json={"name": "p", "defaultModelId": SONNET}
        )
    ).json()

    # An older client starts a chat there with its own tier id.
    chat = await _create(client, selectedTierId="auto", projectId=project["id"])

    assert (project["defaultTierId"], project["defaultModelId"]) == ("auto", SONNET)
    assert (chat["selectedTierId"], chat["selectedModelId"]) == ("auto", SONNET)
    export = (await client.get("/api/account/export")).json()
    assert export["projects"][0]["defaultTierId"] == "auto"
    cleared = await client.patch(
        f"/api/projects/{project['id']}", json={"defaultModelId": None}
    )
    assert cleared.json()["defaultTierId"] is None
    async with session_factory() as session:
        row = (await session.execute(select(Project))).scalar_one()
        assert row.default_tier_id is None


# --- Provider fallback -------------------------------------------------------
# The production backend with both adapters stubbed, so the real code selects
# the route, the key and the price. 100,000 input and 10,000 output tokens cost,
# off peak: V4.1 Flash 0.015 + 0.006, V4 Pro 0.066 + 0.0198 (USD).

HAIKU = "claude-haiku-4-5-20251001"
FLASH_COST = 0.021


class _Models:
    def __init__(self) -> None:
        self.down: set[str] = set()
        # Models that fail with something other than a provider error.
        self.broken: set[str] = set()
        # Models that fail after their first text.
        self.cut: set[str] = set()
        self.calls: list[dict[str, Any]] = []

    @property
    def called(self) -> list[str]:
        return [call["model"] for call in self.calls]

    async def stream(self, _adapter: Any, **kwargs: Any) -> Any:
        self.calls.append(
            {
                "model": kwargs["model_id"],
                "key": kwargs.get("api_key"),
                "thinking": kwargs.get("thinking"),
                "effort": kwargs.get("reasoning_effort"),
                "tools": bool(kwargs.get("tools")),
                "web_search": kwargs.get("web_search"),
            }
        )
        if kwargs["model_id"] in self.down:
            raise AppError(
                ErrorEnvelope(
                    code="PROVIDER_UPSTREAM",
                    severity="error",
                    title="Provider error",
                    body="Down.",
                ),
                status_code=503,
            )
        if kwargs["model_id"] in self.broken:
            raise RuntimeError("broken")
        yield AnswerDelta(text="An answer.")
        if kwargs["model_id"] in self.cut:
            raise AppError(
                ErrorEnvelope(
                    code="PROVIDER_UPSTREAM",
                    severity="error",
                    title="Provider error",
                    body="Cut.",
                ),
                status_code=503,
            )
        usage = UsageUpdate(input_tokens=100_000, output_tokens=10_000)
        yield usage
        yield Complete(usage=usage)


@pytest.fixture
def models(monkeypatch: pytest.MonkeyPatch, env: Any) -> _Models:
    stub = _Models()

    async def _stream(adapter: Any, **kwargs: Any) -> Any:
        async for event in stub.stream(adapter, **kwargs):
            yield event

    async def _complete(_adapter: Any, **_kwargs: Any) -> CompleteResult:
        return CompleteResult(text="A title")

    for adapter in (OpenAIProvider, AnthropicProvider):
        monkeypatch.setattr(adapter, "stream", _stream)
        monkeypatch.setattr(adapter, "complete", _complete)
    env(PROVIDER_BACKEND="deepseek", DEEPSEEK_API_KEY="platform-key")
    # Production has no dev/test route to fall back to.
    usable = conversations_route.platform_provider_usable
    monkeypatch.setattr(
        conversations_route,
        "platform_provider_usable",
        lambda provider, settings: provider != "fake" and usable(provider, settings),
    )
    return stub


async def _last_message(client: AsyncClient, chat_id: str) -> dict[str, Any]:
    chat = (await client.get(f"/api/conversations/{chat_id}")).json()
    return chat["messages"][-1]


@pytest.mark.parametrize(
    ("now", "cost"),
    [
        (datetime(2026, 12, 26, 12, 0, tzinfo=UTC), FLASH_COST),
        # A working Thursday inside the peak window: double.
        (datetime(2026, 12, 31, 2, 0, tzinfo=UTC), 2 * FLASH_COST),
    ],
)
async def test_flash_answers_for_v4_pro_at_the_effort_and_price_of_flash(
    client: AsyncClient,
    models: _Models,
    session_factory: async_sessionmaker[AsyncSession],
    now: datetime,
    cost: float,
) -> None:
    set_pricing_clock(now)
    await sign_in(client)
    await _save_preferences(client, defaultModelId=PRO)
    # Saved keys for other providers do not come before Flash.
    await _add_key(client, "anthropic")
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=PRO)
    models.down = {PRO}

    frames = await _send(client, chat["id"], modelId=PRO, effort="max")

    assert models.called == [PRO, FLASH]
    assert [(c["thinking"], c["effort"], c["key"]) for c in models.calls] == [
        (True, "max", None)
    ] * 2
    live = frames["terminal"]["attribution"]
    saved = (await _last_message(client, chat["id"]))["attribution"]
    for attribution in (live, saved):
        assert attribution["servedModelLabel"] == "DeepSeek V4.1 Flash"
        assert (attribution["modelId"], attribution["effort"]) == (FLASH, "max")
        assert attribution["requestedModelId"] == PRO
        assert attribution["requestedModelLabel"] == "DeepSeek V4 Pro"
        assert attribution["requestedEffort"] == "max"
        assert attribution["substitution"]["reasonCode"] == "provider_fallback"
        assert attribution["providerId"] == "deepseek"
        assert attribution["isByok"] is False
        assert attribution["costUsd"] == pytest.approx(cost)
    link = (await client.post(f"/api/conversations/{chat['id']}/share")).json()
    shared = (await client.get(f"/api/share/{link['shareToken']}")).json()
    public = shared["messages"][-1]["attribution"]
    assert public["requestedModelLabel"] == "DeepSeek V4 Pro"
    assert public["requestedEffort"] == "max"
    async with session_factory() as session:
        rollup = (await session.execute(select(UsageRollup))).scalar_one()
        assert rollup.cost_usd == pytest.approx(cost)
    kept = (await client.get(f"/api/conversations/{chat['id']}")).json()
    assert kept["selectedModelId"] == PRO
    assert (await _preferences(client))["defaultModelId"] == PRO


async def test_flash_answers_for_the_smart_tier_at_flash_prices(
    client: AsyncClient, models: _Models
) -> None:
    await _save_preferences(client, defaultTierId="smart")
    chat = await _create(client, selectedTierId="smart")
    models.down = {PRO}

    frames = await _send(client, chat["id"], tierId="smart")

    attribution = frames["terminal"]["attribution"]
    assert models.called == [PRO, FLASH]
    assert attribution["servedModelLabel"] == "DeepSeek V4.1 Flash"
    assert attribution["costUsd"] == pytest.approx(FLASH_COST)
    assert attribution["substitution"]["reasonCode"] == "provider_fallback"
    assert (attribution["requestedTierId"], attribution["servedTierId"]) == (
        "smart",
        "smart",
    )
    assert "modelId" not in attribution
    assert (await _preferences(client))["defaultTierId"] == "smart"


async def test_flash_stands_in_on_the_persons_own_deepseek_key(
    client: AsyncClient, models: _Models
) -> None:
    await sign_in(client)
    await _add_key(client, "deepseek")
    chat = await _create(client, selectedModelId=PRO)
    models.down = {PRO}

    attribution = await _attribution(client, chat["id"], modelId=PRO)

    assert [(c["model"], c["key"]) for c in models.calls] == [
        (PRO, "sk-deepseek-fake-12345678"),
        (FLASH, "sk-deepseek-fake-12345678"),
    ]
    assert attribution["isByok"] is True


async def test_when_flash_is_down_too_v4_pro_is_reported_unavailable(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=PRO)
    models.down = {PRO, FLASH}

    frames = await _send(client, chat["id"], modelId=PRO)

    assert models.called == [PRO, FLASH]  # one switch only
    error = frames["error"]
    assert error["code"] == "MODEL_UNAVAILABLE"
    assert error["title"] == "V4 Pro isn't available right now"
    assert error["body"] == (
        "V4.1 Flash couldn't answer either. Your message is saved."
    )
    assert error["meta"] == {
        "modelId": PRO,
        "triedModelId": FLASH,
        "triedModelLabel": "DeepSeek V4.1 Flash",
    }
    saved = await _last_message(client, chat["id"])
    assert (saved["role"], saved["status"]) == ("assistant", "error")


@pytest.mark.parametrize("own_key", [False, True])
async def test_flash_moves_to_another_provider_as_a_tier_does(
    client: AsyncClient, models: _Models, env: Any, own_key: bool
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    await sign_in(client)
    if own_key:
        await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH}

    attribution = await _attribution(client, chat["id"], modelId=FLASH, effort="max")

    assert models.called == [FLASH, HAIKU]
    assert models.calls[1]["key"] == ("sk-anthropic-fake-12345678" if own_key else None)
    assert attribution["servedModelLabel"] == "Claude Haiku 4.5"
    assert (attribution["modelId"], attribution["requestedModelId"]) == (HAIKU, FLASH)
    assert attribution.get("effort") is None  # Claude takes none
    assert attribution["providerId"] == "anthropic"
    assert attribution["isByok"] is own_key
    assert attribution["servedTierId"] == "fast"


@pytest.mark.parametrize(
    ("asked", "sent", "ran"), [("off", "none", "off"), ("max", "high", "high")]
)
async def test_a_replacement_runs_at_the_chosen_effort_as_far_as_it_can(
    client: AsyncClient,
    models: _Models,
    env: Any,
    asked: str,
    sent: str,
    ran: str,
) -> None:
    env(OPENAI_MODEL_FAST="gpt-5.4", TOOLS_ENABLED="true")
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH}

    attribution = await _attribution(
        client, chat["id"], modelId=FLASH, effort=asked, webSearch=True
    )

    assert models.called == [FLASH, "gpt-5.4"]
    primary, replacement = models.calls
    assert (replacement["effort"], replacement["thinking"]) == (sent, None)
    assert attribution["effort"] == ran
    # gpt-5.4 takes no tools beside reasoning, so the switch drops them.
    assert (primary["tools"], primary["web_search"]) == (True, True)
    assert (replacement["tools"], replacement["web_search"]) == (False, False)


@pytest.mark.parametrize("replacement_exists", [False, True])
async def test_a_model_is_reported_unavailable_when_nothing_takes_over(
    client: AsyncClient, models: _Models, env: Any, replacement_exists: bool
) -> None:
    if replacement_exists:
        env(ANTHROPIC_API_KEY="platform-anthropic")
    await sign_in(client)
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH, HAIKU}

    frames = await _send(client, chat["id"], modelId=FLASH)

    assert models.called == ([FLASH, HAIKU] if replacement_exists else [FLASH])
    assert frames["error"]["code"] == "MODEL_UNAVAILABLE"
    assert frames["error"]["title"] == "V4.1 Flash isn't available right now"
    if replacement_exists:
        assert frames["error"]["body"] == (
            "Haiku 4.5 couldn't answer either. Your message is saved."
        )
        assert frames["error"]["meta"] == {
            "modelId": FLASH,
            "triedModelId": HAIKU,
            "triedModelLabel": "Claude Haiku 4.5",
        }
    else:
        assert frames["error"]["body"] == "Your message is saved."
        assert frames["error"]["meta"] == {"modelId": FLASH}


async def test_a_guest_keeps_guest_limits_after_a_switch(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic", GUEST_PREMIUM_MESSAGE_LIMIT="1")
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH}

    for _ in range(2):
        attribution = await _attribution(client, chat["id"], modelId=FLASH)
        assert attribution["servedTierId"] == "fast"
        assert attribution["substitution"]["reasonCode"] == "provider_fallback"

    refused = await _post(client, chat["id"], modelId=PRO)
    assert refused.json()["error"]["code"] == "SIGN_IN_REQUIRED"


async def test_a_model_without_its_key_is_refused_and_not_switched(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    await sign_in(client)
    chat = await _create(client, selectedModelId=SONNET)

    response = await _post(client, chat["id"], modelId=SONNET)

    assert response.json()["error"]["code"] == "MODEL_KEY_REQUIRED"
    assert models.calls == []


@pytest.mark.parametrize("cap", [None, "monthly", "conversation"])
async def test_an_own_key_turn_moves_to_the_platform_only_within_the_caps(
    client: AsyncClient, models: _Models, env: Any, cap: str | None
) -> None:
    if cap == "monthly":
        env(USAGE_BUDGET_USD="0.01")
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=PRO)
    # One platform answer first: 0.0858 spent, over either cap below.
    await _send(client, chat["id"], modelId=PRO)
    if cap == "conversation":
        await _save_preferences(client, perConversationBudgetUsd=0.01)
    models.calls.clear()
    models.down = {SONNET}

    frames = await _send(client, chat["id"], modelId=SONNET, effort="max")

    if cap is None:
        assert models.called == [SONNET, PRO]
        assert (models.calls[1]["key"], models.calls[1]["effort"]) == (None, "max")
        attribution = frames["terminal"]["attribution"]
        assert attribution["isByok"] is False
        assert attribution["requestedModelLabel"] == "Claude Sonnet 4.6"
        assert "requestedEffort" not in attribution
    else:
        assert models.called == [SONNET]
        assert frames["error"]["code"] == "MODEL_UNAVAILABLE"


@pytest.mark.parametrize("way", ["regenerate", "edit", "continue", "temporary"])
async def test_every_way_of_sending_gets_the_switch(
    client: AsyncClient,
    models: _Models,
    session_factory: async_sessionmaker[AsyncSession],
    way: str,
) -> None:
    await sign_in(client)
    temporary = way == "temporary"
    chat = await _create(client, selectedModelId=PRO, isTemporary=temporary)
    extra: dict[str, Any] = {"isTemporary": True} if temporary else {}
    if not temporary:
        await _send(client, chat["id"], modelId=PRO)
    if way == "regenerate":
        extra = {"regenerate": True}
    elif way == "edit":
        messages = (await client.get(f"/api/conversations/{chat['id']}")).json()
        extra = {"editMessageId": messages["messages"][0]["id"]}
    elif way == "continue":
        async with session_factory() as session:
            row = (
                await session.execute(
                    select(Message).where(Message.role == "assistant")
                )
            ).scalar_one()
            row.status = "stopped"
            await session.commit()
        extra = {"continueTurn": True, "continueInPlace": True}
    models.calls.clear()
    models.down = {PRO}

    frames = await _send(client, chat["id"], modelId=PRO, **extra)

    assert models.called == [PRO, FLASH]
    assert frames["terminal"]["attribution"]["modelId"] == FLASH


async def test_an_auto_tier_turn_never_runs_on_v4_pro(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    chat = await _create(client, selectedTierId="auto")
    models.down = {FLASH}

    # A prompt the router scores as complex, which routes to Smart.
    await _send(
        client,
        chat["id"],
        tierId="auto",
        text="Prove step by step why this is true, and analyze the trade-offs.",
    )

    assert PRO not in models.called
    assert models.called[0] == FLASH


@pytest.mark.parametrize(
    ("marker", "outcome"),
    [("FORCE_V4_PRO_DOWN", "terminal"), ("FORCE_FALLBACK_RETRY", "error")],
)
async def test_the_fake_provider_shows_the_v4_pro_switch(
    client: AsyncClient, marker: str, outcome: str
) -> None:
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)

    frames = await _send(client, chat["id"], modelId=PRO, text=f"{marker}: x")

    if outcome == "terminal":
        attribution = frames["terminal"]["attribution"]
        assert attribution["servedModelLabel"] == "DeepSeek V4.1 Flash"
        assert (attribution["modelId"], attribution["requestedModelId"]) == (FLASH, PRO)
    else:
        assert frames["error"]["code"] == "MODEL_UNAVAILABLE"


async def test_a_research_worker_that_paused_after_a_switch_resumes(
    client: AsyncClient, env: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    original = FakeProvider.stream

    async def _stream(self: FakeProvider, **kwargs: Any) -> Any:
        # Flash fails the first worker before it emits anything.
        if kwargs["model_id"] == FLASH and "TOOL_APPROVE" in kwargs["user_text"]:
            raise AppError(
                ErrorEnvelope(
                    code="RATE_LIMITED",
                    severity="error",
                    title="Rate limited",
                    body="Down.",
                ),
                status_code=429,
            )
        async for event in original(self, **kwargs):
            yield event

    monkeypatch.setattr(FakeProvider, "stream", _stream)
    _research(env)
    await sign_in(client)
    chat = await _create(client, selectedModelId=PRO)
    paused = await _send(
        client,
        chat["id"],
        modelId=PRO,
        agenticMode="deep_research",
        text="DEEP_RESEARCH: TOOL_APPROVE kickoff | sibling effects",
    )
    assert paused["terminal"]["status"] == "awaiting_approval"
    parts = (await _last_message(client, chat["id"]))["parts"]
    pending = next(
        p
        for p in parts
        if p["type"] == "tool_call" and p.get("approvalState") == "pending"
    )

    frames = await _send(
        client,
        chat["id"],
        modelId=PRO,
        toolApproval={"toolCallId": pending["id"], "decision": "approve"},
    )

    assert frames["terminal"]["status"] == "done"
    parts = (await _last_message(client, chat["id"]))["parts"]
    worker = next(
        p["attribution"]
        for p in parts
        if p["type"] == "subagent" and p["subagentId"] == "worker-0"
    )
    assert worker["substitution"] is not None
    assert worker["requestedModelId"] == PRO


async def test_research_workers_that_switch_keep_their_effort_low_and_name_the_key(
    client: AsyncClient,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[dict[str, Any]] = []

    async def _stream(adapter: Any, **kwargs: Any) -> Any:
        text = kwargs["user_text"]
        model = kwargs["model_id"]
        worker = "focused research sub-agent" in text
        sent.append(
            {
                "model": model,
                "worker": worker,
                "thinking": kwargs.get("thinking"),
                "effort": kwargs.get("reasoning_effort"),
                "tools": bool(kwargs.get("tools")),
                "web_search": kwargs.get("web_search"),
            }
        )
        if worker and model == FLASH:
            raise AppError(
                ErrorEnvelope(
                    code="PROVIDER_UPSTREAM",
                    severity="error",
                    title="Provider error",
                    body="Down.",
                ),
                status_code=503,
            )
        yield AnswerDelta(
            text="alpha question\nbeta question"
            if "planner for a deep-research run" in text
            else "An answer."
        )
        usage = UsageUpdate(input_tokens=10, output_tokens=5)
        yield usage
        yield Complete(usage=usage)

    async def _complete(_adapter: Any, **_kwargs: Any) -> CompleteResult:
        return CompleteResult(text="A title")

    monkeypatch.setattr(OpenAIProvider, "stream", _stream)
    monkeypatch.setattr(OpenAIProvider, "complete", _complete)
    env(
        PROVIDER_BACKEND="deepseek",
        DEEPSEEK_API_KEY="platform-key",
        OPENAI_MODEL_FAST="gpt-5.4",
    )
    _research(env)
    await sign_in(client)
    # A run on the person's own key moves between their saved keys.
    await _add_key(client, "deepseek")
    await _add_key(client, "openai")
    chat = await _create(client, selectedModelId=PRO)

    response = await _post(
        client,
        chat["id"],
        modelId=PRO,
        effort="off",
        agenticMode="deep_research",
        text="Compare solar and wind energy tradeoffs",
        webSearch=True,
    )

    switched = [c for c in sent if c["model"] == "gpt-5.4"]
    # OpenAI is sent none of DeepSeek's thinking switch.
    assert [(c["thinking"], c["effort"]) for c in switched] == [(None, "none")] * 2
    # gpt-5.4 takes no tools beside reasoning, which the first route had.
    first = [c for c in sent if c["worker"] and c["model"] == FLASH]
    assert {(c["tools"], c["web_search"]) for c in first} == {(True, True)}
    assert {(c["tools"], c["web_search"]) for c in switched} == {(False, False)}
    live = [
        data["attribution"]
        for name, data in _frames(response.text)
        if name == "subagent_done" and data["role"] == "worker"
    ]
    assert [(w["modelId"], w["isByok"]) for w in live] == [("gpt-5.4", True)] * 2
    parts = (await _last_message(client, chat["id"]))["parts"]
    workers = [
        p["attribution"]
        for p in parts
        if p["type"] == "subagent" and p["role"] == "worker"
    ]
    assert [(w["modelId"], w["isByok"], w["effort"]) for w in workers] == [
        ("gpt-5.4", True, "off")
    ] * 2


async def test_a_replacement_that_breaks_still_reports_the_chosen_model(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    await sign_in(client)
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH}
    models.broken = {HAIKU}

    frames = await _send(client, chat["id"], modelId=FLASH)

    assert models.called == [FLASH, HAIKU]
    assert frames["error"]["code"] == "MODEL_UNAVAILABLE"
    assert frames["error"]["meta"]["triedModelId"] == HAIKU


async def test_research_on_the_persons_own_key_does_not_move_to_the_platform(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    _research(env)
    await sign_in(client)
    await _add_key(client, "deepseek")
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH}

    await _post(
        client,
        chat["id"],
        modelId=FLASH,
        agenticMode="deep_research",
        text="Compare solar and wind energy tradeoffs",
    )

    assert models.called
    assert set(models.called) == {FLASH}


@pytest.mark.parametrize("switched", [False, True])
async def test_a_model_that_had_started_is_not_said_to_be_unable_to_answer(
    client: AsyncClient, models: _Models, env: Any, switched: bool
) -> None:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    await sign_in(client)
    chat = await _create(client, selectedModelId=FLASH)
    models.down = {FLASH} if switched else set()
    models.cut = {HAIKU} if switched else {FLASH}

    frames = await _send(client, chat["id"], modelId=FLASH)

    assert "answer_delta" in frames
    assert frames["error"]["body"] == "Your message is saved."
    assert frames["error"]["meta"].get("triedModelId") == (HAIKU if switched else None)


@pytest.mark.parametrize("way", ["regenerate", "edit"])
async def test_dropping_old_answers_does_not_reopen_the_chat_cap(
    client: AsyncClient, models: _Models, way: str
) -> None:
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=PRO)
    await _send(client, chat["id"], modelId=PRO)  # 0.0858, over the cap below
    await _save_preferences(client, perConversationBudgetUsd=0.01)
    extra: dict[str, Any] = {"regenerate": True}
    if way == "edit":
        saved = (await client.get(f"/api/conversations/{chat['id']}")).json()
        extra = {"editMessageId": saved["messages"][0]["id"]}
    models.calls.clear()
    models.down = {SONNET}

    frames = await _send(client, chat["id"], modelId=SONNET, **extra)

    assert models.called == [SONNET]
    assert frames["error"]["code"] == "MODEL_UNAVAILABLE"


async def test_a_model_is_replaced_by_one_of_its_own_size(
    client: AsyncClient, models: _Models
) -> None:
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=HAIKU)
    models.down = {HAIKU}

    await _send(client, chat["id"], modelId=HAIKU)

    assert models.called == [HAIKU, FLASH]


@pytest.mark.parametrize("platform_key", [False, True])
async def test_research_the_platform_pays_for_never_uses_a_saved_key(
    client: AsyncClient, models: _Models, env: Any, platform_key: bool
) -> None:
    if platform_key:
        env(ANTHROPIC_API_KEY="platform-anthropic")
    _research(env)
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=PRO)
    models.down = {FLASH}

    response = await _post(
        client,
        chat["id"],
        modelId=PRO,
        agenticMode="deep_research",
        text="Compare solar and wind energy tradeoffs",
    )

    assert response.status_code == 200
    assert (HAIKU in models.called) is platform_key
    assert {call["key"] for call in models.calls} == {None}


async def test_a_research_worker_names_the_key_that_ran_it_live_and_saved(
    client: AsyncClient, models: _Models, env: Any
) -> None:
    """A tier run the platform pays for can still switch a worker to a saved key."""
    _research(env)
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedTierId="smart")
    models.down = {FLASH}

    response = await _post(
        client,
        chat["id"],
        tierId="smart",
        agenticMode="deep_research",
        text="Compare solar and wind energy tradeoffs",
    )

    live = [
        data["attribution"]
        for name, data in _frames(response.text)
        if name == "subagent_done" and data["role"] == "worker"
    ]
    parts = (await _last_message(client, chat["id"]))["parts"]
    saved = [
        p["attribution"]
        for p in parts
        if p["type"] == "subagent" and p["role"] == "worker"
    ]
    assert live and saved
    assert all(w["isByok"] is True for w in live + saved)


# Claude Sonnet, for the same tokens: 0.3 + 0.15 (USD).
SONNET_COST = 0.45


@pytest.mark.parametrize("ending", ["done", "stopped", "failed", "plan_approved", "tool_approved"])
async def test_research_workers_on_a_saved_key_cost_the_platform_nothing(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    ending: str,
) -> None:
    """The platform pays for a tier run, and its workers switch to a saved key."""
    set_pricing_clock(datetime(2026, 12, 26, 12, 0, tzinfo=UTC))
    _research(env, AGENTIC_PLAN_APPROVAL=str(ending == "plan_approved").lower())
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedTierId="smart")

    real_stream = models.stream
    synthesizing = asyncio.Event()

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        # Workers find Flash down; the synthesizer, on the platform key, runs.
        worker = "research sub-agent" in kwargs["user_text"]
        models.down = {FLASH} if worker else set()
        synthesizer = "synthesizer" in kwargs["user_text"]
        # One worker asks for approval, on the saved key, after spending.
        asks = (
            ending == "tool_approved"
            and kwargs["model_id"] == SONNET
            and "causes of inflation" in kwargs["user_text"]
            and models.called.count(SONNET) < 2
        )
        async for event in real_stream(adapter, **kwargs):
            if asks and isinstance(event, Complete):
                yield ToolCall(
                    id="call_1",
                    name="calendar_create_event",
                    input={"title": "Standup", "startsAt": "2026-12-30T09:00:00Z"},
                )
            yield event
            if synthesizer and isinstance(event, UsageUpdate):
                if ending == "failed":
                    raise RuntimeError("broken")
                if ending == "stopped":
                    synthesizing.set()
                    await asyncio.sleep(30)

    monkeypatch.setattr(models, "stream", stream)

    send = asyncio.create_task(
        _post(
            client,
            chat["id"],
            tierId="smart",
            agenticMode="deep_research",
            text=_PROMPT,
        )
    )
    if ending == "stopped":
        await asyncio.wait_for(synthesizing.wait(), 10)
        stop = await client.post(f"/api/conversations/{chat['id']}/stop")
        assert stop.status_code < 300, stop.text
    response = await send
    assert response.status_code == 200, response.text
    if ending in ("plan_approved", "tool_approved"):
        call = dict(_frames(response.text))["tool_call"]
        assert call["status"] == "awaiting_approval"
        resumed = await client.post(
            f"/api/conversations/{chat['id']}/messages",
            json={
                "clientMessageId": str(uuid4()),
                "tierId": "smart",
                "text": "",
                "toolApproval": {"toolCallId": call["id"], "decision": "approve"},
            },
        )
        assert resumed.status_code == 200, resumed.text

    own_calls = 3 if ending == "tool_approved" else 2
    assert models.called.count(SONNET) == own_calls
    due = FLASH_COST
    async with session_factory() as session:
        rollups = (await session.execute(select(UsageRollup))).scalars().all()
        assert sum(r.cost_usd for r in rollups) == pytest.approx(due)
        rows = (
            (
                await session.execute(
                    select(Message).where(Message.role == "assistant")
                )
            )
            .scalars()
            .all()
        )
        # The rows keep the whole run's cost; the chat cap counts our share.
        assert sum(r.cost_usd or 0 for r in rows) == pytest.approx(
            due + own_calls * SONNET_COST
        )
        assert await usage_repo.get_conversation_cost(
            session, UUID(chat["id"])
        ) == pytest.approx(due)


@pytest.mark.parametrize(
    ("run_total", "platform_pays"),
    [
        # The total holds both calls.
        (0.471, FLASH_COST),
        # A stop or a failed planner dropped the saved-key call from the total.
        (FLASH_COST, FLASH_COST),
    ],
)
async def test_a_dropped_saved_key_call_does_not_discount_platform_calls(
    run_total: float, platform_pays: float
) -> None:
    money = TurnMoney(
        settings=get_settings(),
        binding=TIER_BINDINGS[0],
        fallback_binding=None,
        image_attachment_count=0,
        state=TurnState(),
        agentic_active=True,
        resume_seed=None,
    )

    async def call(cost: float) -> Any:
        yield UsageUpdate(priced_cost_usd=cost)

    for cost, own_key in ((FLASH_COST, False), (SONNET_COST, True)):
        async for _ in money.track_spend(call(cost), own_key=own_key):
            pass

    assert money.platform_share_usd(run_total) == pytest.approx(platform_pays)


def _file(media_type: str, mime_type: str, data: bytes) -> dict[str, Any]:
    return {
        "type": "attachment",
        "id": "att-1",
        "name": "attached",
        "mediaType": media_type,
        "mimeType": mime_type,
        "sizeBytes": len(data),
        "contentBase64": base64.b64encode(data).decode(),
    }


_IMAGE = _file("image", "image/png", b"not really a png")
_UNREADABLE_PDF = _file("pdf", "application/pdf", b"hello")
_TEXT = _file("text", "text/plain", b"Alpha beta notes")
_READABLE_PDF = _file(
    "pdf", "application/pdf", b"%PDF-1.4\nstream\nBT (Alpha beta) Tj ET\nendstream\n"
)

# A turn on a saved Claude key, asked for by model and by tier. Either one would
# move to DeepSeek V4 Pro, which reads only the text extracted from a file.
_ON_CLAUDE: dict[str, dict[str, Any]] = {
    "model": {"modelId": SONNET},
    "tier": {"tierId": "smart", "providerId": "anthropic"},
}


async def _claude_chat(client: AsyncClient, models: _Models, kind: str) -> str:
    await sign_in(client)
    await _add_key(client, "anthropic")
    body = (
        {"selectedModelId": SONNET} if kind == "model" else {"selectedTierId": "smart"}
    )
    return (await _create(client, **body))["id"]


def _assert_shown_as_failed(frames: dict[str, Any], kind: str) -> None:
    """A named model reports itself; a tier keeps the provider's error."""
    error = frames["error"]
    if kind == "model":
        assert error["code"] == "MODEL_UNAVAILABLE"
        assert error["body"] == "Your message is saved."
    else:
        assert (error["code"], error["body"]) == ("PROVIDER_UPSTREAM", "Down.")


@pytest.mark.parametrize("kind", ["model", "tier"])
@pytest.mark.parametrize(
    ("attachments", "replaced"),
    [
        ([_IMAGE], False),
        ([_UNREADABLE_PDF], False),
        ([_TEXT], True),
        ([_READABLE_PDF], True),
        ([_TEXT, _IMAGE], False),
        ([_READABLE_PDF, _UNREADABLE_PDF], False),
        ([_TEXT, _READABLE_PDF], True),
    ],
    ids=[
        "image",
        "pdf without text",
        "text file",
        "pdf with text",
        "text and image",
        "pdfs with and without text",
        "two readable files",
    ],
)
async def test_a_replacement_takes_over_only_if_it_can_read_every_attachment(
    client: AsyncClient,
    models: _Models,
    kind: str,
    attachments: list[dict[str, Any]],
    replaced: bool,
) -> None:
    chat = await _claude_chat(client, models, kind)
    models.down = {SONNET}

    frames = await _send(
        client,
        chat,
        attachments=[{**a, "id": f"att-{n}"} for n, a in enumerate(attachments)],
        **_ON_CLAUDE[kind],
    )

    assert models.called == ([SONNET, PRO] if replaced else [SONNET])
    if not replaced:
        _assert_shown_as_failed(frames, kind)


@pytest.mark.parametrize(
    "request_body",
    [{"modelId": "gpt-4o"}, {"tierId": "smart", "providerId": "openai"}],
    ids=["model", "tier"],
)
async def test_the_next_provider_that_can_see_the_file_takes_over(
    client: AsyncClient, models: _Models, env: Any, request_body: dict[str, Any]
) -> None:
    env(ANTHROPIC_API_KEY="[REDACTED:api-key]")
    await sign_in(client)
    await _add_key(client, "openai")
    chat = await _create(client, selectedTierId="smart")
    models.down = {"gpt-4o", "gpt-5.4"}

    await _send(client, chat["id"], attachments=[_UNREADABLE_PDF], **request_body)

    # DeepSeek comes first and is passed over.
    assert models.called[1:] == [SONNET]


@pytest.mark.parametrize("kind", ["model", "tier"])
@pytest.mark.parametrize("reuse", ["regenerate", "continueTurn"])
@pytest.mark.parametrize("attachment", [_IMAGE, _TEXT], ids=["image", "text file"])
async def test_a_stored_attachment_keeps_a_replacement_out(
    client: AsyncClient,
    models: _Models,
    session_factory: async_sessionmaker[AsyncSession],
    kind: str,
    reuse: str,
    attachment: dict[str, Any],
) -> None:
    """Only the file's name is stored, so no replacement can read it."""
    chat = await _claude_chat(client, models, kind)
    await _send(client, chat, attachments=[attachment], **_ON_CLAUDE[kind])
    async with session_factory() as session:
        await session.execute(
            update(Message)
            .where(Message.role == "assistant")
            .values(status="stopped")
        )
        await session.commit()
    models.calls.clear()
    models.down = {SONNET}

    frames = await _send(client, chat, **{reuse: True}, **_ON_CLAUDE[kind])

    assert models.called == [SONNET]
    assert "error" in frames


@pytest.mark.parametrize("kind", ["model", "tier"])
@pytest.mark.parametrize("keeps_image", [True, False])
async def test_an_edit_is_judged_by_its_own_attachments(
    client: AsyncClient, models: _Models, kind: str, keeps_image: bool
) -> None:
    chat = await _claude_chat(client, models, kind)
    await _send(client, chat, attachments=[_IMAGE], **_ON_CLAUDE[kind])
    asked = (await client.get(f"/api/conversations/{chat}")).json()["messages"][0]
    models.calls.clear()
    models.down = {SONNET}

    await _send(
        client,
        chat,
        editMessageId=asked["id"],
        attachments=[_IMAGE] if keeps_image else [],
        **_ON_CLAUDE[kind],
    )

    assert models.called == ([SONNET] if keeps_image else [SONNET, PRO])


async def test_research_workers_do_not_move_to_a_model_that_cannot_see_the_image(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Sonnet research is estimated well above the default $2.
    _research(env, AGENTIC_RUN_BUDGET_USD="50")
    chat = await _claude_chat(client, models, "tier")
    # Research on an own key moves only to other saved keys.
    await _add_key(client, "deepseek")
    real_stream = models.stream

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        models.down = (
            {SONNET} if "research sub-agent" in kwargs["user_text"] else set()
        )
        async for event in real_stream(adapter, **kwargs):
            yield event

    monkeypatch.setattr(models, "stream", stream)

    await _send(
        client,
        chat,
        agenticMode="deep_research",
        text=_PROMPT,
        attachments=[_IMAGE],
        **_ON_CLAUDE["tier"],
    )

    assert set(models.called) == {SONNET}


async def test_a_worker_that_had_switched_stays_switched_on_resume(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """It switched while it could read the file; the resume keeps that route."""
    # Sonnet research is estimated well above the default $2.
    _research(env, AGENTIC_RUN_BUDGET_USD="50")
    chat = await _claude_chat(client, models, "tier")
    # Research on an own key moves only to other saved keys.
    await _add_key(client, "deepseek")
    real_stream = models.stream
    asked = False

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        nonlocal asked
        worker = "research sub-agent" in kwargs["user_text"]
        models.down = {SONNET} if worker else set()
        async for event in real_stream(adapter, **kwargs):
            if (
                worker
                and not asked
                and "causes of inflation" in kwargs["user_text"]
                and isinstance(event, Complete)
            ):
                asked = True
                yield ToolCall(
                    id="call_1",
                    name="calendar_create_event",
                    input={"title": "Standup", "startsAt": "2026-12-30T09:00:00Z"},
                )
            yield event

    monkeypatch.setattr(models, "stream", stream)
    paused = await _send(
        client,
        chat,
        agenticMode="deep_research",
        text=_PROMPT,
        attachments=[_TEXT],
        **_ON_CLAUDE["tier"],
    )
    models.calls.clear()

    frames = await _send(
        client,
        chat,
        text="",
        toolApproval={
            "toolCallId": paused["tool_call"]["id"],
            "decision": "approve",
        },
        **_ON_CLAUDE["tier"],
    )

    assert frames["terminal"]["status"] == "done"
    assert models.called[0] == FLASH


async def test_a_plan_approval_resume_keeps_a_replacement_from_the_stored_image(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _research(env, AGENTIC_RUN_BUDGET_USD="50", AGENTIC_PLAN_APPROVAL="true")
    chat = await _claude_chat(client, models, "tier")
    # Research on an own key moves only to other saved keys.
    await _add_key(client, "deepseek")
    real_stream = models.stream

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        models.down = (
            {SONNET} if "research sub-agent" in kwargs["user_text"] else set()
        )
        async for event in real_stream(adapter, **kwargs):
            yield event

    monkeypatch.setattr(models, "stream", stream)
    paused = await _send(
        client,
        chat,
        agenticMode="deep_research",
        text=_PROMPT,
        attachments=[_IMAGE],
        **_ON_CLAUDE["tier"],
    )
    models.calls.clear()

    await _send(
        client,
        chat,
        text="",
        toolApproval={
            "toolCallId": paused["tool_call"]["id"],
            "decision": "approve",
        },
        **_ON_CLAUDE["tier"],
    )

    assert set(models.called) == {SONNET}


# --- The research planner's fallback -----------------------------------------


_QUESTION = "Compare solar and wind | hydro and nuclear"
# Claude Haiku, for the same tokens: 0.1 + 0.05 (USD).
HAIKU_COST = 0.15


def _planner_is_down(
    models: _Models, monkeypatch: pytest.MonkeyPatch, *also: str
) -> list[str]:
    """Fail the planner on V4.1 Flash, and on `also`. Returns who was asked."""
    asked: list[str] = []
    real_stream = models.stream

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        planner = "You are the planner" in kwargs["user_text"]
        models.down = {FLASH, *also} if planner else set()
        if planner:
            asked.append(kwargs["model_id"])
        async for event in real_stream(adapter, **kwargs):
            yield event

    monkeypatch.setattr(models, "stream", stream)
    return asked


async def _research_spend(
    session_factory: async_sessionmaker[AsyncSession],
) -> tuple[float, float]:
    """(what the answer cost, what the person's monthly usage records)."""
    async with session_factory() as session:
        row = (
            await session.execute(select(Message).where(Message.role == "assistant"))
        ).scalar_one()
        rollups = (await session.execute(select(UsageRollup))).scalars().all()
        return row.cost_usd, sum(r.cost_usd for r in rollups)


@pytest.mark.parametrize("planner_fails_too", [False, True])
async def test_a_tier_runs_planner_falls_back_to_the_saved_key(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    planner_fails_too: bool,
) -> None:
    set_pricing_clock(datetime(2026, 12, 26, 12, 0, tzinfo=UTC))
    _research(env)
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedTierId="smart")
    down = [SONNET] if planner_fails_too else []
    asked = _planner_is_down(models, monkeypatch, *down)

    frames = _frames(
        (
            await _post(
                client,
                chat["id"],
                tierId="smart",
                agenticMode="deep_research",
                text=_QUESTION,
            )
        ).text
    )

    assert asked == [FLASH, SONNET]
    assert dict(frames)["terminal"]["status"] == "done"
    workers = [
        d for n, d in frames if n == "subagent_done" and d["role"] == "worker"
    ]
    assert workers
    # The workers and the synthesizer run on the platform key.
    platform = (len(workers) + 1) * FLASH_COST
    total, metered = await _research_spend(session_factory)
    planner = [
        d for n, d in frames if n == "subagent_done" and d["role"] == "orchestrator"
    ]
    if planner_fails_too:
        assert planner == []
        assert total == pytest.approx(platform)
    else:
        attribution = planner[0]["attribution"]
        assert attribution["servedModelLabel"] == "Claude Sonnet 4.6"
        assert attribution["isByok"] is True
        # The run's total, which its budget limits, holds the planner's call.
        assert total == pytest.approx(platform + SONNET_COST)
    assert metered == pytest.approx(platform)


@pytest.mark.parametrize("platform_key", [False, True])
async def test_a_named_models_planner_falls_back_only_to_platform_keys(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    platform_key: bool,
) -> None:
    """The platform pays for this research, so no saved key is used."""
    set_pricing_clock(datetime(2026, 12, 26, 12, 0, tzinfo=UTC))
    if platform_key:
        env(ANTHROPIC_API_KEY="platform-anthropic")
    _research(env)
    await sign_in(client)
    await _add_key(client, "anthropic")
    chat = await _create(client, selectedModelId=PRO)
    asked = _planner_is_down(models, monkeypatch)

    frames = _frames(
        (
            await _post(
                client,
                chat["id"],
                modelId=PRO,
                agenticMode="deep_research",
                text=_QUESTION,
            )
        ).text
    )

    assert asked == ([FLASH, HAIKU] if platform_key else [FLASH])
    assert {call["key"] for call in models.calls} == {None}
    assert dict(frames)["terminal"]["status"] == "done"
    workers = [
        d for n, d in frames if n == "subagent_done" and d["role"] == "worker"
    ]
    assert workers
    due = (len(workers) + 1) * FLASH_COST + (HAIKU_COST if platform_key else 0)
    total, metered = await _research_spend(session_factory)
    assert total == pytest.approx(due)
    assert metered == pytest.approx(due)


# --- Research on the person's own key never moves to a platform key ----------

# A turn on a saved DeepSeek key, asked for by tier and by model. The platform
# holds a Claude key, which comes before a saved OpenAI one in fallback order.
_OWN_DEEPSEEK: dict[str, dict[str, Any]] = {
    "tier": {"tierId": "smart"},
    "model": {"modelId": PRO},
}
_OPENAI_KEY = "sk-openai-fake-12345678"


async def _own_key_chat(
    client: AsyncClient, env: Any, *providers: str, **extra: str
) -> str:
    env(ANTHROPIC_API_KEY="platform-anthropic")
    _research(env, **extra)
    await sign_in(client)
    for provider in providers:
        await _add_key(client, provider)
    return (await _create(client, selectedTierId="smart"))["id"]


def _fail_on_flash(
    models: _Models, monkeypatch: pytest.MonkeyPatch, *, marker: str
) -> None:
    """Fail V4.1 Flash for the calls whose prompt holds `marker`."""
    real_stream = models.stream

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        models.down = {FLASH} if marker in kwargs["user_text"] else set()
        async for event in real_stream(adapter, **kwargs):
            yield event

    monkeypatch.setattr(models, "stream", stream)


async def _platform_usage(
    session_factory: async_sessionmaker[AsyncSession],
) -> float:
    async with session_factory() as session:
        rollups = (await session.execute(select(UsageRollup))).scalars().all()
        return sum(r.cost_usd for r in rollups)


@pytest.mark.parametrize("kind", ["tier", "model"])
@pytest.mark.parametrize("other_key", [False, True])
async def test_the_planner_of_research_on_an_own_key_stays_on_saved_keys(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
    other_key: bool,
) -> None:
    providers = ["deepseek", "openai"] if other_key else ["deepseek"]
    chat = await _own_key_chat(client, env, *providers)
    _fail_on_flash(models, monkeypatch, marker="You are the planner")

    frames = _frames(
        (
            await _post(
                client,
                chat,
                agenticMode="deep_research",
                text=_QUESTION,
                **_OWN_DEEPSEEK[kind],
            )
        ).text
    )

    keys = [call["key"] for call in models.calls]
    assert None not in keys
    assert (_OPENAI_KEY in keys) is other_key
    assert dict(frames)["terminal"]["status"] == "done"
    roles = [d["role"] for n, d in frames if n == "subagent_done"]
    assert "worker" in roles
    # With no key to move to, the question is split without a model.
    assert ("orchestrator" in roles) is other_key
    assert await _platform_usage(session_factory) == 0


@pytest.mark.parametrize("kind", ["tier", "model"])
@pytest.mark.parametrize("other_key", [False, True])
async def test_a_worker_of_research_on_an_own_key_stays_on_saved_keys(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
    other_key: bool,
) -> None:
    providers = ["deepseek", "openai"] if other_key else ["deepseek"]
    chat = await _own_key_chat(client, env, *providers)
    real_stream = models.stream

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        # One of the two workers.
        prompt = kwargs["user_text"]
        failing = "research sub-agent" in prompt and prompt.endswith("causes of inflation")
        models.down = {FLASH} if failing else set()
        async for event in real_stream(adapter, **kwargs):
            yield event

    monkeypatch.setattr(models, "stream", stream)

    frames = _frames(
        (
            await _post(
                client,
                chat,
                agenticMode="deep_research",
                text=_PROMPT,
                **_OWN_DEEPSEEK[kind],
            )
        ).text
    )

    keys = [call["key"] for call in models.calls]
    assert None not in keys
    assert (_OPENAI_KEY in keys) is other_key
    assert dict(frames)["terminal"]["status"] == "done"
    summary = [d for n, d in frames if n == "run_cost"][-1]
    assert summary["partial"] is not other_key
    assert summary["failedWorkerCount"] == (0 if other_key else 1)
    assert await _platform_usage(session_factory) == 0


async def test_a_resumed_research_run_on_an_own_key_stays_on_saved_keys(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    chat = await _own_key_chat(client, env, "deepseek", AGENTIC_PLAN_APPROVAL="true")
    _fail_on_flash(models, monkeypatch, marker="research sub-agent")
    paused = await _send(
        client, chat, tierId="smart", agenticMode="deep_research", text=_PROMPT
    )
    models.calls.clear()

    resumed = await _send(
        client,
        chat,
        tierId="smart",
        text="",
        toolApproval={
            "toolCallId": paused["tool_call"]["id"],
            "decision": "approve",
        },
    )

    assert models.calls
    assert None not in [call["key"] for call in models.calls]
    assert resumed["run_cost"]["partial"] is True
    assert await _platform_usage(session_factory) == 0


@pytest.mark.parametrize(
    ("saved", "request_body", "moved_to"),
    [
        # Auto runs on Flash like research does, and is not research.
        ("deepseek", {"tierId": "auto"}, HAIKU),
        ("anthropic", {"tierId": "smart", "providerId": "anthropic"}, PRO),
    ],
    ids=["auto", "smart"],
)
async def test_an_ordinary_chat_on_an_own_key_can_still_move_to_the_platform(
    client: AsyncClient,
    models: _Models,
    env: Any,
    saved: str,
    request_body: dict[str, Any],
    moved_to: str,
) -> None:
    chat = await _own_key_chat(client, env, saved)
    models.down = {FLASH if saved == "deepseek" else SONNET}

    await _send(client, chat, **request_body)

    assert [call["key"] for call in models.calls][-1] is None
    assert models.called[-1] == moved_to


@pytest.mark.parametrize(
    ("attachment", "moved"), [(_IMAGE, False), (_TEXT, True)], ids=["image", "text"]
)
async def test_the_planner_moves_only_to_a_model_that_can_read_the_attachment(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
    attachment: dict[str, Any],
    moved: bool,
) -> None:
    # Sonnet research is estimated well above the default $2.
    _research(env, AGENTIC_RUN_BUDGET_USD="50")
    await sign_in(client)
    await _add_key(client, "anthropic")
    await _add_key(client, "deepseek")
    chat = await _create(client, selectedTierId="smart")
    asked: list[str] = []
    real_stream = models.stream

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        planner = "You are the planner" in kwargs["user_text"]
        models.down = {SONNET} if planner else set()
        if planner:
            asked.append(kwargs["model_id"])
        async for event in real_stream(adapter, **kwargs):
            yield event

    monkeypatch.setattr(models, "stream", stream)

    await _send(
        client,
        chat["id"],
        agenticMode="deep_research",
        text=_QUESTION,
        attachments=[attachment],
        **_ON_CLAUDE["tier"],
    )

    assert asked[0] == SONNET
    assert len(asked) == (2 if moved else 1)


# --- Resuming a worker that had switched to a platform key --------------------


async def _paused_on_a_platform_key(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
    *,
    own_key: str = "deepseek",
    **first_send: Any,
) -> tuple[str, dict[str, Any]]:
    """A run paused by a release that let own-key research use platform keys.

    Returns the chat and the approval that resumes it.
    """
    # Sonnet research is estimated well above the default $2.
    chat = await _own_key_chat(client, env, own_key, AGENTIC_RUN_BUDGET_USD="50")
    primary = FLASH if own_key == "deepseek" else SONNET
    real_stream = models.stream
    asked = False

    async def stream(adapter: Any, **kwargs: Any) -> Any:
        nonlocal asked
        worker = "research sub-agent" in kwargs["user_text"]
        models.down = {primary} if worker and not asked else set()
        async for event in real_stream(adapter, **kwargs):
            if (
                worker
                and not asked
                and kwargs.get("api_key") is None
                and isinstance(event, Complete)
            ):
                asked = True
                yield ToolCall(
                    id="call_1",
                    name="calendar_create_event",
                    input={"title": "Standup", "startsAt": "2026-12-30T09:00:00Z"},
                )
            yield event

    monkeypatch.setattr(models, "stream", stream)
    select_route = conversations_route._select_fallback_route

    async def before_the_rule(*args: Any, **kwargs: Any) -> Any:
        return await select_route(*args, **{**kwargs, "platform_paid": True})

    monkeypatch.setattr(
        conversations_route, "_select_fallback_route", before_the_rule
    )
    paused = await _send(
        client,
        chat,
        agenticMode="deep_research",
        text=_PROMPT,
        **{**_OWN_DEEPSEEK[kind], **first_send},
    )
    assert None in [call["key"] for call in models.calls]
    monkeypatch.setattr(conversations_route, "_select_fallback_route", select_route)
    monkeypatch.setattr(models, "stream", real_stream)
    models.calls.clear()
    models.down = set()
    approval = {
        "toolCallId": paused["tool_call"]["id"],
        "decision": "approve",
    }
    return chat, approval


@pytest.mark.parametrize("kind", ["tier", "model"])
@pytest.mark.parametrize("other_key", [False, True])
async def test_a_worker_paused_on_a_platform_key_resumes_on_the_runs_own_key(
    client: AsyncClient,
    models: _Models,
    env: Any,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
    other_key: bool,
) -> None:
    chat, approval = await _paused_on_a_platform_key(
        client, models, env, monkeypatch, kind
    )
    if other_key:
        await _add_key(client, "openai")
    spent = await _platform_usage(session_factory)

    frames = await _send(
        client, chat, text="", toolApproval=approval, **_OWN_DEEPSEEK[kind]
    )

    assert frames["terminal"]["status"] == "done"
    assert frames["run_cost"]["partial"] is False
    assert {call["key"] for call in models.calls} == {"sk-deepseek-fake-12345678"}
    assert await _platform_usage(session_factory) == spent


@pytest.mark.parametrize(
    "forced",
    [{"tierId": "pro"}, {"tierId": "smart", "providerId": "openai"}],
    ids=["tier", "provider"],
)
async def test_a_forced_route_is_still_rejected_and_the_chat_stays_usable(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
    forced: dict[str, str],
) -> None:
    chat, approval = await _paused_on_a_platform_key(
        client, models, env, monkeypatch, "tier"
    )
    await _add_key(client, "openai")

    rejected = await _post(client, chat, text="", toolApproval=approval, **forced)

    assert rejected.status_code == 400, rejected.text
    assert "does not match the paused run" in rejected.json()["error"]["body"]
    assert models.calls == []
    # The approval is still open, and nothing holds the chat.
    resumed = await _send(
        client, chat, text="", toolApproval=approval, **_OWN_DEEPSEEK["tier"]
    )
    assert resumed["terminal"]["status"] == "done"
    await _send(client, chat, **_OWN_DEEPSEEK["tier"])


async def test_an_ordinary_send_works_right_after_a_rejected_resume(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    chat, approval = await _paused_on_a_platform_key(
        client, models, env, monkeypatch, "tier"
    )
    rejected = await _post(
        client, chat, text="", toolApproval=approval, tierId="pro"
    )
    assert rejected.status_code == 400, rejected.text

    frames = await _send(client, chat, tierId="smart")

    assert frames["terminal"]["status"] == "done"


async def test_a_resume_on_the_runs_own_key_does_not_hand_a_stored_file_on(
    client: AsyncClient,
    models: _Models,
    env: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    turn = _ON_CLAUDE["tier"]
    chat, approval = await _paused_on_a_platform_key(
        client,
        models,
        env,
        monkeypatch,
        "tier",
        own_key="anthropic",
        attachments=[_TEXT],
        **turn,
    )
    await _add_key(client, "openai")
    models.down = {SONNET}

    await _send(client, chat, text="", toolApproval=approval, **turn)

    assert set(models.called) == {SONNET}
