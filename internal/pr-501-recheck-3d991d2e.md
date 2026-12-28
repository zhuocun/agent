---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 501 recheck (`3d991d2e`)

Verdict: **revise**

Head: `3d991d2e752340aebea22267f7d21a9af6a056bc`
Stacked on: PR 505 `87d9cfb3`
Last accept: `0bc0a0e67578febd1a237dd4736048331ac71c50`
Pull request: https://github.com/zhuocun/agent/pull/501
This recheck covers only the work after `0bc0a0e6`, excluding PR 505's own changes. No code was changed. No GitHub comment was posted.

Lab: production `next start` of this head on `http://localhost:3000`, fake-provider API, Chromium. Phone checks used 390×844. First paint held `/api/bootstrap` unless the probe needed a failed bootstrap.

CI on `3d991d2e` at report time: Vercel preview and Vercel Preview Comments passed. No GitHub Actions run exists for this SHA. Required checks `api`, `web-e2e`, and `web-coverage` have not reported. The pull request mergeable state is `dirty` against `main`.

## Scope

New 501 commits after 505 `87d9cfb3`:

- `d926720` Hide account name and draft until bootstrap confirms the session
- `738d3f3` Keep the saved draft and reveal it with the greeting
- `9b272e4` Keep compare temporary state from the first welcome paint
- `3d991d2` Keep early typing, focus, and taps across the flagged frame switch

`git diff d926720..3d991d2e` touches `chat-thread.tsx`, `composer-area.tsx`, `composer.tsx`, `preboot-boot.ts`, `preboot-draft.ts`, `preboot-hints.ts`, and `preboot-shell.spec.ts`.

The rebase of the accepted hide onto 505 dropped `sourcesSearched` in `chat-thread.tsx`. Head has no `requireSearchRanForUngrounded` prop. That matches the missing PR 510 and 513 on this base. Head has no conflict markers. The compare pane keeps `isTemporary={isTemporary || (!appReady && prebootTemporary)}`.

## Findings

Findings: 1

F1 [Blocker] Sending early typed text leaves the account hold in place — `web/src/components/chat/composer.tsx:832-845`, `composer.tsx:1239-1283`, `chat-thread.tsx:1135-1138`, `chat-thread.tsx:5168-5177`, `chat-thread.tsx:5326`, `chat-thread.tsx:5705`
  Trigger: Sign in, save `saved account draft`, hold bootstrap, reload, type `typed first`, then click Send as soon as Send enables and the composer still shows `typed first`.
  Contract: The pull request says that if the early text was already sent, the saved draft returns to the empty composer. The hold must still release so later taps run. `waitForBootstrap` waits for `html[data-app-ready]`.
  Consequence: The user message is `typed first`. The composer restores `saved account draft`. For more than 2.5 seconds `data-app-ready` stays unset and `data-ap` stays set. The greeting is gone. Send stays enabled. A later Open sidebar tap sets `data-preboot-wait=sidebar` and opens neither Navigation nor Chats. A reload recovers: ready is true, the greeting returns, and the composer shows `saved account draft`.
  Evidence: `ChatThread.appReady` is `Boolean(bootstrap && account && preferences && usage)`. That flag enables Send before the hold releases. Early send restores the saved draft and then leaves the welcome surface, because `showWelcome` becomes false once a message exists. The handover effect releases the hold only when the restored key matches, the composer is not composing, and the current value includes the saved draft. After the send, that release does not run. The ready effect then returns while `holdAccountDraft` is true, so `markAppReady()` never runs. The e2e test `sending early typed text restores the saved account draft` asserts the sent text and the restored draft. It does not wait for `data-app-ready`. Send after a completed combine worked: the combined text was sent, ready became true, and the composer cleared.
  Fix: Release the account draft hold after an early send restores the saved draft, including after the welcome composer unmounts. Keep Send disabled until that hold has released, or release the hold from the send path when the saved draft returns.
  Verify: After the early-send path above, `html[data-app-ready]` is set, Open sidebar opens, and the restored saved draft stays in the composer.

## Typed text before the account draft appears

Held first paint kept the composer empty. The accessibility tree did not contain `saved account draft`.

- Combine: after ready the composer was `saved account draft\ntyped first`. The caret moved from 5 to 25. Typing `!` inserted at that caret.
- Undo: the first Ctrl+Z removed `!`. The second Ctrl+Z did not split the combine.
- IME: composition of `にほん` stayed in the composer while bootstrap released. After insert, the composer was `saved account draft\nにほん`, with the caret at the end.
- Owner mismatch after `sid` drop: held paint stayed empty. After ready the composer kept only `typed first`. The saved draft stayed in the account fallback store.
- Failed bootstrap after typing `typed first`: the error page showed neither the saved draft nor the typed text. Storage kept `saved account draft`. Retry restored `saved account draft\ntyped first`.
- Reload twice after combine: both reloads restored `saved account draft\ntyped first`. No duplicate appeared.
- Two tabs, only tab 1 typed: tab 2 held empty, then restored `saved account draft\ntab one typed`. No duplicate appeared.
- Two tabs, both typed: tab 1 showed `saved account draft\nalpha`. Tab 2 showed `saved account draft\nbeta`. Storage kept alpha. Reloading tab 2 restored alpha. The later write won. The saved draft was not lost.

## Flag on, permanent frame

Guest visit, `?glass=1`, scripts held, then released. Before the frame, the composer held `typed before the frame`, caret 6–12, focus, and `data-preboot-wait=sidebar`. After `[data-shell-main]` mounted, the same text, caret, focus, and wait remained. After ready, the Chats dialog opened, the wait cleared, and the typed text stayed. Focus left the composer because Chats took it.

Production chunk URLs are hashed, so the lab hold of `app-shell-glass` did not keep the glass chunk off. `[data-testid=app-shell-glass]` was already present when the frame mounted. That hold gap did not drop the typed text, the caret, the focus, or the queued tap.

## Old name and draft before bootstrap

Live session hold: composer empty, greeting empty, `data-ap` set. The accessibility tree had no draft and no name. After ready the composer restored `live hide draft` and the named greeting.

Delete only `sid`: held paint stayed empty. After ready the visit was a guest, composer empty, greeting `Got an idea?`.

Expired session row: held paint stayed empty. After ready the visit was a guest, composer empty, greeting `Got an idea?`.

## First-load size

`pnpm check:bundle` on the production build of `3d991d2e`: JS 373.9 KB gzip / 322.7 KB brotli, CSS 26.2 KB gzip. The gate passed. The author reported 374.4 KB gzip.

## Could not verify

- iPhone Safari.
- A screen reader.
- Production `Secure` cookies. The lab sets `COOKIE_SECURE=false`.
- Required CI checks `api`, `web-e2e`, and `web-coverage`. No Actions run exists for this SHA.
- The glass-chunk hold in the author's flag-on test, because production chunk URLs do not contain `app-shell-glass`.

## Checks

- Production build of head exited 0.
- `pnpm check:bundle` passed, with the sizes above.
- Browser probes listed in this report. No repository files were edited.

Stories: none given
Pre-existing: none in this scope
Test gaps: the early-send e2e test does not assert `data-app-ready` or a later tap. The flag-on test holds chunk URLs that contain `app-shell-glass`, which this production build does not use.
Workspace: unchanged
Pending checks: required CI on `3d991d2e`
