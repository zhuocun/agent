"""Review findings for Continue-in-place: empty, citations, receipt, votes, run cost."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.db.models import Message, UsageRollup
from app.messages.continue_in_place import merge_continue_parts
from app.providers.pricing import set_pricing_clock
from app.runtime.answer_policy import EMPTY_REPLY_FALLBACK
from tests.conftest import sign_in
from tests.test_messages_stream import (
    _collect_sse,
    _current_user_id,
    _mark_trailing_assistant_stopped,
    _seed_conversation,
)

pytestmark = pytest.mark.asyncio

_OFF_PEAK = datetime(2026, 12, 26, 12, 0, tzinfo=UTC)
_PEAK = datetime(2026, 12, 21, 6, 0, tzinfo=UTC)


async def _assistant_rows(
    session_factory: async_sessionmaker[AsyncSession], conv_id: str
) -> list[Message]:
    async with session_factory() as session:
        return list(
            (
                await session.execute(
                    select(Message)
                    .where(
                        Message.conversation_id == UUID(conv_id),
                        Message.role == "assistant",
                    )
                    .order_by(Message.created_at.asc(), Message.id.asc())
                )
            )
            .scalars()
            .all()
        )


def _main_text(parts: object) -> str:
    if not isinstance(parts, list):
        return ""
    return "".join(
        str(part.get("text", ""))
        for part in parts
        if isinstance(part, dict)
        and part.get("type") == "text"
        and part.get("subagentId") is None
    )


async def _stop_after(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    *,
    text: str,
    extra: dict[str, object] | None = None,
) -> tuple[object, str, str, Message]:
    await client.get("/api/bootstrap")
    if extra and extra.get("webSearch") is True:
        await sign_in(client)
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)
    body: dict[str, object] = {
        "clientMessageId": str(uuid4()),
        "tierId": "smart",
        "text": text,
    }
    if extra:
        body.update(extra)
    first = await _collect_sse(client, f"/api/conversations/{conv_id}/messages", body)
    assert next(p for n, p in first if n == "terminal")
    await _mark_trailing_assistant_stopped(session_factory, conv_id)
    original = (await _assistant_rows(session_factory, conv_id))[0]
    return user_id, conv_id, str(original.id), original


def _breakdown_explains_total(attribution: dict[str, object], total: float) -> None:
    breakdown = attribution["breakdown"]
    assert isinstance(breakdown, dict)
    calls = attribution.get("callBreakdowns")
    if isinstance(calls, list) and len(calls) > 1:
        rates = {
            (call.get("listPriceInPerM"), call.get("listPriceOutPerM"))
            for call in calls
            if isinstance(call, dict)
        }
        summed = sum(
            float(call["subtotalUsd"])
            for call in calls
            if isinstance(call, dict)
        )
        assert summed == pytest.approx(total)
        if len(rates) > 1:
            assert len(calls) >= 2
            return
    assert float(breakdown["subtotalUsd"]) == pytest.approx(total)
    tokens = (
        int(breakdown["inputTokens"])
        + int(breakdown["outputTokens"])
        + int(breakdown["reasoningTokens"])
    )
    assert tokens > 0


async def test_empty_continue_keeps_original_text_and_stopped_status(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    user_id, conv_id, stopped_id, original = await _stop_after(
        client, session_factory, text="EMPTY_CONTINUE: stop then continue"
    )
    original_text = _main_text(original.parts)
    original_cost = original.cost_usd
    continued = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    assert next(p for n, p in continued if n == "terminal")["messageId"] == stopped_id
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    assert grown.status == "stopped"
    assert _main_text(grown.parts) == original_text
    assert EMPTY_REPLY_FALLBACK not in _main_text(grown.parts)
    assert grown.cost_usd is not None and original_cost is not None
    assert grown.cost_usd > original_cost
    attribution = grown.attribution or {}
    _breakdown_explains_total(attribution, float(grown.cost_usd))

    async with session_factory() as session:
        user_row = (
            await session.execute(
                select(Message).where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "user",
                )
            )
        ).scalar_one()
        user_row.parts = [{"type": "text", "text": "hello"}]
        await session.commit()
        used_before_retry = (
            await session.execute(
                select(UsageRollup.used).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()

    retried = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    assert next(p for n, p in retried if n == "terminal")["messageId"] == stopped_id
    retried_row = (await _assistant_rows(session_factory, conv_id))[0]
    assert retried_row.status == "done"
    assert "…continued: " in _main_text(retried_row.parts)
    async with session_factory() as session:
        used_after_retry = (
            await session.execute(
                select(UsageRollup.used).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        assert used_after_retry == used_before_retry + 1


async def test_empty_unbilled_continue_keeps_the_original_receipt(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _stopped_id, original = await _stop_after(
        client, session_factory, text="EMPTY_CONTINUE_FREE: stop then continue"
    )
    original_cost = original.cost_usd
    original_attribution = dict(original.attribution or {})
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    assert grown.status == "stopped"
    assert grown.cost_usd == original_cost
    assert grown.attribution == original_attribution


async def test_search_continue_gives_each_source_a_unique_id(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, stopped_id, original = await _stop_after(
        client,
        session_factory,
        text="search then continue",
        extra={"webSearch": True},
    )
    original_sources = next(
        part
        for part in original.parts
        if isinstance(part, dict) and part.get("type") == "sources"
    )
    original_ids = [item["id"] for item in original_sources["items"]]
    continued = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
            "webSearch": True,
        },
    )
    assert next(p for n, p in continued if n == "terminal")["messageId"] == stopped_id
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    sources = next(
        part
        for part in grown.parts
        if isinstance(part, dict) and part.get("type") == "sources"
    )
    ids = [item["id"] for item in sources["items"]]
    urls = [item["url"] for item in sources["items"]]
    assert ids == list(range(1, len(ids) + 1))
    assert len(ids) == len(set(ids))
    assert ids[: len(original_ids)] == original_ids
    original_urls = {item["url"] for item in original_sources["items"]}
    continuation_url = next(url for url in urls if url not in original_urls)
    continuation_id = next(
        item["id"] for item in sources["items"] if item["url"] == continuation_url
    )
    text = _main_text(grown.parts)
    original_text = _main_text(original.parts)
    continuation_text = text[len(original_text) :]
    remapped_pair = f"[{continuation_id}][{continuation_id + 1}]"
    assert f"See continuation [{continuation_id}]." in text
    assert "See continuation [1]." not in text or continuation_id == 1
    assert remapped_pair in continuation_text
    assert "[1][2]" not in continuation_text
    assert "[1][5]" not in continuation_text


def _stream_addition(
    frames: list[tuple[str, dict[str, object]]],
) -> list[dict[str, object]]:
    text = "".join(
        str(payload.get("text", ""))
        for name, payload in frames
        if name == "answer_delta" and payload.get("subagentId") is None
    )
    sources = next((payload for name, payload in frames if name == "sources"), None)
    parts: list[dict[str, object]] = []
    if text:
        parts.append({"type": "text", "text": text})
    if sources is not None:
        parts.append(
            {
                "type": "sources",
                "items": sources.get("items", []),
                "requested": True,
            }
        )
    return parts


async def test_search_continue_stream_save_and_reload_agree(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _stopped_id, original = await _stop_after(
        client,
        session_factory,
        text="search then continue",
        extra={"webSearch": True},
    )
    original_text = _main_text(original.parts)
    continued = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
            "webSearch": True,
        },
    )
    streamed_addition = _stream_addition(continued)
    streamed_raw = next(
        str(part["text"]) for part in streamed_addition if part["type"] == "text"
    )
    assert "[1][2]" in streamed_raw
    streamed = _main_text(merge_continue_parts(original.parts, streamed_addition))
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    saved = _main_text(grown.parts)
    listed = await client.get(f"/api/conversations/{conv_id}")
    reloaded = _main_text(
        next(m for m in listed.json()["messages"] if m["role"] == "assistant")["parts"]
    )
    assert streamed == saved == reloaded
    assert saved.startswith(original_text)
    continuation = saved[len(original_text) :]
    assert "[4][5]" in continuation
    assert "[1][2]" not in continuation
    assert "[1][5]" not in continuation

    await _mark_trailing_assistant_stopped(session_factory, conv_id)
    after_first = (await _assistant_rows(session_factory, conv_id))[0]
    second = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
            "webSearch": True,
        },
    )
    second_streamed = _main_text(
        merge_continue_parts(after_first.parts, _stream_addition(second))
    )
    grown_again = (await _assistant_rows(session_factory, conv_id))[0]
    saved_again = _main_text(grown_again.parts)
    listed_again = await client.get(f"/api/conversations/{conv_id}")
    reloaded_again = _main_text(
        next(m for m in listed_again.json()["messages"] if m["role"] == "assistant")[
            "parts"
        ]
    )
    assert second_streamed == saved_again == reloaded_again
    assert saved_again.startswith(saved)
    second_continuation = saved_again[len(saved) :]
    sources_again = next(
        part
        for part in grown_again.parts
        if isinstance(part, dict) and part.get("type") == "sources"
    )
    first_urls = {
        item["url"]
        for item in next(
            part
            for part in original.parts
            if isinstance(part, dict) and part.get("type") == "sources"
        )["items"]
    }
    second_ids = [
        item["id"]
        for item in sources_again["items"]
        if item["url"] not in first_urls
    ]
    remapped_pair = f"[{second_ids[0]}][{second_ids[1]}]"
    assert remapped_pair in second_continuation
    assert "[1][2]" not in second_continuation
    assert "[1][5]" not in second_continuation
    assert saved[len(original_text) :].count("[4][5]") == 1


async def test_continue_receipt_tokens_and_rates_explain_the_total(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _stopped_id, original = await _stop_after(
        client, session_factory, text="hello"
    )
    first = dict((original.attribution or {}).get("breakdown") or {})
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    attribution = grown.attribution or {}
    breakdown = attribution["breakdown"]
    assert grown.cost_usd is not None
    _breakdown_explains_total(attribution, float(grown.cost_usd))
    assert breakdown["inputTokens"] == first["inputTokens"] + 50
    assert breakdown["outputTokens"] == first["outputTokens"] + 100
    assert breakdown["listPriceInPerM"] == first["listPriceInPerM"]
    listed = await client.get(f"/api/conversations/{conv_id}")
    assistant = next(m for m in listed.json()["messages"] if m["role"] == "assistant")
    _breakdown_explains_total(assistant["attribution"], float(assistant["attribution"]["costUsd"]))


async def test_peak_boundary_continue_names_both_calls(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    set_pricing_clock(_OFF_PEAK)
    _user_id, conv_id, _stopped_id, original = await _stop_after(
        client, session_factory, text="hello"
    )
    first_rates = (
        (original.attribution or {}).get("breakdown") or {}
    ).get("listPriceInPerM")
    set_pricing_clock(_PEAK)
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    attribution = grown.attribution or {}
    calls = attribution.get("callBreakdowns")
    assert isinstance(calls, list) and len(calls) == 2
    assert calls[0]["listPriceInPerM"] == first_rates
    assert calls[1]["listPriceInPerM"] != first_rates
    assert grown.cost_usd == pytest.approx(
        float(calls[0]["subtotalUsd"]) + float(calls[1]["subtotalUsd"])
    )


async def test_failed_unbilled_continue_keeps_the_original_receipt(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _stopped_id, original = await _stop_after(
        client, session_factory, text="hello"
    )
    original_attribution = dict(original.attribution or {})
    original_cost = original.cost_usd
    async with session_factory() as session:
        user_row = (
            await session.execute(
                select(Message).where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "user",
                )
            )
        ).scalar_one()
        user_row.parts = [{"type": "text", "text": "FORCE_ERROR: blow up mid-stream"}]
        await session.commit()
    failed = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    assert [name for name, _payload in failed][-1] == "error"
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    assert grown.status == "stopped"
    assert grown.cost_usd == original_cost
    assert grown.attribution == original_attribution


async def test_conversation_get_returns_the_owners_vote_and_share_hides_it(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, stopped_id, _original = await _stop_after(
        client, session_factory, text="hello"
    )
    vote = await client.post(
        f"/api/messages/{stopped_id}/feedback", json={"feedback": "up"}
    )
    assert vote.status_code == 204
    listed = await client.get(f"/api/conversations/{conv_id}")
    assistant = next(m for m in listed.json()["messages"] if m["role"] == "assistant")
    assert assistant["feedback"] == "up"

    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    listed_after = await client.get(f"/api/conversations/{conv_id}")
    assistant_after = next(
        m for m in listed_after.json()["messages"] if m["role"] == "assistant"
    )
    assert assistant_after["feedback"] == "up"

    share = await client.post(f"/api/conversations/{conv_id}/share")
    token = share.json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    public_assistant = next(
        m for m in public.json()["messages"] if m["role"] == "assistant"
    )
    assert "feedback" not in public_assistant


@pytest.fixture
def agentic_env() -> Iterator[None]:
    keys = {
        "TOOLS_ENABLED": "true",
        "AGENTIC_ENABLED": "true",
        "AGENTIC_PLAN_APPROVAL": "false",
    }
    prior = {key: os.environ.get(key) for key in keys}
    os.environ.update(keys)
    get_settings.cache_clear()
    try:
        yield
    finally:
        for key, value in prior.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        get_settings.cache_clear()


@pytest.fixture
async def agentic_client(
    agentic_env: None,
    session_factory: async_sessionmaker[AsyncSession],
) -> AsyncIterator[AsyncClient]:
    from app.db.session import get_db
    from app.main import create_app
    from app.middleware.ratelimit import limiter
    from app.routes.conversations import _TEMP_IDS
    from app.streaming import replay_registry, stop_registry

    _TEMP_IDS.clear()
    stop_registry._STOP_REQUESTS.clear()
    replay_registry._BUFFERS.clear()
    storage = limiter._storage
    if hasattr(storage, "storage"):
        storage.storage.clear()
    app_: FastAPI = create_app()

    async def _get_db_override() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app_.dependency_overrides[get_db] = _get_db_override
    transport = ASGITransport(app=app_)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        await sign_in(client_)
        yield client_


async def test_deep_research_continue_keeps_worker_text_out_and_sums_run_cost(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, stopped_id, original = await _stop_after(
        agentic_client,
        session_factory,
        text="DEEP_RESEARCH: alpha topic | beta topic",
        extra={"agenticMode": "deep_research"},
    )
    original_main = _main_text(original.parts)
    worker_texts = [
        str(part.get("text", ""))
        for part in original.parts
        if isinstance(part, dict)
        and part.get("type") == "text"
        and part.get("subagentId") not in (None, "aggregator", "primary")
    ]
    continued = await _collect_sse(
        agentic_client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
            "continueInPlace": True,
            "agenticMode": "deep_research",
        },
    )
    assert next(p for n, p in continued if n == "terminal")["messageId"] == stopped_id
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    main = _main_text(grown.parts)
    assert original_main in main
    for worker in worker_texts:
        if worker.strip():
            assert worker not in main
    summaries = [
        part
        for part in grown.parts
        if isinstance(part, dict) and part.get("type") == "agentic_run_summary"
    ]
    assert len(summaries) == 1
    assert grown.cost_usd is not None
    assert summaries[0].get("subtotalUsd") == pytest.approx(grown.cost_usd)
