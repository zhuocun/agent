"""Conversation routes.

M0: `GET /api/conversations/:id`.
M1: `POST /api/conversations` (create), `POST /api/conversations/:id/messages`
    (the streaming endpoint).
M2: `PATCH/DELETE /api/conversations/:id`; `regenerate` and `editMessageId`
    paths in `send_message`; title autogen via fire-and-forget asyncio task.

Temporary chats are tracked in a module-level `_TEMP_IDS` dict keyed by user.
This is in-process state — multi-worker prod will need Redis or a signed-
cookie token (M2+). Documented as M1-only.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import contextlib
import hashlib
import json
import time
from collections import defaultdict
from collections.abc import AsyncIterator, Sequence
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal, cast
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sse_starlette import EventSourceResponse, ServerSentEvent

from app.agentic import (
    PLAN_APPROVAL_TOOL_NAME,
    PLAN_CLARIFY_TOOL_NAME,
    hash_plan,
    is_plan_approval_call_id,
    is_plan_clarify_call_id,
)
from app.agentic.budget import (
    compose_headroom,
    estimate_residual_run_cost,
    estimate_resume_hold,
    estimate_run_cost,
    estimate_single_phase_cost,
)
from app.agentic.clarify import (
    ClarificationRecord,
    ClarifyInputError,
    nonblank_answers,
    parse_clarification_records,
    parse_clarify_edited_input,
    serialize_clarification_records,
)
from app.agentic.continuation import (
    get_error_envelope_from_server_state,
    get_run_ledger_from_server_state,
    resolve_continuation,
    resolve_continuation_decode,
)
from app.auth.dependency import current_user
from app.config import Settings, get_settings
from app.context import compaction as context_compaction
from app.db.models import Message, Project, User
from app.db.repositories import analytics as analytics_repo
from app.db.repositories import api_keys as api_keys_repo
from app.db.repositories import audit_events as audit_events_repo
from app.db.repositories import billing as billing_repo
from app.db.repositories import conversations as conversations_repo
from app.db.repositories import memory_facts as memory_repo
from app.db.repositories import messages as messages_repo
from app.db.repositories import preferences as preferences_repo
from app.db.repositories import projects as projects_repo
from app.db.repositories import streams as streams_repo
from app.db.repositories import tags as tags_repo
from app.db.repositories import usage as usage_repo
from app.db.repositories.usage import _effective_quota_usd
from app.db.session import get_db
from app.errors import (
    AppError,
    ErrorAction,
    ErrorEnvelope,
    not_found,
    platform_guest_limit_envelope,
)
from app.guest_limits import (
    count_guest_messages,
    count_guest_premium_messages,
    is_premium_tier,
)
from app.messages.continue_in_place import (
    clear_in_flight_continue,
    continue_base,
    mark_continue_attempt_in_flight,
    snapshot_continue_base,
)
from app.messages.projection import parts_to_provider_history, parts_to_semantic_replay
from app.middleware.ratelimit import limiter
from app.providers.factory import build_provider
from app.providers.models import (
    DEFAULT_EFFORT,
    FLASH_MODEL_ID,
    V4_PRO_MODEL_ID,
    fallback_binding_for,
    find_model,
    held_effort,
    implied_effort,
    internal_effort,
    key_required,
    legacy_tier,
    model_binding,
    model_of,
    requires_own_key,
    route_provider_id,
    store_model,
    unavailable_envelope,
)
from app.providers.pricing import compute_cost_breakdown, pricing_now
from app.providers.protocol import (
    AttachmentPayload,
    ResponseFormat,
)
from app.providers.protocol import (
    ChatMessage as ProviderChatMessage,
)
from app.providers.router import route_auto
from app.providers.tiers import (
    TierBinding,
    available_provider_backend_ids,
    deep_research_allowed_for_caller,
    flash_binding,
    get_binding,
    get_provider_route,
    is_known_tier,
    platform_provider_usable,
    route_adapter_available,
    tier_requires_pro,
    web_search_allowed_for_caller,
)
from app.routes.model_access import check_choosable, check_model
from app.runtime.context import RuntimeContext, derive_session_factory
from app.safety import SafetyDecision, check_user_turn
from app.schemas.common import ModelTierId, ReasoningEffortId, SubstitutionReasonCode
from app.schemas.conversation import (
    BranchConversationRequest,
    BulkActionRequest,
    BulkActionResponse,
    ConversationSearchResult,
    CreateConversationRequest,
    PatchConversationRequest,
    SendMessageRequest,
    ToolApprovalDecision,
)
from app.schemas.conversation import Conversation as ConversationSchema
from app.schemas.message import AttachmentPart
from app.schemas.preferences import UserPreferences
from app.schemas.share import ShareLinkResponse
from app.schemas.stream_events import SubmittedEvent
from app.streaming import replay_registry
from app.streaming.handler import (
    ResumeToolSeed,
    discard_unfilled_assistant_attempt,
    spawn_detached_producer,
    stream_inline_turn,
)
from app.streaming.reaper import stream_orphaned_envelope
from app.streaming.replay_registry import ReplayLogBuffer, ReplayLogTruncatedError
from app.streaming.sse import encode_error, encode_submitted
from app.streaming.stop_registry import is_stop_requested_async, request_stop_async
from app.tools.approval_settlement import (
    ApprovalDecisionConflict,
    ApprovalSettlementIncomplete,
    claim_and_settle_approval_outcome,
    find_settled_tool_result,
    settle_pseudo_tool_approval_outcome,
)
from app.tools.builtin import TOOL_REGISTRY, ToolInputError, validate_tool_input
from app.tools.resume_lookup import find_any_resumable_tool_call, find_resumable_tool_call
from app.uploads import extract_attachment_text, is_supported_attachment_type

router = APIRouter(prefix="/api/conversations", tags=["conversations"])


# Continuation instruction appended to the provider history when continuing a
# stopped turn. The prior (partial) assistant text is replayed as the trailing
# assistant turn, then THIS instruction is sent as the new user turn so the
# model extends its own response instead of restarting it. The fake provider
# detects this exact constant to emit a deterministic continuation (see
# app/providers/fake.py).
_CONTINUE_INSTRUCTION = (
    "Continue your previous response from exactly where it left off. "
    "Do not repeat or re-introduce anything already written."
)

# Continuation instructions sent as the new user turn when RESUMING a turn that
# paused on an approval-gated tool. They carry the human's decision so the model
# (and the deterministic fake provider) produces the post-tool answer. The
# handler emits the seeded `tool_result` BEFORE this turn streams. The phrases
# "Tool approved:" / "Tool denied:" are detected by the fake provider.
_RESUME_APPROVE_INSTRUCTION = (
    "Tool approved: the requested tool has been executed. Use its result to "
    "complete your response."
)
_RESUME_DENY_INSTRUCTION = (
    "Tool denied: the user declined the requested tool. Do not perform the "
    "action; briefly acknowledge and continue."
)


# Multi-worker note: this dict only lives in one process. Behind multiple
# uvicorn workers, a temporary chat created on worker A and posted to from
# worker B will 404. M2 may swap this for Redis or a signed-cookie token.
_TEMP_IDS: dict[UUID, set[UUID]] = defaultdict(set)


async def _enforce_retention(db: AsyncSession, user_id: UUID) -> None:
    """Apply the caller's retention policy before reading history.

    Honors BOTH the global `preferences.retention_days` and any per-conversation
    `retention_days` override, so the purge fires even when the user has no
    global window but has set a finite window on an individual conversation.
    """
    prefs = await preferences_repo.get_or_default(db, user_id)
    await conversations_repo.delete_older_than_for_user(
        db,
        user_id=user_id,
        global_retention_days=prefs.retention_days,
    )


def _eventsource_response(*args: Any, **kwargs: Any) -> EventSourceResponse:
    """Construct an EventSourceResponse with `no-store, no-transform`.

    sse-starlette ships a default `Cache-Control: no-cache` header and some
    versions do not let the constructor `headers=` arg override it cleanly.
    Post-mutating `response.headers` after construction is reliable.

    `no-transform` tells a proxy not to compress the stream. The Next.js server
    otherwise gzips it and holds every event until the answer ends.
    """
    r = EventSourceResponse(*args, **kwargs)
    r.headers["Cache-Control"] = "no-store, no-transform"
    r.headers["X-Accel-Buffering"] = "no"
    return r


# Pauses written before the Flash rename stored these ids. They are the same
# DeepSeek route as the current `deepseek-flash` binding.
_LEGACY_DEEPSEEK_MODEL_IDS = frozenset({"deepseek-v4-flash", "deepseek-v4-pro"})


def _resume_model_matches(pinned_model: str, binding: TierBinding) -> bool:
    """Whether a paused checkpoint still names the route that will resume it."""
    if pinned_model == binding.model_id:
        return True
    return (
        binding.provider_id == "deepseek"
        and binding.model_id == "deepseek-flash"
        and pinned_model in _LEGACY_DEEPSEEK_MODEL_IDS
    )


def _invalid_input(code: str, body: str) -> AppError:
    return AppError(
        ErrorEnvelope(
            code=code,
            severity="error",
            title="Invalid input",
            body=body,
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def _invalid_provider(provider_id: str) -> AppError:
    return _invalid_input("INVALID_PROVIDER", f"Unknown provider id {provider_id!r}.")


def _provider_unavailable(provider_id: str) -> AppError:
    return _invalid_input(
        "PROVIDER_UNAVAILABLE",
        f"Provider {provider_id!r} is not available for message routing.",
    )


def _validate_provider_id(provider_id: str | None, settings: Settings) -> None:
    if provider_id is None:
        return
    route = get_provider_route(provider_id)
    if route is None:
        raise _invalid_provider(provider_id)
    if not route_adapter_available(provider_id, settings):
        raise _provider_unavailable(provider_id)


def _resolve_binding(
    tier_id: ModelTierId,
    provider_id: str | None,
    settings: Settings,
) -> TierBinding:
    _validate_provider_id(provider_id, settings)
    binding = get_binding(
        tier_id,
        settings=settings,
        provider_id=provider_id,
    )
    if binding is not None:
        return binding
    if not is_known_tier(tier_id):
        raise _invalid_input("INVALID_TIER", f"Unknown tier id {tier_id!r}.")
    selected_provider = provider_id or get_settings().provider_backend
    raise _provider_unavailable(selected_provider)


def _selected_provider_id(provider_id: str | None, settings: Settings) -> str:
    return provider_id or settings.provider_backend


def _new_chat_choice(
    body: CreateConversationRequest,
    default: str,
    *,
    project_default: str | None = None,
) -> str:
    """The value stored on a new chat.

    A model request that names the model its project or Settings default already
    means keeps that value, so a `pro` default still starts chats at Max.
    """
    if body.selected_model_id is None:
        assert body.selected_tier_id is not None
        return project_default or body.selected_tier_id
    return store_model(body.selected_model_id, project_default or default)


def _chat_choice(stored: str, *, effort_chosen: bool) -> dict[str, Any]:
    return {
        "selected_tier_id": legacy_tier(stored),
        "selected_model_id": model_of(stored),
        "held_effort": implied_effort(stored, chosen=effort_chosen),
    }


async def _runs_research(
    db: AsyncSession,
    body: SendMessageRequest,
    conversation_id: UUID,
    *,
    user: User,
    settings: Settings,
    owned: bool,
) -> bool:
    """Whether this send starts or resumes an orchestrated run.

    Asked before the model is bound, so a research turn's key, budget gates and
    price are those of the model that will run it.
    """
    if not (
        settings.agentic_enabled
        and settings.tools_enabled
        and deep_research_allowed_for_caller(is_anonymous=user.is_anonymous)
    ):
        return False
    if body.agentic_mode is not None:
        return True
    if body.tool_approval is None or not owned:
        return False
    paused = await messages_repo.get_latest_assistant_with_status(
        db, conversation_id, status="awaiting_approval"
    )
    if paused is None:
        return False
    call_id = body.tool_approval.tool_call_id
    pending = find_resumable_tool_call(
        paused.parts, call_id, server_state=paused.server_state
    )
    if pending is None:
        return False
    if pending.get("name") in (PLAN_APPROVAL_TOOL_NAME, PLAN_CLARIFY_TOOL_NAME):
        return True
    _, checkpoint = resolve_continuation_decode(
        server_state=paused.server_state,
        tool_input=pending.get("input"),
        tool_call_id=call_id,
    )
    ledger = get_run_ledger_from_server_state(paused.server_state)
    return checkpoint.state is not None or ledger.orchestration_mode is not None


async def _bind_model(
    db: AsyncSession,
    body: SendMessageRequest,
    conversation_id: UUID,
    *,
    user: User,
    prefs: UserPreferences,
    settings: Settings,
) -> tuple[TierBinding, str]:
    """The binding and backend for a send that names a model."""
    assert body.model_id is not None
    chosen = check_model(body.model_id, user, settings)
    if body.provider_id not in (None, chosen.provider_id):
        raise _invalid_input("INVALID_INPUT", "providerId does not serve this model.")
    row = await conversations_repo.owned_by(db, conversation_id, user.id)
    model = chosen
    if await _runs_research(
        db, body, conversation_id, user=user, settings=settings, owned=row is not None
    ):
        # Deep Research always runs on V4.1 Flash so a run fits its cost cap.
        flash = find_model(FLASH_MODEL_ID, settings)
        assert flash is not None
        model = flash
    # A temporary chat has no row. It reads the default the way its create
    # response did, so it runs at the effort it was told.
    stored = (
        row.selected_tier_id
        if row is not None
        else store_model(chosen.id, preferences_repo.stored_default(prefs))
    )
    binding = model_binding(
        model,
        settings,
        effort=body.effort
        or prefs.default_effort
        or held_effort(stored)
        or DEFAULT_EFFORT,
        requested=chosen,
    )
    return binding, route_provider_id(model, settings)


def _ephemeral_expires_at(settings: Settings) -> datetime:
    """Absolute expiry instant for an ephemeral conversation.

    `now + EPHEMERAL_CONVERSATION_TTL_HOURS`. A non-positive TTL falls back to
    24h defensively so an ephemeral chat always carries a finite expiry.
    """
    hours = settings.ephemeral_conversation_ttl_hours
    if hours <= 0:
        hours = 24
    return datetime.now(UTC) + timedelta(hours=hours)


def _combine_instructions(
    user_instructions: str | None,
    project_instructions: str | None,
) -> str:
    """Concat user-global + project custom instructions for a Project.

    The user-global instructions come first, the project's are appended,
    separated by a blank line. Empty/whitespace-only parts are dropped so we
    never emit a leading/trailing blank-line artifact, and an all-empty result
    is `""` (byte-for-byte what the path without project instructions passed). NEVER replaces — a
    Project's instructions are additive, a labeled default layered on top of the
    user's own. The result threads to the SAME user-turn wrapper the user-global
    instructions already used (there is no system-prompt seam in this codebase).
    """
    parts = [
        part.strip()
        for part in (user_instructions, project_instructions)
        if part is not None and part.strip()
    ]
    return "\n\n".join(parts)


def _ensure_provider_usable(
    *,
    provider_id: str,
    settings: Settings,
    api_key: str | None,
    binding: TierBinding | None = None,
) -> None:
    def _unavailable() -> AppError:
        if binding is not None and binding.picked is not None:
            return AppError(
                unavailable_envelope(binding.model_id, settings, saved=False),
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return _provider_unavailable(provider_id)

    # Claude and OpenAI models picked by id run only on the person's own key.
    if binding is not None and binding.picked is not None and api_key is None:
        model = find_model(binding.model_id, settings)
        if model is not None and requires_own_key(model):
            raise key_required(model)
    if provider_id == "fake":
        if not platform_provider_usable(provider_id, settings):
            raise _unavailable()
        return
    if api_key is not None:
        return
    if not platform_provider_usable(provider_id, settings):
        raise _unavailable()


def _map_reasoning_effort(
    effort: ReasoningEffortId | None,
    binding: TierBinding,
) -> tuple[str | None, bool | None]:
    """Map a per-turn reasoning-effort hint to provider call overrides.

    Returns `(reasoning_effort_override, thinking_override)` — each None means
    "use the binding default unchanged" at the provider call.

    DeepSeek:
    - `auto` / None use the binding default (Fast thinking off, Smart `high`,
      Pro `max`). Auto-routed turns use the routed tier's binding.
    - `minimal` sends `low`, except Fast stays thinking off.
    - `standard` sends `high` and turns thinking on, including on Fast.
    - `extended` sends `max` and turns thinking on, including on Fast.

    Other providers keep the previous mapping:
    - `auto` / None  -> `(binding.reasoning_effort, None)`
    - `minimal`      -> `(None, False)`
    - `standard`     -> `("medium", None)`
    - `extended`     -> `("high", None)`

    Providers that don't support effort hints ignore them, so this is always a
    safe, graceful hint — it NEVER raises for an unsupported effort.
    """
    if binding.provider_id == "deepseek":
        return _map_deepseek_reasoning_effort(effort, binding)
    if effort is None or effort == "auto":
        return binding.reasoning_effort, None
    if effort == "minimal":
        return None, False
    if effort == "standard":
        return "medium", None
    # "extended"
    return "high", None


def _map_deepseek_reasoning_effort(
    effort: ReasoningEffortId | None,
    binding: TierBinding,
) -> tuple[str | None, bool | None]:
    """DeepSeek tier by effort table for the call that produces the user's answer."""
    if effort is None or effort == "auto":
        return binding.reasoning_effort, None
    if effort == "minimal":
        if binding.tier.id == "fast" or binding.thinking is False:
            return None, False
        return "low", True
    if effort == "standard":
        return "high", True
    return "max", True


def _map_internal_reasoning_effort(
    effort: ReasoningEffortId | None,
    binding: TierBinding,
) -> tuple[str | None, bool | None]:
    """Effort for internal calls that do not produce the user's answer.

    Planner, workers, verifier, titles, and compaction stay at the previous
    DeepSeek levels so a Pro `max` answer does not raise those calls. Other
    providers keep the same mapping as the user-facing call.
    """
    if binding.provider_id != "deepseek":
        return _map_reasoning_effort(effort, binding)
    if binding.tier.id == "fast" or binding.thinking is False:
        return None, False
    if effort == "minimal":
        return None, False
    # Previous Smart default was provider `high`; previous Pro/Extended was `high`.
    return "high", True


def _can_read(binding: TierBinding, attachment: AttachmentPayload) -> bool:
    """Whether a replacement on `binding` gets what is in the attachment.

    Stored messages keep no file content, so no model can read one from them.
    A model without vision reads only the text extracted from a file.
    """
    if attachment.data is None:
        return False
    return binding.supports_vision or (
        attachment.media_type != "image" and bool(attachment.extracted_text)
    )


async def _select_fallback_route(
    tier_id: ModelTierId,
    primary_provider_id: str,
    settings: Settings,
    *,
    user: User,
    db: AsyncSession,
    resolved_api_key: str | None,
    primary: TierBinding,
    primary_route_id: str,
    platform_paid: bool = True,
    saved_keys: bool = True,
    attachments: Sequence[AttachmentPayload] = (),
) -> tuple[TierBinding, str, str | None] | None:
    """Pick a single alternate route to retry on a provider fallback.

    Policy (ALL routing decisions live here; the handler stays dumb):

    - DeepSeek V4 Pro is stood in for by V4.1 Flash, on the same route and key,
      ahead of every other provider. There is one retry, so nothing follows it.

    Otherwise:

    - Candidates = real adapter backends (`available_provider_backend_ids`)
      MINUS the primary, that are usable either on the platform key
      (`platform_provider_usable`) OR via a stored BYOK key for the caller, and
      whose adapter is allowed in this runtime (`route_adapter_available`).
    - Iterate a FIXED safe order (deepseek, anthropic, openai, fake) and pick the
      first candidate with a non-None `get_binding(tier_id, provider_id=cand)`.
    - Resolve that candidate's BYOK key (mirrors the primary BYOK lookup).

    `platform_paid=False` leaves only candidates the caller has a key for, as
    for every research run on the person's own key, and
    `saved_keys=False` only those the platform can call. A candidate that
    cannot read all of `attachments` is passed over, so it never answers from
    the message's text alone.

    Returns `(binding, provider_id, api_key)` or None when no alternate exists.

    The `fake` backend is included so the dev/test path can exercise the retry:
    when the active backend is `fake`, the fallback binding's `model_id` is
    switched to `"fake-fallback"` so the fake provider streams normally on the
    retry (it only raises pre-token on the primary `model_id`).
    """
    if primary.provider_id == "deepseek" and primary.model_id == V4_PRO_MODEL_ID:
        return flash_binding(primary), primary_route_id, resolved_api_key
    # Fixed safe order. `fake` last so real providers always win when present.
    preferred_order = ("deepseek", "anthropic", "openai", "fake")
    available = set(available_provider_backend_ids())
    for candidate in preferred_order:
        if candidate not in available:
            continue
        # Skip the primary route — EXCEPT the `fake` dev/test backend, which may
        # serve as its own fallback: the `model_id="fake-fallback"` swap below
        # makes it a genuinely distinct route that streams instead of re-raising.
        # Real providers never self-fall-back (a single usable provider correctly
        # yields no alternate and the error surfaces), and `fake` is gated out of
        # production entirely by `route_adapter_available`/`platform_provider_usable`,
        # so prod is unchanged — this only lights up the dev/test retry seam.
        if candidate == primary_provider_id and candidate != "fake":
            continue
        if not route_adapter_available(candidate, settings):
            continue
        # Resolve a BYOK key for the candidate (non-anonymous users only).
        candidate_key: str | None = None
        if saved_keys and not user.is_anonymous:
            candidate_key = await api_keys_repo.get_decrypted_for_user(
                db, user_id=user.id, provider=candidate
            )
        # Usable iff the platform can call it OR the caller has a BYOK key.
        if candidate_key is None and not (
            platform_paid and platform_provider_usable(candidate, settings)
        ):
            continue
        candidate_binding = get_binding(tier_id, settings=settings, provider_id=candidate)
        if candidate_binding is None:
            continue
        if not all(_can_read(candidate_binding, item) for item in attachments):
            continue
        if candidate == "fake":
            # Distinct model id so the fake provider streams (doesn't re-raise)
            # on the retry — see providers/fake.py FORCE_FALLBACK_RETRY marker.
            candidate_binding = replace(candidate_binding, model_id="fake-fallback")
        return candidate_binding, candidate, candidate_key
    return None


