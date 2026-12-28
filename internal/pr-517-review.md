---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 517 review (`8b7c947`)

Verdict: **revise**

Head checked: `8b7c947245b9a6f3735b7bdee7b2d816523b829e`
Base: `main` `4cb9e23b59af27981e2eb4da3f2df0cfb85ab450`
Pull request: https://github.com/zhuocun/agent/pull/517
Merge: **blocked** by F1. F2 is a second merge blocker.

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The same-account race is fixed. If a person types before a saved account draft appears, a press that starts on that typed text and finishes after the draft joins it sends only the typed text. The saved draft stays in the composer. That path held in Chromium and WebKit, for click and Enter, with bootstrap held and with bootstrap delayed.

The required identity rule fails. After an expired session, first paint still hides the previous account draft. If the guest then types before bootstrap finishes, the composer joins the previous account draft to the typed text. Enter then sends that joined text. Main `4cb9e23b` keeps only the typed text on the same path.

## Findings

F1 [Blocker] Expired or mismatched owner can show and send the previous account draft — `web/src/components/chat/composer.tsx:191-217`, `web/src/components/chat/composer.tsx:1184-1186`
  Trigger: Sign in, save `expired session draft`, drop `sid` or expire the session row, hold `/api/bootstrap`, reload, type `guest typed`, then release bootstrap. After ready, the composer value is `expired session draft\nguest typed`. Enter posts that same string.
  Contract: The review asked that an expired or switched account must not show or send another person's draft. Existing test `a mismatched owner keeps only the text typed before ready` requires the composer to stay `typed first` and requires `saved account draft` to stay off the page.
  Consequence: A guest can see and send the previous account's saved draft after the session ends, if the guest typed during the bootstrap hold. First paint without typing still hides the draft. Sign-out then sign-in as a second account, with no typing during the hold, also kept the first account draft off the page.
  Evidence: Production `next start` of head `8b7c947` on Chromium and WebKit. Sid-drop and database-expiry both leaked when the guest typed. The same probes on main `4cb9e23b` left `guest typed` and posted `guest typed`. Local Playwright on head failed `preboot-shell.spec.ts:1519` in Chromium and WebKit: received composer value `saved account draft\ntyped first`, and `getByText('saved account draft')` count 2. CI `web-e2e-shard (3/4)` failed the same test, including retry 1, with the same combined value. Cause: combine now reads `savedDraftForCombine()`, which can keep a draft captured while the old owner cookie still matched. Main combine uses `opened.stored?.text || confirmedSavedDraft()`, and `confirmedSavedDraft()` returns `""` after `olune.draftOwnerChanged` is `1`.
  Fix: Join a saved draft only when the current owner still matches. Do not reuse a draft captured before bootstrap if the owner changed. Keep `confirmedSavedDraft()` as the owner gate, or clear `visitSavedDraft` when the owner changes.
  Verify: Repeat the mismatched-owner test in Chromium and WebKit. After ready, the composer must stay `typed first`. Enter must post only `typed first`.

F2 [Major] Releasing Send outside the button still sends — `web/src/components/chat/composer.tsx:146-153`, `web/src/components/chat/composer.tsx:2226-2228`
  Trigger: Focus a ready guest composer with `drag off text`, press the Send button, move the pointer above the button, then release.
  Contract: A button click completes only when press and release both land on the button. Main still uses `onClick={submit}` on Send.
  Consequence: The message `drag off text` is posted and the composer clears. A person who presses Send and then slides off to cancel still sends.
  Evidence: Chromium production probe on head posted `drag off text` and left the composer empty. The same probe on main posted nothing and left `drag off text`. The new document `pointerup` listener finishes the send whenever `liveSendGesture` is set. It does not check that the release target is the Send button. The Send button no longer has `onClick`.
  Fix: Finish a pointer send only when the release lands on `[data-testid="composer-send"]`. Keep the remount path for a release that still lands on Send.
  Verify: Press Send, move off the button, release. No message post. Composer text stays.

## Required checks

Same-account send race: met on head. Held click and Enter in Chromium sent `typed first` and left `saved account draft`. Playwright held and natural tests passed in Chromium and WebKit with `DRAFT_SEND_REPEATS=2`. A complete click while the field still showed `typed first` also sent `typed first` and restored the saved draft.

Guests and accounts without a saved draft: met. Click and Enter sent the visible text.

Slow bootstrap: met for the same-account race. After the combined text was on screen, Send posted the combined text.

Failed bootstrap: the previous draft stayed hidden during the failure. After Try again, the saved draft returned. No permanent account hold remained.

Expired or switched account: switched account without early typing stayed clean. Expired session without typing stayed clean. Expired session with typing failed. See F1.

Lost, duplicated, or held text: the same-account race did not lose or duplicate the saved draft. A pending Send during a held bootstrap completed after release. Guest Send after a slow reload posted once, then left the sent text in the composer. That leftover also happens on main, so it is pre-existing.

New tests on main: the held, natural, and Send-gate tests failed on main `4cb9e23b`. Guest Send and account Send without a saved draft passed on main.

Timing: held tests wait for a held bootstrap, then wait 400 ms after combine. Natural tests retry up to 20 reloads to catch the typed-only window. Those waits make the natural test depend on timing. The held path is controlled. The new tests do not cover the mismatched-owner send path.

## Stories

S1 same-account start text: met
S2 saved draft stays after that send: met
S3 guest and account Send without a saved draft: met
S4 slow bootstrap: met for the same-account race
S5 failed bootstrap: met for hide and restore
S6 expired or switched account: violated F1
S7 no lost, duplicated, or permanent hold: met for the race under review. Pre-existing leftover after a slow guest send.
S8 new tests fail on main: met for held, natural, and Send-gate
S9 new tests are not timing-dependent: natural retries and the 400 ms wait remain

## Pre-existing

Guest Send after a delayed bootstrap reload posts the typed text, then leaves that text in the composer. Seen on head and on main `4cb9e23b` in Chromium.

## Test gaps / suggestions

