"""Async SQLAlchemy engine + session factory + FastAPI dependency.

A single engine is created lazily from `settings.database_url` on first use.
Lazy construction keeps tests in control: until something actually calls
`get_engine()` / `get_session_factory()`, no real engine is bound, so a test
that overrides `get_db` (or rebinds settings via `cache_clear`) cannot be
poisoned by an import-time engine built off the dev DB. The dependency yields
a transactional session: commit on clean exit, rollback on exception.
Endpoints take `REQUEST_DB`, which also commits before the reply is sent.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from functools import lru_cache

from fastapi import Depends
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import get_settings


def _build_engine() -> AsyncEngine:
    settings = get_settings()
    # SQLite needs check_same_thread=False even on the async driver when sessions
    # cross task boundaries; the URL is already aiosqlite-prefixed in tests.
    connect_args: dict[str, object] = {}
    if settings.database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    return create_async_engine(
        settings.database_url,
        connect_args=connect_args,
        future=True,
        pool_pre_ping=True,
    )


@lru_cache(maxsize=1)
def get_engine() -> AsyncEngine:
    """Return the process-wide async engine, building it on first call."""
    return _build_engine()


@lru_cache(maxsize=1)
def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Return the process-wide async session factory, building on first call."""
    return async_sessionmaker(
        bind=get_engine(),
        expire_on_commit=False,
        autoflush=False,
    )


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency: yield a transactional session.

    The session is committed if the request handler returns cleanly, rolled
    back otherwise. Either way the session is closed.
    """
    async with get_session_factory()() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def _commit_before_reply(
    db: AsyncSession = Depends(get_db),
) -> AsyncGenerator[AsyncSession, None]:
    """Commit the request's session before the reply leaves.

    FastAPI runs a request-scoped dependency's exit after the response is sent,
    so `get_db`'s own commit is too late to report a failure, and the client's
    next request can overtake it. A function-scoped exit runs first. The session
    is `get_db`'s, shared with the auth dependencies, and stays open while a
    streamed response uses it.
    """
    yield db
    await db.commit()


# What every endpoint declares: `db: AsyncSession = REQUEST_DB`.
REQUEST_DB = Depends(_commit_before_reply, scope="function")