def _stream_in_progress() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="STREAM_IN_PROGRESS",
            severity="error",
            title="A response is still streaming",
            body="This conversation already has a response in progress. "
            "Wait for it to finish or stop it before sending again.",
        ),
        status.HTTP_409_CONFLICT,
    )


# How long a send waits for a turn the user just Stopped to finish tearing down
# (persist the partial, release the single-active guard) before answering 409.
_STOPPING_STREAM_GRACE_SECONDS = 3.0
_STOPPING_STREAM_POLL_SECONDS = 0.1


async def _await_stopping_stream_release(db: AsyncSession, stream_id: UUID) -> bool:
    """Wait briefly for a STOPPED turn's stream row to release. True if it did.

    Stop is two requests racing: `POST /stop` plus the aborted SSE fetch. The
    old producer needs a poll interval and one commit to persist its partial
    and release the guard, and a send right after Stop can land inside that
    window. Waiting only while a stop is requested keeps a genuinely streaming
    turn an immediate 409. Probes on fresh sessions: the request session's own
    transaction may not see the other session's commit.

    Best-effort across machines: the stop flag lives in the in-process
    registry unless the Redis stop store is configured, so behind several
    machines a send that lands on a machine other than the one that took
    `POST /stop` sees no flag and 409s at once. The FE keeps the draft and
    offers "Send again" for exactly that case.
    """
    factory = RuntimeContext.from_session(db).session_factory

    async def _released() -> bool:
        async with factory() as probe:
            row = await streams_repo.get_by_id(probe, stream_id=stream_id)
        return row is None or row.status != "active"

    deadline = time.monotonic() + _STOPPING_STREAM_GRACE_SECONDS
    while True:
        if await _released():
            return True
        if not await is_stop_requested_async(stream_id):
            # The old turn may have committed and cleared its flag between the
            # two reads above; look at the row once more before refusing.
            return await _released()
        if time.monotonic() >= deadline:
            return False
        await asyncio.sleep(_STOPPING_STREAM_POLL_SECONDS)


async def _abandon_unstarted_stream_claim(
    db: AsyncSession, stream_id: UUID | None
) -> None:
    """Release an active stream after a pre-SSE ``AppError`` (H-003).

    ``AppError`` is converted to a JSON response by the exception handler, so
    ``get_db`` commits instead of rolling back. An uncommitted ``create_stream``
    would otherwise become a durable ``active`` row and block the next turn with
    ``STREAM_IN_PROGRESS`` (sibling deny before winner resume). Rollback undoes
    an uncommitted claim; if prepare already committed the row, mark it
    terminal to release the single-active guard. Also drops any B9 platform
    budget reservation held for the stream.
    """
    if stream_id is None:
        return
    await db.rollback()
    row = await streams_repo.get_by_id(db, stream_id=stream_id)
    if row is not None and row.status == "active":
        await streams_repo.mark_status(
            db,
            stream_id=stream_id,
            status="error",
            release_active_guard=True,
        )
        await usage_repo.release_platform_budget(db, stream_id=stream_id)
        await db.commit()
    else:
        with contextlib.suppress(Exception):
            await usage_repo.release_platform_budget(db, stream_id=stream_id)
            await db.commit()


async def _clear_unfinished_continue_in_place(
    session_factory: async_sessionmaker[AsyncSession],
    message_id: UUID,
    client_message_id: UUID,
) -> None:
    """Restore a stopped answer when Continue never finished writing it."""
    async with session_factory() as session:
        row = await messages_repo.get_by_id(session, message_id)
        if row is None or continue_base(row.server_state) is None:
            return
        base = continue_base(row.server_state)
        if base is None:
            return
        if isinstance(base.get("parts"), list):
            row.parts = list(base["parts"])
        if isinstance(base.get("status"), str):
            row.status = str(base["status"])
        row.attribution = (
            dict(base["attribution"])
            if isinstance(base.get("attribution"), dict)
            else None
        )
        row.cost_usd = (
            float(base["costUsd"])
            if isinstance(base.get("costUsd"), (int, float))
            else None
        )
        row.server_state = clear_in_flight_continue(
            row.server_state if isinstance(row.server_state, dict) else None,
            client_message_id,
        )
        await session.commit()


async def _refuse_unreserved_platform_hold(
    db: AsyncSession,
    *,
    stream_id: UUID | None,
    user_id: UUID,
    conversation_id: UUID,
    tier_id: str,
    provider_id: str,
) -> None:
    """Roll the uncommitted turn back and raise the existing budget error.

    ``reserve_platform_budget`` writes no hold when remaining is below the
    amount. The history change is still in this transaction, so the rollback
    inside the abandon drops the user insert, regenerate delete, or edit
    truncation together with the stream claim.
    """
    await _abandon_unstarted_stream_claim(db, stream_id)
    async with derive_session_factory(db)() as event_db:
        await analytics_repo.record(
            event_db,
            user_id=user_id,
            event_type="budget.exceeded",
            properties={
                "conversationId": str(conversation_id),
                "requestedTierId": tier_id,
                "providerId": provider_id,
                "scope": "reservation",
            },
        )
        await event_db.commit()
    raise _budget_exceeded()


def _duplicate_in_flight() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="DUPLICATE_IN_FLIGHT",
            severity="error",
            title="Duplicate request",
            body="A prior submission with this clientMessageId is still in flight.",
        ),
        status.HTTP_409_CONFLICT,
    )


def _stream_replay_truncated_envelope() -> ErrorEnvelope:
    return ErrorEnvelope(
        code="STREAM_REPLAY_TRUNCATED",
        severity="error",
        title="Stream replay expired",
        body=(
            "This stream's replay buffer no longer has the full event history. "
            "Start a new message to continue."
        ),
    )


def _stream_replay_truncated() -> AppError:
    return AppError(
        _stream_replay_truncated_envelope(),
        status.HTTP_410_GONE,
    )


def _stream_replay_unavailable_envelope() -> ErrorEnvelope:
    return ErrorEnvelope(
        code="STREAM_REPLAY_UNAVAILABLE",
        severity="error",
        title="Stream replay unavailable",
        body=(
            "The prior message is still in flight, but its live replay buffer "
            "is not available. Try reconnecting in a moment."
        ),
    )


def _idempotency_mismatch() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="IDEMPOTENCY_MISMATCH",
            severity="error",
            title="Conflicting duplicate request",
            body=(
                "A prior submission used this clientMessageId with different "
                "request parameters. Send a new clientMessageId for the changed request."
            ),
        ),
        status.HTTP_409_CONFLICT,
    )


def _nothing_to_continue() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="NOTHING_TO_CONTINUE",
            severity="warning",
            title="Nothing to continue",
            body="This conversation has no stopped response to continue. "
            "Send a new message or regenerate instead.",
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def _agentic_checkpoint_pending() -> AppError:
    """H-008: continueTurn cannot recover an agentic tool-HITL checkpoint."""
    return AppError(
        ErrorEnvelope(
            code="AGENTIC_CHECKPOINT_PENDING",
            severity="warning",
            title="Agentic approval pending",
            body=(
                "This conversation has an agentic run paused for tool approval. "
                "Use toolApproval to resume that checkpoint; continueTurn cannot "
                "recover it."
            ),
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def _agentic_checkpoint_invalid(reason: str | None) -> AppError:
    """AC-06: the persisted checkpoint no longer decodes, so the run cannot resume.

    Raised BEFORE any settlement: consuming the approval would burn it on a turn
    that can never continue, leaving the conversation unrecoverable.
    """
    detail = f" ({reason})" if reason else ""
    return AppError(
        ErrorEnvelope(
            code="AGENTIC_CHECKPOINT_INVALID",
            severity="error",
            title="Paused run cannot be resumed",
            body=(
                f"The saved checkpoint for this paused run is unreadable{detail}. "
                "Stop the turn and send the message again — approving it would "
                "discard the approval without resuming the run."
            ),
        ),
        status.HTTP_409_CONFLICT,
    )


def _nothing_to_resume() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="NOTHING_TO_RESUME",
            severity="warning",
            title="Nothing to resume",
            body="This conversation has no tool awaiting approval. "
            "Send a new message instead.",
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def _approval_decision_conflict(exc: ApprovalDecisionConflict) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="APPROVAL_DECISION_CONFLICT",
            severity="error",
            title="Approval decision conflict",
            body=str(exc),
        ),
        status.HTTP_409_CONFLICT,
    )


def _approval_already_settled() -> AppError:
    """A-1: sequential re-approve after settlement must not re-enter fan-out."""
    return AppError(
        ErrorEnvelope(
            code="APPROVAL_ALREADY_SETTLED",
            severity="warning",
            title="Approval already settled",
            body=(
                "This approval was already settled. Refresh the conversation "
                "instead of approving again."
            ),
        ),
        status.HTTP_409_CONFLICT,
    )


def _approval_settlement_incomplete(exc: ApprovalSettlementIncomplete) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="APPROVAL_SETTLEMENT_INCOMPLETE",
            severity="error",
            title="Approval settlement incomplete",
            body=str(exc),
        ),
        status.HTTP_409_CONFLICT,
    )


def _attachments_unsupported() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="ATTACHMENTS_UNSUPPORTED",
            severity="warning",
            title="Attachments are not supported by this model",
            body="Choose a model tier that supports attachments, or remove the files "
            "and send the message again.",
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def _vision_unsupported() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="VISION_UNSUPPORTED",
            severity="warning",
            title="This model can't read images",
            body="Switch to a vision-capable model or remove the image, then send "
            "the message again.",
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def _safety_blocked(decision: SafetyDecision) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="SAFETY_BLOCKED",
            severity="warning",
            title="Message blocked",
            body="The message could not be sent because it matched a configured safety rule.",
            meta={
                "reasonCode": decision.reason_code,
                "source": decision.source,
            },
        ),
        status.HTTP_400_BAD_REQUEST,
    )


async def _record_moderation_blocked(
    db: AsyncSession,
    *,
    user: User,
    decision: SafetyDecision,
    conversation_id: UUID,
) -> None:
    """Persist a `moderation.blocked` audit event for a blocked turn.

    Uses an INDEPENDENT session (mirroring the `budget.exceeded` analytics
    write) so the record survives the request rollback that the subsequent
    `_safety_blocked` AppError triggers, while staying bound to the same engine
    as `db` (so tests observe it on their per-test SQLite file). Content-free:
    only the reason code, source, and conversation id are stored.
    """
    details: dict[str, str] = {"conversationId": str(conversation_id)}
    if decision.reason_code:
        details["reasonCode"] = decision.reason_code
    if decision.source:
        details["source"] = decision.source
    async with derive_session_factory(db)() as event_db:
        await audit_events_repo.record(
            event_db,
            user_id=user.id,
            event_type="moderation.blocked",
            details=details,
        )
        await event_db.commit()


def _request_fingerprint(
    body: SendMessageRequest,
    *,
    provider_id: str,
) -> dict[str, object]:
    """Stable replay guard for a normal user-message submission.

    Store only a digest: the message text already lives in `parts`, and raw
    attachment payload bytes must never be duplicated in an idempotency column.
    """
    payload_hashes = [_attachment_payload_sha256(attachment) for attachment in body.attachments]
    # AR-020: v2 includes response-affecting controls so reusing a clientMessageId
    # with a different agentic/effort/format mode cannot silently replay.
    if body.response_format is not None:
        response_format_payload: dict[str, object] = {
            "type": body.response_format.type,
        }
        if body.response_format.schema_ is not None:
            response_format_payload["schema"] = body.response_format.schema_
    else:
        response_format_payload = {}
    payload = {
        "tierId": body.tier_id,
        "providerId": provider_id,
        "text": body.text,
        "webSearch": bool(body.web_search),
        "regenerate": bool(body.regenerate),
        "continueTurn": bool(body.continue_turn),
        "continueInPlace": bool(body.continue_in_place),
        "editMessageId": body.edit_message_id,
        "agenticMode": body.agentic_mode,
        "reasoningEffort": body.reasoning_effort,
        "responseFormat": response_format_payload or None,
        "attachments": [
            {
                "id": attachment.id,
                "name": attachment.name,
                "mediaType": attachment.media_type,
                "mimeType": attachment.mime_type,
                "sizeBytes": attachment.size_bytes,
            }
            for attachment in body.attachments
        ],
    }
    # Added only for model requests, so a tier request's digest is unchanged.
    if body.model_id is not None:
        payload["modelId"] = body.model_id
        payload["effort"] = body.effort
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return {
        "v": 2,
        "sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
        **(
            {"attachmentPayloadSha256": payload_hashes}
            if any(payload_hash is not None for payload_hash in payload_hashes)
            else {}
        ),
    }


def _attachment_payload_sha256(attachment: AttachmentPart) -> str | None:
    encoded: str | None
    if attachment.data_url is not None:
        encoded = (
            attachment.data_url.split(",", 1)[1]
            if attachment.data_url.startswith("data:") and "," in attachment.data_url
            else attachment.data_url
        )
    else:
        encoded = attachment.content_base64
    if encoded is None:
        return None
    try:
        material = base64.b64decode(encoded.encode("ascii"), validate=True)
    except (UnicodeEncodeError, binascii.Error):
        material = encoded.encode("utf-8", errors="surrogatepass")
    return hashlib.sha256(material).hexdigest()


def _request_fingerprints_match(
    stored: dict[str, object],
    incoming: dict[str, object],
) -> bool:
    if stored == incoming:
        return True
    if stored.get("v") != incoming.get("v") or stored.get("sha256") != incoming.get("sha256"):
        return False

    stored_hashes = stored.get("attachmentPayloadSha256")
    incoming_hashes = incoming.get("attachmentPayloadSha256")
    if not isinstance(stored_hashes, list) or not isinstance(incoming_hashes, list):
        # Metadata-only retries omit transient payloads, and legacy stored
        # fingerprints have no payload digest. The metadata digest above still
        # has to match exactly.
        return True
    if len(stored_hashes) != len(incoming_hashes):
        return False
    for stored_hash, incoming_hash in zip(stored_hashes, incoming_hashes, strict=True):
        if (
            isinstance(stored_hash, str)
            and isinstance(incoming_hash, str)
            and stored_hash != incoming_hash
        ):
            return False
    return True


async def _replay_buffer_events(
    *,
    request: Request | None,
    buffer: ReplayLogBuffer,
    expected_user_message_id: UUID | None = None,
) -> AsyncIterator[ServerSentEvent]:
    """Replay one live buffer and surface truncation as an SSE error frame."""
    try:
        subscription = await buffer.subscribe()
        first_event = True
        async for sse_event in subscription.events():
            if first_event and expected_user_message_id is not None:
                first_event = False
                if _submitted_message_id(sse_event) != expected_user_message_id:
                    yield encode_error(_stream_replay_unavailable_envelope())
                    return
            if request is not None and await request.is_disconnected():
                return
            yield sse_event
    except ReplayLogTruncatedError:
        yield encode_error(_stream_replay_truncated_envelope())


def _submitted_message_id(event: ServerSentEvent) -> UUID | None:
    if event.event != "submitted" or not isinstance(event.data, str):
        return None
    try:
        payload = json.loads(event.data)
        raw_message_id = payload.get("messageId")
        return UUID(raw_message_id) if isinstance(raw_message_id, str) else None
    except (ValueError, TypeError, json.JSONDecodeError):
        return None


def _attachment_invalid(body: str) -> AppError:
    return _invalid_input("INVALID_ATTACHMENT", body)


def _decode_base64(value: str) -> bytes:
    try:
        return base64.b64decode(value.encode("ascii"), validate=True)
    except (UnicodeEncodeError, binascii.Error) as exc:
        raise _attachment_invalid("Attachment payload must be valid base64.") from exc


def _decode_attachment_payloads(
    attachments: list[AttachmentPart],
    *,
    max_count: int,
    max_bytes: int,
) -> list[AttachmentPayload]:
    """Validate request attachments and return transient provider payloads."""
    if not attachments:
        return []
    if max_count < 0 or max_bytes < 1:
        raise _attachment_invalid("Attachment limits are misconfigured.")
    if len(attachments) > max_count:
        raise _attachment_invalid(f"Attach at most {max_count} files.")

    payloads: list[AttachmentPayload] = []
    for attachment in attachments:
        if not is_supported_attachment_type(attachment.media_type, attachment.mime_type):
            raise _attachment_invalid("Attachment type is not supported.")
        if attachment.size_bytes <= 0:
            raise _attachment_invalid("Attachment payload cannot be empty.")
        if attachment.size_bytes > max_bytes:
            raise _attachment_invalid(f"Each attachment must be {max_bytes} bytes or smaller.")
        if attachment.data_url is not None and attachment.content_base64 is not None:
            raise _attachment_invalid(
                "Send either dataUrl or contentBase64 for an attachment, not both."
            )

        encoded: str
        if attachment.data_url is not None:
            if not attachment.data_url.startswith("data:") or "," not in attachment.data_url:
                raise _attachment_invalid("Attachment dataUrl must be a base64 data URL.")
            header, encoded = attachment.data_url.split(",", 1)
            metadata = header[5:].split(";")
            data_url_mime = metadata[0] if metadata else ""
            if data_url_mime != attachment.mime_type:
                raise _attachment_invalid("Attachment dataUrl MIME type must match mimeType.")
            if "base64" not in metadata[1:]:
                raise _attachment_invalid("Attachment dataUrl must be base64 encoded.")
        elif attachment.content_base64 is not None:
            encoded = attachment.content_base64
        else:
            raise _attachment_invalid("Attachment payload is required.")

        data = _decode_base64(encoded)
        if len(data) != attachment.size_bytes:
            raise _attachment_invalid("Attachment sizeBytes must match payload size.")
        if len(data) > max_bytes:
            raise _attachment_invalid(f"Each attachment must be {max_bytes} bytes or smaller.")
        extracted_text = extract_attachment_text(
            media_type=attachment.media_type,
            mime_type=attachment.mime_type,
            data=data,
        )
        if attachment.media_type == "text" and extracted_text is None:
            raise _attachment_invalid("Text attachment could not be decoded.")
        payloads.append(
            AttachmentPayload(
                id=attachment.id,
                name=attachment.name,
                media_type=attachment.media_type,
                mime_type=attachment.mime_type,
                size_bytes=attachment.size_bytes,
                data=data,
                extracted_text=extracted_text,
            )
        )
    return payloads


def _attachment_payloads_from_parts(parts: object) -> list[AttachmentPayload]:
    """Recover metadata-only provider payloads from a persisted user message."""
    if not isinstance(parts, list):
        return []
    payloads: list[AttachmentPayload] = []
    for part in parts:
        if not isinstance(part, dict) or part.get("type") != "attachment":
            continue
        raw_media_type = part.get("mediaType")
        if raw_media_type not in ("image", "pdf", "text"):
            continue
        media_type = cast(Literal["image", "pdf", "text"], raw_media_type)
        name = str(part.get("name") or "attachment")
        mime_type = str(part.get("mimeType") or "")
        size_raw = part.get("sizeBytes")
        size_bytes = int(size_raw) if isinstance(size_raw, int) else 0
        payloads.append(
            AttachmentPayload(
                id=str(part.get("id") or ""),
                name=name,
                media_type=media_type,
                mime_type=mime_type,
                size_bytes=size_bytes,
                data=None,
            )
        )
    return payloads


def _user_text_from_parts(parts: object) -> str:
    """The user turn's text as the provider sees it, via the one projection."""
    projected = parts_to_provider_history(parts, role="user")
    return projected.text if projected is not None else ""


def _ms_until_next_month(now: datetime | None = None) -> int:
    """Milliseconds from `now` until the next calendar-month UTC start.

    Drives `retry_after_ms` on the budget envelope: the cost ledger resets when
    the period rolls over, so the FE can surface "try again next month". Clamped
    to >= 0 defensively (clock skew should never make this negative).
    """
    ref = now if now is not None else datetime.now(UTC)
    if ref.month == 12:
        nxt = ref.replace(
            year=ref.year + 1, month=1, day=1, hour=0, minute=0, second=0, microsecond=0
        )
    else:
        nxt = ref.replace(month=ref.month + 1, day=1, hour=0, minute=0, second=0, microsecond=0)
    return max(0, int((nxt - ref).total_seconds() * 1000))


