---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 519 review (`0eea89d`)

Verdict: **accept**

Head checked: `0eea89d2bd27a59696c698bb7b926f98aa275500`
Previous reviewed head: `8e9e1647e6204b23c814702bff26d38c7bef683d`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/519
Diff since last review: 1 file, +9/−3
Full pull request against main: 25 files, +784/−152

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The only change since `8e9e164` is the Compare tier helper in `web/tests/e2e/compare-web-search.spec.ts`. Product files are unchanged. The earlier required checks from the `8e9e164` review still hold. The helper now waits for one exact tier label, then waits for the menu to close. CI on this head passed, including the Compare test that failed on `8e9e164`. The first-load CSS size is still 26.2 KB gzip. The gate raise to 27.0 KB is still not required by this head's own CSS.

## Findings

No confirmed defect in the reviewed scope of this head.

F1 and F2 from `46f700e` stay fixed. The `8e9e164` Compare test race is addressed by this test-only commit.

## Required checks

**List failure, including the unpublished sidebar chunk.** Met on `8e9e164`. This head does not change `chat-list-area.tsx`, `sidebar-glass.tsx`, or `shared-glass-requests.spec.ts`. When Glass is loaded, `ChatListSidebar` returns only the glass view. When Glass is null and `listFailed` is true, the mount paints `ChatListLoadFailure` and hides "No chats yet".

**No second alert after PR 524.** Met on the earlier local merge of `8e9e164` with PR 524. This head does not change that mount path. After area A publishes, area A draws the failure and the shared fallback is gone.

**Test helpers.** Met on `8e9e164` and on the earlier local merge with PR 522 and PR 526. This head does not change `glass-helpers.ts`. `revealGlassToolToggle` still tries a visible toggle, then the plus menu, then the picker. `openGlassGuestSearch` still accepts `tools-sign-in` or `web-search-guest`, and guests still have no `web-search-toggle`.

**Bell, temporary banner, greeting reader, pane order, details title.** Met on `8e9e164`. This head does not change `brand.tsx`, `glass-chrome.ts`, the shell files, or `shell-glass.spec.ts`.

**First-load CSS gate.** Unchanged from the `8e9e164` measurement. CI on this head printed `CSS 26.2 KB gzip (161.3 KB raw, 2 stylesheets)` and `first-load JS 379.2 KB gzip`. The measured size against main remains 26821 gzip bytes, 26.192 KB, delta 0. The raise to 27.0 KB is not required by this head's CSS. 27.0 KB is not a tight limit against 26.192 KB. This is a gate judgment. It is not a user-visible defect.

**Flag off unchanged.** Met for the reviewed behaviour on `8e9e164`. This head changes only a glass Compare test helper. The current-UI Compare search test does not call `pickCompareTier`.

**Compare tier helper.** Met. `pickCompareTier` now matches a visible menu item that contains the exact label text. It waits until that match count is 1, clicks it, then waits until no visible menu item remains. The Smart label is the exact text `Smart`. Pro's description is `Same Flash model as Smart, with maximum thinking effort.`, so a substring match on `Smart` can also hit Pro. The exact match does not. Free compare slots hide Pro. CI shard 1 on this head passed `each Compare side sends its own search flag and reports a distinct state` in 6.8s. That test picks Fast, then Smart, and asserts both tier ids and the two search states. A missing label leaves the exact match count at 0, so `toHaveCount(1)` fails.

## Stories

S1 list failure visible while sidebar glass is missing: met
S2 glass sidebar draws the failure, and shared code does not also alert: met
S3 PR 524 merge shows one list-failure alert: met
S4 helpers reach tools through the plus menu or the picker, and fail when both lack the tool: met
S5 guests have no `web-search-toggle`: met
S6 bell, temporary banner, greeting reader, pane order, and `setDetailsTitle`: met
S7 first-load CSS measured against main: met. Gate raise judged above
S8 flag off identical to main: met
S9 IME skin test in `glass-mounts.spec.ts`: outside scope. PR 526 updates that test
S10 Compare tier helper waits for one exact label and a closed menu: met

## Test gaps / suggestions

- A live Chromium recheck of the new helper on the local review server did not finish. The glass page on port 8071 showed the composer after 36s and never set `data-app-ready` within 126s. The page reported no error. The machine had about 720 MB of memory available. CI on this head is the live run of the helper.
- `compare.spec.ts` and `temporary-budget.spec.ts` still match a visible menu item with substring `hasText`. Those helpers are outside this commit. `compare.spec.ts` already waits for the menu to close.
- `compare-web-search.spec.ts` `setWebSearch` still opens the picker and looks for `web-search-toggle`. That path matches this head, where signed-in tools sit in the picker. After PR 522 moves those tools, this test needs the plus-menu path. That is a merge-order note.
- The CSS gate still allows 827 gzip bytes above the measured 26821. A later area PR can add a small first-load utility without failing the gate.
- A 524 merge production CSS measurement was not run.

## Checks

- Worktree `/agent/repos/review-519-8e9e` at `0eea89d2bd27a59696c698bb7b926f98aa275500`. Diff against `8e9e164` is only `web/tests/e2e/compare-web-search.spec.ts`.
- Read `tier-picker.tsx`, `model-tiers.ts`, and the compare-slot Pro filter in `chat-thread.tsx`.
- CI on `0eea89d` at about 04:09 SGT on 28 Dec 2026: required checks `api`, `web-e2e`, and `web-coverage` succeeded. All four e2e shards and all four coverage shards succeeded. Shard 1 printed 187 passed. Pull request mergeable true, mergeable state clean.
- Local Chromium against `http://localhost:8071` did not reach `data-app-ready`. Product checks above rely on the `8e9e164` live review plus this unchanged product tree.

## Workspace

Review worktree moved from `8e9e164` to `0eea89d`. Product files unchanged. Review servers left running: API tmux `pr519-api` on 8060, main `next dev` `pr519-main-dev` on 8062, PR 519 `next dev` `pr519-8e9e-dev` on 8071, 524 merge `pr519-merge524-dev` on 8073, 522+526 merge `pr519-merge522-dev` on 8074. The 8071 process still serves that worktree. The product files on disk match `8e9e164`.
