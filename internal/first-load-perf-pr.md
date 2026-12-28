---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# First-load performance PR

PR: https://github.com/zhuocun/agent/pull/484
Branch: `cursor/first-load-perf-6e4c`
Head at this note: `ca533a6bc642fda2c2d4232dfdd4aaf399c2f2e7`
Base: `1a8e534` (`origin/main`, includes #482, #486, and #483).

The 20-run Settings settlement lives in `first-load-settings-20.md`. Earlier 7-run tables in this file are historical.

## Current first-load size

Branch production build: 371597 B gzip / 322111 B brotli JS, gate 362.9 KB gzip / 314.6 KB brotli, 20 scripts. CSS 26777 B gzip, gate 26.1 KB. Deferred parts absent.

Current main: 571427 B gzip / 483095 B brotli, 19 scripts.

## Current phone Settings

Against current main, 20 interleaved runs, same phone profile:

- Immediate: main median 396 ms, p75 421, spread 200. Branch median 297.5 ms, p75 308, spread 106.
- Delayed 3 s: main median 372.5 ms, p75 431, spread 175. Branch median 320 ms, p75 384, spread 158.

The unfixed branch was slower. The current branch is faster on both medians and both p75 values.

## Merge

Main merged with no conflicts. Continue-in-place, composer drafts, and the lazy Settings path are all present.

## CI

Do not merge. CI on the new head is not settled in this note.
