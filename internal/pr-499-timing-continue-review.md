---
cursor:
  subagentId: "bc-de1addae-ef45-5ff1-a8bf-d6ff39c49a61"
---

# PR 499 review at 1ee16da

Read-only review of https://github.com/zhuocun/agent/pull/499 at `1ee16daca7dd3cad0aa84a199499b9430accc2e2`. Verdict: **accept**.

The PR is test-only. Two files change: `web/tests/e2e/first-turn-typing.spec.ts` and `web/tests/e2e/continue-failures.spec.ts`. Base is main `a0f19f934f5bd04df7b1cc32ec01ab641c158374`.

Evidence note from the author: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-turn-timing-and-continue-flake.md`.

Local work used a throwaway worktree at `/tmp/agent-pr499`. Product mutations were reverted. The PR branch was not changed.

## Checks requested

### 1. The 150 ms budget runs in web-e2e

`web-e2e-shard` runs `pnpm exec playwright test --shard=${{ matrix.shard }}/4`. The job `env` block does not set `COVERAGE`. The required `web-e2e` job only aggregates shard results.

The spec applies the budget when `process.env.COVERAGE !== "1"`. With `COVERAGE` unset, that condition is true.

Local proof: with `COVERAGE` unset, a 300 ms delay on the indicator produced elapsed 339 ms. The test failed:

```
Error: expect(received).toBeLessThanOrEqual(expected)
Expected: <= 150
Received:    339
```

Baseline without mutation: `first-turn-typing.spec.ts` plus `continue-failures.spec.ts` passed, 9 tests, 46.5 s, `COVERAGE` unset.

### 2. Coverage mode matches CI

`web-coverage-shard` runs `COVERAGE=1 pnpm exec playwright test --retries=1 --shard=...`. That is the only `COVERAGE` assignment in `.github/workflows/ci.yml`.

The rest of the suite treats coverage as `process.env.COVERAGE === "1"`: `playwright.config.ts`, `coverage-fixture.ts`, and `next.config.ts`. The first-turn spec skips the 150 ms check with the inverse, `process.env.COVERAGE !== "1"`. CI sets exactly `1`, so the skip matches.

Local proof: `COVERAGE=1` started Next.js with webpack, which is the coverage webServer command. Unmutated first-turn passed. With the same 300 ms delay, elapsed was 412 ms and the coverage run passed. The 150 ms assertion did not run. The appear and detach checks still ran.

### 3. Broken features still fail the tests

Indicator removed (`TypingIndicator` returned `null`):

- Normal e2e failed at `expect(elapsed).not.toBeNull()`, Received `null`, including retry.
- Coverage failed at the same assertion, Received `null`, including retry.

Continued answer broken after reload: after `page.reload()`, the assistant answer omitted `…continued:`, `and here is the rest of the answer.`, and `still going.`. Live assertions before reload still passed.

- `Retry after a Continue that saved text keeps one continuation` failed at `toContainText(CONTINUE_PREFIX)`. Received the partial only: `"part 0 part 1 ... part 12"`. Timeout 5000 ms.
- `two Continue failures in a row keep one continuation after Retry` failed at the same wait. Received `"part 0 part 1 ... part 13"`.

### 4. The new wait cannot hide a real failure

After reload, each Continue test waits until the continued strings are visible, then still reads `textContent` and asserts `prefixCount === 1` plus the same contains checks as before.

If the continued answer never appears, the wait fails at 5000 ms. The mutation runs showed that. The wait does not skip `prefixCount`. A second prefix would still fail `expect(prefixCount(reloaded)).toBe(1)`.

`reloadIntoConversation` still does not wait for the answer. The new waits sit after that helper, which is the race the flake note described.

## Residual notes, not blocking

- The test title still says `appears within 150 ms of the first send` on coverage runs. Coverage no longer asserts that budget.
- Duplicate-prefix after reload was not mutated. The remaining `prefixCount === 1` assertion is the guard.
- Indicator-never-detaches was not mutated. Coverage still polls until the indicator count is 0 after answer text exists.
- Full CI on this head was still running at review time. `api`, `web-e2e-shard (1/4)`, `web-e2e-shard (3/4)`, and `web-coverage-shard (3/4)` had succeeded. Other shards were in progress. The verdict does not wait on those jobs.

## Verdict

Accept. The strict budget stays on the normal e2e path that `web-e2e` runs. Coverage detection matches `COVERAGE=1`. Removing the indicator fails both modes. Breaking the continued answer after reload fails both Continue tests at the new wait.
