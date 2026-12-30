"""A write is committed before the reply that reports it is sent."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db


async def test_failed_commit_is_not_reported_as_success(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    created = await client.post("/api/conversations", json={"selectedTierId": "smart"})
    assert created.status_code == 201, created.text
    conversation_id = created.json()["id"]

    async def _fail(_session: AsyncSession) -> None:
        raise RuntimeError("commit failed")

    with monkeypatch.context() as patch:
        patch.setattr(AsyncSession, "commit", _fail)
        response = await client.post(
            "/api/conversations/bulk",
            json={"action": "delete", "conversationIds": [conversation_id]},
        )

    assert response.status_code == 500, response.text
    assert response.json()["error"]["code"] == "FATAL"
    kept = await client.get(f"/api/conversations/{conversation_id}")
    assert kept.status_code == 200


def test_no_endpoint_takes_get_db_directly(app: FastAPI) -> None:
    """`Depends(get_db)` on an endpoint silently commits after the reply.

    Endpoints declare `REQUEST_DB`. Auth dependencies may use `get_db`: they
    share the session that `REQUEST_DB` commits.
    """
    routes = [route for route in app.routes if isinstance(route, APIRoute)]
    assert routes
    direct = [
        f"{sorted(route.methods)} {route.path}"
        for route in routes
        if any(dep.call is get_db for dep in route.dependant.dependencies)
    ]
    assert direct == []
