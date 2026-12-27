"""Paid web_search calls are capped across one OpenAI-compatible answer.

The provider stream runs every `web_search` call a round emits, for up to
three search rounds. `TOOL_MAX_CALLS_PER_ROUND` does not apply on that path.
These tests pin the per-answer paid-call cap: empty queries do not count,
over-limit calls never reach the search backend, every tool call is answered,
and the turn still finishes with a normal answer.
"""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
import respx

from app.config import Settings
from app.providers.factory import build_provider
from app.providers.openai import _MAX_SEARCH_ROUNDS, OpenAIProvider
from app.providers.protocol import AnswerDelta, Complete, ToolCall, ToolResult
from app.search.fake import FakeSearchProvider
from app.search.protocol import SourceItem
from tests.test_providers_openai_stream import (
    _COMPLETIONS_URL,
    _chunk,
    _sse_response,
    _stream_body,
    _tool_call_stream_body,
)

_LIMIT_MESSAGE = "Search limit reached."


class _CountingSearchProvider:
    """Records every query that actually reaches the search backend."""

    def __init__(self) -> None:
        self.queries: list[str] = []
        self._inner = FakeSearchProvider()

    async def search(self, query: str, *, max_results: int = 5) -> list[SourceItem]:
        self.queries.append(query)
        return await self._inner.search(query, max_results=max_results)


class _RaisingSearchProvider:
    def __init__(self) -> None:
        self.calls = 0

    async def search(self, query: str, *, max_results: int = 5) -> list[SourceItem]:
        self.calls += 1
        raise RuntimeError("backend down")


def _multi_tool_call_stream_body(
    queries: list[str],
    *,
    prompt_tokens: int = 4,
    completion_tokens: int = 3,
) -> str:
    """One completion that emits several `web_search` calls, in index order."""
    frames: list[str] = []
    for index, query in enumerate(queries):
        args = json.dumps({"query": query})
        frames.append(
            _chunk(
                {
                    "id": "chatcmpl-multi",
                    "object": "chat.completion.chunk",
                    "model": "deepseek-v4-pro",
                    "choices": [
                        {
                            "index": 0,
                            "delta": {
                                "tool_calls": [
                                    {
                                        "index": index,
                                        "id": f"call_{index}",
                                        "type": "function",
                                        "function": {
                                            "name": "web_search",
                                            "arguments": args,
                                        },
                                    }
                                ]
                            },
                            "finish_reason": None,
                        }
                    ],
                }
            )
        )
    frames.append(
        _chunk(
            {
                "id": "chatcmpl-multi",
                "object": "chat.completion.chunk",
                "model": "deepseek-v4-pro",
                "choices": [
                    {
                        "index": 0,
                        "delta": {},
                        "finish_reason": "tool_calls",
                    }
                ],
            }
        )
    )
    frames.append(
        _chunk(
            {
                "id": "chatcmpl-multi",
                "object": "chat.completion.chunk",
                "model": "deepseek-v4-pro",
                "choices": [],
                "usage": {
                    "prompt_tokens": prompt_tokens,
                    "completion_tokens": completion_tokens,
                    "total_tokens": prompt_tokens + completion_tokens,
                    "completion_tokens_details": {"reasoning_tokens": 0},
                    "prompt_tokens_details": {"cached_tokens": 0},
                },
            }
        )
    )
    frames.append("data: [DONE]\n\n")
    return "".join(frames)


def _provider(
    search: _CountingSearchProvider | _RaisingSearchProvider,
    *,
    max_search_calls: int | None = None,
) -> OpenAIProvider:
    kwargs: dict[str, Any] = {
        "api_key": "test-key",
        "base_url": "https://api.openai.com/v1",
        "search_provider": search,
    }
    if max_search_calls is not None:
        kwargs["max_search_calls"] = max_search_calls
    return OpenAIProvider(**kwargs)


async def _collect(provider: OpenAIProvider) -> dict[str, Any]:
    calls: list[ToolCall] = []
    results: list[ToolResult] = []
    answer_parts: list[str] = []
    completes: list[Complete] = []
    async for event in provider.stream(
        model_id="deepseek-v4-pro", history=[], user_text="hi", web_search=True
    ):
        if isinstance(event, ToolCall) and event.name == "web_search":
            calls.append(event)
        elif isinstance(event, ToolResult) and event.name == "web_search":
            results.append(event)
        elif isinstance(event, AnswerDelta):
            answer_parts.append(event.text)
        elif isinstance(event, Complete):
            completes.append(event)
    return {
        "calls": calls,
        "results": results,
        "answer": "".join(answer_parts),
        "completes": completes,
    }


