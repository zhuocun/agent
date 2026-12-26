"""Public-by-link share tests.

Covers:
- Owner mints a share link; public GET with the token returns the conversation
  + model attribution.
- The public GET response contains NO cost fields anywhere (asserted against
  the recursively-walked JSON), but DOES carry model attribution.
- Public GET with a bogus / revoked token -> 404.
- A non-owner cannot mint or revoke (404, not 403 — existence never leaks).
- Revoke makes the public link 404.
- Minting is idempotent: re-minting returns the same token (no rotation).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Conversation, Message, User

pytestmark = pytest.mark.asyncio

# Every cost / usage / pricing key that must NEVER appear in the public view.
# The owner attribution carries all of these (see `_seed_shared_conversation`);
# the public view must strip them all.
_FORBIDDEN_COST_KEYS = {
    "costUsd",
    "cost_usd",
    "costConfidence",
    "cost_confidence",
    "breakdown",
    "listPriceInPerM",
    "listPriceOutPerM",
    "subtotalUsd",
    "sessionSurchargeUsd",
    "estimatedCostUsd",
    "estimated_cost_usd",
    "capUsd",
    "cap_usd",
    "inputTokens",
    "outputTokens",
    "reasoningTokens",
    "cachedInputTokens",
    "longContext",
    "promoApplied",
    "currency",
}


def _all_keys(obj: Any) -> set[str]:
    """Recursively collect every dict key in a JSON-ish structure."""
    keys: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            keys.add(k)
            keys |= _all_keys(v)
    elif isinstance(obj, list):
        for item in obj:
            keys |= _all_keys(item)
    return keys


async def _seed_shared_conversation(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    user_id: object,
) -> str:
    """Create an owned conversation with a user + assistant (full attribution)."""
    async with session_factory() as session:
        conversation = Conversation(
            user_id=user_id,
            title="Shared conversation",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(conversation)
        await session.flush()

        session.add(
            Message(
                conversation_id=conversation.id,
                role="user",
                parts=[{"type": "text", "text": "hello"}],
                status=None,
                attribution=None,
                created_at=datetime(2026, 1, 1, 12, 0, 0, tzinfo=UTC),
            )
        )
        session.add(
            Message(
                conversation_id=conversation.id,
                role="assistant",
                parts=[{"type": "text", "text": "hi there"}],
                status="done",
                attribution={
                    "requestedTierId": "smart",
                    "servedTierId": "smart",
                    "servedModelLabel": "Claude Sonnet 4.6",
                    "isByok": False,
                    "costUsd": 0.001,
                    "costConfidence": "exact",
                    "breakdown": {
                        "currency": "USD",
                        "listPriceInPerM": 3,
                        "listPriceOutPerM": 15,
                        "inputTokens": 10,
                        "outputTokens": 20,
                        "reasoningTokens": 0,
                        "cachedInputTokens": 0,
                        "longContext": {"flat": True, "tokensRepriced": "none"},
                        "promoApplied": False,
                        "subtotalUsd": 0.001,
                        "sessionSurchargeUsd": 0,
                    },
                    "substitution": {
                        "reasonCode": "auto_downgrade",
                        "reasonText": "Routed to a faster tier.",
                    },
                },
                created_at=datetime(2026, 1, 1, 12, 0, 5, tzinfo=UTC),
            )
        )
        await session.commit()
        return str(conversation.id)


async def _current_user_id(
    session_factory: async_sessionmaker[AsyncSession],
) -> object:
    async with session_factory() as s:
        return (await s.execute(select(User))).scalar_one().id


async def _make_other_user(
    session_factory: async_sessionmaker[AsyncSession],
) -> object:
    async with session_factory() as session:
        user = User(is_anonymous=True, name="Other")
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user.id


async def test_mint_then_public_get_returns_attribution(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_shared_conversation(session_factory, user_id=user_id)

    mint = await client.post(f"/api/conversations/{conv_id}/share")
    assert mint.status_code == 200, mint.text
    token = mint.json()["shareToken"]
    assert token
    assert mint.json()["sharePath"] == f"/share/{token}"

    # Public read needs NO cookie/auth — use a bare client to prove it.
    public = await client.get(f"/api/share/{token}")
    assert public.status_code == 200, public.text
    body = public.json()
    assert body["id"] == conv_id
    assert body["title"] == "Shared conversation"
    assert len(body["messages"]) == 2

    # Status is projected so the FE share view can gate its empty-reply note on
    # `status == "done"` (an unknown/missing status must not claim finished).
    assert body["messages"][0]["status"] is None
    asst = body["messages"][1]
    assert asst["status"] == "done"
    attribution = asst["attribution"]
    # Model identity / attribution is KEPT.
    assert attribution["requestedTierId"] == "smart"
    assert attribution["servedTierId"] == "smart"
    assert attribution["servedModelLabel"] == "Claude Sonnet 4.6"
    assert attribution["isByok"] is False
    assert attribution["substitution"]["reasonCode"] == "auto_downgrade"


async def test_public_get_has_no_cost_fields(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_shared_conversation(session_factory, user_id=user_id)

    token = (
        await client.post(f"/api/conversations/{conv_id}/share")
    ).json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    assert public.status_code == 200

    keys = _all_keys(public.json())
    leaked = keys & _FORBIDDEN_COST_KEYS
    assert not leaked, f"public share leaked cost keys: {leaked}"
    # Sanity: attribution identity IS present (we didn't strip everything).
    assert "servedModelLabel" in keys
    assert "requestedTierId" in keys


async def test_public_get_strips_subagent_marker_cost(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Agentic subagent markers must not leak per-section cost in public parts."""
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        conversation = Conversation(
            user_id=user_id,
            title="Agentic shared",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(conversation)
        await session.flush()
        session.add(
            Message(
                conversation_id=conversation.id,
                role="assistant",
                parts=[
                    {
                        "type": "subagent",
                        "subagentId": "primary",
                        "label": "Agent",
                        "role": "primary",
                        "costUsd": 0.0024,
                        "attribution": {
                            "requestedTierId": "smart",
                            "servedTierId": "smart",
                            "servedModelLabel": "Fake",
                            "isByok": False,
                            "costUsd": 0.0024,
                        },
                    },
                    {
                        "type": "text",
                        "text": "Worker finding ready.",
                        "subagentId": "primary",
                    },
                ],
                status="done",
                attribution=None,
                created_at=datetime(2026, 1, 1, 12, 0, 5, tzinfo=UTC),
            )
        )
        await session.commit()
        conv_id = str(conversation.id)

    token = (
        await client.post(f"/api/conversations/{conv_id}/share")
    ).json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    assert public.status_code == 200
    body = public.json()
    keys = _all_keys(body)
    leaked = keys & _FORBIDDEN_COST_KEYS
    assert not leaked, f"public share leaked cost keys: {leaked}"
    subagent_part = body["messages"][0]["parts"][0]
    assert subagent_part["type"] == "subagent"
    assert subagent_part["label"] == "Agent"
    assert "costUsd" not in subagent_part
    # FE-007: public shares keep cost-stripped identity/substitution.
    assert "attribution" in subagent_part
    public_attr = subagent_part["attribution"]
    assert public_attr["servedModelLabel"] == "Fake"
    assert public_attr["requestedTierId"] == "smart"
    assert "costUsd" not in public_attr
    assert "breakdown" not in public_attr
    assert "costConfidence" not in public_attr
    assert subagent_part.get("outcome") == "succeeded"


async def test_public_get_unknown_token_404(client: AsyncClient) -> None:
    await client.get("/api/bootstrap")
    response = await client.get("/api/share/does-not-exist")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


async def test_non_owner_cannot_mint(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    # Caller bootstraps as user A; conversation belongs to user B.
    await client.get("/api/bootstrap")
    other_id = await _make_other_user(session_factory)
    conv_id = await _seed_shared_conversation(session_factory, user_id=other_id)

    mint = await client.post(f"/api/conversations/{conv_id}/share")
    assert mint.status_code == 404
    assert mint.json()["error"]["code"] == "NOT_FOUND"

    revoke = await client.delete(f"/api/conversations/{conv_id}/share")
    assert revoke.status_code == 404


async def test_revoke_makes_public_link_404(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_shared_conversation(session_factory, user_id=user_id)

    token = (
        await client.post(f"/api/conversations/{conv_id}/share")
    ).json()["shareToken"]
    assert (await client.get(f"/api/share/{token}")).status_code == 200

    revoke = await client.delete(f"/api/conversations/{conv_id}/share")
    assert revoke.status_code == 204

    assert (await client.get(f"/api/share/{token}")).status_code == 404
    # Revoke again is an idempotent 204 (still owned, just unshared).
    assert (
        await client.delete(f"/api/conversations/{conv_id}/share")
    ).status_code == 204


async def test_mint_is_idempotent(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_shared_conversation(session_factory, user_id=user_id)

    first = (await client.post(f"/api/conversations/{conv_id}/share")).json()
    second = (await client.post(f"/api/conversations/{conv_id}/share")).json()
    # No rotation: re-minting returns the SAME token so existing links survive.
    assert first["shareToken"] == second["shareToken"]


async def test_public_get_strips_plan_approval_cost_fields(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Plan-approval tool_call estimatedCostUsd/capUsd must not leak on share."""
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        conversation = Conversation(
            user_id=user_id,
            title="Plan approval shared",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(conversation)
        await session.flush()
        session.add(
            Message(
                conversation_id=conversation.id,
                role="assistant",
                parts=[
                    {
                        "type": "tool_call",
                        "id": "plan-approval-abc",
                        "name": "agentic_plan_approval",
                        "label": "Review research plan",
                        "status": "awaiting_approval",
                        "approvalState": "pending",
                        "input": {
                            "plan": ["alpha", "beta"],
                            "planHash": "deadbeef",
                            "estimatedCostUsd": 0.42,
                            "capUsd": 1.0,
                        },
                        "subagentId": "planner",
                    },
                    {
                        "type": "text",
                        "text": "Awaiting plan approval.",
                        "subagentId": "planner",
                    },
                ],
                status="awaiting_approval",
                attribution=None,
                created_at=datetime(2026, 1, 1, 12, 0, 5, tzinfo=UTC),
            )
        )
        await session.commit()
        conv_id = str(conversation.id)

    token = (
        await client.post(f"/api/conversations/{conv_id}/share")
    ).json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    assert public.status_code == 200
    body = public.json()
    keys = _all_keys(body)
    leaked = keys & _FORBIDDEN_COST_KEYS
    assert not leaked, f"public share leaked cost keys: {leaked}"
    tool_part = next(
        p for p in body["messages"][0]["parts"] if p.get("type") == "tool_call"
    )
    assert tool_part["name"] == "agentic_plan_approval"
    assert "estimatedCostUsd" not in tool_part.get("input", {})
    assert "capUsd" not in tool_part.get("input", {})
    assert tool_part["input"]["plan"] == ["alpha", "beta"]


async def test_public_get_strips_agentic_continuation_and_claim_keys(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """H-012: _agenticContinuation / _approvalClaimId / ledger costs stripped."""
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        conversation = Conversation(
            user_id=user_id,
            title="HITL control keys shared",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(conversation)
        await session.flush()
        session.add(
            Message(
                conversation_id=conversation.id,
                role="assistant",
                parts=[
                    {
                        "type": "tool_call",
                        "id": "worker-0::cal",
                        "name": "calendar_create_event",
                        "label": "Create calendar event",
                        "status": "awaiting_approval",
                        "approvalState": "pending",
                        "_approvalClaimId": "claim-secret",
                        "input": {
                            "title": "Kickoff",
                            "_agenticContinuation": {
                                "phase": "worker",
                                "pausedSubagentId": "worker-0",
                                "userText": "secret",
                                "plan": ["a"],
                                "plannerCostUsd": 0.11,
                                "actualCostUsd": 0.22,
                            },
                            "plannerCostUsd": 0.11,
                            "actualCostUsd": 0.22,
                        },
                    }
                ],
                status="awaiting_approval",
                attribution={
                    "requestedTierId": "smart",
                    "servedTierId": "smart",
                    "servedModelLabel": "Smart",
                    "isByok": False,
                },
            )
        )
        await session.commit()
        conv_id = str(conversation.id)

    token = (
        await client.post(f"/api/conversations/{conv_id}/share")
    ).json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    assert public.status_code == 200
    body = public.json()
    keys = _all_keys(body)
    leaked = keys & {
        "_agenticContinuation",
        "_approvalClaimId",
        "plannerCostUsd",
        "actualCostUsd",
        "pausedWorkerCostUsd",
    }
    assert not leaked, f"public share leaked control keys: {leaked}"
    tool_part = next(
        p for p in body["messages"][0]["parts"] if p.get("type") == "tool_call"
    )
    assert tool_part["input"] == {"title": "Kickoff"}


async def test_public_run_summary_omits_dead_worker_count_fields(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """FE-8: `plannedWorkers` / `completedWorkers` are gone from both wires.

    The private dump uses `exclude_none=True`, so two never-populated optional
    fields were omitted there while `response_model=PublicConversation` (no
    `response_model_exclude_none`) serialized them as explicit `null`s on the
    share wire. They are deleted from the schemas, so neither payload carries
    them and the asymmetry has no root left. Persisted rows may still hold the
    legacy keys; extra keys are ignored on validation, so the projection drops
    them rather than failing.
    """
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    async with session_factory() as session:
        conversation = Conversation(
            user_id=user_id,
            title="Run summary shared",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(conversation)
        await session.flush()
        session.add(
            Message(
                conversation_id=conversation.id,
                role="assistant",
                parts=[
                    {"type": "text", "text": "Synthesis of 2 findings."},
                    {
                        "type": "agentic_run_summary",
                        "outcome": "partial",
                        "budgetHalted": False,
                        "failedWorkers": 1,
                        "subtotalUsd": 0.12,
                        "capUsd": 1.0,
                        "costConfidence": "exact",
                        "costPhase": "final",
                        # Legacy rows can still carry the removed keys.
                        "plannedWorkers": 4,
                        "completedWorkers": 2,
                    },
                ],
                status="done",
                attribution=None,
                created_at=datetime(2026, 1, 1, 12, 0, 5, tzinfo=UTC),
            )
        )
        await session.commit()
        conv_id = str(conversation.id)

    private = await client.get(f"/api/conversations/{conv_id}")
    assert private.status_code == 200
    private_summary = next(
        p
        for p in private.json()["messages"][0]["parts"]
        if p.get("type") == "agentic_run_summary"
    )

    token = (
        await client.post(f"/api/conversations/{conv_id}/share")
    ).json()["shareToken"]
    public = await client.get(f"/api/share/{token}")
    assert public.status_code == 200
    body = public.json()
    public_summary = next(
        p
        for p in body["messages"][0]["parts"]
        if p.get("type") == "agentic_run_summary"
    )

    for summary in (private_summary, public_summary):
        assert "plannedWorkers" not in summary
        assert "completedWorkers" not in summary
    # No `null`-valued worker counts anywhere in the public tree either.
    assert not _all_keys(body) & {
        "plannedWorkers",
        "planned_workers",
        "completedWorkers",
        "completed_workers",
    }
    # The outcome flags the chip copy reads still cross both wires; the public
    # projection keeps stripping the cost receipt.
    assert public_summary["outcome"] == "partial"
    assert public_summary["failedWorkers"] == 1
    assert not _all_keys(body) & _FORBIDDEN_COST_KEYS
    assert private_summary["subtotalUsd"] == 0.12


async def test_public_share_shows_failed_partial_without_error_details(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    await client.get("/api/bootstrap")
    user_id = await _current_user_id(session_factory)
    conv_id = await _seed_shared_conversation(session_factory, user_id=user_id)
    async with session_factory() as session:
        session.add(
            Message(
                conversation_id=UUID(str(conv_id)),
                role="assistant",
                parts=[{"type": "text", "text": "partial failed text"}],
                status="error",
                attribution=None,
                server_state={
                    "errorEnvelope": {
                        "code": "RATE_LIMITED",
                        "severity": "error",
                        "title": "Rate limited",
                        "body": "secret detail",
                        "retryAfterMs": 4200,
                    }
                },
                created_at=datetime(2026, 1, 1, 12, 0, 2, tzinfo=UTC),
            )
        )
        await session.commit()

    mint = await client.post(f"/api/conversations/{conv_id}/share")
    assert mint.status_code == 200, mint.text
    public = await client.get(f"/api/share/{mint.json()['shareToken']}")
    assert public.status_code == 200, public.text
    failed = [
        message
        for message in public.json()["messages"]
        if message.get("status") == "error"
    ]
    assert len(failed) == 1
    assert failed[0]["parts"][0]["text"] == "partial failed text"
    assert "error" not in failed[0]
    blob = public.text
    assert "RATE_LIMITED" not in blob
    assert "secret detail" not in blob
    assert "retryAfterMs" not in blob
