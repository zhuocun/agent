---
cursor:
  subagentId: "bc-1bb3650a-185c-5e4d-84ba-e8a11d115c86"
---

# Chat drafts review (PR 482)

Verdict: **revise**

Head: `30cc3888a9cd5b93f5fb0e502d5e9305bd6b2c95` (`cursor/drafts-and-discard-8455`)

Scope: Order 4 and the 2026-12-26 Decisions in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/plans/web-redesign.plan.md`. Diff against `98b7485ab7b348bec9fcf13b7810e99884ae4461`. Frontend review skill. No code changes, no GitHub comments, no merge.

Findings: 11 confirmed

## Findings

F1 [Major] Typing during draft load overwrites the target chat draft — `/agent/repos/agent/web/src/components/chat/composer.tsx:842`
  Trigger: Open chat B, which already has draft `DRAFT-B`. Switch to chat A, then immediately back to B and type `TYPED-BEFORE-LOAD` before B's IndexedDB load finishes.
  Contract: Each chat keeps its unsent text across chat switches.
  Consequence: B's saved draft is replaced. Returning to B later shows `TYPED-BEFORE-LOAD`. `DRAFT-B` is gone.
  Evidence: Live Chromium repro. After the switch-and-type, storage for B was `TYPED-BEFORE-LOAD`. The restore path skips `restore(stored)` when the composer value changed, then sets `restoredKeyRef` and the 500 ms save writes the typed text over B.
  Fix: If the user typed before load, merge or keep the stored draft until the user confirms replace. Do not mark the key restored and save until the stored draft has been applied or explicitly discarded.
  Verify: Switch to a chat with a saved draft, type within the load window, leave, return, and assert the original draft is still recoverable.

F2 [Major] Clearing the session cookie keeps the previous guest drafts visible — `/agent/repos/agent/web/src/lib/offline-store.ts:228`
  Trigger: Guest types `SECRET-GUEST-DRAFT`. Clear cookies without signing out. Reload.
  Contract: One person's draft must not appear for another identity after the session cookie expires or is cleared without signing out.
  Consequence: Bootstrap mints a new anonymous user. The conversation list is empty. The composer still shows `SECRET-GUEST-DRAFT`, including any files stored on that draft. The next person on the same browser profile sees the previous guest's unsent text and files.
  Evidence: Live repro. `localStorage.olune.draftOwner` stayed `guest:390291c5-5fca-4807-8572-edc1808ddb63`. Composer value after reload was `SECRET-GUEST-DRAFT`. Signed-in cookie clear did **not** show `SIGNED-IN-SECRET` to the next guest; that hole is guest-only. Explicit sign-out mints a new guest owner and hid the draft.
  Seriousness: Major, not a cross-account leak. It is still a shared-computer privacy failure. Cookie lifetime is 30 days (`session_max_age_seconds`). Clearing site cookies, or a lapsed cookie, is enough. The author's note is accurate, and the exposure is real.
  Fix: Treat a newly minted anonymous session as a new guest owner. Keep the old guest drafts unreachable unless the same server guest id returns.
  Verify: Guest draft, clear cookies, reload, assert composer and Draft row are empty and the old IndexedDB rows are not loaded.

F3 [Major] Account deletion leaves drafts, and the same email restores them — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:3656`, `/agent/repos/agent/web/src/lib/offline-store.ts:194`
  Trigger: Create an account, save draft `ACCOUNT-DRAFT`, delete the account, then create a new account with the same email on the same browser.
  Contract: Account deletion must not leave that person's drafts readable. A later identity must not see them.
  Consequence: After deletion the next guest does not see the draft, but IndexedDB still holds `account:<email>::__new_chat__`. Recreating the same email puts `ACCOUNT-DRAFT` back in the composer.
  Evidence: Live repro. After delete, stored row remained. After recreate, composer value was `ACCOUNT-DRAFT`. Owner key is the email, not a server user id.
  Fix: On account deletion, delete every draft for that account owner. Key account drafts by a stable user id if email can be reused.
  Verify: Delete account, inspect IndexedDB, recreate the same email, assert the old draft does not return.

F4 [Major] Deleted chats leave their drafts in storage — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2925`, `/agent/repos/agent/web/src/components/chat/composer.tsx:829`, `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:3294`
  Trigger: Open a chat, type a draft, delete that chat from Conversation actions. Or bulk-delete it.
  Contract: Drafts of deleted chats must not remain.
  Consequence: The chat row disappears. IndexedDB still holds the deleted chat's draft text, and files if any were attached. Bulk delete never calls `deleteDraft`. Single delete calls `deleteDraft(id)`, then the composer key change writes the still-filled composer back under the old id.
  Evidence: Live repro. After single delete, stored text `DRAFT-ON-DELETED` remained. After bulk delete, stored text `BULK-DRAFT` remained.
  Fix: Clear the composer before changing the draft key, await `deleteDraft`, and delete drafts for every id in bulk delete.
  Verify: Delete a chat with a draft, assert no IndexedDB row remains for that conversation id.

F5 [Major] A failed chat delete copies that chat's draft onto the new-chat slot — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2907`
  Trigger: Open a chat, type `KEEP-IF-DELETE-FAILS`, delete it, and make `DELETE /api/conversations/:id` return 500.
  Contract: A failed delete must restore the chat without inventing a new-chat draft.
  Consequence: The chat returns. After reload, the composer and Draft row show `KEEP-IF-DELETE-FAILS` as an unsent new chat, while the original chat still exists with the same draft.
  Evidence: Live repro. After failed delete and reload, Draft row text was `New chat / Draft · KEEP-IF-DELETE-FAILS`. Storage held both the conversation key and `__new_chat__`.
  Fix: Do not null the active conversation, and do not persist the live composer under the new-chat key, until delete succeeds. Or clear the composer only after success.
  Verify: Fail delete, reload, assert no Draft row and the original chat draft is unchanged.

