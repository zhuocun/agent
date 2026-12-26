"""DeepSeek peak windows, weekends, holidays, and working weekends."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from app.providers.deepseek_schedule import (
    is_chinese_public_holiday,
    is_deepseek_peak,
)
from app.providers.pricing import compute_cost_breakdown
from app.providers.protocol import UsageUpdate
from app.providers.tiers import get_binding


def _utc(year: int, month: int, day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=UTC)


@pytest.mark.parametrize(
    ("instant", "peak"),
    [
        (_utc(2026, 12, 21, 0, 59), False),  # Monday before first window
        (_utc(2026, 12, 21, 1, 0), True),
        (_utc(2026, 12, 21, 3, 59), True),
        (_utc(2026, 12, 21, 4, 0), False),
        (_utc(2026, 12, 21, 5, 59), False),
        (_utc(2026, 12, 21, 6, 0), True),
        (_utc(2026, 12, 21, 9, 59), True),
        (_utc(2026, 12, 21, 10, 0), False),
        (_utc(2026, 12, 26, 2, 0), False),  # Saturday
        (_utc(2026, 12, 27, 7, 0), False),  # Sunday
        (_utc(2026, 1, 1, 2, 0), False),  # New Year holiday, Thursday
        (_utc(2026, 1, 4, 2, 0), False),  # adjusted working Sunday stays off-peak
        (_utc(2026, 2, 14, 7, 0), False),  # adjusted working Saturday
        (_utc(2026, 10, 1, 2, 0), False),  # National Day holiday
        (_utc(2027, 2, 5, 7, 0), False),  # 2027 Spring Festival
        (_utc(2027, 1, 31, 2, 0), False),  # 2027 working Sunday
        (_utc(2028, 1, 3, 2, 0), True),  # unknown year: no holidays, Monday peak
    ],
)
def test_peak_boundaries_weekends_and_holidays(instant: datetime, peak: bool) -> None:
    assert is_deepseek_peak(instant) is peak


def test_holiday_calendar_covers_notice_ranges() -> None:
    assert is_chinese_public_holiday(_utc(2026, 2, 15, 0).date())
    assert is_chinese_public_holiday(_utc(2026, 2, 23, 0).date())
    assert not is_chinese_public_holiday(_utc(2026, 2, 14, 0).date())
    assert is_chinese_public_holiday(_utc(2027, 6, 9, 0).date())


def test_peak_doubles_flash_rates_including_cache() -> None:
    binding = get_binding("smart")
    assert binding is not None
    usage = UsageUpdate(
        input_tokens=1_000_000,
        output_tokens=1_000_000,
        reasoning_tokens=0,
        cached_input_tokens=1_000_000,
    )
    off_peak = compute_cost_breakdown(
        usage=usage, binding=binding, now=_utc(2026, 12, 26, 12)
    )
    peak = compute_cost_breakdown(
        usage=usage, binding=binding, now=_utc(2026, 12, 21, 2)
    )
    reserved = compute_cost_breakdown(
        usage=usage,
        binding=binding,
        now=_utc(2026, 12, 26, 12),
        reserve_at_peak=True,
    )
    assert off_peak.list_price_in_per_m == 0.15
    assert off_peak.list_price_out_per_m == 0.60
    assert peak.list_price_in_per_m == 0.30
    assert peak.list_price_out_per_m == 1.20
    assert peak.subtotal_usd == pytest.approx(off_peak.subtotal_usd * 2)
    assert reserved.subtotal_usd == pytest.approx(peak.subtotal_usd)
    # 1M miss + 1M out + 1M cache at off-peak: 0.15 + 0.60 + 0.003
    assert off_peak.subtotal_usd == pytest.approx(0.753)
