"""Plan-approval HITL for deep-research (M3, T6).

Drives the FAKE provider behind `TOOLS_ENABLED=true`, `AGENTIC_ENABLED=true`,
and `AGENTIC_PLAN_APPROVAL=true`. Covers:
- A fresh `deep_research` turn PAUSES before any fan-out, surfacing the plan +
  estimate on a pseudo `agentic_plan_approval` tool call and ending the turn in
  the `awaiting_approval` terminal (no workers spawned yet).
- A `toolApproval` resume that APPROVES the plan re-runs the orchestrator and
  fans out workers + aggregator to a `done` terminal.
- A `toolApproval` resume that DENIES the plan skips the fan-out entirely and
  finalizes a labeled (non-error) "declined" synthesis.
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.agentic import (
    PLAN_APPROVAL_CALL_ID_PREFIX,
    PLAN_APPROVAL_TOOL_NAME,
    hash_plan,
    is_plan_approval_call_id,
)
from app.config import get_settings
from app.db.models import Conversation, Message, User
from app.db.repositories import billing as billing_repo
from app.db.session import get_db
from tests.conftest import sign_in

pytestmark = pytest.mark.asyncio


# Fixtures ---------------------------------------------------------------------


@pytest.fixture
def agentic_env() -> Iterator[None]:
    """Tool-calling + agentic + plan-approval flags ON for the test."""
    keys = {
        "TOOLS_ENABLED": "true",
        "AGENTIC_ENABLED": "true",
        "AGENTIC_PLAN_APPROVAL": "true",
    }
    prior = {key: os.environ.get(key) for key in keys}
    os.environ.update(keys)
    get_settings.cache_clear()
    try:
        yield
    finally:
        for key, value in prior.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        get_settings.cache_clear()


@pytest.fixture
def agentic_app(
    agentic_env: None,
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
async def agentic_client(agentic_app) -> AsyncIterator[AsyncClient]:  # type: ignore[no-untyped-def]
    transport = ASGITransport(app=agentic_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client_:
        await sign_in(client_)
        yield client_


# Helpers ----------------------------------------------------------------------


def _parse_sse(text: str) -> list[tuple[str, dict[str, object]]]:
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    frames: list[tuple[str, dict[str, object]]] = []
    for chunk in normalized.split("\n\n"):
        if not chunk.strip():
            continue
        event_name: str | None = None
        data_payload: str | None = None
        for line in chunk.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                fragment = line[len("data:") :].strip()
                data_payload = fragment if data_payload is None else data_payload + fragment
        if event_name is None or data_payload is None:
            continue
        try:
            parsed = json.loads(data_payload)
        except json.JSONDecodeError:
            parsed = {}
        frames.append((event_name, parsed))
    return frames


async def _collect_sse(
    client: AsyncClient, url: str, body: dict[str, object]
) -> list[tuple[str, dict[str, object]]]:
    async with client.stream("POST", url, json=body, timeout=10.0) as resp:
        assert resp.status_code == 200, await resp.aread()
        chunks: list[str] = []
        async for chunk in resp.aiter_text():
            chunks.append(chunk)
    return _parse_sse("".join(chunks))


async def _seed_conversation(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    user_id: object,
    tier_id: str = "smart",
) -> str:
    async with session_factory() as session:
        convo = Conversation(
            user_id=user_id,
            title="New chat",
            selected_tier_id=tier_id,
            pinned=False,
        )
        session.add(convo)
        await session.commit()
        await session.refresh(convo)
        return str(convo.id)


async def _current_user_id(session_factory: async_sessionmaker[AsyncSession]) -> object:
    async with session_factory() as session:
        return (await session.execute(select(User))).scalar_one().id


async def _grant_pro(
    session_factory: async_sessionmaker[AsyncSession], *, user_id: object
) -> None:
    """Grant the test user an active Pro entitlement.

    Deep Research no longer requires Pro; grants here are harmless for DR
    coverage and remain useful when a test needs an entitled session for
    other reasons.
    """
    async with session_factory() as session:
        await billing_repo.upsert_subscription_entitlement(
            session,
            user_id=UUID(str(user_id)),
            provider="fake",
            subscription_id=f"sub-{user_id}",
            status="active",
            customer_id=f"cus-{user_id}",
            current_period_end=datetime.now(UTC) + timedelta(days=30),
            event_created_at=datetime.now(UTC),
        )
        await session.commit()


async def _load_messages(
    session_factory: async_sessionmaker[AsyncSession], conv_id: str
) -> list[Message]:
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
        return list(rows)


def _names(frames: list[tuple[str, dict[str, object]]]) -> list[str]:
    return [name for name, _ in frames]


def _answer(frames: list[tuple[str, dict[str, object]]]) -> str:
    return "".join(str(d.get("text", "")) for n, d in frames if n == "answer_delta")


_PROMPT = "DEEP_RESEARCH: causes of inflation | effects on housing"


async def _pause_on_plan(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> tuple[str, list[tuple[str, dict[str, object]]]]:
    """Drive a fresh deep-research turn to the plan-approval pause; return convo + frames."""
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    await _grant_pro(session_factory, user_id=user_id)
    conv_id = await _seed_conversation(session_factory, user_id=user_id)
    frames = await _collect_sse(
        client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": "a0000000-0000-0000-0000-000000000001",
            "tierId": "smart",
            "text": _PROMPT,
            "agenticMode": "deep_research",
        },
    )
    return conv_id, frames


# 1. Pause before fan-out ------------------------------------------------------


async def test_plan_approval_pauses_before_fanout(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    assert get_settings().agentic_plan_approval is True
    conv_id, frames = await _pause_on_plan(agentic_client, session_factory)

    names = _names(frames)
    assert names[-1] == "terminal"
    assert frames[-1][1]["status"] == "awaiting_approval"

    # The planner subagent paused the run; NO worker fan-out happened yet.
    started_ids = {str(d["subagentId"]) for n, d in frames if n == "subagent_started"}
    assert started_ids == {"planner"}
    assert not any(sid.startswith("worker-") for sid in started_ids)
    assert "aggregator" not in started_ids

    # The plan + estimate are surfaced on the pseudo plan-approval tool call.
    tool_calls = [d for n, d in frames if n == "tool_call"]
    assert len(tool_calls) == 1
    plan_call = tool_calls[0]
    plan_call_id = str(plan_call["id"])
    assert is_plan_approval_call_id(plan_call_id)
    assert plan_call_id.startswith(PLAN_APPROVAL_CALL_ID_PREFIX)
    assert plan_call["name"] == PLAN_APPROVAL_TOOL_NAME
    assert plan_call["status"] == "awaiting_approval"
    assert plan_call["approvalState"] == "pending"
    plan_input = plan_call["input"]
    assert isinstance(plan_input, dict)
    assert plan_input["plan"] == ["causes of inflation", "effects on housing"]
    assert plan_input["planHash"] == hash_plan(
        ["causes of inflation", "effects on housing"]
    )
    assert float(plan_input["estimatedCostUsd"]) > 0.0

    # The live cost meter carries the estimate against the cap.
    run_cost = next(d for n, d in frames if n == "run_cost")
    assert float(run_cost["subtotalUsd"]) > 0.0
    assert run_cost["capUsd"] == get_settings().agentic_run_budget_usd

    # The terminal attribution is an ESTIMATE (no Complete fired before the pause).
    terminal = frames[-1][1]
    attribution = terminal["attribution"]
    assert isinstance(attribution, dict)
    assert attribution["costConfidence"] == "estimate"

    # The paused assistant row persists the pending plan tool_call so the resume
    # route can re-validate it.
    msgs = await _load_messages(session_factory, conv_id)
    assistant = [m for m in msgs if m.role == "assistant"]
    assert len(assistant) == 1
    assert assistant[0].status == "awaiting_approval"
    parts = [p for p in assistant[0].parts if isinstance(p, dict)]
    plan_part = next(
        p for p in parts if p.get("type") == "tool_call" and p.get("id") == plan_call_id
    )
    assert plan_part["status"] == "awaiting_approval"
    assert plan_part["approvalState"] == "pending"


# 2. Approve resumes the fan-out ----------------------------------------------


async def test_plan_approval_approve_resumes_fanout(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id, pause_frames = await _pause_on_plan(agentic_client, session_factory)
    plan_call_id = next(
        str(d["id"]) for n, d in pause_frames if n == "tool_call"
    )

    frames = await _collect_sse(
        agentic_client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": "a0000000-0000-0000-0000-000000000002",
            "tierId": "smart",
            "text": "",
            "agenticMode": "deep_research",
            "toolApproval": {
                "toolCallId": plan_call_id,
                "decision": "approve",
            },
        },
    )

    names = _names(frames)
    assert names[-1] == "terminal"
    assert frames[-1][1]["status"] == "done"

    # Approval fans out to the workers + aggregator and synthesizes.
    started_ids = {str(d["subagentId"]) for n, d in frames if n == "subagent_started"}
    assert started_ids == {"worker-0", "worker-1", "aggregator"}
    full_answer = _answer(frames)
    assert "Synthesis of 2 findings" in full_answer
    assert "causes of inflation" in full_answer
    assert "effects on housing" in full_answer

    # A second assistant row (done) now follows the paused one.
    msgs = await _load_messages(session_factory, conv_id)
    assistant = [m for m in msgs if m.role == "assistant"]
    assert len(assistant) == 2
    assert assistant[0].status == "awaiting_approval"
    assert assistant[1].status == "done"


@pytest.mark.parametrize("requested_mode", [None, "single", "deep_research"])
async def test_plan_resume_with_omitted_or_wrong_agentic_mode_is_pinned_or_rejected(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    requested_mode: str | None,
) -> None:
    """FL-28: a client-chosen `agenticMode` must never discard the approved work.

    The mode pin used to be gated on a worker continuation, which a plan-approval
    pause never has. So an omitted (or `single`) `agenticMode` on the resume
    settled the approval and then ran a plain single turn — consuming the gate and
    destroying the approved plan unrecoverably.

    Omitted pins Deep Research and fans out; an explicitly conflicting `single`
    is a 400 that leaves the approval UNCONSUMED, proven by a correct-mode retry
    that still succeeds instead of 409-ing on an already-settled gate.
    """
    conv_id, pause_frames = await _pause_on_plan(agentic_client, session_factory)
    plan_call_id = next(str(d["id"]) for n, d in pause_frames if n == "tool_call")

    body: dict[str, object] = {
        "clientMessageId": "a0000000-0000-0000-0000-0000000000f1",
        "tierId": "smart",
        "text": "",
        "toolApproval": {"toolCallId": plan_call_id, "decision": "approve"},
    }
    if requested_mode is not None:
        body["agenticMode"] = requested_mode

    if requested_mode == "single":
        response = await agentic_client.post(
            f"/api/conversations/{conv_id}/messages", json=body, timeout=30.0
        )
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "INVALID_INPUT"
        # The gate is still pending: nothing was settled by the rejected resume.
        msgs = await _load_messages(session_factory, conv_id)
        paused = next(m for m in msgs if m.status == "awaiting_approval")
        plan_part = next(
            p
            for p in paused.parts
            if isinstance(p, dict) and p.get("id") == plan_call_id
        )
        assert plan_part["approvalState"] == "pending"
        assert not any(
            isinstance(p, dict) and p.get("type") == "tool_result"
            for p in paused.parts
        )
        # A correct-mode retry still runs the approved plan (not 409).
        body["clientMessageId"] = "a0000000-0000-0000-0000-0000000000f2"
        body["agenticMode"] = "deep_research"

    frames = await _collect_sse(
        agentic_client, f"/api/conversations/{conv_id}/messages", body
    )
    assert frames[-1][0] == "terminal"
    assert frames[-1][1]["status"] == "done"
    started_ids = {str(d["subagentId"]) for n, d in frames if n == "subagent_started"}
    assert {"worker-0", "worker-1", "aggregator"} <= started_ids
    assert "Synthesis of 2 findings" in _answer(frames)


# 3. Deny declines the run -----------------------------------------------------


async def test_plan_approval_deny_declines_run(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    conv_id, pause_frames = await _pause_on_plan(agentic_client, session_factory)
    plan_call_id = next(
        str(d["id"]) for n, d in pause_frames if n == "tool_call"
    )

    frames = await _collect_sse(
        agentic_client,
        f"/api/conversations/{conv_id}/messages",
        {
            "clientMessageId": "a0000000-0000-0000-0000-000000000003",
            "tierId": "smart",
            "text": "",
            "agenticMode": "deep_research",
            "toolApproval": {
                "toolCallId": plan_call_id,
                "decision": "deny",
            },
        },
    )

    names = _names(frames)
    assert names[-1] == "terminal"
    # A decline is a graceful, non-error terminal.
    assert frames[-1][1]["status"] == "done"

    # No workers ran; only the aggregator finalized a labeled declined synthesis.
    started_ids = {str(d["subagentId"]) for n, d in frames if n == "subagent_started"}
    assert started_ids == {"aggregator"}
    assert not any(sid.startswith("worker-") for sid in started_ids)
    full_answer = _answer(frames)
    assert "declined" in full_answer.lower()

    # Durable settle on the paused plan-approval pseudo-tool.
    msgs = await _load_messages(session_factory, conv_id)
    paused = next(m for m in msgs if m.role == "assistant")
    parts = [p for p in (paused.parts or []) if isinstance(p, dict)]
    plan_call = next(
        p
        for p in parts
        if p.get("type") == "tool_call" and p.get("id") == plan_call_id
    )
    plan_result = next(
        p
        for p in parts
        if p.get("type") == "tool_result" and p.get("toolCallId") == plan_call_id
    )
    assert plan_call.get("approvalState") == "rejected"
    assert plan_result.get("approvalState") == "rejected"


async def test_plan_approval_concurrent_opposite_decisions_one_wins(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Route-level race: approve vs deny — durable settle wins; loser 409s."""
    conv_id, pause_frames = await _pause_on_plan(agentic_client, session_factory)
    plan_call_id = next(str(d["id"]) for n, d in pause_frames if n == "tool_call")
    url = f"/api/conversations/{conv_id}/messages"
    approve_body: dict[str, object] = {
        "clientMessageId": "a0000000-0000-0000-0000-000000000010",
        "tierId": "smart",
        "text": "",
        "agenticMode": "deep_research",
        "toolApproval": {"toolCallId": plan_call_id, "decision": "approve"},
    }
    deny_body: dict[str, object] = {
        "clientMessageId": "a0000000-0000-0000-0000-000000000011",
        "tierId": "smart",
        "text": "",
        "agenticMode": "deep_research",
        "toolApproval": {"toolCallId": plan_call_id, "decision": "deny"},
    }

    r_approve, r_deny = await asyncio.gather(
        agentic_client.post(url, json=approve_body, timeout=30.0),
        agentic_client.post(url, json=deny_body, timeout=30.0),
    )
    codes = {r_approve.status_code, r_deny.status_code}
    assert 200 in codes
    assert 409 in codes
    winner_is_approve = r_approve.status_code == 200
    loser = r_deny if winner_is_approve else r_approve
    err = loser.json()["error"]["code"]
    assert err in (
        "APPROVAL_DECISION_CONFLICT",
        "APPROVAL_SETTLEMENT_INCOMPLETE",
        "STREAM_IN_PROGRESS",
    )

    msgs = await _load_messages(session_factory, conv_id)
    paused = next(m for m in msgs if m.role == "assistant")
    parts = [p for p in (paused.parts or []) if isinstance(p, dict)]
    plan_result = next(
        p
        for p in parts
        if p.get("type") == "tool_result" and p.get("toolCallId") == plan_call_id
    )
    durable = str(plan_result.get("approvalState") or "")
    if winner_is_approve:
        assert durable == "approved"
        frames = _parse_sse(r_approve.text)
        assert frames[-1][1]["status"] == "done"
        started_ids = {
            str(d["subagentId"]) for n, d in frames if n == "subagent_started"
        }
        assert started_ids == {"worker-0", "worker-1", "aggregator"}
    else:
        assert durable == "rejected"
        frames = _parse_sse(r_deny.text)
        assert frames[-1][1]["status"] == "done"
        started_ids = {
            str(d["subagentId"]) for n, d in frames if n == "subagent_started"
        }
        assert started_ids == {"aggregator"}
        assert not any(sid.startswith("worker-") for sid in started_ids)



