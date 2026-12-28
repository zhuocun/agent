---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 501 first-load recheck (`fed2e7ef`)

Verdict: **revise**

Head: `fed2e7efc45404e2a0d97c7e75aaf8ee77c9e5d2`
Base: `main` `8033487e129f23445b57e9329b372c624b260f8a`
Last accepted review: `eb735934` on `cursor/mobile-lcp-a332`. The rebased equivalent of that head is `5afcb2e`.
Pull request: https://github.com/zhuocun/agent/pull/501
This recheck covers only the five commits after `5afcb2e`. No code was changed. No GitHub comment was posted.

Lab: production `next start` of this head, fake-provider API, Chromium. Phone checks used 390×844. Auth UI used `http://localhost:3000` so the API origin check matched the lab allowlist.

## Merge blockers

F1 [Blocker] Cookie clear still paints the previous guest draft on first paint — `web/src/lib/preboot-boot.ts` boot fill; `web/src/lib/preboot-draft.ts` restore guard
  Trigger: Type a new-chat draft, clear cookies, reload, and hold `/api/bootstrap`.
  Contract: After cookie clear, the previous user's draft text must never return.
  Consequence: The welcome composer shows the previous guest draft until bootstrap returns. On this lab that window is the held first paint. After ready the composer is empty and the owner is a new guest.
  Evidence: First paint value `cookie clear draft`, owner still `guest:970fdcd5-…`. After ready value empty, owner `guest:a2366500-…`. The boot script writes `localStorage.olune.prebootDraft` into the composer with no owner check. The later restore guard does not run until bootstrap binds the new owner.
  Fix: Do not paint a stored preboot draft on first paint unless the boot script can prove the current owner still matches. Cookie clear cannot be seen from script because `sid` is HttpOnly, so first paint must not show a stored draft after the last visit ended without a matching owner proof, or the draft key must be dropped by a path that cookie clear still hits.
  Verify: Hold bootstrap after cookie clear. Assert the composer stays empty on first paint and after ready.

F2 [Major] First-load JS grew after the last accepted head — `pnpm check:bundle` on production builds
  Trigger: Compare first-load JS of `/` on `5afcb2e`, this head, and `main`.
  Contract: This recheck asked that first-load size has not grown.
  Consequence: The home first load is larger than the last accepted equivalent.
  Evidence: `5afcb2e` first-load JS 368.3 KB gzip / 318.4 KB brotli, CSS 26.2 KB gzip. Head 369.3 KB gzip / 319.0 KB brotli, CSS 26.2 KB gzip. Main 366.5 KB gzip / 317.0 KB brotli, CSS 26.1 KB gzip. Head is 1.0 KB gzip above `5afcb2e` and 2.8 KB gzip above main. Both heads still pass the 430 KB gzip gate. Deferred overlay markers stayed absent from first-load scripts.
  Fix: Bring first-load JS gzip and brotli back to the `5afcb2e` numbers, or record an accepted growth with the same measure.
  Verify: Rebuild `5afcb2e` and this head. Assert head gzip and brotli are not above `5afcb2e`.

## Draft ownership after ready

These paths kept the previous text off the ready composer. A person's own draft still survived a held reload.

- Own draft reload: first paint and after ready both kept `own draft survives`, with matching guest owner on `olune.prebootDraftOwner`.
- Sign-out through the account menu: after ready the composer was empty, the preboot key was gone, and the account button read Guest. A held reload stayed empty on first paint and after ready.
- Account delete through Settings: after ready and on the next held reload the composer stayed empty.
- Chat delete: the open chat draft left with the chat. Reload stayed empty.
- New-chat draft delete: confirm cleared the composer and the preboot key. Reload stayed empty on first paint and after ready.
- Temporary chat: typed text stayed off `olune.prebootDraft`. Reload first paint and after ready were empty. The temporary banner stayed.
- Later sign-in through the account dialog: after ready the composer showed the account draft `account draft stays`, not the guest text typed after sign-out. A later held reload restored that account draft after ready.
- Upgrade in place: after ready the same person's draft stayed. A second reload restored it after ready.

Cookie clear is the remaining identity hole. After ready the previous draft is gone. First paint still shows it.

## Early taps

- Open sidebar before ready set `data-preboot-wait=sidebar` and `Open sidebar waiting`.
- With overlay scripts delayed 1.8 s, ready arrived while Navigation was still absent. The wait attribute and status line stayed. After Navigation appeared, the wait cleared.
- Idle preload was blocked. A held load with no tap fetched no extra chunks in 2.5 s. An Open sidebar tap then fetched `11wtle7n3ou_6.js`, the chunk that contains `drawer-content`, before ready. The same tap also fetched the Settings chunk `0kdgaov0tu4k.js`.
- Two early Open sidebar taps queued `sidebar` twice and opened one Navigation dialog.
- Connect your API key and Search and commands each opened once. The wait cleared. No tap dropped.

## Reload delay in `9cfa43a` / `874a876`

`874a876` changes only `holdLoad` in `web/tests/e2e/preboot-shell.spec.ts`. After release, later chunk requests continue at once. A held first paint with the same 8 s chunk race, then a reload, reached ready in 166 ms. The 8 s wait did not repeat.

## Search history test change

This is a test-order issue. It is not a new user-visible change from this pull request.

On `9cfa43a`, shard 4 failed `preboot-shell.spec.ts` “sidebar search and Advanced search tapped before ready still work once the app is ready” because Search history hid the sidebar searchbox from the accessibility tree. The last commit closes that dialog, then reads the kept query.

On this head, Advanced search opens Search history. The search field stays in the layout, with value `kept search`, and sits under `aria-hidden`. Playwright's searchbox role count is 0 until the dialog closes. After Escape, the field value is still `kept search`. Main `8033487` also opens Search history from Advanced search and keeps the search field in the layout. Users already get that dialog. The test now matches that dialog.

## API failure on `9cfa43a`

This pull request cannot cause `tests/test_approval_settlement.py::test_bypass_claim_locks_race_defers_loser_to_live_winner`.

The pull request changes no `api/` files against `main` `8033487`. The CI log for job `api` on `9cfa43a` shows one failure: `AssertionError: loser did not defer to the live winner`. Both racers returned `status='succeeded'` with the same event id and title. `exec_count` still asserted 1 before that line. That is the known race flake, not a frontend change.

## Rebase

`1eb41ad` (PR 503), `e4cf4be` (PR 502), and `8033487` (PR 506 / current main) are ancestors of this head.

- Chat menu first press opened the menu and showed Temporary chat.
- Guest model picker showed `Sign in to search the web.` and `Sign in to use Deep Research.`
- `useDeferredOverlayMount` and `holdForPointer` are present on dialog, drawer, menu, and popover.

First-load size did grow. See F2.

## Could not verify

- Required CI on `fed2e7e` was still queued or in progress: `api`, `web-e2e`, `web-coverage`, and the shard jobs.
- iPhone Safari.
- A screen reader.

## Checks

- Production builds of head, main, and `5afcb2e` exited 0.
- `pnpm check:bundle` passed on all three builds, with the sizes above.
- Browser probes listed in this report. No repository files were edited.
