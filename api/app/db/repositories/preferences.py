"""Preferences repository.

M2 introduces the `preferences` table. One row per user. The wire shape is
`UserPreferences` (camelCase via Pydantic aliases); the DB column names mirror
the snake_case fields.

Bootstrap strategy (chosen): preferences are NOT eagerly created when an
anonymous user is provisioned. Instead, `GET /api/bootstrap` calls
`get_or_default(user_id)` — if a row exists it's returned, otherwise the
hard-coded defaults are returned WITHOUT a write. The row only lands when
`PUT /api/preferences` runs. This keeps the write path explicit (no surprise
inserts on every read) and makes `GET /api/bootstrap` cheap and sync-correct.
The defaults live in this module as `_DEFAULTS` (mirrored in
`web/src/lib/mock-data.ts:MOCK_PREFERENCES`).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, cast
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Preferences
from app.db.web_search_choice import choice_from_row, columns_for_choice
from app.providers.models import (
    implied_effort,
    legacy_effort,
    legacy_tier,
    model_of,
    read_effort,
)
from app.schemas.preferences import (
    KeyboardShortcuts,
    ShortcutOverride,
    UserPreferences,
)


def _coerce_shortcuts(raw: object) -> KeyboardShortcuts:
    """Best-effort coerce a stored JSON value into the override map.

    The column is `NOT NULL DEFAULT '{}'`, but a manual DB edit or schema drift
    could leave a non-conforming value. Skip any entry that doesn't validate
    (non-string id, malformed combo) rather than 500 the read — the same safety
    posture the tier/retention fallbacks take above.
    """
    if not isinstance(raw, dict):
        return {}
    out: KeyboardShortcuts = {}
    for action_id, combo in raw.items():
        if not isinstance(action_id, str) or not isinstance(combo, dict):
            continue
        try:
            out[action_id] = ShortcutOverride.model_validate(combo)
        except ValueError:
            continue
    return out


def _shortcuts_to_db(shortcuts: KeyboardShortcuts) -> dict[str, object]:
    """Serialize the override map to a JSON-storable plain dict."""
    return {
        action_id: combo.model_dump(by_alias=True)
        for action_id, combo in shortcuts.items()
    }


# Mirror web/src/lib/mock-data.ts:MOCK_PREFERENCES.
_DEFAULTS = UserPreferences(
    default_tier_id="auto",
    temporary_by_default=False,
    training_opt_in=False,
    send_on_enter=True,
    auto_expand_reasoning=False,
    telemetry_enabled=True,
    custom_instructions="",
    retention_days=None,
    monthly_budget_usd=None,
    per_conversation_budget_usd=None,
    memory_enabled=False,
    keyboard_shortcuts={},
    default_reasoning_effort_id="auto",
    default_provider_id=None,
    web_search_default=False,
    web_search_choice="unset",
    json_mode_default=False,
    deep_research_default=False,
)


def _as_utc(value: datetime) -> datetime:
    """Normalize a datetime to an aware UTC instant.

    Naive values are UTC clock times (SQLite drops tzinfo). Aware values convert
    so equality and ISO output compare instants, not raw strings or offsets.
    """
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _row_to_schema(row: Preferences) -> UserPreferences:
    retention_days = row.retention_days if row.retention_days in (30, 90) else None
    search_choice = choice_from_row(row.web_search_choice, row.web_search_default)
    return UserPreferences(
        default_tier_id=legacy_tier(row.default_tier_id),
        default_model_id=model_of(row.default_tier_id),
        default_effort=read_effort(row.default_reasoning_effort_id),
        held_effort=implied_effort(
            row.default_tier_id,
            chosen=read_effort(row.default_reasoning_effort_id) is not None,
        ),
        stored_default=row.default_tier_id,
        stored_effort=row.default_reasoning_effort_id,
        temporary_by_default=row.temporary_by_default,
        training_opt_in=row.training_opt_in,
        send_on_enter=row.send_on_enter,
        auto_expand_reasoning=row.auto_expand_reasoning,
        telemetry_enabled=row.telemetry_enabled,
        custom_instructions=row.custom_instructions or "",
        retention_days=retention_days,
        monthly_budget_usd=row.monthly_budget_usd,
        per_conversation_budget_usd=row.per_conversation_budget_usd,
        memory_enabled=row.memory_enabled,
        keyboard_shortcuts=_coerce_shortcuts(row.keyboard_shortcuts),
        default_reasoning_effort_id=legacy_effort(row.default_reasoning_effort_id),
        default_provider_id=row.default_provider_id,
        web_search_default=search_choice == "on",
        web_search_choice=search_choice,
        json_mode_default=row.json_mode_default,
        deep_research_default=row.deep_research_default,
        updated_at=_as_utc(row.updated_at),
    )


async def get_or_default(db: AsyncSession, user_id: UUID) -> UserPreferences:
    """Return the user's preferences row, or the hard-coded defaults."""
    stmt = select(Preferences).where(Preferences.user_id == user_id)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        return _DEFAULTS
    return _row_to_schema(row)


