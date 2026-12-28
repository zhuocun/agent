"""Each DeepSeek provider call is billed at that call's own start.

A turn that sums tokens and then prices the total at the last call's start
records the wrong dollar amount when the calls sit on opposite sides of a
peak boundary. These cases fail on that last-start reprice.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Iterator
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import get_settings
from app.db.models import Conversation, Message, User
from app.db.repositories import billing as billing_repo
from app.providers import pricing as pricing_mod
from app.providers.fake import FakeProvider
from app.providers.pricing import compute_cost_breakdown, set_pricing_clock
from app.providers.protocol import Complete, ProviderEvent, UsageUpdate
from app.providers.tiers import flash_binding, get_binding
from app.streaming import turn_money as turn_money_mod
from tests.conftest import sign_in

pytestmark = pytest.mark.asyncio

# Monday 2026-12-21 is a normal weekday, not a Chinese public holiday.
_PEAK_BEFORE_0400 = datetime(2026, 12, 21, 3, 59, tzinfo=UTC)
_OFF_AT_0400 = datetime(2026, 12, 21, 4, 0, tzinfo=UTC)
_OFF_BEFORE_0600 = datetime(2026, 12, 21, 5, 59, tzinfo=UTC)
_PEAK_AT_0600 = datetime(2026, 12, 21, 6, 0, tzinfo=UTC)

_FIRST_CALL = UsageUpdate(input_tokens=1_000_000, output_tokens=0)
_SECOND_CALL = UsageUpdate(input_tokens=2_000_000, output_tokens=0)


@pytest.fixture
def tools_env() -> Iterator[None]:
    prior = os.environ.get("TOOLS_ENABLED")
    os.environ["TOOLS_ENABLED"] = "true"
    get_settings.cache_clear()
    try:
        yield
    finally:
        if prior is None:
            os.environ.pop("TOOLS_ENABLED", None)
        else:
            os.environ["TOOLS_ENABLED"] = prior
        get_settings.cache_clear()


@pytest.fixture
def agentic_env() -> Iterator[None]:
    keys = {
        "TOOLS_ENABLED": "true",
        "AGENTIC_ENABLED": "true",
        "AGENTIC_PLAN_APPROVAL": "false",
        "AGENTIC_MAX_CONCURRENCY": "3",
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


def _price(usage: UsageUpdate, when: datetime, *, flash: bool = False) -> float:
    binding = get_binding("smart")
    assert binding is not None
    if flash:
        binding = flash_binding(binding)
    assert binding.provider_id == "deepseek"
    return compute_cost_breakdown(usage=usage, binding=binding, now=when).subtotal_usd


async def _seed(session_factory: async_sessionmaker[AsyncSession]) -> str:
    async with session_factory() as session:
        user = (await session.execute(select(User))).scalar_one()
        convo = Conversation(
            user_id=user.id,
            title="New chat",
            selected_tier_id="smart",
            pinned=False,
        )
        session.add(convo)
        await session.commit()
        await session.refresh(convo)
        return str(convo.id)


async def _assistant_cost(
    session_factory: async_sessionmaker[AsyncSession], conv_id: str
) -> float:
    async with session_factory() as session:
        row = (
            await session.execute(
                select(Message).where(
                    Message.conversation_id == conv_id,
                    Message.role == "assistant",
                )
            )
        ).scalar_one()
        assert row.cost_usd is not None
        return float(row.cost_usd)


def _install_two_call_clock(
    monkeypatch: pytest.MonkeyPatch,
    *,
    first: datetime,
    second: datetime,
) -> None:
    """Advance the billing clock between the two provider calls of one turn.

    The first tool round currently emits no usage. Inject distinct token
    counts on each call so a last-start reprice cannot hide inside equal
    totals.
    """
    original = FakeProvider.stream
    call_index = {"n": 0}

    def stream(self: FakeProvider, **kwargs: object) -> AsyncIterator[ProviderEvent]:
        call_index["n"] += 1
        started = first if call_index["n"] == 1 else second
        usage = _FIRST_CALL if call_index["n"] == 1 else _SECOND_CALL
        set_pricing_clock(started)

        async def _gen() -> AsyncIterator[ProviderEvent]:
            async for event in original(self, **kwargs):  # type: ignore[arg-type]
                if isinstance(event, (UsageUpdate, Complete)):
                    continue
                yield event
            yield usage
            yield Complete(usage=usage)

        return _gen()

    monkeypatch.setattr(FakeProvider, "stream", stream)


@pytest.mark.parametrize(
    ("first", "second"),
    [
        (_PEAK_BEFORE_0400, _OFF_AT_0400),
        (_OFF_AT_0400, _PEAK_BEFORE_0400),
        (_OFF_BEFORE_0600, _PEAK_AT_0600),
        (_PEAK_AT_0600, _OFF_BEFORE_0600),
    ],
)
async def test_two_calls_across_a_peak_boundary_sum_per_call_prices(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    tools_env: None,
    monkeypatch: pytest.MonkeyPatch,
    first: datetime,
    second: datetime,
) -> None:
    await client.get("/api/bootstrap")
    conv_id = await _seed(session_factory)
    _install_two_call_clock(monkeypatch, first=first, second=second)

    async with client.stream(
        "POST",
        f"/api/conversations/{conv_id}/messages",
        json={
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "TOOL_TIME: boundary",
        },
        timeout=10.0,
    ) as resp:
        assert resp.status_code == 200, await resp.aread()
        await resp.aread()

    expected = _price(_FIRST_CALL, first) + _price(_SECOND_CALL, second)
    wrong_last_start = _price(
        UsageUpdate(
            input_tokens=_FIRST_CALL.input_tokens + _SECOND_CALL.input_tokens,
            output_tokens=0,
        ),
        second,
    )
    assert expected != wrong_last_start
    assert await _assistant_cost(session_factory, conv_id) == pytest.approx(expected)


async def test_concurrent_calls_on_each_side_of_a_boundary_keep_their_own_start(
    client: AsyncClient,
    session_factory: async_sessionmaker[AsyncSession],
    agentic_env: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Two workers start together, one peak and one off-peak."""
    await client.get("/api/bootstrap")
    await sign_in(client)
    async with session_factory() as session:
        user = (await session.execute(select(User))).scalar_one()
        await billing_repo.upsert_subscription_entitlement(
            session,
            user_id=UUID(str(user.id)),
            provider="fake",
            subscription_id=f"sub-{user.id}",
            status="active",
            customer_id=f"cus-{user.id}",
            current_period_end=datetime.now(UTC) + timedelta(days=30),
            event_created_at=datetime.now(UTC),
        )
        await session.commit()
    conv_id = await _seed(session_factory)

    original = FakeProvider.stream
    original_now = pricing_mod.pricing_now
    task_clock: ContextVar[datetime | None] = ContextVar("task_clock", default=None)
    worker_starts = {
        "0": _PEAK_BEFORE_0400,
        "1": _OFF_AT_0400,
    }
    seen: dict[str, UsageUpdate] = {}

    def pricing_now() -> datetime:
        local = task_clock.get()
        if local is not None:
            return local
        return original_now()

    def stream(self: FakeProvider, **kwargs: object) -> AsyncIterator[ProviderEvent]:
        user_text = str(kwargs.get("user_text") or "")
        worker_key = ""
        if user_text.startswith("DEEP_RESEARCH_WORKER:"):
            worker_key = user_text[len("DEEP_RESEARCH_WORKER:") :].partition(":")[0]
        if worker_key in worker_starts:
            task_clock.set(worker_starts[worker_key])

        async def _gen() -> AsyncIterator[ProviderEvent]:
            usage = UsageUpdate(
                input_tokens=1_000_000 if worker_key == "0" else 2_000_000,
                output_tokens=0,
            )
            async for event in original(self, **kwargs):  # type: ignore[arg-type]
                if worker_key in worker_starts and isinstance(
                    event, (UsageUpdate, Complete)
                ):
                    continue
                yield event
            if worker_key in worker_starts:
                seen[worker_key] = usage
                yield usage
                yield Complete(usage=usage)

        return _gen()

    monkeypatch.setattr(FakeProvider, "stream", stream)
    monkeypatch.setattr(pricing_mod, "pricing_now", pricing_now)
    monkeypatch.setattr(turn_money_mod, "pricing_now", pricing_now)

    async with client.stream(
        "POST",
        f"/api/conversations/{conv_id}/messages",
        json={
            "clientMessageId": str(uuid4()),
            "tierId": "smart",
            "text": "DEEP_RESEARCH: peak worker | offpeak worker",
            "agenticMode": "deep_research",
        },
        timeout=20.0,
    ) as resp:
        assert resp.status_code == 200, await resp.aread()
        await resp.aread()

    assert set(seen) == {"0", "1"}
    async with session_factory() as session:
        row = (
            await session.execute(
                select(Message).where(
                    Message.conversation_id == conv_id,
                    Message.role == "assistant",
                )
            )
        ).scalar_one()
    worker_costs = {
        str(part.get("subagentId")): float(part["costUsd"])
        for part in row.parts or []
        if part.get("type") == "subagent" and part.get("costUsd") is not None
        and str(part.get("subagentId", "")).startswith("worker-")
    }
    assert worker_costs["worker-0"] == pytest.approx(
        _price(seen["0"], worker_starts["0"], flash=True)
    )
    assert worker_costs["worker-1"] == pytest.approx(
        _price(seen["1"], worker_starts["1"], flash=True)
    )
    assert worker_costs["worker-0"] != pytest.approx(
        _price(seen["0"], worker_starts["1"], flash=True)
    )
