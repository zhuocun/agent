---
cursor:
  subagentId: "bc-6e0c2e06-c8b3-5ea9-8e8a-7a196f2578b0"
---

# Why two pricing tests failed on web-only PR 522

## Conclusion

The two failures are a wall-clock DeepSeek peak-pricing bug in the tests, not a regression from pull request 522.

`tests/test_pricing.py::test_active_promo_reprices_at_promo_rates` and `tests/test_pricing.py::test_lapsed_promo_is_inert` build a DeepSeek `_flat_binding` and pass `now=datetime.now(UTC)` into `compute_cost_breakdown`. That explicit `now` skips the pytest freeze that holds other pricing tests on Saturday 2026-12-26 12:00 UTC (off-peak). During DeepSeek peak hours, `_base_rates` multiplies every DeepSeek token rate by `2.0`. The obtained costs are therefore exactly double the expected off-peak promo and list amounts.

Pull request 522 changes only `web/` files. Current `main` (`cd78ab74df48df1b1e65ffd656197e56f213b3cd`) fails the same two tests under the same clock.

A fresh `main` CI run fails the same way if those two tests execute during a DeepSeek peak window: Monday–Friday, 01:00–04:00 or 06:00–10:00 UTC, excluding Chinese public holidays. A run whose pytest step lands outside those windows passes, which is why the last successful `main` `api` check on Sunday 2026-12-27 UTC passed.

No repository file was changed. The tests were not fixed.

## Reproduction on current main

Checkout: `/agent/repos/agent` at `cd78ab74df48df1b1e65ffd656197e56f213b3cd`.

Command, matching the requested CI-style environment:

```
cd /agent/repos/agent/api
env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY \
  uv run pytest tests/test_pricing.py::test_active_promo_reprices_at_promo_rates \
  tests/test_pricing.py::test_lapsed_promo_is_inert -vv --tb=short
```

Wall clock at reproduction: Monday 2026-12-28 01:55 UTC (09:55 SGT). That instant is inside the weekday peak window 01:00–04:00 UTC.

Result: both tests failed with the same assertions as CI.

- `assert 0.003 == 0.0015 ± 1.5e-09` (`Obtained: 0.003`, `Expected: 0.0015 ± 1.5e-09`)
- `assert 0.006 == 0.003 ± 3.0e-09` (`Obtained: 0.006`, `Expected: 0.003 ± 3.0e-09`)

The full file `tests/test_pricing.py` on the same checkout: `2 failed, 19 passed`. The other 19 tests omit `now`, so they use the frozen Saturday off-peak clock.

## Pull request 522 did not change API pricing

Head `38d44abe3a544a83af3acd3f384edab83b1a39e8` versus `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd` changes seven files, all under `web/`:

- `web/src/components/chat/ai-disclosure-glass.tsx`
- `web/src/components/chat/model-mode-picker-glass.tsx`
- `web/src/components/chat/tier-picker-glass.tsx`
- `web/src/components/chat/typing-indicator-glass.tsx`
- `web/src/components/chat/welcome-picker-glass.css`
- `web/src/components/chat/welcome-screen-glass.tsx`
- `web/tests/e2e/welcome-picker-glass.spec.ts`

`git diff` of that pair against `api/` is empty, including `api/tests/test_pricing.py`, `api/app/providers/pricing.py`, `api/app/providers/deepseek_schedule.py`, and `api/tests/conftest.py`.

The `api` job still ran because pull request 522 is not docs-only.

## CI evidence

Pull request 522 `api` job `161433697410`, run `52204434974`:

- Started 2026-12-28 01:45:35 UTC (09:45 SGT), Monday
- `tests/test_pricing.py ............FF.......` at 2026-12-28 01:49:23 UTC (09:49 SGT)
- Failure dump at 2026-12-28 01:50:44 UTC (09:50 SGT)
- Summary: `2 failed, 1741 passed, 4 skipped, 1 xfailed, 1 warning in 283.40s (0:04:43)`
- Quoted failures:
  - `FAILED tests/test_pricing.py::test_active_promo_reprices_at_promo_rates - assert 0.003 == 0.0015 ± 1.5e-09`
  - `FAILED tests/test_pricing.py::test_lapsed_promo_is_inert - assert 0.006 == 0.003 ± 3.0e-09`

In both traces, `assert bd.promo_applied is True` / `assert bd.promo_applied is False` succeeded. The failing line is the later `subtotal_usd` assertion. The promo window itself behaved as the tests intend.

`main` `api` job `161254545411`, run `52148749471`, on `cd78ab74df48df1b1e65ffd656197e56f213b3cd`:

- Started 2026-12-27 17:58:39 UTC, Sunday (2026-12-28 01:58 SGT)
- `tests/test_pricing.py .....................` at 2026-12-27 18:02:38 UTC
- Summary: `1743 passed, 4 skipped, 1 xfailed, 1 warning in 300.11s (0:05:00)`