def _budget_exceeded() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="PLATFORM_BUDGET_EXCEEDED",
            severity="warning",
            title="Usage limit reached",
            body="You've reached your usage budget for this period.",
            retry_after_ms=_ms_until_next_month(),
            actions=[ErrorAction(label="View usage", kind="open_settings")],
        ),
        status.HTTP_429_TOO_MANY_REQUESTS,
    )


def _conversation_budget_exceeded() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="CONVERSATION_BUDGET_EXCEEDED",
            severity="warning",
            title="Conversation limit reached",
            body="This conversation has reached the per-conversation spend cap "
            "you set. Raise or clear the cap in settings, or start a new chat.",
            actions=[ErrorAction(label="View usage", kind="open_settings")],
        ),
        status.HTTP_429_TOO_MANY_REQUESTS,
    )


def _pro_required() -> AppError:
    return AppError(
        ErrorEnvelope(
            code="PRO_REQUIRED",
            severity="warning",
            title="Upgrade required",
            body=(
                "This platform-paid route requires Pro. Bring your own key or upgrade to continue."
            ),
            actions=[ErrorAction(label="View billing", kind="open_settings")],
        ),
        status.HTTP_402_PAYMENT_REQUIRED,
    )


async def _enforce_platform_entitlement(
    db: AsyncSession,
    *,
    user: User,
    tier_id: ModelTierId,
    api_key: str | None,
) -> None:
    if api_key is not None or not tier_requires_pro(tier_id):
        return
    if await _has_platform_pro_access(db, user=user, api_key=api_key):
        return
    raise _pro_required()


async def _has_platform_pro_access(
    db: AsyncSession,
    *,
    user: User,
    api_key: str | None,
) -> bool:
    if api_key is not None:
        return True
    return await billing_repo.has_active_pro_entitlement(db, user_id=user.id)


@router.get("/search", response_model=list[ConversationSearchResult])
@limiter.limit(lambda: get_settings().rate_limit_search)
async def search_conversations(
    q: Annotated[str, Query(min_length=1, max_length=100)],
    request: Request,
    response: Response,
    limit: Annotated[int, Query(ge=1, le=50)] = 25,
    # Transparency-native advanced-search filters (D-advanced-search). All
    # optional with `None` defaults so a bare `?q=` is the exact legacy search.
    # Wire names are camelCase via the aliases; `dateFrom`/`dateTo` parse from
    # ISO-8601, `projectId`/`tagId` from UUID strings, cost as floats.
    served_model: Annotated[str | None, Query(alias="servedModel", max_length=64)] = None,
    cost_min: Annotated[float | None, Query(alias="costMin", ge=0)] = None,
    cost_max: Annotated[float | None, Query(alias="costMax", ge=0)] = None,
    date_from: Annotated[datetime | None, Query(alias="dateFrom")] = None,
    date_to: Annotated[datetime | None, Query(alias="dateTo")] = None,
    project_id: Annotated[UUID | None, Query(alias="projectId")] = None,
    tag_id: Annotated[UUID | None, Query(alias="tagId")] = None,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ConversationSearchResult]:
    await _enforce_retention(db, user.id)
    return await conversations_repo.search_for_user(
        db,
        user.id,
        query=q,
        limit=limit,
        served_model=served_model,
        cost_min=cost_min,
        cost_max=cost_max,
        date_from=date_from,
        date_to=date_to,
        project_id=project_id,
        tag_id=tag_id,
    )