def stored_default(prefs: UserPreferences) -> str:
    return prefs.stored_default or prefs.default_tier_id


def stored_effort(prefs: UserPreferences) -> str:
    return prefs.stored_effort or prefs.default_reasoning_effort_id


async def effort_chosen(db: AsyncSession, user_id: UUID) -> bool:
    """Whether the person has chosen an effort."""
    return (await get_or_default(db, user_id)).default_effort is not None


async def set_default_model(db: AsyncSession, user_id: UUID, stored: str) -> None:
    """Rewrite only the stored default, leaving `updated_at` as it is."""
    await db.execute(
        update(Preferences)
        .where(Preferences.user_id == user_id)
        .values(default_tier_id=stored)
    )


async def get_updated_at(db: AsyncSession, user_id: UUID) -> datetime | None:
    """Return the row's updated_at as aware UTC, or None when no row exists."""
    stmt = select(Preferences.updated_at).where(Preferences.user_id == user_id)
    value = (await db.execute(stmt)).scalar_one_or_none()
    if value is None:
        return None
    return _as_utc(value)


def same_instant(left: datetime, right: datetime) -> bool:
    """Compare two datetimes as UTC instants, including naive values."""
    return _as_utc(left) == _as_utc(right)


def isoformat_utc(value: datetime) -> str:
    """ISO-8601 UTC instant, using the same `Z` suffix as the JSON wire."""
    text = _as_utc(value).isoformat()
    if text.endswith("+00:00"):
        return f"{text[:-6]}Z"
    return text


class PreferencesConflictError(Exception):
    """A versioned preferences write matched no row.

    Raised only when `expected_updated_at` is set and the UPDATE predicate
    misses. The omitted-token path never raises this.
    """


def _preference_values(prefs: UserPreferences, now: datetime) -> dict[str, object]:
    """Column values for a full preferences replace, including `updated_at`."""
    search_columns = columns_for_choice(prefs.web_search_choice)
    return {
        "default_tier_id": stored_default(prefs),
        "temporary_by_default": prefs.temporary_by_default,
        "training_opt_in": prefs.training_opt_in,
        "send_on_enter": prefs.send_on_enter,
        "auto_expand_reasoning": prefs.auto_expand_reasoning,
        "telemetry_enabled": prefs.telemetry_enabled,
        "custom_instructions": prefs.custom_instructions,
        "retention_days": prefs.retention_days,
        "monthly_budget_usd": prefs.monthly_budget_usd,
        "per_conversation_budget_usd": prefs.per_conversation_budget_usd,
        "memory_enabled": prefs.memory_enabled,
        "keyboard_shortcuts": _shortcuts_to_db(prefs.keyboard_shortcuts),
        "default_reasoning_effort_id": stored_effort(prefs),
        "default_provider_id": prefs.default_provider_id,
        "web_search_default": search_columns[0],
        "web_search_choice": search_columns[1],
        "json_mode_default": prefs.json_mode_default,
        "deep_research_default": prefs.deep_research_default,
        "updated_at": now,
    }


