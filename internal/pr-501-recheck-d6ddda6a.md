---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 501 recheck (`d6ddda6a`)

Verdict: **revise**

Head: `d6ddda6a869ce9c312a971f80dc8be4a7f4834f7`
Base: `main` `d5ed973ea0254642960e86e64670ef78c4b62642`
Last review: `fed2e7efc45404e2a0d97c7e75aaf8ee77c9e5d2`
Pull request: https://github.com/zhuocun/agent/pull/501
This recheck covers `d6ddda6` and the rebase onto `d5ed973`. No code was changed. No GitHub comment was posted.

Lab: production `next start` of this head on `http://localhost:3000`, main on `http://localhost:3021`, fake-provider API, Chromium. Phone checks used 390×844. First paint held `/api/bootstrap`.

CI on `d6ddda6`: `api`, `web-e2e`, and `web-coverage` passed.

## Merge blocker

F1 [Blocker] An expired session still paints the previous account draft and name — `web/src/lib/preboot-boot.ts` boot fill; `web/src/lib/preboot-hints.ts` `writePrebootSession`
  Trigger: Sign in, type a draft, expire or drop `sid` while `olune.draftOwner` remains, reload, and hold `/api/bootstrap`.
  Contract: After an expired session, the previous person's draft and account name must never show at any moment. A stale owner cookie must not outlive the session cookie in a way that shows the wrong draft.
  Consequence: First paint shows the previous account draft and `Got an idea, <name>?`. After bootstrap the composer is empty and the greeting is `Got an idea?`.
  Evidence: Two probes. (1) Delete only `sid`, keep `olune.draftOwner=account:03ec6d5b-…`. First paint value `expired session draft`, greeting `Got an idea, pr501-exp-1798359767638?`. After ready, value empty, greeting `Got an idea?`, owner `guest:c7e55f48-…`. (2) Keep `sid`, set that user's `sessions.expires_at` to `2000-01-01`. First paint value `db expired session draft`, greeting `Got an idea, pr501-dbexp-1798359892942?`. After ready, value empty and greeting `Got an idea?`. The boot script treats a matching owner cookie as proof of the current session. `sid` is HttpOnly, so the script cannot see that the session ended. `writePrebootSession` sets a browser-session cookie with no `Max-Age`. `sid` uses `max_age` of 30 days. The owner cookie can remain after `sid` is gone, and it can remain while a still-present `sid` is already expired on the server.
  Fix: First paint must not show a stored draft or account name unless the current session is still the same person. The owner cookie needs the same lifetime as `sid`, and an expired server session must not keep that proof. Clearing `sid` or expiring the session row must drop the first-paint draft and name before bootstrap returns.
  Verify: Hold bootstrap after `sid` removal, and again after the session row expires with `sid` still present. Assert the composer stays empty and the greeting stays `Got an idea?` on first paint and after ready.

## Cookie-clear fix from the last review

The last blocker is fixed. After `context.clearCookies()`, first paint and every held sample stayed empty, with greeting `Got an idea?`. The stored key `olune.prebootDraft` still held `cookie clear draft` until bootstrap. After ready the composer stayed empty and a new guest owner was bound.

A person's own draft still survived a held reload. Guest first paint and after ready both kept `own draft survives`. Signed-in first paint kept `signed in own draft` and `Got an idea, pr501-own-…?`.

## Other identity paths

These paths kept the previous draft and account name off first paint and off the ready composer.

- Sign-out through the account menu: after ready the composer was empty and the greeting was `Got an idea?`. A held reload stayed empty on first paint and after ready. The owner cookie became the new guest id.
- Account delete through Settings: after ready and on the next held reload the composer stayed empty and the greeting stayed `Got an idea?`.
- Switch from account A to account B: B's held first paint stayed empty, with greeting `Got an idea?`. After ready the greeting was B's name. A's draft did not appear.
- Later sign-in as A: after ready the composer restored `account A secret draft`. A held reload showed A's greeting on first paint. The composer stayed empty until ready, then restored A's draft. B's draft did not appear.
- A mismatched owner cookie `account:someone-else` kept the guest draft off first paint. After ready the same guest draft returned.

## Owner cookie

`olune.draftOwner` holds the draft owner id: `guest:<user id>` or `account:<user id>`. It does not hold the email, the password, or the `sid` value.

On this lab the cookie was script-readable, `path=/`, `SameSite=Lax`, `Secure=false`, and a browser-session cookie (`expires=-1`). `writePrebootSession` sets no `Secure`, `SameSite`, or `Max-Age`. The matching `sid` cookie was HttpOnly with a 30-day expiry.

The value identifies the current guest or account. It is not a session secret. The same id already lives in `localStorage.olune.draftOwner`. The cookie is the first-paint proof, and that proof can outlive the real session. See F1.

## Signed-in first frame

With a live session, a signed-in reload showed the account greeting and the owned draft before bootstrap. The same ownership test fails when the session has ended and the owner cookie remains. First paint then showed the previous name. After ready the name left.

The boot script writes `data-preboot-account`. The first welcome frame shows the name through `data-preboot-name` and the greeting. The sidebar account control stays hidden until ready.

## Rebase: 504, 507, 510, 512

`chat-thread.tsx` and `composer-area.tsx` kept the main behaviour of those four pull requests.

- 504: `useDeferredOverlayMount` and `holdForPointer` remain on dialog, drawer, menu, and popover. Those overlay files match main. Chat menu first press opened Temporary chat on head and main.
- 507: guest picker showed `Sign in to search the web.` and `Sign in to use Deep Research.` on head and main. A new signed-in account showed Web search Off on both. `web-search-default.ts` matches main.
- 510: `shouldShowUngroundedMarker` matches main. Head and main both hid `Answered without live sources` on a send with Web search Off.
- 512: `budgetHalted` handling remains in `chat-thread.tsx`. Temporary draft persistence still uses memory, gated on ready.

`composer-area.tsx` adds the first-load Auto fallback and disables the picker until ready. That change does not drop the main picker props.

## First-load size

`pnpm check:bundle` on production builds:

- Head `d6ddda6`: JS 371.1 KB gzip / 320.3 KB brotli, CSS 26.2 KB gzip.
- Main `d5ed973`: JS 368.3 KB gzip / 318.4 KB brotli, CSS 26.1 KB gzip.

The author reported 371.7 KB gzip. This lab measured 371.1 KB gzip. Both heads pass the 430 KB gzip gate. Deferred overlay markers stayed absent from first-load scripts. Size is not a blocker on this recheck.

## Could not verify

- iPhone Safari.
- A screen reader.
- Production `Secure` cookies. The lab sets `COOKIE_SECURE=false`.

## Checks

- Production builds of head and main exited 0.
- `pnpm check:bundle` passed on both builds, with the sizes above.
- Browser probes listed in this report. No repository files were edited.
