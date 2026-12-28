"""Web-search HTTP completions inside one stream are priced separately.

DeepSeek web search makes one Chat Completions call per search round, then a
follow-up completion. Summing those tokens and pricing the sum at the outer
stream start records the wrong dollar amount when the calls sit on opposite
sides of a peak boundary. These cases fail on that summed reprice.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import httpx
import pytest
import respx

from app.config import get_settings
from app.errors import AppError
from app.providers.pricing import compute_cost_breakdown, set_pricing_clock
from app.providers.protocol import Complete, UsageUpdate
from app.providers.tiers import flash_binding, get_binding
from app.streaming.turn_money import TurnMoney, price_provider_call
from app.streaming.turn_reducer import TurnState
from app.tools.agent_loop import make_usage_folder
from tests.test_providers_openai_stream import (
    _COMPLETIONS_URL,
    _search_provider,
    _sse_response,
    _stream_body,
    _tool_call_stream_body,
)

pytestmark = pytest.mark.asyncio

# Monday 2026-12-21 is a normal weekday, not a Chinese public holiday.
_PEAK_BEFORE_0400 = datetime(2026, 12, 21, 3, 59, tzinfo=UTC)
_OFF_AT_0400 = datetime(2026, 12, 21, 4, 0, tzinfo=UTC)

_FIRST_TOKENS = 1_000_000
_SECOND_TOKENS = 2_000_000


def _binding():
    binding = flash_binding(get_binding("smart"))
    assert binding is not None
    assert binding.provider_id == "deepseek"
    return binding


def _price(tokens: int, when: datetime) -> float:
    return compute_cost_breakdown(
        usage=UsageUpdate(input_tokens=tokens, output_tokens=0),
        binding=_binding(),
        now=when,
    ).subtotal_usd


def _clocked_search_route(*, second: httpx.Response | Exception) -> None:
    """First completion starts at 03:59 UTC; the follow-up starts at 04:00 UTC."""
    first = _sse_response(
        _tool_call_stream_body(
            query="boundary",
            prompt_tokens=_FIRST_TOKENS,
            completion_tokens=0,
        )
    )
    calls = {"n": 0}

    def _side_effect(request: httpx.Request) -> httpx.Response:
        del request
        calls["n"] += 1
        if calls["n"] == 1:
            set_pricing_clock(_OFF_AT_0400)
            return first
        if isinstance(second, Exception):
            raise second
        return second

    respx.post(_COMPLETIONS_URL).mock(side_effect=_side_effect)


async def _priced_events() -> list[UsageUpdate | Complete]:
    binding = _binding()
    provider = _search_provider()
    started_at = _PEAK_BEFORE_0400
    set_pricing_clock(started_at)
    priced: list[UsageUpdate | Complete] = []
    stream = price_provider_call(
        provider.stream(
            model_id="deepseek-flash",
            history=[],
            user_text="hi",
            web_search=True,
        ),
        binding=binding,
        image_count=0,
        started_at=started_at,
    )
    async for event in stream:
        if isinstance(event, (UsageUpdate, Complete)):
            priced.append(event)
    return priced


@respx.mock
async def test_web_search_completions_across_0400_bill_each_start() -> None:
    """1e6 tokens at 03:59 plus 2e6 at 04:00 must bill 0.6, not 0.9."""
    second = _sse_response(
        _stream_body(
            prompt_tokens=_SECOND_TOKENS,
            completion_tokens=0,
            answer_chunks=("done",),
        )
    )
    _clocked_search_route(second=second)

    events = await _priced_events()
    completes = [event for event in events if isinstance(event, Complete)]
    assert len(completes) == 1
    usage = completes[0].usage
    assert usage.input_tokens == _FIRST_TOKENS + _SECOND_TOKENS
    expected = _price(_FIRST_TOKENS, _PEAK_BEFORE_0400) + _price(_SECOND_TOKENS, _OFF_AT_0400)
    summed_at_start = _price(_FIRST_TOKENS + _SECOND_TOKENS, _PEAK_BEFORE_0400)
    assert expected == pytest.approx(0.6)
    assert summed_at_start == pytest.approx(0.9)
    assert usage.priced_cost_usd == pytest.approx(expected)

    fold, _reset, get_cumulative = make_usage_folder()
    for event in events:
        fold(event)
    cumulative = get_cumulative()
    assert cumulative.input_tokens == _FIRST_TOKENS + _SECOND_TOKENS
    assert cumulative.priced_cost_usd == pytest.approx(expected)

    state = TurnState()
    state.usage = cumulative
    money = TurnMoney(
        settings=get_settings(),
        binding=_binding(),
        fallback_binding=None,
        image_attachment_count=0,
        state=state,
        agentic_active=False,
        resume_seed=None,
    )
    _breakdown, turn_cost, billable = money.boundary_money()
    assert money.cost_for_usage(cumulative) == pytest.approx(expected)
    assert turn_cost == pytest.approx(expected)
    assert billable == pytest.approx(expected)


@respx.mock
async def test_web_search_failure_after_first_completion_keeps_that_usage() -> None:
    """A follow-up completion that fails still bills the first completion."""
    _clocked_search_route(second=httpx.Response(500, json={"error": {"message": "boom"}}))
    binding = _binding()
    provider = _search_provider()
    set_pricing_clock(_PEAK_BEFORE_0400)
    seen: list[UsageUpdate] = []
    stream = price_provider_call(
        provider.stream(
            model_id="deepseek-flash",
            history=[],
            user_text="hi",
            web_search=True,
        ),
        binding=binding,
        image_count=0,
        started_at=_PEAK_BEFORE_0400,
    )
    with pytest.raises(AppError):
        async for event in stream:
            if isinstance(event, UsageUpdate):
                seen.append(event)

    assert seen
    usage = seen[-1]
    assert usage.input_tokens == _FIRST_TOKENS
    assert usage.priced_cost_usd == pytest.approx(_price(_FIRST_TOKENS, _PEAK_BEFORE_0400))


@respx.mock
async def test_web_search_stop_after_first_completion_keeps_that_usage() -> None:
    """Stopping while the follow-up completion is in flight still bills the first."""
    second = _sse_response(
        _stream_body(
            prompt_tokens=_SECOND_TOKENS,
            completion_tokens=0,
            answer_chunks=("done",),
        )
    )
    first = _sse_response(
        _tool_call_stream_body(
            query="boundary",
            prompt_tokens=_FIRST_TOKENS,
            completion_tokens=0,
        )
    )
    second_started = asyncio.Event()
    release_second = asyncio.Event()
    calls = {"n": 0}

    async def _side_effect(request: httpx.Request) -> httpx.Response:
        del request
        calls["n"] += 1
        if calls["n"] == 1:
            set_pricing_clock(_OFF_AT_0400)
            return first
        second_started.set()
        await release_second.wait()
        return second

    respx.post(_COMPLETIONS_URL).mock(side_effect=_side_effect)
    binding = _binding()
    provider = _search_provider()
    set_pricing_clock(_PEAK_BEFORE_0400)
    stream = price_provider_call(
        provider.stream(
            model_id="deepseek-flash",
            history=[],
            user_text="hi",
            web_search=True,
        ),
        binding=binding,
        image_count=0,
        started_at=_PEAK_BEFORE_0400,
    )
    seen: UsageUpdate | None = None

    async def _consume() -> None:
        nonlocal seen
        async for event in stream:
            if isinstance(event, UsageUpdate) and seen is None:
                seen = event

    consumer = asyncio.create_task(_consume())
    await asyncio.wait_for(second_started.wait(), timeout=5.0)
    consumer.cancel()
    with pytest.raises(asyncio.CancelledError):
        await consumer
    await stream.aclose()
    release_second.set()

    assert seen is not None
    assert seen.input_tokens == _FIRST_TOKENS
    assert seen.priced_cost_usd == pytest.approx(_price(_FIRST_TOKENS, _PEAK_BEFORE_0400))
