"""Grow a stopped assistant row in place when Continue asks for one message.

The live Continue stream still emits only the new tokens. Persistence joins
those tokens onto the stopped row so reload, share, export, and search see one
answer. Attempt ids live in ``server_state`` because the unique client-message
column can hold only the latest id, and a later Continue must still replay an
earlier attempt without charging again.
"""

from __future__ import annotations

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


def _source_key(item: object) -> str:
    if not isinstance(item, dict):
        return repr(item)
    for field in ("url", "id", "title"):
        value = item.get(field)
        if isinstance(value, str) and value:
            return f"{field}:{value}"
    return repr(sorted(item.items()))


def merge_continue_parts(
    base_parts: object,
    addition_parts: object,
) -> list[dict[str, Any]]:
    """Join a continuation onto the stopped answer.

    Untagged text and reasoning concatenate so a mid-word stop stays one
    string. Tool calls stay in order. Sources union by URL. Status keeps the
    continuation's last line when it searched. Agentic tagged parts append
    after the original sections.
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

    text = _text_of(base_flat, "text") + _text_of(addition_flat, "text")
    if text or any(part.get("type") == "text" for part in (*base_flat, *addition_flat)):
        merged.append({"type": "text", "text": text})

    source_items: list[Any] = []
    seen: set[str] = set()
    requested = False
    saw_sources = False
    for part in (*base_flat, *addition_flat):
        if part.get("type") != "sources":
            continue
        saw_sources = True
        requested = requested or bool(part.get("requested"))
        items = part.get("items")
        if not isinstance(items, list):
            continue
        for item in items:
            key = _source_key(item)
            if key in seen:
                continue
            seen.add(key)
            source_items.append(deepcopy(item))
    if saw_sources:
        merged.append(
            {"type": "sources", "items": source_items, "requested": requested}
        )

    known = {
        "reasoning",
        "tool_call",
        "tool_result",
        "status",
        "text",
        "sources",
    }
    for part in (*base_flat, *addition_flat):
        if part.get("type") not in known:
            merged.append(deepcopy(part))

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