async def _update_if_current(
    db: AsyncSession,
    user_id: UUID,
    prefs: UserPreferences,
    expected_updated_at: datetime,
    now: datetime,
) -> datetime:
    """Replace the row only when `updated_at` is still `expected_updated_at`.

    The predicate is on the UPDATE itself. A prior SELECT is not sufficient:
    two transactions can both read the same instant and then both assign.
    Zero affected rows means the token lost. Equivalent offsets match because
    the token is compared as a UTC instant, the same rule as `same_instant`.
    """
    # Expire a loaded identity so a later flush cannot write this session's
    # pre-update snapshot back over the conditional statement.
    loaded = await db.get(Preferences, user_id)
    if loaded is not None:
        db.expire(loaded)
    result = await db.execute(
        update(Preferences)
        .where(Preferences.user_id == user_id)
        .where(Preferences.updated_at == _as_utc(expected_updated_at))
        .values(**_preference_values(prefs, now)),
        execution_options={"synchronize_session": False},
    )
    if cast(CursorResult[Any], result).rowcount != 1:
        raise PreferencesConflictError
    saved = await get_updated_at(db, user_id)
    if saved is None:
        raise PreferencesConflictError
    return saved


async def upsert(
    db: AsyncSession,
    user_id: UUID,
    prefs: UserPreferences,
    *,
    expected_updated_at: datetime | None = None,
) -> datetime:
    """Insert or update the preferences row for `user_id`.

    Cross-dialect upsert via select-then-update-or-insert (matches the votes
    repo pattern; see `votes.upsert` for the rationale). Returns the new
    `updated_at` instant (aware UTC).

    When `expected_updated_at` is set, the write is a single UPDATE whose
    predicate matches that instant. No row is inserted. Zero affected rows
    raise `PreferencesConflictError` and leave the stored row untouched. Omission
    keeps the unversioned replace.
    """
    now = datetime.now(UTC)
    if expected_updated_at is not None:
        return await _update_if_current(
            db, user_id, prefs, expected_updated_at, now
        )
    stmt = select(Preferences).where(Preferences.user_id == user_id)
    row = (await db.execute(stmt)).scalar_one_or_none()
    if row is None:
        row = Preferences(
            user_id=user_id,
            default_tier_id=stored_default(prefs),
            temporary_by_default=prefs.temporary_by_default,
            training_opt_in=prefs.training_opt_in,
            send_on_enter=prefs.send_on_enter,
            auto_expand_reasoning=prefs.auto_expand_reasoning,
            telemetry_enabled=prefs.telemetry_enabled,
            custom_instructions=prefs.custom_instructions,
            retention_days=prefs.retention_days,
            monthly_budget_usd=prefs.monthly_budget_usd,
            per_conversation_budget_usd=prefs.per_conversation_budget_usd,
            memory_enabled=prefs.memory_enabled,
            keyboard_shortcuts=_shortcuts_to_db(prefs.keyboard_shortcuts),
            default_reasoning_effort_id=stored_effort(prefs),
            default_provider_id=prefs.default_provider_id,
            web_search_default=columns_for_choice(prefs.web_search_choice)[0],
            web_search_choice=columns_for_choice(prefs.web_search_choice)[1],
            json_mode_default=prefs.json_mode_default,
            deep_research_default=prefs.deep_research_default,
            updated_at=now,
        )
        db.add(row)
    else:
        row.default_tier_id = stored_default(prefs)
        row.temporary_by_default = prefs.temporary_by_default
        row.training_opt_in = prefs.training_opt_in
        row.send_on_enter = prefs.send_on_enter
        row.auto_expand_reasoning = prefs.auto_expand_reasoning
        row.telemetry_enabled = prefs.telemetry_enabled
        row.custom_instructions = prefs.custom_instructions
        row.retention_days = prefs.retention_days
        row.monthly_budget_usd = prefs.monthly_budget_usd
        row.per_conversation_budget_usd = prefs.per_conversation_budget_usd
        row.memory_enabled = prefs.memory_enabled
        row.keyboard_shortcuts = _shortcuts_to_db(prefs.keyboard_shortcuts)
        row.default_reasoning_effort_id = stored_effort(prefs)
        row.default_provider_id = prefs.default_provider_id
        row.web_search_default = columns_for_choice(prefs.web_search_choice)[0]
        row.web_search_choice = columns_for_choice(prefs.web_search_choice)[1]
        row.json_mode_default = prefs.json_mode_default
        row.deep_research_default = prefs.deep_research_default
        # `updated_at` has no onupdate hook; touch it explicitly so the column
        # reflects the actual mutation time.
        row.updated_at = now
    await db.flush()
    await db.refresh(row)
    return _as_utc(row.updated_at)
