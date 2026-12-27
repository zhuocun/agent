"""Pure merge of a Continue stream onto a stopped answer."""

from __future__ import annotations

import json
from pathlib import Path

from app.messages.continue_in_place import (
    merge_continue_parts,
    rewrite_continuation_markers,
)

_FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "continue_in_place_merge_cases.json").read_text()
)
_CASES = _FIXTURE["cases"]
_REWRITE_CASES = _FIXTURE["rewriteCases"]
_CHUNK_CASES = _FIXTURE["chunkCases"]


def _id_map(raw: dict[str, int]) -> dict[int, int]:
    return {int(key): int(value) for key, value in raw.items()}


def _main_text(parts: list[dict[str, object]]) -> str:
    return "".join(
        str(part.get("text", ""))
        for part in parts
        if part.get("type") == "text" and part.get("subagentId") is None
    )


def test_merge_continue_parts_joins_text_and_unions_sources() -> None:
    merged = merge_continue_parts(
        [
            {"type": "reasoning", "text": "A"},
            {"type": "text", "text": "Hello"},
            {
                "type": "sources",
                "items": [{"id": 1, "title": "One", "url": "https://example.com/1"}],
                "requested": True,
            },
        ],
        [
            {"type": "reasoning", "text": "B"},
            {"type": "text", "text": " world"},
            {
                "type": "sources",
                "items": [
                    {"id": 1, "title": "One", "url": "https://example.com/1"},
                    {"id": 2, "title": "Two", "url": "https://example.com/2"},
                ],
                "requested": True,
            },
        ],
    )
    assert merged[0] == {"type": "reasoning", "text": "AB"}
    assert {"type": "text", "text": "Hello world"} in merged
    sources = next(part for part in merged if part["type"] == "sources")
    assert [item["url"] for item in sources["items"]] == [
        "https://example.com/1",
        "https://example.com/2",
    ]
    assert [item["id"] for item in sources["items"]] == [1, 2]


def test_shared_merge_cases_match_the_web_helper() -> None:
    for case in _CASES:
        merged = merge_continue_parts(case["base"], case["addition"])
        assert _main_text(merged) == case["mainText"], case["name"]
        if "taggedTexts" in case:
            tagged = [
                str(part.get("text", ""))
                for part in merged
                if part.get("type") == "text" and part.get("subagentId") is not None
            ]
            assert tagged == case["taggedTexts"], case["name"]
        if "sourceIds" in case:
            sources = next(part for part in merged if part["type"] == "sources")
            assert [item["id"] for item in sources["items"]] == case["sourceIds"], case[
                "name"
            ]
            assert [item["url"] for item in sources["items"]] == case["sourceUrls"], case[
                "name"
            ]
        if "runSummaryCount" in case:
            summaries = [
                part for part in merged if part.get("type") == "agentic_run_summary"
            ]
            assert len(summaries) == case["runSummaryCount"], case["name"]
            assert summaries[0]["subtotalUsd"] == case["runSummarySubtotalUsd"], case[
                "name"
            ]


def test_continue_keeps_searched_unset_on_an_older_answer_that_searched() -> None:
    merged = merge_continue_parts(
        [
            {
                "type": "tool_call",
                "id": "fake_web_search_1",
                "name": "web_search",
                "status": "succeeded",
            },
            {"type": "text", "text": "Stopped after search."},
            {"type": "sources", "items": [], "requested": True},
        ],
        [
            {"type": "text", "text": " Continued."},
            {
                "type": "sources",
                "items": [],
                "requested": True,
                "searched": False,
            },
        ],
    )
    sources = next(part for part in merged if part["type"] == "sources")
    assert "searched" not in sources
    assert sources["requested"] is True
    assert sources["items"] == []
    assert any(
        part.get("type") == "tool_call" and part.get("name") == "web_search"
        for part in merged
    )


def test_continue_writes_searched_false_only_when_both_sides_stored_false() -> None:
    merged = merge_continue_parts(
        [
            {"type": "text", "text": "No search."},
            {
                "type": "sources",
                "items": [],
                "requested": True,
                "searched": False,
            },
        ],
        [
            {"type": "text", "text": " Still none."},
            {
                "type": "sources",
                "items": [],
                "requested": True,
                "searched": False,
            },
        ],
    )
    sources = next(part for part in merged if part["type"] == "sources")
    assert sources["searched"] is False


def test_shared_rewrite_cases_match_the_web_helper() -> None:
    for case in _REWRITE_CASES:
        rewritten = rewrite_continuation_markers(case["text"], _id_map(case["idMap"]))
        assert rewritten == case["expected"], case["name"]


def test_shared_chunk_cases_rewrite_after_each_stream_piece() -> None:
    for case in _CHUNK_CASES:
        accumulated = ""
        id_map = _id_map(case["idMap"])
        for chunk, expected in zip(
            case["chunks"], case["expectedAfterEach"], strict=True
        ):
            accumulated += chunk
            rewritten = rewrite_continuation_markers(accumulated, id_map)
            assert rewritten == expected, case["name"]
