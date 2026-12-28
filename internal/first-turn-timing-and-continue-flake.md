---
cursor:
  subagentId: "bc-a7cac0d3-62d4-548d-b81e-0ef441f99088"
---

# First-turn timing and Continue flake

PR 494 (`823460d`) failed `first-turn-typing.spec.ts:6` on `web-coverage-shard (2/4)`: 188 ms, then 163 ms on retry. Same head passed `web-e2e`. Main `02b75f96` passed coverage.

## Measurement

One machine, alternating runs, 20 samples each. Elapsed milliseconds from send click to a visible Thinking indicator.

| Build | CPU | Commit | Median | Worst | Over 150 |
| --- | --- | --- | --- | --- | --- |
| normal | 1x | main `02b75f96` | 35.0 | 53 | 0/20 |
| normal | 1x | split `823460d` | 35.5 | 47 | 0/20 |
| coverage | 1x | main `02b75f96` | 34.0 | 68 | 0/20 |
| coverage | 1x | split `823460d` | 34.5 | 97 | 0/20 |
| normal | 4x | main `02b75f96` | 143 | 171 | 2/20 |
| normal | 4x | split `823460d` | 138 | 158 | 3/20 |
| coverage | 4x | main `02b75f96` | 155.5 | 206 | 14/20 |
| coverage | 4x | split `823460d` | 147 | 171 | 8/20 |

The split is not slower in the normal build. Coverage plus CPU load can miss 150 ms on both commits.

## Other hard time budgets

`first-turn-typing.spec.ts` is the only user-facing millisecond budget in the e2e suite. `medium-a11y.spec.ts` 1000 ms and `drafts-review.spec.ts` 2000 ms are settle or wait loops, not pass/fail latency budgets.

## Continue flake

`continue-failures.spec.ts:345` failed once at the post-reload `prefixCount(reloaded) === 1` assertion (`Received 0`) and passed on retry. On main under coverage, 7 of 8 local repeats failed at that same assertion. The failure snapshot already showed `…continued: and here is the rest of the answer.` `reloadIntoConversation` waits for the composer and sidebar click, then the test reads `textContent` once. The same race exists at the later reload in the next test.

## Fix

PR https://github.com/zhuocun/agent/pull/499, head `1ee16daca7dd3cad0aa84a199499b9430accc2e2`, rebased onto main `a0f19f9`.

- `web-e2e` keeps the 150 ms check.
- Coverage requires the indicator to appear, then detach before the answer.
- After reload, the Continue specs wait until the continued answer is visible.
