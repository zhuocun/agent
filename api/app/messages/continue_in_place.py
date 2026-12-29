"""Grow a stopped assistant row in place when Continue asks for one message.

The live Continue stream still emits only the new tokens. Persistence joins
those tokens onto the stopped row so reload, share, export, and search see one
answer. Attempt ids live in ``server_state`` because the unique client-message
column can hold only the latest id, and a later Continue must still replay an
earlier attempt without charging again.
"""

from __future__ import annotations

import re
from copy import deepcopy
from typing import Any
from uuid import UUID

CONTINUE_STATE_KEY = "continueInPlace"
CONTINUE_BASE_KEY = "base"
CONTINUE_ATTEMPTS_KEY = "attempts"


def _dict_parts(parts: object) -> list[dict[str, Any]]:
    if not isinstance(parts, list):
        return []
    return [part for part in parts if isinstance(part, dict)]


def _text_of(parts: list[dict[str, Any]], part_type: str) -> str:
    return "".join(
        str(part.get("text", ""))
        for part in parts
        if part.get("type") == part_type and part.get("subagentId") is None
    )


_MARKER = re.compile(r"\[(\d{1,4})\]")
_IDENT = re.compile(r"[A-Za-z0-9_]")
_CITATION_LABEL = re.compile(r"\d{1,4}")


def _preceded_by_ident(text: str, index: int) -> bool:
    return index > 0 and _IDENT.fullmatch(text[index - 1]) is not None


def _skip_non_citation_marker(text: str, end: int) -> bool:
    """Leave links, reference labels, definitions, and unfinished pairs alone."""
    if end >= len(text):
        return False
    nxt = text[end]
    if nxt in {"(", ":"}:
        return True
    if nxt != "[":
        return False
    rest = text[end + 1 :]
    close = rest.find("]")
    if close < 0:
        return True
    return _CITATION_LABEL.fullmatch(rest[:close]) is None


