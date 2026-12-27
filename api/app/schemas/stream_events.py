"""SSE event payload schemas.

These payload shapes lock in the wire contract for the streaming turn at
`POST /api/conversations/:id/messages`. They are emitted by the streaming
handler (`app.streaming.handler`) over the SSE channel.
"""

from __future__ import annotations

from typing import Literal

from app.schemas.common import (
    CamelModel,
    RunCostConfidence,
    RunCostPhase,
    SubagentOutcome,
    SubstitutionReasonCode,
)
from app.schemas.message import ModelAttribution, ToolCallPart, ToolResultPart
from app.search.protocol import SourceItem


class SubmittedEvent(CamelModel):
    message_id: str
    stream_id: str | None = None
    # Agentic mode disclosure (FE-013): requested vs effective mode. Historically
    # used when entitlement coerced `deep_research` → `single`; that gate is
    # gone (platform key is enough). Fields remain for future coerce reasons /
    # FE callout plumbing; normally both modes match and reason is omitted.
    requested_agentic_mode: Literal["single", "deep_research"] | None = None
    effective_agentic_mode: Literal["single", "deep_research"] | None = None
    agentic_coercion_reason: Literal["entitlement"] | None = None


class ReasoningDeltaEvent(CamelModel):
    text: str
    # Agentic mode only: the orchestrator subagent that produced this delta.
    # None (omitted via `exclude_none`) on every non-agentic turn, so the wire is
    # byte-for-byte unchanged for a normal single-stream turn.
    subagent_id: str | None = None


class ReasoningDoneEvent(CamelModel):
    # Agentic mode: which subagent finished reasoning. Omitted (exclude_none)
    # on every non-agentic turn so the wire stays `{}` for single-stream turns.
    subagent_id: str | None = None


class StatusEvent(CamelModel):
    label: str
    state: Literal["active", "done"]
    subagent_id: str | None = None


class SourcesEvent(CamelModel):
    """Resolved source / citation list for a web-search turn.

    `items` carries the ordered `SourceItem`s (1-based ids) the search backend
    returned. `SourceItem`'s fields are all single lowercase words, so the wire
    camelCase form is identical to snake_case — no aliases needed; we serialize
    the `SourceItem` models directly.

    `requested` mirrors `SourcesPart.requested`: True when web search was
    effective for the turn. Grounded ⇔ `items` non-empty; an empty `items` with
    `requested=True` is the ungrounded state the FE renders as "Answered without
    live sources".
    """

    items: list[SourceItem]
    requested: bool = False
    searched: bool | None = None
    subagent_id: str | None = None


class ToolCallEvent(ToolCallPart):
    pass


class ToolResultEvent(ToolResultPart):
    pass


class AnswerDeltaEvent(CamelModel):
    text: str
    subagent_id: str | None = None


class TerminalEvent(CamelModel):
    # `awaiting_approval` is the human-in-the-loop pause terminal: the turn ended
    # because an approval-gated tool needs a decision. The FE reads the pending
    # `tool_call` part + this widened terminal to render the approval UI; a
    # follow-up `toolApproval` resume POST continues the turn. Default stays
    # `done` so every existing emit site is unchanged.
    status: Literal["done", "awaiting_approval"] = "done"
    message_id: str
    attribution: ModelAttribution


class SubagentStartedEvent(CamelModel):
    """Wire form of `providers.protocol.SubagentStarted` (agentic mode)."""

    subagent_id: str
    label: str
    role: str


class SubagentDoneEvent(CamelModel):
    """Wire form of `providers.protocol.SubagentDone` (agentic mode)."""

    subagent_id: str
    label: str | None = None
    role: str | None = None
    cost_usd: float | None = None
    outcome: SubagentOutcome = "succeeded"
    # Full per-worker attribution when available (FE-003). Cost-bearing on the
    # private stream; public shares project via PublicAttribution (FE-007).
    attribution: ModelAttribution | None = None
    substitution: SubstitutionReasonCode | None = None
    substituted_provider: str | None = None
    substituted_model: str | None = None
    substituted_display_label: str | None = None


class RunCostEvent(CamelModel):
    """Wire form of `providers.protocol.RunCost` (agentic mode)."""

    subtotal_usd: float
    cap_usd: float
    # Honesty labels (FE-012): plan pause is an estimate; mid/final are exact.
    confidence: RunCostConfidence = "exact"
    phase: RunCostPhase = "final"
    # Partial-synthesis signal (FE-015): set on the final tick when the run
    # answered with fewer workers than planned (budget halt and/or failures).
    partial: bool = False
    budget_halted: bool = False
    failed_worker_count: int = 0