F6 [Major] Tools from one chat stay on when the next chat has no draft — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2799`, `/agent/repos/agent/web/src/components/chat/composer.tsx:807`
  Trigger: Open chat A, turn JSON Output on, type `A-TEXT`. Open chat B, which has no draft. Block preference writes so the saved default stays off.
  Contract: Each chat keeps its own tools. A chat with no draft starts from the saved default, which Decisions say is off unless Settings seeds it.
  Consequence: Chat B shows JSON Output on. Sending from B would use A's tool choice.
  Evidence: Live repro with `PUT /api/preferences` stubbed. `jsonModeDefault` stayed false. `json-mode-toggle` on B was `aria-checked=true`. `onRestoreDraftTools` runs only when a stored draft exists, and `handleSelectConversation` does not reset tools.
  Fix: When the target chat has no draft, seed tools from the saved defaults. When it has a draft, restore that draft's tools.
  Verify: Enable JSON on chat A, open empty chat B, assert JSON is off if B has no draft and the default is off.

F7 [Major] Choosing a tool still writes the saved default — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:3514`
  Trigger: Open the model menu and turn JSON Output on.
  Contract: Decisions: choosing a tool for one message never changes the saved default. Only Settings does. The review brief repeats this. The release rule delays tools-reset-after-send behind the visual flag; it does not keep writing the default from the composer toggle.
  Consequence: `jsonModeDefault` changed from false to true after one composer toggle. Later new chats inherit that choice.
  Evidence: Live repro. Bootstrap before toggle: `jsonModeDefault: false`. After toggle: `true`. `handleToggleSearch` and `handleToggleDeepResearch` use the same `persistPopupDefault` path. This write already existed on main. This PR now also stores tools on the draft, so the default write and the per-chat draft disagree.
  Fix: Stop calling `persistPopupDefault` from the composer tool toggles. Leave Settings as the only writer.
  Verify: Toggle JSON in the composer, reload, assert bootstrap `jsonModeDefault` is unchanged.

F8 [Major] Unsaved per-conversation caps close with no discard prompt — `/agent/repos/agent/web/src/components/chat/settings-dialog.tsx:500`, `/agent/repos/agent/web/src/components/chat/settings-dialog.tsx:787`
  Trigger: Open Settings, type `1.23` in Per-conversation cap, click Close.
  Contract: Dirty settings forms ask “Discard Changes?” on Escape, Back, close, and backdrop.
  Consequence: Settings closes. The typed cap is discarded with no prompt. The project per-conversation cap editor has the same missing dirty flag.
  Evidence: Live repro. After Close, Discard Changes count was 0 and Settings was not visible. Monthly budget reports dirty; these two cap editors do not.
  Fix: Report dirty when the cap draft differs from the saved value, same as `BudgetEditor`.
  Verify: Type a cap, Close, assert “Discard Changes?” and Settings stays open.

F9 [Major] “Sign in to upgrade” closes dirty Settings with no prompt — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:5021`
  Trigger: Guest opens Settings, types unsaved custom instructions, clicks “Sign in to upgrade”.
  Contract: Leaving a dirty settings form asks before discarding.
  Consequence: Settings closes and the auth dialog opens. The unsaved instructions are gone.
  Evidence: Live repro. Discard Changes count 0, Settings count 0. `onRequestSignIn` calls `setSettingsOpen(false)` and skips `requestLeave`.
  Fix: Route that close through the same dirty check as Escape and Close.
  Verify: Dirty custom instructions, click “Sign in to upgrade”, assert the discard prompt.

F10 [Major] Temporary-chat drafts vanish on tab close and browser Back with no prompt — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2659`
  Trigger: Start a temporary chat, type `TEMP-LEAVE`, close the tab or press browser Back.
  Contract: Temporary chats ask before discarding. The review brief lists closing the tab and Back.
  Consequence: In-app New chat asks “Discard this message?”. Escape and outside click keep the text. Tab close fires no `beforeunload`. Browser Back left the page (`about:blank`) with no prompt. Reload also drops the visit-only draft, which matches “visit only”, but close and Back are leave actions with no ask.
  Evidence: Live repro. Temporary IndexedDB, localStorage, and sessionStorage contained no `TEMP-SECRET`. `beforeunload` dialog count was 0. Back left the app.
  Fix: Ask on `beforeunload`/`pagehide` while a temporary draft has content. Treat in-app Back the same way if the shell can leave the temporary chat.
  Verify: Temporary draft, close tab, assert the browser leave prompt. Repeat with Back.

F11 [Major] A guest who signs into an existing account loses the guest draft — `/agent/repos/agent/web/src/components/chat/auth-dialog.tsx:139`
  Trigger: Guest types `GUEST-THEN-SIGNIN`, signs into an existing account, then signs out.
  Contract: Sign-in must not show one identity's draft to another. The same person's unsent text should not vanish without a decision.
  Consequence: After sign-in the composer is empty, which is correct privacy. After sign-out a new guest owner is minted, and `GUEST-THEN-SIGNIN` is unreachable. Signup migrates guest drafts; login does not.
  Evidence: Live repro. After sign-in, owner was `account:exist-…`, composer empty, IndexedDB still held the guest key. After sign-out, composer empty.
  Fix: Keep the guest draft under the old guest owner and restore it if that guest returns. Do not attach it to the signed-in account. If the product wants login to adopt the guest draft, do that only when the server says this login upgraded the same guest.
  Verify: Guest draft, sign in to an existing account, sign out, assert the guest draft returns for that browser guest and never appeared on the account.

## What held

