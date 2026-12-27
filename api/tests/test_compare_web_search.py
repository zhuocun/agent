"""Compare search: each side searches on its own, and one failure stays local.

Compare uses the same temporary message route as a normal send. These tests
cover a signed-in pair of searches, a guest pair that must not search, one
side whose search fails, one side that skips search, and the message rate
limit that already applies to that route. Temporary turns still do not
increment the usage meter or consult the monthly budget gate, which is the
existing temporary-chat rule. Each terminal still reports that side's cost.
"""

from __future__ import annotations

import asyncio
import os
from collections.abc import AsyncIterator, Iterator

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

import app.providers.fake as fake_provider
import app.search.fake as fake_search
from app.config import get_settings
from app.db.models import UsageRollup
from app.db.session import get_db
from app.search.fake import FakeSearchProvider
from app.search.protocol import SourceItem
from tests.conftest import sign_in
from tests.test_guest_web_search import _collect_sse, _send_body

pytestmark = pytest.mark.asyncio


@pytest.fixture
def rate_limited_app_env() -> Iterator[None]:
    prior = os.environ.get("RATE_LIMIT_MESSAGES")
    os.environ["RATE_LIMIT_MESSAGES"] = "2/minute"
    get_settings.cache_clear()
    try:
        yield
    finally:
        if prior is None:
            os.environ.pop("RATE_LIMIT_MESSAGES", None)
        else:
            os.environ["RATE_LIMIT_MESSAGES"] = prior
        get_settings.cache_clear()


@pytest.fixture
def rate_limited_app(
    rate_limited_app_env: None,
    session_factory: async_sessionmaker[AsyncSession],
) -> Iterator[FastAPI]:
    from app.main import create_app
    from app.routes.conversations import _TEMP_IDS

    _TEMP_IDS.clear()
    app_ = create_app()
    storage = app_.state.limiter._storage
    if hasattr(storage, "storage"):
        storage.storage.clear()
    if hasattr(storage, "expirations"):
        storage.expirations.clear()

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


@pytest.fixture
async def rate_limited_client(
    rate_limited_app: FastAPI,
) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=rate_limited_app)
    async with AsyncClient(
        transport=transport, base_url="http://testserver"
    ) as client_:
        yield client_


async def _temporary_conversation(client: AsyncClient) -> str:
    created = await client.post(
        "/api/conversations",
        json={"selectedTierId": "smart", "isTemporary": True},
    )
    assert created.status_code == 201
    return str(created.json()["id"])


def _sources(frames: list[tuple[str, dict[str, object]]]) -> list[dict[str, object]]:
    return [payload for name, payload in frames if name == "sources"]


def _terminal(frames: list[tuple[str, dict[str, object]]]) -> dict[str, object]:
    assert frames[-1][0] == "terminal"
    return frames[-1][1]


async def test_signed_in_compare_sides_each_search_and_report_cost(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await sign_in(client)
    conv_id = await _temporary_conversation(client)

    async def send(tier: str) -> list[tuple[str, dict[str, object]]]:
        return await _collect_sse(
            client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(tierId=tier, isTemporary=True, text=f"compare {tier}"),
        )

    left, right = await asyncio.gather(send("fast"), send("smart"))
    for frames in (left, right):
        sources = _sources(frames)
        assert sources, "each compare side should return its own sources"
        assert sources[-1]["items"]
        terminal = _terminal(frames)
        assert terminal.get("status") == "done"
        attribution = terminal.get("attribution")
        assert isinstance(attribution, dict)
        assert float(attribution["costUsd"]) > 0

    async with session_factory() as session:
        count = int(
            (
                await session.execute(select(func.count()).select_from(UsageRollup))
            ).scalar_one()
        )
    assert count == 0


async def test_guest_compare_sides_never_search(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[str] = []
    original = FakeSearchProvider.search

    async def spy(
        self: FakeSearchProvider, query: str, *, max_results: int = 5
    ) -> list[SourceItem]:
        calls.append(query)
        return await original(self, query, max_results=max_results)

    monkeypatch.setattr(fake_search.FakeSearchProvider, "search", spy)
    monkeypatch.setattr(fake_provider.FakeSearchProvider, "search", spy)

    await client.get("/api/bootstrap")
    conv_id = await _temporary_conversation(client)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        _send_body(isTemporary=True),
    )
    assert calls == []
    assert _sources(frames) == []
    assert _terminal(frames).get("status") == "done"


async def test_one_compare_search_failure_leaves_the_other_side_grounded(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await sign_in(client)
    conv_id = await _temporary_conversation(client)
    original = FakeSearchProvider.search
    calls = {"n": 0}

    async def flaky(
        self: FakeSearchProvider, query: str, *, max_results: int = 5
    ) -> list[SourceItem]:
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("search backend unavailable")
        return await original(self, query, max_results=max_results)

    monkeypatch.setattr(fake_search.FakeSearchProvider, "search", flaky)
    monkeypatch.setattr(fake_provider.FakeSearchProvider, "search", flaky)

    async def send(text: str) -> list[tuple[str, dict[str, object]]]:
        return await _collect_sse(
            client,
            f"/api/conversations/{conv_id}/messages",
            _send_body(isTemporary=True, text=text),
        )

    first, second = await asyncio.gather(send("side one"), send("side two"))
    statuses = {_terminal(first).get("status"), _terminal(second).get("status")}
    assert statuses == {"done"}
    grounded = [
        frames
        for frames in (first, second)
        if _sources(frames) and _sources(frames)[-1]["items"]
    ]
    empty = [
        frames
        for frames in (first, second)
        if _sources(frames) and _sources(frames)[-1]["items"] == []
    ]
    assert len(grounded) == 1
    assert len(empty) == 1
    assert _sources(empty[0])[-1]["requested"] is True


async def test_one_compare_side_can_skip_search_while_the_other_searches(
    client: AsyncClient,
) -> None:
    await sign_in(client)
    conv_id = await _temporary_conversation(client)

    async def send(*, search: bool, text: str) -> list[tuple[str, dict[str, object]]]:
        body = _send_body(isTemporary=True, text=text)
        if not search:
            body["webSearch"] = False
        return await _collect_sse(
            client,
            f"/api/conversations/{conv_id}/messages",
            body,
        )

    searching, plain = await asyncio.gather(
        send(search=True, text="side with search"),
        send(search=False, text="side without search"),
    )
    assert _terminal(searching).get("status") == "done"
    assert _terminal(plain).get("status") == "done"
    assert _sources(searching) and _sources(searching)[-1]["items"]
    assert _sources(plain) == []


async def test_compare_search_still_honours_the_message_rate_limit(
    rate_limited_client: AsyncClient,
) -> None:
    await sign_in(rate_limited_client)
    conv_id = await _temporary_conversation(rate_limited_client)

    async def post_side(text: str) -> int:
        async with rate_limited_client.stream(
            "POST",
            f"/api/conversations/{conv_id}/messages",
            json=_send_body(isTemporary=True, text=text),
            timeout=15.0,
        ) as resp:
            async for _ in resp.aiter_bytes():
                pass
            return resp.status_code

    assert await post_side("side one") == 200
    assert await post_side("side two") == 200
    refused = await rate_limited_client.post(
        f"/api/conversations/{conv_id}/messages",
        json=_send_body(isTemporary=True, text="side three"),
    )
    assert refused.status_code == 429, refused.text
