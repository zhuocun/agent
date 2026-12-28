---
cursor:
  subagentId: "bc-b8e113b9-62fa-534f-bd84-b73e1b18ed0e"
---

# PR 477 queue-delta correctness review

**Verdict: pass**

Delta `2a66e9a788b45cff0b9aef3094a7c7d336100cdc` → `64cdc1cf30598a40a720b324c282fb1011ebee66` on [zhuocun/agent#477](https://github.com/zhuocun/agent/pull/477). `flushQueue` now runs one queued overlay-history operation at a time and stops while `ignorePop` is above 0. The new test fails on the old hook and passes on the new one. UI-MOBILE-7 still holds for the replacement-overlay path.

Confidence: high for Chromium on `next dev`. CI `web-e2e` and `web-coverage` were still in progress at review time.

## Scope

- Diff of 4 files: `/agent/repos/agent/web/src/lib/use-overlay-history.ts`, `/agent/repos/agent/web/src/app/overlay-history-harness/page.tsx`, `/agent/repos/agent/web/src/app/overlay-history-harness/harness.tsx`, `/agent/repos/agent/web/tests/e2e/overlay-history.spec.ts`.
- Earlier full review at `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/pr-477-overlay-back-review.md` was not repeated.
- Product close-and-open paths still close one overlay and open another (Settings → Sign in, Settings → delete confirm, palette action → Settings). No current product path closes two overlays and opens another in one turn.

## Required checks

1. **Queue order, reentrancy, stuck state.** `enqueue` still runs immediately when `ignorePop === 0` and otherwise appends. `flushQueue` (`use-overlay-history.ts` 72–81) shifts FIFO and stops when an operation calls `goBack()`. Remaining operations stay queued until the matching `popstate` drops `ignorePop` to 0 (`onPopState` 100–107). Queued items are the inner history mutations, so they do not re-enter `enqueue`. `history.back()` is asynchronous, so `flushQueue` is not re-entered from inside itself. After a flush, leftover queue items exist only while `ignorePop > 0`. The next matching `popstate` flushes them. A later user Back after the harness replacement closed Overlay C and the following Back left the page, so `ignorePop` was not stuck.
2. **New test both ways.** On head `64cdc1c`, `pnpm exec playwright test tests/e2e/overlay-history.spec.ts --project=chromium` reported `11 passed`. With only the hook restored to `2a66e9a`, the new test failed at `overlay-history.spec.ts:378`: `Expected: 1`, `Received: 0`. Overlay C was visible while `oluneOverlays` was missing. After the new hook, C opened with one overlay id, Back closed C and stayed on `/overlay-history-harness`, and the next Back left.
3. **Harness production isolation.** `pnpm build` emitted route `/overlay-history-harness`. Local `next start` and the Vercel preview URL both returned HTTP 404 for that path. The 404 HTML and RSC payload did not contain `Open A` or the harness UI. `next dev` served the harness with HTTP 200, which is the Playwright path. The production build still contains the harness: client chunk `/agent/repos/agent/web/.next/static/chunks/01ca4lpxiwysc.js` includes `Close B and A, open C`, and the 404 flight data for that URL still references the chunk. The homepage first-load list does not. The harness is the smallest reasonable driver: hook internals are not exported, and the bug depends on Dialog layout-effect order. A development-only App Router page matches this repo's `next dev` e2e.
4. **Existing overlay-history tests.** The same Chromium run passed the 10 earlier overlay-history tests plus the new one. Full-suite CI was not repeated.

## Issues

None that require a revision.

The production harness route is bundled and returns 404. That is leftover test surface, not a reachable overlay UI, and it does not break UI-MOBILE-7.

## Unchecked

- PR CI `web-e2e` and `web-coverage` for `64cdc1c` were still `in_progress`. `changes` and `api` succeeded.
- WebKit and real device Back.
- User Back timed against the two programmatic `history.back()` calls, except one immediate-Back probe that stayed on the harness with no overlay left open.

## Workspace

Review ran on `/agent/repos/agent` at `64cdc1c`. Temporary restore of the old hook was reverted. The checkout was returned to `main` at `1ed9397`. No PR comment, push, or merge.