The new spec does not cover expired session, mismatched owner, failed bootstrap, or account switch.
`savedDraftForCombine()` ignores `olune.draftOwnerChanged`. That fallback is the upgrade path named in the comment, and it is also the path that can revive a foreign draft.

## Checks

- Read PR 517 diff at `8b7c947` against `4cb9e23b`.
- Production `next start` labs: head on `127.0.0.1:3017`, main on `127.0.0.1:3018`, fake API on `127.0.0.1:8001`.
- Chromium and WebKit probes for guest Send, account Send, held click and Enter, Send gate, failed bootstrap, expired session, and account switch.
- Playwright on head: `composer-send-draft.spec.ts` plus the mismatched-owner and early-send restore tests, Chromium and WebKit, `DRAFT_SEND_REPEATS=2`. 12 passed, 2 failed. Both failures were the mismatched-owner test.
- Playwright on main: `composer-send-draft.spec.ts`. Held, natural, and Send-gate failed. Guest and account-without-draft passed.
- CI at review time: `api` success. `web-e2e-shard (3/4)` failure on the mismatched-owner test. Other web shards were still running or not all reported.

## Workspace

Read only for the pull request branch. Temporary worktrees, local builds, and probe scripts stayed outside the branch. Pending: remaining CI shards were not all finished when this review closed.

---

# PR 517 recheck (`cc747ec`)

Verdict: **revise**

Head checked: `cc747ec65a868fdd9e826a9c90d9e6a469c47c1b`
Base: `main` `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`
Previous reviewed head: `8b7c947245b9a6f3735b7bdee7b2d816523b829e`
Pull request: https://github.com/zhuocun/agent/pull/517
Merge: **blocked** by F3. F4 is a second merge blocker.

This recheck is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

F1 is fixed. After a dropped `sid` or an expired session row, first paint hides the previous account draft. If the guest types during the bootstrap hold, the composer stays on the typed text after ready. Enter and click post only that typed text. The previous account draft is not shown, combined, or sent. Account switch with typing during the hold also kept the first account draft off the page.

F2 is fixed for pointer cancel. Mouse drag-off and touch drag-off leave the composer text and post nothing. A drag that returns to Send still sends. Chromium real touch drag produced `pointercancel` and did not send.

Two new defects remain. After the owner-change send, the typed text stays in the composer, and a second Enter sends it again. After a cancelled drag-off, the first Space on Send does nothing.

## Findings

F1 [Blocker] Expired or mismatched owner can show and send the previous account draft — **fixed** at `cc747ec`
  Previous trigger no longer leaks. Production probes on Chromium and WebKit: sid-drop and database-expiry, with and without typing, kept `expired session draft` off the page. Typed cases posted `guest typed`. Switch-account typing posted `account B typed`. Playwright `a mismatched owner keeps only the text typed before ready` and `an expired session row keeps only the text typed before ready` passed in Chromium and WebKit. Cause of the fix: combine and restore now require the current owner cookie and stored owner to match, and they drop `visitSavedDraft` when that owner changes.

F2 [Major] Releasing Send outside the button still sends — **fixed** at `cc747ec` for mouse and touch
  Production probes and the new Playwright tests passed in Chromium and WebKit. `pointerup` now finishes only when `elementFromPoint` is the Send button. `pointercancel` cancels the gesture.

F3 [Major] After an owner change, send leaves the typed text and a second Enter sends it again — `web/src/components/chat/composer.tsx:1501-1528`, `web/src/components/chat/composer.tsx:270-300`
  Trigger: Sign in, save `expired session draft`, drop `sid`, hold `/api/bootstrap`, reload, type `guest typed`, release bootstrap, then press Enter or click Send.
  Contract: A successful send clears the sent text. The same path on main `4cb9e23b` posted `guest typed` once and left the composer empty.
  Consequence: The message is sent, and `guest typed` stays in the composer and in `olune.prebootDraft`. A second Enter posts `guest typed` again.
  Evidence: Chromium and WebKit production probes. After ready, storage showed `draft: guest typed`, `owner` and `prebootOwner` equal to the new guest, and `data-preboot-typed` still set. After send, the field and storage still held `guest typed`. A follow-up Enter produced posts `["guest typed","guest typed"]`. Click left the same leftover. Cause: after the owner change, persist writes the typed text as the current owner's saved draft. Combine never runs, so `prebootCombinedRef` stays false. `submit()` then treats that typed text as `earlySaved` and restores it.
  Fix: Restore a saved draft after an early send only when that draft is the previous saved text, not the text just sent. Clear the composer when the sent text is the current field value.
  Verify: Repeat the expired-session typed path. After Enter or click, the composer must be empty. A second Enter must post nothing.

F4 [Major] The first Space after a cancelled Send does nothing — `web/src/components/chat/composer.tsx:174-205`
  Trigger: Ready guest composer with text, press Send, move off the button, release, focus Send, press Space.
  Contract: Keyboard activation of Send must send. Space with no prior cancel sent `space send` on this head.
  Consequence: The first Space after the cancel posts nothing and leaves the text. A second Space sends. A mouse click after the same cancel sends on the first click, because `pointerdown` clears `sendReleaseOutside`.
  Evidence: Chromium and WebKit. After drag-off, the click landed outside Send, so the Send click listener never cleared `sendReleaseOutside`. The next Space produced a Send click at `(0,0)`. The listener saw `sendReleaseOutside`, cleared the flag, and returned without `finish()`. Enter after the same cancel still sent, because Enter does not use that click listener.
  Fix: Ignore only the click that belongs to the cancelled pointer gesture. Clear `sendReleaseOutside` on the next key activation, or key the ignore to that pointer sequence.
  Verify: Drag off Send, then press Space once. The message must post.

## Required checks

Same-account send race: met. Held click and Enter in Chromium and WebKit sent `typed first` and left `saved account draft`. Playwright held and natural tests passed locally in Chromium and WebKit. Restore-and-send of the saved draft after reload posted `saved account draft` and cleared the composer.

Enter: met for guest send, same-account held send, and Enter after a cancelled drag-off.