Sunday is off-peak for the whole UTC day, so the same two tests passed on the same `main` commit.

## Cause: DeepSeek peak multiplier, not a promo-window miss

`_flat_binding` in `/agent/repos/agent/api/tests/test_pricing.py` still uses the June 2026 rates:

- `provider_id="deepseek"`
- `list_price_in_per_m=1.0`
- `list_price_out_per_m=2.0`

Those `_flat_binding` rates did not change. Production DeepSeek list rates did change in commit `8b5b120791c5f06986ba5ca642f01c324ed54f9d` (`Switch DeepSeek tiers to Flash with peak pricing and effort levels (#480)`, 2026-12-26), but these two tests do not read `get_binding("smart")`. They construct `_flat_binding`.

The same commit changed `compute_cost_breakdown` / `_base_rates` so that a DeepSeek binding doubles input, output, and cache rates when `deepseek_rate_multiplier(now)` is peak. `PEAK_MULTIPLIER = 2.0`. Peak windows are half-open: 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday, excluding Chinese public holidays. Weekends are off-peak in full.

The tests compute expected cost from the unmultiplied promo or list rates:

- Active promo expected: `(1000 * 0.5 + 1000 * 1.0) / 1_000_000 = 0.0015`
- Lapsed promo expected: `(1000 * 1.0 + 1000 * 2.0) / 1_000_000 = 0.003`

At peak those rates double, so the billed amounts become `0.003` and `0.006`.

The autouse fixture `_freeze_off_peak_pricing_clock` in `/agent/repos/agent/api/tests/conftest.py` sets the default pricing clock to Saturday 2026-12-26 12:00 UTC. `compute_cost_breakdown` uses that freeze only when the caller omits `now`:

```
now = now if now is not None else pricing_now()
```

These two tests pass `now=now` from `datetime.now(UTC)`, so the freeze does not apply.

## Clock, timezone, and promo window

The doubled cost is the peak card. The promo window is not the cause.

Local probe on current `main`, keys unset, at 2026-12-28 01:55:37 UTC:

| Case | `promo_applied` | billed in / out per 1M | `subtotal_usd` |
| --- | --- | --- | --- |
| Active promo, wall clock Monday 01:55 UTC | `True` | 1.0 / 2.0 | 0.003 |
| Lapsed promo, wall clock Monday 01:55 UTC | `False` | 2.0 / 4.0 | 0.006 |
| Active promo, Saturday 2026-12-26 12:00 UTC | `True` | 0.5 / 1.0 | 0.0015 |
| Lapsed promo, Saturday 2026-12-26 12:00 UTC | `False` | 1.0 / 2.0 | 0.003 |
| Active promo, wall clock, `provider_id="openai"` | `True` | 0.5 / 1.0 | 0.0015 |

`is_deepseek_peak` was `True` and `deepseek_rate_multiplier` was `2.0` at both the local probe instant and the CI failure instant 2026-12-28 01:50:44 UTC. The last successful `main` CI window, Sunday 2026-12-27 17:58–18:04 UTC, was off-peak.

The tests already use timezone-aware UTC. Peak lookup converts to UTC. A timezone mix-up would not double both the active-promo and lapsed-promo amounts while leaving `promo_applied` correct.

If the active promo had been treated as lapsed, the active test would have billed list rates, but the lapsed test would still have billed `0.003`, not `0.006`. If the lapsed promo had been treated as active, the lapsed test would have billed promo rates `0.0015`, not `0.006`. Neither mismatch matches the observed pair.

## Would a fresh main CI run fail the same way?

Yes, when pytest executes those two tests during a DeepSeek peak window. The failure depends on wall-clock UTC, not on the pull request diff.

Peak windows on a non-holiday weekday:

- 01:00–04:00 UTC (09:00–12:00 SGT)
- 06:00–10:00 UTC (14:00–18:00 SGT)

At 04:00:00 and 10:00:00 UTC the schedule is off-peak. Weekends and Chinese public holidays are off-peak all day.

At the time of this investigation (Monday 2026-12-28, about 01:55 UTC / 09:55 SGT), a fresh `main` `api` run would fail the same two tests. After 04:00 UTC the same run would pass until 06:00 UTC, fail again until 10:00 UTC, then pass until Tuesday 01:00 UTC.

The last successful `main` `api` check passed because it ran on Sunday 2026-12-27 UTC, which is off-peak in full.

## Files read

- `/agent/repos/agent/api/tests/test_pricing.py`
- `/agent/repos/agent/api/tests/conftest.py`
- `/agent/repos/agent/api/app/providers/pricing.py`
- `/agent/repos/agent/api/app/providers/deepseek_schedule.py`
- `/agent/repos/agent/api/app/providers/tiers.py`
- `/agent/repos/agent/api/tests/test_deepseek_schedule.py`
- `/agent/repos/agent/.github/workflows/ci.yml`
