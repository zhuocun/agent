---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 501 recheck (`0bc0a0e6`)

Verdict: **accept**

Head: `0bc0a0e67578febd1a237dd4736048331ac71c50`
Base: `main` `616a60cc2bdc0f965e8aa870d588d907ab423e05`
Last review: `d6ddda6a869ce9c312a971f80dc8be4a7f4834f7`
Pull request: https://github.com/zhuocun/agent/pull/501
This recheck covers `0bc0a0e` and the rebase onto `616a60cc`. No code was changed. No GitHub comment was posted.

The later commit that keeps text typed before the account draft appears is not on this head. This report does not review that commit.

Lab: production `next start` of this head on `http://localhost:3000`, main `616a60cc` on `http://localhost:3021`, fake-provider API, Chromium. Phone checks used 390×844. First paint held `/api/bootstrap` unless the probe needed a failed bootstrap.

CI on `0bc0a0e6` at report time: `changes` and Vercel Preview Comments passed. `api`, the four `web-e2e` shards, and the four `web-coverage` shards were still running. Required checks `web-e2e` and `web-coverage` had not reported yet.

## Last blocker

F1 from `d6ddda6a` is fixed under the coordinator decision. Accounts show no name and no draft text until bootstrap confirms the session. The greeting and composer keep their reserved size. Guests still get the instant draft. The guest owner cookie expires about 300 seconds before `sid`.

The boot script still writes the stored account name and draft into the greeting and composer for one synchronous measure, then clears them. A setter trap recorded those writes. Painted samples, `innerHTML`, a MutationObserver, animation-frame samples, the Chromium accessibility tree, and a held screenshot did not contain the name or the draft.

## Two probes from the last review

Both probes kept the previous account name and draft off first paint, off the held accessibility tree, and off the ready page.

1. Delete only `sid`, keep `olune.draftOwner=account:43cb6111-…`. Held first paint: composer empty, greeting empty, `data-ap` set. After ready: composer empty, greeting `Got an idea?`, owner `guest:96195f8b-…`. Accessibility hits after ready: none.
2. Keep `sid`, set that user's `sessions.expires_at` to `2000-01-01` (`updated=1`). Held first paint: composer empty, greeting empty. After ready: composer empty, greeting `Got an idea?`, owner `guest:62db4f5e-…`. Accessibility hits after ready: none.

## Slow bootstrap, failed bootstrap, account switch

- Live session, bootstrap held 4 seconds: composer empty, greeting empty, greeting height 80 px, `--gh` `80px`, `--dh` `44px`. Accessibility hits: none. After ready the composer restored `slow bootstrap secret draft` and the named greeting.
- Live session, `/api/bootstrap` aborted: `Try again` appeared, `data-ap` cleared, composer and greeting unmounted. Name and draft stayed out of the page text and the accessibility tree.
- Switch from account A to account B: B's held first paint stayed empty of A's name and draft, with greeting `Got an idea?`. After ready the greeting was B's name. B then saved `account B own draft`. Later sign-in as A restored `account A secret draft`. A's held reload reserved the greeting and kept A's draft out until ready, then restored it.

## DOM and accessibility tree

On a live signed-in hold, 12 samples found composer value empty, greeting empty, `innerHTML` without the draft or the name, and a Chromium accessibility tree without the draft or the name. A MutationObserver and animation-frame scan recorded no hit. The held screenshot showed an empty greeting slot, an empty composer, and `6 tokens in`. After ready the same visit restored `measure secret draft xyz` and `Got an idea, pr501-meas-…?`.

The token line shows a length derived from the hidden draft. It does not show the draft text.

Cookie clear still kept `cookie clear guest draft` off first paint and off the accessibility tree. After ready the composer stayed empty.

## Guest draft and marker lifetime

A guest held reload painted `guest instant draft` on first paint and kept it after ready. The accessibility tree contained that guest draft, which matches the instant-draft rule.

Guest `olune.draftOwner` expired at `1800955381.23`. `sid` expired at `1800955681.12`. The owner cookie ended 299.88 seconds before `sid`. The cookie stayed script-readable, `path=/`, `SameSite=Lax`, `Secure=false` in this lab.

## Drafts

Nobody's live draft was lost on the paths above.

- Guest draft survived a held reload.
- A live account draft stayed in storage during the reserved first frame and returned after bootstrap.
- Account B did not receive account A's draft. A later sign-in as A restored A's draft from IndexedDB.
- Text typed while the account draft was still hidden stayed in the composer after ready (`typed first`). `olune.prebootDraft` still held `saved account draft`. This head keeps the typed text in place of the saved draft on screen. The later append commit is out of scope.

After `sid` deletion or an expired session row, the previous account draft did not return for the new guest. That matches the ended session.

## Rebase

`git diff d6ddda6 e6e6f3b -- web` is empty. `e6e6f3b` is the parent of `0bc0a0e`. The rebase onto `616a60cc` kept the last reviewed web tree.

`git diff d5ed973 616a60cc -- web` is empty. Main gained PR 513 API files only. `git diff 616a60cc 0bc0a0e -- api` is empty.

The only new product commit is `0bc0a0e`: `chat-thread.tsx`, `composer.tsx`, `welcome-screen.tsx`, `preboot-boot.ts`, `preboot-hints.ts`, and `preboot-shell.spec.ts`.

Main guest first paint still showed `main guest draft`. Head guest first paint still showed `guest instant draft`.

## First-load size

`pnpm check:bundle` on production builds:

- Head `0bc0a0e`: JS 371.1 KB gzip / 320.4 KB brotli, CSS 26.2 KB gzip.
- Main `616a60cc`: JS 368.3 KB gzip / 318.4 KB brotli, CSS 26.1 KB gzip.

Both heads pass the 430 KB gzip gate. Size is not a blocker on this recheck.

## Could not verify

- iPhone Safari.
- A screen reader.
- Production `Secure` cookies. The lab sets `COOKIE_SECURE=false`.
- Required CI checks `api`, `web-e2e`, and `web-coverage`. They were still running.
- The later commit that places typed text after the saved draft.

## Checks

- Production builds of head and main exited 0.
- `pnpm check:bundle` passed on both builds, with the sizes above.
- Browser probes listed in this report. No repository files were edited.
