---
cursor:
  subagentId: "bc-fa9270e9-35bc-5728-b76c-7f83a0b9fbad"
---

# Second review of PR 480: DeepSeek Flash switch

Read-only review of https://github.com/zhuocun/agent/pull/480. Head confirmed as `cdf592b45be7862127582df60b51e9c97c0fc778` on branch `cursor/deepseek-flash-peak-pricing-f6df`, base `main` `98b7485ab7b348bec9fcf13b7810e99884ae4461`. The docs-only commit `cdf592b` sits on the code-fix commit `4808ba5`. No push, comment, or merge.

Verdict: **revise**

Skill form for the same result: Mergeable after fixes: F5.

The first-round F1 last-start reprice of separate `stream()` calls is fixed. The first-round F2 resume reject of `deepseek-v4-flash` and `deepseek-v4-pro` is fixed. F4 is fixed: the architecture plan now states the approved `$2.00` cap. F3 was not re-raised. One remaining money defect: a DeepSeek web-search turn still sums several HTTP completions and prices that sum at the outer `stream()` start.

Confidence: high on the code facts and the isolated probe. Production `SEARCH_BACKEND` was not listed, so current production reachability of F5 is unverified. The default is `none`, which keeps the path dormant.

## Scope

Later round since first review head `d66b37cd`. Changes since that revision: per-call pricing, resume model-id compatibility, and the `$2.00` plan line. Entry points reviewed: message stream persist, tool loop, agentic planner / worker / verifier / aggregator, fallback retry, pause and resume, compaction billing, usage ledger, DeepSeek factory cap, holds.

Not covered: live Fly env, a live DeepSeek invoice, Playwright locally, and the still-running GitHub `web-e2e` and `web-coverage` jobs.

## Earlier findings

- F1 original trigger (two tool-loop `stream()` calls across 04:00 or 06:00, and concurrent workers) is fixed on this head. The five tests in `api/tests/test_deepseek_call_boundary_pricing.py` fail on `d66b37cd` and pass on `cdf592b`.
- F2 is fixed. Resume accepts a pause stored as `deepseek-v4-flash` or `deepseek-v4-pro`. A foreign model pin still fails.
- F3 was rejected on purpose. Not raised again.
- F4 is fixed. `/tmp/pr480-review2/docs/plans/02-agent-architecture.md` line 76 now reads `AGENTIC_RUN_BUDGET_USD=2.0`. `config.py` default is `2.0`.

## Findings

### F5 [Major] Web-search HTTP completions inside one stream share one billing start

Location:
- `/tmp/pr480-review2/api/app/providers/openai.py:704-708`, `:939-941`
- `/tmp/pr480-review2/api/app/streaming/handler.py:1413-1418`
- `/tmp/pr480-review2/api/app/streaming/turn_money.py:345-380`

Trigger: `SEARCH_BACKEND` is `tavily` or `fake`, and the user turns web search on. DeepSeek production uses `OpenAIProvider`. One `stream()` call then makes two or more Chat Completions. Example, Monday 2026-12-21: the stream starts at 03:59 UTC and the first completion uses 1,000,000 cache-miss input tokens; the follow-up completion starts at 04:00 UTC and uses 2,000,000. The adapter sums both usages and emits one `UsageUpdate`. `price_provider_call` prices that sum at the outer stream start.

Contract: DeepSeek bills each request. The agreed rule, and the PR description, say each provider call is priced from its own usage at its own start. Money must be exact.

Consequence: The recorded charge is wrong. In the example the turn bills `$0.90`. Pricing each completion at its own start is `$0.30 + $0.30 = $0.60`, so the ledger overbills `$0.30`. The reverse order underbills. The user is charged the stored amount. Recovery needs a ledger correction. Registry tool rounds are separate `stream()` calls and are not this defect.

Evidence: `_UsageAccumulator` adds every completion's usage. The stream yields one summed `UsageUpdate` at the end. The handler stamps `started_at` once per `stream()`. An isolated probe on this revision billed `0.9` against a correct `0.6` when the second completion's clock was 04:00 UTC. `SEARCH_BACKEND` defaults to `none`. `fly.toml` does not set it. `webSearchDefault` is false. The path is dormant unless search is configured and the user enables it.

Fix: Price each Chat Completions HTTP call at that call's start, then add the dollar amounts. Do not price a summed web-search usage at the outer stream start.

Verify: A test that runs two DeepSeek web-search completions across 04:00 UTC, with distinct token counts, and asserts the sum of the two per-call prices. That test fails on this revision.

## Output cap 16000 to 65536

The rise is a product choice so thinking `max` does not cut a Pro answer. It was not required by the agreed effort table. Official maximum output is 384K. Title, memory, and compaction `complete()` calls stay capped at 64 tokens.

Worst-case output-only cost of one answer:

| Cap | Peak `$1.20` / 1M | Off-peak `$0.60` / 1M |
| --- | --- | --- |
| 16000 | `$0.0192` | `$0.0096` |
| 65536 | `$0.0786432` | `$0.0393216` |

Input tokens are extra. A 1M-window call with 65536 output at peak is about `$0.359`.

Holds still use the expected shape, not `max_tokens`: 1000 input and 500 output per round, 4 rounds, then multipliers 4.0 and 15.0, always on the peak card. Single-phase hold is `$0.216`. A 4-worker run estimate is `$1.296`, which fits the `$2.00` cap. The `$0.216` hold covers a 65536-token output plus modest input. It does not cover a maxed context window. That hold method predates this cap. The plan already allows overshoot of about one in-flight call. Non-agentic turns have no per-turn hold; a maxed 65536 output is `$0.079` at peak.

