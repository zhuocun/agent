"""Stream-and-persist orchestration.

Consumes `ProviderEvent`s and:
1. Yields wire SSE events (`submitted` → `reasoning_delta*` → `reasoning_done?`
   → `answer_delta*` → `terminal | error`).
2. Persists the assistant message on terminal (status=done), on client
   disconnect or graceful shutdown (status=stopped, costConfidence=estimate),
   or on a provider or delivery failure (status=error, with the partial text).
3. Skips chat persistence when `is_temporary` is True, but still records
   usage and cost on the monthly rollup.

Cancellation: the provider iteration runs inside an `asyncio.Task`; the
generator polls `request.is_disconnected()` between yields. On disconnect:
cancel the task, flush accumulators into parts, persist with `status=stopped`,
and exit WITHOUT yielding terminal (socket is already closed).

Streaming invariant: exactly one `reasoning_done` precedes any
`answer_delta`. We track `_emitted_answer_delta` and `_emitted_reasoning_done`
to enforce this — if the provider yields an `AnswerDelta` before
`ReasoningDone` but after at least one `ReasoningDelta`, we emit
`ReasoningDone` first (defensive).

Title autogen: on the FIRST terminal of a conversation (count(role=assistant)
== 0 immediately before persistence), schedule a detached `asyncio.Task`
that calls `provider.complete(...)` on the small/fast tier and writes
`conversation.title`. Fire-and-forget — does NOT block the streaming
response. If the worker dies before the task completes, title stays "New
chat" until next turn fires the check again.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from collections.abc import AsyncGenerator, AsyncIterator, Collection
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID, uuid4

import anyio
import jsonschema
import structlog
from fastapi import Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm.util import identity_key
from sse_starlette import ServerSentEvent

from app.agentic.clarify import (
    ClarificationRecord,
    nonblank_answers,
    parse_clarification_records,
)
from app.agentic.continuation import (
    CONTINUATION_INPUT_KEY,
    put_continuation_in_server_state,
    put_error_envelope_in_server_state,
    put_run_ledger_in_server_state,
    sanitize_message_parts_for_api,
    strip_reserved_keys,
    usage_from_wire,
)
from app.agentic.orchestrator import run_orchestrator, run_single
from app.agentic.retry import is_retryable_provider_error
from app.config import get_settings
from app.db.models import AnalyticsEvent, Conversation, Message, User
from app.db.repositories import analytics as analytics_repo
from app.db.repositories import conversations as conversations_repo
from app.db.repositories import memory_facts as memory_facts_repo
from app.db.repositories import messages as messages_repo
from app.db.repositories import streams as streams_repo
from app.db.repositories import usage as usage_repo
from app.errors import AppError, ErrorEnvelope
from app.messages.continue_in_place import (
    added_cost_usd,
    call_was_billed,
    clear_in_flight_continue,
    continue_base,
    finish_continue_attempt,
    merge_continue_attribution,
    merge_continue_parts,
)
from app.prompt_assembly import build_system_prefix, build_user_turn
from app.providers.factory import build_provider
from app.providers.models import internal_effort, unavailable_envelope
from app.providers.pricing import build_attribution, compute_cost_breakdown
from app.providers.protocol import (
    AnswerDelta,
    AttachmentPayload,
    AwaitingApproval,
    ChatMessage,
    Provider,
    ProviderEvent,
    ReasoningDelta,
    ReasoningDone,
    ResponseFormat,
    RunCost,
    Sources,
    StatusUpdate,
    SubagentDone,
    SubagentStarted,
    ToolCall,
    ToolDefinition,
    ToolResult,
    UsageUpdate,
)
from app.providers.tiers import (
    TierBinding,
    deep_research_allowed_for_caller,
    get_binding,
)
from app.runtime.answer_policy import (
    EMPTY_REPLY_FALLBACK,
    empty_reply_retry_nudge,
    main_answer_is_empty,
)
from app.runtime.bounds import RunBounds
from app.runtime.context import RuntimeContext, ServedRoute
from app.runtime.run_receipt import RunReceipt
from app.schemas.common import ModelTierId, SubstitutionReasonCode
from app.schemas.conversation import ToolApprovalDecision
from app.schemas.message import (
    ModelAttribution,
    ReasoningPart,
    SourcesPart,
    StatusPart,
    SubagentPart,
    TextPart,
)
from app.schemas.stream_events import (
    AnswerDeltaEvent,
    ReasoningDeltaEvent,
    ReasoningDoneEvent,
    RunCostEvent,
    SourcesEvent,
    StatusEvent,
    SubagentDoneEvent,
    SubagentStartedEvent,
    SubmittedEvent,
    TerminalEvent,
    ToolCallEvent,
    ToolResultEvent,
)
from app.search.call_budget import budget_for_answer, paid_search_calls_from_parts
from app.streaming.empty_reply_retry import run_chat_with_empty_retry
from app.streaming.replay_registry import ReplayLogBuffer
from app.streaming.sse import (
    encode_answer_delta,
    encode_error,
    encode_reasoning_delta,
    encode_reasoning_done,
    encode_run_cost,
    encode_sources,
    encode_status,
    encode_subagent_done,
    encode_subagent_started,
    encode_submitted,
    encode_terminal,
    encode_tool_call,
    encode_tool_result,
)
from app.streaming.stop_registry import is_stop_requested_async
from app.streaming.turn_lifecycle import TurnLifecycle
from app.streaming.turn_money import TurnMoney, price_provider_call
from app.streaming.turn_reducer import (
    ScopeState,
    TurnReducer,
    TurnState,
    mark_unfinished_scopes_stopped,
    tool_call_part,
    tool_result_part,
)
from app.tools.agent_loop import MakeStream, run_agent_loop, tool_feedback_to_history
from app.tools.approval_settlement import (
    ApprovalDecisionConflict,
    ApprovalSettlementIncomplete,
    claim_and_settle_approval_outcome,
)
from app.tools.builtin import advertised_tool_specs, execute_tool
from app.tools.protocol import ToolCallRequest

log = logging.getLogger(__name__)
_struct_log = structlog.get_logger(__name__)


def _identity_map_attempt_status(
    session: AsyncSession, message_id: UUID
) -> str | None:
    """Status of this attempt if it is already in the identity map.

    Reads the in-memory value only. A missing object, or one whose status is
    still null, means the request transaction must roll back.
    """
    attempt = session.identity_map.get(identity_key(Message, message_id))
    if not isinstance(attempt, Message):
        return None
    # In-memory only. An expired attribute is absent here; do not lazy-load.
    value = attempt.__dict__.get("status")
    if isinstance(value, str):
        return value
    return None


async def _uncommitted_analytics_payloads(
    session: AsyncSession,
    session_factory: async_sessionmaker[AsyncSession],
) -> list[dict[str, Any]]:
    """Copy analytics inserts that this transaction flushed but did not commit.

    ``flush`` drops the object from ``session.new``, and nothing else keeps
    the instance, so the identity map can already have released it. ``record``
    stashes the id on the session. A second connection does not see an
    uncommitted insert, which is how those ids are chosen.
    """
    raw_ids = session.info.get("uncommitted_analytics_ids") or []
    ids = [event_id for event_id in raw_ids if event_id is not None]
    if not ids:
        return []
    async with session_factory() as other:
        committed = set(
            (
                await other.execute(
                    select(AnalyticsEvent.id).where(AnalyticsEvent.id.in_(ids))
                )
            )
            .scalars()
            .all()
        )
    payloads: list[dict[str, Any]] = []
    for event_id in ids:
        if event_id in committed:
            continue
        obj = await session.get(AnalyticsEvent, event_id)
        if obj is None:
            continue
        properties = obj.properties
        payloads.append(
            {
                "id": obj.id,
                "user_id": obj.user_id,
                "event_type": obj.event_type,
                "properties": dict(properties) if isinstance(properties, dict) else {},
                "created_at": obj.created_at,
            }
        )
    return payloads


async def _restore_unfinished_continue_target(
    session_factory: async_sessionmaker[AsyncSession],
    message_id: UUID,
    client_message_id: UUID,
) -> None:
    """Put the stopped answer back if Continue never finished writing it."""
    async with session_factory() as session:
        row = await messages_repo.get_by_id(session, message_id)
        if row is None:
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


async def discard_unfilled_assistant_attempt(
    session_factory: async_sessionmaker[AsyncSession],
    message_id: UUID | None,
    *,
    request_session: AsyncSession | None = None,
    preserve_telemetry: bool = False,
) -> None:
    """Drop a regenerate or continue claim that never left status null.

    Uses a fresh session. The request session may be poisoned, and on SQLite
    it can hold a read transaction that blocks this delete until it commits
    or rolls back. Commit that session only when this attempt has a non-null
    status, read from the identity map or, if that instance is gone, from
    the request transaction so a flushed ``done``, ``stopped``, ``error``, or
    ``awaiting_approval`` stays visible to the fresh delete. Otherwise roll
    it back. Rollback releases the read lock, leaves the history commit in
    place, and drops flushed analytics plus an uncommitted
    compaction charge. A row already updated to one of those statuses is left
    in place. The stopped partial a continue was extending is a different row
    and is not touched.

    ``preserve_telemetry`` is only for the swallowed provider-error path,
    which returns normally so ``get_db`` would have committed the flushed
    analytics. Those rows are rewritten on the fresh session. The request
    transaction is not committed to keep them.
    """
    if message_id is None:
        return
    telemetry: list[dict[str, Any]] = []
    if request_session is not None:
        try:
            status = _identity_map_attempt_status(request_session, message_id)
            if status is None:
                # Flush drops the strong ref. A later cancel can expunge the
                # instance before commit, so the map miss is not proof the
                # row is still null. This read sees the flushed status.
                loaded = await messages_repo.get_by_id(request_session, message_id)
                if (
                    loaded is not None
                    and loaded.role == "assistant"
                    and isinstance(loaded.status, str)
                ):
                    status = loaded.status
            if status is not None:
                await request_session.commit()
            else:
                if preserve_telemetry:
                    telemetry = await _uncommitted_analytics_payloads(
                        request_session,
                        session_factory,
                    )
                await request_session.rollback()
        except Exception as exc:
            log.warning(
                "assistant.unfilled_attempt_request_commit_failed",
                exc_info=exc,
            )
            telemetry = []
            with contextlib.suppress(Exception):
                await request_session.rollback()
    try:
        async with session_factory() as fresh:
            for payload in telemetry:
                fresh.add(AnalyticsEvent(**payload))
            await messages_repo.delete_assistant_if_status_null(
                fresh,
                message_id=message_id,
            )
            await fresh.commit()
    except Exception as exc:
        log.warning("assistant.unfilled_attempt_discard_failed", exc_info=exc)


# Detached background tasks (title autogen). `asyncio.create_task` only holds
# a weak reference to the returned Task; without a strong ref the task can
# be garbage-collected mid-flight under some event-loop policies. Keep a
# module-level strong-ref set and discard each entry in the done callback.
_BG_TASKS: set[asyncio.Task[None]] = set()

# Detached resumable-stream PRODUCER tasks (flag ON only). Held strongly here so
# they survive the POST request that spawned them (the producer outlives its
# originating connection — that is the whole point) and so the app lifespan can
# cancel any still-running producer on shutdown. Each entry discards itself in a
# done callback. See `run_detached_producer` + `cancel_all_producers`.
_PRODUCER_TASKS: set[asyncio.Task[None]] = set()


class _NeverDisconnectedRequest:
    """A stand-in `Request` whose socket never reports disconnected.

    The detached producer (flag ON) must NOT be torn down by the originating
    client closing its HTTP connection — that is the resumable-stream semantics
    inversion. `stream_and_persist` polls `request.is_disconnected()` to detect
    a stop; by handing it this stub, the ONLY live cancel paths left are the
    dedicated stop endpoint (via `stop_registry`, which the handler also polls)
    and natural completion. Disconnect of the POST/reconnect subscriber simply
    stops that subscriber tailing; the producer keeps running.
    """

    async def is_disconnected(self) -> bool:
        return False


# Inline (non-resumable) turn DRIVER tasks. See `stream_inline_turn`: each one
# runs `stream_and_persist` outside the SSE response's cancel scope so a client
# disconnect reaches it as a stop poll instead of a cancellation. Held strongly
# for the same GC reason as `_BG_TASKS`, and cancelled on app shutdown.
_INLINE_TURN_TASKS: set[asyncio.Task[None]] = set()

# How long the SSE body waits, after its client went away, for the driver to
# persist the stopped partial and release the stream row. The driver polls the
# disconnect signal every ~0.1 s, so this is a ceiling, not a typical wait.
_INLINE_STOP_GRACE_SECONDS = 15.0
# After that grace the driver is cancelled; this bounds its hard-cancel cleanup.
_INLINE_CANCEL_GRACE_SECONDS = 2.0


class _SignalledDisconnectRequest:
    """A `Request` stand-in that also reports disconnected once `signal` is set.

    `stream_inline_turn` sets the signal the moment the SSE body stops
    consuming (client disconnect, or the Stop button aborting the fetch), so the
    handler's own poll takes the persist-`stopped` branch without depending on
    the transport still answering `receive()`.
    """

    def __init__(self, request: Request, signal: asyncio.Event) -> None:
        self._request = request
        self._signal = signal

    async def is_disconnected(self) -> bool:
        if self._signal.is_set():
            return True
        return await self._request.is_disconnected()


async def cancel_all_producers() -> None:
    """Cancel every in-flight detached producer and inline turn driver.

    Called on app shutdown.

    Mirrors the lifespan's handling of other detached tasks: a clean cancel so a
    producer doesn't leak past process shutdown. A hard crash (SIGKILL / OOM)
    still bypasses this, leaving the durable `stream` row `active` — that gap is
    the orphan-reaper's job (the same gap the non-resumable path has today).
    """
    tasks = [*_PRODUCER_TASKS, *_INLINE_TURN_TASKS]
    for task in tasks:
        task.cancel()
    for task in tasks:
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await task


@dataclass
class ResumeToolSeed:
    """Resolved instruction for resuming a turn paused on an approval-gated tool.

    Built by the route's `_prepare_resume_tool` AFTER it re-validated server-side
    that the tool exists, genuinely needs approval, and any `edited_input` is
    allowlisted (the approval gate is the trust boundary — the client decision is
    never trusted on its own). The handler turns this into the seeded
    `tool_result` it emits BEFORE running the post-approval provider pass:

    - ``decision == "approve"`` → execute the tool (timeout-wrapped) and emit a
      ``ToolResult(approval_state="approved")``.
    - ``decision == "deny"`` → synthesize a cancelled/rejected ``ToolResult``
      WITHOUT executing (the side effect must not happen on a denial).

    BE-007: when ``settled_result`` is set the route already claimed/settled the
    side effect on the paused row — the handler must emit that result and must
    NOT re-execute.

    BE-005: ``agentic_continuation`` resumes a paused worker in place
    (no re-plan) when present. Aggregator continuation is not supported
    (O-011); aggregators run without gated tools.
    """

    tool_call_id: str
    name: str
    label: str | None
    decision: str
    input: dict[str, Any] | None
    # Plan-approval resume (agentic, T6): True when this seed resumes an
    # orchestration PLAN approval (the pseudo `agentic_plan_approval` tool)
    # rather than a real registry tool. The handler then re-runs the
    # orchestrator with `plan_approved=(decision == "approve")` instead of
    # emitting a seeded `tool_result`.
    is_plan: bool = False
    # Immutable sub-questions from the paused plan tool input (BE-039). Only set
    # when ``is_plan`` and the pending part carried a ``plan`` list.
    approved_plan: tuple[str, ...] | None = None
    # Clarify-before-plan resume (plan 02): True when this seed resumes an
    # `agentic_plan_clarify` pause. Handler re-runs orchestrator with
    # `clarify_answered` / full Q&A records instead of a seeded tool_result.
    is_clarify: bool = False
    # Bound question/answer pairs (C-002). Prefer this over answer-only tuples so
    # question text reaches planner / workers / continuation / plan-approval.
    clarify_records: tuple[ClarificationRecord, ...] | None = None
    # Legacy answer-only list kept for callers that only need non-blank texts;
    # when ``clarify_records`` is set, answers are derived from it.
    clarify_answers: tuple[str, ...] | None = None
    # BE-007: pre-settled execution result (claim happened in the producer after
    # SSE ownership — see stream_and_persist settlement block).
    settled_result: Any | None = None
    # BE-005: fan-out continuation for worker tool HITL (O-011: aggregator
    # continuation is not supported).
    agentic_continuation: Any | None = None
    # Original user text for agentic continuation resume (not the Tool approved: stub).
    resume_user_text: str | None = None
    # H-007: deferred claim/settle inputs — executed inside the stream producer
    # after EventSourceResponse owns cancellation / stream lifecycle.
    paused_message_id: UUID | None = None
    pending_settle: bool = False
    # B4: plan-approval pause ledger (from Message.server_state, not tool input).
    prior_planner_cost_usd: float = 0.0
    prior_planner_usage: UsageUpdate | None = None
    # B5: single-mode pause ledger (from Message.server_state).
    prior_run_cost_usd: float = 0.0
    prior_run_usage: UsageUpdate | None = None
    # AC-02: the paused row's boundary receipt. Preferred over the two scalar
    # seeds above — it is the exact total already billed, not a reconstruction.
    prior_receipt: RunReceipt | None = None
    # FL-28: orchestration mode the pause was taken in, for EVERY pause shape
    # (plan approval / clarify / single / worker continuation). The route pins
    # this instead of honouring a client-chosen `agenticMode`, which would
    # consume the approval and then discard the approved work.
    orchestration_mode: Literal["single", "deep_research"] | None = None


# The scope accumulator moved to `turn_reducer` with the fold that owns it.
# `tests/test_agentic_batch_c` sits outside this packet's allowlist and still
# constructs it by the old name, so the name stays reachable from here.
_SubagentAccumulator = ScopeState


def mark_unfinished_subagents_stopped(subagents: dict[str, ScopeState]) -> None:
    """Rewrite in-flight subagent outcomes to ``stopped`` on stop/disconnect."""
    mark_unfinished_scopes_stopped(subagents)


def mark_unfinished_subagents_paused(subagents: dict[str, ScopeState]) -> None:
    """Mark non-terminal accumulators on HITL pause (B15).

    Uses ``stopped`` (already in ``SubagentOutcome`` / FE) rather than a new
    literal: unknown wire values fall through to a green check on the FE today.
    ``stopped`` renders as a non-success cancelled state.
    """
    mark_unfinished_scopes_stopped(subagents)


def tool_results_from_message_parts(
    parts: list[dict[str, Any]] | None,
    *,
    exclude_tool_call_ids: Collection[str] | None = None,
) -> list[ToolResult]:
    """Collect durable ``tool_result`` parts for single-mode resume seeding (B7).

    Mirrors worker continuation seeding from ``tool_transcript``: already-executed
    same-round results must be fed back as ``initial_tool_results`` alongside the
    settled gated approval result.
    """
    if not parts:
        return []
    exclude = set(exclude_tool_call_ids or ())
    out: list[ToolResult] = []
    for part in parts:
        if not isinstance(part, dict) or part.get("type") != "tool_result":
            continue
        call_id = str(part.get("toolCallId") or part.get("tool_call_id") or "")
        if not call_id or call_id in exclude:
            continue
        status_raw = part.get("status")
        status: Literal[
            "running", "succeeded", "failed", "cancelled", "awaiting_approval"
        ] = (
            status_raw
            if status_raw
            in ("running", "succeeded", "failed", "cancelled", "awaiting_approval")
            else "succeeded"
        )
        approval_raw = part.get("approvalState") or part.get("approval_state")
        approval_state: Literal[
            "not_required", "pending", "approved", "rejected"
        ] = (
            approval_raw
            if approval_raw in ("not_required", "pending", "approved", "rejected")
            else "not_required"
        )
        out.append(
            ToolResult(
                tool_call_id=call_id,
                name=str(part.get("name") or ""),
                label=str(part["label"]) if isinstance(part.get("label"), str) else None,
                status=status,
                approval_state=approval_state,
                summary=(
                    str(part["summary"]) if isinstance(part.get("summary"), str) else None
                ),
                output=dict(part.get("output") or {})
                if isinstance(part.get("output"), dict)
                else {},
                error=str(part["error"]) if isinstance(part.get("error"), str) else None,
            )
        )
    return out


# Bound the provider→consumer queue so a slow SSE client cannot buffer an
# unbounded number of deltas in process memory (B23). ``put`` applies
# backpressure; 256 ≈ a few seconds of high-frequency token deltas.
_PROVIDER_QUEUE_MAXSIZE = 256

# Heartbeat ``stream.updated_at`` well below the reaper TTL (default 900s) so
# long agentic runs are not mistaken for crash orphans (B10).
_STREAM_HEARTBEAT_INTERVAL_S = 60.0


@dataclass(frozen=True)
class _PumpError:
    """Carries a provider exception from the pump task to the consumer.

    The pump drains the provider iterator on its own task; if the iterator
    raises mid-stream we must surface that to the consumer loop rather than
    swallow it. Enqueuing this sentinel lets the consumer re-raise the
    original exception so the top-level handler emits an `error` frame and
    persists the partial answer as `status=error`.
    """

    exc: BaseException


# Provider error codes that are safe to retry on a fallback route: a rate limit
# or a transient upstream failure. These mirror the typed `AppError`s the real
# provider adapters raise (`openai.py` / `anthropic.py` `_map_sdk_error`).
_RETRYABLE_CODES = {"RATE_LIMITED", "PROVIDER_UPSTREAM"}


def _is_retryable(exc: BaseException) -> bool:
    """Whether a provider exception qualifies for a fallback-route retry."""
    return is_retryable_provider_error(exc)


# Prompt used for title autogen. Kept short — the small/fast tier sees the
# user's first turn plus this instruction and returns a 4-6 word title.
# Phrased as the user side of a single turn (no system prompt seam in our
# Protocol) so the provider treats it as a normal completion.
_TITLE_AUTOGEN_PROMPT = (
    "Summarize the following user message as a concise 4-6 word title. "
    "Return ONLY the title — no quotes, no punctuation at the end, no "
    "explanation.\n\nMessage: "
)

def _apply_structured_output(
    attribution: ModelAttribution,
    *,
    response_format: ResponseFormat | None,
    answer_text: str,
) -> None:
    """Surface structured-output (JSON mode) validation on the attribution.

    The "schema validation at the boundary" step. No-op when `response_format`
    is None. Otherwise it records the requested `output_format` and computes
    `output_valid` from the accumulated answer text:

    - `json.loads(answer_text)` must succeed (any json mode). A parse failure ⇒
      `output_valid=False`.
    - For `json_schema` with a schema present, the parsed value is additionally
      validated with `jsonschema.validate`; a `ValidationError`/`SchemaError` ⇒
      `output_valid=False`.

    Invalid output NEVER hard-fails the turn — the raw text is preserved and the
    status stays `done`; only `output_valid` reflects the failure. Mutates
    `attribution` in place (additive fields kept at the END of the model). Shared
    by the inline and detached-producer paths so they can't drift.
    """
    if response_format is None:
        return
    attribution.output_format = response_format.type
    try:
        instance = json.loads(answer_text)
    except (ValueError, TypeError):
        attribution.output_valid = False
        return
    if response_format.type == "json_schema" and response_format.schema is not None:
        try:
            jsonschema.validate(instance, response_format.schema)
        except (jsonschema.ValidationError, jsonschema.SchemaError):
            attribution.output_valid = False
            return
    attribution.output_valid = True


async def _autogen_title(
    *,
    conversation_id: UUID,
    user_text: str,
    session_factory: async_sessionmaker[AsyncSession],
    provider_id: str,
    api_key: str | None,
) -> None:
    """Detached task: call the fast tier, write `conversation.title`.

    Owns its own session (the request scope is already closed by the time
    this runs). The session factory is passed in by the caller so tests can
    point the task at the per-test SQLite file rather than the process-wide
    factory (which is built lazily from env DATABASE_URL — wrong in tests).

    Swallows all exceptions — title autogen is best-effort and must never
    propagate into the streaming response or leak as an unhandled task
    exception.
    """
    try:
        settings = get_settings()
        binding = get_binding("fast", settings=settings, provider_id=provider_id)
        if binding is None:
            # Registry misconfigured — log and bail. Title stays "New chat".
            log.warning("autogen_title.no_fast_binding", extra={"provider_id": provider_id})
            return
        provider = build_provider(settings, provider_id=provider_id, api_key=api_key)
        title_result = await provider.complete(
            model_id=binding.model_id,
            history=[],
            user_text=_TITLE_AUTOGEN_PROMPT + user_text,
            api_key=api_key,
        )
        # Strip surrounding whitespace/quotes/trailing period defensively —
        # providers sometimes ignore "no quotes" instructions.
        cleaned = title_result.text.strip().strip('"').strip("'").rstrip(".")
        if not cleaned:
            log.warning("autogen_title.empty_response")
            return
        # Cap at a sane length so a runaway model can't blow out the column.
        cleaned = cleaned[:120]
        async with session_factory() as session:
            row = await session.get(Conversation, conversation_id)
            # A title the user set, including one set while this task ran,
            # must stay. Autogen writes only the default "New chat".
            if row is None or row.title != "New chat":
                return
            await conversations_repo.update_title(
                session,
                conversation_id=conversation_id,
                title=cleaned,
            )
            await session.commit()
    except Exception as exc:
        log.warning("autogen_title.failed", exc_info=exc)


# Memory auto-extraction. After a turn completes we ask the model to pull
# a handful of durable, personal facts out of the exchange and append them to
# the user's ledger. Bounded hard: at most `_MEMORY_EXTRACT_MAX` facts per turn,
# and never beyond `_MEMORY_FACTS_PER_USER_CAP` total per user, so an automated
# pipeline can't grow the ledger without limit.
_MEMORY_EXTRACT_MAX = 3
_MEMORY_FACTS_PER_USER_CAP = 200
# Bound a single extracted fact's length to the schema's content cap so a
# runaway model can't store an unbounded blob.
_MEMORY_FACT_MAX_CHARS = 2000
_MEMORY_EXTRACTION_PROMPT = (
    "From the conversation turn below, extract 0 to 3 DURABLE facts about the "
    "user worth remembering long-term (stable preferences, identity, ongoing "
    "projects, constraints). Ignore one-off task details, questions, and "
    "anything not about the user. Respond ONLY with a JSON array of short "
    "strings (e.g. [\"Prefers metric units\"]). Return [] if there is nothing "
    "durable.\n\n"
)


def _parse_extracted_facts(raw: str) -> list[str]:
    """Parse the model's extraction reply into a bounded list of fact strings.

    Tolerant: accepts a JSON array of strings (the requested shape) and falls
    back to newline-delimited lines (stripping list bullets) when the reply
    isn't valid JSON. Drops blanks, trims to the content cap, dedupes, and caps
    the count at `_MEMORY_EXTRACT_MAX`. Returns `[]` for unusable input so the
    caller simply stores nothing.
    """
    text = (raw or "").strip()
    if not text:
        return []
    candidates: list[str] = []
    try:
        parsed = json.loads(text)
    except (ValueError, TypeError):
        parsed = None
    if isinstance(parsed, list):
        candidates = [str(item) for item in parsed if isinstance(item, str | int | float)]
    else:
        # Fallback: treat each non-empty line as a fact, stripping common
        # bullet/markdown prefixes the model may have emitted despite the ask.
        for line in text.splitlines():
            cleaned_line = line.strip().lstrip("-*0123456789.) ").strip()
            if cleaned_line:
                candidates.append(cleaned_line)

    out: list[str] = []
    seen: set[str] = set()
    for candidate in candidates:
        fact = candidate.strip()[:_MEMORY_FACT_MAX_CHARS].strip()
        if not fact or fact.lower() in seen:
            continue
        seen.add(fact.lower())
        out.append(fact)
        if len(out) >= _MEMORY_EXTRACT_MAX:
            break
    return out


async def _extract_memory_facts(
    *,
    provider: Provider,
    model_id: str,
    api_key: str | None,
    conversation_id: UUID,
    user_id: UUID,
    user_text: str,
    answer_text: str,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Detached task: pull durable facts from a completed turn into the ledger.

    Best-effort and fire-and-forget (mirrors `_autogen_title`): owns its own
    session, swallows every exception so it can never propagate into the
    streaming response, and is bounded by the per-turn and per-user caps. Only
    invoked when memory is enabled and the turn is non-temporary (the caller
    gates this).
    """
    try:
        transcript = f"User: {user_text}\nAssistant: {answer_text}".strip()
        if not transcript:
            return
        reply_result = await provider.complete(
            model_id=model_id,
            history=[],
            user_text=_MEMORY_EXTRACTION_PROMPT + transcript,
            api_key=api_key,
        )
        facts = _parse_extracted_facts(reply_result.text)
        if not facts:
            return
        async with session_factory() as session:
            existing = await memory_facts_repo.count_for_user(session, user_id)
            room = _MEMORY_FACTS_PER_USER_CAP - existing
            if room <= 0:
                return
            inserted = 0
            for fact in facts[:room]:
                await memory_facts_repo.add(
                    session,
                    user_id=user_id,
                    content=fact,
                    source="conversation",
                    source_conversation_id=conversation_id,
                )
                inserted += 1
            if inserted:
                await session.commit()
    except Exception as exc:
        log.warning("memory_extraction.failed", exc_info=exc)