Keyboard Space: met with no prior cancel. Failed after a cancelled drag-off. See F4.

Guests: met. Click and Enter posted `guest send` and cleared the composer.

Expired or switched account: the previous draft stayed hidden and was not sent. See F1 fixed. The typed text leftover is F3.

New tests fail on `8b7c9472`: met. The four tests named in the pull request body failed on `8b7c947` in Chromium and WebKit. Mouse and touch drag-off received posts `["drag off text"]`. Mismatched owner received composer value `saved account draft\ntyped first`. Expired session row showed `saved account draft` count 2.

New tests pass on `cc747ec`: met for those four tests, plus held, natural, Send-gate, guest, account-without-draft, and early-send restore. Local Playwright: 22 passed. The new identity tests do not assert that the composer clears after send, so they miss F3.

## Stories

S1 same-account start text: met
S2 saved draft stays after that send: met
S3 guest and account Send without a saved draft: met
S4 slow bootstrap: met for the same-account race
S5 failed bootstrap: not re-run on this head
S6 expired or switched account: F1 leak is fixed. F3 remains on the typed send path
S7 no lost, duplicated, or permanent hold: violated F3
S8 new tests fail on the previous head: met
S9 new tests are not timing-dependent: natural retries remain. Identity tests wait for bootstrap, then send

## Pre-existing

Guest Send after a delayed bootstrap reload can leave the sent text in the composer. First review saw that on head `8b7c947` and on main `4cb9e23b`. This recheck did not repeat that slow-reload leftover.

## Test gaps / suggestions

The mismatched-owner and expired-session tests check the first post. They do not check that the composer is empty after send.
The drag-off tests do not press Space after the cancel.
CI `web-coverage-shard (1/4)` failed `natural timing keeps the start text for click, touch, Enter and the shortcut`, including retry 1: `waitForSavedDraft` expected `saved account draft` and received `null`. The same test passed in the local Chromium and WebKit run. This recheck did not reproduce that CI failure.

## Checks

- Read the `a595de8` composer and test diff, and the `cc747ec` merge of main `d6a93344`.
- Production `next start` of head `cc747ec` on `127.0.0.1:3019`, fake API on `127.0.0.1:8001`.
- Chromium and WebKit probes for F1, F2, Space, Enter, guests, same-account hold, restore send, leftover, and duplicate send.
- Playwright on `8b7c947` with the new tests copied in: 8 failed. Playwright on `cc747ec`: 22 passed.
- CI at recheck close: `api` success, `web-e2e` success, `web-coverage` failure because shard 1/4 failed the natural timing test.

## Workspace

Read only for the pull request branch. Temporary worktrees, local builds, probe scripts, and a temporary copy of the new tests onto the `8b7c947` worktree stayed outside the branch. The copied tests were restored after the fail-on-old run. Overlay lab servers were left running.

---

# PR 517 recheck (`9fdbb09`)

Verdict: **revise**

Head checked: `9fdbb095366308a0ede2e2ac55fe8166e7e85c76`
Base: `main` `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`
Previous reviewed head: `cc747ec65a868fdd9e826a9c90d9e6a469c47c1b`
Pull request: https://github.com/zhuocun/agent/pull/517
Merge: **blocked** by F5. F6 is a second merge blocker. CI `web-coverage` is also red.

This recheck is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The design change holds on the main matrix. Native click, Enter, and Space stay. The saved draft joins only after a press ends or is cancelled. Send uses the current composer text. F1, F2, F3, and F4 are fixed.

Two new defects remain. A window blur during a held Send joins the saved draft, and the later release posts the combined text. A right click on Send during the typed-only window never joins the saved draft.

## Findings

F1 [Blocker] Expired or mismatched owner can show and send the previous account draft — **fixed** at `cc747ec`, still fixed at `9fdbb09`
  Production probes on Chromium and WebKit: sid-drop and database-expiry, with and without typing, kept `expired session draft` off the page. Typed cases posted `guest typed` once and cleared the composer. Playwright mismatched-owner and expired-session tests passed in Chromium and WebKit.

F2 [Major] Releasing Send outside the button still sends — **fixed** at `cc747ec`, still fixed at `9fdbb09`
  Mouse drag-off and synthetic touch drag-off posted nothing. Mouse drag-back sent. Playwright drag-off and drag-back tests passed in Chromium and WebKit.

F3 [Major] After an owner change, send leaves the typed text and a second Enter sends it again — **fixed** at `9fdbb09`
  Previous trigger no longer leaves the typed text. Production probes: expired-session Enter and click posted `guest typed` once and left the composer empty. A second Enter posted nothing. Account switch posted `account B typed` once and cleared. Playwright `a mismatched owner keeps only the text typed before ready`, `an expired session row keeps only the text typed before ready`, and `clicking Send after an owner change clears the typed text` passed in Chromium and WebKit. Cause of the fix: `submit()` restores a saved draft only when that draft is not the text just sent.

F4 [Major] The first Space after a cancelled Send does nothing — **fixed** at `9fdbb09`
  After mouse drag-off, the first Space posted `drag off text` and cleared the composer. Playwright `Space sends after a cancelled drag-off` passed in Chromium and WebKit.

F5 [Major] Window blur during a held Send joins the draft, then the release sends the combined text — `web/src/components/chat/composer.tsx:211-213`, `web/src/components/chat/composer.tsx:1500-1503`, `web/src/components/chat/composer.tsx:2278-2283`
  Trigger: Sign in, save `saved account draft`, hold `/api/bootstrap`, reload, type `typed first`, press Send, release bootstrap, fire `window` `blur` while the button is still down, then release on Send.
  Contract: The pull request requires that a press which starts on the typed text sends only that typed text, and that the saved draft stays in the composer. The saved draft must join only after the press ends or is cancelled.
  Consequence: The composer shows `saved account draft\ntyped first` while the button is still down. The release posts that combined string and clears the composer. The saved draft is sent, not kept.
  Evidence: Production `next start` of head `9fdbb09` on Chromium and WebKit. During the hold the field stayed `typed first`. After blur the field became `saved account draft\ntyped first`. After mouseup the posts were `["saved account draft\ntyped first"]` and the field was empty. Cause: the blur listener calls `releaseSendHolds()`, which joins at once. `submit()` then reads the current field value.
  Fix: On blur, cancel the press without joining until the pointer or key is released. Or keep the start text for the click that belongs to that press, and join only after that click is ignored.
  Verify: Hold Send, blur the window, release on Send. The post must be `typed first`. The composer must then show `saved account draft`.