async def test_plan_hash_mismatch_rejects_approve(
    agentic_client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Phase 6 gap: corrupted persisted planHash must 400 on approve."""
    from sqlalchemy.orm.attributes import flag_modified

    conv_id, pause_frames = await _pause_on_plan(agentic_client, session_factory)
    plan_call_id = next(str(d["id"]) for n, d in pause_frames if n == "tool_call")

    async with session_factory() as session:
        msgs = (
            await session.execute(
                select(Message).where(Message.role == "assistant")
            )
        ).scalars().all()
        paused = next(m for m in msgs if m.status == "awaiting_approval")
        parts = [dict(p) if isinstance(p, dict) else p for p in (paused.parts or [])]
        for part in parts:
            if (
                isinstance(part, dict)
                and part.get("type") == "tool_call"
                and part.get("id") == plan_call_id
            ):
                inp = dict(part.get("input") or {})
                inp["planHash"] = "deadbeef" * 8
                part["input"] = inp
        paused.parts = parts
        flag_modified(paused, "parts")
        await session.commit()

    response = await agentic_client.post(
        f"/api/conversations/{conv_id}/messages",
        json={
            "clientMessageId": "a0000000-0000-0000-0000-000000000099",
            "tierId": "smart",
            "text": "",
            "agenticMode": "deep_research",
            "toolApproval": {
                "toolCallId": plan_call_id,
                "decision": "approve",
            },
        },
        timeout=30.0,
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_INPUT"


async def test_approved_resume_with_missing_plan_never_calls_the_model_planner() -> None:
    """FL-25 (HITL-7): an approved resume must execute a plan, never invent one.

    `plan_approved is True and approved_plan is not None` fell through to the
    model planner when the persisted `input["plan"]` was not a list (a corrupted
    or pre-BE-039 row), spending planner tokens on — and fanning out over — a plan
    the user never saw, against the BE-039 contract.
    """
    from collections.abc import AsyncIterator as _AsyncIterator

    from app.agentic.orchestrator import run_orchestrator
    from app.config import Settings
    from app.providers.protocol import (
        AnswerDelta,
        Complete,
        ProviderEvent,
        SubagentStarted,
        ToolResult,
        UsageUpdate,
    )

    prompts: list[str] = []

    def _make_stream_for(prompt: str, **_kwargs: object):
        prompts.append(prompt)

        def _make(
            _feedback: list[ToolResult],
            suppress_tools: bool = False,
            *,
            answer_nudge: bool = False,
        ) -> _AsyncIterator[ProviderEvent]:
            async def _gen() -> _AsyncIterator[ProviderEvent]:
                yield AnswerDelta(text="finding")
                usage = UsageUpdate(input_tokens=2, output_tokens=1)
                yield usage
                yield Complete(usage=usage)

            return _gen()

        return _make

    # A non-fake backend is what makes the model planner reachable at all; the
    # `scaffolded` short-circuit would otherwise mask the bug.
    settings = Settings(  # type: ignore[call-arg]
        provider_backend="openai",
        openai_api_key="sk-test",
        AGENTIC_ENABLED=True,
        TOOLS_ENABLED=True,
        AGENTIC_PLAN_APPROVAL=True,
        AGENTIC_VERIFIER=False,
        AGENTIC_MAX_WORKERS=2,
        AGENTIC_RUN_BUDGET_USD=10.0,
    )
    events = [
        ev
        async for ev in run_orchestrator(
            make_stream_for=_make_stream_for,
            settings=settings,
            mode="deep_research",
            user_text="compare inflation causes and housing effects",
            cost_for_usage=lambda u: 0.001 * float(u.input_tokens),
            plan_approved=True,
            approved_plan=None,
        )
    ]
    assert not any("You are the planner" in p for p in prompts)
    assert not any(
        isinstance(e, SubagentStarted) and e.subagent_id == "planner" for e in events
    )
    # The turn still completes as a labeled `done` over a deterministic plan.
    assert any(
        isinstance(e, SubagentStarted) and e.subagent_id == "worker-0" for e in events
    )
    assert any(isinstance(e, Complete) and e.subagent_id is None for e in events)