def _source_items(parts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for part in parts:
        if part.get("type") != "sources":
            continue
        raw = part.get("items")
        if not isinstance(raw, list):
            continue
        items.extend(item for item in raw if isinstance(item, dict))
    return items


def _assign_continue_sources(
    base_flat: list[dict[str, Any]],
    addition_flat: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[int, int], bool, bool, bool | None]:
    """Keep original source ids and give every new URL the next free number."""
    merged: list[dict[str, Any]] = []
    url_to_id: dict[str, int] = {}
    used_ids: set[int] = set()
    requested = False
    saw_sources = False
    searched_true = False
    searched_false = False
    searched_unknown = False
    for item in _source_items(base_flat):
        saw_sources = True
        copied = deepcopy(item)
        merged.append(copied)
        item_id = copied.get("id")
        if isinstance(item_id, int):
            used_ids.add(item_id)
        url = copied.get("url")
        if isinstance(url, str) and url and isinstance(item_id, int):
            url_to_id[url] = item_id
    next_id = (max(used_ids) + 1) if used_ids else 1
    id_map: dict[int, int] = {}
    for part in addition_flat:
        if part.get("type") != "sources":
            continue
        saw_sources = True
        requested = requested or bool(part.get("requested"))
        searched_true, searched_false, searched_unknown = _note_searched(
            part, searched_true, searched_false, searched_unknown
        )
        raw = part.get("items")
        if not isinstance(raw, list):
            continue
        for item in raw:
            if not isinstance(item, dict):
                continue
            url = item.get("url")
            old_id = item.get("id")
            if isinstance(url, str) and url and url in url_to_id:
                if isinstance(old_id, int):
                    id_map[old_id] = url_to_id[url]
                continue
            copied = deepcopy(item)
            new_id = next_id
            next_id += 1
            copied["id"] = new_id
            merged.append(copied)
            used_ids.add(new_id)
            if isinstance(url, str) and url:
                url_to_id[url] = new_id
            if isinstance(old_id, int):
                id_map[old_id] = new_id
    for part in base_flat:
        if part.get("type") == "sources":
            requested = requested or bool(part.get("requested"))
            searched_true, searched_false, searched_unknown = _note_searched(
                part, searched_true, searched_false, searched_unknown
            )
            saw_sources = True
    return (
        merged,
        id_map,
        requested,
        saw_sources,
        _merged_searched(searched_true, searched_false, searched_unknown),
    )


def _note_searched(
    part: dict[str, Any],
    searched_true: bool,
    searched_false: bool,
    searched_unknown: bool,
) -> tuple[bool, bool, bool]:
    raw = part.get("searched")
    if raw is True:
        return True, searched_false, searched_unknown
    if raw is False:
        return searched_true, True, searched_unknown
    return searched_true, searched_false, True


def _merged_searched(
    searched_true: bool,
    searched_false: bool,
    searched_unknown: bool,
) -> bool | None:
    # A search that ran on either side stays true. Write false only when every
    # sources part stored false. Leave the field unset when any side is unknown
    # so an older answer can still fall back to its saved search step.
    if searched_true:
        return True
    if searched_unknown or not searched_false:
        return None
    return False


def rewrite_continuation_markers(text: str, id_map: dict[int, int]) -> str:
    """Point continuation `[n]` markers at the merged source ids.

    Each real citation rewrites once. Adjacent `[1][2]` markers both rewrite.
    Markers inside fenced code, inline code, markdown links, reference links,
    reference definitions, or array indexing stay unchanged. An id with no
    matching source stays unchanged. An unfinished trailing `[`, `[12`, or
    `[1][` stays literal so a split stream chunk can finish on the next pass.
    """
    if not text or not id_map:
        return text
    out: list[str] = []
    i = 0
    n = len(text)
    in_fence = False
    in_inline = False
    while i < n:
        if text.startswith("```", i) and not in_inline:
            in_fence = not in_fence
            out.append("```")
            i += 3
            continue
        ch = text[i]
        if ch == "`" and not in_fence:
            in_inline = not in_inline
            out.append(ch)
            i += 1
            continue
        if in_fence or in_inline:
            out.append(ch)
            i += 1
            continue
        if ch == "[":
            if _preceded_by_ident(text, i):
                out.append(ch)
                i += 1
                continue
            match = _MARKER.match(text, i)
            if match is None:
                out.append(ch)
                i += 1
                continue
            end = match.end()
            if _skip_non_citation_marker(text, end):
                out.append(match.group(0))
                i = end
                continue
            old_id = int(match.group(1))
            new_id = id_map.get(old_id, old_id)
            out.append(f"[{new_id}]")
            i = end
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _collapse_run_summaries(parts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    summaries = [part for part in parts if part.get("type") == "agentic_run_summary"]
    if len(summaries) <= 1:
        return parts
    kept = deepcopy(summaries[-1])
    total = 0.0
    saw_cost = False
    failed = 0
    halted = False
    for summary in summaries:
        value = summary.get("subtotalUsd")
        if isinstance(value, (int, float)):
            total += float(value)
            saw_cost = True
        workers = summary.get("failedWorkers")
        if isinstance(workers, int):
            failed += workers
        halted = halted or bool(summary.get("budgetHalted"))
    if saw_cost:
        kept["subtotalUsd"] = total
    if failed:
        kept["failedWorkers"] = failed
    if halted:
        kept["budgetHalted"] = True
    collapsed = [part for part in parts if part.get("type") != "agentic_run_summary"]
    collapsed.append(kept)
    return collapsed


def merge_continue_parts(
    base_parts: object,
    addition_parts: object,
) -> list[dict[str, Any]]:
    """Join a continuation onto the stopped answer.

    Untagged text and reasoning concatenate so a mid-word stop stays one
    string. Tool calls stay in order. Sources keep original ids and give each
    new URL the next free number. Continuation markers rewrite to those ids.
    Status keeps the continuation's last line when it searched. Agentic tagged
    parts append after the original sections. Run summaries collapse to one
    receipt whose cost is the sum.
    """
    base = _dict_parts(base_parts)
    addition = _dict_parts(addition_parts)
    if not addition:
        return deepcopy(base)

    base_tagged = [part for part in base if part.get("subagentId") is not None]
    addition_tagged = [part for part in addition if part.get("subagentId") is not None]
    base_flat = [part for part in base if part.get("subagentId") is None]
    addition_flat = [part for part in addition if part.get("subagentId") is None]

    merged: list[dict[str, Any]] = []
    reasoning = _text_of(base_flat, "reasoning") + _text_of(addition_flat, "reasoning")
    if reasoning:
        duration = 0.0
        saw_duration = False
        for part in (*base_flat, *addition_flat):
            if part.get("type") != "reasoning":
                continue
            value = part.get("durationSec")
            if isinstance(value, (int, float)):
                duration += float(value)
                saw_duration = True
        reasoning_part: dict[str, Any] = {"type": "reasoning", "text": reasoning}
        if saw_duration:
            reasoning_part["durationSec"] = duration
        merged.append(reasoning_part)

    for part in base_flat:
        if part.get("type") in {"tool_call", "tool_result"}:
            merged.append(deepcopy(part))
    for part in addition_flat:
        if part.get("type") in {"tool_call", "tool_result"}:
            merged.append(deepcopy(part))

    status_part = next(
        (part for part in reversed(addition_flat) if part.get("type") == "status"),
        None,
    )
    if status_part is None:
        status_part = next(
            (part for part in reversed(base_flat) if part.get("type") == "status"),
            None,
        )
    if status_part is not None:
        merged.append(deepcopy(status_part))

    source_items, id_map, requested, saw_sources, searched = _assign_continue_sources(
        base_flat, addition_flat
    )
    addition_text = rewrite_continuation_markers(
        _text_of(addition_flat, "text"), id_map
    )
    text = _text_of(base_flat, "text") + addition_text
    if text or any(part.get("type") == "text" for part in (*base_flat, *addition_flat)):
        merged.append({"type": "text", "text": text})

    if saw_sources:
        sources_part: dict[str, Any] = {
            "type": "sources",
            "items": source_items,
            "requested": requested,
        }
        if searched is not None:
            sources_part["searched"] = searched
        merged.append(sources_part)

    known = {
        "reasoning",
        "tool_call",
        "tool_result",
        "status",
        "text",
        "sources",
    }
    extras: list[dict[str, Any]] = []
    for part in (*base_flat, *addition_flat):
        if part.get("type") not in known:
            extras.append(deepcopy(part))
    merged.extend(_collapse_run_summaries(extras))

    merged.extend(deepcopy(base_tagged))
    merged.extend(deepcopy(addition_tagged))
    return merged


def continue_state(server_state: object) -> dict[str, Any]:
    if not isinstance(server_state, dict):
        return {}
    raw = server_state.get(CONTINUE_STATE_KEY)
    return dict(raw) if isinstance(raw, dict) else {}


def put_continue_state(
    server_state: dict[str, Any] | None,
    state: dict[str, Any] | None,
) -> dict[str, Any] | None:
    next_state = dict(server_state) if isinstance(server_state, dict) else {}
    if state:
        next_state[CONTINUE_STATE_KEY] = state
    else:
        next_state.pop(CONTINUE_STATE_KEY, None)
    return next_state or None


def snapshot_continue_base(
    *,
    parts: object,
    status: str | None,
    attribution: object,
    cost_usd: float | None,
    server_state: object,
) -> dict[str, Any]:
    return {
        "parts": deepcopy(_dict_parts(parts)),
        "status": status,
        "attribution": deepcopy(attribution) if isinstance(attribution, dict) else None,
        "costUsd": cost_usd,
        "serverState": deepcopy(server_state) if isinstance(server_state, dict) else None,
    }


def find_continue_attempt(
    server_state: object,
    client_message_id: UUID | str,
) -> dict[str, Any] | None:
    wanted = str(client_message_id)
    attempts = continue_state(server_state).get(CONTINUE_ATTEMPTS_KEY)
    if not isinstance(attempts, list):
        return None
    for attempt in attempts:
        if isinstance(attempt, dict) and str(attempt.get("clientMessageId")) == wanted:
            return attempt
    return None


def upsert_continue_attempt(
    server_state: dict[str, Any] | None,
    *,
    client_message_id: UUID | str,
    fingerprint: dict[str, Any] | None,
    status: str,
    replay_parts: list[dict[str, Any]] | None = None,
    replay_attribution: dict[str, Any] | None = None,
) -> dict[str, Any]:
    state = continue_state(server_state)
    attempts_raw = state.get(CONTINUE_ATTEMPTS_KEY)
    attempts: list[dict[str, Any]] = (
        [dict(item) for item in attempts_raw if isinstance(item, dict)]
        if isinstance(attempts_raw, list)
        else []
    )
    wanted = str(client_message_id)
    record: dict[str, Any] = {
        "clientMessageId": wanted,
        "fingerprint": fingerprint,
        "status": status,
    }
    if replay_parts is not None:
        record["replayParts"] = deepcopy(replay_parts)
    if replay_attribution is not None:
        record["replayAttribution"] = deepcopy(replay_attribution)
    replaced = False
    for index, attempt in enumerate(attempts):
        if str(attempt.get("clientMessageId")) == wanted:
            merged = dict(attempt)
            merged.update(record)
            attempts[index] = merged
            replaced = True
            break
    if not replaced:
        attempts.append(record)
    state[CONTINUE_ATTEMPTS_KEY] = attempts
    next_state = put_continue_state(server_state, state)
    return next_state or {}


def mark_continue_attempt_in_flight(
    server_state: dict[str, Any] | None,
    *,
    client_message_id: UUID | str,
    fingerprint: dict[str, Any] | None,
    base: dict[str, Any],
) -> dict[str, Any]:
    state = continue_state(server_state)
    state[CONTINUE_BASE_KEY] = base
    stamped = put_continue_state(server_state, state)
    return upsert_continue_attempt(
        stamped,
        client_message_id=client_message_id,
        fingerprint=fingerprint,
        status="in_flight",
    )


def continue_base(server_state: object) -> dict[str, Any] | None:
    base = continue_state(server_state).get(CONTINUE_BASE_KEY)
    return dict(base) if isinstance(base, dict) else None


def finish_continue_attempt(
    server_state: dict[str, Any] | None,
    *,
    client_message_id: UUID | str,
    fingerprint: dict[str, Any] | None,
    status: str,
    replay_parts: list[dict[str, Any]],
    replay_attribution: dict[str, Any] | None,
) -> dict[str, Any] | None:
    state = continue_state(server_state)
    state.pop(CONTINUE_BASE_KEY, None)
    stamped = put_continue_state(server_state, state)
    return upsert_continue_attempt(
        stamped,
        client_message_id=client_message_id,
        fingerprint=fingerprint,
        status=status,
        replay_parts=replay_parts,
        replay_attribution=replay_attribution,
    )


def clear_in_flight_continue(
    server_state: dict[str, Any] | None,
    client_message_id: UUID | str,
) -> dict[str, Any] | None:
    """Drop an unfinished attempt and restore the pre-continue snapshot."""
    state = continue_state(server_state)
    base = state.get(CONTINUE_BASE_KEY)
    attempts_raw = state.get(CONTINUE_ATTEMPTS_KEY)
    attempts = (
        [
            dict(item)
            for item in attempts_raw
            if isinstance(item, dict)
            and str(item.get("clientMessageId")) != str(client_message_id)
        ]
        if isinstance(attempts_raw, list)
        else []
    )
    restored = (
        dict(base["serverState"])
        if isinstance(base, dict) and isinstance(base.get("serverState"), dict)
        else (dict(server_state) if isinstance(server_state, dict) else {})
    )
    restored.pop(CONTINUE_STATE_KEY, None)
    if attempts:
        kept = continue_state(server_state)
        kept.pop(CONTINUE_BASE_KEY, None)
        kept[CONTINUE_ATTEMPTS_KEY] = attempts
        restored[CONTINUE_STATE_KEY] = kept
    return restored or None


def added_cost_usd(base_cost: object, call_cost: float | None) -> float:
    prior = float(base_cost) if isinstance(base_cost, (int, float)) else 0.0
    current = float(call_cost) if call_cost is not None else 0.0
    return prior + current


def _breakdown_of(attribution: object) -> dict[str, Any] | None:
    if not isinstance(attribution, dict):
        return None
    breakdown = attribution.get("breakdown")
    return dict(breakdown) if isinstance(breakdown, dict) else None


# Stored attribution only (the wire schema drops it): how much of the row's
# `cost_usd` the person's own key paid on a turn the platform otherwise paid for.
OWN_KEY_COST_KEY = "ownKeyCostUsd"


def own_key_cost_usd(attribution: object) -> float:
    value = attribution.get(OWN_KEY_COST_KEY) if isinstance(attribution, dict) else None
    return float(value) if isinstance(value, (int, float)) else 0.0


def call_was_billed(attribution: object, cost_usd: float | None) -> bool:
    if isinstance(cost_usd, (int, float)) and float(cost_usd) > 0:
        return True
    breakdown = _breakdown_of(attribution)
    if breakdown is None:
        return False
    for field in ("inputTokens", "outputTokens", "reasoningTokens", "cachedInputTokens"):
        value = breakdown.get(field)
        if isinstance(value, int) and value > 0:
            return True
    subtotal = breakdown.get("subtotalUsd")
    return isinstance(subtotal, (int, float)) and float(subtotal) > 0


def _prior_call_breakdowns(base_attribution: object) -> list[dict[str, Any]]:
    if not isinstance(base_attribution, dict):
        return []
    stored = base_attribution.get("callBreakdowns")
    if isinstance(stored, list):
        calls = [dict(item) for item in stored if isinstance(item, dict)]
        if calls:
            return calls
    breakdown = _breakdown_of(base_attribution)
    return [breakdown] if breakdown is not None else []


def _rates_agree(calls: list[dict[str, Any]]) -> bool:
    if not calls:
        return True
    first = calls[0]
    keys = (
        "listPriceInPerM",
        "listPriceOutPerM",
        "currency",
        "promoApplied",
        "longContext",
    )
    return all(
        all(call.get(key) == first.get(key) for key in keys) for call in calls[1:]
    )


def _summed_breakdown(calls: list[dict[str, Any]], total_cost: float) -> dict[str, Any]:
    summed = dict(calls[0])
    for field in (
        "inputTokens",
        "outputTokens",
        "reasoningTokens",
        "cachedInputTokens",
    ):
        summed[field] = sum(
            int(call.get(field) or 0)
            for call in calls
            if isinstance(call.get(field), int) or call.get(field) is None
        )
    summed["subtotalUsd"] = total_cost
    summed["sessionSurchargeUsd"] = sum(
        float(call.get("sessionSurchargeUsd") or 0) for call in calls
    )
    return summed


def merge_continue_attribution(
    base_attribution: object,
    call_attribution: dict[str, Any],
    *,
    total_cost: float,
    call_cost: float | None,
) -> dict[str, Any]:
    """Build a receipt whose tokens, rates, and total describe every billed call.

    A continuation that billed nothing keeps the original receipt. When every
    call used the same rates, the top-level breakdown sums the tokens. When
    the rates differ, each call's price stays beside the total.
    """
    if not call_was_billed(call_attribution, call_cost):
        if isinstance(base_attribution, dict):
            return deepcopy(base_attribution)
        return dict(call_attribution)

    calls = _prior_call_breakdowns(base_attribution)
    call_breakdown = _breakdown_of(call_attribution)
    if call_breakdown is not None:
        calls.append(call_breakdown)
    payload = dict(call_attribution)
    payload["costUsd"] = total_cost
    own_key = own_key_cost_usd(base_attribution) + own_key_cost_usd(call_attribution)
    if own_key > 0:
        payload[OWN_KEY_COST_KEY] = own_key
    if calls:
        payload["callBreakdowns"] = deepcopy(calls)
        if _rates_agree(calls):
            payload["breakdown"] = _summed_breakdown(calls, total_cost)
        else:
            # One rate pair cannot describe two prices. Keep the last call's
            # own tokens and rates, and name every call beside the total.
            payload["breakdown"] = dict(calls[-1])
    return payload


def attribution_with_total_cost(
    attribution: dict[str, Any],
    total_cost: float,
) -> dict[str, Any]:
    payload = dict(attribution)
    payload["costUsd"] = total_cost
    breakdown = payload.get("breakdown")
    if isinstance(breakdown, dict):
        next_breakdown = dict(breakdown)
        next_breakdown["subtotalUsd"] = total_cost
        payload["breakdown"] = next_breakdown
    return payload