F6 [Major] A right click on Send during the typed-only window never joins the saved draft — `web/src/components/chat/composer.tsx:157-174`
  Trigger: Same typed-only window. Right-click Send, then wait.
  Contract: The saved draft joins after a press ends or is cancelled. Send must become available after that join.
  Consequence: After ready, the composer stays `typed first`. `olune.prebootDraft` still holds `saved account draft`. Send stays `aria-disabled="true"`. A later left click or Enter sends `typed first` and then restores the saved draft, so the draft is not lost. Until that later action, the saved draft stays hidden.
  Evidence: Native Chromium right click left `typed first`, Send `aria-disabled` true, and storage `saved account draft`. A later left click restored `saved account draft`. Synthetic right `pointerdown`/`pointerup` on Chromium and WebKit left the same stuck field after 1.5 s. Enter then posted `typed first` and restored the saved draft. Cause: `pointerdown` sets `sendPointerHeld` for every button. `pointerup` on Send then sets `sendClickPending` and waits for a native click. A right click does not fire that click.
  Fix: Hold the join only for the primary button. Treat any other button as a cancelled press and join at once.
  Verify: Right-click Send during the typed-only window. After ready, the composer must show `saved account draft\ntyped first`, and Send must be available.

## Required checks

Same-account send by click and Enter: met. Held click and Enter in Chromium and WebKit sent `typed first` and left `saved account draft`. Playwright held tests passed in Chromium and WebKit with `DRAFT_SEND_REPEATS=2`.

Owner change: met. See F1 and F3.

Expired session: met. See F1 and F3.

Drag-off and drag-back by mouse: met. Drag-off posted nothing. Drag-back sent.

Drag-off and drag-back by touch: Playwright synthetic tests passed. A real Chromium CDP touch drag produced `pointercancel` as soon as the touch moved, including a drag that returned to Send. That path posted nothing and left the text. Join after that cancel still happened.

Keyboard: Enter and Space sent. Space after cancel sent. Enter held during combine sent `typed first` on keyup and restored the saved draft. Space held during combine did the same.

Guests: click and Enter posted `guest send` and cleared the composer.

Slow bootstrap: after the combined text was on screen, Send posted the combined text and cleared the composer.

Failed bootstrap: the previous draft stayed hidden during the failure. After retry, the saved draft returned.

Join after pointercancel: met when the cancel is not followed by a leftover mouseup. The field became the combined text and nothing posted. A leftover mouseup after a synthetic cancel then posted the combined text, because the cancel had already joined.

Join after unmount: leaving the chat during a held press restored `saved account draft` and dropped `typed first`. The same typed-text loss happened with no press, so that loss is pre-existing.

Join after disabled Send: an empty composer left Send `disabled`. A press on that disabled button did not stick the hold. After typing and ready, the draft joined.

Join after a key held down: met for Enter and Space.

Join after right click: failed. See F6.

Draft not lost after sending: met on the same-account held click. The first post was `typed first`. The composer then held `saved account draft`. A second Send posted `saved account draft` and cleared the composer.

New tests fail on `cc747ec`: met. The new natural-timing, Space-after-cancel, mismatched-owner clear, expired-session clear, and owner-change click-clear tests failed on `cc747ec` in Chromium and WebKit. Natural timing received the combined value. Space after cancel received 0 posts. The identity tests left `typed first` in the composer.

Natural timing deterministic: not met under CI coverage. Local Chromium and WebKit runs with `DRAFT_SEND_REPEATS=2` passed, including five serial repeats. Local `COVERAGE=1` with `DRAFT_SEND_REPEATS=2` and with the default 20 repeats passed. CI `web-coverage-shard (1/4)` failed `natural timing keeps the start text for click, touch, Enter and the shortcut`, including retry 1: expected `typed first`, received `saved account draft\ntyped first`. One earlier local WebKit run with parallel workers failed the same test with `route.continue: Route is already handled!`.

## Stories

S1 same-account start text: met on the held click and Enter path. Violated F5 when the window blurs during the hold
S2 saved draft stays after that send: met on the held path. Violated F5
S3 guest and account Send without a saved draft: met
S4 slow bootstrap: met
S5 failed bootstrap: met
S6 expired or switched account: met. F3 leftover is fixed
S7 no lost, duplicated, or permanent hold: violated F6. F5 sends the saved draft
S8 new tests fail on the previous head: met
S9 new tests are not timing-dependent: the 20-reload retry is gone. The 1500 ms delay still depends on typing and pressing before bootstrap returns. CI coverage missed that window

## Pre-existing

Leaving the chat before ready drops text typed during the bootstrap hold and restores only the saved draft. Seen with a held Send and with no press.
A real Chromium touch drag off Send fires `pointercancel`, so a drag back onto Send does not send. The Playwright touch drag-back test uses synthetic events.

## Test gaps / suggestions

The new tests do not cover window blur, right click, or pointercancel.
The natural timing test waits for Send `disabled === false`. During combine, Send stays enabled with `aria-disabled="true"`, so that wait does not prove the typed-only window is still open.
CI `web-e2e` succeeded. CI `web-coverage` failed because shard 1/4 failed the natural timing test.

## Checks

- Read the `9fdbb09` composer and test diff against `cc747ec`.
- Production `next start` of head `9fdbb09` on `127.0.0.1:3020`, fake API on `127.0.0.1:8002`.
- Chromium and WebKit probes for F1 to F4, the full send matrix, join-never cases, and draft restore after send.
- Playwright on head: send-draft suite, Chromium and WebKit, `DRAFT_SEND_REPEATS=2`, workers 1: 22 passed. Identity and failed-bootstrap tests: 12 passed.
- Playwright on `cc747ec` with the new tests copied in: 10 failed. The copied tests were restored.
- Natural timing repeats: 5 serial Chromium and WebKit runs passed. Local coverage natural timing passed with 2 repeats and with 20 repeats.
- CI at recheck close: `api` success, `web-e2e` success, `web-coverage` failure because shard 1/4 failed the natural timing test.