- Temporary draft `TEMP-SECRET` was absent from IndexedDB, localStorage, and sessionStorage.
- Reload restored text, and the official drafts spec restored files and JSON on a new-chat draft.
- Legacy string draft `__new_chat__` restored as `Legacy text draft`.
- Signup migrated the guest draft. Sign-out hid the account draft. Sign-in restored it.
- Failed conversation create restored `FAILED-SEND-TEXT` and re-saved it.
- Quota fallback saved `TEXT-MUST-SURVIVE` without the file, toasted “Draft saved without files”, and restored the text after reload.
- Unavailable IndexedDB toasted and kept `NO-IDB-TEXT` in the composer.
- Typing 36 characters with a 400 KB attachment took 316 ms, wrote IndexedDB 0 times during typing and 1 time after the 500 ms pause.
- Fast chat switching without typing during load kept `DRAFT-A` / `DRAFT-B` / `DRAFT-C` on their own keys.
- Settings custom-instructions Escape and Close asked “Discard Changes?”. Temporary in-app leave asked, and Escape / outside click kept editing.

## Cookie-clear decision

Clearing or losing the guest session cookie without signing out **does** expose the previous guest's drafts to the next anonymous session on that browser. Severity is Major. Signed-in cookie clear did not show the account draft to the next guest.

## Tests without the change

- On this head, `drafts.spec.ts`, the new overlay discard case, `settings.spec.ts`, `bootstrap.spec.ts`, and `composer-extras.spec.ts`: 40 passed.
- `web/tests/e2e/drafts.spec.ts` does not exist on `98b7485`. Main sidebar has no `sidebar-draft-row`. Main overlay-history spec has no “Discard Changes?” case. Those new assertions cannot pass on main.
- The new spec does not cover F1–F11.

## Stories

Order 4 / Decisions: drafts across reload and switch violated F1 and F6; Draft row present; temporary storage met; discard prompts violated F8, F9, F10; tool default violated F7; privacy violated F2 and F3; deleted-chat drafts violated F4 and F5.

## Pre-existing

- `/agent/repos/agent/web/src/components/chat/composer.tsx` still debounces saves by 500 ms and has no `pagehide` flush. Reload immediately after typing `RELOAD-TOO-SOON` restored an empty composer. Main uses the same 500 ms debounce.
- Two tabs last-write-wins: tab 1 `TAB-ONE` was replaced by tab 2 `TAB-TWO`. No cross-tab sync on main either.
- A send whose message POST fails leaves Retry on the thread, deletes the draft, and loses the text on reload. Composer submit still deletes the draft before the stream finishes.

## Test gaps / suggestions

- No test for load-during-type, cookie clear, account deletion, deleted-chat leftovers, failed delete, tool leak, cap dirty, sign-in bypass, temporary tab close, or guest login orphaning.

## Skipped / unavailable

- Safari and a real device: not run.
- Full `pnpm test:e2e`, coverage, and `pnpm audit:ui`: not re-run; focused specs only.
- Real browser quota fill: quota path was forced with `QuotaExceededError` on attachment puts.
- 30-day cookie expiry: simulated by clearing cookies.

## Checks

- Head `30cc3888a9cd5b93f5fb0e502d5e9305bd6b2c95`, fake provider, Chromium Playwright against local FE/BE.
- Focused e2e: 40 passed.
- Manual Playwright reproductions listed in Evidence.

Workspace: detached at the review head; no reviewed files edited. Pending checks: none for this review.

## Could not check

Safari, a physical phone, a real full-disk quota, waiting out the 30-day cookie, and the full CI suite.


---

# Second round (head `f5a4f4558c6a340c1b78484e75d698e19170c0ba`)

Verdict: **revise**

Head: `f5a4f4558c6a340c1b78484e75d698e19170c0ba` (`cursor/drafts-and-discard-8455`)

Scope: changes since `30cc3888a9cd5b93f5fb0e502d5e9305bd6b2c95`. Coordinator rulings: F1–F6 and F8–F10 accepted. F7 deferred; not raised. F10 needs only `beforeunload`. F11: guest sign-in keeps the unsent new-chat draft unless the account already has one, which then wins with a notice; guest drafts do not return after sign-out. Frontend review skill. No code changes, no GitHub comments, no merge.

Findings: 4 confirmed

## Earlier findings, rechecked

F1 held. Delayed IndexedDB get, type `TYPED-BEFORE-LOAD` on chat B, stored draft `DRAFT-B` returned after load and after leaving and returning. Storage kept `DRAFT-B`. Typed text was dropped.

F2 held. Guest draft `SECRET-GUEST-DRAFT`, cookie clear, reload. Owner changed from `guest:11be430b-…` to `guest:3675655d-…`. Composer empty. Draft row absent. Old row stayed under the previous guest key.

F3 held. Account draft `ACCOUNT-DRAFT`, delete account, leftover rows 0. Recreate the same email. Composer empty. New owner `account:f7a5a7a3-…`.

F4 held. Single delete of `DRAFT-ON-DELETED` left no matching row. Bulk delete of `BULK-DRAFT` left no matching row.

F5 held. Failed delete kept `KEEP-IF-DELETE-FAILS` on the original chat key. After reload the Draft row was absent. Reopening the chat restored the text.

F6 held. Chat A JSON on with `A-TEXT`. Chat B, no draft, preference writes blocked. Composer empty. `json-mode-toggle` `aria-checked=false`.

F8 held. Per-conversation cap `1.23` and project cap `4.56` both opened “Discard Changes?” on Close.

F9 held. Unsaved custom instructions, “Sign in to upgrade”, “Discard Changes?” visible, instructions still `UNSAVED-SIGNIN`.

F10 held under the ruling. Temporary draft `TEMP-LEAVE`. Dispatched `beforeunload` was cancelled. Temporary text was absent from IndexedDB. Browser Back was not retested.

F11 held under the ruling. Guest `GUEST-THEN-SIGNIN`, sign in, composer `GUEST-THEN-SIGNIN`, Draft row present, key moved to `account:d3ae2866-…::__new_chat__`. Sign-out left composer empty and Draft row absent. When the account already had `ACCOUNT-KEEPS` and the guest had `GUEST-LOSES`, composer showed `ACCOUNT-KEEPS` and the notice “Kept your saved draft”. Guest chat draft `GUEST-CHAT-DRAFT` stayed on the old guest key after login and did not return after sign-out.

