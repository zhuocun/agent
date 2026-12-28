"""DeepSeek peak/off-peak schedule and Chinese public-holiday calendar.

Peak hours are 01:00-04:00 and 06:00-10:00 UTC, Monday through Friday,
excluding Chinese public holidays. Intervals are half-open: a call that
starts at 04:00:00 or 10:00:00 UTC is off-peak. Weekends and Chinese
public holidays are off-peak in full. Adjusted working weekends stay
off-peak because the weekday rule still applies.

Holiday dates come from the State Council notices:
- 2026: Guobanfa [2025] No. 7
  https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm
- 2027: Guobanfa [2026] No. 10
  https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm

A year with no calendar is billed as if it had no holidays (never
understates peak) and logs one warning. Add the next year's State
Council notice to this file before that year begins.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta

import structlog

_log = structlog.get_logger(__name__)

# Off-peak is half of peak, so peak is exactly double the stored list rates.
PEAK_MULTIPLIER = 2.0

_PEAK_WINDOWS: tuple[tuple[time, time], ...] = (
    (time(1, 0), time(4, 0)),
    (time(6, 0), time(10, 0)),
)

# Inclusive holiday ranges from the State Council notices. Working weekends
# named in those notices are omitted: they are not holidays.
_HOLIDAY_RANGES: dict[int, tuple[tuple[date, date], ...]] = {
    2026: (
        (date(2026, 1, 1), date(2026, 1, 3)),
        (date(2026, 2, 15), date(2026, 2, 23)),
        (date(2026, 4, 4), date(2026, 4, 6)),
        (date(2026, 5, 1), date(2026, 5, 5)),
        (date(2026, 6, 19), date(2026, 6, 21)),
        (date(2026, 9, 25), date(2026, 9, 27)),
        (date(2026, 10, 1), date(2026, 10, 7)),
    ),
    2027: (
        (date(2027, 1, 1), date(2027, 1, 3)),
        (date(2027, 2, 5), date(2027, 2, 13)),
        (date(2027, 4, 3), date(2027, 4, 5)),
        (date(2027, 5, 1), date(2027, 5, 5)),
        (date(2027, 6, 9), date(2027, 6, 9)),
        (date(2027, 9, 15), date(2027, 9, 15)),
        (date(2027, 10, 1), date(2027, 10, 7)),
    ),
}

_warned_missing_years: set[int] = set()


def _as_utc(now: datetime) -> datetime:
    if now.tzinfo is None:
        return now.replace(tzinfo=UTC)
    return now.astimezone(UTC)


def _holiday_dates(year: int) -> frozenset[date]:
    ranges = _HOLIDAY_RANGES.get(year)
    if ranges is None:
        if year not in _warned_missing_years:
            _warned_missing_years.add(year)
            _log.warning(
                "deepseek.holiday_calendar_missing",
                year=year,
                detail=(
                    "No Chinese public-holiday calendar for this year; "
                    "billing as if there were no holidays."
                ),
            )
        return frozenset()
    days: set[date] = set()
    for start, end in ranges:
        cursor = start
        while cursor <= end:
            days.add(cursor)
            cursor += timedelta(days=1)
    return frozenset(days)


def is_chinese_public_holiday(day: date) -> bool:
    """Whether `day` is a Chinese public holiday in a known calendar year."""
    return day in _holiday_dates(day.year)


def is_deepseek_peak(now: datetime) -> bool:
    """Whether a DeepSeek call starting at `now` bills at the peak rate.

    During the peak UTC windows the UTC calendar date equals the Beijing
    date, so holiday lookup uses the UTC date.
    """
    instant = _as_utc(now)
    if instant.weekday() >= 5:
        return False
    if is_chinese_public_holiday(instant.date()):
        return False
    clock = instant.timetz().replace(tzinfo=None)
    return any(start <= clock < end for start, end in _PEAK_WINDOWS)


def deepseek_rate_multiplier(now: datetime, *, reserve_at_peak: bool = False) -> float:
    """Peak multiplier for a DeepSeek call.

    Reservations always use the peak rate so a call that starts off-peak
    and later crosses into peak cannot under-reserve. Actual billing uses
    the provider-call start instant.
    """
    if reserve_at_peak or is_deepseek_peak(now):
        return PEAK_MULTIPLIER
    return 1.0


def next_price_change(now: datetime) -> datetime | None:
    """The next instant the DeepSeek rate flips between peak and off-peak.

    Looks a month ahead, past the longest holiday run plus its weekends.
    """
    instant = _as_utc(now)
    peak = is_deepseek_peak(instant)
    boundaries = [edge for window in _PEAK_WINDOWS for edge in window]
    for offset in range(31):
        day = instant.date() + timedelta(days=offset)
        for boundary in boundaries:
            at = datetime.combine(day, boundary, tzinfo=UTC)
            if at > instant and is_deepseek_peak(at) != peak:
                return at
    return None


def known_holiday_years() -> frozenset[int]:
    return frozenset(_HOLIDAY_RANGES)