## Workspace

Read only for the pull request branch. Temporary worktrees, local builds, probe scripts, and a temporary copy of the new tests onto the `cc747ec` worktree stayed outside the branch. The copied tests were restored after the fail-on-old run. Overlay lab servers were left running.

---

# PR 517 recheck (`c6e71d1`)

Verdict: **revise**

Head checked: `c6e71d1d409b1bb7573e65ba80ed679062c220c0`
Base: `main` `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`
Previous reviewed head: `9fdbb095366308a0ede2e2ac55fe8166e7e85c76`
Pull request: https://github.com/zhuocun/agent/pull/517
Merge: **blocked** by F7.

This recheck is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

F5 and F6 are fixed. A window blur during a held Send keeps `typed first`. The later release posts `typed first` and restores `saved account draft`. A right click on Send joins the saved draft and leaves Send available. A lost release joins after a later `pointermove` with `buttons === 0` and posts nothing. F1 to F4 stay fixed.

One new defect remains. A Ctrl-click on Send during the typed-only window joins the saved draft while the button is down, then the click posts the combined text.

## Findings

F1 [Blocker] Expired or mismatched owner can show and send the previous account draft — **fixed** at `cc747ec`, still fixed at `c6e71d1`
  Production probes on Chromium and WebKit: sid-drop with typing kept `expired session draft` off the page. Enter posted `guest typed` once and cleared the composer. Database-expiry click posted `guest typed` once and cleared. Playwright mismatched-owner, expired-session, failed-bootstrap, and owner-change clear tests passed in Chromium and WebKit.

F2 [Major] Releasing Send outside the button still sends — **fixed** at `cc747ec`, still fixed at `c6e71d1`
  Mouse drag-off posted nothing and left `drag off text`. Playwright drag-off tests passed in Chromium and WebKit.

F3 [Major] After an owner change, send leaves the typed text and a second Enter sends it again — **fixed** at `9fdbb09`, still fixed at `c6e71d1`
  Expired-session Enter posted `guest typed` once. A second Enter posted nothing. Playwright owner-change clear passed in Chromium and WebKit.

F4 [Major] The first Space after a cancelled Send does nothing — **fixed** at `9fdbb09`, still fixed at `c6e71d1`
  After mouse drag-off, the first Space posted `drag off text` and cleared the composer. Playwright `Space sends after a cancelled drag-off` passed in Chromium and WebKit.

F5 [Major] Window blur during a held Send joins the draft, then the release sends the combined text — **fixed** at `c6e71d1`
  Production probes on Chromium and WebKit: during the hold the field stayed `typed first`. After a synthetic `window` `blur`, the field stayed `typed first`. After mouseup the post was `typed first` and the field became `saved account draft`. A second probe opened another page to blur the window for real. The field stayed `typed first` through blur and focus return. The release posted `typed first` and restored `saved account draft`. Playwright `window blur during a held Send still sends only the typed text` passed in Chromium and WebKit. Cause of the fix: the blur listener is gone, so the join stays held while `sendPointerHeld` is true.

F6 [Major] A right click on Send during the typed-only window never joins the saved draft — **fixed** at `c6e71d1`
  Native right click on Chromium and WebKit joined `saved account draft\ntyped first`, posted nothing, and left Send `disabled` false and `aria-disabled` false. Playwright `a right click on Send still joins the saved draft` passed in Chromium and WebKit. Cause of the fix: `isPrimarySendPress` ignores button 2, so the right click never sets `sendPointerHeld`.

F7 [Major] Ctrl-click on Send during the typed-only window sends the combined text — `web/src/components/chat/composer.tsx:138-142`, `web/src/components/chat/composer.tsx:173-198`
  Trigger: Sign in, save `saved account draft`, hold `/api/bootstrap`, reload, type `typed first`, hold Control, press Send, release bootstrap, then release Send.
  Contract: The pull request requires that a press which starts on the typed text sends only that typed text, and that the saved draft stays in the composer. This recheck treats wrong or lost text as blocking.
  Consequence: While Control and the button are still down, the composer becomes `saved account draft\ntyped first`. The click posts that combined string and clears the composer. The saved draft is sent, not kept.
  Evidence: Production `next start` of head `c6e71d1` on Chromium and WebKit. Control+left press fired `pointerdown` with `button` 0, `isPrimary` true, and `ctrlKey` true, then a native `click`. During the hold the field was already the combined text. After release the posts were `["saved account draft\ntyped first"]` and the field was empty. The same Control+left press on head `9fdbb09` kept `typed first` during the hold, posted `typed first`, and restored `saved account draft`. Shift-click, Meta-click, and Alt-click on `c6e71d1` still sent only `typed first`. After the draft had already joined, Control+left click posted `saved account draft`, which is the text then on screen. Cause: `isPrimarySendPress` returns false when `ctrlKey` is true, so the join is not held. On this Linux host the Control+left press still activates Send. The code comment names a macOS Ctrl-click that opens the context menu. This recheck did not run on macOS.
  Fix: Hold the join for every primary button-0 press that can still activate Send. Ignore Ctrl-click only on the platform where that press opens the menu and does not click. Or keep the start text for the click that belongs to that press.
  Verify: Hold Control, press Send during the typed-only window, release bootstrap, then release Send. The post must be `typed first`. The composer must then show `saved account draft`.

## Non-blocking

Lost release with no later pointer event: after a held Send, synthetic blur, and 1.5 s with no later pointer event, the field stayed `typed first` and Send stayed `aria-disabled="true"`. Enter then posted `typed first` and restored `saved account draft`. A later `pointermove` with `buttons === 0` joined the draft and posted nothing. The composer does not stay stuck. The saved draft stays hidden until that later event or send.