`web/tests/e2e/drafts-review.spec.ts`: 14 passed on this head. The pagehide case in that spec dispatches `pagehide` and waits. It does not reload.

## Findings

F12 [Major] A real reload before the 500 ms debounce still drops the draft — `/agent/repos/agent/web/src/lib/draft-session.ts:165`, `/agent/repos/agent/web/src/components/chat/composer.tsx:797`
  Trigger: Open a new chat, wait until restore has settled, type `SETTLED-THEN-RELOAD`, reload within 150 ms. Repeat with an immediate reload and no extra wait.
  Contract: Order 4 requires reload to keep the unsent draft. This revision added a `pagehide` flush so a reload inside the debounce still saves.
  Consequence: After reload the composer is empty and IndexedDB has no row. Five immediate reloads all lost `RELOAD-TRY-0` through `RELOAD-TRY-4`. A dispatched `pagehide` that leaves the page alive does write `RELOAD-TOO-SOON` and restore it. A real reload fires `pagehide` (`sessionStorage.saw-pagehide=1`) and still loses the text. Waiting past the debounce, then reloading, restored `AFTER-DEBOUNCE`.
  Evidence: Live Chromium. `onPageHide` starts `writeSave` and does not wait. The browser can unload before the IndexedDB transaction finishes. The new spec never reloads, so it stays green.
  Fix: Persist the pending draft with a write the unload path can finish, or save on each change without relying on an async `pagehide` transaction. Keep the spec on a real reload.
  Verify: Type, reload before 500 ms, assert the same text returns.

F13 [Major] Typing in a new chat is about three times slower than main — `/agent/repos/agent/web/src/components/chat/composer.tsx:765`, `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:4966`
  Trigger: Focus the new-chat composer and type `abcdefghijklmnopqrstuvwxyz0123456789` with Playwright `pressSequentially` and delay 0. Repeat on an existing chat. Same fake provider, Chromium, and machine as main `661ef77`.
  Contract: Definition of done: no metric is worse than the app before the refactor. The first-turn test budgets 150 ms from send to the Thinking indicator. That test is not composer typing speed.
  Consequence: New-chat typing on this head took median 770 ms wall and 739 ms from first to last input, median gap 18 ms. Main new-chat typing took median 255 ms wall and 245 ms input span, median gap 7 ms. Existing-chat typing on this head took median 251 ms, matching main existing-chat median 259 ms. Each new-chat keystroke calls `onDraftChange`, and `setNewChatDraft` re-renders the chat thread so the Draft row can update.
  Evidence: Six samples each on the detailed run. Earlier eight-sample runs: this head new-chat median 708 ms then 683 ms; main median 261 ms. Fill of the same string stayed 7–24 ms on both heads.
  First-turn indicator, not typing: this head non-coverage median 85 ms then 78 ms, max 97 ms. Main non-coverage median 44 ms, max 58 ms. Isolated coverage on this head: custom measure median 93 ms, max 104 ms; official spec 6/6 passed. The author’s 179 ms and 169 ms coverage-suite failures did not reproduce in these isolated runs. Typing on a new chat is really slower. The 150 ms indicator budget is a separate measurement, and isolated coverage stayed under 150 ms here.
  Fix: Update the Draft row without re-rendering the whole thread on every keystroke. Keep the first-turn budget as its own check.
  Verify: Same 36-character new-chat type on this head and main. New-chat time should sit near main. Existing-chat time should stay near main.

F14 [Major] Without bootstrap `account.id`, a cleared guest cookie shows the previous guest draft again — `/agent/repos/agent/web/src/lib/offline-store.ts:258`
  Trigger: Strip `account.id` from every `/api/bootstrap` response. Type `NO-ID-GUEST-DRAFT`. Clear cookies. Reload.
  Contract: F2, accepted: a newly minted anonymous session must not show the previous guest draft.
  Consequence: Owner stayed `guest:b1364eb9-…`. Composer showed `NO-ID-GUEST-DRAFT`. Draft row was present. Account drafts fell back to `account:<email>`. Current API returns `id`, and F2 held against that API. The web app and API do not deploy as one process. If the new web app is live against the previous API, the F2 leak returns.
  Evidence: Live repro with bootstrap interception. After the current API returned, the same browser migrated `OLD-API-THEN-NEW` from the UUID guest owner to the server guest id and restored the text.
  Fix: Key guest drafts only when bootstrap returns a user id. Do not reuse the previous guest owner when the id is missing.
  Verify: Bootstrap without `id`, guest draft, cookie clear, reload, assert composer and Draft row are empty.

F15 [Major] After sign-out, `30cc388` email-keyed account drafts do not return on the next sign-in — `/agent/repos/agent/web/src/lib/offline-store.ts:272`
  Trigger: Create an account, save `SIGNED-OUT-THEN-UPGRADE`, sign out, rewrite the account row to `account:<email>::__new_chat__`, clear `olune.draftUserId`, reload, sign in.
  Contract: Upgrade must keep drafts already saved under the previous key format. Signed-in email keys migrate when `previous === emailOwner`. After sign-out, `previous` is a guest owner, so that branch does not run.
  Consequence: After sign-in the composer stayed empty. Storage still held `account:upgrade-out-…@example.com::__new_chat__` with `SIGNED-OUT-THEN-UPGRADE`. Current user-id keys did restore after sign-out and sign-in (`CURRENT-ACCOUNT-DRAFT`). Main unscoped `__new_chat__` drafts restored for a guest (`MAIN-LEGACY-GUEST`) and for a signed-in account (`MAIN-LEGACY-ACCOUNT`). Guest keys from `30cc388` (`guest:old-uuid-1111::__new_chat__`) migrated to the server guest id and restored `OLD-GUEST-KEY`. Signed-in email keys restored `OLD-EMAIL-KEY`.
  Evidence: Live Chromium. Production users coming from main hit the unscoped path, which held. Anyone who used the `30cc388` email keys and signed out before this head loses the account draft on the next sign-in.
  Fix: On account bind, also migrate `account:<email>::` rows for that email onto `account:<userId>::`.
  Verify: Email-keyed account draft, guest session, sign in, assert the draft returns.

