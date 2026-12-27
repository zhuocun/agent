"""Paid web-search count shared across one answer.

The OpenAI-compatible adapter can run several `stream()` calls for one
assistant turn: a registry-tool round re-invokes the provider, and a
tool-approval resume is a new HTTP request. Direct `stream()` calls that
omit a budget still get a fresh per-stream cap. Deep Research passes an
unlimited budget so those worker streams keep only their own limits.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

SEARCH_LIMIT_REACHED = "Search limit reached."


@dataclass
class SearchCallBudget:
    """Mutable paid-search count. `limit is None` means no cap."""

    limit: int | None
    used: int = 0

    @classmethod
    def capped(cls, limit: int, *, used: int = 0) -> SearchCallBudget:
        return cls(limit=max(1, limit), used=max(0, used))

    @classmethod
    def unlimited(cls) -> SearchCallBudget:
        return cls(limit=None)

    def try_consume(self) -> bool:
        """Record one paid call when the cap still allows it."""
        if self.limit is not None and self.used >= self.limit:
            return False
        self.used += 1
        return True


def budget_for_answer(
    *,
    limit: int,
    agentic_mode: str | None,
    prior_used: int = 0,
) -> SearchCallBudget:
    """Return the budget for one assistant answer.

    Deep Research keeps its own worker, round, and spend limits, so those
    streams are uncapped here. Ordinary chat and agentic single mode share
    one cap for the whole answer.
    """
    if agentic_mode == "deep_research":
        return SearchCallBudget.unlimited()
    return SearchCallBudget.capped(limit, used=prior_used)


def paid_search_calls_from_parts(parts: object) -> int:
    """Count paid `web_search` results already stored on a paused answer.

    Empty queries never reached the search backend, and calls refused with
    `Search limit reached.` did not search. Backend failures still count:
    the backend was called.
    """
    if not isinstance(parts, list):
        return 0
    calls_by_id: dict[str, dict[str, Any]] = {}
    for part in parts:
        if not isinstance(part, dict) or part.get("type") != "tool_call":
            continue
        call_id = part.get("id")
        if isinstance(call_id, str):
            calls_by_id[call_id] = part
    count = 0
    for part in parts:
        if not isinstance(part, dict) or part.get("type") != "tool_result":
            continue
        if part.get("name") != "web_search":
            continue
        if part.get("error") == SEARCH_LIMIT_REACHED:
            continue
        if not _query_from_search_result(part, calls_by_id).strip():
            continue
        count += 1
    return count


def _query_from_search_result(
    part: dict[str, Any],
    calls_by_id: dict[str, dict[str, Any]],
) -> str:
    output = part.get("output")
    if isinstance(output, dict):
        query = output.get("query")
        if isinstance(query, str):
            return query
    call_id = part.get("toolCallId") or part.get("tool_call_id")
    if not isinstance(call_id, str):
        return ""
    call = calls_by_id.get(call_id)
    if call is None:
        return ""
    raw_input = call.get("input")
    if isinstance(raw_input, dict):
        query = raw_input.get("query")
        if isinstance(query, str):
            return query
    return ""
