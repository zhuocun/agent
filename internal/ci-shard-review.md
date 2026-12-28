---
cursor:
  subagentId: "bc-de1addae-ef45-5ff1-a8bf-d6ff39c49a61"
---

# PR 486 CI shard review

**Verdict: accept**

Reviewed [zhuocun/agent#486](https://github.com/zhuocun/agent/pull/486) at head `b6cbc91c1a209b92e2f5932248f007cb274d5bc8` against the previous review head `4bab1af32882fab68a6eb6ac9ee7a0b75340c00e` and `main` `42d69472011ee945610a9b775ff969bd55315c25`. The two earlier findings are closed in the workflow and in `web/scripts/require-coverage-shards.mjs`. CI on this head had not finished, so live merge, floor, and lcov results stay unverified. No code changes, comments, or merge. CI was not waited on.

## Delta since `4bab1af`

Two commits, three files, `+62/-5`:

- `976f94938760` Upload hidden istanbul coverage files from each shard
- `b6cbc91c1a20` Fail coverage merge unless all four shard reports are present
- `.github/workflows/ci.yml`, `AGENTS.md`, `web/scripts/require-coverage-shards.mjs`

The coverage shard upload now sets `include-hidden-files: true`. Download no longer uses `merge-multiple: true` into `web/coverage/.nyc_output`. Artifacts land under `web/coverage/shards`. The aggregator then runs `node scripts/require-coverage-shards.mjs` and only after that runs `pnpm coverage:report`. No secret, permission, retry, timeout, or assertion change in this delta.

## Earlier findings

### Hidden `.nyc_output` upload: closed in code

On `4bab1af`, every coverage shard passed 111 tests, then `upload-artifact@v4` failed with `No files were found with the provided path: web/coverage/.nyc_output` because `include-hidden-files` defaulted to false. Head `b6cbc91` sets `include-hidden-files: true` on that upload and keeps `if-no-files-found: error`. Live upload success on this head is unverified.

`upload-artifact` search uses the directory as the artifact root, so the zip stores `playwright_<hex>.json` at the artifact root. `download-artifact@v4` with a pattern and without `merge-multiple` extracts each artifact to `path/<artifact-name>/`. The script therefore looks in `coverage/shards/nyc-output-1` through `nyc-output-4`. A nested `.nyc_output` layout would fail the script. That layout is not what these two actions produce.

### Missing or empty shard report can pass the floor: closed in code

On `4bab1af`, `download-artifact` succeeded on zero matches, and local `nyc check-coverage` on an empty temp dir printed `Unknown% ( 0/0 )` and exited 0. Head `b6cbc91` adds `require-coverage-shards.mjs` before the floor step. The script requires shards 1-4 each to contribute at least one `.json` file with size greater than 0, then copies those files into `coverage/.nyc_output`.

Local runs of the script at this head:

- No shard directories: exit 1, `Missing or empty coverage report for shard 1` through shard 4. Destination directory left empty.
- Shard 4 missing: exit 1, `Missing or empty coverage report for shard 4`.
- Shard 2 file truncated to 0 bytes: exit 1, `Missing or empty coverage report for shard 2`.
- Four shards with non-empty JSON: exit 0, `Merged coverage reports from shards 1-4.`
- Default paths from `web/`: exit 0.

## Merge order and overwrite

- `web-coverage` step order is download, then `Require four non-empty shard reports`, then `Enforce coverage floor` (`pnpm coverage:report`), then lcov upload.
- `coverage:report` still reads `coverage/.nyc_output`. The script writes that directory. `.nycrc.json` floors remain statements 73, lines 77, functions 75, branches 64.
- The script prefixes each copied file with `shard${shard}_`. A local merge of four shards that all used `playwright_same.json` produced `shard1_playwright_same.json` through `shard4_playwright_same.json`, and each file kept that shard's contents. The coverage fixture still names files `playwright_${crypto.randomBytes(16).toString("hex")}.json`. The prefix still prevents a cross-shard overwrite if two shards ever used the same source name.
- Download no longer flattens the four artifacts into one directory, so the download step itself cannot overwrite one shard file with another.

## Earlier criteria that this delta does not reopen

The `4bab1af` review already found: 444 tests, four shards of 111, required names `api`, `web-e2e`, and `web-coverage`, aggregators fail closed on a non-success shard result, `deploy-api` still limited to push on `main` after those three checks, docs-only skip logic intact, and no assertion or retry weakening. This delta does not change those parts except the coverage download and merge path above.

## CI on `b6cbc91`

Snapshot only. Checks `changes` and Vercel comments had finished. `api` and the eight shard jobs were `in_progress`. Aggregators `web-e2e` and `web-coverage` had not started. No log on this head yet shows four reports merged, floors checked on real data, or lcov uploaded.

## What was not verified

- Live upload of `web/coverage/.nyc_output` with `include-hidden-files: true`.
- Live download layout under `web/coverage/shards/nyc-output-N`.
- Live run of `require-coverage-shards.mjs` in `web-coverage`.
- Four reports merged, `nyc check-coverage` on real data, and a successful `web-coverage-lcov` upload on this head.
- Author proof that a failing test inside a shard fails the required check.
- Live docs-only pull request, live push to `main`, live cancel, and live timeout.

## Evidence index

- Previous head `4bab1af`, run [51976652198](https://github.com/zhuocun/agent/actions/runs/51976652198): coverage shards passed tests, then failed hidden-directory upload. `web-coverage` failed. `web-e2e` passed.
- Current head `b6cbc91c1a209b92e2f5932248f007cb274d5bc8`. Compare `4bab1af...b6cbc91`: 2 commits, 3 files.
- Local script: `/tmp/agent-pr486/web/scripts/require-coverage-shards.mjs` at `b6cbc91`.
- Workflow steps: `/tmp/agent-pr486/.github/workflows/ci.yml` lines 310-397.
