"""Continue can grow the stopped assistant row instead of inserting another."""

from __future__ import annotations

from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Message, UsageRollup
from app.db.repositories import messages as messages_repo
from tests.test_messages_stream import (
    _collect_sse,
    _current_user_id,
    _mark_trailing_assistant_stopped,
    _seed_conversation,
)

pytestmark = pytest.mark.asyncio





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


def _answer_text(parts: object) -> str:
    if not isinstance(parts, list):
        return ""
    return "".join(
        str(part.get("text", ""))
        for part in parts
        if isinstance(part, dict) and part.get("type") == "text"
    )


async def _stop_after_hello(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> tuple[object, str, str, str]:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)
    first = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {"clientMessageId": str(uuid4()), "tierId": "smart", "text": "hello"},
    )
    user_msg_id = next(p for n, p in first if n == "submitted")["messageId"]
    stopped_id, _responds_to = await _mark_trailing_assistant_stopped(
        session_factory, conv_id
    )
    original = (await _assistant_rows(session_factory, conv_id))[0]
    return user_id, conv_id, str(user_msg_id), stopped_id + "|" + _answer_text(original.parts)


async def test_continue_in_place_grows_the_same_assistant_row(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    user_id, conv_id, user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, original_text = packed.split("|", 1)

    async with session_factory() as session:
        used_before = (
            await session.execute(
                select(UsageRollup.used).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        cost_before = (
            await session.execute(
                select(UsageRollup.cost_usd).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        original_cost = (
            await session.execute(
                select(Message.cost_usd).where(Message.id == UUID(stopped_id))
            )
        ).scalar_one()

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
    submitted = next(p for n, p in continued if n == "submitted")
    terminal = next(p for n, p in continued if n == "terminal")
    assert submitted["messageId"] == user_msg_id
    assert terminal["messageId"] == stopped_id
    answer = "".join(str(p.get("text", "")) for n, p in continued if n == "answer_delta")
    assert answer.startswith("…continued: ")

    rows = await _assistant_rows(session_factory, conv_id)
    assert len(rows) == 1
    grown = rows[0]
    assert str(grown.id) == stopped_id
    assert grown.status == "done"
    joined = _answer_text(grown.parts)
    assert original_text in joined
    assert "…continued: " in joined
    assert grown.cost_usd is not None
    assert original_cost is not None
    assert grown.cost_usd > original_cost
    attribution = grown.attribution or {}
    assert attribution.get("costUsd") == grown.cost_usd

    listed = await client.get(f"/api/conversations/{conv_id}")
    assistants = [m for m in listed.json()["messages"] if m["role"] == "assistant"]
    assert len(assistants) == 1
    assert assistants[0]["id"] == stopped_id

    share = await client.post(f"/api/conversations/{conv_id}/share")
    assert share.status_code == 200
    token = share.json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    public_assistants = [
        m for m in public.json()["messages"] if m["role"] == "assistant"
    ]
    assert len(public_assistants) == 1
    public_text = _answer_text(public_assistants[0]["parts"])
    assert "…continued: " in public_text

    export = await client.get("/api/account/export")
    assert export.status_code == 200
    exported = next(
        conversation
        for conversation in export.json()["conversations"]
        if conversation["id"] == conv_id
    )
    exported_assistants = [
        m for m in exported["messages"] if m["role"] == "assistant"
    ]
    assert len(exported_assistants) == 1

    search = await client.get("/api/conversations/search", params={"q": "continued"})
    assert search.status_code == 200
    assert any(hit["id"] == conv_id for hit in search.json())

    follow = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "what did you just say?",
        },
    )
    assert next(p for n, p in follow if n == "terminal")

    async with session_factory() as session:
        used_after = (
            await session.execute(
                select(UsageRollup.used).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        cost_after = (
            await session.execute(
                select(UsageRollup.cost_usd).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        assert used_after == used_before + 2
        assert cost_after > cost_before

        history_rows = (
            await session.execute(
                select(Message)
                .where(Message.conversation_id == UUID(conv_id))
                .order_by(Message.created_at.asc(), Message.id.asc())
            )
        ).scalars().all()
        history_assistants = [row for row in history_rows if row.role == "assistant"]
        assert len(history_assistants) == 2
        assert "Continue your previous response" not in _answer_text(
            history_assistants[0].parts
        )
        history = await messages_repo.load_history(session, UUID(conv_id))
        assistant_history = [item.text for item in history if item.role == "assistant"]
        assert assistant_history[0].count("…continued: ") == 1
        assert all(
            item.role != "user" or "Continue your previous" not in item.text
            for item in history
        )

    vote = await client.post(
        f"/api/messages/{stopped_id}/feedback", json={"feedback": "up"}
    )
    assert vote.status_code == 204
    branched = await client.post(
        f"/api/conversations/{conv_id}/branch",
        json={"messageId": stopped_id},
    )
    assert branched.status_code == 201, branched.text
    branch_assistants = [
        message
        for message in branched.json()["messages"]
        if message["role"] == "assistant"
    ]
    assert len(branch_assistants) == 1
    assert "…continued: " in _answer_text(branch_assistants[0]["parts"])


async def test_continue_without_in_place_flag_keeps_two_assistant_rows(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A client from before the deploy still gets the two-message Continue."""
    _user_id, conv_id, _user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, _original = packed.split("|", 1)
    continued = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored on continue",
            "continueTurn": True,
        },
    )
    terminal = next(p for n, p in continued if n == "terminal")
    assert terminal["messageId"] != stopped_id
    rows = await _assistant_rows(session_factory, conv_id)
    assert len(rows) == 2
    assert str(rows[0].id) == stopped_id
    assert rows[0].status == "stopped"


async def test_failed_continue_in_place_keeps_original_and_allows_retry(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, original_text = packed.split("|", 1)
    async with session_factory() as session:
        row = (
            await session.execute(
                select(Message)
                .where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "user",
                )
                .limit(1)
            )
        ).scalar_one()
        row.parts = [{"type": "text", "text": "FORCE_ERROR: blow up mid-stream"}]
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

    rows = await _assistant_rows(session_factory, conv_id)
    assert len(rows) == 1
    assert str(rows[0].id) == stopped_id
    assert rows[0].status == "stopped"
    kept = _answer_text(rows[0].parts)
    assert original_text in kept
    assert kept.count("…continued: ") == 1

    async with session_factory() as session:
        history = await messages_repo.load_history(session, UUID(conv_id))
        trailing = [item.text for item in history if item.role == "assistant"][-1]
        assert trailing == kept
        user_row = (
            await session.execute(
                select(Message)
                .where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "user",
                )
                .limit(1)
            )
        ).scalar_one()
        user_row.parts = [{"type": "text", "text": "hello"}]
        await session.commit()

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
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    grown_text = _answer_text(grown.parts)
    assert grown.status == "done"
    assert grown_text.startswith(kept)
    assert grown_text.count("…continued: ") == 1
    assert "and here is the rest of the answer." in grown_text


async def test_two_partial_continue_failures_then_retry_keeps_one_prefix(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, original_text = packed.split("|", 1)
    async with session_factory() as session:
        row = (
            await session.execute(
                select(Message)
                .where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "user",
                )
                .limit(1)
            )
        ).scalar_one()
        row.parts = [{"type": "text", "text": "FORCE_ERROR: blow up mid-stream"}]
        await session.commit()

    first_fail = await _collect_sse(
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
    assert [name for name, _payload in first_fail][-1] == "error"
    after_first = (await _assistant_rows(session_factory, conv_id))[0]
    first_text = _answer_text(after_first.parts)
    assert after_first.status == "stopped"
    assert original_text in first_text
    assert first_text.count("…continued: ") == 1

    second_fail = await _collect_sse(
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
    assert [name for name, _payload in second_fail][-1] == "error"
    after_second = (await _assistant_rows(session_factory, conv_id))[0]
    second_text = _answer_text(after_second.parts)
    assert after_second.status == "stopped"
    assert str(after_second.id) == stopped_id
    assert second_text.startswith(first_text)
    assert second_text.count("…continued: ") == 1
    assert "still going. " in second_text

    async with session_factory() as session:
        history = await messages_repo.load_history(session, UUID(conv_id))
        trailing = [item.text for item in history if item.role == "assistant"][-1]
        assert trailing == second_text
        user_row = (
            await session.execute(
                select(Message)
                .where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "user",
                )
                .limit(1)
            )
        ).scalar_one()
        user_row.parts = [{"type": "text", "text": "hello"}]
        await session.commit()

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
    grown = (await _assistant_rows(session_factory, conv_id))[0]
    grown_text = _answer_text(grown.parts)
    assert grown.status == "done"
    assert grown_text.startswith(second_text)
    assert grown_text.count("…continued: ") == 1
    assert "still going. " in grown_text
    assert "and here is the rest of the answer." in grown_text


async def test_continue_in_place_replay_does_not_charge_twice(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    user_id, conv_id, _user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, _original = packed.split("|", 1)
    continue_id = str(uuid4())
    body = {
        "clientMessageId": continue_id,
        "tierId": "smart",
        "text": "ignored on continue",
        "continueTurn": True,
        "continueInPlace": True,
    }
    first = await _collect_sse(
        client, f"/api/conversations/{conv_id}/messages", body
    )
    assert next(p for n, p in first if n == "terminal")["messageId"] == stopped_id
    async with session_factory() as session:
        cost_after = (
            await session.execute(
                select(UsageRollup.cost_usd).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        message_cost = (
            await session.execute(
                select(Message.cost_usd).where(Message.id == UUID(stopped_id))
            )
        ).scalar_one()

    replay = await _collect_sse(
        client, f"/api/conversations/{conv_id}/messages", body
    )
    assert next(p for n, p in replay if n == "terminal")["messageId"] == stopped_id
    replay_answer = "".join(
        str(p.get("text", "")) for n, p in replay if n == "answer_delta"
    )
    assert replay_answer.startswith("…continued: ")
    assert replay_answer.count("…continued: ") == 1

    rows = await _assistant_rows(session_factory, conv_id)
    assert len(rows) == 1
    async with session_factory() as session:
        cost_replay = (
            await session.execute(
                select(UsageRollup.cost_usd).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        message_cost_replay = (
            await session.execute(
                select(Message.cost_usd).where(Message.id == UUID(stopped_id))
            )
        ).scalar_one()
        assert cost_replay == cost_after
        assert message_cost_replay == message_cost


async def test_repeated_continue_in_place_adds_each_call_once(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    user_id, conv_id, _user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, original_text = packed.split("|", 1)
    first = await _collect_sse(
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
    assert next(p for n, p in first if n == "terminal")["messageId"] == stopped_id
    async with session_factory() as session:
        row = (
            await session.execute(select(Message).where(Message.id == UUID(stopped_id)))
        ).scalar_one()
        row.status = "stopped"
        await session.commit()
        cost_after_first = row.cost_usd
        rollup_after_first = (
            await session.execute(
                select(UsageRollup.cost_usd).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()

    second = await _collect_sse(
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
    assert next(p for n, p in second if n == "terminal")["messageId"] == stopped_id
    rows = await _assistant_rows(session_factory, conv_id)
    assert len(rows) == 1
    joined = _answer_text(rows[0].parts)
    assert original_text in joined
    assert joined.count("…continued: ") == 1
    assert "…continued further: " in joined
    assert "and here is still more of the answer." in joined
    assert rows[0].cost_usd is not None and cost_after_first is not None
    assert rows[0].cost_usd > cost_after_first
    async with session_factory() as session:
        rollup_after_second = (
            await session.execute(
                select(UsageRollup.cost_usd).where(UsageRollup.user_id == user_id)
            )
        ).scalar_one()
        assert rollup_after_second > rollup_after_first


async def test_temporary_chat_still_rejects_continue(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    created = await client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": True},
    )
    assert created.status_code == 201
    conv_id = created.json()["id"]
    response = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "ignored",
            "isTemporary": True,
            "continueTurn": True,
            "continueInPlace": True,
        },
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"
    assert "temporary" in response.json()["error"]["body"].lower()


async def test_continue_in_place_keeps_reasoning_sources_and_tool_calls(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    _user_id, conv_id, _user_msg_id, packed = await _stop_after_hello(
        client, session_factory
    )
    stopped_id, original_text = packed.split("|", 1)
    async with session_factory() as session:
        row = (
            await session.execute(select(Message).where(Message.id == UUID(stopped_id)))
        ).scalar_one()
        row.parts = [
            {"type": "reasoning", "text": "Need a plan.", "durationSec": 1.5},
            {
                "type": "tool_call",
                "id": "call-1",
                "name": "web_search",
                "label": "Search",
            },
            {
                "type": "tool_result",
                "toolCallId": "call-1",
                "name": "web_search",
                "summary": "1 source",
            },
            {"type": "text", "text": original_text},
            {
                "type": "sources",
                "items": [
                    {
                        "id": 1,
                        "title": "Example",
                        "url": "https://example.com/a",
                    }
                ],
                "requested": True,
            },
        ]
        await session.commit()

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
    types = [part.get("type") for part in grown.parts if isinstance(part, dict)]
    assert "reasoning" in types
    assert "tool_call" in types
    assert "tool_result" in types
    assert "sources" in types
    reasoning = next(
        part["text"]
        for part in grown.parts
        if isinstance(part, dict) and part.get("type") == "reasoning"
    )
    assert reasoning.startswith("Need a plan.")
    sources = next(
        part
        for part in grown.parts
        if isinstance(part, dict) and part.get("type") == "sources"
    )
    assert sources["items"][0]["url"] == "https://example.com/a"
    assert original_text in _answer_text(grown.parts)
    assert "…continued: " in _answer_text(grown.parts)
