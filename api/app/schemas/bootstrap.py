"""BootstrapResponse — one round-trip replacement for all MOCK_* imports."""

from __future__ import annotations

from typing import Literal

from app.schemas.account import AccountInfo, UsageBudget
from app.schemas.common import CamelModel
from app.schemas.conversation import ConversationSummary
from app.schemas.preferences import ModelDefaults, UserPreferences
from app.schemas.project import ProjectSummary
from app.schemas.tag import Tag
from app.schemas.tier import ModelOption, ModelTier, PromptSuggestion

# Why web search is unavailable for this caller. `guest` means the session is
# anonymous. Null means the guest rule is not blocking search; route capability
# stays on each tier's `supportsWebSearch`. Old clients ignore both fields.
WebSearchUnavailableReason = Literal["guest"]
# Why Deep Research is unavailable for this caller. Same guest rule. Old
# clients ignore both fields and keep reading `agenticEnabled`.
DeepResearchUnavailableReason = Literal["guest"]


class BootstrapResponse(CamelModel):
    account: AccountInfo
    preferences: UserPreferences
    usage: UsageBudget
    model_tiers: list[ModelTier]
    # The models a person can pick by id. Older clients read `model_tiers`.
    models: list[ModelOption]
    model_defaults: ModelDefaults
    suggestions: list[PromptSuggestion]
    conversations: list[ConversationSummary]
    # Projects/Spaces: the caller's scoping containers, so the sidebar can
    # render the Projects section and the settings panel on first paint.
    projects: list[ProjectSummary]
    # Tags (Conversation Org v2): the caller's labels, so the sidebar can render
    # the Tags section + tag chips on first paint (mirrors `projects`).
    tags: list[Tag]
    # Agentic mode availability. True only when the server has BOTH
    # `AGENTIC_ENABLED` and `TOOLS_ENABLED` on (the orchestrator builds on the
    # tool seam). The FE gates its agentic-mode picker on this so it never offers
    # a mode the server would ignore. Defaults False so a flag-off build's
    # bootstrap shape is unchanged.
    agentic_enabled: bool = False
    # Caller-level search permission. False for guests even when a tier reports
    # `supportsWebSearch`. Defaults keep a stale client's parse unchanged.
    web_search_available: bool = True
    web_search_unavailable_reason: WebSearchUnavailableReason | None = None
    # Caller-level Deep Research permission. False for guests even when
    # `agenticEnabled` is true. Defaults keep a stale client's parse unchanged.
    deep_research_available: bool = True
    deep_research_unavailable_reason: DeepResearchUnavailableReason | None = None
