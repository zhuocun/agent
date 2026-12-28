---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 519 shared glass requests

PR: https://github.com/zhuocun/agent/pull/519
Branch: `cursor/glass-shared-requests-9113`
Head: `46f700e55ab288db5171386fd7dcbdaaa737231d`
Base: `main` at `cd78ab74df48df1b1e65ffd656197e56f213b3cd` (PR 515 squash)
Do not merge.

## What landed

1. With the glass flag on, `usualCostUsd` is the median `attribution.costUsd` of finished answers in chats loaded this visit. It stays `null` when the flag is off or when no loaded answer has a cost.
2. With the flag on, a failed bootstrap keeps the shell and list. The shared list mount receives `listFailed` and `onRetryList` and shows "Couldn't Load Your Chats" with Try Again. Area A's `sidebar-glass.tsx` was not edited. Flag-off still shows the previous full-page Try again screen. The previous account name and draft stay hidden until the session is confirmed.
3. `AGENTIC_CLARIFY_BEFORE_PLAN=true` is set in `web/tests/e2e/shared-config.ts`.

## Local checks

- Unit: `usual-cost.test.ts` 3 passed
- Lint: passed, existing composer warning only
- Build: passed
- First-load JS: 379.1 KB gzip, under the 380 KB gate
- Chromium and WebKit: shared-glass-requests plus the two flag-off failed-bootstrap preboot tests, 10 passed
- Chromium: agentic Deep Research / plan approval, 17 passed

## Still open

- PR 519 CI was queued at open. Required checks have not finished.
- Production deploy of PR 515 had not finished when this PR opened. Main CI for `cd78ab74` was still in progress, so the default UI and `?glass=1` production check is still pending.