async def stream_and_persist(
    *,
    request: Request,
    db: AsyncSession,
    runtime: RuntimeContext | None = None,
    lifecycle: TurnLifecycle | None = None,
    provider: Provider,
    binding: TierBinding,
    requested_tier_id: ModelTierId,
    conversation_id: UUID | None,
    user_message_id: UUID,
    user_text: str,
    history: list[ChatMessage],
    is_temporary: bool,
    is_initial: bool = True,
    retrying_failed_turn: bool = False,
    user_id: UUID | None = None,
    api_key: str | None = None,
    provider_id: str | None = None,
    stream_id: UUID | None = None,
    router_substitution: SubstitutionReasonCode | None = None,
    web_search: bool = False,
    response_format: ResponseFormat | None = None,
    attachments: list[AttachmentPayload] | None = None,
    custom_instructions: str | None = None,
    memory_facts: list[str] | None = None,
    memory_fact_ids: list[str] | None = None,
    memory_enabled: bool = False,
    reasoning_effort_override: str | None = None,
    thinking_override: bool | None = None,
    internal_reasoning_effort_override: str | None = None,
    internal_thinking_override: bool | None = None,
    monthly_quota_usd_override: float | None = None,
    fallback_binding: TierBinding | None = None,
    fallback_provider_id: str | None = None,
    fallback_api_key: str | None = None,
    fallback_substitution: SubstitutionReasonCode | None = None,
    tool_approval: ToolApprovalDecision | None = None,
    resume_seed: ResumeToolSeed | None = None,
    agentic_mode: Literal["single", "deep_research"] | None = None,
    budget_headroom_usd: float | None = None,
    requested_agentic_mode: Literal["single", "deep_research"] | None = None,
    agentic_coercion_reason: Literal["entitlement"] | None = None,
    precreated_assistant_id: UUID | None = None,
    continue_target_id: UUID | None = None,
    continue_client_message_id: UUID | None = None,
    continue_fingerprint: dict[str, Any] | None = None,
) -> AsyncGenerator[ServerSentEvent, None]:
    """Drive the provider, persist, yield wire SSE events.

    `conversation_id` is None for temporary chats — persistence is skipped.
    The caller MUST have already persisted the user message (or generated a
    synthetic id for temporary chats) before invoking this.

    `is_initial=True` means this is a fresh user send (not a regen, not an
    edit). Title autogen fires when `count_assistant_messages == 0` and either
    this is a fresh send or `retrying_failed_turn` is true. A regen of a
    previously successful first answer stays gated off so a user-renamed title
    is not overwritten. Autogen itself writes only while the title is still
    "New chat". Defaults keep single-call sites behaving as fresh sends.

    `user_id` + `api_key` (both M3):
    - `user_id` is the caller; required for usage_rollup increments. Temporary
      chats still increment the rollup and skip message persistence.
    - `api_key` is the resolved BYOK key for this turn (None means platform
      default). Passed through to `provider.stream(...)`. The `is_byok` flag
      on the rollup row is derived from `api_key is not None`.

    `router_substitution` (auto-routing): a substitution reason decided BEFORE
    the provider call — set by the route when the `auto` tier routed to a
    cheaper-than-baseline concrete tier (`auto_downgrade`). It seeds the
    attribution's substitution so an auto downgrade is surfaced honestly. The
    PROVIDER's own substitution (a real fallback emitted on the `Complete`
    event) takes PRECEDENCE: a provider fallback ON TOP of an auto route
    describes a more urgent, accurate served-vs-requested delta, so it wins and
    overwrites the router-side seed (it carries the actual served model label).
    When neither side substitutes, no `substitution` is emitted.

    `reasoning_effort_override` / `thinking_override` (Feature 1): per-turn
    overrides of the binding's `reasoning_effort` / `thinking` defaults. When
    non-None they REPLACE the binding default for that hint at the provider call;
    when None the binding default is used unchanged. Providers ignore hints they
    don't support, so this is always safe.

    `monthly_quota_usd_override` (Feature 3): the effective monthly quota (min of
    the operator cap and the user's own cap) used for the credit-debit math at
    the `increment_for_period(...)` calls. None falls back to the operator
    `USAGE_BUDGET_USD` so existing callers are unchanged.

    `fallback_*` (Phase 2 provider fallback): an alternate route to retry ONCE
    when the primary provider raises a retryable error BEFORE emitting any token.
    The route owns ALL selection policy and passes a fully-resolved
    `(fallback_binding, fallback_provider_id, fallback_api_key)` plus a
    `fallback_substitution` reason code; the handler stays dumb. When
    `fallback_binding` is None (the default / no alternate) the error surfaces as
    today.

    `tool_approval` / `resume_seed` (HITL tool calling): present only on a resume
    POST that applies an approve/deny decision to a turn previously paused in
    `awaiting_approval`. When `resume_seed` is set the handler emits the seeded
    `tool_result` (executing the approved tool, or synthesizing a cancelled
    result on deny) BEFORE the post-approval provider pass. The agent loop only
    wraps the provider when `settings.tools_enabled`; otherwise the provider
    stream is consumed directly and this whole feature is inert (the flag-off
    path is byte-for-byte unchanged).

    `runtime` (AC-04) is the immutable database context for this turn's
    lifecycle work. It is derived from `db` when the caller does not supply one,
    so every session opened outside the request scope — heartbeat, reservation
    release, fresh-session stop/error persistence, detached post-turn tasks —
    lands on the SAME engine the request session is bound to. Nothing in this
    function may reach for the process-wide session factory.

    `lifecycle` (AC-11) is the turn's outcome latch and cleanup owner. The
    detached producer builds it BEFORE creating this generator and passes that
    exact instance in, so a `buffer.append()` failure at the sink reaches the
    same object that owns this generator's registered work, reservation and stop
    signal. When no lifecycle is supplied (the inline path) one is built here;
    either way this generator only registers work, reports durable commits, and
    closes it — it never selects a second outcome.
    """
    # The route the request asked for. A provider fallback rebinds `binding`.
    primary_binding = binding
    # AC-04: one context per turn, derived once, before any lifecycle work.
    turn_runtime = runtime if runtime is not None else RuntimeContext.from_session(db)
    # AC-11: one lifecycle per turn, shared with the sink when there is one.
    turn_lifecycle = lifecycle or TurnLifecycle(
        runtime=turn_runtime, stream_id=stream_id, user_id=user_id
    )

    async def _drop_unfilled_attempt(*, preserve_telemetry: bool = False) -> None:
        await discard_unfilled_assistant_attempt(
            turn_runtime.session_factory,
            precreated_assistant_id,
            request_session=db,
            preserve_telemetry=preserve_telemetry,
        )
        if continue_target_id is not None and continue_client_message_id is not None:
            await _restore_unfinished_continue_target(
                turn_runtime.session_factory,
                continue_target_id,
                continue_client_message_id,
            )

    # Filled once persist helpers exist. Early `submitted` delivery can fail
    # before those helpers are defined, so the interrupt path looks this up
    # at call time.
    _boundary_commit: dict[str, Any] = {}

    async def _commit_empty_boundary(
        *,
        status: Literal["stopped", "error"],
        envelope: ErrorEnvelope | None = None,
    ) -> None:
        """Persist a failed or interrupted turn that produced no output yet."""
        if turn_lifecycle.committed:
            return
        if is_temporary or conversation_id is None:
            if is_temporary and user_id is not None:
                empty_breakdown = compute_cost_breakdown(
                    usage=UsageUpdate(),
                    binding=binding,
                    image_count=0,
                )
                async with turn_runtime.session_factory() as fresh_db:
                    await usage_repo.increment_for_period(
                        fresh_db,
                        user_id=user_id,
                        cost_usd_delta=empty_breakdown.subtotal_usd,
                        is_byok=api_key is not None,
                        monthly_quota_usd=(
                            monthly_quota_usd_override
                            if monthly_quota_usd_override is not None
                            else get_settings().usage_budget_usd
                        ),
                        reference_type="temporary_turn",
                        reference_id=str(user_message_id),
                    )
                    await fresh_db.commit()
            turn_lifecycle.record_commit(status)
            return
        breakdown = compute_cost_breakdown(
            usage=UsageUpdate(),
            binding=binding,
            image_count=0,
        )
        attribution = build_attribution(
            requested_tier_id=requested_tier_id,
            binding=binding,
            breakdown=breakdown,
            cost_confidence="estimate",
            is_byok=api_key is not None,
        )
        try:
            await db.commit()
        except Exception as commit_exc:
            log.warning("stream.boundary_request_commit_failed", exc_info=commit_exc)
        assistant_id: UUID | None = None
        async with turn_runtime.session_factory() as fresh_db:
            existing = None
            if continue_target_id is not None:
                claimed = await messages_repo.get_by_id(
                    fresh_db, continue_target_id
                )
                if claimed is not None and continue_base(claimed.server_state) is None:
                    existing = claimed
            elif precreated_assistant_id is not None:
                claimed = await messages_repo.get_by_id(
                    fresh_db, precreated_assistant_id
                )
                if claimed is not None and claimed.status is not None:
                    existing = claimed
            elif stream_id is not None:
                current_stream = await streams_repo.get_by_id(
                    fresh_db, stream_id=stream_id
                )
                if current_stream is not None and current_stream.message_id is not None:
                    linked = await messages_repo.get_by_id(
                        fresh_db, current_stream.message_id
                    )
                    if linked is not None and linked.status is not None:
                        existing = linked
            if existing is not None:
                assistant_id = existing.id
            else:
                server_state = (
                    put_error_envelope_in_server_state(None, envelope)
                    if envelope is not None
                    else None
                )
                attribution_payload = attribution.model_dump(
                    by_alias=True, exclude_none=True
                )
                row: Message | None = None
                persist_status = status
                persist_parts: list[dict[str, Any]] = []
                persist_cost = breakdown.subtotal_usd
                persist_attribution = attribution_payload
                persist_server_state = server_state
                write_id = precreated_assistant_id
                if continue_target_id is not None:
                    target = await messages_repo.get_by_id(
                        fresh_db, continue_target_id
                    )
                    base = (
                        continue_base(target.server_state)
                        if target is not None
                        else None
                    )
                    if target is not None and base is not None:
                        persist_parts = merge_continue_parts(base.get("parts"), [])
                        billed = call_was_billed(
                            attribution_payload, breakdown.subtotal_usd
                        )
                        persist_cost = added_cost_usd(
                            base.get("costUsd"),
                            breakdown.subtotal_usd if billed else 0.0,
                        )
                        persist_attribution = merge_continue_attribution(
                            base.get("attribution"),
                            attribution_payload,
                            total_cost=persist_cost,
                            call_cost=breakdown.subtotal_usd,
                        )
                        persist_status = "stopped"
                        persist_server_state = finish_continue_attempt(
                            dict(target.server_state)
                            if isinstance(target.server_state, dict)
                            else None,
                            client_message_id=continue_client_message_id
                            or target.id,
                            fingerprint=continue_fingerprint,
                            status="stopped",
                            replay_parts=[],
                            replay_attribution=attribution_payload,
                        )
                        write_id = continue_target_id
                if write_id is not None:
                    row = await messages_repo.update_assistant_message(
                        fresh_db,
                        message_id=write_id,
                        parts=persist_parts,
                        status=persist_status,
                        attribution=persist_attribution,
                        cost_usd=persist_cost,
                        server_state=persist_server_state,
                    )
                if row is None:
                    row = await messages_repo.create_assistant_message(
                        db=fresh_db,
                        conversation_id=conversation_id,
                        parts=persist_parts,
                        status=persist_status,
                        attribution=persist_attribution,
                        responds_to_message_id=user_message_id,
                        cost_usd=persist_cost,
                        server_state=persist_server_state,
                    )
                assistant_id = row.id
                if user_id is not None:
                    await usage_repo.increment_for_period(
                        fresh_db,
                        user_id=user_id,
                        cost_usd_delta=breakdown.subtotal_usd,
                        is_byok=api_key is not None,
                        monthly_quota_usd=(
                            monthly_quota_usd_override
                            if monthly_quota_usd_override is not None
                            else get_settings().usage_budget_usd
                        ),
                        reference_type="message",
                        reference_id=str(assistant_id),
                    )
            if stream_id is not None:
                current = await streams_repo.get_by_id(
                    fresh_db, stream_id=stream_id
                )
                if current is not None and current.status == status:
                    if assistant_id is not None:
                        current.message_id = assistant_id
                        await fresh_db.flush()
                else:
                    await streams_repo.mark_status(
                        fresh_db,
                        stream_id=stream_id,
                        status=status,
                        message_id=assistant_id,
                        release_active_guard=status == "stopped",
                    )
            await fresh_db.commit()
        turn_lifecycle.record_commit(status)

    async def _delivery_interrupted(exc: BaseException) -> None:
        """AC-11: report an interrupted EARLY yield to the shared lifecycle.

        The main `try`/`finally` below cannot cover the `submitted` frame or the
        seeded `tool_result`: both are delivered before it opens, and a consumer
        that stops reading lands its exception ON that yield. `aclose()`
        (`GeneratorExit`) or a task cancel there used to escape without ever
        reaching `close()` — and by the seeded frame the pump is already
        registered, so it kept draining the provider while the reservation stayed
        held and the durable `stream` row stayed `active`. The detached wrapper
        had this seam covered through `buffer.append()`; the inline route had no
        equivalent adapter, and this is it.

        A cancel is an interruption, so the row terminalizes like every other
        hard cancel (`stopped` while uncommitted, untouched once committed).
        Anything else at a yield is the sink giving up, which is the same
        delivery failure the wrapper reports. `close()` runs either way, in place
        of the `finally` this region does not have.

        Reports nothing once the turn has an outcome. Under the detached wrapper
        this guard runs SECOND: the sink already classified the interruption and
        then called `aclose()`, whose `GeneratorExit` arrives here as a different
        exception type describing the same event. The lifecycle drops a duplicate
        report anyway; not making it keeps the classification honest.
        """
        interrupted_as_stop = isinstance(exc, asyncio.CancelledError) or (
            isinstance(exc, GeneratorExit) and turn_lifecycle.outcome == "stopped"
        )
        already_selected = turn_lifecycle.outcome is not None
        if not turn_lifecycle.committed:
            status: Literal["stopped", "error"] = (
                "stopped" if interrupted_as_stop else "error"
            )
            envelope = (
                None
                if status == "stopped"
                else ErrorEnvelope(
                    code="PROVIDER_UPSTREAM",
                    severity="error",
                    title="Streaming failed",
                    body="The provider stream errored.",
                )
            )
            commit_boundary = _boundary_commit.get("fn")
            if commit_boundary is not None:
                await commit_boundary(status=status, envelope=envelope)
            else:
                await _commit_empty_boundary(status=status, envelope=envelope)
        else:
            await _drop_unfilled_attempt()
        if not already_selected:
            if interrupted_as_stop:
                await turn_lifecycle.hard_cancelled()
            else:
                await turn_lifecycle.delivery_failed(exc)
        await turn_lifecycle.close()

    # Emit `submitted` immediately. Resumable clients need the durable stream
    # id in-band so they can reconnect to the exact producer they just started.
    try:
        yield encode_submitted(
            SubmittedEvent(
                message_id=str(user_message_id),
                stream_id=str(stream_id) if stream_id is not None else None,
                requested_agentic_mode=requested_agentic_mode,
                effective_agentic_mode=agentic_mode,
                agentic_coercion_reason=agentic_coercion_reason,
            )
        )
    except BaseException as delivery_exc:
        await _delivery_interrupted(delivery_exc)
        raise
    turn_started_at = time.monotonic()
    # The one wire gate the fold does not own: the non-agentic stream must emit
    # exactly one `reasoning_done`, before any `answer_delta`.
    emitted_reasoning_done = False
    # HITL pause state (tools only). Set when the agent loop emits an
    # `AwaitingApproval` sentinel: the turn ends in the NEW terminal state
    # `awaiting_approval` rather than `done`. Stays False on every non-tool path.
    paused = False
    paused_tool_call_id: str | None = None
    # H-012: continuation blobs keyed by tool_call_id — written to
    # Message.server_state, never into client-visible tool_call.input.
    pending_server_continuations: dict[str, dict[str, Any]] = {}
    # B4/B5: pause-turn run-cap ledger seeds for Message.server_state (not parts).
    pending_planner_cost_usd: float = 0.0
    pending_planner_usage: UsageUpdate | None = None
    pending_prior_run_cost_usd: float = 0.0
    pending_prior_run_usage: UsageUpdate | None = None
    # FL-28: orchestration mode stamped onto the pause row so resume pins it.
    pending_orchestration_mode: str | None = None
    # Captured once so the per-turn tools gate + agent-loop wrapping read a
    # stable value (and tests can override via a settings cache flush).
    handler_settings = get_settings()
    # `RunBounds.from_settings` is the one place settings become bounds, so the
    # ceiling on a model-visible tool result is read from there rather than off
    # `handler_settings` a second time.
    tool_result_max_chars = RunBounds.from_settings(handler_settings).tool_result_max_chars
    tools_active = handler_settings.tools_enabled
    # Agentic mode (T1 seam): route into the orchestrator ONLY when the flag is
    # on, tools are on (the orchestrator builds on the tool seam), AND a non-None
    # mode was requested. Any one of these false ⇒ the existing single-stream
    # path runs unchanged, so a flag-off turn — and an agentic-off turn that still
    # carries `agenticMode` — is byte-for-byte identical to a pre-agentic build.
    #
    # H-002 / O-003: a durable worker continuation pins orchestration mode. When
    # the client omits/changes agenticMode on resume, derive mode from the
    # checkpoint so the continuation cannot be silently bypassed after settle.
    if (
        resume_seed is not None
        and resume_seed.agentic_continuation is not None
        and getattr(resume_seed.agentic_continuation, "orchestration_mode", None)
        in ("single", "deep_research")
    ):
        agentic_mode = resume_seed.agentic_continuation.orchestration_mode
    elif (
        resume_seed is not None
        and resume_seed.agentic_continuation is not None
        and agentic_mode is None
    ):
        # Legacy continuations without an explicit pin default to deep_research.
        agentic_mode = "deep_research"
    # The route already clears the mode for a guest. Re-check here because a
    # resume seed can restore the checkpoint mode after that clear.
    if user_id is not None:
        caller = await db.get(User, user_id)
        if caller is not None and not deep_research_allowed_for_caller(
            is_anonymous=caller.is_anonymous
        ):
            agentic_mode = None
    agentic_active = (
        tools_active and handler_settings.agentic_enabled and agentic_mode is not None
    )
    # One paid-search count for this answer. Deep Research keeps its own
    # worker/round/spend limits, so those streams stay uncapped here.
    # Resume seeds `used` from the paused row before the first provider call.
    turn_search_budget = budget_for_answer(
        limit=handler_settings.search_max_calls_per_message,
        agentic_mode=agentic_mode if agentic_active else None,
    )
    search_budget_seeded = False
    # Plan-approval resume (T6): a `toolApproval` resume that targets the plan
    # pseudo-tool carries the human decision back into the orchestrator as
    # `plan_approved` (re-run + fan out / decline) — it does NOT emit a seeded
    # `tool_result` the way a real-tool resume does. None on every other path.
    plan_resume = resume_seed is not None and resume_seed.is_plan
    plan_approved: bool | None = (
        (resume_seed.decision == "approve") if plan_resume and resume_seed is not None else None
    )
    approved_plan: list[str] | None = (
        list(resume_seed.approved_plan)
        if plan_resume and resume_seed is not None and resume_seed.approved_plan is not None
        else None
    )
    # Clarify-before-plan resume (plan 02): same pattern as plan approval.
    # Plan-approval resume also carries prior clarifications (if any) so a
    # clarify → plan-approval dual HITL keeps answers across the second pause.
    clarify_resume = resume_seed is not None and resume_seed.is_clarify
    clarify_answered: bool | None
    clarify_answers: list[str] | None
    clarify_records: list[ClarificationRecord] | None

    def _records_from_seed(seed: ResumeToolSeed) -> list[ClarificationRecord] | None:
        if seed.clarify_records is not None:
            return list(seed.clarify_records)
        if seed.clarify_answers is not None:
            # Legacy answer-only seed — questions unknown.
            return parse_clarification_records(
                [
                    {"questionId": str(i), "question": "", "answer": a}
                    for i, a in enumerate(seed.clarify_answers)
                ]
            )
        return None

    if plan_resume and resume_seed is not None:
        # Past the clarify gate; re-attach any clarifications stored on the plan
        # tool input so workers/synthesis still see them.
        clarify_answered = True
        clarify_records = _records_from_seed(resume_seed)
        clarify_answers = (
            nonblank_answers(clarify_records) if clarify_records is not None else []
        )
    elif clarify_resume and resume_seed is not None:
        clarify_answered = resume_seed.decision == "approve"
        clarify_records = _records_from_seed(resume_seed)
        clarify_answers = (
            list(r.answer for r in clarify_records)
            if clarify_records is not None
            else None
        )
    else:
        clarify_answered = None
        clarify_answers = None
        clarify_records = None
    # AC-03: every durable fact this turn folds lives here, and `TurnReducer` is
    # the only thing that writes it. Live delivery and the stopped/disconnect
    # drain both push their events through that one fold, so the two drivers
    # cannot drift on `approvalState`, a run receipt, or anything else again.
    state = TurnState(
        started_at=turn_started_at,
        agentic=agentic_active,
        substitution=router_substitution,
    )
    turn_reducer = TurnReducer()

    def _fold(ev: ProviderEvent) -> None:
        """Push one event through the shared fold. Delivery stays outside."""
        turn_reducer.reduce(state, ev, time.monotonic())

    # Transparent long-term memory: how many facts were injected into this
    # turn. Surfaced on the attribution (and thus the persisted message + the
    # terminal frame) so the FE can render the "Memory used here" chip. Zero when
    # memory is off, no facts exist, or the turn is temporary (the caller passes
    # no `memory_facts` on the temporary path). The empty/no-op case keeps the
    # wire byte-for-byte unchanged because `build_attribution` omits a 0 value.
    memory_applied_count = len(
        [fact for fact in (memory_facts or []) if fact and fact.strip()]
    )
    # The ids of the injected facts, recorded on the attribution so the FE can
    # link the "Memory used here" chip back to the exact ledger rows.
    # None when nothing was injected so the wire shape is unchanged.
    memory_fact_ids_applied = list(memory_fact_ids or []) or None
    # T19: count image attachments once so the cost math can fold in a per-image
    # input-token estimate on multimodal bindings (no-op when the served binding
    # sets no `image_token_formula`, which is every wired route today).
    image_attachment_count = sum(
        1 for attachment in (attachments or []) if attachment.media_type == "image"
    )
    # Working route state. These start at the primary route and are REASSIGNED in
    # place if a provider-fallback retry fires (Phase 2). The inner closures
    # (`_persist_assistant`, `_terminal_properties`, `build_attribution` calls)
    # all read these names at call time, so a pre-first-token rebind is
    # transparently reflected downstream.
    active_provider = provider
    active_api_key = api_key
    is_byok_turn = active_api_key is not None
    runtime_provider_id = provider_id or binding.provider_id

    async def _record_temporary_usage(
        session: AsyncSession,
        *,
        cost_usd: float,
    ) -> None:
        """Add a temporary turn's usage and cost to the monthly rollup.

        Writes no conversation, message, title, or other chat content.
        """
        if not is_temporary or user_id is None:
            return
        await usage_repo.increment_for_period(
            session,
            user_id=user_id,
            cost_usd_delta=turn_money.platform_share_usd(cost_usd),
            is_byok=is_byok_turn,
            monthly_quota_usd=(
                monthly_quota_usd_override
                if monthly_quota_usd_override is not None
                else get_settings().usage_budget_usd
            ),
            reference_type="temporary_turn",
            reference_id=str(user_message_id),
        )
    # Single-shot fallback guard: at most ONE retry, ever.
    fallback_attempted = False

    # Build ONE raw provider stream for the current working route + optional
    # agent-loop tool feedback. `tool_feedback` carries the results the agent
    # loop accumulated across rounds, appended to `history` as synthetic turns
    # (the `Provider.stream` Protocol intentionally has no tool params). Empty on
    # round 1 / the non-tool path, so the provider stream is byte-for-byte
    # unchanged there.
    # System prefix (long-term memory + custom instructions, then the current
    # UTC datetime last so the stable bytes lead and a provider prefix cache can
    # hit) and the clean per-turn user text, assembled once via `prompt_assembly`
    # (T20). Hoisting memory + instructions into the system prefix (instead of
    # wrapping them into the user turn) keeps the user turn clean. The datetime
    # block is unconditional, so `turn_system_prefix` is always a non-None string
    # and every real-provider turn carries a system role.
    turn_system_prefix = build_system_prefix(custom_instructions, memory_facts or [])
    turn_user_text = build_user_turn(user_text)

    # Native tool advertisement for REAL providers (agent loop). When tools are
    # enabled we hand the provider the PROD-SAFE tool schemas so it can advertise
    # them and parse the model's calls into structured `ToolCall` events; the
    # fake provider ignores this and uses its deterministic markers. Only
    # `advertised_tool_specs()` (prod_safe=True) is offered, so a real model is
    # never shown a stub like `calendar_create_event` that resolves to nothing —
    # the fake provider/e2e still exercises that tool's approval gate via its
    # `TOOL_APPROVE:` marker. None when tools are off ⇒ no tools advertised,
    # provider stream unchanged. Worker streams further filter via
    # `allowed_tools` (empty ⇒ advertise nothing).
    def _tool_definitions_for(
        allowed_tools: Collection[str] | None = None,
    ) -> list[ToolDefinition] | None:
        if not tools_active:
            return None
        specs = advertised_tool_specs(allowed_names=allowed_tools)
        if not specs:
            return None
        return [
            ToolDefinition(name=spec.name, label=spec.label, parameters=spec.schema)
            for spec in specs
        ]

    turn_tool_definitions = _tool_definitions_for()

    def _build_raw_stream(
        tool_feedback: list[ToolResult],
        suppress_tools: bool = False,
        user_text_override: str | None = None,
        *,
        tool_definitions: list[ToolDefinition] | None = None,
        web_search_override: bool | None = None,
        answer_nudge: bool = False,
        thinking_override_for_call: bool | None = None,
        reasoning_effort_override_for_call: str | None = None,
        use_internal_effort: bool = False,
    ) -> AsyncIterator[ProviderEvent]:
        advertised = (
            None
            if suppress_tools or not binding.supports_tools
            else (turn_tool_definitions if tool_definitions is None else tool_definitions)
        )
        round_history = history + tool_feedback_to_history(
            tool_feedback, max_chars=tool_result_max_chars
        )
        effective_web_search = binding.supports_tools and (
            web_search if web_search_override is None else web_search_override
        )
        # Empty-reply retry nudge (response-format aware): appended to the system
        # preamble ONLY on an empty-retry pass so the model is told its prior
        # attempt produced no answer and must answer now without tools. The
        # plain-prose clause is dropped when structured output was requested.
        effective_system_prefix = turn_system_prefix
        if answer_nudge:
            effective_system_prefix = (
                f"{turn_system_prefix}\n\n"
                + empty_reply_retry_nudge(
                    response_format_requested=response_format is not None
                )
            )
        call_thinking = (
            thinking_override_for_call
            if thinking_override_for_call is not None
            else (
                internal_thinking_override
                if use_internal_effort and internal_thinking_override is not None
                else thinking_override
            )
        )
        call_effort = (
            reasoning_effort_override_for_call
            if reasoning_effort_override_for_call is not None
            else (
                internal_reasoning_effort_override
                if use_internal_effort and internal_reasoning_effort_override is not None
                else reasoning_effort_override
            )
        )
        raw = active_provider.stream(
            model_id=binding.model_id,
            history=round_history,
            user_text=turn_user_text if user_text_override is None else user_text_override,
            attachments=attachments,
            api_key=active_api_key,
            # DeepSeek dual-mode hints. The per-turn override REPLACES the
            # binding default when set; otherwise the binding default is used.
            # None means "provider default" (alternate bindings leave both unset,
            # and adapters ignore what they don't support).
            thinking=(
                call_thinking if call_thinking is not None else binding.thinking
            ),
            reasoning_effort=(
                call_effort if call_effort is not None else binding.reasoning_effort
            ),
            # Opt this turn into the web_search tool. False (the default) leaves
            # the provider stream byte-for-byte unchanged — no StatusUpdate /
            # Sources. Phase factories (planner / quiet aggregator) may force
            # False via web_search_override.
            web_search=effective_web_search,
            # Opt this turn into structured output (JSON mode). None (the
            # default) leaves the provider stream byte-for-byte unchanged; the
            # adapters degrade gracefully and the boundary validation surfaces
            # the result on the attribution.
            response_format=response_format,
            # Whether the active binding can interpret images / native PDF
            # document blocks. On a non-vision binding the real-provider adapters
            # suppress native image/PDF blocks (PDFs degrade to transcript text);
            # the route already rejects images to a non-vision binding before this
            # point.
            supports_vision=binding.supports_vision,
            # System preamble (UTC datetime + custom instructions + memory).
            # Always non-None — the datetime block is always present. Carries the
            # empty-reply retry nudge appended when `answer_nudge` is set.
            system_prefix=effective_system_prefix,
            # Agent-loop tools advertised to a real provider (None when tools are
            # off or the caller scoped an empty allowlist). The fake provider
            # ignores this; the OpenAI/Anthropic adapters advertise them natively
            # and emit `ToolCall`s the agent loop fulfils. On the loop's compelled
            # final pass (`suppress_tools=True`) we advertise NO tools so a greedy
            # provider is forced to answer instead of requesting yet another tool
            # and returning a blank turn.
            tools=advertised,
            search_budget=turn_search_budget,
        )
        started_at = turn_money.stamp_call_start()
        return turn_money.track_spend(
            price_provider_call(
                raw,
                binding=binding,
                image_count=image_attachment_count,
                started_at=started_at,
            ),
            own_key=active_api_key is not None,
        )

    def _agentic_fresh_make_stream(
        worker_user_text: str,
        *,
        allowed_tools: Collection[str] | None = None,
        system_prefix: str | None = None,
        response_format: ResponseFormat | None = None,
        web_search: bool = False,
    ) -> MakeStream:
        """Fresh-context `MakeStream` for the verifier judge (agentic only).

        Industry / plan 02 fresh-context means an empty judge session: no
        conversation history, memory, attachments, or turn web_search — only the
        rubric (``system_prefix``) + DATA prompt the orchestrator passes as
        ``user_text``. ``allowed_tools`` still scopes advertise (verifier passes
        empty). ``response_format`` requests structured JSON when the verifier
        supplies a schema. ``web_search`` is accepted for signature parity and
        always forced False.
        """
        _ = web_search
        scoped_tools = (
            _tool_definitions_for(allowed_tools)
            if allowed_tools is not None
            else None
        )
        judge_response_format = response_format
        judge_system_prefix = system_prefix

        def _make(
            tool_feedback: list[ToolResult],
            suppress_tools: bool = False,
            *,
            answer_nudge: bool = False,
        ) -> AsyncIterator[ProviderEvent]:
            # `answer_nudge` accepted for `MakeStream` conformance but IGNORED:
            # the verifier fresh-context judge stays pristine (no empty retry runs
            # for workers/verifier), so no nudge is ever appended here.
            _ = answer_nudge
            # Tool-feedback rounds (if any) stay isolated — never splice chat
            # history into the judge session.
            round_history = tool_feedback_to_history(
                tool_feedback, max_chars=tool_result_max_chars
            )
            raw = active_provider.stream(
                model_id=binding.model_id,
                history=round_history,
                user_text=worker_user_text,
                attachments=None,
                api_key=active_api_key,
                thinking=(
                    internal_thinking_override
                    if internal_thinking_override is not None
                    else (
                        thinking_override
                        if thinking_override is not None
                        else binding.thinking
                    )
                ),
                reasoning_effort=(
                    internal_reasoning_effort_override
                    if internal_reasoning_effort_override is not None
                    else (
                        reasoning_effort_override
                        if reasoning_effort_override is not None
                        else binding.reasoning_effort
                    )
                ),
                web_search=False,
                response_format=judge_response_format,
                supports_vision=binding.supports_vision,
                system_prefix=judge_system_prefix,
                tools=None if suppress_tools else scoped_tools,
                search_budget=turn_search_budget,
            )
            started_at = turn_money.stamp_call_start()
            return turn_money.track_spend(
                price_provider_call(
                    raw,
                    binding=binding,
                    image_count=0,
                    started_at=started_at,
                ),
                own_key=active_api_key is not None,
            )

        return _make

    def _agentic_make_stream(
        worker_user_text: str,
        *,
        allowed_tools: Collection[str] | None = None,
        web_search: bool | None = None,
        system_prefix: str | None = None,
        response_format: ResponseFormat | None = None,
    ) -> MakeStream:
        """Build a per-subagent `MakeStream` over the active route (agentic only).

        Captures the same route/binding/history/hints `_build_raw_stream` uses;
        only the user text varies per subagent (the orchestrator hands each worker
        its sub-question prompt). ``allowed_tools`` scopes both advertise and
        (via the orchestrator) execute for workers — empty ⇒ no registry tools.
        ``web_search`` overrides the turn flag when set (planner/quiet aggregator
        force False). ``system_prefix`` / ``response_format`` are accepted for
        factory signature parity with the fresh judge; ignored here (workers use
        the turn preamble).
        """
        _ = (system_prefix, response_format)
        scoped_tools = (
            _tool_definitions_for(allowed_tools)
            if allowed_tools is not None
            else turn_tool_definitions
        )
        phase_web_search = web_search  # None → inherit turn flag

        def _make(
            tool_feedback: list[ToolResult],
            suppress_tools: bool = False,
            *,
            answer_nudge: bool = False,
        ) -> AsyncIterator[ProviderEvent]:
            return _build_raw_stream(
                tool_feedback,
                suppress_tools,
                worker_user_text,
                tool_definitions=scoped_tools,
                web_search_override=phase_web_search,
                answer_nudge=answer_nudge,
            )

        return _make

    def _agentic_internal_make_stream(
        worker_user_text: str,
        *,
        allowed_tools: Collection[str] | None = None,
        web_search: bool | None = None,
        system_prefix: str | None = None,
        response_format: ResponseFormat | None = None,
    ) -> MakeStream:
        """Planner/worker streams: keep the previous internal effort level."""
        _ = (system_prefix, response_format)
        scoped_tools = (
            _tool_definitions_for(allowed_tools)
            if allowed_tools is not None
            else turn_tool_definitions
        )
        phase_web_search = web_search

        def _make(
            tool_feedback: list[ToolResult],
            suppress_tools: bool = False,
            *,
            answer_nudge: bool = False,
        ) -> AsyncIterator[ProviderEvent]:
            return _build_raw_stream(
                tool_feedback,
                suppress_tools,
                worker_user_text,
                tool_definitions=scoped_tools,
                web_search_override=phase_web_search,
                answer_nudge=answer_nudge,
                use_internal_effort=True,
            )

        return _make

    _cached_fb_provider: list[Provider | None] = [None]
    turn_web_search = web_search

    def _agentic_fallback_make_stream(
        worker_user_text: str,
        *,
        allowed_tools: Collection[str] | None = None,
        web_search: bool | None = None,
    ) -> MakeStream:
        """Per-subagent stream factory over the fallback route (agentic only)."""
        assert fallback_binding is not None
        if _cached_fb_provider[0] is None:
            _cached_fb_provider[0] = build_provider(
                get_settings(),
                provider_id=fallback_provider_id or fallback_binding.provider_id,
                api_key=fallback_api_key,
            )
        fb_binding = fallback_binding
        fb_provider = _cached_fb_provider[0]
        assert fb_provider is not None
        fb_api_key = fallback_api_key
        # A model request's planner and worker effort depends on the route that
        # runs them, so it is worked out again for this one.
        phase_effort = internal_reasoning_effort_override
        phase_thinking = internal_thinking_override
        if fb_binding.picked is not None:
            phase_effort, phase_thinking = internal_effort(fb_binding)
        scoped_tools = (
            _tool_definitions_for(allowed_tools)
            if allowed_tools is not None
            else turn_tool_definitions
        )

        def _make(
            tool_feedback: list[ToolResult],
            suppress_tools: bool = False,
            *,
            answer_nudge: bool = False,
        ) -> AsyncIterator[ProviderEvent]:
            round_history = history + tool_feedback_to_history(
                tool_feedback, max_chars=tool_result_max_chars
            )
            fb_system_prefix = turn_system_prefix
            if answer_nudge:
                fb_system_prefix = (
                    f"{turn_system_prefix}\n\n"
                    + empty_reply_retry_nudge(
                        response_format_requested=response_format is not None
                    )
                )
            raw = fb_provider.stream(
                model_id=fb_binding.model_id,
                history=round_history,
                user_text=worker_user_text,
                attachments=attachments,
                api_key=fb_api_key,
                thinking=(
                    phase_thinking
                    if phase_thinking is not None
                    else (
                        thinking_override
                        if thinking_override is not None
                        else fb_binding.thinking
                    )
                ),
                reasoning_effort=(
                    phase_effort
                    if phase_effort is not None
                    else (
                        reasoning_effort_override
                        if reasoning_effort_override is not None
                        else fb_binding.reasoning_effort
                    )
                ),
                web_search=fb_binding.supports_tools
                and (turn_web_search if web_search is None else web_search),
                response_format=response_format,
                supports_vision=fb_binding.supports_vision,
                system_prefix=fb_system_prefix,
                tools=(
                    None
                    if suppress_tools or not fb_binding.supports_tools
                    else scoped_tools
                ),
                search_budget=turn_search_budget,
            )
            started_at = turn_money.stamp_call_start()
            return turn_money.track_spend(
                price_provider_call(
                    raw,
                    binding=fb_binding,
                    image_count=image_attachment_count,
                    started_at=started_at,
                ),
                own_key=fb_api_key is not None,
            )

        return _make

    # AC-03 sibling: one owner for this turn's money. The phase pricers, the
    # admission estimate and the boundary triple all live on it, and it tracks
    # the working `binding` through a provider-fallback rebind (see `rebind`).
    turn_money = TurnMoney(
        settings=handler_settings,
        binding=binding,
        fallback_binding=fallback_binding,
        image_attachment_count=image_attachment_count,
        state=state,
        agentic_active=agentic_active,
        resume_seed=resume_seed,
    )

    def _agentic_served_route() -> ServedRoute:
        """The route this turn is bound to, for the phase spans (AC-10).

        `binding` is already the CONCRETE tier an ``auto`` request routed to, so
        its id is the served tier; `runtime_provider_id` carries a BYOK/explicit
        provider override. A router-side `auto_downgrade` is the reason the served
        route differs from the requested one, so it rides along — a per-phase
        provider fallback later overrides it on that phase's own route, exactly
        as provider-side substitution outranks the router seed on the wire.
        """
        return ServedRoute(
            tier_id=str(binding.tier.id),
            provider_id=runtime_provider_id,
            model_id=binding.model_id,
            substitution=router_substitution,
        )

    # The current provider iterator. Rebuilt on a fallback retry so the pump
    # drains the alternate route. When agentic mode is active the stream is the
    # multi-agent orchestrator (which itself drives the agent loop per subagent);
    # else when tools are enabled the raw stream is wrapped in the bounded agent
    # loop (which intercepts `ToolCall`s, runs the registry, and emits the HITL
    # `AwaitingApproval` pause); otherwise it is the raw provider stream —
    # byte-for-byte the pre-tools path. The fallback rebuild path calls this
    # again, so a fallback route is wrapped identically.

    # H-007: claim/execute/settle AFTER SSE ownership (this generator has started)
    # so stop/disconnect can cancel and settlement cleanup can terminalize the
    # claim. Route-level prepare only validates and defers settlement here.
    # Poll stop/disconnect while execute runs so a mid-execute stop cancels the
    # executor task (settlement catches CancelledError and terminalizes).
    async def _release_stream_after_approval_stop() -> None:
        """Close durable stream bookkeeping after stop around deferred settle.

        SSE has already started, so raising ``AppError(STREAM_STOPPED)`` would
        hit "response already started". Mirror the hard-cancel path: mark the
        stream terminal and clear the live stop signal, then return from the
        generator without a provider pass.

        Mark on the request ``db`` session (not only a fresh one) so ``get_db``'s
        final commit cannot resurrect the in-memory ``active`` identity from
        ``create_stream`` — which is why this write does not go through the
        lifecycle's fresh-session cleanup. The outcome IS latched there, though:
        this exit returns from the generator before the main ``try``/``finally``,
        so without the latch nothing would record that the turn ended, and
        without the explicit ``close()`` the reservation release and stop
        cleanup would depend on the two writes above having succeeded.
        """
        if stream_id is not None:
            with contextlib.suppress(Exception):
                await streams_repo.mark_status(
                    db,
                    stream_id=stream_id,
                    status="stopped",
                    release_active_guard=True,
                )
                await usage_repo.release_platform_budget(db, stream_id=stream_id)
                await db.commit()
        turn_lifecycle.record_commit("stopped")
        await turn_lifecycle.close()
        _struct_log.warning(
            "turn.stopped",
            status="stopped",
            conversation_id=str(conversation_id) if conversation_id else None,
            turn_ms=int((time.monotonic() - turn_started_at) * 1000),
            prompt_tokens=0,
            completion_tokens=0,
            reasoning_tokens=0,
            cost_usd=0.0,
            cost_confidence="estimate",
            is_byok=False,
            tier_id=binding.tier.id,
            provider_id=binding.provider_id,
            reason="approval_settle_stopped",
        )

    async def _settle_pending_approval() -> bool:
        """Claim + settle the gated call this resume is for. AC-11 pre-commit.

        Returns False when a stop/disconnect landed around the settle, in which
        case the caller must return without a provider pass. Every raise here is
        a setup failure the shared lifecycle has to see.
        """
        if (
            resume_seed is None
            or not resume_seed.pending_settle
            or resume_seed.paused_message_id is None
            or resume_seed.settled_result is not None
            or resume_seed.is_plan
            or resume_seed.is_clarify
        ):
            return True
        if (
            stream_id is not None and await is_stop_requested_async(stream_id)
        ) or await request.is_disconnected():
            await _release_stream_after_approval_stop()
            return False
        paused_row = await db.get(Message, resume_seed.paused_message_id)
        if paused_row is None:
            raise AppError(
                ErrorEnvelope(
                    code="NOTHING_TO_RESUME",
                    severity="error",
                    title="Nothing to resume",
                    body="The paused approval message is no longer available.",
                ),
                status_code=400,
            )

        async def _settle() -> Any:
            return await claim_and_settle_approval_outcome(
                db,
                paused_message=paused_row,
                tool_call_id=resume_seed.tool_call_id,
                decision=resume_seed.decision,
                effective_input=dict(resume_seed.input or {}),
                label=resume_seed.label,
            )

        async def _watch_stop() -> str:
            while True:
                if (
                    stream_id is not None and await is_stop_requested_async(stream_id)
                ) or await request.is_disconnected():
                    return "stop"
                await asyncio.sleep(0.05)

        settle_task = asyncio.create_task(_settle())
        watch_task = asyncio.create_task(_watch_stop())
        try:
            done, _pending = await asyncio.wait(
                {settle_task, watch_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            if watch_task in done and settle_task not in done:
                settle_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await settle_task
                await _release_stream_after_approval_stop()
                return False
            watch_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await watch_task
            outcome = settle_task.result()
        except ApprovalDecisionConflict as exc:
            raise AppError(
                ErrorEnvelope(
                    code="APPROVAL_DECISION_CONFLICT",
                    severity="error",
                    title="Approval decision conflict",
                    body=str(exc),
                ),
                status_code=409,
            ) from exc
        except ApprovalSettlementIncomplete as exc:
            # A live claim elsewhere still owns the side effect: 409 so the
            # client retries instead of resuming on a guessed result.
            raise AppError(
                ErrorEnvelope(
                    code="APPROVAL_SETTLEMENT_INCOMPLETE",
                    severity="error",
                    title="Approval settlement incomplete",
                    body=str(exc),
                ),
                status_code=409,
            ) from exc
        resume_seed.settled_result = outcome.result
        resume_seed.decision = outcome.decision
        resume_seed.pending_settle = False
        return True

    async def _prior_tool_results_for_resume() -> list[ToolResult]:
        """B7: same-round tool_results already on the paused message."""
        if (
            resume_seed is None
            or resume_seed.is_plan
            or resume_seed.is_clarify
            or resume_seed.paused_message_id is None
        ):
            return []
        paused = await db.get(Message, resume_seed.paused_message_id)
        if paused is None:
            return []
        parts = paused.parts if isinstance(paused.parts, list) else []
        settled_id = None
        if resume_seed.settled_result is not None:
            settled_id = getattr(
                resume_seed.settled_result, "tool_call_id", resume_seed.tool_call_id
            )
        elif resume_seed.tool_call_id:
            settled_id = resume_seed.tool_call_id
        # Include every durable tool_result; the settled gated result is usually
        # already on the row after claim/settle. Deduplicate by call id below.
        prior = tool_results_from_message_parts(
            [p for p in parts if isinstance(p, dict)],
        )
        if (
            settled_id
            and resume_seed.settled_result is not None
            and all(r.tool_call_id != settled_id for r in prior)
        ):
            settled = resume_seed.settled_result
            prior.append(
                ToolResult(
                    tool_call_id=settled_id,
                    name=getattr(settled, "name", resume_seed.name),
                    label=resume_seed.label,
                    status=getattr(settled, "status", "succeeded"),
                    approval_state=getattr(settled, "approval_state", "approved"),
                    summary=getattr(settled, "summary", None),
                    output=getattr(settled, "output", None) or None,
                    error=getattr(settled, "error", None),
                )
            )
        return prior

    # Wrap the provider iteration in a Task so we can cancel on disconnect.
    # B7 needs an async peek at paused-message parts before the pump starts, so
    # build the iterator here (after settlement) rather than inside a sync factory.
    _cached_prior_results: list[ToolResult] | None = None

    def _settled_as_tool_result(seed: ResumeToolSeed) -> ToolResult | None:
        settled = seed.settled_result
        if settled is None:
            return None
        return ToolResult(
            tool_call_id=getattr(settled, "tool_call_id", seed.tool_call_id),
            name=getattr(settled, "name", seed.name),
            label=seed.label,
            status=getattr(settled, "status", "succeeded"),
            approval_state=getattr(settled, "approval_state", "approved"),
            summary=getattr(settled, "summary", None),
            output=getattr(settled, "output", None) or None,
            error=getattr(settled, "error", None),
        )

    async def _seed_search_budget_from_pause() -> None:
        """Restore paid searches already stored on the paused answer.

        Resume is a new HTTP request, so the in-memory count is gone. The
        paused row already holds every completed `web_search` tool result, and
        `Message.parts` is existing JSON — no migration.
        """
        nonlocal search_budget_seeded
        if search_budget_seeded:
            return
        search_budget_seeded = True
        if turn_search_budget.limit is None:
            return
        if resume_seed is None or resume_seed.paused_message_id is None:
            return
        paused = await db.get(Message, resume_seed.paused_message_id)
        if paused is None:
            return
        turn_search_budget.used = paid_search_calls_from_parts(paused.parts)

    async def _resolve_provider_iter() -> AsyncIterator[ProviderEvent]:
        """Build the provider / orchestrator iterator for this turn (B7).

        Single function — the former sync ``_build_provider_iter`` tools/single
        resume branches were unreachable once this async peek owned settlement.
        """
        nonlocal _cached_prior_results
        await _seed_search_budget_from_pause()
        if _cached_prior_results is None:
            _cached_prior_results = await _prior_tool_results_for_resume()
        prior = _cached_prior_results

        # B5: agentic single-mode HITL resume — direct run_single with ledger seeds.
        if agentic_active and agentic_mode == "single":
            assert agentic_mode is not None
            if (
                resume_seed is not None
                and not resume_seed.is_plan
                and not resume_seed.is_clarify
                and resume_seed.agentic_continuation is None
                and (prior or resume_seed.settled_result is not None)
            ):
                initial = list(prior)
                if not initial:
                    settled_tr = _settled_as_tool_result(resume_seed)
                    if settled_tr is not None:
                        initial = [settled_tr]
                return run_single(
                    make_stream_for=_agentic_make_stream,
                    settings=handler_settings,
                    user_text=(
                        resume_seed.resume_user_text
                        if resume_seed.resume_user_text
                        else turn_user_text
                    ),
                    cost_for_usage=turn_money.cost_for_usage,
                    served_route=_agentic_served_route(),
                    budget_headroom_usd=budget_headroom_usd,
                    server_approved_call_ids=set(),
                    initial_tool_results=initial or None,
                    prior_run_cost_usd=resume_seed.prior_run_cost_usd,
                    prior_run_usage=resume_seed.prior_run_usage,
                    prior_receipt=resume_seed.prior_receipt,
                )

        # Non-agentic tools resume (settled result + same-round priors).
        if tools_active and not agentic_active:
            approved_ids: set[str] | None = None
            initial_results: list[ToolResult] | None = None
            if (
                resume_seed is not None
                and not resume_seed.is_plan
                and not resume_seed.is_clarify
                and resume_seed.settled_result is not None
            ):
                initial_results = list(prior) if prior else None
                if not initial_results:
                    settled_tr = _settled_as_tool_result(resume_seed)
                    if settled_tr is not None:
                        initial_results = [settled_tr]
                approved_ids = set()
            return run_agent_loop(
                make_stream=_build_raw_stream,
                settings=handler_settings,
                server_approved_call_ids=approved_ids,
                initial_tool_results=initial_results,
            )

        if agentic_active:
            assert agentic_mode is not None
            orch_user_text = turn_user_text
            orch_continuation = None
            orch_resume_result: ToolResult | None = None
            orch_approved_ids: set[str] | None = None
            prior_planner_cost = 0.0
            prior_planner_usage: UsageUpdate | None = None
            prior_run_cost = 0.0
            prior_run_usage: UsageUpdate | None = None
            prior_receipt: RunReceipt | None = None
            if resume_seed is not None:
                prior_planner_cost = resume_seed.prior_planner_cost_usd
                prior_planner_usage = resume_seed.prior_planner_usage
                prior_run_cost = resume_seed.prior_run_cost_usd
                prior_run_usage = resume_seed.prior_run_usage
                prior_receipt = resume_seed.prior_receipt
            if resume_seed is not None and resume_seed.agentic_continuation is not None:
                orch_continuation = resume_seed.agentic_continuation
                if resume_seed.resume_user_text:
                    orch_user_text = resume_seed.resume_user_text
                orch_resume_result = _settled_as_tool_result(resume_seed)
                orch_approved_ids = set()
            # A single-mode run's one call writes the answer, so a model request
            # keeps the chosen effort on it.
            return run_orchestrator(
                make_stream_for=(
                    _agentic_make_stream
                    if agentic_mode == "single" and binding.picked is not None
                    else _agentic_internal_make_stream
                ),
                answer_make_stream_for=_agentic_make_stream,
                verifier_make_stream_for=_agentic_fresh_make_stream,
                settings=handler_settings,
                mode=agentic_mode,
                user_text=orch_user_text,
                cost_for_usage=turn_money.cost_for_usage,
                served_route=_agentic_served_route(),
                verifier_cost_for_usage=turn_money.verifier_cost_for_usage,
                estimate_cost=turn_money.estimate_run_cost,
                budget_headroom_usd=budget_headroom_usd,
                plan_approved=plan_approved,
                approved_plan=approved_plan,
                clarify_answered=clarify_answered,
                clarify_answers=clarify_answers,
                clarify_records=clarify_records,
                agentic_continuation=orch_continuation,
                resume_tool_result=orch_resume_result,
                server_approved_call_ids=orch_approved_ids,
                fallback_make_stream_for=(
                    _agentic_fallback_make_stream if fallback_binding is not None else None
                ),
                fallback_cost_for_usage=(
                    turn_money.fallback_cost_for_usage
                    if fallback_binding is not None
                    else None
                ),
                fallback_provider_id=(
                    (fallback_provider_id or fallback_binding.provider_id)
                    if fallback_binding is not None
                    else None
                ),
                fallback_model_id=(
                    fallback_binding.model_id if fallback_binding is not None else None
                ),
                fallback_display_label=(
                    (fallback_binding.model_label or fallback_binding.model_id)
                    if fallback_binding is not None
                    else None
                ),
                is_retryable=_is_retryable,
                prior_planner_cost_usd=prior_planner_cost,
                prior_planner_usage=prior_planner_usage,
                prior_run_cost_usd=prior_run_cost,
                prior_run_usage=prior_run_usage,
                prior_receipt=prior_receipt,
            )

        # Plain chat (non-tools, non-agentic). Wrap the raw stream in the
        # empty-reply retry loop when the kill-switch is on; when off, pass the
        # raw stream straight through so behavior is byte-for-byte identical to a
        # pre-retry build. The wrapper folds usage across attempts and emits no
        # static text — the handler injector stays the last resort.
        if handler_settings.empty_reply_retry_enabled:
            return run_chat_with_empty_retry(_build_raw_stream, handler_settings)
        return _build_raw_stream([])

    queue: asyncio.Queue[ProviderEvent | _PumpError | None] = asyncio.Queue(
        maxsize=_PROVIDER_QUEUE_MAXSIZE
    )

    async def _pump(iterator: AsyncIterator[ProviderEvent]) -> None:
        """Drain the provider iterator into the queue.

        A provider exception is forwarded to the consumer as a `_PumpError`
        sentinel so the consumer can re-raise it (→ `error` frame, no
        persistence). `CancelledError` (disconnect/cleanup cancel) is NOT
        forwarded — it just ends the pump. The terminal `None` always closes
        the queue so the consumer never blocks.

        The queue is bounded (B23); ``await put`` applies backpressure. The
        terminal sentinel is cancellation-safe: if the consumer is gone and the
        queue is full we drop oldest events until ``None`` fits.
        """
        try:
            async for ev in iterator:
                await queue.put(ev)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            await queue.put(_PumpError(exc))
        finally:
            # AR-003: on natural completion await the sentinel so we never drop
            # valid events just to make room. Drop-oldest only if we are being
            # cancelled and must still unblock the consumer.
            try:
                await queue.put(None)
            except asyncio.CancelledError:
                while True:
                    try:
                        queue.put_nowait(None)
                        break
                    except asyncio.QueueFull:
                        with contextlib.suppress(asyncio.QueueEmpty):
                            queue.get_nowait()

    last_stream_heartbeat_at = time.monotonic()

    async def _maybe_heartbeat_stream() -> None:
        """B10: keep ``stream.updated_at`` fresh so the reaper spares live runs."""
        nonlocal last_stream_heartbeat_at
        if stream_id is None:
            return
        now = time.monotonic()
        if now - last_stream_heartbeat_at < _STREAM_HEARTBEAT_INTERVAL_S:
            return
        last_stream_heartbeat_at = now
        try:
            async with turn_runtime.session_factory() as hb_db:
                await streams_repo.heartbeat(hb_db, stream_id=stream_id)
                await hb_db.commit()
        except Exception as hb_exc:  # pragma: no cover - defensive
            log.warning("stream.heartbeat.failed", exc_info=hb_exc)

    def _no_output_yet() -> bool:
        """True iff NOTHING has been emitted/accumulated for this turn yet.

        The fallback retry is only safe before the first token/content: zero
        answer deltas (`first_answer_ms is None`), empty reasoning/answer/tool
        accumulators, and empty usage. If any of these is non-empty the primary
        route already produced visible output, so retrying would double-emit /
        double-bill — we must NOT retry.
        """
        return (
            state.first_answer_ms is None
            and not state.reasoning
            and not state.answer
            and not state.tool_parts
            and state.usage == UsageUpdate()
        )

    def _fallback_pending(exc: BaseException | None) -> bool:
        """Whether `exc` should trigger the one-shot fallback retry.

        ALL of these must hold (the safety boundary): an alternate route exists
        (`fallback_binding`), we have not already retried (`fallback_attempted`),
        the error is retryable (`_is_retryable`), and NOTHING was emitted yet
        (`_no_output_yet`). `None` is never retryable (used for the defensive
        exhaustion check). Keeping the predicate in one place so the `_PumpError`
        branch and the exhaustion guard can't drift.
        """
        return (
            exc is not None
            and fallback_binding is not None
            and not fallback_attempted
            and _is_retryable(exc)
            and _no_output_yet()
        )

    def _agentic_main_answer_ids() -> list[str]:
        """Subagent ids whose text lands in the main bubble (mirror FE).

        Mirrors `isMainAnswerSubagent` (`web/src/lib/agentic-layout.ts`): id in
        {primary, aggregator} OR role in {primary, aggregator}. Preferring the
        accumulators' own role metadata keeps the injected fallback
        main-answer-classified even under custom-id tagging. Ordered
        aggregator-first (the synthesized final bubble), then primary.
        """

        def _kind(subagent_id: str, acc: ScopeState) -> int:
            return 0 if subagent_id == "aggregator" or acc.role == "aggregator" else 1

        main = [
            (subagent_id, acc)
            for subagent_id, acc in state.scopes.items()
            if subagent_id in ("primary", "aggregator")
            or acc.role in ("primary", "aggregator")
        ]
        main.sort(key=lambda pair: (_kind(*pair), pair[0]))
        return [subagent_id for subagent_id, _ in main]

    def _resolved_main_answer_text() -> str:
        """Main answer text for the done-path empty-reply guard.

        Emptiness is decided by the shared markup-aware `main_answer_is_empty`
        so leaked tool-call markup (e.g. the unsanitized Anthropic path) is
        treated as no answer — matching what the FE renders.
        """
        if agentic_active:
            for subagent_id in _agentic_main_answer_ids():
                text = "".join(state.scopes[subagent_id].answer)
                if not main_answer_is_empty(text):
                    return text.strip()
            return ""
        text = "".join(state.answer)
        return "" if main_answer_is_empty(text) else text.strip()

    def _inject_empty_reply_fallback_if_needed() -> tuple[bool, str | None]:
        """Inject fallback main text when a done turn would persist blank.

        Returns `(injected, subagent_id)` where `subagent_id` tags the live
        `answer_delta` for agentic turns and is None on non-agentic turns.

        REPLACES rather than appends: the inject only runs when
        `_resolved_main_answer_text()` is already empty, i.e. the buffer strips
        to nothing (whitespace or leaked tool-call markup). Appending would
        leave `RAW_MARKUP + EMPTY_REPLY_FALLBACK` in the persisted text, and the
        FE `stripToolMarkup` truncates from the first marker (index 0) — wiping
        the fallback too. Clearing first guarantees the persisted main text is
        the fallback alone, so it survives the FE strip on reload / share.
        """
        if _resolved_main_answer_text():
            return False, None
        target_subagent: str | None = None
        if agentic_active:
            main_ids = _agentic_main_answer_ids()
            if main_ids:
                target_subagent = main_ids[0]
        if target_subagent is not None:
            acc = state.scopes[target_subagent]
            acc.answer.clear()
            acc.answer.append(EMPTY_REPLY_FALLBACK)
        else:
            state.answer.clear()
            state.answer.append(EMPTY_REPLY_FALLBACK)
        return True, target_subagent

    def _build_parts() -> list[dict[str, Any]]:
        """Assemble the persisted assistant parts in canonical order.

        Order for a web-search turn: [reasoning?] [tool transcript*]
        [status(done)] [text] [sources]. The status part is appended only if a
        `StatusUpdate` was seen (recording the FINAL line — `state="done"` for
        a completed search). The sources part is appended whenever web search
        was EFFECTIVE for the turn (`web_search`) — carrying the resolved items
        plus `requested=True` — so the grounded list AND the ungrounded
        (`items=[]`, `requested=True`) state both persist. On a non-web-search
        turn none of those enrichment parts are present, so the part SEQUENCE is
        exactly [reasoning?] [text] as before — the regression-critical no-op
        invariant is the sequence, not byte-identical part payloads. FL-37 added
        `durationSec` to the reasoning part, which is purely additive and is
        omitted entirely when the wall-clock was never measured
        (`model_dump(exclude_none=True)`).
        Shared by the terminal-success and stop-path persist sites so they can
        never drift.

        Agentic turns delegate to `_build_agentic_parts` (subagent-grouped); the
        untagged single-stream layout below preserves that sequence invariant
        when NOT agentic, preserving the flag-off behaviour.
        """
        if agentic_active:
            return _build_agentic_parts()
        parts: list[dict[str, Any]] = []
        if state.reasoning:
            # FL-37: carry the measured wall-clock so the reloaded panel keeps
            # the "Thought for Ns" line (omitted when it was never measured).
            parts.append(
                ReasoningPart(
                    text="".join(state.reasoning),
                    duration_sec=state.reasoning_duration_sec,
                ).model_dump(by_alias=True, exclude_none=True)
            )
        parts.extend(state.tool_parts)
        if state.latest_status is not None:
            label, _state = state.latest_status
            parts.append({"type": "status", "label": label, "state": "done"})
        parts.append({"type": "text", "text": "".join(state.answer)})
        if web_search or state.search_items:
            parts.append(
                {
                    "type": "sources",
                    "items": [
                        it.model_dump(exclude_none=True) for it in state.search_items
                    ],
                    "requested": web_search,
                    "searched": state.searched,
                }
            )
        return parts

    def _build_agentic_parts() -> list[dict[str, Any]]:
        """Assemble persisted parts for an agentic turn, grouped by subagent (T3).

        For each subagent in first-seen order: a `subagent` marker part (carrying
        its role + per-subagent cost + outcome), then its reasoning (if any), its
        tool transcript, status/sources (FE-001), and its answer text — every
        part tagged with `subagentId`. Optionally appends an
        `agentic_run_summary` when the run was partial (FE-015).
        """
        parts: list[dict[str, Any]] = []
        for subagent_id in state.scope_order:
            acc = state.scopes[subagent_id]
            part_attribution: ModelAttribution | None = None
            if acc.usage.input_tokens or acc.usage.output_tokens or acc.cost_usd:
                # Price/attribute on the binding that actually served (FE-009).
                attr_binding = binding
                if (
                    acc.substitution is not None
                    and fallback_binding is not None
                ):
                    attr_binding = fallback_binding
                # Verifier is fresh-context (no attachments); never inherit turn
                # image pricing. Every other phase does send them, so it is
                # charged for them. Prefer SubagentDone.cost_usd when present.
                attr_image_count = turn_money.phase_image_count(subagent_id, acc.role)
                breakdown = compute_cost_breakdown(
                    usage=acc.usage,
                    binding=attr_binding,
                    image_count=attr_image_count,
                    now=turn_money.billed_at,
                )
                settled_cost = acc.cost_usd
                if settled_cost is None:
                    settled_cost = acc.usage.priced_cost_usd
                if (
                    settled_cost is not None
                    and float(settled_cost) != breakdown.subtotal_usd
                ):
                    breakdown = breakdown.model_copy(
                        update={
                            "subtotal_usd": float(settled_cost),
                            "session_surcharge_usd": 0.0,
                        }
                    )
                part_attribution = build_attribution(
                    requested_tier_id=requested_tier_id,
                    binding=attr_binding,
                    breakdown=breakdown,
                    cost_confidence="exact",
                    is_byok=(
                        fallback_api_key is not None
                        if attr_binding is fallback_binding
                        else is_byok_turn
                    ),
                    substitution=acc.substitution,
                    substituted_provider=acc.substituted_provider,
                    substituted_model=acc.substituted_model,
                    substituted_display_label=acc.substituted_display_label,
                )
            parts.append(
                SubagentPart(
                    subagent_id=subagent_id,
                    label=acc.label,
                    role=acc.role,
                    cost_usd=acc.cost_usd,
                    attribution=part_attribution,
                    outcome=acc.outcome,
                ).model_dump(by_alias=True, exclude_none=True)
            )
            if acc.reasoning:
                parts.append(
                    ReasoningPart(
                        text="".join(acc.reasoning),
                        duration_sec=acc.reasoning_duration_sec,
                        subagent_id=subagent_id,
                    ).model_dump(by_alias=True, exclude_none=True)
                )
            parts.extend(acc.tool_parts)
            if acc.latest_status is not None:
                status_label, _status_state = acc.latest_status
                parts.append(
                    StatusPart(
                        label=status_label,
                        state="done",
                        subagent_id=subagent_id,
                    ).model_dump(by_alias=True, exclude_none=True)
                )
            if acc.saw_sources or (web_search and acc.search_items):
                parts.append(
                    SourcesPart(
                        items=list(acc.search_items),
                        requested=web_search or acc.saw_sources,
                        searched=acc.searched,
                        subagent_id=subagent_id,
                    ).model_dump(by_alias=True, exclude_none=True)
                )
            parts.append(
                TextPart(
                    text="".join(acc.answer), subagent_id=subagent_id
                ).model_dump(by_alias=True, exclude_none=True)
            )
        if state.run_summary is not None:
            parts.append(
                state.run_summary.model_dump(by_alias=True, exclude_none=True)
            )
        return parts

    async def _persist_assistant(
        *,
        status: str,
        attribution: ModelAttribution,
        session: AsyncSession | None = None,
        commit: bool = True,
        cost_usd: float | None = None,
        pause_receipt: RunReceipt | None = None,
        error_envelope: ErrorEnvelope | None = None,
    ) -> UUID | None:
        if is_temporary or conversation_id is None:
            return None
        parts = sanitize_message_parts_for_api(_build_parts())
        # Stop-path uses a fresh session (passed via `session=`); terminal-success
        # reuses the request-scoped `db`. Asymmetry: at disconnect the request
        # lifecycle is winding down and the route's get_db cleanup may
        # double-commit, so we decouple by opening a new session for stopped.
        target_session = session if session is not None else db
        server_state: dict[str, Any] | None = None
        if pending_server_continuations:
            server_state = {}
            for call_id, blob in pending_server_continuations.items():
                server_state = put_continuation_in_server_state(
                    server_state, call_id, blob
                )
        # B4/B5: ledger seeds beside continuations (sanitize strips tool-input).
        # AC-02: `pause_receipt` rides along on the SAME server-only blob so a
        # resume restores the run's exact already-billed floor instead of
        # reconstructing it from the scalar seeds. Only a paused row passes one —
        # a `done` / `stopped` row has nothing to resume into.
        if (
            pending_planner_cost_usd > 0.0
            or pending_planner_usage is not None
            or pending_prior_run_cost_usd > 0.0
            or pending_prior_run_usage is not None
            or pending_orchestration_mode is not None
            or pause_receipt is not None
        ):
            server_state = put_run_ledger_in_server_state(
                server_state,
                planner_cost_usd=pending_planner_cost_usd or None,
                planner_usage=pending_planner_usage,
                prior_run_cost_usd=pending_prior_run_cost_usd or None,
                prior_run_usage=pending_prior_run_usage,
                orchestration_mode=pending_orchestration_mode,
                run_receipt=pause_receipt,
            )
        if error_envelope is not None:
            server_state = put_error_envelope_in_server_state(
                server_state, error_envelope
            )
        attribution_payload = attribution.model_dump(by_alias=True, exclude_none=True)
        turn_money.mark_own_key_share(attribution_payload, cost_usd)
        persist_status = status
        persist_parts = parts
        persist_cost = cost_usd
        persist_server_state = server_state
        if continue_target_id is not None:
            target = await messages_repo.get_by_id(target_session, continue_target_id)
            base = continue_base(target.server_state) if target is not None else None
            if target is not None and base is not None:
                persist_parts = merge_continue_parts(base.get("parts"), parts)
                billed = call_was_billed(attribution_payload, cost_usd)
                persist_cost = added_cost_usd(
                    base.get("costUsd"), cost_usd if billed else 0.0
                )
                attribution_payload = merge_continue_attribution(
                    base.get("attribution"),
                    attribution_payload,
                    total_cost=persist_cost,
                    call_cost=cost_usd,
                )
                if persist_status == "error":
                    persist_status = "stopped"
                    persist_server_state = (
                        dict(base["serverState"])
                        if isinstance(base.get("serverState"), dict)
                        else None
                    )
                persist_server_state = finish_continue_attempt(
                    persist_server_state
                    if persist_server_state is not None
                    else (
                        dict(target.server_state)
                        if isinstance(target.server_state, dict)
                        else None
                    ),
                    client_message_id=continue_client_message_id or target.id,
                    fingerprint=continue_fingerprint,
                    status=persist_status
                    if persist_status in {"done", "stopped", "awaiting_approval"}
                    else "stopped",
                    replay_parts=parts,
                    replay_attribution=attribution.model_dump(
                        by_alias=True, exclude_none=True
                    ),
                )
        row: Message | None = None
        write_id = continue_target_id or precreated_assistant_id
        if write_id is not None:
            # Regenerate / continue claimed this row, and its client message id,
            # before the provider call. Update it in place so the attempt id
            # stays on the one assistant the ledger charges.
            row = await messages_repo.update_assistant_message(
                target_session,
                message_id=write_id,
                parts=persist_parts,
                status=persist_status,
                attribution=attribution_payload,
                cost_usd=persist_cost,
                server_state=persist_server_state,
            )
        if row is None:
            row = await messages_repo.create_assistant_message(
                db=target_session,
                conversation_id=conversation_id,
                parts=persist_parts,
                status=persist_status,
                attribution=attribution_payload,
                responds_to_message_id=user_message_id,
                cost_usd=persist_cost,
                server_state=persist_server_state,
            )
        # When the caller owns the session (stop/fresh-session case, commit=False)
        # we only flush here and let the caller commit AFTER bumping usage, so the
        # assistant row and the meter increment land in ONE commit. The
        # terminal-success path passes no session and commits here as before.
        if commit:
            await target_session.commit()
        else:
            await target_session.flush()
        return row.id

    terminal_assistant_statuses = frozenset(
        {"done", "stopped", "error", "awaiting_approval"}
    )

    async def _terminal_assistant_row(session: AsyncSession) -> Message | None:
        """The assistant this turn already finalized, if a repeat finalizer runs.

        A prior paused row for the same user message is a different turn and
        must not suppress this one.
        """
        if continue_target_id is not None:
            row = await messages_repo.get_by_id(session, continue_target_id)
            if row is not None and continue_base(row.server_state) is None:
                attempt_status = row.status
                if attempt_status in terminal_assistant_statuses:
                    return row
            return None
        if precreated_assistant_id is not None:
            row = await messages_repo.get_by_id(session, precreated_assistant_id)
            if (
                row is not None
                and row.role == "assistant"
                and row.status in terminal_assistant_statuses
            ):
                return row
            return None
        if stream_id is None:
            return None
        stream_row = await streams_repo.get_by_id(session, stream_id=stream_id)
        if stream_row is None or stream_row.message_id is None:
            return None
        linked = await messages_repo.get_by_id(session, stream_row.message_id)
        if linked is not None and linked.status in terminal_assistant_statuses:
            return linked
        return None

    def _delivery_error_envelope() -> ErrorEnvelope:
        return ErrorEnvelope(
            code="PROVIDER_UPSTREAM",
            severity="error",
            title="Streaming failed",
            body="The provider stream errored.",
        )

    async def _commit_boundary_outcome(
        *,
        status: Literal["stopped", "error"],
        envelope: ErrorEnvelope | None = None,
    ) -> None:
        """Persist a stopped or failed turn once, with usage in the same commit.

        A repeated finalizer, or a replay that never reaches this function,
        must not increment usage again. The first durable status wins.
        """
        if turn_lifecycle.committed:
            return
        if is_temporary or conversation_id is None:
            if is_temporary:
                _breakdown, _turn_cost, billable_cost = turn_money.boundary_money()
                try:
                    await db.commit()
                except Exception as commit_exc:
                    log.warning(
                        "stream.boundary_request_commit_failed", exc_info=commit_exc
                    )
                async with turn_runtime.session_factory() as fresh_db:
                    await _record_temporary_usage(
                        fresh_db, cost_usd=billable_cost
                    )
                    await fresh_db.commit()
            turn_lifecycle.record_commit(status)
            return
        if agentic_active:
            mark_unfinished_subagents_stopped(state.scopes)
        _breakdown, _turn_cost, billable_cost = turn_money.boundary_money()
        attribution = build_attribution(
            requested_tier_id=requested_tier_id,
            binding=binding,
            breakdown=_breakdown,
            cost_confidence="estimate",
            is_byok=is_byok_turn,
            substitution=state.substitution,
            substituted_provider=state.substituted_provider,
            substituted_model=state.substituted_model,
            substituted_display_label=state.substituted_display_label,
            memory_applied=memory_applied_count,
            memory_fact_ids=memory_fact_ids_applied,
        )
        try:
            await db.commit()
        except Exception as commit_exc:
            log.warning("stream.boundary_request_commit_failed", exc_info=commit_exc)
        assistant_id: UUID | None = None
        async with turn_runtime.session_factory() as fresh_db:
            existing = await _terminal_assistant_row(fresh_db)
            if existing is not None:
                assistant_id = existing.id
            else:
                assistant_id = await _persist_assistant(
                    status=status,
                    attribution=attribution,
                    session=fresh_db,
                    commit=False,
                    cost_usd=billable_cost,
                    error_envelope=envelope if status == "error" else None,
                )
                if user_id is not None:
                    await usage_repo.increment_for_period(
                        fresh_db,
                        user_id=user_id,
                        cost_usd_delta=turn_money.platform_share_usd(billable_cost),
                        is_byok=is_byok_turn,
                        monthly_quota_usd=(
                            monthly_quota_usd_override
                            if monthly_quota_usd_override is not None
                            else get_settings().usage_budget_usd
                        ),
                        reference_type="message",
                        reference_id=(
                            str(assistant_id) if assistant_id is not None else None
                        ),
                    )
                    await analytics_repo.record(
                        fresh_db,
                        user_id=user_id,
                        event_type="response.terminal",
                        properties=_terminal_properties(
                            terminal_status=status,
                            attribution=attribution,
                            message_id=assistant_id,
                            cost_usd=billable_cost,
                            error_code=envelope.code if envelope is not None else None,
                        ),
                    )
            if stream_id is not None:
                current = await streams_repo.get_by_id(
                    fresh_db, stream_id=stream_id
                )
                if current is not None and current.status == status:
                    if assistant_id is not None:
                        current.message_id = assistant_id
                        await fresh_db.flush()
                else:
                    await streams_repo.mark_status(
                        fresh_db,
                        stream_id=stream_id,
                        status=status,
                        message_id=assistant_id,
                        release_active_guard=status == "stopped",
                    )
            await fresh_db.commit()
        turn_lifecycle.record_commit(status)

    _boundary_commit["fn"] = _commit_boundary_outcome

    def _terminal_properties(
        *,
        terminal_status: str,
        attribution: ModelAttribution | None = None,
        message_id: UUID | str | None = None,
        cost_usd: float | None = None,
        error_code: str | None = None,
    ) -> dict[str, Any]:
        provider_value = attribution.provider_id if attribution is not None else runtime_provider_id
        props: dict[str, Any] = {
            "terminalStatus": terminal_status,
            "conversationId": str(conversation_id) if conversation_id else None,
            "messageId": str(message_id) if message_id is not None else None,
            "requestedTierId": requested_tier_id,
            "servedTierId": binding.tier.id,
            "providerId": provider_value,
            "isByok": is_byok_turn,
            "ttftMs": state.first_answer_ms,
            "turnMs": int((time.monotonic() - turn_started_at) * 1000),
            "webSearch": web_search,
            "attachmentCount": len(attachments or []),
        }
        if cost_usd is not None:
            props["costUsd"] = cost_usd
        if error_code is not None:
            props["errorCode"] = error_code
        return props

    # AC-11: everything from here to the pump is fallible post-`submitted` setup
    # — approval settlement, the prior-row load, source resolution, pump
    # creation, seeded execution. It used to run OUTSIDE any guard, so a failure
    # returned with the durable `stream` row still `active` and the platform
    # budget still reserved. The shared lifecycle now sees each of those
    # failures as pre-commit, and re-raising keeps a typed `AppError` (a 409
    # settlement conflict) exactly as visible to the route as before.
    seeded_result: ToolResult | None = None
    try:
        if not await _settle_pending_approval():
            return
        provider_iter = await _resolve_provider_iter()
        pump_task = asyncio.create_task(_pump(provider_iter))
        turn_lifecycle.register_producer(pump_task)
        # HITL resume seeding. On a resume POST the route resolved + re-validated
        # the decision into `resume_seed`; emit the corresponding `tool_result`
        # BEFORE consuming the post-approval provider pass so the new assistant
        # row's parts are [tool_result, …answer]. Approve runs the
        # (timeout-wrapped) tool; deny synthesizes a cancelled/rejected result
        # WITHOUT executing — the side effect must never happen on a denial.
        if resume_seed is not None and not resume_seed.is_plan and not resume_seed.is_clarify:
            # BE-007: prefer the route's settled result (already claimed/executed).
            if resume_seed.settled_result is not None:
                settled = resume_seed.settled_result
                seeded_result = ToolResult(
                    tool_call_id=getattr(settled, "tool_call_id", resume_seed.tool_call_id),
                    name=getattr(settled, "name", resume_seed.name),
                    label=resume_seed.label,
                    status=getattr(settled, "status", "succeeded"),
                    approval_state=getattr(settled, "approval_state", "approved"),
                    summary=getattr(settled, "summary", None),
                    output=getattr(settled, "output", None) or None,
                    error=getattr(settled, "error", None),
                )
            elif resume_seed.decision == "approve":
                exec_result = await execute_tool(
                    ToolCallRequest(
                        id=resume_seed.tool_call_id,
                        name=resume_seed.name,
                        input=resume_seed.input or {},
                        approval_state="approved",
                    )
                )
                seeded_result = ToolResult(
                    tool_call_id=exec_result.tool_call_id,
                    name=exec_result.name,
                    label=resume_seed.label,
                    status=exec_result.status,
                    approval_state="approved",
                    summary=exec_result.summary,
                    output=exec_result.output or None,
                    error=exec_result.error,
                )
            else:
                seeded_result = ToolResult(
                    tool_call_id=resume_seed.tool_call_id,
                    name=resume_seed.name,
                    label=resume_seed.label,
                    status="cancelled",
                    approval_state="rejected",
                    summary="User denied the tool call.",
                    error="User denied the tool call.",
                )
            # AC-03: a seeded result is a durable tool mutation like any other, so
            # it folds through the SAME reducer. Appending the part here instead
            # left a second tool-mutation path — the one place a `tool_result`
            # reached the persisted transcript without the fold ever seeing it.
            _fold(seeded_result)
    except BaseException as setup_exc:
        if isinstance(setup_exc, asyncio.CancelledError):
            await _commit_boundary_outcome(status="stopped")
        elif not isinstance(setup_exc, AppError):
            await _commit_boundary_outcome(
                status="error",
                envelope=_delivery_error_envelope(),
            )
        else:
            await _drop_unfilled_attempt()
        await turn_lifecycle.source_failed(setup_exc)
        await turn_lifecycle.close()
        raise
    if seeded_result is not None:
        # Delivery, deliberately outside the setup guard: the seeded result is
        # durable before the first provider event either way, and a sink failure
        # here is a delivery failure, not a source one. Encoded exactly as the
        # live driver encodes a provider `ToolResult`.
        try:
            yield encode_tool_result(
                ToolResultEvent.model_validate(
                    tool_result_part(seeded_result).model_dump(
                        by_alias=True, exclude_none=True
                    )
                )
            )
        except BaseException as delivery_exc:
            await _delivery_interrupted(delivery_exc)
            raise

    try:
        while True:
            # Tear down on EITHER a server-side stop request (the dedicated stop
            # endpoint set the in-process signal for this stream_id) OR the
            # client closing the socket (disconnect). Both persist the same
            # `status="stopped"` row.
            if (
                stream_id is not None and await is_stop_requested_async(stream_id)
            ) or await request.is_disconnected():
                # AC-11: the lifecycle owns the registered pump. It suppresses
                # only the CancelledError from this cancel; the pump forwards
                # real provider exceptions through the queue (drained below), so
                # nothing genuine is hidden.
                await turn_lifecycle.cancel_registered()
                # Drain any events the pump already enqueued before cancel —
                # the pump may have pushed a final UsageUpdate / Complete that
                # we'd otherwise lose, leaving the turn's usage empty on stopped.
                # AC-03: FIFO, through the SAME fold the live driver uses, with
                # every outbound effect and pause hint discarded.
                while not queue.empty():
                    drained = queue.get_nowait()
                    if drained is None or isinstance(drained, _PumpError):
                        # Disconnect takes precedence over a late provider
                        # error: we're persisting `stopped`, not erroring, so
                        # a forwarded `_PumpError` is dropped here.
                        continue
                    _fold(drained)
                # Pump cancel acloses the orchestrator before in-flight workers'
                # SubagentDone(stopped) can be yielded onto this queue. Mark any
                # scope that never received Done as stopped so persist does not
                # default it to succeeded.
                if agentic_active:
                    mark_unfinished_subagents_stopped(state.scopes)
                # An abrupt stop is the one boundary with no exact authority: the
                # orchestrator never reached a receipt-bearing `RunCost`, so
                # `TurnMoney.boundary_money` falls through to its named estimate
                # over the settled phase facts the fold already holds.
                breakdown, turn_cost, billable_cost = turn_money.boundary_money()
                attribution = build_attribution(
                    requested_tier_id=requested_tier_id,
                    binding=binding,
                    breakdown=breakdown,
                    cost_confidence="estimate",
                    is_byok=is_byok_turn,
                    substitution=state.substitution,
                    substituted_provider=state.substituted_provider,
                    substituted_model=state.substituted_model,
                    substituted_display_label=state.substituted_display_label,
                    memory_applied=memory_applied_count,
                    memory_fact_ids=memory_fact_ids_applied,
                )
                # End the request session's open transaction first. It can
                # hold a read transaction (e.g. the resume path reads the
                # paused row after the route's commit), and on SQLite a reader
                # blocks the fresh session's commit below until the lock times
                # out — losing the stopped row. Committing here is what
                # `get_db` would do at the end of the request anyway.
                try:
                    await db.commit()
                except Exception as commit_exc:
                    log.warning("stream.stop_request_commit_failed", exc_info=commit_exc)
                # Use a fresh session for stop-path persist (see helper docstring).
                # The assistant row and the usage_rollup bump land in ONE commit:
                # the persist flushes (commit=False), the meter bumps, then a
                # single fresh_db.commit() makes both durable atomically. Mirrors
                # the happy path (bump BEFORE its single commit) so a crash
                # between writes can never persist a stopped row without usage.
                async with turn_runtime.session_factory() as fresh_db:
                    stopped_assistant_id = await _persist_assistant(
                        status="stopped",
                        attribution=attribution,
                        session=fresh_db,
                        commit=False,
                        cost_usd=billable_cost,
                    )
                    # Stopped turn still cost partial tokens -- bump the meter.
                    # Temporary chats skip the assistant row and still record
                    # usage. Saved chats increment only with a real conversation.
                    if is_temporary:
                        await _record_temporary_usage(
                            fresh_db, cost_usd=billable_cost
                        )
                    elif conversation_id is not None and user_id is not None:
                        await usage_repo.increment_for_period(
                            fresh_db,
                            user_id=user_id,
                            cost_usd_delta=turn_money.platform_share_usd(billable_cost),
                            is_byok=is_byok_turn,
                            monthly_quota_usd=(
                                monthly_quota_usd_override
                                if monthly_quota_usd_override is not None
                                else get_settings().usage_budget_usd
                            ),
                            reference_type="message",
                            reference_id=(
                                str(stopped_assistant_id)
                                if stopped_assistant_id is not None
                                else None
                            ),
                        )
                        await analytics_repo.record(
                            fresh_db,
                            user_id=user_id,
                            event_type="response.terminal",
                            properties=_terminal_properties(
                                terminal_status="stopped",
                                attribution=attribution,
                                message_id=stopped_assistant_id,
                                cost_usd=billable_cost,
                            ),
                        )
                    # Land the durable stream lifecycle in the SAME commit as the
                    # stopped assistant row + meter bump. `message_id` points at
                    # the just-persisted assistant row (may be None for
                    # temporary, but the stop path only runs non-temporary
                    # streams).
                    if stream_id is not None:
                        await streams_repo.mark_status(
                            fresh_db,
                            stream_id=stream_id,
                            status="stopped",
                            message_id=stopped_assistant_id,
                        )
                    await fresh_db.commit()
                # AC-11: the durable stopped result is latched here, so the
                # `finally` cleanup (and any later delivery failure) cannot
                # rewrite it. The lifecycle drops the live stop signal.
                turn_lifecycle.record_commit("stopped")
                # M4: stop-path turn log at warn level with cost_confidence=estimate.
                _struct_log.warning(
                    "turn.stopped",
                    status="stopped",
                    conversation_id=str(conversation_id) if conversation_id else None,
                    turn_ms=int((time.monotonic() - turn_started_at) * 1000),
                    prompt_tokens=state.usage.input_tokens,
                    completion_tokens=state.usage.output_tokens,
                    reasoning_tokens=state.usage.reasoning_tokens,
                    cost_usd=breakdown.subtotal_usd,
                    cost_confidence="estimate",
                    is_byok=is_byok_turn,
                    tier_id=binding.tier.id,
                    provider_id=attribution.provider_id,
                    provider_label=attribution.provider_label,
                )
                return  # No terminal on disconnect (socket closed).

            try:
                await _maybe_heartbeat_stream()
                ev = await asyncio.wait_for(queue.get(), timeout=0.1)
            except TimeoutError:
                continue
            if ev is None:
                if _fallback_pending(None):
                    # The primary pump exhausted with `None` only AFTER a
                    # retryable `_PumpError` set up a pending retry below; this
                    # branch is unreachable in practice because `_PumpError`
                    # arrives before its terminal `None`. Kept defensive.
                    continue
                break  # Provider exhausted.
            if isinstance(ev, _PumpError):
                # Provider raised mid-stream. Phase 2: if this is a retryable
                # error that arrived BEFORE any token/content was emitted, and a
                # fallback route is available and we haven't already retried,
                # tear down the first pump and restart on the fallback route —
                # exactly once. Otherwise re-raise into the top-level
                # `except Exception` so we emit an `error` frame and persist
                # the partial answer as `status=error`.
                if _fallback_pending(ev.exc):
                    fallback_attempted = True
                    # Drain the pump's terminal `None` (the pump always enqueues
                    # one after the error) so the queue is clean before restart.
                    with contextlib.suppress(asyncio.CancelledError):
                        await pump_task
                    while not queue.empty():
                        leftover = queue.get_nowait()
                        if not (leftover is None or isinstance(leftover, _PumpError)):
                            # Defensive: a retryable pre-token error means no
                            # real events preceded it, but never fold a stray
                            # event in — that would defeat the no-output gate.
                            pass
                    # Rebind the working route to the fallback. `fallback_binding`
                    # is non-None here (checked in `_fallback_pending`).
                    assert fallback_binding is not None
                    binding = fallback_binding
                    # `TurnMoney` holds the same working route, so the pricers
                    # and the admission estimate follow the rebind too.
                    turn_money.rebind(fallback_binding)
                    runtime_provider_id = (
                        fallback_provider_id or fallback_binding.provider_id
                    )
                    active_api_key = fallback_api_key
                    is_byok_turn = active_api_key is not None
                    # Build the provider for the fallback route. The fallback may
                    # be a DIFFERENT backend (e.g. deepseek→anthropic), so we
                    # cannot reuse the primary provider object — that would send
                    # the fallback model id to the wrong API. Constructing the
                    # provider for an already-chosen route is not routing policy;
                    # all selection happened in the route's `_select_fallback_route`.
                    active_provider = build_provider(
                        get_settings(),
                        provider_id=runtime_provider_id,
                        api_key=active_api_key,
                    )
                    # Surface the substitution. Prefer the caller's explicit
                    # reason, but a RATE_LIMITED primary error reads as
                    # `rate_limited` so the wire reason matches the cause.
                    if (
                        isinstance(ev.exc, AppError)
                        and ev.exc.envelope.code == "RATE_LIMITED"
                    ):
                        state.substitution = "rate_limited"
                    else:
                        state.substitution = fallback_substitution or "provider_fallback"
                    _struct_log.warning(
                        "turn.provider_fallback",
                        conversation_id=str(conversation_id) if conversation_id else None,
                        fallback_provider_id=runtime_provider_id,
                        reason_code=state.substitution,
                    )
                    provider_iter = await _resolve_provider_iter()
                    pump_task = asyncio.create_task(_pump(provider_iter))
                    turn_lifecycle.register_producer(pump_task)
                    continue
                raise ev.exc

            # AC-03: ONE fold owns every durable mutation, and the stopped drain
            # runs the same one. Everything below this call is delivery and
            # control — SSE frames, the reasoning wire gates, planner-seed
            # harvesting, continuation pinning, pause latching, and per-worker
            # attribution projection — which is exactly what a stopped drain
            # must NOT do.
            scope_was_open = (
                isinstance(ev, SubagentDone) and ev.subagent_id in state.scopes
            )
            _fold(ev)

            if isinstance(ev, ReasoningDelta):
                yield encode_reasoning_delta(
                    ReasoningDeltaEvent(text=ev.text, subagent_id=ev.subagent_id)
                )
            elif isinstance(ev, ReasoningDone):
                # Agentic turns interleave multiple subagents, each with its own
                # reasoning block, so the single-shot global gate doesn't apply —
                # relay every `reasoning_done` (tagged with subagent_id when set).
                # The non-agentic path keeps the exactly-one invariant.
                if agentic_active:
                    yield encode_reasoning_done(
                        ReasoningDoneEvent(subagent_id=ev.subagent_id)
                    )
                elif not emitted_reasoning_done:
                    yield encode_reasoning_done(
                        ReasoningDoneEvent(subagent_id=ev.subagent_id)
                    )
                    emitted_reasoning_done = True
            elif isinstance(ev, StatusUpdate):
                # Web-search status line (reuses the existing `status` SSE event).
                yield encode_status(
                    StatusEvent(label=ev.label, state=ev.state, subagent_id=ev.subagent_id)
                )
            elif isinstance(ev, Sources):
                # Resolved citation list. `requested` mirrors whether web search
                # was effective for the turn (it is, here) so the FE can tell
                # grounded from ungrounded on the live stream.
                yield encode_sources(
                    SourcesEvent(
                        items=list(ev.items),
                        requested=web_search,
                        searched=True,
                        subagent_id=ev.subagent_id,
                    )
                )
            elif isinstance(ev, ToolCall):
                # B4: harvest planner spend from reserved tool-input before
                # sanitize-on-persist strips RESERVED_CONTROL_KEYS from parts.
                # Delivery-side on purpose: a stopped drain takes no seeds.
                raw_input = ev.input if isinstance(ev.input, dict) else None
                if raw_input is not None:
                    stamped_cost = raw_input.get("plannerCostUsd")
                    if stamped_cost is None:
                        stamped_cost = raw_input.get("planner_cost_usd")
                    if stamped_cost is not None:
                        try:
                            cost_val = float(stamped_cost)
                        except (TypeError, ValueError):
                            cost_val = 0.0
                        if cost_val > pending_planner_cost_usd:
                            pending_planner_cost_usd = cost_val
                    stamped_usage = raw_input.get("plannerUsage")
                    if stamped_usage is None:
                        stamped_usage = raw_input.get("planner_usage")
                    if isinstance(stamped_usage, dict):
                        pending_planner_usage = usage_from_wire(stamped_usage)
                yield encode_tool_call(
                    ToolCallEvent.model_validate(
                        tool_call_part(ev).model_dump(by_alias=True, exclude_none=True)
                    )
                )
            elif isinstance(ev, ToolResult):
                yield encode_tool_result(
                    ToolResultEvent.model_validate(
                        tool_result_part(ev).model_dump(by_alias=True, exclude_none=True)
                    )
                )
            elif isinstance(ev, AwaitingApproval):
                # HITL pause. The gated `tool_call` part (awaiting_approval /
                # pending) was already emitted via the ToolCall branch above. Flag
                # the pause and break — this is NOT an error, so it must NOT route
                # through the fallback / `_PumpError` path. Post-loop branching on
                # `paused` ends the turn in `awaiting_approval`.
                # H-012: store continuation in server_state (not tool input).
                if ev.continuation is not None:
                    # H-002 / AR-006: pin *served* route identity onto the durable
                    # checkpoint (not just the requested tier). Fallback workers
                    # pin the fallback binding so resume cannot silently switch.
                    #
                    # FL-32: these are truthiness checks, not `setdefault`.
                    # `serialize_continuation` emits `orchestrationMode` /
                    # `tierId` / `providerId` / `modelId` unconditionally as
                    # `None`, so the key is always present and `setdefault` never
                    # fired — the whole AR-006 pin (and its three route guards)
                    # was inert.
                    cont_blob = dict(ev.continuation)
                    if agentic_mode is not None and not cont_blob.get("orchestrationMode"):
                        cont_blob["orchestrationMode"] = agentic_mode
                    used_fb = bool(
                        cont_blob.get("pausedWorkerUsedFallback")
                        or cont_blob.get("paused_worker_used_fallback")
                    )
                    if used_fb and fallback_binding is not None:
                        cont_blob["tierId"] = fallback_binding.tier.id
                        cont_blob["providerId"] = (
                            fallback_provider_id or fallback_binding.provider_id
                        )
                        cont_blob["modelId"] = fallback_binding.model_id
                        # FL-30: a live pause must stay non-terminal (B15), so it
                        # never gets a `SubagentDone` to carry the served route.
                        # Stamp the substitution onto the scope instead — the
                        # estimate then prices this worker with the fallback
                        # pricer (matching the orchestrator's
                        # `pausedWorkerCostUsd`, so nothing is left unbilled) and
                        # `_build_agentic_parts` attributes it to the model that
                        # actually served.
                        if agentic_active and ev.subagent_id is not None:
                            paused_acc = state.scope(ev.subagent_id)
                            paused_acc.substitution = (
                                fallback_substitution or "provider_fallback"
                            )
                            paused_acc.substituted_provider = (
                                fallback_provider_id or fallback_binding.provider_id
                            )
                            paused_acc.substituted_model = fallback_binding.model_id
                            paused_acc.substituted_display_label = (
                                fallback_binding.model_label
                                or fallback_binding.model_id
                            )
                    else:
                        if not cont_blob.get("tierId"):
                            cont_blob["tierId"] = binding.tier.id
                        if not cont_blob.get("providerId"):
                            cont_blob["providerId"] = provider_id or binding.provider_id
                        if not cont_blob.get("modelId"):
                            cont_blob["modelId"] = binding.model_id
                    pending_server_continuations[ev.tool_call_id] = cont_blob
                    # Strip any legacy embedding from in-memory tool parts.
                    target_parts = (
                        state.scope(ev.subagent_id).tool_parts
                        if agentic_active and ev.subagent_id is not None
                        else state.tool_parts
                    )
                    for part in target_parts:
                        if (
                            part.get("type") == "tool_call"
                            and part.get("id") == ev.tool_call_id
                        ):
                            inp = dict(part.get("input") or {})
                            inp.pop(CONTINUATION_INPUT_KEY, None)
                            part["input"] = strip_reserved_keys(inp)
                            break
                paused = True
                paused_tool_call_id = ev.tool_call_id
                break
            elif isinstance(ev, AnswerDelta):
                # Wire gate: exactly one `reasoning_done` and it precedes the
                # first answer, for a provider that streamed reasoning and then
                # jumped straight to prose. (Skipped for agentic turns — each
                # subagent emits its own `reasoning_done`.)
                if not agentic_active and state.reasoning and not emitted_reasoning_done:
                    yield encode_reasoning_done(ReasoningDoneEvent())
                    emitted_reasoning_done = True
                yield encode_answer_delta(
                    AnswerDeltaEvent(text=ev.text, subagent_id=ev.subagent_id)
                )
            elif isinstance(ev, SubagentStarted):
                yield encode_subagent_started(
                    SubagentStartedEvent(
                        subagent_id=ev.subagent_id, label=ev.label, role=ev.role
                    )
                )
            elif isinstance(ev, SubagentDone):
                done_attribution: ModelAttribution | None = None
                # The fold opens a scope for an untracked done so both drivers
                # persist it identically; the WIRE projection still only
                # attributes a worker this stream actually watched start.
                if scope_was_open and (
                    ev.usage.input_tokens
                    or ev.usage.output_tokens
                    or (ev.cost_usd is not None and ev.cost_usd > 0)
                ):
                    attr_binding = binding
                    if ev.substitution is not None and fallback_binding is not None:
                        attr_binding = fallback_binding
                    # Verifier is fresh-context (no attachments); never inherit
                    # turn image pricing. Every other phase does send them, so it
                    # is charged for them. Prefer authoritative
                    # SubagentDone.cost_usd when present.
                    attr_image_count = turn_money.phase_image_count(
                        ev.subagent_id, ev.role
                    )
                    breakdown = compute_cost_breakdown(
                        usage=ev.usage,
                        binding=attr_binding,
                        image_count=attr_image_count,
                        now=turn_money.billed_at,
                    )
                    settled_cost = ev.cost_usd
                    if settled_cost is None:
                        settled_cost = ev.usage.priced_cost_usd
                    if (
                        settled_cost is not None
                        and float(settled_cost) != breakdown.subtotal_usd
                    ):
                        breakdown = breakdown.model_copy(
                            update={
                                "subtotal_usd": float(settled_cost),
                                "session_surcharge_usd": 0.0,
                            }
                        )
                    done_attribution = build_attribution(
                        requested_tier_id=requested_tier_id,
                        binding=attr_binding,
                        breakdown=breakdown,
                        cost_confidence="exact",
                        is_byok=(
                            fallback_api_key is not None
                            if attr_binding is fallback_binding
                            else is_byok_turn
                        ),
                        substitution=ev.substitution,
                        substituted_provider=ev.substituted_provider,
                        substituted_model=ev.substituted_model,
                        substituted_display_label=ev.substituted_display_label,
                    )
                yield encode_subagent_done(
                    SubagentDoneEvent(
                        subagent_id=ev.subagent_id,
                        label=ev.label,
                        role=ev.role,
                        cost_usd=ev.cost_usd,
                        outcome=ev.outcome,
                        attribution=done_attribution,
                        substitution=ev.substitution,
                        substituted_provider=ev.substituted_provider,
                        substituted_model=ev.substituted_model,
                        substituted_display_label=ev.substituted_display_label,
                    )
                )
            elif isinstance(ev, RunCost):
                # Running run-cost subtotal vs the configured cap (M3 scaffold).
                # The receipt the fold just banked never rides the wire; the FE
                # meter reads these scalars, persistence reads the receipt.
                yield encode_run_cost(
                    RunCostEvent(
                        subtotal_usd=ev.subtotal_usd,
                        cap_usd=ev.cap_usd,
                        confidence=ev.confidence,
                        phase=ev.phase,
                        partial=ev.partial,
                        budget_halted=ev.budget_halted,
                        failed_worker_count=ev.failed_worker_count,
                    )
                )
            # `UsageUpdate` and `Complete` are durable-only: the fold above took
            # the usage and the provider-side substitution, and neither has a
            # wire frame of its own.

        # HITL pause terminal. The agent loop hit an approval-gated tool and
        # emitted `AwaitingApproval`; end the turn in the NEW terminal state
        # `awaiting_approval` instead of `done`. The paused state lives entirely
        # in the persisted `tool_call` (awaiting_approval / pending) part — no
        # migration is needed (Message/Stream `status` are free String columns).
        # We persist an ESTIMATE attribution (reuse the stopped-path build) over
        # the tokens consumed up to the pause, bump usage, and RELEASE the
        # single-active-stream guard so the resume POST can open its own stream.
        if paused:
            # FL-28: record the mode this run paused in so the resume POST cannot
            # be talked into a different orchestration mode. Plan-approval,
            # clarify and single-mode pauses carry no continuation blob, so the
            # pin has to live in server_state beside the ledger seeds.
            if agentic_active and agentic_mode is not None:
                pending_orchestration_mode = agentic_mode
            if agentic_active and state.scopes:
                mark_unfinished_subagents_paused(state.scopes)
            # AC-02: when the orchestrator owns this pause its boundary receipt
            # says what the run has cost cumulatively and how much of that has
            # not been charged yet. Only the latter reaches the row and the
            # meter, so a second pause on the same run cannot re-charge the first
            # one's dollars.
            breakdown, turn_cost, pause_billable_cost = turn_money.boundary_money()
            # B4: if tool-input stamp was missing, fall back to planner accumulator.
            if pending_planner_cost_usd <= 0.0 and agentic_active:
                planner_acc = state.scopes.get("planner")
                if planner_acc is not None:
                    if planner_acc.cost_usd is not None and planner_acc.cost_usd > 0:
                        pending_planner_cost_usd = float(planner_acc.cost_usd)
                    if (
                        pending_planner_usage is None
                        and (
                            planner_acc.usage.input_tokens
                            or planner_acc.usage.output_tokens
                            or planner_acc.usage.reasoning_tokens
                            or planner_acc.usage.cached_input_tokens
                        )
                    ):
                        pending_planner_usage = planner_acc.usage
            # B5: single-mode pause ledger for resume seeding.
            # Accumulate across repeated pause cycles — a second pause must not
            # discard the prior_run_* already seeded into this resume turn.
            if agentic_active and agentic_mode == "single":
                primary_acc = state.scopes.get("primary")
                pause_usage = (
                    primary_acc.usage
                    if primary_acc is not None
                    and (
                        primary_acc.usage.input_tokens
                        or primary_acc.usage.output_tokens
                        or primary_acc.usage.reasoning_tokens
                        or primary_acc.usage.cached_input_tokens
                    )
                    else state.usage
                )
                prior_seed_cost = (
                    float(resume_seed.prior_run_cost_usd)
                    if resume_seed is not None
                    else 0.0
                )
                # AC-02: `turn_cost` is already the run's CUMULATIVE total when a
                # boundary receipt carried it, so re-adding the prior seed would
                # bill the pre-pause dollars a second time on the next resume.
                # Without a receipt it is this leg's cost and still needs the seed.
                pending_prior_run_cost_usd = (
                    float(turn_cost or 0.0)
                    if state.receipt is not None
                    else prior_seed_cost + float(turn_cost or 0.0)
                )
                usage_parts: list[UsageUpdate] = []
                if resume_seed is not None and resume_seed.prior_run_usage is not None:
                    usage_parts.append(resume_seed.prior_run_usage)
                if (
                    pause_usage.input_tokens
                    or pause_usage.output_tokens
                    or pause_usage.reasoning_tokens
                    or pause_usage.cached_input_tokens
                ):
                    usage_parts.append(pause_usage)
                if usage_parts:
                    pending_prior_run_usage = UsageUpdate(
                        input_tokens=sum(u.input_tokens for u in usage_parts),
                        output_tokens=sum(u.output_tokens for u in usage_parts),
                        reasoning_tokens=sum(u.reasoning_tokens for u in usage_parts),
                        cached_input_tokens=sum(
                            u.cached_input_tokens for u in usage_parts
                        ),
                    )
            attribution = build_attribution(
                requested_tier_id=requested_tier_id,
                binding=binding,
                breakdown=breakdown,
                cost_confidence="estimate",
                is_byok=is_byok_turn,
                substitution=state.substitution,
                substituted_provider=state.substituted_provider,
                substituted_model=state.substituted_model,
                substituted_display_label=state.substituted_display_label,
                memory_applied=memory_applied_count,
                memory_fact_ids=memory_fact_ids_applied,
            )
            paused_assistant_id: UUID | None = None
            if is_temporary:
                await _record_temporary_usage(db, cost_usd=pause_billable_cost)
                await db.commit()
            elif conversation_id is not None:
                paused_assistant_id = await _persist_assistant(
                    status="awaiting_approval",
                    attribution=attribution,
                    commit=False,
                    cost_usd=pause_billable_cost,
                    pause_receipt=state.receipt,
                )
                if user_id is not None:
                    await usage_repo.increment_for_period(
                        db,
                        user_id=user_id,
                        cost_usd_delta=turn_money.platform_share_usd(pause_billable_cost),
                        is_byok=is_byok_turn,
                        monthly_quota_usd=(
                            monthly_quota_usd_override
                            if monthly_quota_usd_override is not None
                            else get_settings().usage_budget_usd
                        ),
                        reference_type="message",
                        reference_id=(
                            str(paused_assistant_id)
                            if paused_assistant_id is not None
                            else None
                        ),
                    )
                if stream_id is not None:
                    # Release the active-stream guard: the turn is parked awaiting
                    # a human decision, and the resume POST must be allowed to open
                    # its own stream on this conversation.
                    await streams_repo.mark_status(
                        db,
                        stream_id=stream_id,
                        status="awaiting_approval",
                        message_id=paused_assistant_id,
                        release_active_guard=True,
                    )
                await db.commit()
            # AC-11: the pause is durably settled (or deliberately not persisted
            # on a temporary turn) BEFORE the terminal frame goes out, so a sink
            # failure on that frame is post-commit and rewrites nothing.
            turn_lifecycle.record_commit("paused")
            terminal_message_id = (
                str(paused_assistant_id) if paused_assistant_id is not None else str(uuid4())
            )
            _struct_log.info(
                "turn.awaiting_approval",
                status="awaiting_approval",
                conversation_id=str(conversation_id) if conversation_id else None,
                turn_ms=int((time.monotonic() - turn_started_at) * 1000),
                tool_call_id=paused_tool_call_id,
                cost_usd=breakdown.subtotal_usd,
                cost_confidence="estimate",
                is_byok=is_byok_turn,
                tier_id=binding.tier.id,
                provider_id=attribution.provider_id,
                message_id=terminal_message_id,
            )
            yield encode_terminal(
                TerminalEvent(
                    status="awaiting_approval",
                    message_id=terminal_message_id,
                    attribution=attribution,
                )
            )
            return

        # Honesty rule: web search was effective for this turn but
        # NO `Sources` event arrived — the answer is ungrounded. Emit a final
        # `sources` frame with empty items + `requested=True` so the live turn
        # is visibly marked "Answered without live sources" rather than looking
        # cited. The matching empty `SourcesPart` persists via `_build_parts`
        # (gated on `web_search`), so the ungrounded state survives reload,
        # replay, and public share too.
        if web_search and not state.saw_sources:
            yield encode_sources(
                SourcesEvent(items=[], requested=True, searched=state.searched)
            )

        # Provider finished cleanly. AC-02: the terminal receipt is the exact run
        # total, and AR-002 still charges only the not-yet-billed part of it.
        breakdown, turn_cost, billable_cost = turn_money.boundary_money()
        attribution = build_attribution(
            requested_tier_id=requested_tier_id,
            binding=binding,
            breakdown=breakdown,
            cost_confidence="exact",
            is_byok=is_byok_turn,
            substitution=state.substitution,
            substituted_provider=state.substituted_provider,
            substituted_model=state.substituted_model,
            substituted_display_label=state.substituted_display_label,
            memory_applied=memory_applied_count,
            memory_fact_ids=memory_fact_ids_applied,
        )
        if continue_target_id is not None:
            fallback_injected, fallback_subagent_id = False, None
        else:
            fallback_injected, fallback_subagent_id = (
                _inject_empty_reply_fallback_if_needed()
            )
        if fallback_injected:
            if not agentic_active and state.reasoning and not emitted_reasoning_done:
                yield encode_reasoning_done(ReasoningDoneEvent())
                emitted_reasoning_done = True
            if state.first_answer_ms is None:
                state.first_answer_ms = int((time.monotonic() - turn_started_at) * 1000)
            yield encode_answer_delta(
                AnswerDeltaEvent(
                    text=EMPTY_REPLY_FALLBACK,
                    subagent_id=fallback_subagent_id,
                )
            )
        resolved_answer_text = _resolved_main_answer_text()
        # Structured-output boundary validation. No-op unless a `response_format`
        # was requested; then it sets `output_format` and validates the
        # accumulated answer text (JSON parse + optional JSON Schema check),
        # surfacing `output_valid` WITHOUT failing the turn.
        _apply_structured_output(
            attribution,
            response_format=response_format,
            answer_text=resolved_answer_text,
        )

        # Persist the assistant message (skipped for temporary).
        # First-terminal check happens BEFORE the create so we don't count
        # the row we're about to insert. Title autogen:
        # only fire on the FIRST assistant message for the conversation.
        assistant_id: UUID | None = None
        is_first_terminal = False
        if not is_temporary and conversation_id is not None:
            # Title autogen gate: no prior successful or stopped assistant, and
            # either a fresh send or a Retry of a failed first turn. Regen of a
            # previously successful first answer still skips autogen. The write
            # itself also refuses to replace a title the user already set.
            is_first_terminal = (is_initial or retrying_failed_turn) and (
                await messages_repo.count_assistant_messages(db, conversation_id) == 0
            )
            parts = _build_parts()
            attribution_payload = attribution.model_dump(by_alias=True, exclude_none=True)
            persist_parts = parts
            persist_cost = billable_cost
            persist_server_state = None
            turn_money.mark_own_key_share(attribution_payload, billable_cost)
            persist_attribution = attribution_payload
            persist_status = "done"
            if continue_target_id is not None:
                target = await messages_repo.get_by_id(db, continue_target_id)
                base = continue_base(target.server_state) if target is not None else None
                if target is not None and base is not None:
                    empty_continue = not _resolved_main_answer_text()
                    persist_parts = (
                        merge_continue_parts(base.get("parts"), [])
                        if empty_continue
                        else merge_continue_parts(base.get("parts"), parts)
                    )
                    billed = call_was_billed(attribution_payload, billable_cost)
                    persist_cost = added_cost_usd(
                        base.get("costUsd"), billable_cost if billed else 0.0
                    )
                    persist_attribution = merge_continue_attribution(
                        base.get("attribution"),
                        attribution_payload,
                        total_cost=persist_cost,
                        call_cost=billable_cost,
                    )
                    persist_status = "stopped" if empty_continue else "done"
                    persist_server_state = finish_continue_attempt(
                        dict(target.server_state)
                        if isinstance(target.server_state, dict)
                        else None,
                        client_message_id=continue_client_message_id or target.id,
                        fingerprint=continue_fingerprint,
                        status=persist_status,
                        replay_parts=parts,
                        replay_attribution=attribution_payload,
                    )
            row: Message | None = None
            write_id = continue_target_id or precreated_assistant_id
            if write_id is not None:
                row = await messages_repo.update_assistant_message(
                    db,
                    message_id=write_id,
                    parts=persist_parts,
                    status=persist_status,
                    attribution=persist_attribution,
                    cost_usd=persist_cost,
                    server_state=persist_server_state,
                )
            if row is None:
                row = await messages_repo.create_assistant_message(
                    db=db,
                    conversation_id=conversation_id,
                    parts=persist_parts,
                    status="done",
                    attribution=persist_attribution,
                    responds_to_message_id=user_message_id,
                    cost_usd=persist_cost,
                    server_state=persist_server_state,
                )
            # Bump usage_rollup before the commit so both writes land
            # atomically. `user_id` is set on every non-temporary path (the
            # route always passes it for owned conversations). If callers
            # forget to pass it we skip the increment rather than 500 -- the
            # FE meter just stays cold.
            if user_id is not None:
                await usage_repo.increment_for_period(
                    db,
                    user_id=user_id,
                    cost_usd_delta=turn_money.platform_share_usd(billable_cost),
                    is_byok=is_byok_turn,
                    monthly_quota_usd=(
                        monthly_quota_usd_override
                        if monthly_quota_usd_override is not None
                        else get_settings().usage_budget_usd
                    ),
                    reference_type="message",
                    reference_id=str(row.id),
                )
            # Transition the durable stream lifecycle to `done` and point it at
            # the assistant row, within the SAME transaction as the assistant
            # row + meter bump so the whole turn commits atomically.
            if stream_id is not None:
                await streams_repo.mark_status(
                    db,
                    stream_id=stream_id,
                    status="done",
                    message_id=row.id,
                )
            if user_id is not None:
                await analytics_repo.record(
                    db,
                    user_id=user_id,
                    event_type="response.terminal",
                    properties=_terminal_properties(
                        terminal_status="done",
                        attribution=attribution,
                        message_id=row.id,
                        cost_usd=turn_cost,
                    ),
                )
                await analytics_repo.record_once_per_user(
                    db,
                    user_id=user_id,
                    event_type="activation.first_successful_response",
                    properties={
                        "conversationId": str(conversation_id),
                        "messageId": str(row.id),
                        "requestedTierId": requested_tier_id,
                        "servedTierId": binding.tier.id,
                        "providerId": attribution.provider_id,
                        "isByok": is_byok_turn,
                        "costUsd": turn_cost,
                        "ttftMs": state.first_answer_ms,
                    },
                )
            await db.commit()
            assistant_id = row.id

            if is_first_terminal:
                # Fire-and-forget. The task owns its own session; if the
                # worker dies before completion, title stays "New chat" until
                # the next turn re-fires the check (acceptable per plan).
                # Note: we don't `await` here — the streaming response must
                # close immediately after `terminal`. We do hold a reference
                # via a module-level set to keep the task alive against GC
                # in case the asyncio event-loop policy drops weakrefs.
                # The session factory comes from this turn's RuntimeContext, so
                # tests point at the per-test SQLite file. In prod the bind is
                # the process engine; either way the factory targets the right
                # DB.
                task = asyncio.create_task(
                    _autogen_title(
                        conversation_id=conversation_id,
                        user_text=user_text,
                        session_factory=turn_runtime.session_factory,
                        provider_id=runtime_provider_id,
                        api_key=active_api_key,
                    )
                )
                _BG_TASKS.add(task)
                task.add_done_callback(_BG_TASKS.discard)

            # Memory auto-extraction. Fire-and-forget on a clean `done`
            # turn when memory is enabled (the route only sets `memory_enabled`
            # for non-temporary turns). Pulls 0-3 durable facts from the turn
            # into the ledger, bounded per-user. Best-effort: the task owns its
            # own session and swallows errors, so it can never affect this turn.
            if memory_enabled and user_id is not None:
                extract_task = asyncio.create_task(
                    _extract_memory_facts(
                        provider=active_provider,
                        model_id=binding.model_id,
                        api_key=active_api_key,
                        conversation_id=conversation_id,
                        user_id=user_id,
                        user_text=user_text,
                        answer_text=resolved_answer_text,
                        session_factory=turn_runtime.session_factory,
                    )
                )
                _BG_TASKS.add(extract_task)
                extract_task.add_done_callback(_BG_TASKS.discard)
        elif is_temporary:
            await _record_temporary_usage(db, cost_usd=billable_cost)
            await db.commit()

        if continue_target_id is not None and assistant_id is not None:
            stored = await messages_repo.get_by_id(db, assistant_id)
            if stored is not None and isinstance(stored.attribution, dict):
                attribution = ModelAttribution.model_validate(stored.attribution)

        # AC-11: the turn is durably done (or, on a temporary chat, deliberately
        # not persisted) before the terminal frame is delivered. A sink failure
        # from here on is post-commit: it must not re-charge or rewrite status.
        turn_lifecycle.record_commit("done")
        # Terminal frame. For temporary chats the message is never persisted,
        # so we mint a fresh uuid4 per turn — using a constant placeholder
        # would collide across consecutive temp turns in one tab and break
        # FE-side vote/copy actions that key off `messageId`.
        terminal_message_id = str(assistant_id) if assistant_id is not None else str(uuid4())
        # M4: terminal-success turn log. Bound contextvars (request_id,
        # user_id) are merged in automatically; here we add per-turn keys.
        _struct_log.info(
            "turn.done",
            status="done",
            conversation_id=str(conversation_id) if conversation_id else None,
            turn_ms=int((time.monotonic() - turn_started_at) * 1000),
            prompt_tokens=state.usage.input_tokens,
            completion_tokens=state.usage.output_tokens,
            reasoning_tokens=state.usage.reasoning_tokens,
            cost_usd=breakdown.subtotal_usd,
            cost_confidence="exact",
            is_byok=is_byok_turn,
            tier_id=binding.tier.id,
            provider_id=attribution.provider_id,
            provider_label=attribution.provider_label,
            message_id=terminal_message_id,
            empty_reply_retry=state.empty_retry,
            empty_reply_retry_recovered=state.empty_retry_recovered,
        )
        yield encode_terminal(
            TerminalEvent(message_id=terminal_message_id, attribution=attribution)
        )

    except asyncio.CancelledError:
        # Hard cancel: worker shutdown / deploy / ASGI task cancel mid-stream.
        # The turn was interrupted, not failed by the provider, so persist the
        # partial text as `stopped` (matching disconnect/explicit-stop) and
        # leave a committed row alone.
        #
        # A hard worker *crash* (SIGKILL / OOM) delivers no CancelledError, so
        # this never runs and the row would stay `active`. That gap is closed by
        # the orphan-stream reaper (`app.streaming.reaper` +
        # `streams_repo.reap_stale_active`), which sweeps stale `active` rows to
        # `"error"` on startup and on an interval.
        await _commit_boundary_outcome(status="stopped")
        await turn_lifecycle.hard_cancelled()
        # Re-raise so the event loop sees the cancellation rather than
        # swallowing it into a fake `error` envelope. The cleanup above must
        # NEVER suppress the cancellation. The `finally` clause still closes the
        # lifecycle (pump cancel, stop signal, reservation) below.
        raise
    except GeneratorExit:
        if not turn_lifecycle.committed:
            if turn_lifecycle.outcome == "stopped":
                await _commit_boundary_outcome(status="stopped")
            else:
                await _commit_boundary_outcome(
                    status="error",
                    envelope=_delivery_error_envelope(),
                )
        raise
    except Exception as exc:
        # AC-11: the lifecycle owns the registered pump. The provider error is
        # already captured in `exc`; the pump forwards via the queue and never
        # re-raises on await, so no real exception is hidden here.
        await turn_lifecycle.cancel_registered()
        # A model request is told about the model it asked for, also when it
        # was the fallback that failed last.
        if primary_binding.picked is not None and (
            fallback_attempted
            or (isinstance(exc, AppError) and _is_retryable(exc))
        ):
            envelope = unavailable_envelope(
                primary_binding.model_id,
                handler_settings,
                # A temporary chat stores nothing.
                saved=not is_temporary,
                tried=binding if fallback_attempted else None,
                text_appeared=state.first_answer_ms is not None,
                retry_after_ms=(
                    exc.envelope.retry_after_ms if isinstance(exc, AppError) else None
                ),
            )
        elif isinstance(exc, AppError):
            # Provider raised a typed error (e.g. RATE_LIMITED with
            # retryAfterMs); surface its envelope verbatim.
            envelope = exc.envelope
        else:
            # Unknown failure: generic upstream error. Never leak the raw
            # exception text to the client. AR-013: still capture the stack for
            # operators (structured logs / Sentry when configured).
            _struct_log.error(
                "turn.provider_unexpected",
                exc_info=exc,
                conversation_id=str(conversation_id) if conversation_id else None,
                stream_id=str(stream_id) if stream_id is not None else None,
                agentic_mode=agentic_mode,
            )
            envelope = _delivery_error_envelope()
        try:
            await _commit_boundary_outcome(status="error", envelope=envelope)
        except Exception as persist_exc:  # pragma: no cover - defensive
            log.warning("stream.error_persist_failed", exc_info=persist_exc)
            await _drop_unfilled_attempt(preserve_telemetry=True)
        yield encode_error(envelope)
        await turn_lifecycle.source_failed(exc)
        return
    finally:
        # AC-11: one close for every exit — natural `done`, pause, stop,
        # hard cancel, provider error, and the `GeneratorExit` a detached sink
        # throws in at `aclose()`. It cancels and joins the registered pump,
        # drops the live stop signal (the `done` path never cleared it, which
        # leaked a `_STOP_REQUESTS` entry when a late stop had been requested),
        # and releases the platform-budget hold. Idempotent, so a pre-commit
        # failure that already closed here changes nothing the second time.
        await turn_lifecycle.close()


async def run_detached_producer(
    *,
    buffer: ReplayLogBuffer,
    session_factory: async_sessionmaker[AsyncSession],
    provider: Provider,
    binding: TierBinding,
    requested_tier_id: ModelTierId,
    conversation_id: UUID | None,
    user_message_id: UUID,
    user_text: str,
    history: list[ChatMessage],
    is_temporary: bool,
    is_initial: bool = True,
    retrying_failed_turn: bool = False,
    user_id: UUID | None = None,
    api_key: str | None = None,
    provider_id: str | None = None,
    stream_id: UUID | None = None,
    router_substitution: SubstitutionReasonCode | None = None,
    web_search: bool = False,
    response_format: ResponseFormat | None = None,
    attachments: list[AttachmentPayload] | None = None,
    custom_instructions: str | None = None,
    memory_facts: list[str] | None = None,
    memory_fact_ids: list[str] | None = None,
    memory_enabled: bool = False,
    reasoning_effort_override: str | None = None,
    thinking_override: bool | None = None,
    internal_reasoning_effort_override: str | None = None,
    internal_thinking_override: bool | None = None,
    monthly_quota_usd_override: float | None = None,
    fallback_binding: TierBinding | None = None,
    fallback_provider_id: str | None = None,
    fallback_api_key: str | None = None,
    fallback_substitution: SubstitutionReasonCode | None = None,
    tool_approval: ToolApprovalDecision | None = None,
    resume_seed: ResumeToolSeed | None = None,
    agentic_mode: Literal["single", "deep_research"] | None = None,
    budget_headroom_usd: float | None = None,
    requested_agentic_mode: Literal["single", "deep_research"] | None = None,
    agentic_coercion_reason: Literal["entitlement"] | None = None,
    precreated_assistant_id: UUID | None = None,
    continue_target_id: UUID | None = None,
    continue_client_message_id: UUID | None = None,
    continue_fingerprint: dict[str, Any] | None = None,
) -> None:
    """Drive `stream_and_persist` DETACHED from any HTTP connection (flag ON).

    Runs the EXACT same producer body as the flag-off path — same provider pump,
    accumulation, cost ledger, usage rollup, attribution, persistence, title
    autogen — so cost/budget/lifecycle semantics are identical. The only
    differences are structural, not behavioral:

    1. It owns a FRESH DB session (the originating POST request's session closes
       as soon as the POST returns; the producer outlives it). `session_factory`
       is the route-derived factory for the originating request's engine, so
       persistence lands on the right engine in both prod and tests. AC-04: it
       is also the `RuntimeContext` handed to `stream_and_persist`, so the
       detached turn's heartbeat, reservation release, and post-turn tasks use
       that same factory rather than the process-wide one.
    2. It hands `stream_and_persist` a `_NeverDisconnectedRequest`, so a client
       disconnect can NOT tear the turn down. The live cancel paths that remain
       are the dedicated stop endpoint (via `stop_registry`, polled inside
       `stream_and_persist`) and natural completion — exactly the resumable
       semantics.
    3. Instead of yielding wire events to a socket, it APPENDS each event to the
       `ReplayBuffer`, from which the POST connection + any reconnects tail.

    On completion (terminal / stopped / error) — or an unexpected exception — it
    `mark_done`s the buffer so every subscriber drains and closes. ONLY this
    producer persists; subscribers never write to the DB, so a reconnect cannot
    double-persist or double-count.

    AC-11: it also owns the turn's `TurnLifecycle`, built here and passed into
    the generator, so a sink failure and a source failure are reported to ONE
    outcome latch. This wrapper reports; it never selects an outcome itself.
    """
    terminal_kind = "stopped"  # default: no terminal/error frame ⇒ stopped/cancelled
    runtime = RuntimeContext.from_factory(session_factory)
    # AC-11: build the lifecycle BEFORE the generator and hand that exact
    # instance in. `buffer.append()` is this turn's real sink, so its failures
    # have to reach the same object that owns the generator's registered pump,
    # budget reservation and stop signal — which is why this wrapper reports
    # instead of inferring: it never maps a status or writes the DB itself.
    lifecycle = TurnLifecycle(runtime=runtime, stream_id=stream_id, user_id=user_id)
    try:
        async with session_factory() as session:
            producer = stream_and_persist(
                request=_NeverDisconnectedRequest(),  # type: ignore[arg-type]
                db=session,
                runtime=runtime,
                lifecycle=lifecycle,
                provider=provider,
                binding=binding,
                requested_tier_id=requested_tier_id,
                conversation_id=conversation_id,
                user_message_id=user_message_id,
                user_text=user_text,
                history=history,
                is_temporary=is_temporary,
                is_initial=is_initial,
                retrying_failed_turn=retrying_failed_turn,
                user_id=user_id,
                api_key=api_key,
                provider_id=provider_id,
                stream_id=stream_id,
                router_substitution=router_substitution,
                web_search=web_search,
                response_format=response_format,
                attachments=attachments,
                custom_instructions=custom_instructions,
                memory_facts=memory_facts,
                memory_fact_ids=memory_fact_ids,
                memory_enabled=memory_enabled,
                reasoning_effort_override=reasoning_effort_override,
                thinking_override=thinking_override,
                internal_reasoning_effort_override=internal_reasoning_effort_override,
                internal_thinking_override=internal_thinking_override,
                monthly_quota_usd_override=monthly_quota_usd_override,
                fallback_binding=fallback_binding,
                fallback_provider_id=fallback_provider_id,
                fallback_api_key=fallback_api_key,
                fallback_substitution=fallback_substitution,
                tool_approval=tool_approval,
                resume_seed=resume_seed,
                agentic_mode=agentic_mode,
                budget_headroom_usd=budget_headroom_usd,
                requested_agentic_mode=requested_agentic_mode,
                agentic_coercion_reason=agentic_coercion_reason,
                precreated_assistant_id=precreated_assistant_id,
                continue_target_id=continue_target_id,
                continue_client_message_id=continue_client_message_id,
                continue_fingerprint=continue_fingerprint,
            )
            try:
                async for event in producer:
                    # Mirror the last frame kind so the buffer's terminal_kind is
                    # observable. `terminal`/`error` are the only closing frames;
                    # absence of either means the stop-path teardown ran.
                    if event.event == "terminal":
                        terminal_kind = "done"
                    elif event.event == "error":
                        terminal_kind = "error"
                    try:
                        await buffer.append(event)
                    except asyncio.CancelledError:
                        # A cancel landing on the sink is an interruption, not a
                        # sink failure, and it must be classified here: the
                        # generator is suspended at a `yield`, so it never sees
                        # the `CancelledError` — only the `GeneratorExit` from
                        # `aclose()` below. Reporting that as a delivery failure
                        # would terminalize the row `error` while this frame's
                        # own handler closes the buffer `stopped`.
                        await lifecycle.hard_cancelled()
                        raise
                    except Exception as append_exc:
                        # The sink failed while the generator sits suspended at
                        # its `yield`. Report it to the SHARED lifecycle, which
                        # decides pre- vs post-commit, then let `aclose()` below
                        # run the generator's own teardown. Swallowing this used
                        # to leave the pump pulling and the reservation held.
                        await lifecycle.delivery_failed(append_exc)
                        raise
            finally:
                # Never leave the generator suspended: `aclose()` throws
                # `GeneratorExit` in at the yield so its `finally` reaches the
                # same lifecycle. Idempotent on the paths that already closed.
                await producer.aclose()
    except asyncio.CancelledError:
        # Shutdown/lifespan cancel. The durable `stream` bookkeeping is already
        # closed out as `stopped` — by the generator's own CancelledError or
        # GeneratorExit branch when the cancel landed inside it, or by the
        # `hard_cancelled()` above when it landed on the sink. Drop a still-null
        # attempt only if persist never filled it. Either way the buffer's kind
        # agrees with the row; we just close the buffer so subscribers drain.
        await discard_unfilled_assistant_attempt(
            session_factory,
            precreated_assistant_id,
        )
        if continue_target_id is not None and continue_client_message_id is not None:
            await _restore_unfinished_continue_target(
                session_factory,
                continue_target_id,
                continue_client_message_id,
            )
        terminal_kind = "stopped"
        with contextlib.suppress(Exception):
            await buffer.mark_done(terminal_kind=terminal_kind)
        raise
    except Exception as exc:
        # `stream_and_persist` already converts provider errors into an `error`
        # frame internally; reaching here means an unexpected failure or the
        # re-raised `buffer.append()` failure above. Surface nothing to a socket
        # (there isn't one) — the lifecycle already settled the turn's outcome,
        # so this only closes the buffer for the subscribers.
        log.warning("resumable.producer.failed", exc_info=exc)
        terminal_kind = "error"
    finally:
        # Idempotent: a natural terminal already set the kind via the loop; the
        # CancelledError branch marked done before re-raising. This is the
        # normal close for the non-cancelled paths.
        with contextlib.suppress(Exception):
            await buffer.mark_done(terminal_kind=terminal_kind)


def spawn_detached_producer(
    **kwargs: Any,
) -> asyncio.Task[None]:
    """Spawn `run_detached_producer` as a tracked, GC-safe background task.

    Held strongly in `_PRODUCER_TASKS` so it survives the POST request and so
    the lifespan can cancel it on shutdown. Discards itself on completion.
    """
    task = asyncio.create_task(run_detached_producer(**kwargs))
    _PRODUCER_TASKS.add(task)
    task.add_done_callback(_PRODUCER_TASKS.discard)
    return task


async def stream_inline_turn(
    *, request: Request, **kwargs: Any
) -> AsyncIterator[ServerSentEvent]:
    """Drive `stream_and_persist` for the inline (non-resumable) SSE path.

    sse-starlette answers a client disconnect by cancelling its whole task
    group, and the cancel lands wherever the body is awaiting — usually deep in
    `stream_and_persist`. That turned every disconnect into a hard cancel whose
    cleanup awaits were themselves cancelled by the still-active cancel scope:
    no stopped partial was persisted, and the `stream` row stayed `active`, so
    every later send on the conversation got 409 STREAM_IN_PROGRESS until the
    orphan reaper swept it. The Stop button aborts the fetch, so this was the
    normal Stop path.

    So the handler runs in its own task, outside the response's cancel scope,
    and this generator only relays its frames through a one-slot queue: the
    handler stays paced by the client, as it was when it yielded straight to
    the transport, so a stopped partial runs at most a frame or two ahead of
    what the client was sent. When the body stops consuming
    for any reason, it raises the disconnect signal the handler polls, then
    waits (shielded, bounded) for the handler to take its ordinary
    persist-`stopped` branch — which keeps the request-scoped session alive for
    the handler until it is done with it. If the handler has not settled by
    then (a disconnect during setup, where it does not poll), it is cancelled:
    its hard-cancel branch releases the row, and the request session is never
    used after the request ends.
    """
    disconnected = asyncio.Event()
    frames: asyncio.Queue[ServerSentEvent] = asyncio.Queue(maxsize=1)

    async def _drive() -> None:
        async for sse_event in stream_and_persist(
            request=_SignalledDisconnectRequest(request, disconnected),  # type: ignore[arg-type]
            **kwargs,
        ):
            if disconnected.is_set():
                # Nobody is reading: drop the frame and let the handler reach
                # its disconnect poll instead of blocking on a full queue.
                continue
            await frames.put(sse_event)

    task = asyncio.create_task(_drive())
    _INLINE_TURN_TASKS.add(task)
    task.add_done_callback(_INLINE_TURN_TASKS.discard)
    try:
        while True:
            getter = asyncio.ensure_future(frames.get())
            try:
                await asyncio.wait({getter, task}, return_when=asyncio.FIRST_COMPLETED)
            finally:
                if not getter.done():
                    getter.cancel()
            if getter.done() and not getter.cancelled():
                yield getter.result()
                continue
            # The handler finished: relay whatever it queued last, in order.
            while not frames.empty():
                yield frames.get_nowait()
            break
        # Surface a setup failure the handler re-raised, exactly as the direct
        # iteration did.
        await task
    finally:
        if task.done():
            # Mark any exception retrieved; the path that cares re-raised it.
            if not task.cancelled():
                task.exception()
        else:
            disconnected.set()
            # Unblock a `frames.put` the handler may be parked on.
            while not frames.empty():
                frames.get_nowait()
            with anyio.CancelScope(shield=True):
                await _settle_inline_driver(task)


async def _settle_inline_driver(task: asyncio.Task[None]) -> None:
    """Wait for a disconnected driver to settle; cancel it past the grace.

    The caller's request session is about to close, so the driver must not
    outlive it. The one exception is a driver that ignores its cancel past the
    second grace: it is left running, and its outcome is still retrieved so
    asyncio does not report it as never retrieved.
    """
    done, _ = await asyncio.wait({task}, timeout=_INLINE_STOP_GRACE_SECONDS)
    if not done:
        log.warning("stream.inline_stop_grace_exceeded")
        task.cancel()
        done, _ = await asyncio.wait({task}, timeout=_INLINE_CANCEL_GRACE_SECONDS)
        if not done:
            # The row stays `active` until the orphan reaper sweeps it.
            log.warning("stream.inline_cancel_grace_exceeded")
            task.add_done_callback(lambda t: t.cancelled() or t.exception())
            return
    if not task.cancelled() and task.exception() is not None:
        log.warning("stream.inline_stop_failed", exc_info=task.exception())