## Attacks that held

- Late overlapping saves: type `LATE-A`, switch at once, type `LATE-B`. After restore waits, A showed `LATE-A` and B showed `LATE-B`. Each key kept its own text.
- Slot change during a delayed load: open A then B while gets were delayed 700 ms. Composer settled on `LOAD-B`.
- Temporary `pagehide`: dispatched `pagehide` after `TEMP-PAGEHIDE` wrote nothing. Real reload left the composer empty and storage empty.
- Temporary `beforeunload` still cancelled the event. Temporary text stayed out of IndexedDB.
- Owner bind finishes before the composer mounts, because bootstrap waits for `bindDraftOwner`. A mid-page owner change without reload is not a normal path. Sign-in and sign-out reload.

## What could not be checked

- A delayed IndexedDB `put` that stays in flight across chat delete or chat switch. The first delay mock committed an empty transaction. The second mock also left storage empty, so those two races are unverified.
- Safari, a physical phone, a real tab close, and the full coverage suite.
- Full `pnpm test:e2e` on this round. Focused specs only: `drafts-review.spec.ts` and `first-turn-typing.spec.ts`.

## Checks

- Head `f5a4f4558c6a340c1b78484e75d698e19170c0ba`, fake provider, Chromium Playwright against local FE/BE.
- `drafts-review.spec.ts` + `first-turn-typing.spec.ts`: 15 passed, workers 1, no coverage.
- Coverage `first-turn-typing.spec.ts` repeat 6, workers 1: 6 passed.
- Typing comparison against main worktree `661ef77b726b1eb10e615d7f189464ea4fdf2f6b`.
- Manual Playwright reproductions listed in Evidence.

Workspace: detached at the review head; no reviewed files edited. A main worktree was added at `/agent/repos/olune-main-typing` for the typing comparison. Pending checks: none for this review.

## Could not check

Safari, a physical phone, a real tab close, a delayed IndexedDB write across delete or switch, the full coverage suite, and the full CI suite.


---

# Third round (head `0b6d2a9c807e058dd076ae4a780e088639403473`)

Verdict: **revise**

Head: `0b6d2a9c807e058dd076ae4a780e088639403473` (`cursor/drafts-and-discard-8455`)

Scope: changes since `f5a4f4558c6a340c1b78484e75d698e19170c0ba`. Frontend review skill. No code changes, no GitHub comments, no merge.

Findings: 4 confirmed

## Earlier findings, rechecked

F12 new-chat text held. Eight immediate reloads all restored `RELOAD-TRY-0` through `RELOAD-TRY-7`. IndexedDB was still empty after those reloads. The fallback held the text. A settled reload restored `SETTLED-THEN-RELOAD`. Temporary reload left the composer empty and did not store `TEMP-RELOAD`. Delete draft, delete chat, and send-then-reload left the composer empty. Sign-out hid `ACCOUNT-SECRET` from the next guest. Sign-in restored it. Cookie clear hid `GUEST-SECRET`. Quota and unavailable IndexedDB restored `QUOTA-FALLBACK` and `NO-IDB-FALLBACK`. Immediate quota reload restored `QUOTA-IMMEDIATE`. When fallback writes threw, a settled IndexedDB save still restored `LS-FULL-SETTLED`. An immediate reload in that same blocked-fallback case restored an empty composer.

F13: a real slowdown remains, and it is much smaller than the second-round gap. See the F13 section below. This remaining gap is not raised as a user-facing finding.

F14 held. Bootstrap without `account.id`: owner null, `olune.draftOwnerUnconfirmed=1`, no fallback, no stored draft. After cookie clear the composer stayed empty, including a second reload. A normal guest restored `NORMAL-GUEST-DRAFT` and the Draft row.

F15 decline held. `30cc3888a9cd5b93f5fb0e502d5e9305bd6b2c95` is not an ancestor of `origin/main` `661ef77b726b1eb10e615d7f189464ea4fdf2f6b`. The only containing ref is `origin/cursor/drafts-and-discard-8455`.

## Findings

F12 [Major] An immediate reload of an existing chat still drops the draft — `/agent/repos/agent/web/src/lib/offline-store.ts:231`, `/agent/repos/agent/web/src/lib/offline-store.ts:650`, `/agent/repos/agent/web/src/components/chat/composer.tsx:764`
  Trigger: Open an existing chat, type `CHAT-IMMEDIATE-RELOAD`, reload at once. The app returns to `/`. Open the same chat again.
  Contract: Order 4 requires reload to keep the unsent draft. This revision added a synchronous fallback so a reload inside the 500 ms debounce still saves.
  Consequence: After reload the home composer is empty. Opening the chat again still shows an empty composer. The typed text is gone. A settled reload of the same chat restored `CHAT-SETTLED-RELOAD`.
  Evidence: Live Chromium. Before reload, fallback slot was the conversation id and text was `CHAT-IMMEDIATE-RELOAD`. Early after reload that fallback was still present. Boot then wrote an empty `__new_chat__` fallback over it, because one `olune.draftFallback` key holds every slot. IndexedDB stayed empty. A second run showed the same overwrite, then a null fallback, then an empty composer after opening the chat.
  Fix: Keep one fallback per slot, or do not let an empty new-chat restore replace another slot's fallback. Restore the conversation draft when that chat opens.
  Verify: Type in an existing chat, reload immediately, open that chat, assert the same text returns.