Natural timing test: `runNaturalRepeat` now holds `/api/bootstrap` until the press starts. The test no longer measures a delayed bootstrap. Local Chromium and WebKit runs with `DRAFT_SEND_REPEATS=2` passed.

Middle click on Send during the typed-only window joined the saved draft and posted nothing.

## Required checks

Same-account send by click and Enter: met. Held click and Enter in Chromium and WebKit sent `typed first` and left `saved account draft`. Playwright held tests passed in Chromium and WebKit with `DRAFT_SEND_REPEATS=2`.

Owner change: met. See F1 and F3.

Expired session: met. See F1 and F3.

Drag-off then Space: met. See F2 and F4.

Window blur during hold: met. See F5.

Lost release outside the window: met when a later `pointermove` with `buttons === 0` arrives. Playwright `a lost release outside the window joins the draft and sends nothing` passed in Chromium and WebKit. After that join, a leftover mouseup posted nothing.

Right click join: met. See F6.

Draft not lost after sending: met. The first post was `typed first`. The composer then held `saved account draft`. A second Send posted `saved account draft` and cleared the composer.

New tests fail on `9fdbb09`: met. The blur, lost-release, and right-click tests failed on `9fdbb09` in Chromium and WebKit. Blur and lost-release received `saved account draft\ntyped first` while the test still expected `typed first`. Right click left `typed first`. The copied tests were restored.

## Stories

S1 same-account start text: met on the held click, Enter, and blur paths. Violated F7 on Ctrl-click
S2 saved draft stays after that send: met on the held path. Violated F7
S3 guest and account Send without a saved draft: not re-run on this head
S4 slow bootstrap: not re-run on this head
S5 failed bootstrap: met
S6 expired or switched account: met
S7 no lost, duplicated, or permanent hold: F5 and F6 fixed. Lost release joins after a later buttons-0 move. Violated F7
S8 new tests fail on the previous head: met
S9 new tests are not timing-dependent: the natural timing test now holds bootstrap until the press starts

## Pre-existing

Leaving the chat before ready drops text typed during the bootstrap hold and restores only the saved draft. Seen on earlier heads with a held Send and with no press. Not re-run on this head.
A real Chromium touch drag off Send fires `pointercancel`, so a drag back onto Send does not send. The Playwright touch drag-back test uses synthetic events. Not re-run on this head.

## Test gaps / suggestions

The new tests do not cover Ctrl-click, a lost release with no later pointer event, or a real window blur.
The natural timing test no longer uses a delayed bootstrap.

## Checks

- Read the `c6e71d1` composer and test diff against `9fdbb09`.
- Production `next start` of head `c6e71d1` on `127.0.0.1:3029`, fake API on `127.0.0.1:8006`.
- Chromium and WebKit probes for F1 to F6, lost release, Ctrl-click, Shift-click, Meta-click, Alt-click, middle click, real window blur, and draft restore after send.
- Ctrl-click probe on head `9fdbb09` production `next start` at `127.0.0.1:3020`.
- Playwright on head: send-draft suite, Chromium and WebKit, `DRAFT_SEND_REPEATS=2`, workers 1: 28 passed. Identity and failed-bootstrap tests: 8 passed.
- Playwright on `9fdbb09` with the new tests copied in: 6 failed. The copied tests were restored.
- CI at recheck close: `api` success, `web-e2e-shard (3/4)` success. Other `web-e2e` and `web-coverage` shards still in progress.

## Workspace

Read only for the pull request branch. Temporary worktrees, local builds, probe scripts, and a temporary copy of the new tests onto the `9fdbb09` worktree stayed outside the branch. The copied tests were restored after the fail-on-old run. Overlay lab servers were left running. The `c6e71d1` production lab on ports 3029 and 8006 was left running.

---

# PR 517 recheck (`1c66983`)

Verdict: **revise**

Head checked: `1c66983282c22fb139f0fb48762b0f5da02004c7`
Base: `main` `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`
Previous reviewed head: `c6e71d1d409b1bb7573e65ba80ed679062c220c0`
Pull request: https://github.com/zhuocun/agent/pull/517
Merge: **blocked** by F8.

This recheck is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

F7 is fixed. A Ctrl plus left click on Send during the typed-only window keeps `typed first`. The later release posts `typed first` and restores `saved account draft`. F5 and F6 stay fixed.

One new defect remains. A `contextmenu` event during a held Send joins the saved draft while the button is still down. A later release on Send then posts the combined text.

## Findings

F5 [Major] Window blur during a held Send joins the draft, then the release sends the combined text — **fixed** at `c6e71d1`, still fixed at `1c66983`
  Production probes on Chromium and WebKit: after a synthetic `window` `blur` during the hold, the field stayed `typed first`. The release posted `typed first` and restored `saved account draft`. Playwright `window blur during a held Send still sends only the typed text` passed in Chromium and WebKit.

F6 [Major] A right click on Send during the typed-only window never joins the saved draft — **fixed** at `c6e71d1`, still fixed at `1c66983`
  Native right click on Chromium and WebKit joined `saved account draft\ntyped first`, posted nothing, and left Send available. The right click still fired `contextmenu`. The new `contextmenu` listener returned at once because the right click never set `sendPointerHeld`. Playwright `a right click on Send still joins the saved draft` passed in Chromium and WebKit.

F7 [Major] Ctrl-click on Send during the typed-only window sends the combined text — **fixed** at `1c66983`
  Production probes on Chromium and WebKit: Control+left press kept `typed first` during the hold. The release posted `typed first` and restored `saved account draft`. The same press fired `pointerdown`, `pointerup`, and `click` with `ctrlKey` true, and it did not fire `contextmenu` on this Linux host. The same Control+left press on head `c6e71d1` joined during the hold, posted `saved account draft\ntyped first`, and cleared the composer. Playwright `Ctrl-click on Send still sends only the typed text` passed in Chromium and WebKit. Cause of the fix: `isPrimarySendPress` now tracks every primary button-0 press, including Ctrl-click.

