"""Temporary chats and Compare count toward the monthly platform budget.

Temporary turns, including both Compare sides, must:
- pass the same monthly budget gate as saved chats (guests included);
- add model and search cost to `usage_rollup`;
- persist no conversation, message, title, or other content;
- stay out of the chat list, search, and account export;
- bill stopped, failed, and retried turns the same way saved chats do;
- keep BYOK turns off the platform ledger;
- leave the per-conversation cap unenforced (no persisted cost ledger).
"""

from __future__ import annotations

import asyncio
import json
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.requests import Request

from app.db.models import Conversation, Message, UsageRollup, User
from app.db.repositories import api_keys as api_keys_repo
from app.db.repositories import preferences as preferences_repo
from app.db.repositories import usage as usage_repo
from app.providers.tiers import get_binding
from tests.conftest import sign_in

pytestmark = pytest.mark.asyncio

_TINY_CAP = 0.0000001
_SEARCH_PROMPT = "temporary search budget"


async def _parse_sse_stream(response_text: str) -> list[tuple[str, dict[str, object]]]:
    normalized = response_text.replace("\r\n", "\n").replace("\r", "\n")
    frames: list[tuple[str, dict[str, object]]] = []
    for chunk in normalized.split("\n\n"):
        if not chunk.strip():
            continue
        event_name: str | None = None
        data_payload: str | None = None
        for line in chunk.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                fragment = line[len("data:") :].strip()
                data_payload = (
                    fragment if data_payload is None else data_payload + fragment
                )
        if event_name is None or data_payload is None:
            continue
        try:
            parsed = json.loads(data_payload)
        except json.JSONDecodeError:
            parsed = {}
        frames.append((event_name, parsed))
    return frames


async def _collect_sse(
    client: AsyncClient, url: str, body: dict[str, object]
) -> list[tuple[str, dict[str, object]]]:
    async with client.stream("POST", url, json=body, timeout=15.0) as resp:
        assert resp.status_code == 200, await resp.aread()
        chunks: list[str] = []
        async for chunk in resp.aiter_text():
            chunks.append(chunk)
        return await _parse_sse_stream("".join(chunks))


def _send_body(**overrides: object) -> dict[str, object]:
    body: dict[str, object] = {
        "clientMessageId": str(uuid4()),
        "tierId": "smart",
        "text": "temporary hello",
        "isTemporary": True,
    }
    body.update(overrides)
    return body


async def _current_user_id(
    session_factory: async_sessionmaker[AsyncSession],
) -> object:
    async with session_factory() as session:
        return (await session.execute(select(User))).scalar_one().id


async def _create_temporary(client: AsyncClient) -> str:
    created = await client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": True},
    )
    assert created.status_code == 201, created.text
    return str(created.json()["id"])


async def _set_user_budget(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    user_id: object,
    monthly_budget_usd: float | None,
    per_conversation_budget_usd: float | None = None,
) -> None:
    async with session_factory() as session:
        prefs = await preferences_repo.get_or_default(session, user_id)  # type: ignore[arg-type]
        updated = prefs.model_copy(
            update={
                "monthly_budget_usd": monthly_budget_usd,
                "per_conversation_budget_usd": per_conversation_budget_usd,
            }
        )
        await preferences_repo.upsert(session, user_id, updated)  # type: ignore[arg-type]
        await session.commit()


async def _rollup(
    session_factory: async_sessionmaker[AsyncSession],
) -> UsageRollup | None:
    async with session_factory() as session:
        return (await session.execute(select(UsageRollup))).scalar_one_or_none()


async def _assert_no_persisted_chat(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    prompt: str,
) -> None:
    async with session_factory() as session:
        convos = (await session.execute(select(Conversation))).scalars().all()
        msgs = (await session.execute(select(Message))).scalars().all()
        assert convos == []
        assert msgs == []
        for row in convos:
            assert prompt not in (row.title or "")
        for row in msgs:
            blob = json.dumps(row.parts)
            assert prompt not in blob


async def _assert_hidden_from_list_search_export(
    client: AsyncClient,
    *,
    prompt: str,
) -> None:
    bootstrap = await client.get("/api/bootstrap")
    assert bootstrap.status_code == 200, bootstrap.text
    conversations = bootstrap.json().get("conversations") or []
    assert conversations == []

    search = await client.get("/api/conversations/search", params={"q": prompt})
    assert search.status_code == 200, search.text
    assert search.json() == []

    export = await client.get("/api/account/export")
    assert export.status_code == 200, export.text
    payload = export.json()
    assert payload.get("conversations") == []
    dumped = json.dumps(payload)
    assert prompt not in dumped


def _terminal_cost(frames: list[tuple[str, dict[str, object]]]) -> float:
    assert frames[-1][0] == "terminal"
    attribution = frames[-1][1]["attribution"]
    assert isinstance(attribution, dict)
    cost = attribution["costUsd"]
    assert isinstance(cost, (int, float))
    return float(cost)


