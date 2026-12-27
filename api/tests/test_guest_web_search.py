"""Guests must not reach a search backend or a provider hosted search.

Every send path that can carry `webSearch: true` is covered: ordinary,
temporary, compare, edit, regenerate, continue, resume, Deep Research, and a
guest who tries to bring a key. Signed-in callers still search. A guest send
still answers, without sources, and does not error.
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

import app.providers.fake as fake_provider
import app.search.fake as fake_search
from app.config import get_settings
from app.db.models import Conversation, Message, User
from app.db.repositories import api_keys as api_keys_repo
from app.db.session import get_db
from app.search.fake import FakeSearchProvider
from app.search.protocol import SourceItem
from tests.conftest import sign_in

pytestmark = pytest.mark.asyncio

_ORIGINAL_FAKE_SEARCH = FakeSearchProvider.search


class SearchSpy:
    def __init__(self) -> None:
        self.calls: list[str] = []

    async def search(
        self,
        query: str,
        *,
        max_results: int = 5,
    ) -> list[SourceItem]:
        self.calls.append(query)
        return await _ORIGINAL_FAKE_SEARCH(
            FakeSearchProvider(), query, max_results=max_results
        )


@pytest.fixture
def search_spy(monkeypatch: pytest.MonkeyPatch) -> SearchSpy:
    spy = SearchSpy()
    monkeypatch.setattr(fake_search.FakeSearchProvider, "search", spy.search)
    monkeypatch.setattr(fake_provider.FakeSearchProvider, "search", spy.search)
    return spy


async def _collect_sse(
    client: AsyncClient, url: str, body: dict[str, object]
) -> list[tuple[str, dict[str, object]]]:
    async with client.stream("POST", url, json=body, timeout=15.0) as resp:
        assert resp.status_code == 200, await resp.aread()
        chunks: list[str] = []
        async for chunk in resp.aiter_text():
            chunks.append(chunk)
        text = "".join(chunks)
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
                data_payload = (
                    fragment if data_payload is None else data_payload + fragment
                )
        if event_name is None or data_payload is None:
            continue
        try:
            parsed = json.loads(data_payload)
        except json.JSONDecodeError:
            parsed = {}
        frames.append((event_name, parsed if isinstance(parsed, dict) else {}))
    return frames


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


def _assert_answered_without_search(
    frames: list[tuple[str, dict[str, object]]],
    spy: SearchSpy,
) -> None:
    names = [name for name, _ in frames]
    answer = "".join(
        str(payload.get("text", ""))
        for name, payload in frames
        if name == "answer_delta"
    )
    assert spy.calls == []
    assert "sources" not in names
    assert "Based on the sources" not in answer
    assert "answer_delta" in names
    assert names[-1] == "terminal"
    terminal = frames[-1][1]
    assert terminal.get("status") in {"done", "stopped", "awaiting_approval"}


def _assert_searched(spy: SearchSpy) -> None:
    assert spy.calls, "signed-in search should reach the backend"


async def _guest_ready(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> str:
    boot = await client.get("/api/bootstrap")
    assert boot.status_code == 200
    body = boot.json()
    assert body["webSearchAvailable"] is False
    assert body["webSearchUnavailableReason"] == "guest"
    user_id = await _current_user_id(session_factory)
    return await _seed_conversation(session_factory, user_id=user_id)


async def _signed_in_ready(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> str:
    await sign_in(client)
    boot = await client.get("/api/bootstrap")
    body = boot.json()
    assert body["webSearchAvailable"] is True
    assert body["webSearchUnavailableReason"] is None
    user_id = await _current_user_id(session_factory)
    return await _seed_conversation(session_factory, user_id=user_id)


def _send_body(**extra: object) -> dict[str, object]:
    body: dict[str, object] = {
        "clientMessageId": str(uuid4()),
        "tierId": "smart",
        "text": "what is rust",
        "webSearch": True,
    }
    body.update(extra)
    return body


async def test_guest_bootstrap_reports_search_unavailable_because_guest(
    client: AsyncClient,
) -> None:
    response = await client.get("/api/bootstrap")
    assert response.status_code == 200
    body = response.json()
    assert body["account"]["isAnonymous"] is True
    assert body["webSearchAvailable"] is False
    assert body["webSearchUnavailableReason"] == "guest"
    # Route capability stays on the tier so a stale client still parses.
    assert any(tier["supportsWebSearch"] is True for tier in body["modelTiers"])


async def test_signed_in_bootstrap_leaves_search_available(
    client: AsyncClient,
) -> None:
    await sign_in(client)
    body = (await client.get("/api/bootstrap")).json()
    assert body["account"]["isAnonymous"] is False
    assert body["webSearchAvailable"] is True
    assert body["webSearchUnavailableReason"] is None


async def test_guest_ordinary_send_never_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(client, session_factory)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    _assert_answered_without_search(frames, search_spy)


async def test_signed_in_ordinary_send_still_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(client, session_factory)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    _assert_searched(search_spy)
    assert "sources" in [name for name, _ in frames]


async def test_guest_temporary_send_never_searches(
    client: AsyncClient,
    search_spy: SearchSpy,
) -> None:
    await client.get("/api/bootstrap")
    created = await client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": True},
    )
    assert created.status_code == 201, created.text
    conv_id = created.json()["id"]
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(isTemporary=True),
    )
    _assert_answered_without_search(frames, search_spy)


async def test_signed_in_temporary_send_still_searches(
    client: AsyncClient,
    search_spy: SearchSpy,
) -> None:
    await sign_in(client)
    created = await client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": True},
    )
    conv_id = created.json()["id"]
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(isTemporary=True),
    )
    _assert_searched(search_spy)


async def test_guest_compare_sends_never_search(
    client: AsyncClient,
    search_spy: SearchSpy,
) -> None:
    await client.get("/api/bootstrap")
    for _ in range(2):
        created = await client.post(
            "/api/conversations",
            json={"selectedTierId": "smart", "isTemporary": True},
        )
        conv_id = created.json()["id"]
        frames = await _collect_sse(
            client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(isTemporary=True),
        )
        _assert_answered_without_search(frames, search_spy)


async def test_signed_in_compare_sends_still_search(
    client: AsyncClient,
    search_spy: SearchSpy,
) -> None:
    await sign_in(client)
    for _ in range(2):
        created = await client.post(
            "/api/conversations",
            json={"selectedTierId": "smart", "isTemporary": True},
        )
        conv_id = created.json()["id"]
        search_spy.calls.clear()
        await _collect_sse(
            client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(isTemporary=True),
        )
        _assert_searched(search_spy)


async def test_guest_edit_never_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(client, session_factory)
    first = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    assert first[-1][0] == "terminal"
    listed = await client.get(f"/api/conversations/{conv_id}")
    user_message_id = next(
        message["id"]
        for message in listed.json()["messages"]
        if message["role"] == "user"
    )
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(editMessageId=user_message_id, text="edited question"),
    )
    _assert_answered_without_search(frames, search_spy)


async def test_signed_in_edit_still_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(client, session_factory)
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    listed = await client.get(f"/api/conversations/{conv_id}")
    user_message_id = next(
        message["id"]
        for message in listed.json()["messages"]
        if message["role"] == "user"
    )
    search_spy.calls.clear()
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(editMessageId=user_message_id, text="edited question"),
    )
    _assert_searched(search_spy)


async def test_guest_regenerate_never_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(client, session_factory)
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(regenerate=True),
    )
    _assert_answered_without_search(frames, search_spy)


async def test_signed_in_regenerate_still_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(client, session_factory)
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    search_spy.calls.clear()
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(regenerate=True),
    )
    _assert_searched(search_spy)


async def _mark_stopped(
    session_factory: async_sessionmaker[AsyncSession], conv_id: str
) -> None:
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


async def test_guest_continue_never_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(client, session_factory)
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "hello",
        },
    )
    await _mark_stopped(session_factory, conv_id)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(continueTurn=True, continueInPlace=True),
    )
    _assert_answered_without_search(frames, search_spy)


async def test_signed_in_continue_still_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(client, session_factory)
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    await _mark_stopped(session_factory, conv_id)
    search_spy.calls.clear()
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(continueTurn=True, continueInPlace=True),
    )
    _assert_searched(search_spy)


async def test_guest_byok_attempt_never_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(client, session_factory)
    denied = await client.put(
        "/api/account/byok",
        json={"provider": "fake", "apiKey": "guest-cannot-store-this-key"},
    )
    assert denied.status_code == 403
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        await api_keys_repo.upsert(
            session,
            user_id=user_id,
            provider="fake",
            raw_api_key="guest-seeded-byok-key",
        )
        await session.commit()
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    _assert_answered_without_search(frames, search_spy)


async def test_signed_in_byok_still_searches(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(client, session_factory)
    stored = await client.put(
        "/api/account/byok",
        json={"provider": "fake", "apiKey": "signed-in-byok-key-value"},
    )
    assert stored.status_code == 200, stored.text
    await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(),
    )
    _assert_searched(search_spy)


@pytest.fixture
def tools_env() -> Iterator[None]:
    prior_tools = os.environ.get("TOOLS_ENABLED")
    prior_agentic = os.environ.get("AGENTIC_ENABLED")
    os.environ["TOOLS_ENABLED"] = "true"
    os.environ["AGENTIC_ENABLED"] = "true"
    get_settings.cache_clear()
    try:
        yield
    finally:
        for key, prior in (
            ("TOOLS_ENABLED", prior_tools),
            ("AGENTIC_ENABLED", prior_agentic),
        ):
            if prior is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = prior
        get_settings.cache_clear()


@pytest.fixture
def tools_app(
    tools_env: None,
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
async def tools_client(tools_app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=tools_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        yield client_


async def _pause_then_resume(
    client: AsyncClient,
    conv_id: str,
    *,
    text: str,
    agentic_mode: str | None = None,
) -> tuple[list[tuple[str, dict[str, object]]], list[tuple[str, dict[str, object]]]]:
    extra: dict[str, object] = {"text": text}
    if agentic_mode is not None:
        extra["agenticMode"] = agentic_mode
    paused = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(**extra),
    )
    assert paused[-1][1].get("status") == "awaiting_approval"
    tool_call = next(payload for name, payload in paused if name == "tool_call")
    resumed = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(
            text=text,
            toolApproval={
                "toolCallId": tool_call["id"],
                "decision": "approve",
            },
            **({"agenticMode": agentic_mode} if agentic_mode is not None else {}),
        ),
    )
    return paused, resumed


async def test_guest_resume_never_searches(
    tools_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(tools_client, session_factory)
    paused, resumed = await _pause_then_resume(
        tools_client,
        conv_id,
        text="DEEP_RESEARCH: TOOL_APPROVE schedule kickoff | sibling housing effects",
        agentic_mode="deep_research",
    )
    assert search_spy.calls == []
    assert "sources" not in [name for name, _ in paused]
    _assert_answered_without_search(resumed, search_spy)


async def test_signed_in_resume_still_searches(
    tools_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(tools_client, session_factory)
    await _pause_then_resume(
        tools_client,
        conv_id,
        text="DEEP_RESEARCH: TOOL_APPROVE schedule kickoff | sibling housing effects",
        agentic_mode="deep_research",
    )
    _assert_searched(search_spy)


async def test_guest_deep_research_never_searches(
    tools_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _guest_ready(tools_client, session_factory)
    frames = await _collect_sse(
        tools_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(
            text="DEEP_RESEARCH: alpha | beta",
            agenticMode="deep_research",
        ),
    )
    names = [name for name, _ in frames]
    answer = "".join(
        str(payload.get("text", ""))
        for name, payload in frames
        if name == "answer_delta"
    )
    assert search_spy.calls == []
    assert "sources" not in names
    assert "Based on the sources" not in answer
    assert "answer_delta" in names
    assert names[-1] == "terminal"
    assert frames[-1][1].get("status") == "done"


async def test_signed_in_deep_research_still_searches(
    tools_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    search_spy: SearchSpy,
) -> None:
    conv_id = await _signed_in_ready(tools_client, session_factory)
    frames = await _collect_sse(
        tools_client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(
            text="DEEP_RESEARCH: alpha | beta",
            agenticMode="deep_research",
        ),
    )
    if frames[-1][1].get("status") == "awaiting_approval":
        tool_call = next(payload for name, payload in frames if name == "tool_call")
        frames = await _collect_sse(
            tools_client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(
                text="DEEP_RESEARCH: alpha | beta",
                agenticMode="deep_research",
                toolApproval={
                    "toolCallId": tool_call["id"],
                    "decision": "approve",
                },
            ),
        )
    _assert_searched(search_spy)
