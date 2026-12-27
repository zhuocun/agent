"""User preferences route tests (M2).

Covers:
- Bootstrap returns the defaults when no preferences row exists.
- PUT replaces the row; subsequent bootstrap reflects the new values.
- PUT validates: an unknown `defaultTierId` is rejected as INVALID_INPUT.
- PUT requires all original fields; `telemetryEnabled` may be omitted.
- Anonymous users can PUT preferences.
- PUT twice with different bodies persists the second body (replacement).
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Conversation, Preferences, User
from app.db.repositories import preferences as preferences_repo
from app.schemas.preferences import UserPreferences

pytestmark = pytest.mark.asyncio


_VALID_BODY = {
    "defaultTierId": "smart",
    "temporaryByDefault": True,
    "trainingOptIn": True,
    "sendOnEnter": False,
    "autoExpandReasoning": True,
    "telemetryEnabled": True,
    "customInstructions": "Answer tersely and use bullets.",
    "retentionDays": 90,
    "monthlyBudgetUsd": 25.0,
    "perConversationBudgetUsd": 5.0,
    "memoryEnabled": True,
    # Fully-specified combos (all three fields) so the round-trip equality below
    # holds — the server normalizes a partial combo by filling mod/shift=False.
    "keyboardShortcuts": {
        "new-chat": {"key": "j", "mod": True, "shift": True},
        "toggle-sidebar": {"key": "b", "mod": True, "shift": False},
    },
    # Persisted Model/Reasoning popup selections.
    "defaultReasoningEffortId": "extended",
    "defaultProviderId": "deepseek",
    "webSearchDefault": True,
    "webSearchChoice": "on",
    "jsonModeDefault": True,
    "deepResearchDefault": True,
}


async def _row_count(session_factory: async_sessionmaker[AsyncSession]) -> int:
    async with session_factory() as s:
        return int((await s.execute(select(func.count()).select_from(Preferences))).scalar_one())


async def test_bootstrap_returns_defaults_when_no_row(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    response = await client.get("/api/bootstrap")
    assert response.status_code == 200
    prefs = response.json()["preferences"]
    # Mirrors web/src/lib/mock-data.ts:MOCK_PREFERENCES.
    assert prefs == {
        "defaultTierId": "auto",
        "temporaryByDefault": False,
        "trainingOptIn": False,
        "sendOnEnter": True,
        "autoExpandReasoning": False,
        "telemetryEnabled": True,
        "customInstructions": "",
        "retentionDays": None,
        "monthlyBudgetUsd": None,
        "perConversationBudgetUsd": None,
        "memoryEnabled": False,
        "keyboardShortcuts": {},
        "defaultReasoningEffortId": "auto",
        "defaultProviderId": None,
        "webSearchDefault": False,
        "webSearchChoice": "unset",
        "jsonModeDefault": False,
        "deepResearchDefault": False,
        "updatedAt": None,
    }
    # Bootstrap should NOT silently insert a row.
    assert await _row_count(session_factory) == 0


async def test_put_then_bootstrap_returns_new_values(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    # Bootstrap creates the user; subsequent PUT stores prefs for that user.
    await client.get("/api/bootstrap")

    put = await client.put("/api/preferences", json=_VALID_BODY)
    assert put.status_code == 204
    assert await _row_count(session_factory) == 1

    boot = await client.get("/api/bootstrap")
    assert boot.status_code == 200
    saved = boot.json()["preferences"]
    assert saved.pop("updatedAt") is not None
    assert saved == _VALID_BODY


async def test_put_accepts_retention_forever(
    client: AsyncClient,
) -> None:
    await client.get("/api/bootstrap")
    body = dict(_VALID_BODY)
    body["retentionDays"] = None

    put = await client.put("/api/preferences", json=body)
    assert put.status_code == 204

    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["retentionDays"] is None


async def test_put_omitted_telemetry_preserves_existing_opt_out(
    client: AsyncClient,
) -> None:
    await client.get("/api/bootstrap")
    opted_out = dict(_VALID_BODY)
    opted_out["telemetryEnabled"] = False
    assert (await client.put("/api/preferences", json=opted_out)).status_code == 204

    stale_client_body = dict(_VALID_BODY)
    stale_client_body.pop("telemetryEnabled")
    stale_client_body["defaultTierId"] = "fast"
    response = await client.put("/api/preferences", json=stale_client_body)
    assert response.status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["defaultTierId"] == "fast"
    assert prefs["telemetryEnabled"] is False


async def test_put_omitted_custom_instructions_preserves_existing(
    client: AsyncClient,
) -> None:
    await client.get("/api/bootstrap")
    first = dict(_VALID_BODY)
    first["customInstructions"] = "Prefer concise answers."
    assert (await client.put("/api/preferences", json=first)).status_code == 204

    stale_client_body = dict(_VALID_BODY)
    stale_client_body.pop("customInstructions")
    stale_client_body["defaultTierId"] = "fast"
    response = await client.put("/api/preferences", json=stale_client_body)
    assert response.status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["defaultTierId"] == "fast"
    assert prefs["customInstructions"] == "Prefer concise answers."


async def test_put_finite_retention_erases_expired_conversations(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    now = datetime.now(UTC)
    async with session_factory() as s:
        user = (await s.execute(select(User))).scalar_one()
        old = Conversation(
            user_id=user.id,
            title="old",
            selected_tier_id="smart",
            pinned=False,
            updated_at=now - timedelta(days=40),
        )
        fresh = Conversation(
            user_id=user.id,
            title="fresh",
            selected_tier_id="smart",
            pinned=False,
            updated_at=now - timedelta(days=5),
        )
        s.add_all([old, fresh])
        await s.commit()
        fresh_id = fresh.id

    body = dict(_VALID_BODY)
    body["retentionDays"] = 30
    response = await client.put("/api/preferences", json=body)
    assert response.status_code == 204

    async with session_factory() as s:
        rows = (await s.execute(select(Conversation))).scalars().all()
        assert [row.id for row in rows] == [fresh_id]


async def test_put_rejects_unknown_retention_days(client: AsyncClient) -> None:
    await client.get("/api/bootstrap")
    bad = dict(_VALID_BODY)
    bad["retentionDays"] = 7

    response = await client.put("/api/preferences", json=bad)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_put_rejects_unknown_tier(
    client: AsyncClient,
) -> None:
    await client.get("/api/bootstrap")
    bad = dict(_VALID_BODY)
    bad["defaultTierId"] = "giant"

    response = await client.put("/api/preferences", json=bad)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_put_rejects_missing_fields(client: AsyncClient) -> None:
    await client.get("/api/bootstrap")
    partial = {"defaultTierId": "smart"}
    response = await client.put("/api/preferences", json=partial)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_put_rejects_too_long_custom_instructions(client: AsyncClient) -> None:
    await client.get("/api/bootstrap")
    bad = dict(_VALID_BODY)
    bad["customInstructions"] = "x" * 4001

    response = await client.put("/api/preferences", json=bad)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_put_rejects_blocklisted_custom_instructions(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.config import get_settings

    monkeypatch.setenv("SAFETY_BACKEND", "local")
    monkeypatch.setenv("SAFETY_BLOCKLIST", "do-not-save")
    get_settings.cache_clear()
    try:
        await client.get("/api/bootstrap")
        bad = dict(_VALID_BODY)
        bad["customInstructions"] = "Always do-not-save in replies."

        response = await client.put("/api/preferences", json=bad)

        assert response.status_code == 400
        error = response.json()["error"]
        assert error["code"] == "SAFETY_BLOCKED"
        assert error["meta"]["source"] == "custom_instructions"
        assert await _row_count(session_factory) == 0
    finally:
        get_settings.cache_clear()


async def test_anonymous_user_can_put_preferences(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """No prior bootstrap -- PUT itself triggers anonymous-user creation."""
    response = await client.put("/api/preferences", json=_VALID_BODY)
    assert response.status_code == 204

    async with session_factory() as s:
        users = (await s.execute(select(User))).scalars().all()
        prefs = (await s.execute(select(Preferences))).scalars().all()
        assert len(users) == 1
        assert users[0].is_anonymous is True
        assert len(prefs) == 1
        assert prefs[0].user_id == users[0].id
        assert prefs[0].custom_instructions == _VALID_BODY["customInstructions"]


async def test_put_replaces_existing(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    # First PUT — store one set.
    first_body = dict(_VALID_BODY)
    first_body["defaultTierId"] = "fast"
    r1 = await client.put("/api/preferences", json=first_body)
    assert r1.status_code == 204
    # Second PUT — overwrite with a different set.
    second_body = dict(_VALID_BODY)
    second_body["defaultTierId"] = "pro"
    second_body["sendOnEnter"] = True
    r2 = await client.put("/api/preferences", json=second_body)
    assert r2.status_code == 204

    # Still exactly one row, holding the second body.
    async with session_factory() as s:
        rows = (await s.execute(select(Preferences))).scalars().all()
        assert len(rows) == 1
        assert rows[0].default_tier_id == "pro"
        assert rows[0].send_on_enter is True

    boot = await client.get("/api/bootstrap")
    saved = boot.json()["preferences"]
    assert saved.pop("updatedAt") is not None
    assert saved == second_body


async def test_put_persists_per_user(
    app: FastAPI,
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Two clients (separate cookie jars) get their own preferences rows."""
    # Client A — the existing fixture client.
    await client.get("/api/bootstrap")
    body_a = dict(_VALID_BODY)
    body_a["defaultTierId"] = "fast"
    await client.put("/api/preferences", json=body_a)

    # Client B — fresh cookie jar on the same FastAPI app.
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://testserver",
    ) as client_b:
        await client_b.get("/api/bootstrap")
        body_b = dict(_VALID_BODY)
        body_b["defaultTierId"] = "pro"
        await client_b.put("/api/preferences", json=body_b)

        boot_b = await client_b.get("/api/bootstrap")
        assert boot_b.json()["preferences"]["defaultTierId"] == "pro"

    # Client A still sees the fast tier.
    boot_a = await client.get("/api/bootstrap")
    assert boot_a.json()["preferences"]["defaultTierId"] == "fast"

    # Two users, two preferences rows.
    async with session_factory() as s:
        n_users = int((await s.execute(select(func.count()).select_from(User))).scalar_one())
        n_prefs = int((await s.execute(select(func.count()).select_from(Preferences))).scalar_one())
        assert n_users == 2
        assert n_prefs == 2


