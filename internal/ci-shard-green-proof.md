---
cursor:
  subagentId: "bc-a7cac0d3-62d4-548d-b81e-0ef441f99088"
---

# PR 486 green head and failing-shard proof

PR: https://github.com/zhuocun/agent/pull/486
Final head: `b6cbc91c1a209b92e2f5932248f007cb274d5bc8`
Branch: `cursor/shard-playwright-ci-9088`
Not merged.

## Merge gate

`976f949` uploaded hidden `.nyc_output` files. It did not fail the aggregator when reports were missing.

Local proof of `web/scripts/require-coverage-shards.mjs`:

- `nyc check-coverage` on an empty temp dir exited 0.
- No reports: exit 1. All four shards reported missing.
- Shard 4 missing: exit 1.
- Empty JSON in shard 2: exit 1.
- Four non-empty reports: exit 0. Files written as `shard1_` through `shard4_`.

## CI on `b6cbc91`

Run: https://github.com/zhuocun/agent/actions/runs/51978355753
Started 2026-12-27 00:53 SGT. Finished 2026-12-27 01:08 SGT. Conclusion: success.
Required checks `api`, `web-e2e`, and `web-coverage` passed. `deploy-api` skipped on the pull request.

| Job | Result | Job time | Test step |
| --- | --- | --- | --- |
| api | success | 4.8 min | pytest 4.3 min |
| web-e2e-shard 1/4 | success, 111 passed | 7.5 min | 6.3 min |
| web-e2e-shard 2/4 | success, 111 passed | 10.4 min | 9.2 min |
| web-e2e-shard 3/4 | success, 111 passed | 3.5 min | 2.2 min |
| web-e2e-shard 4/4 | success, 111 passed | 6.1 min | 5.0 min |
| web-e2e | success | 0.1 min | aggregator |
| web-coverage-shard 1/4 | success, 111 passed | 11.7 min | 10.9 min |
| web-coverage-shard 2/4 | success, 111 passed | 12.2 min | 11.4 min |
| web-coverage-shard 3/4 | success, 111 passed | 3.7 min | 3.2 min |
| web-coverage-shard 4/4 | success, 111 passed | 9.4 min | 8.8 min |
| web-coverage | success | 2.5 min | merge + floor |

Baseline: `main` `42d69472` `web-e2e` 18.8 min pass, `web-coverage` 35 min timeout. PR 483 `web-e2e` 20 min timeout.

## Four-report merge and floor

Coverage aggregator log on run 51978355753:

- Downloaded `nyc-output-1` (136288198 bytes), `nyc-output-2` (216600307), `nyc-output-3` (21258580), `nyc-output-4` (115921070).
- `Shard 1: 137 coverage file(s)`
- `Shard 2: 219 coverage file(s)`
- `Shard 3: 22 coverage file(s)`
- `Shard 4: 129 coverage file(s)`
- `Merged coverage reports from shards 1-4.`
- Then `nyc report ... && nyc check-coverage --temp-dir coverage/.nyc_output`
- Statements 79.41% (7462/9396), branches 69.25% (4264/6157), functions 81.02% (1699/2097), lines 83.08% (6962/8379)
- Floors unchanged: statements 73, branches 64, functions 75, lines 77
- Artifact `web-coverage-lcov` uploaded, ID 17924531756, 85183 bytes

## Failing-shard proof

Proof stayed off the PR branch. Temporary branch `cursor/shard-fail-proof-9088` at `f5b3c163ecd9b3d7d5ae02fcf4ea3e32fbd6977b` added `web/tests/e2e/zz-shard-fail-proof.spec.ts`. Local list put that test in shard 4. Proof PR https://github.com/zhuocun/agent/pull/487 is closed. The proof branch is deleted.

Run: https://github.com/zhuocun/agent/actions/runs/51980463645
Conclusion: failure.

- `web-e2e-shard (4/4)`: `1 failed` on `zz-shard-fail-proof.spec.ts`, `110 passed`. Quote: `expect(true).toBe(false);`
- `web-e2e`: `SHARD_RESULT: failure`. Quote: `web-e2e shards finished with result: failure`
- `web-coverage-shard (4/4)`: `1 failed` on the same proof test, `1 flaky` (`model-directory.spec.ts` passed on retry), `109 passed`
- `web-coverage`: `SHARD_RESULT: failure`. Quote: `web-coverage shards finished with result: failure`

PR 486 tip remains `b6cbc91`. Required checks on that tip are still success.