F8 [Major] A contextmenu event during a held Send joins the draft, then the release sends the combined text — `web/src/components/chat/composer.tsx:206-216`
  Trigger: Sign in, save `saved account draft`, hold `/api/bootstrap`, reload, type `typed first`, press Send, release bootstrap, fire `contextmenu` while Send is still down, then release on Send.
  Contract: The pull request requires that a press which starts on the typed text sends only that typed text, and that the saved draft stays in the composer. The saved draft must join only after the press ends or is cancelled. This recheck treats wrong or lost text as blocking.
  Consequence: The composer shows `saved account draft\ntyped first` while the button is still down. The release posts that combined string and clears the composer. The saved draft is sent, not kept.
  Evidence: Production `next start` of head `1c66983` on Chromium and WebKit. A synthetic `contextmenu` on Send during the hold joined the draft. A later `mouse.up` still on Send posted `saved account draft\ntyped first` and cleared the composer. The same leftover release after a move off Send posted nothing and left the combined text. On Chromium, the `ContextMenu` key and `Shift+F10` during the hold both fired `contextmenu`, joined the draft, and the later release posted the combined text. On WebKit, those two keys did not fire `contextmenu`, the field stayed `typed first`, and the release posted `typed first`. A synthetic `contextmenu` on the textarea during the hold produced the same combined send on Chromium and WebKit. Cause: the new document `contextmenu` listener clears `sendPointerHeld` and joins at once. It does not wait for the later click, and it does not check that the event target is Send. The new Playwright test moves the pointer off Send before `mouse.up`, so it never sees the leftover click.
  Fix: On `contextmenu`, cancel the tracked press without joining until the pointer is released. Or keep the start text for a click that still belongs to that press. Limit the listener to a menu that does not click.
  Verify: Hold Send, fire `contextmenu`, then release on Send. The post must be `typed first`, or the press must cancel and post nothing. The saved draft must stay out of the sent text.

## Non-blocking

The new contextmenu test moves the pointer to `(0, 0)` before `mouse.up`. That path joins the draft and posts nothing. It does not cover a release that stays on Send.

On WebKit, `ContextMenu` and `Shift+F10` during a held Send did not fire `contextmenu`. Those two keys did not trigger F8 on WebKit.

## Required checks

F7 Ctrl plus left click: met. See F7.

contextmenu ending a press: the join after `contextmenu` happens. The leftover click on Send then sends the combined text. See F8.

F5 window blur: met. See F5.

F6 right click: met. See F6.

Same-account held click: met. Chromium and WebKit sent `typed first` and left `saved account draft`.

New tests fail on `c6e71d1`: met. The Ctrl-click and contextmenu tests failed on `c6e71d1` in Chromium and WebKit. Ctrl-click received `saved account draft\ntyped first` while the test still expected `typed first`. The contextmenu test failed at the same typed-only wait, because `c6e71d1` still ignored Ctrl-click and joined during the hold. The copied tests were restored.

## Stories

S1 same-account start text: met on the held click, Ctrl-click, blur, and right-click paths. Violated F8
S2 saved draft stays after that send: met on the held path. Violated F8
S7 no lost, duplicated, or permanent hold: F5, F6, and F7 fixed. Violated F8
S8 new tests fail on the previous head: met

## Test gaps / suggestions

The new contextmenu test does not release on Send after the menu event.
The new tests do not cover the `ContextMenu` key or `Shift+F10` during a held Send.

## Checks

- Read the `1c66983` composer and test diff against `c6e71d1`.
- Production `next start` of head `1c66983` on `127.0.0.1:3032`, fake API on `127.0.0.1:8008`.
- Chromium and WebKit probes for F5, F6, F7, contextmenu during a hold, leftover release on Send, leftover release off Send, `ContextMenu`, `Shift+F10`, and a held click.
- Ctrl-click probe on head `c6e71d1` production `next start` at `127.0.0.1:3029`.
- Playwright on head: send-draft suite, Chromium and WebKit, `DRAFT_SEND_REPEATS=2`, workers 1: 32 passed.
- Playwright on `c6e71d1` with the new tests copied in: 4 failed. The copied tests were restored.
- CI at recheck close: `changes` success. `api`, `web-e2e`, and `web-coverage` shards still in progress.

## Workspace

Read only for the pull request branch. Temporary worktrees, local builds, probe scripts, and a temporary copy of the new tests onto the `c6e71d1` worktree stayed outside the branch. The copied tests were restored after the fail-on-old run. Overlay lab servers were left running. The `1c66983` production lab on ports 3032 and 8008 was left running.

---

# PR 517 delta recheck (`1c662f8`)

Verdict: **accept**

Head checked: `1c662f88c919acf8f10f3c7b5c7acf4450b4b002`
Base: `main` `5bd978618de8d3f06df9ebd338dc757cb491d3b2`
Previous reviewed head: `1c66983282c22fb139f0fb48762b0f5da02004c7`
Pull request: https://github.com/zhuocun/agent/pull/517
Merge: **not blocked** by this review. Required checks `web-e2e` and `web-coverage` were still in progress at close.

This recheck is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

F8 is fixed. A `contextmenu` event during a held Send keeps `typed first`. The later release on Send posts `typed first` and restores `saved account draft`. F5, F6, and F7 stay fixed. The merge of `main` `5bd97861` leaves the pull request 518 files identical to `origin/main`.

No new blocking defect was found under the same bar: wrong or lost text, another account's draft, a double or missing send, or a composer that stays stuck.

## Findings

F5 [Major] Window blur during a held Send joins the draft, then the release sends the combined text — **fixed** at `c6e71d1`, still fixed at `1c662f8`
  Production probes on Chromium and WebKit: after a synthetic `window` `blur` during the hold, the field stayed `typed first`. The release posted `typed first` and restored `saved account draft`. Playwright `window blur during a held Send still sends only the typed text` passed in Chromium and WebKit.

