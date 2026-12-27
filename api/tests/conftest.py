"""Shared pytest fixtures.

Each test gets its own SQLite database (file-backed for cross-task safety) and
its own FastAPI app instance with the engine + session factory swapped to that
database. We use ASGI transport so requests reach the app without a network
hop and cookies persist via `httpx.AsyncClient`'s cookie jar.
"""

from __future__ import annotations

import os
import tempfile
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest

# Configure env BEFORE importing app modules — pydantic-settings reads env at
# the moment `get_settings()` is first called.
os.environ.setdefault("ENV", "test")
os.environ.setdefault("SESSION_SECRET", "test-session-secret-fixed-and-long-enough")
os.environ.setdefault("COOKIE_SECURE", "false")
os.environ.setdefault("COOKIE_SAMESITE", "lax")
os.environ.setdefault("CORS_ALLOWED_ORIGINS", "http://localhost:3000")
# Enable web search with the deterministic, network-free fake backend so the
# per-tier `supportsWebSearch` capability lights up and the streaming web-search
# path is exercised in e2e/integration tests. `search_enabled(settings)` is True
# for `fake`. Tests that need search OFF construct their own `Settings`.
os.environ.setdefault("SEARCH_BACKEND", "fake")

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import get_settings

# Register all ORM tables on Base.metadata before create_all (engine fixture).
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.session import get_db
from app.providers.pricing import set_pricing_clock


@pytest.fixture(autouse=True)
def _freeze_off_peak_pricing_clock() -> Iterator[None]:
    """Keep DeepSeek billing on a known off-peak Saturday unless a test overrides it."""
    set_pricing_clock(datetime(2026, 12, 26, 12, 0, tzinfo=UTC))
    try:
        yield
    finally:
        set_pricing_clock(None)


@pytest.fixture
def sqlite_db_path() -> AsyncIterator[Path]:
    """Per-test sqlite file. File-backed so multiple sessions see each other."""
    fd, path = tempfile.mkstemp(prefix="api-test-", suffix=".sqlite3")
    os.close(fd)
    p = Path(path)
    try:
        yield p
    finally:
        p.unlink(missing_ok=True)


@pytest.fixture
async def engine(sqlite_db_path: Path) -> AsyncIterator[AsyncEngine]:
    """Async engine pointed at the per-test sqlite file, schema created."""
    url = f"sqlite+aiosqlite:///{sqlite_db_path}"
    eng = create_async_engine(url, connect_args={"check_same_thread": False})
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield eng
    finally:
        await eng.dispose()


@pytest.fixture
async def session_factory(
    engine: AsyncEngine,
) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


@pytest.fixture
def app(session_factory: async_sessionmaker[AsyncSession]) -> Iterator[FastAPI]:
    """Build a fresh FastAPI app with our test session factory wired in."""
    # Reset settings cache so any env tweaks land.
    get_settings.cache_clear()
    from app.main import create_app
    from app.middleware.ratelimit import limiter
    from app.routes.conversations import _TEMP_IDS
    from app.streaming import replay_registry, stop_registry

    # Module-level state is shared across tests; clear it before AND after
    # yield so a flaky prior test cannot leak temp ids into this one. The
    # slowapi limiter singleton's MemoryStorage is also process-wide — clear
    # its counter dict so an unrelated test's 30 POSTs cannot trip a 429 here.
    # The in-process stop registry is process-wide too — clear it so a test
    # that requested a stop and failed before teardown can't pollute siblings.
    # The resumable-stream replay registry is likewise process-wide — clear it
    # so a leftover ReplayBuffer can't leak into an unrelated test.
    _TEMP_IDS.clear()
    stop_registry._STOP_REQUESTS.clear()
    replay_registry._BUFFERS.clear()
    _storage = limiter._storage
    if hasattr(_storage, "storage"):
        _storage.storage.clear()
    if hasattr(_storage, "expirations"):
        _storage.expirations.clear()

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
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        yield client_


async def sign_in(client: AsyncClient) -> None:
    """Upgrade the current anonymous session so search and Deep Research are allowed."""
    await client.get("/api/bootstrap")
    response = await client.post(
        "/api/auth/upgrade",
        json={
            "email": f"search-{uuid4().hex}@example.com",
            "password": "supersecret",
        },
    )
    assert response.status_code == 200, response.text
