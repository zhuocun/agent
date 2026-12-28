---
cursor:
  subagentId: "bc-719d0a94-c379-592f-94a4-de9f5f208dad"
---

# Review of PR 480: DeepSeek Flash switch

Read-only review of https://github.com/zhuocun/agent/pull/480. Head confirmed three times as `d66b37cdf05ca1ea43a9627069a4290f553fa0af` on branch `cursor/deepseek-flash-peak-pricing-f6df`, base `main` `98b7485ab7b348bec9fcf13b7810e99884ae4461`. The head did not move. No push, comment, or merge.

Verdict: **revise**

The model id, Flash prices, peak windows, 2026 and 2027 holiday dates, and the user-facing effort table match DeepSeek's official pages and the agreed product. The change is not ready to merge: a turn that makes more than one DeepSeek call can reprice earlier tokens at the last call's start, which records the wrong dollar amount. A paused worker resume also fails after the model-id change, and the holiday calendar stops at 2027.

Skill form for the same result: Not mergeable: F1.

## Official sources checked on 2026-12-26

- Pricing: https://api-docs.deepseek.com/quick_start/pricing
  - Model name `deepseek-flash`, version DeepSeek-V4.1-Flash-1214.
  - Legacy names `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are still accepted and billed at the Flash price. `deepseek-v4-pro` remains a separate model, DeepSeek-V4-Pro-0813.
  - Flash per 1M tokens: cache hit $0.003 off-peak / $0.006 peak; cache miss $0.15 / $0.30; output $0.60 / $1.20.
  - Off-peak is half of peak. Peak hours are 01:00-04:00 and 06:00-10:00 UTC, Monday through Friday, excluding Chinese public holidays. All other hours are off-peak, including weekends and Chinese public holidays in full.
  - The page does not say whether a call is billed at start or end, and does not say whether 04:00 and 10:00 are inside the peak window.
- Thinking: https://api-docs.deepseek.com/guides/thinking_mode
  - Chat Completions: `thinking.type` enabled or disabled; `reasoning_effort` `low` / `high` / `max`.
  - Thinking is on by default at `high`. Requested `medium` maps to `high`. Requested `minimal` maps to `low`.
- Holidays:
  - 2026: 国办发明电〔2025〕7号, https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm
  - 2027: 国办发明电〔2026〕10号, https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm
  - The ranges in `/tmp/pr480-review/api/app/providers/deepseek_schedule.py` match both notices. Adjusted working weekends are omitted, which is correct: those days are not holidays, and the weekday rule already keeps Saturday and Sunday off-peak.

The stored off-peak card in `/tmp/pr480-review/api/app/providers/tiers.py` is 0.15 / 0.60 / 0.003, and peak billing doubles every token rate, including cache hits. That matches the official Flash card. Every DeepSeek tier, including Pro, uses `deepseek-flash`.

## Findings

### F1 [Blocker] Accumulated usage is priced at the last call start

Location:
- `/tmp/pr480-review/api/app/streaming/turn_money.py:81-83`, `:125-129`, `:285-289`
- `/tmp/pr480-review/api/app/streaming/handler.py:1350`, `:1457`, `:1612`, `:2284`, `:3116`
- `/tmp/pr480-review/api/app/tools/agent_loop.py:158-182`

Trigger: A DeepSeek turn makes two provider calls whose starts fall on different sides of a peak boundary. Example, Monday 2026-12-21: the first call starts at 03:59 UTC and uses 1,000,000 cache-miss input tokens; the second call starts at 04:00 UTC and uses another 1,000,000. The tool loop sums both calls into one usage total. Persist then prices that total at the second call's start.

Contract: DeepSeek bills each request. The PR states that billing uses the provider-call start, and that stored costs must not be repriced later. Money must be exact.

Consequence: The recorded charge is wrong. In the example, the turn is billed $0.30. Pricing each call at its own start is $0.30 + $0.15 = $0.45, so the ledger underbills $0.15. The reverse order, 05:59 then 06:00, bills $0.60 against a correct $0.45 and overbills $0.15. The same shared stamp is used for concurrent agentic workers, for mid-run budget checks, and for the persisted message cost. The user is charged the stored amount. Recovery needs a ledger correction.

Evidence: `TurnMoney` keeps one `billed_at`. Each stream start overwrites it. `run_agent_loop` replaces each round's usage with the running sum, and `boundary_money` prices `state.usage` with that one instant. An isolated run on this revision reproduced both directions: peak then off-peak billed 0.3 against 0.45; off-peak then peak billed 0.6 against 0.45. No test advances the clock between two calls of one turn. The suite stayed green because the test clock is frozen for the whole test.

Fix: Price each provider call's own usage at that call's start, then add the dollar amounts. Do not reprice a summed token total at the latest start. Concurrent calls need their own start instant.

Verify: A test that runs two DeepSeek calls across 04:00 UTC, with distinct token counts, and asserts the sum of the two per-call prices. That test fails on this revision.

### F2 [Major] A paused worker resume is rejected after the model-id change

Location:
- `/tmp/pr480-review/api/app/routes/conversations.py:2921-2930`
- `/tmp/pr480-review/api/app/streaming/handler.py:3054-3055`

Trigger: A worker pause is stored while the binding model id is `deepseek-v4-flash` or `deepseek-v4-pro`. After this deploy, the user resumes that pause. The checkpoint `modelId` is compared with the current binding model id `deepseek-flash`.

Contract: A rolling deploy must still handle work the previous version paused. DeepSeek still accepts the old Flash alias. The resume guard exists to keep a pause on the route that served it, not to reject a rename of that route.

Consequence: Resume returns `INVALID_INPUT` with "Resume model does not match the paused run checkpoint." The paused worker cannot continue. The user can start a new run, but the paused work is lost. Plan-approval and clarify pauses do not take this model-id check, because they do not carry `agentic_continuation`.

Evidence: The guard rejects any non-empty pinned model id that differs from `expected_binding.model_id`. Pause persistence writes the current binding model id. On `main`, Flash tiers store `deepseek-v4-flash` and Pro stores `deepseek-v4-pro`. This revision stores `deepseek-flash` for every DeepSeek tier. No compatibility path accepts the previous ids.

Fix: On resume, treat the previous DeepSeek ids for that tier as the same served route, and continue on the current binding. Keep rejecting a pin that names a different route.

Verify: A resume whose stored checkpoint model id is `deepseek-v4-flash` or `deepseek-v4-pro` succeeds against the new binding. A pin for a different provider still fails.

### F3 [Major] Holiday data ends in 2027, and a later year bills as if it had no holidays

Location:
- `/tmp/pr480-review/api/app/providers/deepseek_schedule.py:37-56`, `:67-80`, `:104-105`
- `/tmp/pr480-review/api/tests/test_deepseek_schedule.py:41`

Trigger: A DeepSeek call starts on a weekday during 01:00-04:00 or 06:00-10:00 UTC in a year with no calendar. The first such instant in the current table is 2028. The test uses Monday 2028-01-03 02:00 UTC and expects peak.

Contract: Peak excludes Chinese public holidays. The agreed rule is the official DeepSeek rule, not "no holidays after the last shipped notice."

Consequence: From 2028, a weekday that is a Chinese public holiday is billed at the peak rate during those UTC windows. The code logs one warning per missing year. Nothing stops the overcharge. The 2026 and 2027 tables themselves match the two State Council notices.

Evidence: `_HOLIDAY_RANGES` has only 2026 and 2027. A missing year returns an empty holiday set. `is_deepseek_peak` then applies only the weekday and clock checks. The test locks in the missing-year peak result.

Fix: Add each new State Council calendar before that year begins. Until the calendar for a year is present, do not bill that year's weekday peak windows as if the year had no holidays. The current fallback overcharges holidays.

Verify: A test for a known future holiday weekday expects off-peak. A test for a missing year fails if that weekday peak window is billed as peak without a calendar.

### F4 [Minor] The architecture plan still states the $1.00 run cap

Location: `/tmp/pr480-review/docs/plans/02-agent-architecture.md:76`

Trigger: A reader uses the plan as the default for `AGENTIC_RUN_BUDGET_USD`.

Contract: When behavior or a default changes, the document callers rely on must describe the new default.

Consequence: The plan says `AGENTIC_RUN_BUDGET_USD=1.0`. The code default on this revision is 2.0. `api/.env.example` and `api/README.md` were updated. This plan line was not.

Evidence: The line still reads `AGENTIC_RUN_BUDGET_USD=1.0`. `config.py` default is `2.0`.

Fix: Change that plan line to the new default, and say that reservations use the peak card.

Verify: The plan line matches `config.py`.

## Uncertain

U1. Does DeepSeek bill a single call at the request start or at completion when the call itself crosses a peak boundary? Owner: zhuocun, after DeepSeek states the rule. Missing: the pricing page is silent. The PR chose the call start. Changing the code, documenting the choice, or leaving it depends on that missing rule.

U2. Are 04:00 and 10:00 UTC inside the peak window? Owner: zhuocun, after DeepSeek states the rule. Missing: the page writes "01:00 - 04:00" and "06:00 - 10:00" with no inclusive or exclusive end. The code treats both ends as off-peak. The tests lock that half-open choice.

U3. Must planner, worker, verifier, and fallback-worker calls follow the same effort table as the user's answer? Owner: zhuocun. Missing: the agreed table names Fast, Smart, Pro, Minimal, Standard, and Extended, and does not mention internal calls. This revision keeps those internal calls at the previous DeepSeek levels, so a Pro or Extended choice does not raise them to `max`. The user-facing answer path does follow the agreed table.

U4. Does production already set `AGENTIC_RUN_BUDGET_USD`? Owner: whoever can list Fly env. Missing: live Fly configuration was not listed. `fly.toml` does not set the variable. If production leaves it unset, this deploy changes the default cap from $1.00 to $2.00. If production already sets `1.0`, the code default change does not apply, and the $1.00 behavior below remains.

## The $1.00 to $2.00 cap

The raise was not in the agreed scope. The PR raises it so a peak reservation still admits a normal deep-research run.

The run estimate always uses the peak card, including cache-miss input, and uses the default shape of 4 workers, 4 tool rounds, 1000 input tokens and 500 output tokens per round, then multiplies by 4.0 and 15.0. Verifier is off by default, so a 4-worker run counts 6 phases.

Computed on this revision with the default settings:

| Plan | Peak-card estimate | Fits $1.00 | Fits $2.00 |
| --- | --- | --- | --- |
| 1 worker | $0.648 | yes | yes |
| 2 workers | $0.864 | yes | yes |
| 3 workers | $1.080 | no | yes |
| 4 workers | $1.296 | no | yes |
| Single mode, peak card | $0.216 | yes | yes |

On `main`, the same 4-worker Flash estimate at the old $0.14 / $0.28 card is $0.4032, which fits $1.00. The old Pro card estimate is $1.2528, which already exceeds $1.00.

At $1.00 on this revision, a fresh deep-research plan with 3 or 4 workers is not admitted. The orchestrator returns a labeled synthesis that the estimated cost exceeds the run budget, and it does not spawn the workers. A 1-worker or 2-worker plan still fits. Single mode still fits. Because the reservation always uses the peak card, this refusal happens off-peak as well as during peak hours.

$2.00 is necessary if the default 4-worker deep-research estimate must still be admitted. It is not necessary for single mode or for plans of at most 2 workers. The raise is a product and operations choice, because it was outside the agreed scope. If production pins the cap at $1.00, merging this revision does not raise that pin.

The route hold uses the peak-card estimate. Fresh-run admission uses `estimate_run_cost`, which also uses the peak card. Single-mode orchestrator admission prices the same token shape at the current call time, without forcing the peak card. At the new $2.00 default, both the hold and the admission fit. That split does not by itself refuse a default single-mode run.

## Deploy

- Migration: none. The diff adds no Alembic revision. Stored message costs and labels are left as written. Spend history groups by the stored served-model label, so old "DeepSeek V4 Flash" and "DeepSeek V4 Pro" rows stay separate from new "DeepSeek V4.1 Flash" rows.
- New secret: none. The model id is a code constant. The existing DeepSeek key is unchanged.
- Production setting: no new secret and no required `fly.toml` change. If `AGENTIC_RUN_BUDGET_USD` is unset, the process default becomes $2.00 after deploy. If that variable is already set in production, the live cap stays at the set value. Live Fly env was not listed, so the production value is unverified.

## Checked, no finding

- Model id `deepseek-flash` on Auto, Fast, Smart, and Pro. Labels read DeepSeek V4.1 Flash.
- Off-peak and peak Flash rates, including cache hits at $0.003 and $0.006.
- Peak windows, Monday-Friday, weekends off-peak, and the 2026 and 2027 holiday ranges, including omitted working weekends.
- During the peak UTC windows, the UTC date equals the Beijing date, so holiday lookup on the UTC date is valid for the peak decision. Outside those windows the rate is off-peak whether or not the day is a holiday.
- User-facing effort: Fast thinking off; Smart `high`; Pro `max`; Minimal `low`, except Fast plus Minimal stays thinking off; Standard `high`; Extended `max`. Explicit Standard or Extended on Fast turns thinking on.
- OpenAI effort mapping is unchanged. Anthropic and OpenAI bindings and prices are unchanged. An Anthropic Smart binding priced the same 1,000,000 input tokens at $3.00 both off-peak and during a DeepSeek peak window.
- Cache and reasoning split: the adapter subtracts cache hits from prompt tokens and reasoning tokens from completion tokens. Pricing bills cache hits at the cache rate and reasoning at the output rate. 1,000,000 miss + 1,000,000 cache + 500,000 output + 500,000 reasoning cost $0.753 off-peak and $1.506 at peak.
- Compaction prices at the compaction start instant, separate from the turn stamp.
- BYOK uses the same DeepSeek binding and the same price function. The platform hold is skipped for a user key; the recorded attribution still uses the binding rates.
- Fallback to Anthropic or OpenAI prices that provider's binding. The DeepSeek peak multiplier applies only when `provider_id` is `deepseek`.
- Stored costs are not recomputed at display time. Old model ids in historical usage rows remain as stored labels.
- Picker and model directory show both off-peak and peak input and output rates. The composer estimate line shows tokens only, not a dollar amount.
- `api/README.md` and `api/.env.example` describe `deepseek-flash` and the $2.00 default.

## Test gaps and suggestions

- No test prices two calls of one turn across a peak boundary. F1 would fail such a test.
- Several Playwright fixtures still mock the old V4 labels and prices. Those fixtures do not drive the live picker. They are stale test data, not the shipped UI.
- `estimateTurnCost` still computes a dollar figure from the off-peak list rates. The composer does not display that figure. If a later screen shows it, peak hours would show the off-peak amount.
- The DeepSeek completion cap rises from 16000 to 65536. That change was not in the agreed scope. It is a limit change, not a pricing defect. The official maximum output is 384K.

## Cap, migration, and checks

Stories: no story set given.

Pre-existing: none confirmed as a defect of `main` outside this change. The resume model-id guard already existed; this change makes it reject pauses written by the current production model ids.

Candidates: 12 checked — 4 confirmed, 4 uncertain, 4 not substantiated.

Checks run, on `/tmp/pr480-review` at `d66b37cdf05ca1ea43a9627069a4290f553fa0af`:

- `cd api && uv run ruff check .` — passed
- `cd api && uv run mypy app` — passed, 142 source files
- `cd api && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest` — 1632 passed, 3 skipped, 1 xfailed
- `cd web && pnpm lint` — passed
- `cd web && pnpm build` — passed
- Isolated pricing script for the boundary reprice, the run estimates, cache and reasoning, and the Anthropic peak check — results above

Not run locally: Playwright e2e. GitHub `api` and `changes` were success. `web-e2e` and `web-coverage` were still in progress at the last poll, so those required checks are a pending gate.

Workspace: `/agent/repos/agent` stayed on `main` at `98b7485ab7b348bec9fcf13b7810e99884ae4461`, clean. The review checkout `/tmp/pr480-review` stayed at the PR head. No repository file was edited.

## Not checked

- A live DeepSeek invoice for a call that crosses a peak boundary, or for the exact instant DeepSeek uses to choose peak or off-peak.
- Whether 04:00 and 10:00 UTC are billed as peak.
- Live Fly environment, secrets, and the production value of `AGENTIC_RUN_BUDGET_USD`.
- The model id on the production wire. Bootstrap does not expose the raw model id.
- Local Playwright e2e, and the still-running GitHub `web-e2e` and `web-coverage` jobs.
- The 2028 State Council holiday notice. The review only established that this revision has no 2028 calendar.
- Account-specific routing on the production DeepSeek key.
- Browser rendering of the picker. The picker and directory source was read; the built pages were not opened in a browser.