F6 [Major] A right click on Send during the typed-only window never joins the saved draft — **fixed** at `c6e71d1`, still fixed at `1c662f8`
  Native right click on Chromium and WebKit joined `saved account draft\ntyped first`, posted nothing, and left Send available. Playwright `a right click on Send still joins the saved draft` passed in Chromium and WebKit.

F7 [Major] Ctrl-click on Send during the typed-only window sends the combined text — **fixed** at `1c66983`, still fixed at `1c662f8`
  Production probes on Chromium and WebKit: Control plus left press kept `typed first` during the hold. The release posted `typed first` and restored `saved account draft`. Playwright `Ctrl-click on Send still sends only the typed text` passed in Chromium and WebKit.

F8 [Major] A contextmenu event during a held Send joins the draft, then the release sends the combined text — **fixed** at `fa5eb3c`, still fixed at `1c662f8`
  Production `next start` of head `1c662f8` on Chromium and WebKit. A synthetic `contextmenu` on Send during the hold kept `typed first`. A later `mouse.up` still on Send posted `typed first` and restored `saved account draft`. The same path on head `1c66983` joined during the hold, posted `saved account draft\ntyped first`, and cleared the composer. On Chromium, the `ContextMenu` key during the hold fired `contextmenu`, kept `typed first`, and the later release posted `typed first`. On WebKit, that key did not fire `contextmenu`, the field stayed `typed first`, and the release posted `typed first`. Cause of the fix: the document `contextmenu` listener is gone. `composer.tsx` has no remaining `contextmenu` string. Playwright `contextmenu during a held Send still sends only the typed text` passed in Chromium and WebKit. The same test failed on `1c66983` in Chromium and WebKit, with received value `saved account draft\ntyped first`.

## Non-blocking

A simulated macOS Ctrl-click that never clicks keeps `typed first` after `contextmenu`. Send stays `aria-disabled` true. A later `pointermove` with `buttons` 0 joins `saved account draft\ntyped first` and posts nothing. If no later pointer event arrives, Enter posts `typed first` and restores `saved account draft`. The saved draft stays hidden until that later pointer event or Enter. This is the same lost-release recovery as the earlier hold-end path. It does not send the wrong text, and the composer does not stay stuck. Real macOS was not available on this Linux host.

On WebKit, the `ContextMenu` key during a held Send did not fire `contextmenu`. That key did not exercise the menu path on WebKit.

The production send-hold probes blocked service workers so Playwright `page.route` could hold `/api/bootstrap`. With workers allowed, WebKit production `next start` served bootstrap through the worker, and the hold never started. That is a probe limit after the pull request 518 merge. Playwright send-draft uses `next dev`, which never registers `/sw.js`.

## Required checks

F8 contextmenu then release on Send: met. See F8.

A macOS Ctrl-click that never clicks: met for the simulated path. The field stays `typed first` after the menu. A later pointer event with no button down joins the saved draft and posts nothing. Enter still sends `typed first` if no later pointer event arrives.

F5 window blur: met. See F5.

F6 right click: met. See F6.

F7 Ctrl-click that does click: met. See F7.

Merge of `main` `5bd97861`: met. Head versus `origin/main` is only `web/src/components/chat/composer.tsx`, `web/tests/e2e/composer-send-draft.spec.ts`, and `web/tests/e2e/preboot-shell.spec.ts`. These pull request 518 files match `origin/main`: `web/.gitignore`, `web/eslint.config.mjs`, `web/next.config.ts`, `web/playwright.config.ts`, `web/public/sw.js`, `web/scripts/assert-e2e-prod-origin.mjs`, `web/src/app/layout.tsx`, `web/tests/e2e/global-setup.ts`, `web/tests/e2e/service-worker.spec.ts`, `web/tests/e2e/shared-config.ts`, and `web/tsconfig.json`. `layout.tsx` still registers `/sw.js` after load when `document.readyState` is `complete`, and only in production. Playwright `service-worker.spec.ts` passed in Chromium and WebKit on the merged head.

New tests fail on `1c66983`: met. The contextmenu-then-release test and the swallowed-menu-release test failed on `1c66983` in Chromium and WebKit. Both received `saved account draft\ntyped first` while the tests still expected `typed first`. The copied tests were restored.

## Stories

S1 same-account start text: met on the held click, Ctrl-click, blur, right-click, contextmenu, and simulated macOS menu paths
S2 saved draft stays after that send: met on those send paths
S7 no lost, duplicated, or permanent hold: F5, F6, F7, and F8 fixed. The swallowed menu with no later pointer event is recoverable by Enter or a later pointer event
S8 new tests fail on the previous head: met

## Test gaps / suggestions

The new tests do not cover a real macOS Ctrl-click.
The new tests do not cover Enter after a swallowed menu release with no later pointer event.
The production send-hold probes must block service workers after the pull request 518 merge.

## Checks

- Read the `1c662f8` composer and test diff against `1c66983`, and the head diff against `origin/main` `5bd97861`.
- Production `next start` of head `1c662f8` on `127.0.0.1:3035`, fake API on `127.0.0.1:8010`.
- Chromium and WebKit probes, with service workers blocked, for F8, the old-head combined send, the `ContextMenu` key, the simulated macOS Ctrl-click, F5, F6, and F7. Send-hold probes: 16 passed. Service-worker registration checks in that same run failed only because workers were blocked.
- Playwright on head: send-draft suite, Chromium and WebKit, `DRAFT_SEND_REPEATS=2`, workers 1: 34 passed.
- Playwright on `1c66983` with the new tests copied in: 4 failed. The copied tests were restored.
- Playwright `service-worker.spec.ts` on the merged head, Chromium and WebKit: 2 passed.
- CI at recheck close: `changes` success, `api` success, Vercel Preview Comments success. `web-e2e` and `web-coverage` shards still in progress.

## Workspace

Read only for the pull request branch. Temporary worktrees, local builds, probe scripts, and a temporary copy of the new tests onto the `1c66983` worktree stayed outside the branch. The copied tests were restored after the fail-on-old run. Overlay lab servers were left running. The `1c662f8` production lab on ports 3035 and 8010 was left running. The `1c66983` production lab on ports 3032 and 8008 was left running.