The binding still reports `max_output_tokens=8192` and `context_window=128000`, while the factory sends `max_tokens=65536` and the picker hint says 1M. Compaction therefore reserves 8192 reply tokens. A compacted prompt near 120k plus a 65536 reply still fits the real 1M window. This mismatch is not a money defect on this revision.

## Output-limit and hold checks run

Computed on this revision with default settings: single hold `$0.216`, 4-worker hold `$1.296`, cap `$2.00`.

## Checked, no finding

- Separate tool-loop `stream()` calls, concurrent workers, planner, verifier, aggregator, fallback `stream()`, pause then resume, persisted message cost, and the usage ledger: each `stream()` stamps its own start and folds `priced_cost_usd`. Independent tests: pause at 03:59 then resume at 04:00 billed each leg; a two-call tool turn matched the ledger; a fallback retry billed the fallback call at its own start.
- Resume usage wire still stores token counts only. Prior dollars come from stored `cost_usd` / receipt. Session usage after resume is priced at the resume call start. `cost_usd=prior_cost + cost_for_usage(session_usage)`.
- Compaction still prices at `compaction_started_at`, separate from the turn stamp. Compaction `complete()` is one HTTP call.
- Mid-run budget checks call `cost_for_usage`, which prefers `priced_cost_usd`.
- Abort or timeout after usage was observed keeps the priced event in the fold. A cancel before any usage still records `$0`; that predates this change.
- F2: `_resume_model_matches` is the only stored model-id equality guard. Spend history groups by stored served-model label. Compaction cache key uses the current `model_id`, so old cache entries miss; that is an extra summarizer call, not a wrong charge.
- OpenAI and Anthropic Smart bindings priced 1,000,000 input tokens the same at 03:59 and 04:00 UTC. Anthropic Smart stayed `$3.00`. OpenAI factory `max_tokens` stays 16000. Anthropic stays 16000.
- BYOK uses the same DeepSeek factory, the same wrap, and the same price function. The platform hold is skipped for a user key.
- Non-agentic turns use the same `price_provider_call` wrap and `boundary_money`.
- Unchanged first-review facts reused: Flash model id and prices, peak windows, 2026 and 2027 holidays, and the user-facing effort table. Those files did not change after `d66b37cd`, except a schedule comment.

## Uncertain

U1. Does production set `SEARCH_BACKEND=tavily`? Owner: whoever can list Fly env. Missing: live Fly configuration. If it is `none`, F5 is dormant in production. If it is `tavily`, F5 is a live money defect.

U2. Does DeepSeek bill a single call at request start or at completion when that one call crosses a peak boundary? Carried from the first review. Owner: zhuocun, after DeepSeek states the rule.

U3. Are 04:00 and 10:00 UTC inside the peak window? Carried from the first review. The code treats both ends as off-peak.

U4. Does production already set `AGENTIC_RUN_BUDGET_USD`? Carried from the first review. Live Fly env was not listed.

## Test gaps and suggestions

- No PR test prices two web-search HTTP completions across a peak boundary. F5 would fail such a test.
- The PR boundary tests inject usage because the fake `TOOL_TIME` first round emits none. That is a test model of a real DeepSeek tool round, not a production fake-provider path.
- Binding `max_output_tokens=8192` was not raised with the factory cap. Compaction stays conservative against the 128k binding window.

## Stories

Stories: no story set given.

Pre-existing: title and memory `complete()` usage is still unbilled. This change did not introduce that.

Candidates: 9 checked — 1 confirmed, 4 uncertain, 4 not substantiated.

## Checks run

On `/tmp/pr480-review2` at `cdf592b45be7862127582df60b51e9c97c0fc778`:

- `cd api && uv run ruff check .` — passed
- `cd api && uv run mypy app` — passed, 142 source files
- `cd api && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest` — 1640 passed, 3 skipped, 1 xfailed
- PR boundary tests on this head — 5 passed
- Resume tests for legacy ids and a foreign pin — passed
- Independent probes: pause/resume across 04:00, ledger match, fallback start, Anthropic/OpenAI peak ignore, compaction instants, web-search sum — the web-search probe recorded billed `0.9` against correct `0.6`

On `/tmp/pr480-old` at `d66b37cdf05ca1ea43a9627069a4290f553fa0af`:

- Copied `api/tests/test_deepseek_call_boundary_pricing.py` from the new head — 5 failed, as required. Concurrent worker-0 billed `0.15` against expected `0.3`.

GitHub CI on `cdf592b` at the last poll:

- `changes` success
- `api` failure: `tests/test_approval_settlement.py::test_bypass_claim_locks_race_defers_loser_to_live_winner`. Quote: `AssertionError: loser did not defer to the live winner`. The PR does not touch approval settlement. The same test passed on `4808ba5` CI and passed locally on this head. Treat as a flake unless a re-run fails again.
- `web-e2e` still in progress
- `web-coverage` still in progress

Not run locally: Playwright e2e, web lint, web build.

Workspace: `/agent/repos/agent` stayed on `main` at `98b7485ab7b348bec9fcf13b7810e99884ae4461`, clean. Review worktrees stayed at their revisions. A local probe file was copied into the review worktree for the fixture run and then removed.

## Not checked

- Live Fly `SEARCH_BACKEND`, `AGENTIC_RUN_BUDGET_USD`, and secrets.
- A live DeepSeek invoice for a web-search turn that crosses a peak boundary.
- Whether 04:00 and 10:00 UTC are billed as peak.
- Local Playwright e2e.
- GitHub `web-e2e` and `web-coverage` on `cdf592b`, which were still running.
- Browser rendering of the picker.
- An agentic worker pause whose first fake round emits no usage, without injected tokens.

Pending gates: required GitHub checks on `cdf592b` are not all green. Owner: the PR author, by re-running `api` if the race flake repeats, and waiting for `web-e2e` and `web-coverage`.