F16 [Major] A stale fallback replaces newer IndexedDB text — `/agent/repos/agent/web/src/lib/offline-store.ts:663`
  Trigger: Save `NEWER-IDB` to IndexedDB. Write fallback text `STALE-FALLBACK` for the same owner and slot while no live page can rewrite it. Reload. Two tabs: tab 2 saves `TAB2-NEW`, tab 1 still holds later text `TAB1-STALE`, close tab 1, open a new page.
  Contract: Reload must restore the latest unsent draft. Older text must not replace newer saved text.
  Consequence: The composer showed `STALE-FALLBACK`. After the debounce, IndexedDB also held `STALE-FALLBACK`. `NEWER-IDB` was gone. In the two-tab close, tab 2 still showed `TAB2-NEW`, and the new page showed `TAB1-STALE`.
  Evidence: Live Chromium. `loadDraft` returns fallback text whenever owner and slot match, even when IndexedDB already has different text. `saveDraft` then writes that restored text.
  Fix: Prefer fallback text only when IndexedDB has no newer row for that slot. Give each write a timestamp or generation.
  Verify: IndexedDB `NEWER-IDB`, fallback `STALE-FALLBACK`, reload, assert the composer and storage keep `NEWER-IDB`. Repeat with two tabs and a close of the older tab.

F17 [Major] An immediate reload restores the text and drops the attached file — `/agent/repos/agent/web/src/lib/offline-store.ts:296`
  Trigger: Attach `dot.png`, type `FILE-AND-TEXT`, wait until the file chip is visible, reload at once.
  Contract: A draft keeps text, files, and tools across reload.
  Consequence: After reload the composer showed `FILE-AND-TEXT`. The file chip count was 0. IndexedDB was empty. The fallback stores `hasAttachments` and does not store the file. After restore, `hasAttachments` was false. Waiting past the debounce, then reloading, restored `FILE-AFTER-SAVE` and one file.
  Evidence: Live Chromium. Before reload the chip count was 1 and fallback `hasAttachments` was true.
  Fix: Keep files on the unload path, or keep the IndexedDB write alive until it finishes. Do not treat a text-only restore as a complete draft when a file was attached.
  Verify: Attach a file, reload before 500 ms, assert the file chip returns with the text.

F18 [Major] Account deletion leaves the draft text in localStorage — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:3691`, `/agent/repos/agent/web/src/lib/offline-store.ts:719`
  Trigger: Create an account, type `DELETE-ACCOUNT-SECRET`, delete the account, reload.
  Contract: Account deletion must not leave that person's drafts readable on the device.
  Consequence: The next guest composer was empty. IndexedDB had no row. `olune.draftFallback` still held `DELETE-ACCOUNT-SECRET` under the deleted account owner. Recreating the same email did not show the text, and the leftover fallback remained. `deleteOwnerDrafts` clears the fallback, then the identity reload fires `pagehide`, and the still-mounted composer writes the secret back.
  Evidence: Live Chromium, two runs. After delete, fallback text was `DELETE-ACCOUNT-SECRET`. After recreate, composer empty, fallback still that secret.
  Fix: Clear the composer and the fallback after `deleteOwnerDrafts`, and ignore `pagehide` writes once deletion has started.
  Verify: Delete the account, assert `olune.draftFallback` does not contain the draft text.

## F13 typing against main `661ef77`

Sixteen interleaved samples per head and chat kind, after one discarded warmup pair. Playwright `pressSequentially` of `abcdefghijklmnopqrstuvwxyz0123456789` with delay 0. Fake provider, Chromium. Review head on ports 3000/8000. Main worktree `/agent/repos/olune-main-typing` at `661ef77` on ports 3001/8001.

| Kind | Head | Wall median | Input-span median | Mean gap median |
| --- | --- | --- | --- | --- |
| New chat | this head | 334 ms | 322 ms | 9.2 ms |
| New chat | main | 279 ms | 267 ms | 7.6 ms |
| Existing chat | this head | 290 ms | 277 ms | 7.9 ms |
| Existing chat | main | 270 ms | 260 ms | 7.4 ms |

A real slowdown remains. New-chat typing is about 55 ms slower for 36 characters, about 1.6 ms extra per keystroke. New-chat wall samples on this head were 317–395 ms. Main new-chat wall samples were 251–356 ms, with one 356 ms outlier. Existing-chat typing is about 20 ms slower, about 0.5 ms extra per keystroke, and the two ranges overlap.

The author's 259–304 ms versus 209 ms on a new chat, and 201–224 ms versus 148 ms on an existing chat, used a different baseline. This run's main times are higher than those author numbers. The direction is the same: this head is still slower than main.

Cause: every persist keystroke writes `olune.draftFallback`. This head wrote that key 36 times during the 36-character type. Main wrote it 0 times. New-chat typing also calls `publishNewChatDraft` on each change so the Draft row can update through `useSyncExternalStore`. That extra new-chat work matches the larger new-chat gap. The second-round 3× gap from re-rendering the whole thread is gone.

This remaining cost is measurable. It is small enough that it is not raised as a user-facing finding.

## Attacks that held

- Account switch: account A `ACCOUNT-A-SECRET` did not appear on account B. Returning to account A restored it.
- Sign-out leftover fallback stayed under the account owner. The next guest did not see it.
- Cookie-clear leftover fallback stayed under the previous guest owner. The next guest did not see it.
- Two-tab first probes that reloaded or closed the newer tab were discarded. Those actions rewrite the fallback.

## Checks

- Head `0b6d2a9c807e058dd076ae4a780e088639403473`, fake provider, Chromium Playwright against local FE/BE.
- Manual Playwright reproductions listed in Evidence.
- Interleaved typing: 16 samples per head and chat kind.
- `origin/main` fetched at `661ef77b726b1eb10e615d7f189464ea4fdf2f6b` for F15.

Workspace: detached at the review head; no reviewed files edited. Main typing servers were started on ports 3001 and 8001. Pending checks: none for this review.

## Could not check

- Safari, a physical phone, a real tab close, a real full-disk quota, and the full CI suite.
- `drafts-review.spec.ts` was not re-run on this round. Ports 3000 and 8000 were in use by the review servers.


---

# Fourth round (head `9a9b58938e359f92fbb9325cc523af9263721797`)

Verdict: **revise**

Head: `9a9b58938e359f92fbb9325cc523af9263721797` (`cursor/drafts-and-discard-8455`)

Scope: changes since `0b6d2a9c807e058dd076ae4a780e088639403473`. Frontend review skill. No code changes, no GitHub comments, no merge. F13–F15 were settled and not remeasured. Accepted limit: a file added in the last instant before unload may be lost while its text survives.

Findings: 1 confirmed

## Earlier findings, rechecked

F12 held. Two immediate reloads of an existing chat restored `CHAT-IMMEDIATE-0` and `CHAT-IMMEDIATE-1` after reopening that chat. A new-chat immediate reload restored `HEAD-CHECK`. Typing did not write `olune.draftFallbacks`.

F16 held. Seeded stale fallback `STALE-FALLBACK` with `editedAt: 1` did not replace IndexedDB `NEWER-IDB`. Closing a stale tab after the other tab saved `TAB2-NEW` left `TAB2-NEW` on the next page. Two tabs that both edited, then reloaded, settled on the later text `EDIT-B2`.

F17 held. Attach `dot.png`, type `FILE-AND-TEXT`, reload at once. Composer restored the text and one file chip. IndexedDB held one attachment. The accepted last-instant file limit was not raised.

F18 held on one tab. Immediate account delete after `DELETE-ACCOUNT-SECRET` left the guest composer empty. localStorage and IndexedDB did not contain that secret.

Send-then-reload left the composer empty. Delete-draft-then-reload left the composer empty and the Draft row absent. Immediate sign-out hid `SIGNOUT-IMMEDIATE`. Sign-in restored it. Quota and unavailable IndexedDB restored `QUOTA-IMMEDIATE` and `NO-IDB-IMMEDIATE`.

## Findings

F19 [Major] Account deletion leaves the draft if another tab still has an edit — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:3699`, `/agent/repos/agent/web/src/lib/offline-store.ts:343`
  Trigger: Open the same account in two tabs. Type `DELETE-PENDING` and wait until it saves. In tab 2, type `DELETE-PENDING-TAB2`. In tab 1, delete the account. Close tab 2.
  Contract: Account deletion must not leave that person's drafts readable on the device.
  Consequence: After deletion, tab 1 is a guest and storage is empty. Tab 2 still shows `DELETE-PENDING-TAB2`. Closing tab 2 writes `olune.draftFallbacks` with `DELETE-PENDING-TAB2` under the deleted account owner. A later edit in the other tab also rewrote IndexedDB with `DELETE-OTHER-TAB-EDIT`. The next guest composer stays empty. The deleted account's unsent text is still on the device.
  Evidence: Live Chromium. `blockDraftWrites` is in-memory on the deleting tab only. The other tab still has the old owner and writes on hide. If tab 2 made no later edit, closing it did not restore the secret.
  Fix: Tell other tabs that this owner is deleted, and drop writes for that owner. Clear that owner's fallbacks again after the other tabs hide, or key a deletion tombstone that later loads honor.
  Verify: Two tabs, unsaved edit in the second tab, delete the account in the first, close the second, assert neither fallback nor IndexedDB contains the deleted draft text.

