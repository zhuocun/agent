---
cursor:
  subagentId: "bc-970dd839-e575-53dd-817c-784da20606a3"
---

# Area B1 review: message list, questions and actions

Verdict: **Accept**

Head checked: `b3a5cbed7e121a556a8923cb9f3d2461e705d83c`
Prior head: `a9e0de62d30f86af84ddebf45eec26e770924ae5`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/529
Branch: `cursor/glass-message-list-b1-2426`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made. No pull request was opened.

The prior head `a9e0de62` was Revise only for F5. That finding is fixed on this head. The new commit changes only `web/tests/e2e/message-list-glass.spec.ts`.

The test now reads Fast from bootstrap. When Fast has more than one available provider, the test requires the visible label `Provider`. Otherwise the test asserts that `Provider` is absent. Both branches passed locally.

The four earlier product fixes from `a9e0de62` still stand. This commit did not change product files. This recheck did not repeat those live measurements.

The three `thread-behaviour-glass.spec.ts` failures remain stale shared tests. The Compare Smart-row race remains outside B1. Neither is a B1 product defect.

## Recheck of F5

F5 [fixed] The Regenerate With test now follows Fast provider availability — `web/tests/e2e/message-list-glass.spec.ts:285-317`
  Prior defect: the test always required `getByText("Provider", { exact: true })`. CI lists only Fake as available, so the product omitted the group and the test failed.
  This head: after Fast is visible, the test reads `/api/bootstrap`, finds the Fast tier, and counts provider options whose status is `available`.
  - If that count is greater than 1, the test requires `Provider` to be visible.
  - Otherwise the test asserts that `Provider` has count 0.
  The Fast assertion and the Application error assertion stay in place.
  Product gate is unchanged: glass and flag-off show the Provider group only when more than one provider is available. The glass label text is `Provider`.
  Local run with provider keys unset: Fast listed only Fake. The test passed. That run took the absence branch.
  Local run with `DEEPSEEK_API_KEY` set: Fast listed DeepSeek and Fake. The test passed. That run took the visible branch.
  Evidence: both Playwright runs reported `1 passed` for `message-list-glass.spec.ts:285`.

## Earlier product findings

These four findings were fixed on `a9e0de62`. This head did not change those files.

F1 [fixed] The edit field and the save row span the column — `web/src/components/chat/message-list-glass.css`
  Live widths on `a9e0de62` matched the prototype: phone 354, tablet 508, wide 640.

F2 [fixed] The replace note follows a later question — `web/src/components/chat/user-message-glass.tsx`
  Live on `a9e0de62`: last-question edit had no note. Earlier-question edit showed the note.

F3 [fixed] Opening Regenerate With lists the tiers, and lists the Provider group when two providers are available — `web/src/components/chat/message-actions-glass.tsx:124-128`, `:237-272`
  Live on `a9e0de62`: no Base UI error #31. Two available providers showed Provider, DeepSeek and Fake. One available provider omitted the group.

F4 [fixed] Dirty Cancel asks before it drops the typed text — `web/src/components/chat/user-message-glass.tsx`
  Live on `a9e0de62`: unchanged Cancel left edit. Dirty Cancel showed Discard Changes? with Keep Editing.

## Shared tests and CI

These three `thread-behaviour-glass.spec.ts` failures expect the old controls. The new controls match section 15 and the prototype. Update the shared tests. Do not treat these failures as area B1 product defects. Area B1 may not edit that shared file.

1. `thread-behaviour-glass.spec.ts:267` — `getByRole("menuitem", { name: "Regenerate" })`. The answer menu keeps both Regenerate and Regenerate With. Change the locator to `{ name: "Regenerate", exact: true }`.
2. `thread-behaviour-glass.spec.ts:566` and `:569` — `expect(Math.abs(firstTop)).toBeLessThan(8)`. The design pins the question below the toolbar. Replace the `< 8` checks with that toolbar inset.
3. `thread-behaviour-glass.spec.ts:722` — `getByRole("button", { name: "Edit" })`. Open the question More actions menu, click menuitem Edit, save with Send Again, and pin against the toolbar.

The Compare search failure on the earlier head is the same Smart-row test race that PR 519 fixed. Area B1 does not own `compare-web-search.spec.ts`.

CI on this head, run https://github.com/zhuocun/agent/actions/runs/52210300460, head `b3a5cbed7e121a556a8923cb9f3d2461e705d83c`, at 10:36 SGT:
- Completed success: `changes`, Vercel Preview Comments.
- Still in progress: `api`, e2e shards 1–4, coverage shards 1–4. Required `web-e2e` and `web-coverage` had not reported.
- If the two peak-hour pricing tests fail, they are the known pricing tests, not a B1 defect.

## What held

**Scope.** The pull request still changes only `message-list-glass.tsx`, `user-message-glass.tsx`, `message-actions-glass.tsx`, `message-list-glass.css` and `message-list-glass.spec.ts`. The later commit stayed inside that set and changed only the spec.

**Prior live checks.** The four product fixes held on `a9e0de62`. This commit did not edit product files.

**Flag off.** This commit changes only a glass spec. Flag-off product files are unchanged.

## Non-blocking

- The product gates the Provider group on the selected tier. A new chat starts on Auto. The test reads Fast. On the current bootstrap, Auto and Fast list the same available providers, so the two counts agree.
- On wide, Discard Changes wraps onto two lines inside the 320 px confirm. The two-column action row is the shared ConfirmGlass layout. The action stays named and usable. Phone stacks the two actions, and Discard Changes stays on one line.
- With a mouse, answer Copy, ratings, Regenerate and More stay at opacity 0 until hover. The hide lives on B2's answer wrapper.
- Local `next dev` painted a `SLOW:` answer only when the turn finished. A mid-answer Stop measurement did not land on the earlier head.
- Loading-chat bars were not captured on the earlier head.
- `MessageListGlass` accepts `followBottom` and voids it. Live pin uses `scrollPolicy` and `pinnedQuestionId`.
- Reduced motion and reduced transparency were not separately measured.

## Checks

- Worktree `/tmp/review-b1-529` at detached `b3a5cbed7e121a556a8923cb9f3d2461e705d83c`. Diff against prior head `a9e0de62d30f86af84ddebf45eec26e770924ae5`: 1 file, +19/−2. Diff against base `cd78ab74df48df1b1e65ffd656197e56f213b3cd`: 5 files.
- Playwright, keys unset: `pnpm exec playwright test tests/e2e/message-list-glass.spec.ts -g "Regenerate With lists tiers and providers without a runtime error"`. Result: 1 passed.
- Playwright, `DEEPSEEK_API_KEY` set: the same command. Result: 1 passed.
- Bootstrap on the keys-unset API listed only Fake as available on Auto, Fast, Smart and Pro. Bootstrap with `DEEPSEEK_API_KEY` set listed DeepSeek and Fake as available on those four tiers.
- Earlier live screenshots remain under `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/B1/`.

## Workspace

Review only. Product files unchanged. Local review servers left running: API tmux `b1-api` on 8000, web tmux `b1-web` on 3000.