# Usage recording --------------------------------------------------------------


async def test_temporary_turn_records_usage_without_persisting_chat(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    conv_id = await _create_temporary(client)
    prompt = "secret temporary prompt xyz"
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text=prompt),
    )
    cost = _terminal_cost(frames)
    assert cost > 0

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 1
    assert float(rollup.cost_usd) == pytest.approx(cost)

    await _assert_no_persisted_chat(session_factory, prompt=prompt)
    await _assert_hidden_from_list_search_export(client, prompt=prompt)


async def test_temporary_search_turn_records_model_and_search_cost(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await sign_in(client)
    conv_id = await _create_temporary(client)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text=_SEARCH_PROMPT, webSearch=True),
    )
    assert "sources" in [name for name, _ in frames]
    cost = _terminal_cost(frames)
    assert cost > 0

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 1
    assert float(rollup.cost_usd) == pytest.approx(cost)
    await _assert_no_persisted_chat(session_factory, prompt=_SEARCH_PROMPT)


async def test_compare_sides_each_record_usage(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await sign_in(client)
    prompt = "compare both sides budget"
    costs: list[float] = []
    for _ in range(2):
        conv_id = await _create_temporary(client)
        frames = await _collect_sse(
            client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(text=prompt, webSearch=True),
        )
        costs.append(_terminal_cost(frames))

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 2
    assert float(rollup.cost_usd) == pytest.approx(sum(costs))
    await _assert_no_persisted_chat(session_factory, prompt=prompt)
    await _assert_hidden_from_list_search_export(client, prompt=prompt)


async def test_concurrent_compare_sides_neither_lose_nor_double_count(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await sign_in(client)
    left_id = await _create_temporary(client)
    right_id = await _create_temporary(client)
    prompt = "concurrent compare budget"

    left, right = await asyncio.gather(
        _collect_sse(
            client,
            f"/api/conversations/{left_id}/messages",
            _send_body(text=prompt, tierId="fast"),
        ),
        _collect_sse(
            client,
            f"/api/conversations/{right_id}/messages",
            _send_body(text=prompt, tierId="smart"),
        ),
    )
    total = _terminal_cost(left) + _terminal_cost(right)

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 2
    assert float(rollup.cost_usd) == pytest.approx(total)
    await _assert_no_persisted_chat(session_factory, prompt=prompt)


async def test_guest_temporary_turn_records_usage(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    conv_id = await _create_temporary(client)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    cost = _terminal_cost(frames)
    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 1
    assert float(rollup.cost_usd) == pytest.approx(cost)


# Monthly budget gate ----------------------------------------------------------


async def test_temporary_turn_refused_when_monthly_budget_spent(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    await _set_user_budget(
        session_factory, user_id=user_id, monthly_budget_usd=_TINY_CAP
    )

    saved = await client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": False},
    )
    saved_id = saved.json()["id"]
    await _collect_sse(
        client,
        f"/api/conversations/{saved_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "spend the budget",
        },
    )

    persisted = await client.post(
        f"/api/conversations/{saved_id}/messages",
        json={
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "saved over budget",
        },
    )
    assert persisted.status_code == 429, persisted.text
    assert persisted.json()["error"]["code"] == "PLATFORM_BUDGET_EXCEEDED"
    assert persisted.json()["error"]["title"] == "Usage limit reached"

    temp_id = await _create_temporary(client)
    refused = await client.post(
        f"/api/conversations/{temp_id}/messages",
        json=_send_body(text="temp over budget", webSearch=True),
    )
    assert refused.status_code == 429, refused.text
    payload = refused.json()
    assert payload["error"]["code"] == "PLATFORM_BUDGET_EXCEEDED"
    assert payload["error"]["title"] == "Usage limit reached"
    assert payload["error"]["body"] == "You've reached your usage budget for this period."


async def test_compare_sides_refused_when_monthly_budget_spent(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await sign_in(client)
    user_id = await _current_user_id(session_factory)
    await _set_user_budget(
        session_factory, user_id=user_id, monthly_budget_usd=_TINY_CAP
    )
    first_id = await _create_temporary(client)
    await _collect_sse(
        client,
        f"/api/conversations/{first_id}/messages",
        _send_body(text="spend via compare"),
    )

    left_id = await _create_temporary(client)
    right_id = await _create_temporary(client)
    left = await client.post(
        f"/api/conversations/{left_id}/messages",
        json=_send_body(text="compare over budget"),
    )
    right = await client.post(
        f"/api/conversations/{right_id}/messages",
        json=_send_body(text="compare over budget"),
    )
    assert left.status_code == 429, left.text
    assert right.status_code == 429, right.text
    assert left.json()["error"]["code"] == "PLATFORM_BUDGET_EXCEEDED"
    assert right.json()["error"]["code"] == "PLATFORM_BUDGET_EXCEEDED"


async def test_guest_temporary_turn_refused_when_monthly_budget_spent(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        await usage_repo.increment_for_period(
            session,
            user_id=user_id,  # type: ignore[arg-type]
            used_delta=1,
            cost_usd_delta=1.0,
        )
        await session.commit()
    await _set_user_budget(
        session_factory, user_id=user_id, monthly_budget_usd=_TINY_CAP
    )

    temp_id = await _create_temporary(client)
    refused = await client.post(
        f"/api/conversations/{temp_id}/messages",
        json=_send_body(),
    )
    assert refused.status_code == 429, refused.text
    assert refused.json()["error"]["code"] == "PLATFORM_BUDGET_EXCEEDED"


async def test_temporary_byok_turn_exempt_from_monthly_budget(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    binding = get_binding("smart")
    assert binding is not None

    async with session_factory() as session:
        user = User(is_anonymous=False, name="Upgraded", email="byok-temp@example.com")
        session.add(user)
        await session.commit()
        await session.refresh(user)
        await api_keys_repo.upsert(
            session,
            user_id=user.id,
            provider=binding.provider_id,
            raw_api_key="sk-test-byok-temp-1234",
        )
        await usage_repo.increment_for_period(
            session, user_id=user.id, used_delta=1, cost_usd_delta=1.0
        )
        await session.commit()
        byok_user_id = user.id

    await _set_user_budget(
        session_factory, user_id=byok_user_id, monthly_budget_usd=_TINY_CAP
    )

    from tests.test_budget import _session_cookie_for

    cookie_name, cookie_value = await _session_cookie_for(
        session_factory, byok_user_id
    )
    client.cookies.set(cookie_name, cookie_value)

    temp_id = await _create_temporary(client)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{temp_id}/messages",
        _send_body(),
    )
    assert frames[-1][0] == "terminal"
    attribution = frames[-1][1]["attribution"]
    assert isinstance(attribution, dict)
    assert attribution["isByok"] is True

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert float(rollup.cost_usd) == pytest.approx(1.0)
    assert rollup.used == 2
    assert rollup.is_byok is True


async def test_per_conversation_budget_does_not_apply_to_temporary_chats(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Temporary chats have no persisted cost ledger, so the per-conversation
    cap cannot be enforced without storing more than usage and cost.
    """
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    await _set_user_budget(
        session_factory,
        user_id=user_id,
        monthly_budget_usd=None,
        per_conversation_budget_usd=_TINY_CAP,
    )
    conv_id = await _create_temporary(client)
    first = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text="first temp turn"),
    )
    assert first[-1][0] == "terminal"
    second = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text="second temp turn"),
    )
    assert second[-1][0] == "terminal"
    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 2


# Stopped, failed, retried -----------------------------------------------------


async def test_stopped_temporary_turn_records_usage(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    polls = {"n": 0}

    async def _fake_is_disconnected(self: Request) -> bool:
        polls["n"] += 1
        return polls["n"] > 2

    monkeypatch.setattr(Request, "is_disconnected", _fake_is_disconnected)

    await client.get("/api/bootstrap")
    conv_id = await _create_temporary(client)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text="SLOW: stop this temporary turn"),
    )
    assert all(name != "terminal" for name, _ in frames)

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 1
    assert float(rollup.cost_usd) >= 0
    await _assert_no_persisted_chat(
        session_factory, prompt="SLOW: stop this temporary turn"
    )


async def test_failed_temporary_turn_records_usage(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    conv_id = await _create_temporary(client)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text="FORCE_ERROR: blow up temporary"),
    )
    assert frames[-1][0] == "error"

    rollup = await _rollup(session_factory)
    assert rollup is not None
    assert rollup.used == 1
    await _assert_no_persisted_chat(
        session_factory, prompt="FORCE_ERROR: blow up temporary"
    )


async def test_retried_temporary_turn_bills_the_retry_generation(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A failed temporary turn is billed; a later retry is a new generation.

    Saved chats bill a failed turn, then bill regenerate/retry as another
    generation. Temporary chats cannot replay a stored answer, so the retry
    is a new billed generation and must not rewrite the first increment.
    """
    await client.get("/api/bootstrap")
    conv_id = await _create_temporary(client)
    failed = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text="FORCE_ERROR: blow up temporary"),
    )
    assert failed[-1][0] == "error"
    after_fail = await _rollup(session_factory)
    assert after_fail is not None
    assert after_fail.used == 1
    fail_cost = float(after_fail.cost_usd)

    retry = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(text="retry after temporary failure"),
    )
    retry_cost = _terminal_cost(retry)
    after_retry = await _rollup(session_factory)
    assert after_retry is not None
    assert after_retry.used == 2
    assert float(after_retry.cost_usd) == pytest.approx(fail_cost + retry_cost)