## Notes

- Ordering uses `Date.now()`. A one-hour backward clock step restored `CLOCK-STEP-OLD` after the user typed `CLOCK-STEP-NEW`. A tab whose clock was one hour ahead kept `CLOCK-AHEAD-OLD` over later text `CLOCK-TRUE-NEW`. A normal clock does not jump like that.
- If localStorage writes throw, an immediate reload restored an empty composer. A settled IndexedDB save still restored `LS-BLOCK-SETTLED`.
- After account switch, the other tab still showed `ACCOUNT-A-SECRET` until it reloaded. Account B did not see that text.
- Playwright close with hide handlers suppressed still restored `FAST-CLOSE-NO-HIDE` from IndexedDB. A hard renderer crash was not completed. `Page.crash` hung the first probe.
- Empty deleted tombstones remained after send, draft delete, and existing-chat reload. Those rows held no draft text.
- Instant attach-and-reload still restored `INSTANT-FILE-TEXT` and the file in this run. The accepted last-instant file limit stays accepted.

## Checks

- Head `9a9b58938e359f92fbb9325cc523af9263721797`, fake provider, Chromium Playwright against local FE/BE.
- Manual Playwright reproductions listed above.

Workspace: detached at the review head; no reviewed files edited. Pending checks: none for this review.

## Could not check

- Safari, a physical phone, a completed renderer crash, and the full CI suite.
- `drafts-review.spec.ts` was not run. Ports 3000 and 8000 were in use by the review servers.


---

# Fifth round (head `fccacef035aa5622d7e1aa1063977de64f5f34dc`)

Verdict: **revise**

Head: `fccacef035aa5622d7e1aa1063977de64f5f34dc` (`cursor/drafts-and-discard-8455`)

Scope: changes since `9a9b58938e359f92fbb9325cc523af9263721797`. Frontend review skill. No code changes, no GitHub comments, no merge. Everything except F19 and the new owner-marker block was settled.

Findings: 1 confirmed

## F19, rechecked

Deletion held on two real tabs. After delete, the other tab composer cleared. Closing that tab left no `DELETE-PENDING` or `DELETE-PENDING-TAB2` in fallback or IndexedDB. A later edit `DELETE-OTHER-TAB-EDIT` did not persist. A tab that missed BroadcastChannel and storage events still showed `DELETE-MISS-TAB2`, and neither the later edit nor the close wrote that text.

Sign-out held for the same two-tab paths. Closing the other tab kept `SIGNOUT-TAB2` in IndexedDB. Sign-in restored it. A later edit `SIGNOUT-OTHER-TAB-EDIT` did not persist. Sign-in still saved `SIGNOUT-AFTER-LOGIN`. A tab that missed the notice still showed `SIGNOUT-MISS-TAB2`. The later edit did not persist. Sign-in restored `SIGNOUT-MISS-TAB2`.

The marker `olune.draftOwnersRevoked` held hex hashes only. It did not contain draft text, the account email, or the raw owner string.

