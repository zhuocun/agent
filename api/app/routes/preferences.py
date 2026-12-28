"""User preferences route (M2).

`PUT /api/preferences` replaces the user's preferences row in full. Pydantic
validates the request body (camelCase via alias generator). Anonymous users CAN
set preferences — the row keys off the user id, which exists for anon users too.
`telemetryEnabled` is optional for stale clients; omission preserves the
existing saved value instead of re-enabling telemetry.

Returns 204. The bootstrap response surfaces the saved values on the next
hit (see `app.routes.bootstrap`).
"""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependency import current_user
from app.config import Settings, get_settings
from app.db.models import User
from app.db.repositories import conversations as conversations_repo
from app.db.repositories import preferences as preferences_repo
from app.db.session import get_db
from app.db.web_search_choice import resolve_choice
from app.errors import AppError, ErrorEnvelope
from app.providers.models import legacy_effort, legacy_tier, store_effort, store_model
from app.routes.model_access import check_choosable
from app.safety import SafetyDecision, check_user_turn
from app.schemas.preferences import UserPreferences, UserPreferencesRequest

router = APIRouter(prefix="/api", tags=["preferences"])


def _stale_preferences(current: datetime | None) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="PREFERENCES_STALE",
            severity="error",
            title="Preferences are out of date",
            body="Reload preferences and try the change again.",
            meta={
                "updatedAt": (
                    None if current is None else preferences_repo.isoformat_utc(current)
                ),
            },
        ),
        status.HTTP_409_CONFLICT,
    )


def _safety_blocked(decision: SafetyDecision) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="SAFETY_BLOCKED",
            severity="warning",
            title="Custom instructions blocked",
            body=(
                "Custom instructions could not be saved because they matched "
                "a configured safety rule."
            ),
            meta={
                "reasonCode": decision.reason_code,
                "source": decision.source,
            },
        ),
        status.HTTP_400_BAD_REQUEST,
    )


@router.put("/preferences", status_code=status.HTTP_204_NO_CONTENT)
async def put_preferences(
    body: UserPreferencesRequest,
    response: Response,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> None:
    """Replace the user's preferences row with `body`.

    `UserPreferences.default_tier_id` is a `ModelTierId` literal — Pydantic
    rejects unknown values (e.g. `"giant"`) at validation time with the
    standard `INVALID_INPUT` envelope from `validation_error_handler`.
    """
    existing = await preferences_repo.get_or_default(db, user.id)
    search_choice = resolve_choice(
        existing_choice=existing.web_search_choice,
        existing_boolean=existing.web_search_default,
        incoming_choice=body.web_search_choice,
        incoming_boolean=body.web_search_default,
    )
    current_default = preferences_repo.stored_default(existing)
    if body.default_model_id is not None:
        check_choosable(body.default_model_id, user, settings, current=current_default)
        default = store_model(body.default_model_id, current_default)
    else:
        assert body.default_tier_id is not None
        # A client handed `auto` for a Claude or OpenAI default sends it back
        # with every save; that keeps the model.
        default = (
            current_default
            if body.default_tier_id == legacy_tier(current_default)
            else body.default_tier_id
        )
    # The same for effort: Instant reads as `minimal`, and saving that back
    # keeps Instant.
    current_effort = preferences_repo.stored_effort(existing)
    if body.default_effort is not None:
        effort = store_effort(body.default_effort)
    elif body.default_reasoning_effort_id in (None, legacy_effort(current_effort)):
        effort = current_effort
    else:
        assert body.default_reasoning_effort_id is not None
        effort = body.default_reasoning_effort_id
    merged = UserPreferences(
        default_tier_id=legacy_tier(default),
        stored_default=default,
        stored_effort=effort,
        temporary_by_default=body.temporary_by_default,
        training_opt_in=body.training_opt_in,
        send_on_enter=body.send_on_enter,
        auto_expand_reasoning=body.auto_expand_reasoning,
        telemetry_enabled=(
            body.telemetry_enabled
            if body.telemetry_enabled is not None
            else existing.telemetry_enabled
        ),
        custom_instructions=(
            body.custom_instructions
            if body.custom_instructions is not None
            else existing.custom_instructions
        ),
        retention_days=body.retention_days,
        monthly_budget_usd=body.monthly_budget_usd,
        per_conversation_budget_usd=body.per_conversation_budget_usd,
        memory_enabled=(
            body.memory_enabled
            if body.memory_enabled is not None
            else existing.memory_enabled
        ),
        keyboard_shortcuts=(
            body.keyboard_shortcuts
            if body.keyboard_shortcuts is not None
            else existing.keyboard_shortcuts
        ),
        default_reasoning_effort_id=legacy_effort(effort),
        # `default_provider_id` is nullable, so None can't double as the
        # "omitted" sentinel — an explicit `null` clears the preference while an
        # omitted key must preserve it. `model_fields_set` distinguishes the two.
        default_provider_id=(
            body.default_provider_id
            if "default_provider_id" in body.model_fields_set
            else existing.default_provider_id
        ),
        web_search_choice=search_choice,
        web_search_default=search_choice == "on",
        json_mode_default=(
            body.json_mode_default
            if body.json_mode_default is not None
            else existing.json_mode_default
        ),
        deep_research_default=(
            body.deep_research_default
            if body.deep_research_default is not None
            else existing.deep_research_default
        ),
    )
    safety_decision = check_user_turn(
        settings,
        text="",
        custom_instructions=merged.custom_instructions,
    )
    if not safety_decision.allowed:
        raise _safety_blocked(safety_decision)

    if body.base_updated_at is not None:
        current = await preferences_repo.get_updated_at(db, user.id)
        if current is None or not preferences_repo.same_instant(current, body.base_updated_at):
            raise _stale_preferences(current)

    try:
        # The token, when present, is enforced again inside the UPDATE
        # predicate. The SELECT above can pass for two overlapping requests.
        saved_at = await preferences_repo.upsert(
            db,
            user.id,
            merged,
            expected_updated_at=body.base_updated_at,
        )
    except preferences_repo.PreferencesConflictError:
        current = await preferences_repo.get_updated_at(db, user.id)
        raise _stale_preferences(current) from None
    response.headers["X-Preferences-Updated-At"] = preferences_repo.isoformat_utc(saved_at)
    # Opportunistic purge with the newly-saved global window. Honors any
    # per-conversation `retention_days` override too, so lowering the
    # global window (or having only per-conversation windows) takes effect now.
    await conversations_repo.delete_older_than_for_user(
        db,
        user_id=user.id,
        global_retention_days=merged.retention_days,
    )
    return None
