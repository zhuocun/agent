---
cursor:
  subagentId: "bc-3ed3eafd-6521-55d4-8967-f0e643f8f6df"
---

# PR 480 review fixes

PR: https://github.com/zhuocun/agent/pull/480
Branch: `cursor/deepseek-flash-peak-pricing-f6df`
Head: `1931f79aba466cbd10b99c1c8b054da4794bfda5`
Second-review head: `cdf592b45be7862127582df60b51e9c97c0fc778`
Base `main`: `98b7485ab7b348bec9fcf13b7810e99884ae4461`

zhuocun merged the pull request at 2026-12-26 20:50 SGT. Merge commit: `8b5b120791c5f06986ba5ca642f01c324ed54f9d`. Required checks on `1931f79` were green before the merge: `api`, `web-e2e`, and `web-coverage`. The `api` job reported `1643 passed, 3 skipped, 1 xfailed`. The approval-settlement race test passed on that re-run. Production deploy after the merge was not checked in this note.

## Finding disposition

- F1 fixed on `4808ba5`. Each provider stream prices its own usage at that stream's start and stamps the dollar amount onto the usage.
- F2 fixed on `4808ba5`. Resume accepts `deepseek-v4-flash` and `deepseek-v4-pro` on the current Flash binding.
- F3 unchanged.
- F4 fixed on `cdf592b`. The architecture plan states the approved `$2.00` cap and peak reservations.
- F5 fixed on `1931f79`. Each DeepSeek web-search HTTP completion is priced at its own start. The dollar amounts are added. Token totals stay summed for display. A stop or failure after the first completion keeps that completion's usage.

## F5 paths checked

- `api/app/providers/openai.py`: web-search and registry-tool streams make one Chat Completions call per round. Each call now records its own start and usage slice. A search round emits a running usage total before the next HTTP call. A later failure yields the finished slices, then raises.
- `api/app/streaming/turn_money.py`: `price_provider_call` prices each slice at that slice's start and charges image tokens once. A stream with no slices still prices at the outer start.
- `api/app/tools/agent_loop.py`: the usage folder replaces a stream's running total instead of adding it, then adds across streams. Persist, the empty-reply retry, and the displayed usage use that folder.
- `api/app/agentic/worker.py` and `api/app/agentic/verifier.py`: `fold_usage` replaces with the latest usage event. The last running total is the stream sum, and `priced_cost_usd` travels with it. Mid-run budget checks prefer that stamped amount.
- `api/app/streaming/turn_reducer.py`: usage replace keeps the latest running total.
- Retries and fallbacks: each retry is a new `stream()`, already priced at that stream's start. A web-search retry uses the per-completion slices inside that stream.
- Anthropic web search: one hosted `messages.stream` call, usage read once from the final message.
- Fake web search: one stream, one usage event.
- `complete()` for titles, memory, and compaction: one HTTP call.
- Registry tool rounds: separate `stream()` calls, already priced per stream. A search-plus-registry stream keeps slices for every completion before the handoff.

## Test evidence

On `cdf592b`, all 3 tests in `api/tests/test_deepseek_web_search_boundary_pricing.py` failed:

- 1e6 tokens at 03:59 UTC plus 2e6 at 04:00 UTC billed `0.9` against expected `0.6`
- a follow-up completion that returned 500 emitted no usage
- a stop while the follow-up completion was in flight emitted no usage

On `1931f79`:

- `cd api && uv run ruff check .` passed
- `cd api && uv run mypy app` passed, 142 source files
- `cd api && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest` — 1643 passed, 3 skipped, 1 xfailed
- the same 3 web-search tests passed
- the probe asserts persisted-boundary cost, run-budget `cost_for_usage`, and displayed token totals all equal `0.6`

## Approval-settlement race on `cdf592b`

Job `api` `160589405668` failed only `tests/test_approval_settlement.py::test_bypass_claim_locks_race_defers_loser_to_live_winner`.

Quote: `AssertionError: loser did not defer to the live winner`. Both racers returned `status='succeeded'` with the same `eventId` `evt_cal_bypass_live`. `exec_count` was 1.

The loser replayed the winner's settled result. That happens when the loser enters the claim after the winner has already settled. The test releases the winner as soon as execute starts, so a late loser can miss the live-claim window.

This PR does not change `api/app/tools/approval_settlement.py` or `api/tests/test_approval_settlement.py`. The failing test calls `claim_and_settle_approval` directly. The test was not weakened or skipped. It passed 20 times locally on the F5 tree. The new CI run on `1931f79` is the re-run.