## Other paths that kept drafts

- Sign-in to a different account hid `ACCOUNT-A-DRAFT`. That account later restored it. Account B saved `ACCOUNT-B-DRAFT`.
- Guest use after sign-out saved and restored `GUEST-AFTER-SIGNOUT`.
- A guest who signed up kept `GUEST-THEN-SIGNUP` on the new account key.
- Cookie clear without sign-out hid the account draft from the next guest. The guest saved and restored `GUEST-AFTER-EXPIRE`. Sign-in restored `EXPIRE-KEEP`. No revoke marker was written.

## Findings

F20 [Major] After sign-in, a tab that stayed open still cannot save a draft — `/agent/repos/agent/web/src/lib/offline-store.ts:434`, `/agent/repos/agent/web/src/lib/offline-store.ts:447`
  Trigger: Open the same account in two tabs. Sign out in tab 1. Sign back in on tab 1. Type `RELOGIN-TAB2-AFTER` in tab 2. Reload tab 2.
  Contract: Signing back in to the same account must not cost that person a draft.
  Consequence: Tab 1 restored `RELOGIN-KEEP`. Tab 2 accepted the typed text. IndexedDB still held `RELOGIN-KEEP`. After reload, tab 2 showed `RELOGIN-KEEP`. `RELOGIN-TAB2-AFTER` was gone.
  Evidence: Live Chromium, two runs. Sign-out writes the hashed marker and the other tab sets `draftWritesBlocked`. Sign-in calls `restoreDraftOwnerWrites` only in the tab that binds the account. The other tab keeps `draftWritesBlocked` true, so `draftWritesAreBlocked()` stays true after the marker is gone. Focus and visibility checks only drop the composer while the owner is still revoked.
  Fix: When the marker for this owner is removed, clear `draftWritesBlocked` in every tab and let that tab save again. Broadcast the restore the same way as the revoke.
  Verify: Two tabs, sign out, sign in on the first tab, type in the second tab, reload, assert the new text returns.

## Notes

- A tab that missed the cross-tab notice still showed the old draft until reload. Writes from that tab stayed blocked.
- After deletion, a later edit could still appear in the other tab composer. Storage did not keep that text.

## Checks

- Head `fccacef035aa5622d7e1aa1063977de64f5f34dc`, fake provider, Chromium Playwright against local FE/BE.
- Manual Playwright reproductions listed above.

Workspace: detached at the review head; no reviewed files edited. Pending checks: none for this review.

## Could not check

- Safari, a physical phone, and the full CI suite.
- `drafts-review.spec.ts` was not run. Ports 3000 and 8000 were in use by the review servers.


---

# Sixth round (head `0331428bab01602cc28acec3b4118072e04def8a`)

Verdict: **accept**

Head: `0331428bab01602cc28acec3b4118072e04def8a` (`cursor/drafts-and-discard-8455`)

Scope: changes since `fccacef035aa5622d7e1aa1063977de64f5f34dc`. Frontend review skill. No code changes, no GitHub comments, no merge. Everything except F20, F19, and the marker typing cost was settled.

Findings: none

## F20

Held with the notice arriving. Two real tabs. Sign out cleared the other tab. `WHILE-BLOCKED` did not persist. Sign-in restored `BEFORE-SIGNOUT` on tab 1. Tab 2 saved `AFTER-RELOGIN`. Reload restored `AFTER-RELOGIN`. `BEFORE-SIGNOUT` did not return after that later edit. `WHILE-BLOCKED` did not return.

Held with the notice missed. The other tab stubbed BroadcastChannel and storage events. After sign-out it still showed `BEFORE-SIGNOUT` after a 1.5 s wait. Filling `WHILE-BLOCKED` cleared that composer. `WHILE-BLOCKED` did not persist. After sign-in, a hide and pagehide still left `BEFORE-SIGNOUT` in storage and did not store `WHILE-BLOCKED`. Tab 2 then saved `AFTER-RELOGIN` and restored it on reload.

## F19

Held with the notice arriving and missed. Deletion left no `DELETE-KEEP`, `DELETE-BEFORE`, or `DELETE-WHILE-BLOCKED` after a later edit or after closing the other tab. Sign-out close kept `OUT-BEFORE` and did not persist `OUT-WHILE-BLOCKED`. Sign-in restored `OUT-BEFORE`.

## Author table-driven test

`web/tests/e2e/drafts-review.spec.ts` `F20 two-tab identity changes follow the shared owner marker` does open a second page, type on that page, change identity on the first page, and type again on the second page. The missed-notice rows stub BroadcastChannel and storage listeners on the second page. The same-account rows reload the second page and assert `F20-AFTER-RELOGIN`. The table does not close the second tab. The earlier F19 tests still close that tab. A separate `F20 after sign-in the other tab can save again` case also uses two pages.

## Typing cost

Eight new-chat samples of `abcdefghijklmnopqrstuvwxyz0123456789` with delay 0. Wall median 360 ms, range 322–412 ms. Median key gap 9 ms. Each sample read `olune.draftOwnersRevoked` 72 times. Round 3 on `0b6d2a9` had new-chat wall median 334 ms and gap 9 ms. The marker check adds no noticeable typing cost.

## Notes

- A tab that missed the notice still showed the pre-sign-out text until the next edit, sign-in, or reload. The next edit cleared that composer. Storage did not keep the blocked edit.
- The 32-bit owner hash can collide in theory. No collision appeared in these runs.

## Checks

- Head `0331428bab01602cc28acec3b4118072e04def8a`, fake provider, Chromium Playwright against local FE/BE.
- Manual Playwright reproductions listed above.
- A second F20 run waited 1.5 s after sign-out and hid the other tab after sign-in.
- Typing: 8 samples.

Workspace: detached at the review head; no reviewed files edited. Pending checks: none for this review.

## Could not check

- Safari, a physical phone, and the full CI suite.
- `drafts-review.spec.ts` was not run. Ports 3000 and 8000 were in use by the review servers.
