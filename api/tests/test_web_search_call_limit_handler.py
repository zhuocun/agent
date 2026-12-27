"""Handler wiring for the per-answer paid web-search cap.

These tests drive the real messages route with the OpenAI-compatible adapter
so a registry-tool round and a tool-approval resume share one count of 12.
"""

from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator, Iterator
from typing import Any
from uuid import uuid4

import httpx
import pytest
import respx
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.db.models import Conversation, Message, User
from app.db.session import get_db
from app.search.fake import FakeSearchProvider
from app.search.protocol import SourceItem
from tests.conftest import sign_in
from tests.test_providers_openai_stream import _sse_response, _stream_body
from tests.test_web_search_call_limit import (
    _multi_tool_call_stream_body,
    _registry_tool_call_stream_body,
)

pytestmark = pytest.mark.asyncio

_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions"
_TITLE_COMPLETION = {
    "id": "chatcmpl-title",
    "object": "chat.completion",
    "model": "gpt-4o-mini",
    "choices": [
        {
            "index": 0,
            "message": {"role": "assistant", "content": "Search title"},
            "finish_reason": "stop",
        }
    ],
    "usage": {"prompt_tokens": 5, "completion_tokens": 4, "total_tokens": 9},
}


@pytest.fixture
def openai_tools_env() -> Iterator[None]:
    keys = {
        "PROVIDER_BACKEND": "openai",
        "OPENAI_API_KEY": "test-key",
        "TOOLS_ENABLED": "true",
        "SEARCH_BACKEND": "fake",
        "SEARCH_MAX_CALLS_PER_MESSAGE": "12",
    }
    prior = {name: os.environ.get(name) for name in keys}
    os.environ.update(keys)
    get_settings.cache_clear()
    try:
        yield
    finally:
        for name, value in prior.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value
        get_settings.cache_clear()


@pytest.fixture
def openai_tools_app(
    openai_tools_env: None,
    session_factory: async_sessionmaker[AsyncSession],
):  # type: ignore[no-untyped-def]
    from fastapi import FastAPI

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
    try:
        yield app_
    finally:
        _TEMP_IDS.clear()
        stop_registry._STOP_REQUESTS.clear()
        replay_registry._BUFFERS.clear()


@pytest.fixture
async def openai_tools_client(
    openai_tools_app: Any,
) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=openai_tools_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        yield client_


async def _seed_conversation(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    user_id: object,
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


async def _current_user_id(session_factory: async_sessionmaker[AsyncSession]) -> object:
    async with session_factory() as session:
        return (await session.execute(select(User))).scalar_one().id


async def _load_assistant(
    session_factory: async_sessionmaker[AsyncSession], conv_id: str
) -> Message:
    async with session_factory() as session:
        rows = (
            (
                await session.execute(
                    select(Message)
                    .where(Message.conversation_id == conv_id)
                    .order_by(Message.created_at.asc(), Message.id.asc())
                )
            )
            .scalars()
            .all()
        )
        return next(row for row in rows if row.role == "assistant")


def _mock_completions(stream_bodies: list[str]) -> None:
    remaining = list(stream_bodies)

    def _handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        if payload.get("stream"):
            if not remaining:
                raise AssertionError("unexpected extra streaming completion")
            return _sse_response(remaining.pop(0))
        return httpx.Response(200, json=_TITLE_COMPLETION)

    respx.post(_COMPLETIONS_URL).mock(side_effect=_handler)


async def test_handler_shares_search_count_across_tool_rounds(
    openai_tools_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    queries: list[str] = []
    original = FakeSearchProvider.search

    async def _counting(
        self: FakeSearchProvider, query: str, *, max_results: int = 5
    ) -> list[SourceItem]:
        queries.append(query)
        return await original(self, query, max_results=max_results)

    monkeypatch.setattr(FakeSearchProvider, "search", _counting)
    await sign_in(openai_tools_client)
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)

    with respx.mock:
        _mock_completions(
            [
                _multi_tool_call_stream_body([f"a{i}" for i in range(8)]),
                _registry_tool_call_stream_body(
                    name="get_current_time", arguments='{"timezone": "UTC"}'
                ),
                _multi_tool_call_stream_body([f"b{i}" for i in range(8)]),
                _stream_body(
                    prompt_tokens=2, completion_tokens=2, answer_chunks=("Done.",)
                ),
            ]
        )
        response = await openai_tools_client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "clientMessageId": str(uuid4()),
                "tierId": "smart",
                "text": "search then check the time",
                "webSearch": True,
            },
            timeout=15.0,
        )

    assert response.status_code == 200, response.text
    assert queries == [f"a{i}" for i in range(8)] + [f"b{i}" for i in range(4)]
    assistant = await _load_assistant(session_factory, conv_id)
    assert assistant.status == "done"