@router.get("/search/models", response_model=list[str])
@limiter.limit(lambda: get_settings().rate_limit_search)
async def search_model_names(
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> list[str]:
    """The names the search model filter offers: those recorded on answers."""
    await _enforce_retention(db, user.id)
    return await conversations_repo.recorded_model_names(db, user.id)


@router.post("/bulk", response_model=BulkActionResponse)
@limiter.limit(lambda: get_settings().rate_limit_conversations_bulk)
async def bulk_conversation_action(
    body: BulkActionRequest,
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> BulkActionResponse:
    """Apply a multi-select action over the caller's OWN conversations.

    Declared BEFORE `GET /{conversation_id}` so the literal `/bulk` path isn't
    shadowed by the `{conversation_id}` path param (same ordering reason `/search`
    precedes `/{conversation_id}`).

    Actions: archive / unarchive / delete / tag / untag. Every id is owner-scoped
    in the repo — a forged id belonging to another user is silently ignored
    (IDOR-safe), so `affected` may be lower than the number of ids sent without an
    error and the response can't be used to probe foreign ids. For tag/untag the
    target `tagId` must be the caller's own (404 otherwise — never leaks another
    user's tag). Temporary chats (in-process synthetic ids) have no DB rows, so
    they simply don't match and are ignored. Emits a single
    `conversation.bulk_<action>` audit event.
    """
    # Parse the conversation ids; a non-UUID entry is a client bug (400) rather
    # than a silent drop, so the FE learns it sent garbage.
    try:
        conversation_ids = [UUID(cid) for cid in body.conversation_ids]
    except ValueError as exc:
        raise _invalid_input(
            "INVALID_INPUT", "conversationIds must all be UUIDs."
        ) from exc

    affected = 0
    if body.action in ("archive", "unarchive"):
        affected = await conversations_repo.bulk_set_archived(
            db,
            conversation_ids=conversation_ids,
            user_id=user.id,
            archived=body.action == "archive",
        )
    elif body.action == "delete":
        affected = await conversations_repo.bulk_delete(
            db,
            conversation_ids=conversation_ids,
            user_id=user.id,
        )
    else:  # "tag" / "untag" — `tag_id` is required (enforced by the schema).
        # The schema's model_validator guarantees `tag_id` is present for these
        # actions; re-check defensively so mypy sees a non-None value (and a
        # malformed body can't NPE here).
        if body.tag_id is None:  # pragma: no cover — schema guarantees this
            raise _invalid_input(
                "INVALID_INPUT", "tagId is required for tag/untag actions."
            )
        try:
            tag_uuid = UUID(body.tag_id)
        except ValueError as exc:
            raise _invalid_input("INVALID_INPUT", "tagId must be a UUID.") from exc
        # Validate the tag is the caller's own — 404 (never leaks another user's
        # tag) if not. Owner-scoped fetch.
        tag = await tags_repo.get_for_user(db, tag_id=tag_uuid, user_id=user.id)
        if tag is None:
            raise not_found("tag")
        if body.action == "tag":
            affected = await conversations_repo.bulk_add_tag(
                db,
                conversation_ids=conversation_ids,
                user_id=user.id,
                tag_id=tag_uuid,
            )
        else:
            affected = await conversations_repo.bulk_remove_tag(
                db,
                conversation_ids=conversation_ids,
                user_id=user.id,
                tag_id=tag_uuid,
            )

    await audit_events_repo.record(
        db,
        user_id=user.id,
        event_type=f"conversation.bulk_{body.action}",
        details={"affected": affected},
    )
    return BulkActionResponse(affected=affected)


@router.get("/{conversation_id}", response_model=ConversationSchema)
async def get_conversation(
    conversation_id: UUID,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationSchema:
    await _enforce_retention(db, user.id)
    convo = await conversations_repo.get_for_user(db, conversation_id, user.id)
    if convo is None:
        raise not_found("conversation")
    return convo


@router.post(
    "",
    response_model=ConversationSchema,
    status_code=status.HTTP_201_CREATED,
)
async def create_conversation(
    body: CreateConversationRequest,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationSchema:
    settings = get_settings()
    if body.selected_model_id is not None:
        # Availability is checked on send, so a message can still be saved in a
        # chat whose model is down.
        check_model(body.selected_model_id, user, settings)
    else:
        assert body.selected_tier_id is not None
        selected_provider_id = _selected_provider_id(body.provider_id, settings)
        binding = _resolve_binding(body.selected_tier_id, body.provider_id, settings)
        resolved_api_key: str | None = None
        if not user.is_anonymous:
            resolved_api_key = await api_keys_repo.get_decrypted_for_user(
                db, user_id=user.id, provider=binding.provider_id
            )
        _ensure_provider_usable(
            provider_id=selected_provider_id,
            settings=settings,
            api_key=resolved_api_key,
        )
        await _enforce_platform_entitlement(
            db,
            user=user,
            tier_id=body.selected_tier_id,
            api_key=resolved_api_key,
        )
    prefs = await preferences_repo.get_or_default(db, user.id)
    effort_chosen = prefs.default_effort is not None

    if body.is_temporary:
        # Temporary chats have no persisted row, so they can NEVER carry a
        # Project membership. Silently ignore any `projectId` here rather
        # than erroring — the FE simply shows an unfiled temp chat. A temp chat
        # is inherently ephemeral; surface an `expires_at` for transparency even
        # though there is no row to purge.
        synthetic_id = uuid4()
        _TEMP_IDS[user.id].add(synthetic_id)
        return ConversationSchema(
            id=str(synthetic_id),
            title="New chat",
            messages=[],
            **_chat_choice(
                _new_chat_choice(body, preferences_repo.stored_default(prefs)),
                effort_chosen=effort_chosen,
            ),
            is_temporary=True,
            expires_at=_ephemeral_expires_at(settings).isoformat(),
            is_sensitive=body.is_sensitive,
        )

    # Resolve the Project membership. A forged / not-owned project id is a
    # 404 (never leaks another user's project). A tier request takes the
    # project's default over its own tier; a model request keeps its model.
    project_id: UUID | None = None
    project_default: str | None = None
    if body.project_id is not None:
        try:
            project_id = UUID(body.project_id)
        except ValueError as exc:
            raise _invalid_input("INVALID_INPUT", "projectId must be a UUID.") from exc
        project = await projects_repo.get_for_user(
            db, project_id=project_id, user_id=user.id
        )
        if project is None:
            raise not_found("project")
        project_default = project.default_tier_id

    # Ephemeral mode: a persisted conversation that auto-expires
    # after the configured TTL. `expires_at` drives the retention purge.
    expires_at = _ephemeral_expires_at(settings) if body.is_ephemeral else None
    stored_choice = _new_chat_choice(
        body, preferences_repo.stored_default(prefs), project_default=project_default
    )
    convo = await conversations_repo.create_for_user(
        db,
        user_id=user.id,
        selected_tier_id=stored_choice,
        project_id=project_id,
        expires_at=expires_at,
        is_sensitive=body.is_sensitive,
    )
    return ConversationSchema(
        id=str(convo.id),
        title=convo.title,
        messages=[],
        **_chat_choice(stored_choice, effort_chosen=effort_chosen),
        is_temporary=False,
        project_id=str(convo.project_id) if convo.project_id is not None else None,
        expires_at=convo.expires_at.isoformat() if convo.expires_at is not None else None,
        is_sensitive=convo.is_sensitive,
    )


@router.post(
    "/{conversation_id}/branch",
    response_model=ConversationSchema,
    status_code=status.HTTP_201_CREATED,
)
async def branch_conversation(
    conversation_id: UUID,
    body: BranchConversationRequest,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationSchema:
    """Create a new owned conversation copied through `messageId`.

    The source remains unchanged. The repository copies message content and
    attribution only; usage rollups are not touched and copied messages do not
    carry `message.cost_usd`, so branching cannot re-bill historical turns.
    """
    try:
        message_id = UUID(body.message_id)
    except ValueError as exc:
        raise _invalid_input("INVALID_INPUT", "messageId must be a UUID.") from exc

    branched = await conversations_repo.branch_for_user(
        db,
        source_conversation_id=conversation_id,
        user_id=user.id,
        through_message_id=message_id,
    )
    if branched is None:
        raise not_found("conversation")
    return branched


@router.patch("/{conversation_id}", response_model=ConversationSchema)
async def patch_conversation(
    conversation_id: UUID,
    body: PatchConversationRequest,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> ConversationSchema:
    """Rename / pin / archive / set retention / file under a Project / set tags.
    Returns the full updated body so the FE avoids a follow-up GET.

    `retentionDays` and `projectId` are THREE-VALUED: omitted leaves
    the field unchanged; a value sets it; explicit `null` CLEARS it (retention
    falls back to the global; project un-files the conversation).
    `model_fields_set` distinguishes "omitted" from an explicit `null` so a clear
    is honored rather than swallowed.

    `archived` is a plain bool toggle (Conversation Org v2): omitted = unchanged;
    `true`/`false` = set. `tagIds` is a FULL REPLACE of the conversation's tag
    set when present (`[]` clears all); every id must be a tag the caller owns
    (404 otherwise — never leaks another user's tag).

    Empty patch (`{}` or all-explicit-nulls) -> 400 INVALID_INPUT. The
    retention-clear / project-detach / archive / tag cases are MEANINGFUL patches
    and are NOT rejected. Not-owned conversation -> 404. Filing under a not-owned
    project -> 404.
    """
    retention_set = "retention_days" in body.model_fields_set
    project_set = "project_id" in body.model_fields_set
    archived_set = "archived" in body.model_fields_set
    tag_ids_set = "tag_ids" in body.model_fields_set
    patch_dict = body.model_dump(exclude_unset=True)
    # Reject `{}` AND `{"title": null, "pinned": null}` — both are no-ops.
    # `exclude_unset` keeps explicit nulls in the dict (they ARE "set"), so a
    # plain truthiness check would let `{title: null, pinned: null}` slip
    # through to `update_for_user`, which would only bump `updated_at`. A sent
    # `retentionDays` / `projectId` (even `null`), a sent `archived` bool, or a
    # sent `tagIds` (even `[]`) IS a meaningful change.
    has_title_or_pinned = any(
        patch_dict.get(k) is not None for k in ("title", "pinned")
    )
    has_archived = archived_set and body.archived is not None
    if (
        not has_title_or_pinned
        and not retention_set
        and not project_set
        and not has_archived
        and not tag_ids_set
        and body.selected_model_id is None
    ):
        raise _invalid_input(
            "INVALID_INPUT",
            "PATCH body must include at least one of: title, pinned, archived, "
            "retentionDays, projectId, tagIds, selectedModelId.",
        )
    # Build the three-valued kwargs. Each is passed ONLY when it was sent;
    # otherwise the repo's `_UNSET` default leaves the column untouched.
    # `retentionDays` clears to inherit on null; `projectId` un-files on null,
    # and a non-null id must be a UUID the caller owns (404 otherwise — never
    # leaks another user's project).
    extra_kwargs: dict[str, object] = {}
    if body.selected_model_id is not None:
        owner_row = await conversations_repo.owned_by(db, conversation_id, user.id)
        if owner_row is None:
            raise not_found("conversation")
        current = owner_row.selected_tier_id
        check_choosable(body.selected_model_id, user, get_settings(), current=current)
        extra_kwargs["selected_tier_id"] = store_model(body.selected_model_id, current)
    if retention_set:
        extra_kwargs["retention_days"] = body.retention_days
    if project_set:
        if body.project_id is None:
            extra_kwargs["project_id"] = None
        else:
            try:
                target_project_id = UUID(body.project_id)
            except ValueError as exc:
                raise _invalid_input(
                    "INVALID_INPUT", "projectId must be a UUID."
                ) from exc
            project = await projects_repo.get_for_user(
                db, project_id=target_project_id, user_id=user.id
            )
            if project is None:
                raise not_found("project")
            extra_kwargs["project_id"] = target_project_id
    # Tag full-replace: parse ids, then verify EVERY id is the caller's own. A
    # forged / foreign / unknown tag id 404s so a PATCH can never attach another
    # user's tag (the same trust posture as `projectId`).
    if tag_ids_set and body.tag_ids is not None:
        try:
            target_tag_ids = [UUID(tid) for tid in body.tag_ids]
        except ValueError as exc:
            raise _invalid_input(
                "INVALID_INPUT", "tagIds must all be UUIDs."
            ) from exc
        owned = await conversations_repo.owned_tag_ids(
            db, tag_ids=target_tag_ids, user_id=user.id
        )
        if len(owned) != len(set(target_tag_ids)):
            raise not_found("tag")
        extra_kwargs["tag_ids"] = target_tag_ids
    updated_row = await conversations_repo.update_for_user(
        db,
        conversation_id,
        user.id,
        title=body.title,
        pinned=body.pinned,
        archived=body.archived if archived_set else None,
        **extra_kwargs,  # type: ignore[arg-type]
    )
    if updated_row is None:
        raise not_found("conversation")
    # Re-fetch with messages — keeps response shape identical to GET. The patch
    # itself was just a header/pin/title change; messages list won't churn.
    convo = await conversations_repo.get_for_user(db, conversation_id, user.id)
    if convo is None:  # pragma: no cover — would only fire on a concurrent DELETE
        raise not_found("conversation")
    return convo


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: UUID,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete the conversation. Idempotent.

    Idempotency choice: DELETE on a missing (or not-owned) id still returns 204.
    This matches the plan's "Idempotent." wording and lets the FE delete twice
    without surfacing a spurious "not found" toast on the second call. The
    cascade (`message` -> `vote`) is enforced by the FK in the migration.

    Note: anonymous + temporary conversations live in an in-process set; they
    don't have DB rows, but the FE still calls DELETE on them when the user
    drops a temp chat. We silently treat that as 204 — `_TEMP_IDS.discard()`
    cleans up the synthetic id if it was ours.
    """
    if _is_temp_for_user(user.id, conversation_id):
        _TEMP_IDS[user.id].discard(conversation_id)
        return None
    await conversations_repo.delete_for_user(db, conversation_id, user.id)
    return None


@router.post("/{conversation_id}/share", response_model=ShareLinkResponse)
async def create_share_link(
    conversation_id: UUID,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> ShareLinkResponse:
    """Mint (or return the existing) public-by-link share token for the convo.

    Public-by-link is the explicit exception to cost transparency: a holder of
    the token reads the conversation + model attribution but NEVER per-message
    cost (see `GET /api/share/{token}` and `app.schemas.share`).

    - Ownership-checked: 404 (not 403) if the caller doesn't own the
      conversation, so the route never leaks that the id exists.
    - Idempotent: re-minting an already-shared conversation returns the SAME
      token (no rotation), so previously distributed links keep working.
    - Anonymous owners can share too — sharing is an ownership affordance, not a
      BYOK-gated one, so there's no `is_anonymous` gate here.
    - Temporary chats have no DB row, so they cannot be shared (treated as not
      owned -> 404).
    """
    if _is_temp_for_user(user.id, conversation_id):
        raise not_found("conversation")
    token = await conversations_repo.mint_share_token(db, conversation_id, user.id)
    if token is None:
        raise not_found("conversation")
    await audit_events_repo.record(
        db,
        user_id=user.id,
        event_type="share.mint",
        details={"conversationId": str(conversation_id)},
    )
    return ShareLinkResponse(share_token=token, share_path=f"/share/{token}")


@router.delete("/{conversation_id}/share", status_code=status.HTTP_204_NO_CONTENT)
async def delete_share_link(
    conversation_id: UUID,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Revoke the conversation's share token. Ownership-checked, idempotent.

    Clears `share_token` back to NULL so the previously minted public link
    404s. Revoking an unshared (or already-revoked) conversation is a 204 no-op.
    Not owned / missing (incl. temporary chats) -> 404, mirroring the rest of
    this router.
    """
    if _is_temp_for_user(user.id, conversation_id):
        raise not_found("conversation")
    revoked = await conversations_repo.revoke_share_token(db, conversation_id, user.id)
    if not revoked:
        raise not_found("conversation")
    await audit_events_repo.record(
        db,
        user_id=user.id,
        event_type="share.revoke",
        details={"conversationId": str(conversation_id)},
    )
    return None


def _is_temp_for_user(user_id: UUID, conversation_id: UUID) -> bool:
    return conversation_id in _TEMP_IDS.get(user_id, set())


def _failed_turn_envelope(assistant_row: Message) -> ErrorEnvelope:
    stored = get_error_envelope_from_server_state(assistant_row.server_state)
    if stored is not None:
        return stored
    return ErrorEnvelope(
        code="PROVIDER_UPSTREAM",
        severity="error",
        title="Streaming failed",
        body="The provider stream errored.",
    )


def _replay_persisted_assistant_payload(
    *,
    parts: object,
    attribution: dict[str, Any] | None,
    status: str,
    assistant_message_id: UUID,
    user_message_id: UUID,
    error_envelope: ErrorEnvelope | None = None,
) -> EventSourceResponse | None:
    """Replay stored assistant parts. Writes nothing."""
    if status == "error":
        return _semantic_replay_response(
            parts_to_semantic_replay(
                parts,
                attribution,
                user_message_id=user_message_id,
                assistant_message_id=assistant_message_id,
                error_envelope=error_envelope,
            )
        )
    if attribution is None:
        return None
    return _semantic_replay_response(
        parts_to_semantic_replay(
            parts,
            attribution,
            user_message_id=user_message_id,
            assistant_message_id=assistant_message_id,
        )
    )


def _replay_persisted_assistant(
    assistant_row: Message,
    *,
    user_message_id: UUID,
) -> EventSourceResponse | None:
    """Replay a finished, stopped, or failed assistant row. Writes nothing."""
    return _replay_persisted_assistant_payload(
        parts=assistant_row.parts,
        attribution=assistant_row.attribution,
        status=str(assistant_row.status or ""),
        assistant_message_id=assistant_row.id,
        user_message_id=user_message_id,
        error_envelope=(
            _failed_turn_envelope(assistant_row)
            if assistant_row.status == "error"
            else None
        ),
    )


async def _maybe_replay(
    db: AsyncSession,
    conversation_id: UUID,
    client_uuid: UUID,
    request_fingerprint: dict[str, object] | None = None,
    request: Request | None = None,
) -> EventSourceResponse | None:
    """If a prior user message + completed assistant row exist, return a replay.

    Returns the SSE replay response when the prior turn's assistant row is
    `status in ("done", "stopped", "error")`. Returns None when no prior user
    message exists at all (so the caller can proceed to INSERT). Raises
    DUPLICATE_IN_FLIGHT (409) if the user row exists but no assistant row has
    landed yet (in-flight on a concurrent worker or crashed before persist).

    Resolution strategy (post-M4):
    1. Column lookup via `responds_to_message_id` — an indexed seek that
       returns the assistant row whose explicit pointer matches the prior
       user message. Cheap and unambiguous.
    2. Pair-by-index fallback — for rows pre-dating the column (legacy data
       with `responds_to_message_id IS NULL`). Pairs the i-th user message
       with the i-th assistant by `(created_at, id)` ordering. M1 invariant
       of "one assistant per user message" still holds for legacy data, so
       the fallback is reliable for those rows.
    """
    prior_user_msg = await messages_repo.get_by_client_message_id(
        db,
        conversation_id,
        client_uuid,
    )
    if prior_user_msg is None:
        return None
    if (
        request_fingerprint is not None
        and prior_user_msg.request_fingerprint is not None
        and not _request_fingerprints_match(
            prior_user_msg.request_fingerprint,
            request_fingerprint,
        )
    ):
        raise _idempotency_mismatch()

    # Primary path: column-based lookup. Indexed; O(log n).
    assistant_row = await messages_repo.get_assistant_for_user_message(db, prior_user_msg.id)

    # Fallback for legacy rows whose responds_to_message_id is NULL (data
    # written before the 0005 migration). Pair-by-index on the i-th user/i-th
    # assistant by (created_at, id) ordering.
    if assistant_row is None:
        all_stmt = (
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at.asc(), Message.id.asc())
        )
        all_msgs = (await db.execute(all_stmt)).scalars().all()
        user_msgs = [m for m in all_msgs if m.role == "user"]
        # Only consider legacy (NULL pointer) assistants for the fallback so a
        # mixed conversation (some rows migrated, some not) doesn't double-
        # count an assistant we already failed to match above.
        asst_msgs = [
            m for m in all_msgs if m.role == "assistant" and m.responds_to_message_id is None
        ]
        user_index = next(
            (i for i, m in enumerate(user_msgs) if m.id == prior_user_msg.id),
            None,
        )
        assistant_row = (
            asst_msgs[user_index]
            if user_index is not None and user_index < len(asst_msgs)
            else None
        )

    # Gate replay on `status` rather than `attribution is not None`. A
    # `status="stopped"` row also has attribution (an estimate), but the
    # original turn never emitted `terminal`. We replay both done and stopped —
    # for stopped, the client sees the same partial text + a terminal carrying
    # the stored `costConfidence="estimate"` attribution. From the wire's
    # perspective this is a regular replay; the FE does not currently render
    # the done/stopped distinction.
    if assistant_row is not None and assistant_row.status in ("done", "stopped", "error"):
        replay = _replay_persisted_assistant(
            assistant_row,
            user_message_id=prior_user_msg.id,
        )
        if replay is not None:
            return replay
    # User message exists but no completed assistant row: prior is in flight
    # (or crashed before persisting). With resumable streams enabled, an
    # idempotent retry can rejoin the active stream instead of receiving a
    # stream-id-less 409. This is intentionally keyed through the durable active
    # stream row: there can be at most one per conversation, and it corresponds
    # to the in-flight user message protected by this idempotency check.
    settings = get_settings()
    if settings.resumable_streams_enabled:
        latest_user_msg = await messages_repo.get_last_user_message(db, conversation_id)
        active_stream = await streams_repo.get_active_for_conversation(
            db, conversation_id=conversation_id
        )
        if (
            active_stream is not None
            and latest_user_msg is not None
            and latest_user_msg.id == prior_user_msg.id
        ):
            active_stream_id = active_stream.id
            prior_user_msg_id = prior_user_msg.id
            try:
                buffer = await replay_registry.get_async(
                    active_stream_id,
                    ttl_seconds=settings.resumable_buffer_ttl_seconds,
                )
            except ReplayLogTruncatedError as exc:
                raise _stream_replay_truncated() from exc
            if buffer is not None:
                return _eventsource_response(
                    _replay_buffer_events(
                        request=request,
                        buffer=buffer,
                        expected_user_message_id=prior_user_msg_id,
                    ),
                    media_type="text/event-stream",
                )

            async def _unavailable_stream() -> AsyncIterator[ServerSentEvent]:
                yield encode_submitted(
                    SubmittedEvent(
                        message_id=str(prior_user_msg_id),
                        stream_id=str(active_stream_id),
                    )
                )
                yield encode_error(_stream_replay_unavailable_envelope())

            return _eventsource_response(
                _unavailable_stream(),
                media_type="text/event-stream",
            )

    # No resumable reattach path is available. Reject as duplicate.
    raise _duplicate_in_flight()


async def _maybe_replay_controlled_attempt(
    db: AsyncSession,
    conversation_id: UUID,
    client_uuid: UUID,
    request_fingerprint: dict[str, object] | None = None,
    request: Request | None = None,
) -> EventSourceResponse | None:
    """Replay one regenerate or continue attempt keyed by its own client id.

    The id lives on the assistant row for that attempt, not on the user row.
    A done, stopped, or error row replays. An in-flight row rejoins its active
    stream when resumable streams are on, and otherwise rejects the duplicate.
    None means this id has not been claimed, so the caller may start the attempt.
    """
    assistant = await messages_repo.get_assistant_by_client_message_id(
        db,
        conversation_id,
        client_uuid,
    )
    in_place_attempt: dict[str, object] | None = None
    if assistant is None:
        found = await messages_repo.find_continue_in_place_attempt(
            db,
            conversation_id,
            client_uuid,
        )
        if found is not None:
            assistant, in_place_attempt = found
    if assistant is None:
        return None
    stored_fingerprint = assistant.request_fingerprint
    if in_place_attempt is not None:
        raw_fingerprint = in_place_attempt.get("fingerprint")
        stored_fingerprint = (
            raw_fingerprint if isinstance(raw_fingerprint, dict) else None
        )
    if (
        request_fingerprint is not None
        and stored_fingerprint is not None
        and not _request_fingerprints_match(
            stored_fingerprint,
            request_fingerprint,
        )
    ):
        raise _idempotency_mismatch()

    user_message_id = assistant.responds_to_message_id
    if in_place_attempt is not None:
        attempt_status = in_place_attempt.get("status")
        if attempt_status in ("done", "stopped"):
            replay_parts = in_place_attempt.get("replayParts")
            replay_attribution = in_place_attempt.get("replayAttribution")
            if user_message_id is None:
                raise _duplicate_in_flight()
            replay_row_parts = (
                replay_parts if isinstance(replay_parts, list) else assistant.parts
            )
            replay_row_attribution = (
                replay_attribution
                if isinstance(replay_attribution, dict)
                else assistant.attribution
            )
            replay = _replay_persisted_assistant_payload(
                parts=replay_row_parts,
                attribution=replay_row_attribution,
                status=str(attempt_status),
                assistant_message_id=assistant.id,
                user_message_id=user_message_id,
            )
            if replay is not None:
                return replay
        elif attempt_status == "in_flight":
            pass
        else:
            return None
    elif assistant.status in ("done", "stopped", "error"):
        if user_message_id is None:
            raise _duplicate_in_flight()
        replay = _replay_persisted_assistant(
            assistant,
            user_message_id=user_message_id,
        )
        if replay is not None:
            return replay

    settings = get_settings()
    if settings.resumable_streams_enabled and user_message_id is not None:
        latest_user_msg = await messages_repo.get_last_user_message(db, conversation_id)
        active_stream = await streams_repo.get_active_for_conversation(
            db, conversation_id=conversation_id
        )
        if (
            active_stream is not None
            and latest_user_msg is not None
            and latest_user_msg.id == user_message_id
        ):
            active_stream_id = active_stream.id
            try:
                buffer = await replay_registry.get_async(
                    active_stream_id,
                    ttl_seconds=settings.resumable_buffer_ttl_seconds,
                )
            except ReplayLogTruncatedError as exc:
                raise _stream_replay_truncated() from exc
            if buffer is not None:
                return _eventsource_response(
                    _replay_buffer_events(
                        request=request,
                        buffer=buffer,
                        expected_user_message_id=user_message_id,
                    ),
                    media_type="text/event-stream",
                )

            async def _unavailable_stream() -> AsyncIterator[ServerSentEvent]:
                yield encode_submitted(
                    SubmittedEvent(
                        message_id=str(user_message_id),
                        stream_id=str(active_stream_id),
                    )
                )
                yield encode_error(_stream_replay_unavailable_envelope())

            return _eventsource_response(
                _unavailable_stream(),
                media_type="text/event-stream",
            )

    raise _duplicate_in_flight()


@router.post("/{conversation_id}/messages")
@limiter.limit(lambda: get_settings().rate_limit_messages)
async def send_message(
    conversation_id: UUID,
    body: SendMessageRequest,
    request: Request,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> EventSourceResponse:
    """Stream a turn. SSE response.

    Implementation notes:
    - `regenerate=true`: drop the trailing assistant turn(s), keep the
      existing user message, re-stream against an unchanged history. New
      `clientMessageId` is required (FE generates a fresh one); the
      `submitted` event echoes the EXISTING user message's id so the FE
      keeps the same user bubble.
    - `editMessageId=<uuid>`: truncate at that message (exclusive of nothing
      — the user message at that id is deleted along with everything after).
      Insert a new user message with the request body's `text` +
      `clientMessageId` at the truncation point, then re-stream.
    - Idempotency: one `clientMessageId` is one send intent. A normal send or
      edit stores that id on the user row. Regenerate and continue store
      their own id on the assistant row for that attempt. Replaying either
      id returns the existing assistant, or rejoins its active stream, and
      does not start a second billed turn.
    - Ownership: 404 if the conversation isn't owned by the caller (and isn't
      a known temporary id for them).
    - Unknown tier: 400.
    - Mutual exclusion: `regenerate=true` AND `editMessageId` set in the same
      body is 400 INVALID_INPUT (semantically incoherent).
    """
    settings = get_settings()
    user_prefs = await preferences_repo.get_or_default(db, user.id)
    # Effective monthly cap = min of the operator quota and the user's own
    # budget (whichever positive caps exist; 0.0 = no cap). Computed once here so
    # the budget gate AND the handler's credit-debit math use the same value.
    effective_quota_usd = _effective_quota_usd(
        settings.usage_budget_usd, user_prefs.monthly_budget_usd
    )
    # Project/Space scoping. Loaded once below when the conversation's
    # owner row is fetched (temp chats have no row, so they have no project).
    # `effective_instructions` is the non-empty join of the user-global custom
    # instructions and the conversation's Project instructions (user first,
    # project appended) — threaded to EVERY `custom_instructions=` call site that
    # currently consumes `user_prefs.custom_instructions`. With no project it is
    # byte-for-byte the user-global value, so the path without a project is unchanged.
    conversation_project: Project | None = None
    # A saved chat's cap and its spend so far. Zero cap means none applies.
    per_conversation_cap = 0.0
    conversation_cost = 0.0
    effective_instructions: str = user_prefs.custom_instructions
    # Tier/provider or model validation. `provider_override` is the backend to
    # build when it is not the configured one.
    if body.model_id is None:
        assert body.tier_id is not None
        selected_provider_id = _selected_provider_id(body.provider_id, settings)
        binding = _resolve_binding(body.tier_id, body.provider_id, settings)
        provider_override = body.provider_id
    else:
        binding, selected_provider_id = await _bind_model(
            db,
            body,
            conversation_id,
            user=user,
            prefs=user_prefs,
            settings=settings,
        )
        provider_override = selected_provider_id
    # The tier recorded for this turn. A model request gets the label older
    # clients read.
    tier_id: ModelTierId = body.tier_id or binding.tier.id
    request_fingerprint = _request_fingerprint(
        body,
        provider_id=selected_provider_id,
    )

    # client_message_id must be a UUID.
    try:
        client_uuid = UUID(body.client_message_id)
    except ValueError as exc:
        raise _invalid_input("INVALID_INPUT", "clientMessageId must be a UUID.") from exc

    # regenerate / editMessageId / continueTurn / toolApproval are mutually
    # exclusive — each is a distinct recovery / resume mode, and combining them is
    # semantically incoherent.
    mode_flags = sum(
        (
            bool(body.regenerate),
            body.edit_message_id is not None,
            bool(body.continue_turn),
            body.tool_approval is not None,
        )
    )
    if mode_flags > 1:
        raise _invalid_input(
            "INVALID_INPUT",
            "regenerate, editMessageId, continueTurn, and toolApproval are mutually exclusive.",
        )

    is_temp = body.is_temporary or _is_temp_for_user(user.id, conversation_id)

    # Regenerate / edit / continue / toolApproval are not meaningful for temporary
    # chats (no prior rows to drop / truncate / continue / resume). Reject so the
    # FE doesn't silently degrade.
    if is_temp and (
        body.regenerate
        or body.edit_message_id is not None
        or body.continue_turn
        or body.tool_approval is not None
    ):
        raise _invalid_input(
            "INVALID_INPUT",
            "regenerate / editMessageId / continueTurn / toolApproval are not supported "
            "on temporary chats.",
        )

    # BYOK resolution + budget gate. Resolved here (before any user-message
    # insert / branch logic) so the cost-based budget gate can tell whether
    # this is a platform-key turn (counts against the cap) or a BYOK turn (the
    # user pays their own provider, so it is exempt). The resolved value is
    # threaded through to `stream_and_persist` unchanged.
    #
    # BYOK: pull the user's encrypted key for the bound provider
    # (`binding.provider_id` — e.g. "anthropic" or "openai" depending on the
    # active backend). Anonymous users never have keys; decryption failure
    # inside the repo returns None (logged), so this is silently safe and the
    # call falls back to the platform key.
    resolved_api_key: str | None = None
    if not user.is_anonymous:
        resolved_api_key = await api_keys_repo.get_decrypted_for_user(
            db, user_id=user.id, provider=binding.provider_id
        )

    # Guest send-limit state. Decided inside the
    # persisted-turn block below; defaulted here so the router rebind can read it
    # on every path (it stays False on the temp-chat path — temp chats persist
    # nothing and are the deliberate escape hatch, so they are never gated).
    guest_downgrade = False

    # Ownership / existence check.
    if not is_temp:
        await _enforce_retention(db, user.id)
        owner_row = await conversations_repo.owned_by(db, conversation_id, user.id)
        if owner_row is None:
            raise not_found("conversation")

        # Project/Space scoping. Load the conversation's Project once here
        # (owner-scoped, so a not-owned project can never be read) and compute
        # the effective custom instructions = user-global + project (concat,
        # never replace). Threaded to every `custom_instructions=` call site
        # below. Temp chats never reach this branch — they have no project.
        if owner_row.project_id is not None:
            conversation_project = await projects_repo.get_for_user(
                db, project_id=owner_row.project_id, user_id=user.id
            )
            if conversation_project is not None:
                effective_instructions = _combine_instructions(
                    user_prefs.custom_instructions,
                    conversation_project.custom_instructions,
                )

        # Idempotency before any provider call or ledger write. Regenerate and
        # continue keep the original send id on the user row and store THIS
        # id on the assistant attempt. A replay must win before prepare, which
        # would otherwise delete the prior assistant and bill another turn.
        # Normal sends and edits both insert a user row; exact fingerprint
        # matches can safely replay before budget/provider gates, while
        # mismatches get a 409. toolApproval settlement stays on its own path.
        if body.regenerate or body.continue_turn:
            replay = await _maybe_replay_controlled_attempt(
                db,
                conversation_id,
                client_uuid,
                request_fingerprint,
                request,
            )
            if replay is not None:
                return replay
        elif body.tool_approval is None:
            replay = await _maybe_replay(
                db,
                conversation_id,
                client_uuid,
                request_fingerprint,
                request,
            )
            if replay is not None:
                return replay

        # Anonymous-guest send limits. Two gates, both
        # for ANONYMOUS users on persisted platform-key turns (a guest never
        # holds a BYOK key, so `resolved_api_key` is always None here). Placed
        # AFTER the idempotent replay so an already-billed retry is never
        # blocked, and BEFORE the provider/budget gates.
        if user.is_anonymous:
            if (
                settings.guest_message_limit > 0
                and await count_guest_messages(db, user.id)
                >= settings.guest_message_limit
            ):
                # Hard sign-up wall: refuse the send (never silent). The current
                # thread is preserved; signing up lifts the wall.
                raise platform_guest_limit_envelope(limit=settings.guest_message_limit)
            if (
                settings.guest_premium_message_limit > 0
                and is_premium_tier(tier_id)
                and await count_guest_premium_messages(db, user.id)
                >= settings.guest_premium_message_limit
            ):
                # Premium allotment exhausted: serve this turn on `fast` instead.
                # Applied where the binding is finalized (the router block),
                # surfaced as an `auto_downgrade` substitution callout
                # (PLATFORM_GUEST_DOWNGRADE) so the downgrade is never silent.
                guest_downgrade = True

        # Cost-based budget enforcement. Only platform-key turns count against
        # the cap (BYOK turns are exempt — the user pays their own provider).
        # A positive credit balance extends the monthly quota; once quota is
        # consumed, terminal platform-key turns debit credits post-hoc.
        # `usage_budget_usd <= 0` disables the cap entirely (the default), so
        # existing behavior is unchanged. The cap is read against the current
        # period's accumulated cost ledger; reaching it refuses the next turn.
        #
        # This gate is BEST-EFFORT / POST-HOC, not a hard ceiling at MVP: it
        # checks the already-accumulated cost before starting a turn, so the
        # current turn's own cost is unbounded by it (a single expensive turn
        # can push the period total past the cap before the NEXT turn is
        # refused), and concurrent in-flight turns can each pass the check then
        # accumulate, overshooting the cap (bounded by concurrency).
        _ensure_provider_usable(
            provider_id=selected_provider_id,
            settings=settings,
            api_key=resolved_api_key,
            binding=binding,
        )
        await _enforce_platform_entitlement(
            db,
            user=user,
            tier_id=tier_id,
            api_key=resolved_api_key,
        )

        # Effective cap (min of operator quota + user's own budget) was computed
        # once at the top of this handler; gate the platform-key turn against it.
        if effective_quota_usd > 0 and resolved_api_key is None:
            has_allowance = await usage_repo.has_platform_allowance(
                db,
                user_id=user.id,
                monthly_quota_usd=effective_quota_usd,
            )
            if not has_allowance:
                async with derive_session_factory(db)() as event_db:
                    await analytics_repo.record(
                        event_db,
                        user_id=user.id,
                        event_type="budget.exceeded",
                        properties={
                            "conversationId": str(conversation_id),
                            "requestedTierId": tier_id,
                            "providerId": selected_provider_id,
                        },
                    )
                    await event_db.commit()
                raise _budget_exceeded()

        # Per-conversation budget cap. Layered OVER the monthly gate and
        # independent of it: platform-key turns only (BYOK pays their own
        # provider), non-temporary only (temp chats have no persisted cost
        # ledger), and only when a positive cap applies. Reaching the
        # conversation's accumulated surviving-assistant cost refuses the next
        # turn — same best-effort/post-hoc semantics as the monthly gate.
        #
        # Project scoping: a Project's `per_conversation_budget_usd`
        # OVERRIDES the user preference when the conversation is filed under a
        # Project that set one; otherwise the user-pref cap applies. The gate
        # machinery below is unchanged.
        if (
            conversation_project is not None
            and conversation_project.per_conversation_budget_usd is not None
        ):
            per_conversation_cap = conversation_project.per_conversation_budget_usd
        else:
            per_conversation_cap = user_prefs.per_conversation_budget_usd or 0.0
        # Read here, before regenerate or edit deletes answers. The fallback
        # route below needs the same figure for a turn on the person's own key.
        if per_conversation_cap > 0 and not is_temp:
            conversation_cost = await usage_repo.get_conversation_cost(
                db, conversation_id
            )
            if resolved_api_key is None and conversation_cost >= per_conversation_cap:
                async with derive_session_factory(db)() as event_db:
                    await analytics_repo.record(
                        event_db,
                        user_id=user.id,
                        event_type="budget.exceeded",
                        properties={
                            "conversationId": str(conversation_id),
                            "requestedTierId": tier_id,
                            "providerId": selected_provider_id,
                            "scope": "conversation",
                        },
                    )
                    await event_db.commit()
                raise _conversation_budget_exceeded()
    else:
        _ensure_provider_usable(
            provider_id=selected_provider_id,
            settings=settings,
            api_key=resolved_api_key,
            binding=binding,
        )
        await _enforce_platform_entitlement(
            db,
            user=user,
            tier_id=tier_id,
            api_key=resolved_api_key,
        )
        # Temporary chats skip persistence, but they still spend the platform
        # key. Apply the same monthly gate saved chats already use, including
        # guests. BYOK stays exempt. The per-conversation cap stays off this
        # path: there is no persisted conversation cost to read.
        if effective_quota_usd > 0 and resolved_api_key is None:
            has_allowance = await usage_repo.has_platform_allowance(
                db,
                user_id=user.id,
                monthly_quota_usd=effective_quota_usd,
            )
            if not has_allowance:
                async with derive_session_factory(db)() as event_db:
                    await analytics_repo.record(
                        event_db,
                        user_id=user.id,
                        event_type="budget.exceeded",
                        properties={
                            "conversationId": str(conversation_id),
                            "requestedTierId": tier_id,
                            "providerId": selected_provider_id,
                        },
                    )
                    await event_db.commit()
                raise _budget_exceeded()

    provider_attachments: list[AttachmentPayload] = []
    # Regenerate / continue / toolApproval all reuse the existing trailing user
    # message (no new user turn is inserted), so the request body's attachments /
    # text are ignored and safety is re-checked against the persisted user
    # message.
    reuses_existing_user_message = (
        body.regenerate or body.continue_turn or body.tool_approval is not None
    )
    if not reuses_existing_user_message:
        if body.attachments and not binding.supports_attachments:
            raise _attachments_unsupported()
        provider_attachments = _decode_attachment_payloads(
            body.attachments,
            max_count=settings.attachment_max_count,
            max_bytes=settings.attachment_max_bytes,
        )
        # Defense-in-depth: images require a vision-capable binding. A binding
        # may accept attachments (text/PDF as transcript) without being
        # multimodal (e.g. DeepSeek), so reject images cleanly here instead of
        # letting the provider error on a payload it can't interpret.
        if not binding.supports_vision and any(
            payload.media_type == "image" for payload in provider_attachments
        ):
            raise _vision_unsupported()
        safety_decision = check_user_turn(
            settings,
            text=body.text,
            attachments=provider_attachments,
            custom_instructions=effective_instructions,
        )
        if not safety_decision.allowed:
            await _record_moderation_blocked(
                db, user=user, decision=safety_decision, conversation_id=conversation_id
            )
            raise _safety_blocked(safety_decision)
    elif (body.regenerate or body.continue_turn or body.tool_approval is not None) and not is_temp:
        # Regenerate / continue / toolApproval all re-stream against the persisted
        # trailing user message; re-check it against the safety policy (it may have
        # tightened since the original send). Edited tool inputs get an additional
        # safety pass inside `_prepare_resume_tool`.
        last_user = await messages_repo.get_last_user_message(db, conversation_id)
        if last_user is not None:
            safety_decision = check_user_turn(
                settings,
                text=_user_text_from_parts(last_user.parts),
                attachments=_attachment_payloads_from_parts(last_user.parts),
                custom_instructions=effective_instructions,
            )
            if not safety_decision.allowed:
                await _record_moderation_blocked(
                    db, user=user, decision=safety_decision, conversation_id=conversation_id
                )
                raise _safety_blocked(safety_decision)

    provider = build_provider(
        settings,
        provider_id=provider_override,
        api_key=resolved_api_key,
    )

    # Resume seed for an approval-gated tool (HITL). None on every non-resume
    # path; set by `_prepare_resume_tool` so the handler emits the seeded
    # `tool_result` before the post-approval provider pass.
    resume_seed: ResumeToolSeed | None = None
    user_message_id: UUID
    history: list[ProviderChatMessage]
    provider_user_text: str

    # H-003: validate/prepare toolApproval BEFORE claiming the active stream.
    # AppError is handled by the exception middleware without rolling back
    # get_db, so a post-claim INVALID_INPUT (e.g. sibling deny) would otherwise
    # leave status=active and block the real continuation with STREAM_IN_PROGRESS.
    if body.tool_approval is not None:
        (
            user_message_id,
            history,
            provider_user_text,
            provider_attachments,
            resume_seed,
        ) = await _prepare_resume_tool(
            db=db,
            user=user,
            conversation_id=conversation_id,
            decision=body.tool_approval,
            settings=settings,
            custom_instructions=effective_instructions,
            supports_attachments=binding.supports_attachments,
            supports_vision=binding.supports_vision,
            # FL-28: mode conflicts are decided before the pseudo-tool settle, so
            # a rejected resume cannot consume the approval.
            requested_agentic_mode=body.agentic_mode,
        )

    # Claim the single active stream BEFORE mutating message history. The row is
    # still in the current transaction, so later validation/insert failures roll
    # it back; successful non-temporary branches commit it together with the user
    # message/history mutation below. (toolApproval is validated above so a
    # rejected sibling cannot strand this claim.)
    stream_id: UUID | None = None
    if not is_temp:
        existing_active = await streams_repo.get_active_for_conversation(
            db, conversation_id=conversation_id
        )
        if existing_active is not None and not await _await_stopping_stream_release(
            db, existing_active.id
        ):
            raise _stream_in_progress()
        try:
            stream_row = await streams_repo.create_stream(db, conversation_id=conversation_id)
        except streams_repo.ActiveStreamExistsError as exc:
            await db.rollback()
            if not body.regenerate:
                replay = await _maybe_replay(
                    db,
                    conversation_id,
                    client_uuid,
                    request_fingerprint,
                    request,
                )
                if replay is not None:
                    return replay
            raise _stream_in_progress() from exc
        stream_id = stream_row.id

    # Branch by mode:
    #   regenerate -> drop trailing assistant(s), reuse existing user message
    #   continueTurn -> keep the stopped partial assistant, reuse its user
    #                   message, replay the partial as the trailing assistant
    #                   turn and send the continuation instruction as the turn
    #   editMessageId -> truncate from that user message inclusive, insert new
    #   toolApproval -> already prepared before claim (H-003)
    #   default -> existing M1 path
    # Regenerate / continue claim an assistant row for this client id before
    # the provider call. The handler fills that same row. The unique constraint
    # is the race backstop; a later post of the id replays it.
    precreated_assistant_id: UUID | None = None
    continue_target_id: UUID | None = None
    retrying_failed_turn = False
    try:
        if body.regenerate:
            (
                user_message_id,
                history,
                provider_user_text,
                provider_attachments,
                retrying_failed_turn,
            ) = await _prepare_regenerate(
                db=db,
                conversation_id=conversation_id,
                supports_attachments=binding.supports_attachments,
                supports_vision=binding.supports_vision,
            )
        elif body.continue_turn:
            (
                user_message_id,
                history,
                provider_user_text,
                provider_attachments,
            ) = await _prepare_continue(
                db=db,
                conversation_id=conversation_id,
                supports_attachments=binding.supports_attachments,
                supports_vision=binding.supports_vision,
            )
        elif body.tool_approval is not None:
            # Prepared before create_stream (H-003).
            pass
        elif body.edit_message_id is not None:
            user_message_id, history, provider_user_text = await _prepare_edit(
                db=db,
                conversation_id=conversation_id,
                edit_message_id_str=body.edit_message_id,
                client_uuid=client_uuid,
                new_text=body.text,
                attachments=body.attachments,
                request_fingerprint=request_fingerprint,
            )
        elif is_temp:
            user_message_id = uuid4()
            history = []
            provider_user_text = body.text
        else:
            history = await messages_repo.load_history(db, conversation_id)
            try:
                user_msg_row = await messages_repo.create_user_message(
                    db=db,
                    conversation_id=conversation_id,
                    client_message_id=client_uuid,
                    text=body.text,
                    attachments=body.attachments,
                    request_fingerprint=request_fingerprint,
                )
                # A new turn was accepted — bump the conversation so it rises in
                # the sidebar. Same session/transaction as the user message, so it
                # commits atomically with the turn below (not on idempotent replay,
                # which returns earlier without reaching this insert).
                await conversations_repo.touch_updated_at(db, conversation_id)
                # The user row stays uncommitted until the platform hold, if
                # any, is reserved in this same transaction. The commit is
                # below, still before the provider call.
            except IntegrityError:
                # Concurrent POSTs with the same clientMessageId can both pass the
                # idempotency check above and race on INSERT; one will lose to the
                # `message_client_msg_uniq` unique constraint. Roll back and retry
                # the replay path — if the winner has already produced an assistant
                # row, we replay it; otherwise return 409 DUPLICATE_IN_FLIGHT.
                await db.rollback()
                replay = await _maybe_replay(
                    db,
                    conversation_id,
                    client_uuid,
                    request_fingerprint,
                    request,
                )
                if replay is not None:
                    return replay
                raise _duplicate_in_flight() from None
            user_message_id = user_msg_row.id
            provider_user_text = body.text
        if body.continue_turn and body.continue_in_place:
            last_assistant = await messages_repo.get_last_assistant_message(
                db, conversation_id
            )
            if last_assistant is None or last_assistant.status != "stopped":
                raise _nothing_to_continue()
            stale_base = continue_base(last_assistant.server_state)
            if stale_base is not None:
                if isinstance(stale_base.get("parts"), list):
                    last_assistant.parts = list(stale_base["parts"])
                if isinstance(stale_base.get("status"), str):
                    last_assistant.status = str(stale_base["status"])
                last_assistant.attribution = (
                    dict(stale_base["attribution"])
                    if isinstance(stale_base.get("attribution"), dict)
                    else None
                )
                last_assistant.cost_usd = (
                    float(stale_base["costUsd"])
                    if isinstance(stale_base.get("costUsd"), (int, float))
                    else None
                )
                restored_state = (
                    dict(stale_base["serverState"])
                    if isinstance(stale_base.get("serverState"), dict)
                    else None
                )
                last_assistant.server_state = restored_state
            snapshot = snapshot_continue_base(
                parts=last_assistant.parts,
                status=last_assistant.status,
                attribution=last_assistant.attribution,
                cost_usd=last_assistant.cost_usd,
                server_state=last_assistant.server_state,
            )
            last_assistant.server_state = mark_continue_attempt_in_flight(
                last_assistant.server_state
                if isinstance(last_assistant.server_state, dict)
                else None,
                client_message_id=client_uuid,
                fingerprint=request_fingerprint
                if isinstance(request_fingerprint, dict)
                else None,
                base=snapshot,
            )
            continue_target_id = last_assistant.id
        elif body.regenerate or body.continue_turn:
            try:
                attempt_row = await messages_repo.create_assistant_message(
                    db=db,
                    conversation_id=conversation_id,
                    parts=[],
                    status=None,
                    attribution=None,
                    responds_to_message_id=user_message_id,
                    client_message_id=client_uuid,
                    request_fingerprint=request_fingerprint,
                )
            except IntegrityError:
                # The other request inserted this attempt id first. Roll back
                # our delete or touch and replay their assistant.
                await db.rollback()
                replay = await _maybe_replay_controlled_attempt(
                    db,
                    conversation_id,
                    client_uuid,
                    request_fingerprint,
                    request,
                )
                if replay is not None:
                    return replay
                raise _duplicate_in_flight() from None
            precreated_assistant_id = attempt_row.id
    except AppError:
        # continueTurn / regenerate / edit can still raise after claim; release
        # so get_db's commit cannot strand an active row.
        await _abandon_unstarted_stream_claim(db, stream_id)
        raise

    # Auto-tier routing. When the user picked `auto`, run the v0 complexity
    # heuristic (providers/router.py) to choose the concrete tier that actually
    # serves + bills this turn. We rebind `binding` to the routed tier so:
    #   - pricing bills the model actually served (compute_cost_breakdown reads
    #     `binding`), and
    #   - `resolve_served_tier(binding)` surfaces a concrete served tier on the
    #     wire (the routed binding is fast/smart/pro, never `auto`).
    # `requested_tier_id` stays `auto` (threaded separately), so the FE still
    # shows the user requested Auto.
    #
    # Honest surfacing: when the routed tier is CHEAPER than the auto baseline
    # (`smart`), we set a router-side `auto_downgrade` substitution so the
    # downgrade is visible on the wire — never silent.
    # `auto_downgrade` is the only auto-routing reason code the FE renders
    # (web/src/lib/types.ts::SubstitutionReasonCode). Routing to baseline or
    # escalating above it emits no substitution. The router-side reason is the
    # SEED; a real provider fallback overwrites it inside the handler (provider
    # fallback wins precedence).
    router_substitution: SubstitutionReasonCode | None = None
    settings_for_routing = settings
    if guest_downgrade:
        # Guest premium-allotment downgrade. Rebind to
        # the `fast` tier and seed an `auto_downgrade` substitution so the wire
        # discloses the swap (PLATFORM_GUEST_DOWNGRADE — never silent). The
        # `requested_tier_id` stays the premium tier the guest asked for (threaded
        # separately as `body.tier_id`), so the FE still shows the original
        # request. This preempts auto-routing: both resolve to a cheaper tier and
        # the guest gate wins.
        fast_binding = get_binding(
            "fast", settings=settings, provider_id=body.provider_id
        )
        if fast_binding is not None:
            binding = fast_binding
            router_substitution = "auto_downgrade"
    elif body.tier_id == "auto" and settings_for_routing.auto_routing_enabled:
        # AR-006: `route_auto` is NOT stable across an agentic pause. Its
        # `deep_history` signal flips once the thread reaches eight messages,
        # and a paused run always grew by at least the pause turn, so
        # re-deriving the route on resume can land on a tier OTHER than the one
        # that served the paused turn — an `auto` run that pinned `fast` re-routes
        # to `smart` and then trips the pin-mismatch guard below on every resume.
        # The checkpoint pin IS the served tier, so for an `auto` resume the pin
        # is the route source of truth and no fresh routing pass runs. The guard
        # below then only fires for a client forcing a genuinely different
        # concrete tier. No `auto_downgrade` is seeded off a pin: replaying a
        # pinned route is not a routing decision, and the concrete `servedTierId`
        # still discloses the tier on the wire.
        pinned_resume_tier: str | None = None
        if resume_seed is not None and resume_seed.agentic_continuation is not None:
            pin_candidate = getattr(resume_seed.agentic_continuation, "tier_id", None)
            if isinstance(pin_candidate, str) and pin_candidate:
                pinned_resume_tier = pin_candidate
        routed_tier_id: ModelTierId
        routed_is_downgrade = False
        if pinned_resume_tier is not None:
            # An unknown pin resolves to no binding below, keeping the `auto`
            # binding, and the pin-mismatch guard then rejects the resume.
            routed_tier_id = cast(ModelTierId, pinned_resume_tier)
        else:
            routed = route_auto(provider_user_text, history)
            routed_tier_id = routed.tier_id
            routed_is_downgrade = routed.is_downgrade
        pre_gate_tier_id = routed_tier_id
        if routed_tier_id == "pro" and not await _has_platform_pro_access(
            db,
            user=user,
            api_key=resolved_api_key,
        ):
            routed_tier_id = "smart"
        routed_binding = get_binding(
            routed_tier_id,
            settings=settings_for_routing,
            provider_id=body.provider_id,
        )
        # Defensive: a known concrete tier always has a binding; fall back to the
        # original `auto` binding rather than 500 if the registry ever diverges.
        if routed_binding is not None:
            binding = routed_binding
        if routed_is_downgrade and routed_tier_id == pre_gate_tier_id:
            router_substitution = "auto_downgrade"

    # Auto and orchestrated (Deep Research) turns, fresh or resumed, stay on
    # V4.1 Flash when the DeepSeek tier is Smart.
    research_run = (
        settings.agentic_enabled
        and settings.tools_enabled
        and deep_research_allowed_for_caller(is_anonymous=user.is_anonymous)
        and (
            body.agentic_mode is not None
            or (
                resume_seed is not None
                and (
                    resume_seed.agentic_continuation is not None
                    or resume_seed.orchestration_mode is not None
                    or resume_seed.is_plan
                    or resume_seed.is_clarify
                )
            )
        )
    )
    keep_flash = body.tier_id == "auto" or research_run
    if keep_flash:
        binding = flash_binding(binding)

    # The `binding` is now FINALIZED (provider override + auto-route rebind both
    # applied). Compute the per-turn reasoning-effort overrides and the
    # provider-fallback route off the final binding/provider.

    # Feature 1: per-turn reasoning-effort override. Maps the hint to provider
    # call overrides; None means "use the binding default" for that hint.
    # A model request's binding already carries the effort of the answer; only
    # planner and worker calls are held lower.
    reasoning_effort_override: str | None = None
    thinking_override: bool | None = None
    if binding.picked is None:
        reasoning_effort_override, thinking_override = _map_reasoning_effort(
            body.reasoning_effort, binding
        )
        internal_reasoning_effort_override, internal_thinking_override = (
            _map_internal_reasoning_effort(body.reasoning_effort, binding)
        )
    else:
        internal_reasoning_effort_override, internal_thinking_override = (
            internal_effort(binding)
        )

    # Phase 2: pick a single alternate route to retry ONCE if the primary
    # provider raises a retryable error before emitting any token. None when no
    # alternate is usable — the error then surfaces as today. All routing policy
    # lives in `_select_fallback_route`; the handler stays dumb.
    #
    # A model request follows the same rules. Its candidates are those of the
    # chosen model's own tier, not of the label recorded on the answer.
    fallback_tier_id = binding.tier.id
    # A research run on the person's own key never moves to a platform key, for
    # a tier or a named model: every call in it stays on keys they saved.
    platform_paid = not (research_run and resolved_api_key is not None)
    if binding.picked is not None:
        chosen_model = find_model(binding.model_id, settings)
        assert chosen_model is not None
        fallback_tier_id = chosen_model.source_tier
        # A turn on the person's own key skipped the platform budget gates, so
        # it may move to the platform key only while both caps have room.
        if resolved_api_key is not None:
            if platform_paid and effective_quota_usd > 0:
                platform_paid = await usage_repo.has_platform_allowance(
                    db, user_id=user.id, monthly_quota_usd=effective_quota_usd
                )
            if platform_paid and per_conversation_cap > 0 and not is_temp:
                platform_paid = conversation_cost < per_conversation_cap
    # What the message being answered carries. Regenerate, Continue and an
    # approval resume send no files, so theirs are read from the stored message.
    answered_attachments = provider_attachments
    if reuses_existing_user_message:
        answered = await messages_repo.get_by_id(db, user_message_id)
        answered_attachments = _attachment_payloads_from_parts(
            answered.parts if answered is not None else None
        )
    # A worker resumed on the route it had already switched to stays there.
    paused_run = resume_seed.agentic_continuation if resume_seed is not None else None
    if getattr(paused_run, "paused_worker_used_fallback", False):
        answered_attachments = []
    fallback_route = await _select_fallback_route(
        fallback_tier_id,
        binding.provider_id,
        settings,
        user=user,
        db=db,
        resolved_api_key=resolved_api_key,
        primary=binding,
        primary_route_id=selected_provider_id,
        platform_paid=platform_paid,
        # The platform settles such a run as its own spend, so calls on a saved
        # key would also count against the person's monthly limit.
        saved_keys=not (
            binding.picked is not None and keep_flash and resolved_api_key is None
        ),
        attachments=answered_attachments,
    )
    fallback_binding: TierBinding | None = None
    fallback_provider_id: str | None = None
    fallback_api_key: str | None = None
    if fallback_route is not None:
        fallback_binding, fallback_provider_id, fallback_api_key = fallback_route
        if keep_flash:
            fallback_binding = flash_binding(fallback_binding)
        if binding.picked is not None:
            fallback_binding = fallback_binding_for(fallback_binding, binding, settings)

    # Research on an own key may resume a worker that had switched to a route it
    # can no longer use. It resumes on the run's own key instead, and the pin
    # checks below hold the request to the paused run's own route.
    pin = resume_seed.agentic_continuation if resume_seed is not None else None
    if (
        pin is not None
        and pin.paused_worker_used_fallback
        and research_run
        and resolved_api_key is not None
        and not (
            fallback_binding is not None
            and pin.provider_id == fallback_provider_id
            and _resume_model_matches(pin.model_id or "", fallback_binding)
        )
    ):
        paused_row = await messages_repo.get_latest_assistant_with_status(
            db, conversation_id, status="awaiting_approval"
        )
        ran = (paused_row.attribution if paused_row is not None else None) or {}
        own_pin = replace(
            pin,
            paused_worker_used_fallback=False,
            provider_id=ran.get("providerId"),
            model_id=ran.get("modelId"),
        )
        assert resume_seed is not None
        resume_seed = replace(resume_seed, agentic_continuation=own_pin)
        # Stored files have no content, so no other model may take over one.
        if answered is not None and _attachment_payloads_from_parts(answered.parts):
            fallback_binding = fallback_provider_id = fallback_api_key = None

    # A guest's chat that held V4 Pro moves to V4.1 Flash with their first send,
    # and so does a Smart default, so later chats do not start there.
    if body.model_id is not None and user.is_anonymous and not is_temp:
        owner = await conversations_repo.owned_by(db, conversation_id, user.id)
        if owner is not None:
            owner.selected_tier_id = store_model(body.model_id, owner.selected_tier_id)
        if model_of(preferences_repo.stored_default(user_prefs)) == V4_PRO_MODEL_ID:
            await preferences_repo.set_default_model(
                db, user.id, store_model(body.model_id, None)
            )

    # History (user insert, regenerate delete, edit truncation, continue touch,
    # and the attempt row) is still uncommitted. Reserve a non-resume platform
    # hold in that same transaction. A False reserve rolls the history back
    # and returns the budget error. Commit the history and the hold together
    # only after the hold succeeds, before compaction or the provider call.
    # Plan / clarify approval settlement commits inside its own prepare and is
    # not moved here.
    budget_headroom_usd: float | None = None
    reserved_hold_usd: float | None = None
    if resume_seed is None:
        nonresume_agentic_mode = (
            body.agentic_mode
            if settings.agentic_enabled
            and settings.tools_enabled
            and deep_research_allowed_for_caller(is_anonymous=user.is_anonymous)
            else None
        )
        if (
            nonresume_agentic_mode is not None
            and resolved_api_key is None
            and effective_quota_usd > 0
            and stream_id is not None
            and not is_temp
        ):
            image_count = sum(
                1
                for attachment in provider_attachments
                if attachment.media_type == "image"
            )
            if nonresume_agentic_mode == "single":
                reserve_amount = estimate_single_phase_cost(
                    binding=binding,
                    settings=settings,
                    image_count=image_count,
                )
            else:
                reserve_amount = estimate_run_cost(
                    sub_question_count=settings.agentic_max_workers,
                    binding=binding,
                    settings=settings,
                    image_count=image_count,
                )
            reserved = await usage_repo.reserve_platform_budget(
                db,
                user_id=user.id,
                stream_id=stream_id,
                amount_usd=reserve_amount,
                monthly_quota_usd=effective_quota_usd,
            )
            if not reserved:
                # Rollback inside the abandon expires `user`. Read the id first.
                owner_id = user.id
                await _refuse_unreserved_platform_hold(
                    db,
                    stream_id=stream_id,
                    user_id=owner_id,
                    conversation_id=conversation_id,
                    tier_id=tier_id,
                    provider_id=selected_provider_id,
                )
            reserved_hold_usd = float(reserve_amount)
        await db.commit()

    try:
        # Context-window compaction. Keep the replayed history within the
        # finalized binding's token budget before the provider call. A no-op for the
        # common short conversation (`should_compact` returns False); a long one
        # gets its older prefix replaced by a provider-written summary, falling back
        # to a pure sliding window if summarization is unavailable. Applied to the
        # `history` threaded into BOTH the detached-producer and inline stream paths.
        #
        # B13: fold summarizer usage into durable usage accounting. Bills even when
        # the summary text is empty and we fall back to a sliding window.
        compaction_started_at = pricing_now()
        compaction = await context_compaction.compact_history(
            history,
            binding,
            provider=provider,
            model_id=binding.model_id,
            api_key=resolved_api_key,
        )
        history = compaction.history
        if (
            compaction.usage is not None
            and not is_temp
            and (
                compaction.usage.input_tokens
                or compaction.usage.output_tokens
                or compaction.usage.reasoning_tokens
                or compaction.usage.cached_input_tokens
            )
        ):
            compaction_breakdown = compute_cost_breakdown(
                usage=compaction.usage,
                binding=binding,
                image_count=0,
                now=compaction_started_at,
            )
            # FL-34-b: `subtotal_usd` is the total; `session_surcharge_usd` only
            # discloses the part of it attributable to the long-context band.
            compaction_cost = compaction_breakdown.subtotal_usd
            if compaction_cost > 0:
                await usage_repo.increment_for_period(
                    db,
                    user_id=user.id,
                    used_delta=0,
                    cost_usd_delta=compaction_cost,
                    is_byok=resolved_api_key is not None,
                    monthly_quota_usd=effective_quota_usd,
                    reference_type="compaction",
                    reference_id=str(stream_id) if stream_id is not None else None,
                )
                await db.commit()

        # Durable stream lifecycle. The active row was claimed before
        # message-history mutation and committed by the accepted branch above. The id
        # is threaded into `stream_and_persist`, which transitions it to done /
        # stopped / error and links the assistant `message_id`.

        # `resolved_api_key` was resolved earlier (before the budget gate) so the
        # cost cap could distinguish platform-key vs BYOK turns; it is threaded
        # through to the stream call below unchanged.

        # Title autogen must not re-fire when a regen / edit-of-first-turn deletes
        # the prior assistant(s) and leaves count_assistant_messages at 0. Gate it
        # explicitly on "this is a fresh send" so the handler can require BOTH
        # conditions before scheduling the detached autogen task.
        is_initial = (
            not body.regenerate
            and not body.continue_turn
            and body.edit_message_id is None
            and body.tool_approval is None
        )

        # Effective web-search opt-in for this turn. Unsupported provider/config
        # combinations degrade silently: the turn still answers, just ungrounded.
        # Guests never search, even when the client sends webSearch true.
        effective_web_search = body.web_search and web_search_allowed_for_caller(
            is_anonymous=user.is_anonymous,
            binding=binding,
            settings=settings,
        )
        # Structured-output (JSON mode) opt-in. Build the provider protocol object
        # from the request (None when absent) and thread it down the identical path
        # as `web_search`. Every adapter degrades gracefully, so there's no
        # binding-capability gate here — JSON mode always applies when requested.
        effective_response_format = (
            ResponseFormat(
                type=body.response_format.type,
                schema=body.response_format.schema_,
            )
            if body.response_format is not None
            else None
        )
        if not is_temp:
            event_props = {
                "conversationId": str(conversation_id),
                "requestedTierId": tier_id,
                "servedTierId": binding.tier.id,
                "providerId": selected_provider_id,
            }
            if body.regenerate:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type="message.regenerated",
                    properties=event_props,
                )
            if body.continue_turn:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type="message.continued",
                    properties=event_props,
                )
            if body.tool_approval is not None:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type=(
                        "tool.approved"
                        if body.tool_approval.decision == "approve"
                        else "tool.denied"
                    ),
                    properties={
                        **event_props,
                        "toolCallId": body.tool_approval.tool_call_id,
                    },
                )
            if body.edit_message_id is not None:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type="message.edited",
                    properties=event_props,
                )
            if effective_web_search:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type="search.used",
                    properties=event_props,
                )
            if effective_response_format is not None:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type="structured_output.used",
                    properties={
                        **event_props,
                        "outputFormat": effective_response_format.type,
                    },
                )
            if provider_attachments:
                await analytics_repo.record(
                    db,
                    user_id=user.id,
                    event_type="attachments.used",
                    properties={
                        **event_props,
                        "attachmentCount": len(provider_attachments),
                        "imageCount": sum(
                            1
                            for attachment in provider_attachments
                            if attachment.media_type == "image"
                        ),
                        "pdfCount": sum(
                            1
                            for attachment in provider_attachments
                            if attachment.media_type == "pdf"
                        ),
                        "textCount": sum(
                            1
                            for attachment in provider_attachments
                            if attachment.media_type == "text"
                        ),
                    },
                )

        # Transparent long-term memory: load the caller's saved facts to inject
        # ONLY when memory is opt-in enabled AND the turn is not temporary. Temporary
        # chats skip persistence (handler.py) and must skip injection too — they are
        # the user's escape hatch from memory. The handler folds these into the
        # cache-stable system prefix (`prompt_assembly`) and surfaces the injected
        # count + fact ids on the attribution. `memory_enabled` (enabled AND
        # non-temporary) also gates the post-turn auto-extraction.
        memory_enabled = user_prefs.memory_enabled and not is_temp
        memory_facts: list[str] = []
        memory_fact_ids: list[str] = []
        if memory_enabled:
            injected = await memory_repo.list_for_injection_with_ids(db, user.id)
            memory_fact_ids = [fact_id for fact_id, _ in injected]
            memory_facts = [content for _, content in injected]

        # Agentic mode resolution. `deep_research` reuses the same platform-configured
        # provider key as normal chat — Pro/BYOK is NOT required. Platform spend stays
        # gated by `budget_headroom_usd` / usage quotas (applied when
        # `resolved_api_key is None` below). `_has_platform_pro_access` still gates
        # Pro tier / auto-route elsewhere; it is intentionally not consulted here.
        #
        # H-002 / O-003: a durable worker continuation pins orchestration mode (and
        # optionally tier/provider). Resume must derive from that checkpoint — never
        # silently coerce away from an already-settled continuation contract.
        #
        # AR-001 / A-3: when agentic is kill-switched, ignore body.agenticMode for
        # reservation, buffer sizing, and submitted metadata — except we refuse
        # mid-flight agentic resumes rather than half-running them.
        effective_agentic_mode = body.agentic_mode
        agentic_feature_on = settings.agentic_enabled and settings.tools_enabled
        # FL-28 stamps `orchestration_mode` for single-mode agentic pauses too. Those
        # carry no worker continuation and are neither plan nor clarify pauses, so
        # without that arm they slipped past the guard and half-ran as a plain tool
        # resume — the outcome this guard exists to prevent.
        if not agentic_feature_on and resume_seed is not None and (
            resume_seed.agentic_continuation is not None
            or resume_seed.is_plan
            or resume_seed.is_clarify
            or resume_seed.orchestration_mode is not None
        ):
            raise AppError(
                ErrorEnvelope(
                    code="AGENTIC_DISABLED",
                    severity="error",
                    title="Agentic mode is disabled",
                    body=(
                        "This conversation has a paused agentic run, but agentic "
                        "mode is currently disabled on the server."
                    ),
                ),
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if not agentic_feature_on:
            effective_agentic_mode = None
        # FL-28: pin the mode for EVERY resumable pause shape, not just the ones
        # carrying a worker continuation. `_prepare_resume_tool` already rejected a
        # conflicting explicit `agenticMode` (before settling), so this only applies
        # the checkpoint's mode; a legacy pause with no stamp keeps the historical
        # `deep_research` default for continuation-bearing seeds.
        if agentic_feature_on and resume_seed is not None:
            if resume_seed.orchestration_mode is not None:
                effective_agentic_mode = resume_seed.orchestration_mode
            elif resume_seed.agentic_continuation is not None and (
                effective_agentic_mode is None
            ):
                effective_agentic_mode = "deep_research"
        # Guests never start or resume Deep Research. Apply this after the
        # checkpoint pin so a paused run cannot restore the mode. The turn
        # still answers, the same way a flag-off server ignores the mode.
        if not deep_research_allowed_for_caller(is_anonymous=user.is_anonymous):
            effective_agentic_mode = None
        if resume_seed is not None and resume_seed.agentic_continuation is not None:
            # AR-006: the checkpoint pins the route that actually SERVED the paused
            # turn — handler.py stamps the primary triple (`binding.tier.id` /
            # `provider_id or binding.provider_id` / `binding.model_id`) or, when the
            # worker paused on the fallback route, the fallback binding's triple. A
            # pin is therefore a SERVED-route identity and must NEVER be compared
            # against a REQUESTED one: an `auto` run pins the router-resolved
            # concrete tier, and a post-fallback pause pins the fallback provider,
            # so comparing either to `body.*` rejected exactly the resumes the pin
            # exists to protect.
            #
            # The pin is one COHERENT triple, so it is validated as one. Matching
            # tier/provider/model against three independent sets (primary plus
            # fallback) accepted a pin whose fields came from DIFFERENT routes: a
            # client forcing route B resumed a checkpoint pinned to route A merely
            # because A had become B's fallback. Which route serves the resume is
            # decided solely by `paused_worker_used_fallback` (orchestrator
            # `_primary_make`), so that flag — not set membership — selects the one
            # expected triple here. A pause flagged as fallback-served with NO
            # fallback route on this turn validates against the primary, because
            # `_primary_make` gets `fallback_make_stream_for=None` and runs the
            # primary stream. The provider guard also accepts
            # `expected_binding.provider_id` as a second name for that SAME binding
            # — a checkpoint naming the binding's canonical provider rather than the
            # selected backend id (the `fake` backend serves the canonical DeepSeek
            # binding) still validates. handler.py stamps the selected backend id,
            # which is never empty, so today this alias is defensive width rather
            # than a reachable accept; either way it stays within one route.
            #
            # For an `auto` resume the served binding is bound FROM the pin (see the
            # auto-routing block above), because re-running the router is not stable
            # across a pause; the tier guard is then a genuine mismatch check for a
            # client forcing a concrete tier.
            pin = resume_seed.agentic_continuation
            if getattr(pin, "paused_worker_used_fallback", False) and (
                fallback_binding is not None
            ):
                expected_binding = fallback_binding
                expected_provider_id = fallback_provider_id or fallback_binding.provider_id
            else:
                expected_binding = binding
                expected_provider_id = selected_provider_id or binding.provider_id
            expected_provider_ids = {expected_provider_id, expected_binding.provider_id}
            pinned_tier = getattr(pin, "tier_id", None)
            # A model request's tier is only a label, so its pause is matched
            # on provider and model.
            if (
                expected_binding.picked is None
                and isinstance(pinned_tier, str)
                and pinned_tier
                and pinned_tier != expected_binding.tier.id
            ):
                raise _invalid_input(
                    "INVALID_INPUT",
                    "Resume tierId does not match the paused run checkpoint.",
                )
            pinned_provider = getattr(pin, "provider_id", None)
            if (
                isinstance(pinned_provider, str)
                and pinned_provider
                and pinned_provider not in expected_provider_ids
            ):
                raise _invalid_input(
                    "INVALID_INPUT",
                    "Resume providerId does not match the paused run checkpoint.",
                )
            pinned_model = getattr(pin, "model_id", None)
            if (
                isinstance(pinned_model, str)
                and pinned_model
                and not _resume_model_matches(pinned_model, expected_binding)
            ):
                raise _invalid_input(
                    "INVALID_INPUT",
                    "Resume model does not match the paused run checkpoint.",
                )
        # Reserved for future coerce disclosure on `submitted` (FE-013). Deep Research
        # no longer coerces for entitlement; kept so stream_and_persist call sites
        # stay stable.
        agentic_coercion_reason: Literal["entitlement"] | None = None

        # Per-run budget headroom (M3, T5 / BE-019). Compose the caller's REMAINING
        # platform allowance with any per-conversation remaining so a deep-research
        # (or agentic single) run can never overshoot either cap. Only platform-key
        # turns are constrained (BYOK → None = "cap only"). Numeric 0.0 means no
        # money remains (SAF-003); None means unconstrained.
        #
        # B9: before snapshotting headroom, atomically reserve a worst-case estimate
        # against platform remaining so concurrent conversations cannot jointly
        # overshoot. Released by the handler (or reaper) on terminal/pause/error.
        # The orchestrator's platform headroom is THIS stream's allocated hold (not
        # global remaining after subtracting that hold). Prior billed pause spend
        # is compared separately via ResumeToolSeed prior_* ledger seeds (B4/B5).
        if effective_agentic_mode is not None and resolved_api_key is None:
            if (
                reserved_hold_usd is None
                and effective_quota_usd > 0
                and stream_id is not None
                and not is_temp
            ):
                image_count = sum(
                    1
                    for attachment in provider_attachments
                    if attachment.media_type == "image"
                )
                # AR-007: resume reserves remaining phases only — not a full fresh run.
                if resume_seed is not None and resume_seed.agentic_continuation is not None:
                    reserve_amount = estimate_residual_run_cost(
                        remaining_workers=1,
                        binding=binding,
                        settings=settings,
                        image_count=image_count,
                        include_planner=False,
                    )
                elif (
                    resume_seed is not None
                    and resume_seed.is_plan
                    and resume_seed.decision == "approve"
                ):
                    plan_n = (
                        len(resume_seed.approved_plan)
                        if resume_seed.approved_plan
                        else settings.agentic_max_workers
                    )
                    reserve_amount = estimate_resume_hold(
                        remaining_workers=max(1, plan_n),
                        binding=binding,
                        settings=settings,
                        image_count=image_count,
                        include_planner=False,
                        clarify_records=resume_seed.clarify_records,
                    )
                elif resume_seed is not None and (
                    resume_seed.is_plan or resume_seed.is_clarify
                ):
                    # Decline / clarify still need remaining orchestration estimate.
                    reserve_amount = estimate_resume_hold(
                        remaining_workers=(
                            1
                            if effective_agentic_mode != "deep_research"
                            else settings.agentic_max_workers
                        ),
                        binding=binding,
                        settings=settings,
                        image_count=image_count,
                        include_planner=resume_seed.is_clarify,
                        clarify_records=resume_seed.clarify_records,
                    )
                elif effective_agentic_mode == "single":
                    # run_single admits one primary phase. estimate_run_cost(1)
                    # prices planner + worker + aggregator and rejects a balance
                    # that would have fit the phase that actually runs.
                    reserve_amount = estimate_single_phase_cost(
                        binding=binding,
                        settings=settings,
                        image_count=image_count,
                    )
                else:
                    reserve_amount = estimate_run_cost(
                        sub_question_count=settings.agentic_max_workers,
                        binding=binding,
                        settings=settings,
                        image_count=image_count,
                    )
                reserved = await usage_repo.reserve_platform_budget(
                    db,
                    user_id=user.id,
                    stream_id=stream_id,
                    amount_usd=reserve_amount,
                    monthly_quota_usd=effective_quota_usd,
                )
                if not reserved:
                    # Rollback inside the abandon expires `user`. Read the id first
                    # so the budget error can still be recorded and raised.
                    owner_id = user.id
                    await _refuse_unreserved_platform_hold(
                        db,
                        stream_id=stream_id,
                        user_id=owner_id,
                        conversation_id=conversation_id,
                        tier_id=tier_id,
                        provider_id=selected_provider_id,
                    )
                await db.commit()
                reserved_hold_usd = float(reserve_amount)
            try:
                headroom_parts: list[float | None] = []
                if reserved_hold_usd is not None:
                    # This stream's allocated hold — do NOT re-query remaining (that
                    # would subtract the hold and cause premature reject).
                    headroom_parts.append(reserved_hold_usd)
                elif effective_quota_usd > 0:
                    headroom_parts.append(
                        await usage_repo.get_platform_remaining_usd(
                            db,
                            user_id=user.id,
                            monthly_quota_usd=effective_quota_usd,
                        )
                    )
                if (
                    conversation_project is not None
                    and conversation_project.per_conversation_budget_usd is not None
                ):
                    conv_cap = conversation_project.per_conversation_budget_usd
                else:
                    conv_cap = user_prefs.per_conversation_budget_usd or 0.0
                if conv_cap > 0 and not is_temp:
                    conv_spent = await usage_repo.get_conversation_cost(db, conversation_id)
                    headroom_parts.append(max(0.0, conv_cap - conv_spent))
                if headroom_parts:
                    budget_headroom_usd = compose_headroom(*headroom_parts)
            except Exception:
                # B9: post-reservation pre-producer failure must release the hold.
                if reserved_hold_usd is not None and stream_id is not None:
                    await _abandon_unstarted_stream_claim(db, stream_id)
                raise

        # Resumable-stream replay (flag ON, non-temporary turns only). Spawn the
        # provider pump as a DETACHED producer that survives this connection and
        # appends every wire event to an in-process ReplayBuffer; this POST then
        # SUBSCRIBES and tails the buffer. A client disconnect stops the tailing but
        # NOT the producer (the semantics inversion). Reconnects re-subscribe via
        # `GET .../stream/{stream_id}`. Temporary chats (no `stream_id`, nothing
        # persisted, nothing to reconnect to) always take the legacy inline path,
        # even with the flag on.
        # B9: guard producer startup so a failure cannot strand the reservation.
        try:
            if settings.resumable_streams_enabled and not is_temp and stream_id is not None:
                ttl = settings.resumable_buffer_ttl_seconds
                buffer_max_events: int | None = None
                buffer_max_bytes: int | None = None
                if effective_agentic_mode is not None:
                    multiplier = settings.agentic_resumable_buffer_multiplier
                    buffer_max_events = settings.resumable_buffer_max_events * multiplier
                    buffer_max_bytes = settings.resumable_buffer_max_bytes * multiplier
                buffer = await replay_registry.create_async(
                    stream_id,
                    ttl_seconds=ttl,
                    max_events=buffer_max_events,
                    max_bytes=buffer_max_bytes,
                )
                # The detached producer owns a FRESH session derived from THIS request's
                # engine (the request session closes when the POST returns). Using
                # `RuntimeContext.from_session(db)` keeps tests bound to the per-test SQLite
                # file rather than the process-wide env DATABASE_URL factory.
                spawn_detached_producer(
                    buffer=buffer,
                    session_factory=RuntimeContext.from_session(db).session_factory,
                    provider=provider,
                    binding=binding,
                    requested_tier_id=tier_id,
                    conversation_id=conversation_id,
                    user_message_id=user_message_id,
                    user_text=provider_user_text,
                    history=history,
                    is_temporary=is_temp,
                    is_initial=is_initial,
                    retrying_failed_turn=retrying_failed_turn,
                    user_id=user.id,
                    api_key=resolved_api_key,
                    provider_id=selected_provider_id,
                    stream_id=stream_id,
                    router_substitution=router_substitution,
                    web_search=effective_web_search,
                    response_format=effective_response_format,
                    attachments=provider_attachments,
                    custom_instructions=effective_instructions,
                    memory_facts=memory_facts,
                    memory_fact_ids=memory_fact_ids,
                    memory_enabled=memory_enabled,
                    reasoning_effort_override=reasoning_effort_override,
                    thinking_override=thinking_override,
                    internal_reasoning_effort_override=internal_reasoning_effort_override,
                    internal_thinking_override=internal_thinking_override,
                    monthly_quota_usd_override=effective_quota_usd,
                    fallback_binding=fallback_binding,
                    fallback_provider_id=fallback_provider_id,
                    fallback_api_key=fallback_api_key,
                    fallback_substitution="provider_fallback",
                    tool_approval=body.tool_approval,
                    resume_seed=resume_seed,
                    agentic_mode=effective_agentic_mode,
                    budget_headroom_usd=budget_headroom_usd,
                    requested_agentic_mode=body.agentic_mode,
                    agentic_coercion_reason=agentic_coercion_reason,
                    precreated_assistant_id=precreated_assistant_id,
                    continue_target_id=continue_target_id,
                    continue_client_message_id=client_uuid
                    if continue_target_id is not None
                    else None,
                    continue_fingerprint=request_fingerprint
                    if continue_target_id is not None
                    else None,
                )

                async def _subscriber_stream() -> AsyncIterator[ServerSentEvent]:
                    # Subscribe at offset 0 and tail. On client disconnect we simply
                    # stop iterating (the generator is GC'd / aclosed) — the producer
                    # keeps running and persisting. Subscribers NEVER persist.
                    async for sse_event in _replay_buffer_events(
                        request=request,
                        buffer=buffer,
                        expected_user_message_id=user_message_id,
                    ):
                        yield sse_event

                return _eventsource_response(
                    _subscriber_stream(),
                    media_type="text/event-stream",
                )

            async def _event_stream() -> AsyncIterator[ServerSentEvent]:
                # `stream_inline_turn` keeps a client disconnect (the Stop button
                # aborting the fetch) from cancelling the turn mid-persist; see it.
                async for sse_event in stream_inline_turn(
                    request=request,
                    db=db,
                    provider=provider,
                    binding=binding,
                    requested_tier_id=tier_id,
                    conversation_id=None if is_temp else conversation_id,
                    user_message_id=user_message_id,
                    user_text=provider_user_text,
                    history=history,
                    is_temporary=is_temp,
                    is_initial=is_initial,
                    retrying_failed_turn=retrying_failed_turn,
                    user_id=user.id,
                    api_key=resolved_api_key,
                    provider_id=selected_provider_id,
                    stream_id=stream_id,
                    router_substitution=router_substitution,
                    web_search=effective_web_search,
                    response_format=effective_response_format,
                    attachments=provider_attachments,
                    custom_instructions=effective_instructions,
                    memory_facts=memory_facts,
                    memory_fact_ids=memory_fact_ids,
                    memory_enabled=memory_enabled,
                    reasoning_effort_override=reasoning_effort_override,
                    thinking_override=thinking_override,
                    internal_reasoning_effort_override=internal_reasoning_effort_override,
                    internal_thinking_override=internal_thinking_override,
                    monthly_quota_usd_override=effective_quota_usd,
                    fallback_binding=fallback_binding,
                    fallback_provider_id=fallback_provider_id,
                    fallback_api_key=fallback_api_key,
                    fallback_substitution="provider_fallback",
                    tool_approval=body.tool_approval,
                    resume_seed=resume_seed,
                    agentic_mode=effective_agentic_mode,
                    budget_headroom_usd=budget_headroom_usd,
                    requested_agentic_mode=body.agentic_mode,
                    agentic_coercion_reason=agentic_coercion_reason,
                    precreated_assistant_id=precreated_assistant_id,
                    continue_target_id=continue_target_id,
                    continue_client_message_id=client_uuid
                    if continue_target_id is not None
                    else None,
                    continue_fingerprint=request_fingerprint
                    if continue_target_id is not None
                    else None,
                ):
                    yield sse_event

            return _eventsource_response(
                _event_stream(),
                media_type="text/event-stream",
            )
        except Exception:
            if reserved_hold_usd is not None and stream_id is not None:
                await _abandon_unstarted_stream_claim(db, stream_id)
            raise
    except BaseException:
        # A rejected resume (a pin check, say) must not leave the chat streaming.
        if resume_seed is not None:
            await _abandon_unstarted_stream_claim(db, stream_id)
        if resume_seed is None and precreated_assistant_id is not None:
            await discard_unfilled_assistant_attempt(
                derive_session_factory(db),
                precreated_assistant_id,
                request_session=db,
            )
        if resume_seed is None and continue_target_id is not None:
            await _clear_unfinished_continue_in_place(
                derive_session_factory(db),
                continue_target_id,
                client_uuid,
            )
        raise


@router.get("/{conversation_id}/stream/{stream_id}")
@limiter.limit(lambda: get_settings().rate_limit_messages)
async def reconnect_stream(
    conversation_id: UUID,
    stream_id: UUID,
    request: Request,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> EventSourceResponse:
    """Re-attach to a live (or just-finished) resumable stream.

    Same-device replay: subscribe to the in-process ReplayBuffer for
    `stream_id`, replay every buffered event from the start, then tail live
    until the detached producer is `done`. If the stream already terminated but
    its buffer is still within TTL, replay the full final sequence then close.

    Gated behind `resumable_streams_enabled` — when the flag is OFF the feature
    is not exposed, so this 404s (feature disabled), matching the rest of the
    router's "never reveal that the id exists" stance.

    Ownership / IDOR (404, never 403):
    - Conversation not owned by the caller (or missing / temporary) → 404.
    - Stream row missing, or belonging to a DIFFERENT conversation → 404.
    - No live/within-TTL buffer for the stream (never started on this worker,
      or evicted past TTL) → 404. Multi-worker: a reconnect that lands on a
      different worker than the producer finds no buffer → 404 (see the
      `replay_registry` module + `resumable_streams_enabled` config caveat).
    """
    settings = get_settings()
    if not settings.resumable_streams_enabled:
        # Feature disabled — do not expose new behavior. 404, not 403.
        raise not_found("stream")

    # Ownership: the conversation must be owned by the caller. Temporary chats
    # have no DB row / stream and are not resumable, so they fall through to 404.
    if _is_temp_for_user(user.id, conversation_id):
        raise not_found("stream")
    owner_row = await conversations_repo.owned_by(db, conversation_id, user.id)
    if owner_row is None:
        raise not_found("stream")

    # The stream must exist AND belong to THIS conversation (block cross-convo
    # IDOR: a valid stream id from another of the user's conversations must not
    # leak here either).
    stream_row = await streams_repo.get_by_id(db, stream_id=stream_id)
    if stream_row is None or stream_row.conversation_id != conversation_id:
        raise not_found("stream")

    # Live (or within-TTL done) buffer for this stream on this worker?
    try:
        buffer = await replay_registry.get_async(
            stream_id, ttl_seconds=settings.resumable_buffer_ttl_seconds
        )
    except ReplayLogTruncatedError as exc:
        raise _stream_replay_truncated() from exc

    # B11: durable stream already terminal but replay never marked done (hard
    # crash / reaper raced ahead of Redis). Terminate the reconnect immediately
    # rather than hanging on an unfinished buffer. Missing buffers still 404
    # (TTL eviction / wrong worker) — only unfinished live buffers are forced.
    terminal_stream_statuses = frozenset(
        {"done", "stopped", "error", "awaiting_approval"}
    )
    if (
        stream_row.status in terminal_stream_statuses
        and buffer is not None
        and not buffer.done
    ):
        async def _orphaned_stream() -> AsyncIterator[ServerSentEvent]:
            with contextlib.suppress(Exception):
                await buffer.append(encode_error(stream_orphaned_envelope()))
                await buffer.mark_done(terminal_kind="error")
            yield encode_error(stream_orphaned_envelope())

        return _eventsource_response(
            _orphaned_stream(),
            media_type="text/event-stream",
        )

    if buffer is None:
        raise not_found("stream")

    async def _replay_stream() -> AsyncIterator[ServerSentEvent]:
        # Replay from offset 0 then tail. Disconnect just stops tailing; the
        # producer (and any other subscribers) are unaffected. This subscriber
        # NEVER persists.
        async for sse_event in _replay_buffer_events(request=request, buffer=buffer):
            yield sse_event

    return _eventsource_response(
        _replay_stream(),
        media_type="text/event-stream",
    )


@router.post("/{conversation_id}/stop", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(lambda: get_settings().rate_limit_messages)
async def stop_stream(
    conversation_id: UUID,
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Dedicated server-side stop for an in-flight streaming turn.

    P0 foundation for the P1 dedicated-stop / resumable-stream semantics. Today
    "stop" is implicit (the client closing the SSE socket -> the handler's
    `request.is_disconnected()` check); this endpoint makes it explicit and
    durable so a stop survives independent of the streaming connection.

    Mechanism (two halves, both best-effort):
    - Durable intent: touch the conversation's active `stream` row so the stop
      intent is observable without releasing the single-active-stream guard.
    - Live cancel: set the in-process stop signal (`request_stop`) so the
      running generator tears the turn down at its next poll. Single-worker
      only — behind multiple uvicorn workers a stop on worker A won't reach a
      stream running on worker B (same caveat as `_TEMP_IDS`). The actual
      generator cancellation is therefore best-effort.

    Idempotent 204:
    - No active stream (already finished / never started) -> 204, no-op.
    - Temporary conversations have no DB row and no stream row; treated as a
      204 no-op (nothing to stop, nothing persisted).
    - Not owned (or missing) -> 404, mirroring the rest of this router.
    """
    # Temporary chats: nothing persisted, nothing to stop. Idempotent 204.
    if _is_temp_for_user(user.id, conversation_id):
        return None

    owner_row = await conversations_repo.owned_by(db, conversation_id, user.id)
    if owner_row is None:
        raise not_found("conversation")

    active = await streams_repo.get_active_for_conversation(db, conversation_id=conversation_id)
    if active is not None:
        # Keep the durable row `active` until the producer actually observes the
        # stop signal and persists the partial assistant. If we marked it stopped
        # here, the active-stream guard would allow a second turn to start while
        # the old producer was still winding down. The repository call below
        # records stop intent by bumping `updated_at` without releasing that guard.
        await request_stop_async(active.id)
        await streams_repo.mark_status(db, stream_id=active.id, status="stopped")
        return None

    # A-7: no live stream — settle a parked awaiting_approval checkpoint as denied
    # so Stop is a user-facing exit (not a no-op that leaves the pause forever).
    paused = await messages_repo.get_latest_assistant_with_status(
        db, conversation_id, status="awaiting_approval"
    )
    if paused is None:
        return None
    pending = find_any_resumable_tool_call(
        paused.parts, server_state=paused.server_state
    )
    if pending is None:
        return None
    tool_call_id = str(pending.get("id") or pending.get("toolCallId") or "")
    tool_name = str(pending.get("name") or "")
    if not tool_call_id:
        return None
    label = pending.get("label")
    label_str = str(label) if isinstance(label, str) else None
    try:
        if tool_name in {PLAN_APPROVAL_TOOL_NAME, PLAN_CLARIFY_TOOL_NAME}:
            await settle_pseudo_tool_approval_outcome(
                db,
                paused_message=paused,
                tool_call_id=tool_call_id,
                decision="deny",
                output={"decision": "deny", "stopped": True},
                label=label_str,
                summary="Stopped by user.",
            )
        else:
            cleaned_input, _cont = resolve_continuation(
                server_state=paused.server_state,
                tool_input=pending.get("input"),
                tool_call_id=tool_call_id,
            )
            await claim_and_settle_approval_outcome(
                db,
                paused_message=paused,
                tool_call_id=tool_call_id,
                decision="deny",
                effective_input=dict(cleaned_input),
                label=label_str,
            )
    except (ApprovalDecisionConflict, ApprovalSettlementIncomplete):
        # Already settled / conflict — treat as idempotent stop.
        return None
    # Mark the paused assistant stopped so it no longer looks actionable.
    paused.status = "stopped"
    await db.commit()
    return None


async def _prepare_regenerate(
    *,
    db: AsyncSession,
    conversation_id: UUID,
    supports_attachments: bool,
    supports_vision: bool,
) -> tuple[UUID, list[ProviderChatMessage], str, list[AttachmentPayload], bool]:
    """Drop trailing assistant(s) and reuse the existing trailing user message.

    Returns `(user_message_id, history, user_text, attachments, retrying_failed_turn)`
    for the stream call. The returned `user_message_id` is the EXISTING trailing
    user message's id — `submitted` will echo it, the FE keeps the same user
    bubble. `user_text` is the original user message text (the body's `text` is
    ignored on regenerate: user message not re-sent). `retrying_failed_turn` is
    true when the trailing assistant being replaced had `status=error`.
    """
    # Must have a trailing user message to regenerate against.
    last_user = await messages_repo.get_last_user_message(db, conversation_id)
    if last_user is None:
        raise _invalid_input(
            "INVALID_INPUT",
            "Cannot regenerate: no prior user message in this conversation.",
        )
    attachments = _attachment_payloads_from_parts(last_user.parts)
    if attachments and not supports_attachments:
        raise _attachments_unsupported()
    if not supports_vision and any(
        attachment.media_type == "image" for attachment in attachments
    ):
        raise _vision_unsupported()
    last_assistant = await messages_repo.get_last_assistant_message(
        db, conversation_id
    )
    retrying_failed_turn = (
        last_assistant is not None and last_assistant.status == "error"
    )
    # Drop trailing assistant(s). Returns 0 if the last message is already a
    # user message (no assistant to drop) — that's still a valid regen (e.g.
    # a prior turn was stopped mid-stream and never persisted assistant).
    await messages_repo.delete_trailing_assistants(db, conversation_id=conversation_id)
    # Regenerate accepts a new turn (reusing the existing user message), so
    # bump the conversation to the top of the sidebar. Same session as the
    # trailing-assistant delete. The caller commits it with the platform hold,
    # before the provider call, so a refused hold restores these assistants.
    await conversations_repo.touch_updated_at(db, conversation_id)
    # Load history with the trailing assistant(s) gone, then strip the
    # trailing user message — the provider receives prior turns only, plus
    # `user_text` as the current submission.
    full_history = await messages_repo.load_history(db, conversation_id)
    # Trailing user message lives at the end of full_history now; pop it.
    user_text = ""
    if full_history and full_history[-1].role == "user":
        user_text = full_history[-1].text
        full_history = full_history[:-1]
    # Fallback: trust the persisted parts if history flattening lost data.
    if not user_text:
        user_text = _user_text_from_parts(last_user.parts)
    return last_user.id, full_history, user_text, attachments, retrying_failed_turn


async def _prepare_continue(
    *,
    db: AsyncSession,
    conversation_id: UUID,
    supports_attachments: bool,
    supports_vision: bool,
) -> tuple[UUID, list[ProviderChatMessage], str, list[AttachmentPayload]]:
    """Continue a previously-Stopped turn WITHOUT discarding the partial.

    Unlike `_prepare_regenerate`, this does NOT call `delete_trailing_assistants`
    — the stopped partial row stays in place. The continuation streams as a NEW
    assistant message linked to the SAME user message the stopped turn responded
    to (the returned `user_message_id`), so `submitted` echoes that user id and
    `stream_and_persist` sets `responds_to_message_id` to it.

    History building: `load_history` already flattens every turn including the
    stopped partial, so the returned `history` ends with
    `[…prior turns, the user message, the partial assistant message]`. The
    continuation instruction (`_CONTINUE_INSTRUCTION`) is returned as the
    `user_text` — sent as the new user turn so the model EXTENDS its own prior
    (partial) answer rather than restarting. The fake provider detects this
    exact constant to emit a deterministic continuation.

    Returns `(user_message_id, history, user_text, attachments)`. `attachments`
    is empty: the continuation instruction carries no files; the original user
    attachments already live in the replayed history. Validation still rejects a
    conversation whose persisted user attachments are incompatible with the
    served binding, matching the regenerate guard.
    """
    # H-008: if an agentic tool-HITL checkpoint is still awaiting approval
    # (possibly shadowed by a newer stopped row, or still the trailing turn),
    # refuse continueTurn — recovery is toolApproval-only.
    paused = await messages_repo.get_latest_assistant_with_status(
        db, conversation_id, status="awaiting_approval"
    )
    if paused is not None and isinstance(paused.parts, list):
        for part in paused.parts:
            if not isinstance(part, dict) or part.get("type") != "tool_call":
                continue
            call_id = part.get("id")
            raw_input = part.get("input")
            _, cont = resolve_continuation(
                server_state=paused.server_state,
                tool_input=raw_input,
                tool_call_id=str(call_id) if isinstance(call_id, str) else None,
            )
            if cont is not None:
                raise _agentic_checkpoint_pending()

    # Must have a trailing assistant turn, and it must be `status="stopped"` —
    # only a stopped (interrupted) turn can be continued. A `done` / `error`
    # trailing turn has nothing partial to extend.
    last_assistant = await messages_repo.get_last_assistant_message(db, conversation_id)
    if last_assistant is None or last_assistant.status != "stopped":
        raise _nothing_to_continue()

    # The continuation links to the SAME user message the stopped turn answered.
    # Fall back to the trailing user message if the legacy row predates the
    # `responds_to_message_id` column (NULL) — same pair-by-tail assumption the
    # rest of the router makes.
    user_message_id = last_assistant.responds_to_message_id
    if user_message_id is None:
        last_user = await messages_repo.get_last_user_message(db, conversation_id)
        if last_user is None:
            raise _nothing_to_continue()
        user_message_id = last_user.id

    user_row = await messages_repo.get_by_id(db, user_message_id)
    if user_row is None:
        raise _nothing_to_continue()

    # Re-validate the persisted user attachments against the served binding (the
    # served tier may differ from the stopped turn's). Mirrors regenerate.
    attachments = _attachment_payloads_from_parts(user_row.parts)
    if attachments and not supports_attachments:
        raise _attachments_unsupported()
    if not supports_vision and any(
        attachment.media_type == "image" for attachment in attachments
    ):
        raise _vision_unsupported()

    # History already includes the stopped partial as the trailing assistant
    # turn (load_history does not filter by status). The continuation
    # instruction goes out as the new user turn.
    history = await messages_repo.load_history(db, conversation_id)
    # No history mutation happens on continue, but bump the conversation so it
    # rises in the sidebar like any other accepted turn. The caller commits
    # this touch with the attempt row, before the provider call.
    await conversations_repo.touch_updated_at(db, conversation_id)
    return user_message_id, history, _CONTINUE_INSTRUCTION, []


def _pin_orchestration_mode(
    *,
    pinned_mode: Literal["single", "deep_research"] | None,
    requested_mode: Literal["single", "deep_research"] | None,
    reject_conflict: bool,
) -> Literal["single", "deep_research"] | None:
    """FL-28: a pause resumes onto the mode it paused in, never a client-chosen one.

    Resolved BEFORE any settlement so a rejected resume cannot burn the approval:
    honouring the request consumed the approval and then discarded the approved
    work, destroying one conversation turn unrecoverably.

    ``reject_conflict`` picks the arm. Worker-continuation and single-mode pauses
    keep H-002's silent pin (the checkpoint wins, the run continues).
    Plan-approval / clarify pauses refuse a conflicting explicit ``agenticMode``
    with 400, matching the tier / provider / model rejections in
    ``send_message`` — there is no coherent way to run an approved research plan
    in single mode.
    """
    if pinned_mode is None:
        return None
    if (
        reject_conflict
        and requested_mode is not None
        and requested_mode != pinned_mode
    ):
        raise _invalid_input(
            "INVALID_INPUT",
            "Resume agenticMode does not match the paused run checkpoint.",
        )
    return pinned_mode


async def _prepare_resume_tool(
    *,
    db: AsyncSession,
    user: User,
    conversation_id: UUID,
    decision: ToolApprovalDecision,
    settings: Settings,
    custom_instructions: str | None,
    supports_attachments: bool,
    supports_vision: bool,
    requested_agentic_mode: Literal["single", "deep_research"] | None = None,
) -> tuple[UUID, list[ProviderChatMessage], str, list[AttachmentPayload], ResumeToolSeed]:
    """Resolve + RE-VALIDATE a human-in-the-loop tool approval, return the seed.

    Models `_prepare_continue`: the paused assistant row stays in place (NOT
    deleted), and the continuation streams as a NEW assistant row linked to the
    SAME user message the paused turn answered.

    SECURITY — the approval gate is the trust boundary, so NOTHING from the client
    is trusted on its own:
    - The trailing assistant MUST be `status="awaiting_approval"`, else 400
      NOTHING_TO_RESUME.
    - The decision's `tool_call_id` MUST match a pending `tool_call` part on that
      row, else 400 INVALID_INPUT (a forged id can't execute anything).
    - The named tool MUST exist in `TOOL_REGISTRY` AND genuinely
      `needs_approval`, else 400 INVALID_INPUT — a forged approve for an
      unknown / non-gated tool must never run.
    - Any client `edited_input` is re-validated against the tool's allowlist
      (400 INVALID_INPUT on violation) and re-run through the safety preflight.

    Returns `(user_message_id, history, provider_user_text, attachments, seed)`.
    `provider_user_text` is the approve/deny continuation instruction; the handler
    emits the seeded `tool_result` before that turn streams. `attachments` is
    empty (the original user attachments already live in the replayed history).
    """
    last_assistant = await messages_repo.get_latest_assistant_with_status(
        db, conversation_id, status="awaiting_approval"
    )
    if last_assistant is None:
        raise _nothing_to_resume()

    pending = find_resumable_tool_call(
        last_assistant.parts,
        decision.tool_call_id,
        server_state=last_assistant.server_state,
    )
    if pending is None:
        raise _invalid_input(
            "INVALID_INPUT",
            "toolApproval.toolCallId does not match a tool awaiting approval.",
        )

    # AC-06: decode the checkpoint before anything settles. An undecodable blob is
    # refused here rather than read as "no checkpoint", which would consume the
    # approval and then resume as a plain tool call with the fan-out state lost.
    cleaned_input, checkpoint = resolve_continuation_decode(
        server_state=last_assistant.server_state,
        tool_input=pending.get("input"),
        tool_call_id=decision.tool_call_id,
    )
    if checkpoint.invalid:
        raise _agentic_checkpoint_invalid(checkpoint.error)

    tool_name = str(pending.get("name") or "")

    # Plan-approval HITL resume (agentic, T6). The orchestrator pauses on a
    # PSEUDO `agentic_plan_approval` tool that is NOT in `TOOL_REGISTRY`, so it
    # must bypass the registry/`needs_approval` gate and the tool-input
    # allowlist below. Approve reuses the immutable plan stored on the pending
    # tool input (BE-039) — never re-decomposes. Call id must be a server-minted
    # plan-approval id bound to this pending row (BE-040 / SAF-010).
    # Settlement uses the same CAS claim/settle path as clarify (durable
    # tool_result required before ResumeToolSeed).
    if tool_name == PLAN_APPROVAL_TOOL_NAME and is_plan_approval_call_id(
        decision.tool_call_id
    ):
        # B4: planner spend lives in server_state (sanitize strips tool-input).
        plan_ledger = get_run_ledger_from_server_state(last_assistant.server_state)
        # FL-28: resolve the mode BEFORE the settle. A plan approval only exists
        # in Deep Research, so a `single` resume is a conflict, not a coercion.
        plan_mode = _pin_orchestration_mode(
            pinned_mode=plan_ledger.orchestration_mode or "deep_research",
            requested_mode=requested_agentic_mode,
            reject_conflict=True,
        )
        user_message_id = last_assistant.responds_to_message_id
        if user_message_id is None:
            last_user = await messages_repo.get_last_user_message(db, conversation_id)
            if last_user is None:
                raise _nothing_to_resume()
            user_message_id = last_user.id
        user_row = await messages_repo.get_by_id(db, user_message_id)
        if user_row is None:
            raise _nothing_to_resume()
        attachments = _attachment_payloads_from_parts(user_row.parts)
        if attachments and not supports_attachments:
            raise _attachments_unsupported()
        if not supports_vision and any(
            attachment.media_type == "image" for attachment in attachments
        ):
            raise _vision_unsupported()
        history = await messages_repo.load_history(db, conversation_id)
        await conversations_repo.touch_updated_at(db, conversation_id)
        await db.commit()
        plan_label = pending.get("label")
        plan_label_str = str(plan_label) if isinstance(plan_label, str) else None
        raw_input = pending.get("input")
        plan_input = raw_input if isinstance(raw_input, dict) else {}
        raw_plan = plan_input.get("plan")
        approved_plan: tuple[str, ...] | None = None
        if isinstance(raw_plan, list):
            approved_plan = tuple(
                str(item) for item in raw_plan if isinstance(item, str) and item.strip()
            )
        stored_hash = plan_input.get("planHash")
        if (
            isinstance(stored_hash, str)
            and stored_hash
            and approved_plan is not None
            and hash_plan(list(approved_plan)) != stored_hash
        ):
            raise _invalid_input(
                "INVALID_INPUT",
                "Persisted plan hash does not match the approved plan.",
            )
        plan_clarifications = (
            parse_clarification_records(plan_input["clarifications"])
            if isinstance(plan_input.get("clarifications"), list)
            else None
        )
        settle_output: dict[str, object] = {"decision": decision.decision}
        try:
            outcome = await settle_pseudo_tool_approval_outcome(
                db,
                paused_message=last_assistant,
                tool_call_id=decision.tool_call_id,
                decision=decision.decision,
                output=settle_output,
                label=plan_label_str,
                summary=(
                    "Plan approved."
                    if decision.decision == "approve"
                    else "User declined the research plan."
                ),
            )
        except ApprovalDecisionConflict as exc:
            raise _approval_decision_conflict(exc) from exc
        except ApprovalSettlementIncomplete as exc:
            raise _approval_settlement_incomplete(exc) from exc
        # A-1: settlement is idempotent for SSE retry, but not after a completed run.
        if outcome.already_settled and await messages_repo.has_completed_hitl_continuation(
            db,
            conversation_id=conversation_id,
            paused_message=last_assistant,
            user_message_id=user_message_id,
        ):
            raise _approval_already_settled()
        seed = ResumeToolSeed(
            tool_call_id=decision.tool_call_id,
            name=tool_name,
            label=plan_label_str,
            decision=outcome.decision,
            input=None,
            is_plan=True,
            approved_plan=approved_plan,
            clarify_records=(
                tuple(plan_clarifications) if plan_clarifications is not None else None
            ),
            clarify_answers=(
                tuple(nonblank_answers(plan_clarifications))
                if plan_clarifications is not None
                else None
            ),
            settled_result=outcome.result,
            prior_planner_cost_usd=plan_ledger.planner_cost_usd,
            prior_planner_usage=plan_ledger.planner_usage,
            # AC-02: the pause boundary's own receipt, when the paused row carried
            # one. It supersedes the planner seeds above as the already-billed floor.
            prior_receipt=plan_ledger.run_receipt,
            orchestration_mode=plan_mode,
        )
        original_text = _user_text_from_parts(user_row.parts)
        return user_message_id, history, original_text, attachments, seed

    # Clarify-before-plan HITL resume (plan 02). Same pseudo-tool bypass as plan
    # approval. Approve may carry `edited_input.answers` (bound Q&A records);
    # deny declines the research run without planning.
    if tool_name == PLAN_CLARIFY_TOOL_NAME and is_plan_clarify_call_id(
        decision.tool_call_id
    ):
        # FL-28: same pre-settle mode resolution as plan approval — clarify
        # before plan only runs in Deep Research.
        clarify_ledger = get_run_ledger_from_server_state(last_assistant.server_state)
        clarify_mode = _pin_orchestration_mode(
            pinned_mode=clarify_ledger.orchestration_mode or "deep_research",
            requested_mode=requested_agentic_mode,
            reject_conflict=True,
        )
        user_message_id = last_assistant.responds_to_message_id
        if user_message_id is None:
            last_user = await messages_repo.get_last_user_message(db, conversation_id)
            if last_user is None:
                raise _nothing_to_resume()
            user_message_id = last_user.id
        user_row = await messages_repo.get_by_id(db, user_message_id)
        if user_row is None:
            raise _nothing_to_resume()
        attachments = _attachment_payloads_from_parts(user_row.parts)
        if attachments and not supports_attachments:
            raise _attachments_unsupported()
        if not supports_vision and any(
            attachment.media_type == "image" for attachment in attachments
        ):
            raise _vision_unsupported()
        clarify_label = pending.get("label")
        clarify_label_str = (
            str(clarify_label) if isinstance(clarify_label, str) else None
        )
        raw_input = pending.get("input")
        clarify_input = raw_input if isinstance(raw_input, dict) else {}
        raw_questions = clarify_input.get("questions")
        questions = (
            [q for q in raw_questions if isinstance(q, str) and q.strip()]
            if isinstance(raw_questions, list)
            else []
        )
        clarify_answers: tuple[str, ...] | None = None
        clarify_records_tuple: tuple[ClarificationRecord, ...] | None = None
        settle_output = {"decision": decision.decision}
        if decision.decision == "approve":
            try:
                records = parse_clarify_edited_input(
                    decision.edited_input,
                    questions=questions,
                )
            except ClarifyInputError as exc:
                raise _invalid_input("INVALID_INPUT", str(exc)) from exc
            # C-002: seed full Q&A records so question text reaches orchestrator
            # prompts / plan-approval / continuation (not answer-only tuples).
            clarify_records_tuple = tuple(records)
            clarify_answers = tuple(r.answer for r in records)
            settle_output["clarifications"] = serialize_clarification_records(records)
            answers_text = " ".join(nonblank_answers(records))
            if answers_text:
                safety_decision = check_user_turn(
                    settings,
                    text=answers_text,
                    attachments=[],
                    custom_instructions=custom_instructions,
                )
                if not safety_decision.allowed:
                    await _record_moderation_blocked(
                        db,
                        user=user,
                        decision=safety_decision,
                        conversation_id=conversation_id,
                    )
                    raise _safety_blocked(safety_decision)
        history = await messages_repo.load_history(db, conversation_id)
        await conversations_repo.touch_updated_at(db, conversation_id)
        await db.commit()
        # C-001: settle the pseudo-tool on the paused row so reload does not
        # keep a permanently pending "Needs approval" card. Durable settlement
        # is required before ResumeToolSeed — stored decision is authoritative.
        try:
            outcome = await settle_pseudo_tool_approval_outcome(
                db,
                paused_message=last_assistant,
                tool_call_id=decision.tool_call_id,
                decision=decision.decision,
                output=settle_output,
                label=clarify_label_str,
                summary=(
                    "Clarifications recorded."
                    if decision.decision == "approve"
                    else "User skipped clarifying questions."
                ),
            )
        except ApprovalDecisionConflict as exc:
            raise _approval_decision_conflict(exc) from exc
        except ApprovalSettlementIncomplete as exc:
            raise _approval_settlement_incomplete(exc) from exc
        # A-1: do not rebuild a clarify ResumeToolSeed after the run completed.
        if outcome.already_settled and await messages_repo.has_completed_hitl_continuation(
            db,
            conversation_id=conversation_id,
            paused_message=last_assistant,
            user_message_id=user_message_id,
        ):
            raise _approval_already_settled()
        if outcome.decision == "approve":
            stored_out = outcome.result.output or {}
            raw_stored = stored_out.get("clarifications")
            if isinstance(raw_stored, list):
                stored_records = parse_clarification_records(raw_stored)
                clarify_records_tuple = tuple(stored_records)
                clarify_answers = tuple(r.answer for r in stored_records)
        else:
            clarify_records_tuple = None
            clarify_answers = None
        seed = ResumeToolSeed(
            tool_call_id=decision.tool_call_id,
            name=tool_name,
            label=clarify_label_str,
            decision=outcome.decision,
            input=None,
            is_clarify=True,
            clarify_records=clarify_records_tuple,
            clarify_answers=clarify_answers,
            settled_result=outcome.result,
            prior_receipt=clarify_ledger.run_receipt,
            orchestration_mode=clarify_mode,
        )
        original_text = _user_text_from_parts(user_row.parts)
        return user_message_id, history, original_text, attachments, seed

    spec = TOOL_REGISTRY.get(tool_name)
    # Re-assert the gate server-side: the tool must exist AND genuinely require
    # approval. A forged approve for an unknown / non-gated tool is refused.
    if spec is None or not spec.needs_approval:
        raise _invalid_input(
            "INVALID_INPUT",
            "Approved tool is not an approval-gated tool.",
        )

    # Effective input: a validated `edited_input` overrides the originally
    # requested input; otherwise reuse the pending part's input (`cleaned_input`,
    # already stripped of the BE-005 continuation blob by the decode above).
    agentic_continuation = checkpoint.state
    # B5: single-mode pause ledger from server_state (not tool input).
    tool_ledger = get_run_ledger_from_server_state(last_assistant.server_state)
    # FL-28: pin the paused run's mode before any settlement runs. Prefer the
    # continuation's own pin; single-mode pauses carry no continuation, so they
    # fall back to the server_state stamp.
    tool_mode = _pin_orchestration_mode(
        pinned_mode=(
            getattr(agentic_continuation, "orchestration_mode", None)
            if agentic_continuation is not None
            else None
        )
        or tool_ledger.orchestration_mode,
        requested_mode=requested_agentic_mode,
        reject_conflict=False,
    )
    effective_input: dict[str, object] = cleaned_input
    if decision.edited_input is not None:
        try:
            effective_input = validate_tool_input(tool_name, decision.edited_input)
        except ToolInputError as exc:
            raise _invalid_input("INVALID_INPUT", str(exc)) from exc
        # Re-run the safety preflight on the edited input — it is fresh
        # user-influenced content and the policy may have tightened.
        edited_text = " ".join(
            str(value) for value in effective_input.values() if isinstance(value, str)
        )
        if edited_text:
            safety_decision = check_user_turn(
                settings,
                text=edited_text,
                attachments=[],
                custom_instructions=custom_instructions,
            )
            if not safety_decision.allowed:
                await _record_moderation_blocked(
                    db, user=user, decision=safety_decision, conversation_id=conversation_id
                )
                raise _safety_blocked(safety_decision)

    # Link to the SAME user message the paused turn answered (fallback to the
    # trailing user message for legacy rows with a NULL pointer).
    user_message_id = last_assistant.responds_to_message_id
    if user_message_id is None:
        last_user = await messages_repo.get_last_user_message(db, conversation_id)
        if last_user is None:
            raise _nothing_to_resume()
        user_message_id = last_user.id

    user_row = await messages_repo.get_by_id(db, user_message_id)
    if user_row is None:
        raise _nothing_to_resume()

    # Re-validate the persisted user attachments against the served binding,
    # mirroring regenerate / continue.
    attachments = _attachment_payloads_from_parts(user_row.parts)
    if attachments and not supports_attachments:
        raise _attachments_unsupported()
    if not supports_vision and any(
        attachment.media_type == "image" for attachment in attachments
    ):
        raise _vision_unsupported()

    history = await messages_repo.load_history(db, conversation_id)
    await conversations_repo.touch_updated_at(db, conversation_id)
    await db.commit()

    label = pending.get("label")
    label_str = str(label) if isinstance(label, str) else None

    # H-006: if already settled, enforce decision match in the route (409) so
    # the client never starts an SSE stream with a contradictory instruction.
    # H-007: pending approvals defer claim/execute until the producer owns the
    # stream lifecycle.
    existing_result = find_settled_tool_result(
        last_assistant.parts, decision.tool_call_id
    )
    settled_result = None
    pending_settle = True
    authoritative_decision: str = decision.decision
    if existing_result is not None:
        try:
            outcome = await claim_and_settle_approval_outcome(
                db,
                paused_message=last_assistant,
                tool_call_id=decision.tool_call_id,
                decision=decision.decision,
                effective_input=dict(effective_input),
                label=label_str,
            )
        except ApprovalDecisionConflict as exc:
            raise _approval_decision_conflict(exc) from exc
        except ApprovalSettlementIncomplete as exc:
            raise _approval_settlement_incomplete(exc) from exc
        settled_result = outcome.result
        authoritative_decision = outcome.decision
        pending_settle = False
        # A-1: already-settled + completed continuation must not re-enter.
        if outcome.already_settled and await messages_repo.has_completed_hitl_continuation(
            db,
            conversation_id=conversation_id,
            paused_message=last_assistant,
            user_message_id=user_message_id,
        ):
            raise _approval_already_settled()
    elif str(pending.get("approvalState") or "") != "pending":
        # Claimed-without-result: fail closed via settlement (no re-execute).
        try:
            outcome = await claim_and_settle_approval_outcome(
                db,
                paused_message=last_assistant,
                tool_call_id=decision.tool_call_id,
                decision=decision.decision,
                effective_input=dict(effective_input),
                label=label_str,
            )
        except ApprovalDecisionConflict as exc:
            raise _approval_decision_conflict(exc) from exc
        except ApprovalSettlementIncomplete as exc:
            raise _approval_settlement_incomplete(exc) from exc
        settled_result = outcome.result
        authoritative_decision = outcome.decision
        pending_settle = False
        if outcome.already_settled and await messages_repo.has_completed_hitl_continuation(
            db,
            conversation_id=conversation_id,
            paused_message=last_assistant,
            user_message_id=user_message_id,
        ):
            raise _approval_already_settled()

    seed = ResumeToolSeed(
        tool_call_id=decision.tool_call_id,
        name=tool_name,
        label=label_str,
        decision=authoritative_decision,
        input=dict(effective_input),
        settled_result=settled_result,
        agentic_continuation=agentic_continuation,
        resume_user_text=(
            agentic_continuation.user_text if agentic_continuation is not None else None
        ),
        paused_message_id=last_assistant.id,
        pending_settle=pending_settle,
        prior_run_cost_usd=tool_ledger.prior_run_cost_usd,
        prior_run_usage=tool_ledger.prior_run_usage,
        prior_planner_cost_usd=tool_ledger.planner_cost_usd,
        prior_planner_usage=tool_ledger.planner_usage,
        prior_receipt=tool_ledger.run_receipt,
        orchestration_mode=tool_mode,
    )
    # Worker continuation resumes with the original user text (the orchestrator
    # continues that subagent). Aggregator continuation is not supported (O-011).
    # Non-agentic / primary HITL keeps the Tool approved/denied instruction the
    # fake provider keys on.
    if agentic_continuation is not None:
        instruction = agentic_continuation.user_text
    else:
        instruction = (
            _RESUME_APPROVE_INSTRUCTION
            if authoritative_decision == "approve"
            else _RESUME_DENY_INSTRUCTION
        )
    return user_message_id, history, instruction, [], seed


async def _prepare_edit(
    *,
    db: AsyncSession,
    conversation_id: UUID,
    edit_message_id_str: str,
    client_uuid: UUID,
    new_text: str,
    attachments: list[AttachmentPart] | None = None,
    request_fingerprint: dict[str, object] | None = None,
) -> tuple[UUID, list[ProviderChatMessage], str]:
    """Truncate at the edit target and insert a replacement user message.

    Returns `(new_user_message_id, history, user_text)` for the stream call.
    Validates that `editMessageId` parses as a UUID, exists in this
    conversation, and has `role="user"`. Truncation deletes the target row
    AND every row after it; the new user row is inserted with the request's
    `clientMessageId` + `text`.
    """
    try:
        edit_uuid = UUID(edit_message_id_str)
    except ValueError as exc:
        raise _invalid_input("INVALID_INPUT", "editMessageId must be a UUID.") from exc

    # Look up the target message and assert role / conversation membership.
    target = await messages_repo.get_by_id(db, edit_uuid)
    if target is None or target.conversation_id != conversation_id:
        raise _invalid_input(
            "INVALID_INPUT",
            "editMessageId does not reference a message in this conversation.",
        )
    if target.role != "user":
        raise _invalid_input(
            "INVALID_INPUT",
            "editMessageId must reference a user message.",
        )

    # Truncate at the target (inclusive) — drops the user message AND
    # every message that came after it.
    await messages_repo.truncate_from(
        db,
        conversation_id=conversation_id,
        message_id=edit_uuid,
    )
    # Load history BEFORE inserting the new user message — the provider
    # gets prior turns only, plus `user_text` as the current submission.
    history = await messages_repo.load_history(db, conversation_id)
    # Insert the replacement user message at the truncation point.
    try:
        new_row = await messages_repo.create_user_message(
            db=db,
            conversation_id=conversation_id,
            client_message_id=client_uuid,
            text=new_text,
            attachments=attachments,
            request_fingerprint=request_fingerprint,
        )
        # Edit-and-rerun accepts a new turn, so bump the conversation to the
        # top of the sidebar. Same session as the truncation and the replacement
        # user message. The caller commits them with the platform hold so a
        # refused hold restores the truncated history.
        await conversations_repo.touch_updated_at(db, conversation_id)
    except IntegrityError as exc:
        # An edit submission with a clientMessageId that collides with an
        # already-existing user row is an error: the FE must mint a fresh id.
        await db.rollback()
        raise _invalid_input(
            "INVALID_INPUT",
            "clientMessageId already exists in this conversation.",
        ) from exc
    return new_row.id, history, new_text


def _semantic_replay_response(frames: list[ServerSentEvent]) -> EventSourceResponse:
    """Stream one canonical semantic replay of a prior terminal. No DB writes.

    Idempotency: the projection already decided the frames
    and their order, so this only delivers them.
    """

    async def _gen() -> AsyncIterator[ServerSentEvent]:
        for frame in frames:
            yield frame
        # Yield to the event loop so the response actually streams in tests.
        await asyncio.sleep(0)

    return _eventsource_response(_gen(), media_type="text/event-stream")