def _tool_messages(request: httpx.Request) -> list[dict[str, Any]]:
    body = json.loads(request.content)
    return [message for message in body["messages"] if message["role"] == "tool"]


def test_search_max_calls_setting_defaults_to_12() -> None:
    settings = Settings()  # type: ignore[call-arg]
    assert settings.search_max_calls_per_message == 12


def test_search_max_calls_setting_reads_env_alias() -> None:
    settings = Settings(SEARCH_MAX_CALLS_PER_MESSAGE=7)  # type: ignore[call-arg]
    assert settings.search_max_calls_per_message == 7


def test_factory_passes_search_call_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PROVIDER_BACKEND", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("SEARCH_BACKEND", "fake")
    monkeypatch.setenv("SEARCH_MAX_CALLS_PER_MESSAGE", "5")
    from app.config import get_settings

    get_settings.cache_clear()
    try:
        provider = build_provider()
        assert isinstance(provider, OpenAIProvider)
        assert provider._max_search_calls == 5
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
@respx.mock
async def test_one_round_runs_first_calls_and_refuses_the_rest() -> None:
    search = _CountingSearchProvider()
    queries = [f"q{i}" for i in range(14)]
    first = _sse_response(_multi_tool_call_stream_body(queries))
    second = _sse_response(
        _stream_body(prompt_tokens=8, completion_tokens=6, answer_chunks=("Done.",))
    )
    route = respx.post(_COMPLETIONS_URL).mock(side_effect=[first, second])

    collected = await _collect(_provider(search))

    assert search.queries == queries[:12]
    assert [call.id for call in collected["calls"]] == [f"call_{i}" for i in range(14)]
    assert [result.tool_call_id for result in collected["results"]] == [
        f"call_{i}" for i in range(14)
    ]
    refused = collected["results"][12:]
    assert all(result.status == "failed" for result in refused)
    assert all(result.error == _LIMIT_MESSAGE for result in refused)
    tool_messages = _tool_messages(route.calls[1].request)
    assert len(tool_messages) == 14
    for message in tool_messages[12:]:
        payload = json.loads(message["content"])
        assert payload["error"] == _LIMIT_MESSAGE
        assert payload["results"] == []
    assert collected["answer"] == "Done."
    assert len(collected["completes"]) == 1


@pytest.mark.asyncio
@respx.mock
async def test_limit_counts_across_rounds_including_the_last_search_round() -> None:
    search = _CountingSearchProvider()
    round1 = _sse_response(_multi_tool_call_stream_body([f"a{i}" for i in range(5)]))
    round2 = _sse_response(_multi_tool_call_stream_body([f"b{i}" for i in range(5)]))
    round3 = _sse_response(_multi_tool_call_stream_body([f"c{i}" for i in range(5)]))
    answer = _sse_response(
        _stream_body(prompt_tokens=2, completion_tokens=2, answer_chunks=("Final.",))
    )
    route = respx.post(_COMPLETIONS_URL).mock(side_effect=[round1, round2, round3, answer])

    collected = await _collect(_provider(search))

    assert search.queries == [f"a{i}" for i in range(5)] + [f"b{i}" for i in range(5)] + [
        "c0",
        "c1",
    ]
    assert len(collected["calls"]) == 15
    assert len(collected["results"]) == 15
    refused = [result for result in collected["results"] if result.error == _LIMIT_MESSAGE]
    assert [result.tool_call_id for result in refused] == ["call_2", "call_3", "call_4"]
    last_round_tools = _tool_messages(route.calls[3].request)
    refused_payloads = [
        json.loads(message["content"])
        for message in last_round_tools
        if json.loads(message["content"]).get("error") == _LIMIT_MESSAGE
    ]
    assert len(refused_payloads) == 3
    assert collected["answer"] == "Final."
    assert len(collected["completes"]) == 1