async def test_handler_resume_keeps_prior_search_count(
    openai_tools_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    queries: list[str] = []
    original = FakeSearchProvider.search

    async def _counting(
        self: FakeSearchProvider, query: str, *, max_results: int = 5
    ) -> list[SourceItem]:
        queries.append(query)
        return await original(self, query, max_results=max_results)

    monkeypatch.setattr(FakeSearchProvider, "search", _counting)
    await sign_in(openai_tools_client)
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)

    with respx.mock:
        _mock_completions(
            [
                _multi_tool_call_stream_body([f"p{i}" for i in range(10)]),
                _registry_tool_call_stream_body(
                    name="request_user_confirmation",
                    arguments='{"prompt": "Continue?"}',
                    call_id="call_confirm",
                ),
            ]
        )
        pause = await openai_tools_client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "clientMessageId": str(uuid4()),
                "tierId": "smart",
                "text": "search then confirm",
                "webSearch": True,
            },
            timeout=15.0,
        )
    assert pause.status_code == 200, pause.text
    assert queries == [f"p{i}" for i in range(10)]
    paused = await _load_assistant(session_factory, conv_id)
    assert paused.status == "awaiting_approval"

    with respx.mock:
        _mock_completions(
            [
                _multi_tool_call_stream_body([f"r{i}" for i in range(5)]),
                _stream_body(
                    prompt_tokens=2, completion_tokens=2, answer_chunks=("Resumed.",)
                ),
            ]
        )
        resume = await openai_tools_client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "clientMessageId": str(uuid4()),
                "tierId": "smart",
                "text": "",
                "webSearch": True,
                "toolApproval": {
                    "toolCallId": "call_confirm",
                    "decision": "approve",
                },
            },
            timeout=15.0,
        )

    assert resume.status_code == 200, resume.text
    assert queries == [f"p{i}" for i in range(10)] + ["r0", "r1"]


async def test_handler_agentic_single_shares_search_count_across_tool_rounds(
    openai_research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Agentic single mode uses the same per-answer count of 12."""
    queries: list[str] = []
    original = FakeSearchProvider.search

    async def _counting(
        self: FakeSearchProvider, query: str, *, max_results: int = 5
    ) -> list[SourceItem]:
        queries.append(query)
        return await original(self, query, max_results=max_results)

    monkeypatch.setattr(FakeSearchProvider, "search", _counting)
    await sign_in(openai_research_client)
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)

    with respx.mock:
        _mock_completions(
            [
                _multi_tool_call_stream_body([f"a{i}" for i in range(8)]),
                _registry_tool_call_stream_body(
                    name="get_current_time", arguments='{"timezone": "UTC"}'
                ),
                _multi_tool_call_stream_body([f"b{i}" for i in range(8)]),
                _stream_body(
                    prompt_tokens=2, completion_tokens=2, answer_chunks=("Done.",)
                ),
            ]
        )
        response = await openai_research_client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "clientMessageId": str(uuid4()),
                "tierId": "smart",
                "text": "search then check the time",
                "webSearch": True,
                "agenticMode": "single",
            },
            timeout=15.0,
        )

    assert response.status_code == 200, response.text
    assert queries == [f"a{i}" for i in range(8)] + [f"b{i}" for i in range(4)]
    assistant = await _load_assistant(session_factory, conv_id)
    assert assistant.status == "done"


@pytest.fixture
def openai_research_env(openai_tools_env: None) -> Iterator[None]:
    keys = {
        "AGENTIC_ENABLED": "true",
        "AGENTIC_RUN_BUDGET_USD": "50",
    }
    prior = {name: os.environ.get(name) for name in keys}
    os.environ.update(keys)
    get_settings.cache_clear()
    try:
        yield
    finally:
        for name, value in prior.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value
        get_settings.cache_clear()


@pytest.fixture
def openai_research_app(
    openai_research_env: None,
    session_factory: async_sessionmaker[AsyncSession],
):  # type: ignore[no-untyped-def]
    from fastapi import FastAPI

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
    try:
        yield app_
    finally:
        _TEMP_IDS.clear()
        stop_registry._STOP_REQUESTS.clear()
        replay_registry._BUFFERS.clear()


@pytest.fixture
async def openai_research_client(
    openai_research_app: Any,
) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=openai_research_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        yield client_


async def test_deep_research_worker_stream_is_not_capped_at_12(
    openai_research_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A Deep Research worker may run more than 12 searches, matching main."""
    queries: list[str] = []
    original = FakeSearchProvider.search

    async def _counting(
        self: FakeSearchProvider, query: str, *, max_results: int = 5
    ) -> list[SourceItem]:
        queries.append(query)
        return await original(self, query, max_results=max_results)

    monkeypatch.setattr(FakeSearchProvider, "search", _counting)
    await sign_in(openai_research_client)
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)
    worker_queries = [f"w{i}" for i in range(13)]

    def _handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        if not payload.get("stream"):
            return httpx.Response(200, json=_TITLE_COMPLETION)
        blob = json.dumps(payload)
        messages = payload.get("messages") or []
        saw_tool = any(
            isinstance(message, dict) and message.get("role") == "tool"
            for message in messages
        )
        if "You are the planner" in blob:
            return _sse_response(
                _stream_body(
                    prompt_tokens=2,
                    completion_tokens=2,
                    answer_chunks=("What is the current rate?",),
                )
            )
        if "focused research sub-agent" in blob and not saw_tool:
            return _sse_response(_multi_tool_call_stream_body(worker_queries))
        if "focused research sub-agent" in blob:
            return _sse_response(
                _stream_body(
                    prompt_tokens=2,
                    completion_tokens=2,
                    answer_chunks=("Worker finding.",),
                )
            )
        return _sse_response(
            _stream_body(
                prompt_tokens=2,
                completion_tokens=2,
                answer_chunks=("Final synthesis.",),
            )
        )

    with respx.mock:
        respx.post(_COMPLETIONS_URL).mock(side_effect=_handler)
        response = await openai_research_client.post(
            f"/api/conversations/{conv_id}/messages",
            json={
                "clientMessageId": str(uuid4()),
                "tierId": "smart",
                "text": "Research the current rate",
                "webSearch": True,
                "agenticMode": "deep_research",
            },
            timeout=20.0,
        )

    assert response.status_code == 200, response.text
    assert queries == worker_queries
    assistant = await _load_assistant(session_factory, conv_id)
    assert assistant.status == "done"
