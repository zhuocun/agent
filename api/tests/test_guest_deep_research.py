"""Guests must not start, resume, or approve a Deep Research run.

Every send path that can carry `agenticMode` is covered: ordinary, temporary,
compare, edit, regenerate, continue, and a leftover pause approval. A guest
request is answered as an ordinary message, without an error and without a
claim that research ran. Signed-in free accounts still research. Saved guest
research answers stay readable.
"""

from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator, Iterator
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.db.models import Conversation, Message, User
from app.db.session import get_db
from tests.conftest import sign_in

pytestmark = pytest.mark.asyncio

_RESEARCH_FRAMES = {
    "subagent_started",
    "subagent_done",
    "run_cost",
}
_RESEARCH_PROMPT = "DEEP_RESEARCH: alpha topic | beta topic"


@pytest.fixture
def research_env() -> Iterator[None]:
    keys = {
        "TOOLS_ENABLED": "true",
        "AGENTIC_ENABLED": "true",
        "AGENTIC_PLAN_APPROVAL": "true",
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
def research_app(
    research_env: None,
    session_factory: async_sessionmaker[AsyncSession],
) -> Iterator[FastAPI]:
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
    if hasattr(storage, "expirations"):
        storage.expirations.clear()

    app_ = create_app()

    async def _get_db_override() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app_.dependency_overrides[get_db] = _get_db_override
    try:
        yield app_
    finally:
        _TEMP_IDS.clear()
        stop_registry._STOP_REQUESTS.clear()
        replay_registry._BUFFERS.clear()


@pytest.fixture
async def research_client(research_app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=research_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        yield client_


async def _collect_sse(
    client: AsyncClient, url: str, body: dict[str, object]
) -> tuple[int, list[tuple[str, dict[str, object]]]]:
    async with client.stream("POST", url, json=body, timeout=20.0) as resp:
        status = resp.status_code
        chunks: list[str] = []
        async for chunk in resp.aiter_text():
            chunks.append(chunk)
        text = "".join(chunks)
    if status != 200:
        return status, []
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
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
                data_payload = fragment if data_payload is None else data_payload + fragment
        if event_name is None or data_payload is None:
            continue
        try:
            parsed = json.loads(data_payload)
        except json.JSONDecodeError:
            parsed = {}
        frames.append((event_name, parsed if isinstance(parsed, dict) else {}))
    return status, frames


def _send_body(**extra: object) -> dict[str, object]:
    body: dict[str, object] = {
        "clientMessageId": str(uuid4()),
        "tierId": "smart",
        "text": _RESEARCH_PROMPT,
        "agenticMode": "deep_research",
    }
    body.update(extra)
    return body


def _assert_ordinary_answer(status: int, frames: list[tuple[str, dict[str, object]]]) -> None:
    assert status == 200
    names = [name for name, _ in frames]
    answer = "".join(
        str(payload.get("text", "")) for name, payload in frames if name == "answer_delta"
    )
    assert _RESEARCH_FRAMES.isdisjoint(names)
    assert "answer_delta" in names
    assert names[-1] == "terminal"
    assert frames[-1][1].get("status") == "done"
    assert "error" not in names
    lowered = answer.lower()
    assert "research" not in lowered
    assert "worker" not in lowered


async def _current_user_id(
    session_factory: async_sessionmaker[AsyncSession],
) -> UUID:
    async with session_factory() as session:
        return (await session.execute(select(User))).scalar_one().id


async def _seed_conversation(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    user_id: UUID,
) -> str:
    async with session_factory() as session:
        convo = Conversation(
            user_id=user_id,
            title="New chat",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(convo)
        await session.commit()
        await session.refresh(convo)
        return str(convo.id)


async def _guest_ready(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> str:
    boot = await client.get("/api/bootstrap")
    assert boot.status_code == 200
    body = boot.json()
    assert body["deepResearchAvailable"] is False
    assert body["deepResearchUnavailableReason"] == "guest"
    assert body["agenticEnabled"] is True
    user_id = await _current_user_id(session_factory)
    return await _seed_conversation(session_factory, user_id=user_id)


async def _signed_in_ready(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> str:
    await sign_in(client)
    body = (await client.get("/api/bootstrap")).json()
    assert body["account"]["isAnonymous"] is False
    assert body["account"]["planLabel"] == "Free"
    assert body["deepResearchAvailable"] is True
    assert body["deepResearchUnavailableReason"] is None
    user_id = await _current_user_id(session_factory)
    return await _seed_conversation(session_factory, user_id=user_id)


async def test_guest_bootstrap_reports_deep_research_unavailable_because_guest(
    research_client: AsyncClient,
) -> None:
    response = await research_client.get("/api/bootstrap")
    assert response.status_code == 200
    body = response.json()
    assert body["account"]["isAnonymous"] is True
    assert body["agenticEnabled"] is True
    assert body["deepResearchAvailable"] is False
    assert body["deepResearchUnavailableReason"] == "guest"


async def test_signed_in_free_bootstrap_leaves_deep_research_available(
    research_client: AsyncClient,
) -> None:
    await sign_in(research_client)
    body = (await research_client.get("/api/bootstrap")).json()
    assert body["account"]["isAnonymous"] is False
    assert body["account"]["planLabel"] == "Free"
    assert body["deepResearchAvailable"] is True
    assert body["deepResearchUnavailableReason"] is None


async def test_guest_ordinary_send_does_not_research(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id = await _guest_ready(research_client, session_factory)
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    _assert_ordinary_answer(status, frames)


async def test_signed_in_free_send_still_researches(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id = await _signed_in_ready(research_client, session_factory)
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    assert status == 200
    assert frames[-1][1].get("status") == "awaiting_approval"
    names = [name for name, _ in frames]
    assert "tool_call" in names


async def test_guest_temporary_send_does_not_research(
    research_client: AsyncClient,
) -> None:
    await research_client.get("/api/bootstrap")
    created = await research_client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": True},
    )
    assert created.status_code == 201, created.text
    conv_id = created.json()["id"]
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(isTemporary=True),
    )
    _assert_ordinary_answer(status, frames)


async def test_guest_compare_sends_do_not_research(
    research_client: AsyncClient,
) -> None:
    await research_client.get("/api/bootstrap")
    for _ in range(2):
        created = await research_client.post(
            "/api/conversations",
            json={"selectedTierId": "smart", "isTemporary": True},
        )
        conv_id = created.json()["id"]
        status, frames = await _collect_sse(
            research_client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(isTemporary=True),
        )
        _assert_ordinary_answer(status, frames)


async def test_guest_edit_does_not_research(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id = await _guest_ready(research_client, session_factory)
    first_status, first = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    assert first_status == 200
    assert first[-1][0] == "terminal"
    listed = await research_client.get(f"/api/conversations/{conv_id}")
    user_message_id = next(
        message["id"] for message in listed.json()["messages"] if message["role"] == "user"
    )
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(editMessageId=user_message_id),
    )
    _assert_ordinary_answer(status, frames)


async def test_guest_regenerate_does_not_research(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id = await _guest_ready(research_client, session_factory)
    await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(regenerate=True),
    )
    _assert_ordinary_answer(status, frames)


async def _mark_stopped(session_factory: async_sessionmaker[AsyncSession], conv_id: str) -> None:
    async with session_factory() as session:
        assistant = (
            await session.execute(
                select(Message).where(
                    Message.conversation_id == UUID(conv_id),
                    Message.role == "assistant",
                )
            )
        ).scalar_one()
        assistant.status = "stopped"
        await session.commit()


async def test_guest_continue_does_not_research(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id = await _guest_ready(research_client, session_factory)
    await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    await _mark_stopped(session_factory, conv_id)
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(continueTurn=True, continueInPlace=True),
    )
    _assert_ordinary_answer(status, frames)


async def test_guest_resume_of_a_leftover_pause_does_not_research(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    conv_id = await _guest_ready(research_client, session_factory)
    monkeypatch.setattr(
        "app.routes.conversations.deep_research_allowed_for_caller",
        lambda **_kwargs: True,
    )
    monkeypatch.setattr(
        "app.streaming.handler.deep_research_allowed_for_caller",
        lambda **_kwargs: True,
    )
    pause_status, paused = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    assert pause_status == 200
    assert paused[-1][1].get("status") == "awaiting_approval"
    tool_call = next(payload for name, payload in paused if name == "tool_call")
    monkeypatch.undo()
    status, frames = await _collect_sse(
        research_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(
            toolApproval={
                "toolCallId": tool_call["id"],
                "decision": "approve",
            },
        ),
    )
    _assert_ordinary_answer(status, frames)


async def test_saved_guest_research_answer_stays_readable(
    research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id = await _guest_ready(research_client, session_factory)
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        session.add(
            Message(
                conversation_id=UUID(conv_id),
                role="user",
                parts=[{"type": "text", "text": _RESEARCH_PROMPT}],
            )
        )
        session.add(
            Message(
                conversation_id=UUID(conv_id),
                role="assistant",
                status="done",
                parts=[
                    {
                        "type": "subagent",
                        "subagentId": "worker-0",
                        "role": "worker",
                        "label": "alpha topic",
                    },
                    {
                        "type": "text",
                        "text": "Saved research finding.",
                        "subagentId": "aggregator",
                    },
                ],
            )
        )
        await session.commit()
    listed = await research_client.get(f"/api/conversations/{conv_id}")
    assert listed.status_code == 200, listed.text
    assistant = next(
        message for message in listed.json()["messages"] if message["role"] == "assistant"
    )
    texts = [str(part.get("text", "")) for part in assistant["parts"] if isinstance(part, dict)]
    assert "Saved research finding." in texts
    assert user_id is not None