async def test_put_with_unused_extra_field_is_accepted(
    client: AsyncClient,
) -> None:
    """Pydantic by default ignores unknown fields. Confirm the route still 204s."""
    await client.get("/api/bootstrap")
    body = dict(_VALID_BODY)
    body["extraField"] = "ignored"
    response = await client.put("/api/preferences", json=body)
    assert response.status_code == 204


async def test_preferences_row_has_user_fk(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    await client.put("/api/preferences", json=_VALID_BODY)

    async with session_factory() as s:
        user = (await s.execute(select(User))).scalar_one()
        prefs = (await s.execute(select(Preferences))).scalar_one()
        assert isinstance(prefs.user_id, UUID)
        assert prefs.user_id == user.id


async def test_keyboard_shortcuts_default_empty_map(client: AsyncClient) -> None:
    """No row -> bootstrap surfaces an empty override map (use built-in defaults)."""
    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["keyboardShortcuts"] == {}


async def test_keyboard_shortcuts_round_trip(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A remap map round-trips through PUT + bootstrap, normalized to full combos."""
    await client.get("/api/bootstrap")
    body = dict(_VALID_BODY)
    body["keyboardShortcuts"] = {
        "new-chat": {"key": "j", "mod": True, "shift": True},
        # Partial combo: server fills mod/shift defaults.
        "toggle-sidebar": {"key": "b", "mod": True},
    }
    assert (await client.put("/api/preferences", json=body)).status_code == 204

    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["keyboardShortcuts"] == {
        "new-chat": {"key": "j", "mod": True, "shift": True},
        "toggle-sidebar": {"key": "b", "mod": True, "shift": False},
    }

    # The override map persists as a JSON object on the row.
    async with session_factory() as s:
        prefs = (await s.execute(select(Preferences))).scalar_one()
        assert prefs.keyboard_shortcuts["new-chat"]["key"] == "j"


async def test_keyboard_shortcuts_empty_map_clears_overrides(
    client: AsyncClient,
) -> None:
    """Sending an empty map replaces a saved map (reset-to-defaults)."""
    await client.get("/api/bootstrap")
    saved = dict(_VALID_BODY)
    saved["keyboardShortcuts"] = {"new-chat": {"key": "j", "mod": True, "shift": True}}
    assert (await client.put("/api/preferences", json=saved)).status_code == 204

    cleared = dict(_VALID_BODY)
    cleared["keyboardShortcuts"] = {}
    assert (await client.put("/api/preferences", json=cleared)).status_code == 204

    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["keyboardShortcuts"] == {}


async def test_put_omitted_keyboard_shortcuts_preserves_existing(
    client: AsyncClient,
) -> None:
    """Omission (stale client) preserves the saved map, like telemetry/memory."""
    await client.get("/api/bootstrap")
    first = dict(_VALID_BODY)
    first["keyboardShortcuts"] = {"new-chat": {"key": "j", "mod": True, "shift": True}}
    assert (await client.put("/api/preferences", json=first)).status_code == 204

    stale_client_body = dict(_VALID_BODY)
    stale_client_body.pop("keyboardShortcuts")
    stale_client_body["defaultTierId"] = "fast"
    assert (
        await client.put("/api/preferences", json=stale_client_body)
    ).status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["defaultTierId"] == "fast"
    assert prefs["keyboardShortcuts"] == {
        "new-chat": {"key": "j", "mod": True, "shift": True},
    }


async def test_put_rejects_malformed_keyboard_shortcuts(client: AsyncClient) -> None:
    """A combo missing the required `key` is rejected as INVALID_INPUT."""
    await client.get("/api/bootstrap")
    bad = dict(_VALID_BODY)
    bad["keyboardShortcuts"] = {"new-chat": {"mod": True}}  # no `key`

    response = await client.put("/api/preferences", json=bad)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_popup_selections_round_trip(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """All Model/Reasoning popup selections persist through PUT + bootstrap."""
    await client.get("/api/bootstrap")
    assert (await client.put("/api/preferences", json=_VALID_BODY)).status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["defaultReasoningEffortId"] == "extended"
    assert prefs["defaultProviderId"] == "deepseek"
    assert prefs["webSearchDefault"] is True
    assert prefs["jsonModeDefault"] is True
    assert prefs["deepResearchDefault"] is True

    # The selections persist on the row's own columns.
    async with session_factory() as s:
        row = (await s.execute(select(Preferences))).scalar_one()
        assert row.default_reasoning_effort_id == "extended"
        assert row.default_provider_id == "deepseek"
        assert row.web_search_default is True
        assert row.json_mode_default is True
        assert row.deep_research_default is True


async def test_put_rejects_unknown_reasoning_effort(client: AsyncClient) -> None:
    """An unknown `defaultReasoningEffortId` is rejected as INVALID_INPUT."""
    await client.get("/api/bootstrap")
    bad = dict(_VALID_BODY)
    bad["defaultReasoningEffortId"] = "ludicrous"

    response = await client.put("/api/preferences", json=bad)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_put_explicit_null_provider_clears_it(client: AsyncClient) -> None:
    """An explicit null `defaultProviderId` clears a saved preference."""
    await client.get("/api/bootstrap")
    assert (await client.put("/api/preferences", json=_VALID_BODY)).status_code == 204

    cleared = dict(_VALID_BODY)
    cleared["defaultProviderId"] = None
    assert (await client.put("/api/preferences", json=cleared)).status_code == 204

    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["defaultProviderId"] is None


async def test_put_omitted_popup_selections_preserve_existing(
    client: AsyncClient,
) -> None:
    """A stale client omitting the popup fields preserves the saved values."""
    await client.get("/api/bootstrap")
    assert (await client.put("/api/preferences", json=_VALID_BODY)).status_code == 204

    stale_client_body = dict(_VALID_BODY)
    for key in (
        "defaultReasoningEffortId",
        "defaultProviderId",
        "webSearchDefault",
        "jsonModeDefault",
        "deepResearchDefault",
    ):
        stale_client_body.pop(key)
    stale_client_body["defaultTierId"] = "fast"
    assert (
        await client.put("/api/preferences", json=stale_client_body)
    ).status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["defaultTierId"] == "fast"
    assert prefs["defaultReasoningEffortId"] == "extended"
    assert prefs["defaultProviderId"] == "deepseek"
    assert prefs["webSearchDefault"] is True
    assert prefs["jsonModeDefault"] is True
    assert prefs["deepResearchDefault"] is True


def _prefs_body(**overrides: object) -> dict[str, object]:
    body: dict[str, object] = dict(_VALID_BODY)
    body.update(overrides)
    return body


async def test_stale_preferences_put_does_not_purge(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A superseded retention write must not delete chats.

    A current write with retention forever keeps an old chat. A later write
    that still carries the pre-write instant is rejected and leaves both the
    forever row and the chat. A write that carries the new instant may purge.
    Omitting baseUpdatedAt still saves for old clients.
    """
    boot = await client.get("/api/bootstrap")
    assert boot.status_code == 200

    async with session_factory() as session:
        user = (await session.execute(select(User))).scalar_one()
        original = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
        session.add(
            Preferences(
                user_id=user.id,
                default_tier_id="smart",
                retention_days=None,
                updated_at=original,
            )
        )
        session.add(
            Conversation(
                user_id=user.id,
                title="old chat",
                selected_tier_id="smart",
                pinned=False,
                updated_at=datetime.now(UTC) - timedelta(days=45),
            )
        )
        await session.commit()
        user_id = user.id

    async with session_factory() as session:
        stored_at = (
            await session.execute(
                select(Preferences.updated_at).where(Preferences.user_id == user_id)
            )
        ).scalar_one()
    if stored_at.tzinfo is None:
        stored_at = stored_at.replace(tzinfo=UTC)
    base = stored_at.isoformat()

    keep = await client.put(
        "/api/preferences",
        json=_prefs_body(retentionDays=None, baseUpdatedAt=base),
    )
    assert keep.status_code == 204

    async with session_factory() as session:
        assert (await session.execute(select(Conversation.id))).scalar_one_or_none() is not None

    stale = await client.put(
        "/api/preferences",
        json=_prefs_body(retentionDays=30, baseUpdatedAt=base),
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "PREFERENCES_STALE"
    new_base = keep.headers["x-preferences-updated-at"]
    assert stale.json()["error"]["meta"]["updatedAt"] == new_base

    async with session_factory() as session:
        row = (
            await session.execute(select(Preferences).where(Preferences.user_id == user_id))
        ).scalar_one()
        assert row.retention_days is None
        assert (await session.execute(select(Conversation.id))).scalar_one_or_none() is not None

    echoed = (await client.get("/api/bootstrap")).json()["preferences"]["updatedAt"]
    assert echoed == new_base

    current = await client.put(
        "/api/preferences",
        json=_prefs_body(retentionDays=30, baseUpdatedAt=new_base),
    )
    assert current.status_code == 204

    async with session_factory() as session:
        row = (
            await session.execute(select(Preferences).where(Preferences.user_id == user_id))
        ).scalar_one()
        assert row.retention_days == 30
        assert (await session.execute(select(Conversation.id))).scalar_one_or_none() is None

    omitted = await client.put(
        "/api/preferences",
        json=_prefs_body(retentionDays=90),
    )
    assert omitted.status_code == 204
    assert omitted.headers["x-preferences-updated-at"]
    async with session_factory() as session:
        row = (
            await session.execute(select(Preferences).where(Preferences.user_id == user_id))
        ).scalar_one()
        assert row.retention_days == 90


async def test_stale_preferences_put_without_row_does_not_insert(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A baseUpdatedAt on a user with no row is a conflict, not an insert."""
    await client.get("/api/bootstrap")
    response = await client.put(
        "/api/preferences",
        json=_prefs_body(retentionDays=30, baseUpdatedAt="2026-01-01T00:00:00+00:00"),
    )
    assert response.status_code == 409
    error = response.json()["error"]
    assert error["code"] == "PREFERENCES_STALE"
    assert error["meta"]["updatedAt"] is None
    assert await _row_count(session_factory) == 0


async def test_overlapping_preferences_puts_keep_first_retention(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two PUTs that both read the same instant cannot both commit.

    The request that keeps retentionDays null commits first. The request that
    sets retentionDays to 30 commits second. The second write must be a 409,
    the null retention must remain, and a chat older than 30 days must remain.
    """
    boot = await client.get("/api/bootstrap")
    assert boot.status_code == 200

    async with session_factory() as session:
        user = (await session.execute(select(User))).scalar_one()
        session.add(
            Preferences(
                user_id=user.id,
                default_tier_id="smart",
                retention_days=None,
                updated_at=datetime(2026, 1, 1, tzinfo=UTC),
            )
        )
        session.add(
            Conversation(
                user_id=user.id,
                title="old chat",
                selected_tier_id="smart",
                pinned=False,
                updated_at=datetime.now(UTC) - timedelta(days=45),
            )
        )
        await session.commit()
        user_id = user.id

    async with session_factory() as session:
        stored_at = (
            await session.execute(
                select(Preferences.updated_at).where(Preferences.user_id == user_id)
            )
        ).scalar_one()
    if stored_at.tzinfo is None:
        stored_at = stored_at.replace(tzinfo=UTC)
    base = stored_at.isoformat()

    both_read = asyncio.Event()
    allow_null = asyncio.Event()
    allow_thirty = asyncio.Event()
    reads = 0
    real_get_updated_at = preferences_repo.get_updated_at
    real_upsert = preferences_repo.upsert

    async def gated_get_updated_at(
        db: AsyncSession, gated_user_id: UUID
    ) -> datetime | None:
        nonlocal reads
        value = await real_get_updated_at(db, gated_user_id)
        reads += 1
        if reads == 2:
            both_read.set()
        await both_read.wait()
        return value

    async def gated_upsert(
        db: AsyncSession,
        gated_user_id: UUID,
        prefs: UserPreferences,
        *,
        expected_updated_at: datetime | None = None,
    ) -> datetime:
        if prefs.retention_days == 30:
            await allow_thirty.wait()
        else:
            await allow_null.wait()
        return await real_upsert(
            db,
            gated_user_id,
            prefs,
            expected_updated_at=expected_updated_at,
        )

    monkeypatch.setattr(preferences_repo, "get_updated_at", gated_get_updated_at)
    monkeypatch.setattr(preferences_repo, "upsert", gated_upsert)

    task_null = asyncio.create_task(
        client.put(
            "/api/preferences",
            json=_prefs_body(retentionDays=None, baseUpdatedAt=base),
        )
    )
    task_thirty = asyncio.create_task(
        client.put(
            "/api/preferences",
            json=_prefs_body(retentionDays=30, baseUpdatedAt=base),
        )
    )
    await asyncio.wait_for(both_read.wait(), timeout=5)
    allow_null.set()
    kept = await asyncio.wait_for(task_null, timeout=5)
    allow_thirty.set()
    stale = await asyncio.wait_for(task_thirty, timeout=5)

    assert kept.status_code == 204
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "PREFERENCES_STALE"
    assert (
        stale.json()["error"]["meta"]["updatedAt"]
        == kept.headers["x-preferences-updated-at"]
    )

    async with session_factory() as session:
        row = (
            await session.execute(select(Preferences).where(Preferences.user_id == user_id))
        ).scalar_one()
        assert row.retention_days is None
        assert (await session.execute(select(Conversation.id))).scalar_one_or_none() is not None


async def test_preferences_base_updated_at_matches_equivalent_instant(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """A +01:00 timestamp matches the same UTC instant stored on the row."""
    await client.get("/api/bootstrap")
    async with session_factory() as session:
        user = (await session.execute(select(User))).scalar_one()
        session.add(
            Preferences(
                user_id=user.id,
                default_tier_id="smart",
                retention_days=None,
                updated_at=datetime(2026, 6, 1, 12, 30, tzinfo=UTC),
            )
        )
        await session.commit()

    response = await client.put(
        "/api/preferences",
        json=_prefs_body(retentionDays=None, baseUpdatedAt="2026-06-01T13:30:00+01:00"),
    )
    assert response.status_code == 204
    assert response.headers["x-preferences-updated-at"]


async def test_false_echo_keeps_unset_and_on_to_off_is_explicit(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """An unchanged false write is not an explicit off.

    The current UI echoes `webSearchDefault: false` on unrelated saves. That
    echo must leave unset in place. Turning the stored boolean from true to
    false is the explicit off.
    """
    await client.get("/api/bootstrap")
    echo = dict(_VALID_BODY)
    echo["webSearchDefault"] = False
    echo.pop("webSearchChoice")
    assert (await client.put("/api/preferences", json=echo)).status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["webSearchDefault"] is False
    assert prefs["webSearchChoice"] == "unset"

    turned_on = dict(_VALID_BODY)
    turned_on.pop("webSearchChoice")
    assert (await client.put("/api/preferences", json=turned_on)).status_code == 204
    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["webSearchChoice"] == "on"
    assert boot.json()["preferences"]["webSearchDefault"] is True

    turned_off = dict(_VALID_BODY)
    turned_off["webSearchDefault"] = False
    turned_off.pop("webSearchChoice")
    assert (await client.put("/api/preferences", json=turned_off)).status_code == 204
    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["webSearchChoice"] == "off"
    assert prefs["webSearchDefault"] is False

    echo_again = dict(_VALID_BODY)
    echo_again["webSearchDefault"] = False
    echo_again.pop("webSearchChoice")
    assert (await client.put("/api/preferences", json=echo_again)).status_code == 204
    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["webSearchChoice"] == "off"

    async with session_factory() as session:
        row = (await session.execute(select(Preferences))).scalar_one()
        assert row.web_search_choice is False
        assert row.web_search_default is False


async def test_explicit_choice_is_kept_after_a_later_boolean_echo(
    client: AsyncClient,
) -> None:
    await client.get("/api/bootstrap")
    body = dict(_VALID_BODY)
    body["webSearchDefault"] = False
    body["webSearchChoice"] = "off"
    assert (await client.put("/api/preferences", json=body)).status_code == 204

    echo = dict(_VALID_BODY)
    echo["webSearchDefault"] = False
    echo.pop("webSearchChoice")
    assert (await client.put("/api/preferences", json=echo)).status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["webSearchChoice"] == "off"
    assert prefs["webSearchDefault"] is False


async def test_stale_unset_cannot_erase_a_remembered_choice(
    client: AsyncClient,
) -> None:
    """A client that still holds unset must not turn off or on back into unset."""
    await client.get("/api/bootstrap")
    off = dict(_VALID_BODY)
    off["webSearchDefault"] = False
    off["webSearchChoice"] = "off"
    assert (await client.put("/api/preferences", json=off)).status_code == 204

    stale = dict(_VALID_BODY)
    stale["webSearchDefault"] = False
    stale["webSearchChoice"] = "unset"
    stale["sendOnEnter"] = True
    assert (await client.put("/api/preferences", json=stale)).status_code == 204

    boot = await client.get("/api/bootstrap")
    prefs = boot.json()["preferences"]
    assert prefs["webSearchChoice"] == "off"
    assert prefs["webSearchDefault"] is False
    assert prefs["sendOnEnter"] is True

    on = dict(_VALID_BODY)
    on["webSearchChoice"] = "on"
    assert (await client.put("/api/preferences", json=on)).status_code == 204
    stale_on = dict(_VALID_BODY)
    stale_on["webSearchChoice"] = "unset"
    stale_on["webSearchDefault"] = True
    assert (await client.put("/api/preferences", json=stale_on)).status_code == 204
    boot = await client.get("/api/bootstrap")
    assert boot.json()["preferences"]["webSearchChoice"] == "on"

