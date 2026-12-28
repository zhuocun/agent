---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# Long model label truncation check

## Verdict

Only the test was wrong. The product truncates the long label. Users at 768 px see the short real label `Auto Fake`, which fits.

## Shard evidence

PR 494 head `6836a153fb7ccec4d87e207a2558fb9657073a84`.

- `web-coverage-shard (2/4)` failed `composer-extras.spec.ts` test `a long model label truncates on one row at 768px` on the first run and on the retry. Assertion: `expect(layout.truncated).toBe(true)`, received `false`.
- The coverage job uploads `nyc-output-*` only on success. The failed shard uploaded no screenshot, video, or trace. Run artifacts were only `nyc-output-1`, `nyc-output-3`, and `nyc-output-4`.
- The `web-e2e` aggregator passed. The `web-e2e-shard (2/4)` log shows the same 768 px test failed once and passed on retry (`1 flaky`). That shard passed, so its failure screenshots were not uploaded either.

A steady font or width difference would fail the end-to-end shard on the retry as well. The end-to-end retry passed, so the failure is not a fixed coverage-only layout.

## Local reproduction

On `main` `d011018`, coverage, retries=0, original test:

- The 768 px test failed 2 of 5.
- Both failure screenshots show `Auto Fake`. The page snapshot name is `Model Auto on Fake, reasoning Auto. Change.`
- Same-turn measurement of `Smart on Some Long Provider Name, reasoning High`: `scrollWidth` 348, `clientWidth` 250, truncated true.
- After 500 ms the label was `Auto` again, `scrollWidth` 31, `clientWidth` 31, truncated false.
- Coverage and non-coverage both used font `500 14px / 20px -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif`, trigger width 110, and the same label widths.

The test writes the long string, then measures in a later evaluate. React restores the short label before that measurement.

## Fix

PR https://github.com/zhuocun/agent/pull/497
Branch `cursor/fix-label-truncation-test-6e4c`
Head `6bcd07a87b26ae66d9722d8b544868c2c60b6acf`
Base `main` `d011018`

The test now writes and measures the long label in one evaluate. It still asserts one-row height and truncation. It also asserts the measured text is still the long label.

`COVERAGE=1 playwright test ... -g "long model label" --retries=0 --repeat-each=5`: 10 passed.
`pnpm lint` and `pnpm build`: passed.

CI on the new head was still running when this report was written. The pull request was not merged.
