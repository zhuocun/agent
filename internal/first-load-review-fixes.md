---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# First-load review fixes and drafts merge

PR: https://github.com/zhuocun/agent/pull/484
Branch: `cursor/first-load-perf-6e4c`
Head: `d300706`
Base after merge: `origin/main` `42d6947` (PR 482). PR 483 has not landed.

## Merge

`origin/main` merged into the first-load branch as `7ddcc2f`. One conflict in `chat-thread.tsx` `handleSelectConversation`: kept `requestLeaveTemporary` from drafts and `preloadMarkdownRenderer` from the first-load branch. Settings stays imported from `lazy-chat-surfaces`. `settings-dialog.tsx` kept `generalMounted`.

## Review findings

F1 holds. Shared recovery retries once on a transient failure, then shows Retry or Reload. Markdown falls back to readable plain text. No automatic reload. Production probe after abort: Retry opened Chat menu, draft stayed, URL unchanged. After Retry of Settings deep link, the Settings dialog opened. 404 showed Reload, no Retry, draft stayed.

F2 holds. Chat menu has `aria-haspopup=menu` and `aria-expanded` before the menu script loads. Recovery spec passed.

F3 Settings claim does not hold as stated. Interleaved remasure did not reproduce 379 ms versus 393 ms. Spreads overlap. No Settings dialog change in this revision.

F4 holds. Gate keeps 430 KB gzip / 365 KB brotli and fails if deferred markers appear in first-load scripts. After the drafts merge: 361.6 KB gzip / 313.5 KB brotli, deferred parts absent.

## Drafts and first load

Draft restore on production after the merge: composer text survived reload. Settings discard prompt appeared after lazy Settings load; Keep Editing kept the unsaved text; Discard Changes closed Settings.

Playwright: `drafts.spec.ts`, `drafts-review.spec.ts`, `chunk-recovery.spec.ts` — 39 passed. `settings.spec.ts`, `overlay-history.spec.ts`, `first-open.spec.ts` — 32 passed. `pnpm lint` passed.

First-load JS after merge and recovery: **361.6 KB gzip / 313.5 KB brotli**. CSS 26.1 KB gzip. Under the 430 KB cap.

## CI

Pushed `d300706`. CI subscription is open. Do not merge.
