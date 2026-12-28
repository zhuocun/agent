---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# Settings follow-up for the first-load PR

This note records the Settings regression work for PR 484. The summary table lives in `first-load-perf-pr.md`. Raw JSON lives in `first-load-perf-followup/`.

## What the later-open timer measures

The official Settings timer starts at the Settings menu-item click. On the phone lab, Playwright spends about 370 ms waiting for that menu item to settle. The dialog wait after the click is about 9 ms on both `main` and the branch.

A later open downloads no new scripts. The remaining cost is menu-item settle time plus a small dialog mount.

## Isolation

`main` plus only `@base-ui/react` 1.10.0, 7 runs:

- First Settings median 508 ms, spread 101
- Later Settings median 432 ms, spread 175
- First palette median 234 ms, spread 44

Current `main`, 7 runs:

- First Settings median 393 ms, spread 99
- Later Settings median 409 ms, spread 71
- First palette median 193 ms, spread 46

The upgrade alone explains a large part of the first Settings and first palette regressions. The branch recovers both by mounting only the visible Settings tab and by starting the palette download first.

## Budget

The 350 ms Settings budget is below current `main` on this lab. Later Settings on `main` is 409 ms. The branch is 377 ms. Runtime Settings on `main` is 429 ms. The branch is 407 ms.

## Alternating noise check

8 alternating runs:

- Mobile FCP: `main` 950 ms, branch 952 ms
- Desktop later menu: `main` 61 ms, branch 60.5 ms
- Desktop FCP: `main` 52 ms, branch 54 ms
- Desktop LCP: `main` 312 ms, branch 286 ms