@pytest.mark.asyncio
@respx.mock
async def test_last_loop_round_refuses_calls_after_the_limit() -> None:
    """The capped final round still answers leftover calls without searching."""
    search = _CountingSearchProvider()
    bodies = [
        _sse_response(_multi_tool_call_stream_body([f"r{round_index}-{i}" for i in range(4)]))
        for round_index in range(_MAX_SEARCH_ROUNDS)
    ] + [
        _sse_response(
            _stream_body(prompt_tokens=1, completion_tokens=1, answer_chunks=("Capped.",))
        )
    ]
    route = respx.post(_COMPLETIONS_URL).mock(side_effect=bodies)

    collected = await _collect(_provider(search))

    # Three search rounds of 4 paid calls reach the default cap of 12. The
    # forced last round still emits 4 calls; none of those may search.
    assert len(search.queries) == 12
    assert search.queries == [
        f"r{round_index}-{i}" for round_index in range(3) for i in range(4)
    ]
    last_round_results = collected["results"][-4:]
    assert all(result.error == _LIMIT_MESSAGE for result in last_round_results)
    assert len(collected["calls"]) == len(collected["results"]) == 16
    compelled = json.loads(route.calls[-1].request.content)
    assert "tools" not in compelled
    assert collected["answer"] == "Capped."
    assert len(collected["completes"]) == 1


@pytest.mark.asyncio
@respx.mock
async def test_empty_and_whitespace_queries_do_not_count() -> None:
    search = _CountingSearchProvider()
    first = _sse_response(_multi_tool_call_stream_body(["", "   ", "paid-1", "paid-2"]))
    second = _sse_response(
        _stream_body(prompt_tokens=2, completion_tokens=2, answer_chunks=("Ok.",))
    )
    respx.post(_COMPLETIONS_URL).mock(side_effect=[first, second])

    collected = await _collect(_provider(search, max_search_calls=2))

    assert search.queries == ["paid-1", "paid-2"]
    assert [result.status for result in collected["results"]] == [
        "succeeded",
        "succeeded",
        "succeeded",
        "succeeded",
    ]
    assert collected["answer"] == "Ok."
    assert len(collected["completes"]) == 1


@pytest.mark.asyncio
@respx.mock
async def test_empty_query_after_limit_still_does_not_search() -> None:
    search = _CountingSearchProvider()
    first = _sse_response(_multi_tool_call_stream_body(["paid-1", "paid-2", "", "paid-3"]))
    second = _sse_response(
        _stream_body(prompt_tokens=2, completion_tokens=2, answer_chunks=("Ok.",))
    )
    route = respx.post(_COMPLETIONS_URL).mock(side_effect=[first, second])

    collected = await _collect(_provider(search, max_search_calls=2))

    assert search.queries == ["paid-1", "paid-2"]
    assert collected["results"][2].status == "succeeded"
    assert collected["results"][2].error is None
    assert collected["results"][3].error == _LIMIT_MESSAGE
    tool_messages = _tool_messages(route.calls[1].request)
    assert json.loads(tool_messages[2]["content"]) == {"results": []}
    assert json.loads(tool_messages[3]["content"])["error"] == _LIMIT_MESSAGE
    assert collected["answer"] == "Ok."


@pytest.mark.asyncio
@respx.mock
async def test_backend_failure_counts_as_a_paid_call() -> None:
    search = _RaisingSearchProvider()
    first = _sse_response(_multi_tool_call_stream_body(["one", "two", "three"]))
    second = _sse_response(
        _stream_body(prompt_tokens=2, completion_tokens=2, answer_chunks=("Ok.",))
    )
    respx.post(_COMPLETIONS_URL).mock(side_effect=[first, second])

    collected = await _collect(_provider(search, max_search_calls=2))

    assert search.calls == 2
    assert collected["results"][0].error == "Search backend unavailable."
    assert collected["results"][1].error == "Search backend unavailable."
    assert collected["results"][2].error == _LIMIT_MESSAGE
    assert collected["answer"] == "Ok."
    assert len(collected["completes"]) == 1


@pytest.mark.asyncio
@respx.mock
async def test_each_stream_starts_a_new_count() -> None:
    """A later answer, including Continue or regenerate, starts from zero."""
    search = _CountingSearchProvider()
    first_answer = [
        _sse_response(_tool_call_stream_body(query="first", prompt_tokens=2, completion_tokens=2)),
        _sse_response(
            _stream_body(prompt_tokens=2, completion_tokens=2, answer_chunks=("One.",))
        ),
    ]
    second_answer = [
        _sse_response(_tool_call_stream_body(query="second", prompt_tokens=2, completion_tokens=2)),
        _sse_response(
            _stream_body(prompt_tokens=2, completion_tokens=2, answer_chunks=("Two.",))
        ),
    ]
    respx.post(_COMPLETIONS_URL).mock(side_effect=[*first_answer, *second_answer])
    provider = _provider(search, max_search_calls=1)

    first = await _collect(provider)
    second = await _collect(provider)

    assert search.queries == ["first", "second"]
    assert first["answer"] == "One."
    assert second["answer"] == "Two."
    assert first["results"][0].error is None
    assert second["results"][0].error is None
