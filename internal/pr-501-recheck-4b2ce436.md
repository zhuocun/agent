---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 501 recheck (`4b2ce436`)

Verdict: **accept**

Head reviewed: `4b2ce436908b04f1ded92e9293a247876768dcb9`
Stacked on: PR 505 `47e9a14f3d72233ee59769bf73e46fee2687955f`
That 505 head sits on `main` `616a60cc`
Last review: `3d991d2e752340aebea22267f7d21a9af6a056bc`
Pull request: https://github.com/zhuocun/agent/pull/501
This recheck covers the F1 hold release, the rebase onto `47e9a14f`, and a quick repeat of the earlier privacy and typing checks. No code was changed. No GitHub comment was posted.

Lab: production `next start` of this head on `http://localhost:3000`, fake-provider API, Chromium. Phone checks used 390×844. The conversation-switch check used 1280×800. First paint held `/api/bootstrap` unless the probe needed a failed bootstrap.

During this recheck the branch moved to `cf2717e6c8ce1021c834d096040ab7e05b23e94e` on `main` `a3c66068`, after PR 505 squash-merged. `git diff 4b2ce436 cf2717e6` is empty. Both commits share tree `f7a775017136779db6b6ac3a0ccebdb4df57268f`. This report still names `4b2ce436` as the reviewed head.

CI on `4b2ce436` was cancelled after that later push. CI on `cf2717e6` was still running at report time. Required checks `api`, `web-e2e`, and `web-coverage` had not finished.

## Last blocker

F1 from `3d991d2e` is fixed. An early send of `typed first` posted that text, restored `saved account draft`, set `data-app-ready`, cleared `data-ap`, and a later Open sidebar tap opened Navigation.

The early send now calls the handover release. Leaving welcome also releases the hold. Restore now ticks a counter so the handover effect runs after the draft lands.

## Hold outcomes

Each outcome below set `data-app-ready` and cleared `data-ap`. Where the chat stayed on `/`, Open sidebar opened Navigation.

- Saved draft placed: held composer empty. After ready the composer restored `saved account draft`.
- No draft: held composer empty. After ready the composer stayed empty and the named greeting appeared.
- Early send: user message `typed first`, composer `saved account draft`, ready true.
- Owner mismatch after `sid` drop: held paint kept the saved draft and name off the accessibility tree. After ready the composer kept `typed first`.
- Failed bootstrap after typing `typed first`: `Try again` appeared, ready true, saved draft stayed in storage. Retry restored `saved account draft\ntyped first`.
- Bootstrap held 3 seconds with no answer: hold stayed, composer empty, greeting empty, accessibility tree without the name or the draft. After release the saved draft returned.
- Draft deleted while held: storage and IndexedDB cleared, then bootstrap released. Ready true, composer empty, saved draft gone.
- Two tabs, both typed: both tabs reached ready. Tab 1 kept `saved account draft\nalpha`. Tab 2 kept `saved account draft\nbeta`. Storage kept beta.
- Conversation switch: held reload kept `saved account draft` in storage and the composer empty. After ready the saved draft appeared. Opening `first chat` kept ready true.
- Leaving the chat: `/status` had no composer, ready true, `data-ap` clear. Back restored `saved account draft`.

No missed hold exit turned up on those paths.

## Range-diff and rebase

`git range-diff 87d9cfb3..3d991d2e 47e9a14f..4b2ce436` keeps the earlier first-load commits. The rebase restores `requireSearchRanForUngrounded={glass}` on the compare pane and restores `sourcesSearched`. New commits after that rebase are the F1 release, the compare-pane conflict cleanup, and the conversation-switch test wait.

`git diff 47e9a14f 4b2ce436` touches only the 19 first-load files. `requireSearchRanForUngrounded` appears at the same 18 sites on `47e9a14f` and on `4b2ce436`. Head has no conflict markers.

## Privacy and typing

Live session hold: composer empty, greeting empty, accessibility tree without `live hide draft` or the account name. After ready the draft and named greeting returned.

Delete only `sid`: held paint stayed empty. After ready the visit was a guest, composer empty, greeting `Got an idea?`.

Expired session row (`updated=1`): held paint stayed empty. After ready the visit was a guest, composer empty.

Combine: after ready the composer was `saved account draft\ntyped first`, caret 25. Typing `!` inserted at that caret. Ctrl+Z removed `!`.

IME: composition of `にほん` stayed in the composer while bootstrap released. After insert, the composer was `saved account draft\nにほん`.

Reload twice after combine: both reloads restored `saved account draft\ntyped first`.

Flag on: typed `typed before the frame`, caret 6–12, focus, and the queued sidebar tap survived the permanent frame. After ready the Chats dialog opened and the typed text stayed.

## First-load size

`pnpm check:bundle` on the production build of `4b2ce436`: JS 375.5 KB gzip / 324.4 KB brotli, CSS 26.2 KB gzip. The gate passed. That matches the author's 375.5 KB gzip. The accepted 505 number 370.8 KB gzip was not remeasured in this lab.

## Could not verify

- iPhone Safari.
- A screen reader.
- Production `Secure` cookies. The lab sets `COOKIE_SECURE=false`.
- Required CI checks on `4b2ce436`. That run was cancelled. The later run on `cf2717e6` was still in progress.
- PR 505 first-load size 370.8 KB gzip. This lab measured only the 501 head.

## Checks

- Production build of `4b2ce436` exited 0.
- `pnpm check:bundle` passed, with the sizes above.
- Browser probes listed in this report. No repository files were edited.

Findings: no confirmed defects in reviewed scope
Stories: none given
Pre-existing: two tabs that both type still last-write-wins in storage. Both holds released.
Workspace: unchanged
Pending checks: required CI on the current branch head
