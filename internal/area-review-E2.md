---
cursor:
  subagentId: "bc-94253b64-02a3-502d-ae24-3bb0982fdb23"
---

# Area E2 review: sign-in, share, memory, templates, models, shortcuts, activity

Verdict: **Revise**

Head checked: `5c0b1ca55e30f4182a557ea367b239dbdc39ea3b`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/528
Branch: `cursor/glass-e2-dialogs-e8e9`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The PR paints the E2 glass dialogs behind `?glass=1`. Guests see "Sign in to use Web Search and Deep Research." The guest-chats warning appears on Sign In when the guest has chats. Share create, copy, wide preview, and remove-with-confirm work with the mouse. Memory, templates, shortcuts, activity, and models keep their current ids while those surfaces are on. Flag-off first load stays under 380 KB gzip, CSS is unchanged, and no E2 glass chunk is on that first load.

Seven blocking defects remain. Escape on a dirty Account dialog hides the dialog and parks Discard Changes? in the top-left corner; Keep Editing does not bring Account back. Tab leaves the wide Share popover. Escape on the phone Shared Page closes the whole Share sheet. A late Account glass chunk replaces the current Sign in dialog and drops typed email. Use Memory off hides Add a fact and the saved facts. A failed Remove Link closes the confirm. A failed Delete Fact closes the confirm.

## What was checked

Live Chromium and WebKit, `?glass=1`, with real clicks and keys: phone 390×844, tablet 820×1180, wide 1440×900, Light and Dark. Prototype scenes `#signin` `#share` `#memory` `#models` `#shortcuts` `#settings` from `docs/web-redesign/index.html`. Production builds of this head and of `main` for first-load size. The PR diff is the ten E2 files only: the eight glass bodies, `dialogs-e2-glass.css`, and `dialogs-e2-glass.spec.ts`.

Settings chrome is still the current dialog. That belongs to E1. Nested E2 bodies render inside it.

Prototype wide Account measured 400×308, radius 26 px, Chromium and WebKit. Settled glass Account measured width 400 px, radius 26 px. Height is 332 px without the guest-chats line, and 386 px with it, because the glass dialog adds the tools line the prototype Account-menu scene omits.

## Findings

F1 [Major] Dirty Account Escape hides the dialog and parks Discard Changes? in the corner — `web/src/components/chat/auth-dialog-glass.tsx:140`, `web/src/components/ui/dialog-glass.tsx:128`
  Trigger: Open Account with `?glass=1`, type an email, press Escape.
  What happened: Discard Changes? opens at x=12, y=12, 320×157.5. The Account dialog stays in the DOM with opacity `0`. Keep Editing closes the confirm and leaves Account at opacity `0`. The typed email is still in the hidden field. Chromium and WebKit, wide Light.
  Contract: Escape on a dirty Account must ask first and keep the Account dialog. Focus must stay in the top layer. ConfirmGlass positions from its trigger; the trigger here is a hidden off-screen button, so the confirm has no real anchor.
  Cause: `handleOpenChange(false)` sets `discardOpen` and returns without calling `onOpenChange(false)`. `DialogGlass` still runs `motion.onOpenChange(false)` first, so the dialog animates closed while the parent keeps `open={true}`.
  Fix: Keep Account visible while Discard is open. Give ConfirmGlass a real anchor on the Account dialog, or centre the confirm. After Keep Editing, Account must be visible again with the typed text. Shared DialogGlass should not start the close motion when the parent refuses the close.
  Verify: Type in Email, Escape, Account still visible, Discard centred or anchored, Keep Editing restores the same Account dialog and text. Escape on Discard closes only Discard.
  Screenshots: `media/area-review/E2/chromium-wide-light-app-signin-discard-opacity.png`, `chromium-wide-light-app-signin-keep-editing.png`.

F2 [Major] Tab leaves the wide Share popover — `web/src/components/chat/share-dialog-glass.tsx:447`, `web/src/components/ui/popover-glass.tsx:166`
  Trigger: Open Share Chat on a wide window and press Tab.
  What happened: Focus moved to Create Link on open, then Tab walked Skip to message, Collapse sidebar, New chat, Search conversations, and the rest of the page. Chromium and WebKit. After that walk, Create Link was no longer clickable.
  Contract: Focus moves into each dialog, stays there, and returns to the opener on close. Wide Share is a popover by its button.
  Cause: Wide `PopoverGlassContent` traps Tab only when `asSheet` is true. Share opens with no trigger, so the primitive never treats the popover as a focus scope.
  Fix: Shared `PopoverGlass` needs an anchor and a wide Tab trap, the same way the phone sheet already traps Tab. Until then the wide Share popover is not keyboard-safe.
  Verify: Open Share, Tab cycles inside the popover, Escape closes it, focus returns to Share chat.
  Screenshot: `media/area-review/E2/chromium-wide-light-app-share.png`.

F3 [Major] Phone Shared Page Escape closes Share — `web/src/components/chat/share-dialog-glass.tsx:433`
  Trigger: Phone Share sheet, Create Link, Preview Shared Page, Escape.
  What happened: The iframe showed the shared chat. Escape closed both Shared Page and Share Chat. The Back control named Share Chat did return to the Share sheet. Chromium and WebKit.
  Contract: Phone preview is a page inside the sheet. Escape closes only the top layer.
  Cause: Preview swaps the sheet body. It does not push a DialogGlass page, so Escape closes the dialog. DialogGlass pops a page only when sheet-page depth is greater than 1.
  Fix: Push Shared Page as a sheet page, so Escape and Back both return to Share Chat.
  Verify: Phone preview, Escape shows Share Chat with the same link. Back still works.
  Screenshot: `media/area-review/E2/webkit-phone-light-app-share-preview-settled.png`.

F4 [Major] Late Account glass chunk drops typed email — `web/src/components/chat/auth-dialog-glass.tsx:82`, `web/src/components/chat/settings-account-area.tsx:38`
  Trigger: Hold the Account glass chunk, open Sign in with `?glass=1`, type `late@example.com` in the current dialog, then release the chunk.
  What happened: The current Sign in dialog was on screen and accepted the email. After the chunk arrived, Account replaced it with an empty Email field. One dialog remained. Chromium and WebKit.
  Contract: A late glass chunk must leave a working page, with no lost text.
  Cause: The mount swaps the current dialog for `AuthDialogGlass` as soon as the chunk publishes. The glass dialog starts with empty email and password, and it ignores the `current` component.
  Fix: Keep the typed values across the swap. The mount is not an E2 file. Exact shared change: while Sign in is already open, keep the current dialog until it closes, or pass the current email, password, and mode into `AuthDialogGlass` and seed that state. Do not remount an empty Account over a filled form.
  Verify: Type in the current dialog, let the glass chunk arrive, Email still holds the typed text, and only one dialog is present.
  Screenshots: `media/area-review/E2/chromium-wide-light-app-signin-late-chunk.png`, `webkit-wide-light-app-signin-late-chunk.png`.

F5 [Major] Use Memory off hides Add a fact and the saved facts — `web/src/components/chat/memory-dialog-glass.tsx:245`, `web/src/components/chat/memory-dialog-glass.tsx:293`
  Trigger: Open Memory with Use Memory off. Also: save a fact, then turn Use Memory off.
  What happened: Add a fact count 0, fact count 0. After saving "I prefer metric units." and turning memory off, the list disappeared. Chromium and WebKit. Flag off, the current Memory tab still shows `memory-add-input` and `memory-add-button` while memory is off.
  Contract: Current Memory always shows the add field, Add fact, and the fact list. Build-spec E2 keeps every current `memory-*` id with its function. The prototype hides the list and the plus action while memory is off.
  Cause: Glass renders Add a fact, the empty state, and the fact list only when `memoryEnabled` is true.
  Fix: Keep Add a fact and the saved facts available while memory is off, matching current and the spec id rule. The prototype hides them; the spec keeps the current ids with their function.
  Verify: Memory off still shows Add a fact. A saved fact stays visible and editable after Use Memory is turned off.
  Screenshots: `media/area-review/E2/chromium-wide-light-app-memory-off.png`, `chromium-wide-light-app-memory-off-with-fact.png`.

F6 [Major] Failed Remove Link closes the confirm — `web/src/components/ui/confirm-glass.tsx:193`, `web/src/components/chat/share-dialog-glass.tsx:299`
  Trigger: Create a share link, Remove Link, confirm, and make `DELETE /api/conversations/:id/share` return 500.
  What happened: Confirm count went to 0. The public link stayed. The share body showed `HTTP 500 with unexpected body shape.` Chromium and WebKit. Current share keeps the confirm open and shows the error there.
  Contract: Remove asks first. A failed remove must leave a way to retry from that confirm, as current does.
  Cause: ConfirmGlass closes, then calls `onConfirm`. `handleRevoke` writes `revokeError` onto the share body after the confirm is already gone.
  Fix: Keep the confirm open until revoke succeeds, and show the error on that confirm. Shared ConfirmGlass needs a path that does not close before the action finishes, or share must reopen the confirm on failure.
  Verify: Failed Remove Link leaves the confirm open with the error. The link stays until a successful remove.
  Screenshots: `media/area-review/E2/chromium-wide-light-app-share-revoke-fail.png`, `webkit-wide-light-app-share-revoke-fail.png`.

F7 [Major] Failed Delete Fact closes the confirm — `web/src/components/chat/memory-dialog-glass.tsx:157`, `web/src/components/ui/confirm-glass.tsx:193`
  Trigger: Edit a fact, Delete Fact, confirm, and make `DELETE /api/account/memory/:id` return 500.
  What happened: Confirm count went to 0. The edit page stayed, with `Couldn't delete that fact. Please try again.` Chromium and WebKit. Current keeps the confirm open and shows that error there.
  Contract: Delete asks first. A failed delete must leave the confirm and the error together, as current does.
  Cause: ConfirmGlass closes before `handleDelete` runs. The catch writes the error onto the edit page.
  Fix: Keep the delete confirm open until the delete succeeds, and show the error on that confirm.
  Verify: Failed Delete Fact leaves Delete this fact? open with the error. The fact stays.
  Screenshots: `media/area-review/E2/chromium-wide-light-app-memory-delete-fail.png`, `webkit-wide-light-app-memory-delete-fail.png`.

## Workarounds

1. **Share popover self-position.** Safe for placement, not safe to ship as the keyboard surface. Live Chromium and WebKit: 380 px wide, at x=1005 y=56 under Share chat at 1440×900, opacity 1. It stayed on screen at 1440, 820, 768×700, and 900×520, and after a wheel scroll. Crossing to 390 became a sheet. The rAF loop and the missing trigger are still a local stand-in. Shared change: add an `anchor` to `PopoverGlass` / `PopoverGlassContent`, pass the Share chat button, and trap Tab on wide popovers. Then delete `placeWideSharePopover`.

2. **`--z-menu: 60` while Memory or Templates is mounted.** Safe to ship as a temporary nest. Current Settings is z-50. ConfirmGlass is `--z-menu` 45. With the bump, Delete this fact? and Delete "Standup"? painted above Settings; `elementFromPoint` hit the confirm. `--z-menu` was 45 on the home page, 60 on Memory, 45 on Activity, 45 after Settings closed. Settings is modal, so Chat menu and the composer were not open. Preferred shared change: give `ConfirmGlassContent` a z-index above dialogs, for example `calc(var(--z-full) + 1)`, and drop the E2 `:has` rule.

3. **ConfirmGlass test ids stamped after open.** The ids appeared in live use: `share-revoke-cancel`, `share-revoke-confirm`, `memory-delete-cancel`, `memory-delete-confirm`. The stamp reads the first `[data-slot="confirm-content"]` and gives up after 30 frames. That is not safe as the long-term contract. Shared change: add `cancelTestId` and `actionTestId` (or one `testIds` object) to `ConfirmGlassContent`, and set them on the two buttons. Then delete the stamp effects.

## Extra checks

**Guest lines.** Guests see "Sign in to use Web Search and Deep Research." Opening Account from the Account menu shows that line. After a guest chat, Sign In also shows "Chats you started as a guest will be deleted. To keep them, create an account." Create Account hides that warning. Current `main` Account does not show either line; the glass dialog adds them. The prototype Account-menu scene shows the deleted-chats line and does not show the tools line. Build-spec puts the tools line on sign-in for Web Search or Deep Research. Showing the tools line on every guest Account open matches the review ask. It is listed below as non-blocking against the prototype.

**Share flow.** Mouse path on wide Chromium and WebKit: Create Link, Copy Link became Copied, Preview Shared Page opened `/share/<token>` in a new page, Remove Link asked first, Escape closed only the confirm, Cancel kept the link, Remove Link then returned Create Link. The address keeps the name `Public share link`. Phone Share is a sheet. Phone preview is an iframe of the shared page. A failed remove is F6.

**Focus and Escape.** Empty Account: focus starts on Close, Tab stays inside, Escape closes, focus returns to Account menu. Share close returns focus to Share chat. Memory delete confirm: Escape closed the confirm and left Settings open, Chromium and WebKit, after a 500 ms wait. Shortcut capture: Escape cancelled capture and left Settings open. Dirty Account and phone preview fail as F1 and F3. Wide Share Tab fails as F2.

**Memory Escape after save.** `memory-dialog-glass.tsx` calls `goList()` after a successful save, which clears the page and the draft, so dirty goes false. Live Chromium and WebKit: save a fact, Escape immediately, Discard Changes? did not open, Settings closed. The glass file does not have that leftover-dirty bug.

**Flag off.** `data-glass` absent. Account title is Sign in. Current dialog, no `auth-dialog-glass` mount. Current Memory still shows the add field while memory is off. Production first load of `/`:

| Build | Scripts | JS gzip | CSS gzip |
| --- | --- | --- | --- |
| `main` `cd78ab74` | 21 | 386983 bytes (377.9 KB) | 26821 bytes (26.2 KB) |
| this head | 21 | 388236 bytes (379.1 KB) | 26821 bytes (26.2 KB) |

This PR adds 1253 bytes gzip of first-load JavaScript over `main` (1.2 KB). CSS is unchanged. The 21 first-load scripts do not contain `auth-dialog-glass`, `share-dialog-glass`, `memory-dialog-glass`, `dialogs-e2-glass`, or the other E2 glass names. The assignment figure 379.4 KB is the same budget check; this rebuild measured 379.1 KB, still under 380 KB.

## What held

Account title is Account, with Sign In and Create Account as a switch. Show entered text is 44×44 on the phone. Wide Account is 400 px, radius 26 px, matching the prototype dialog. Dark settled Account uses the gold Sign In fill. Phone Account is a sheet with Sign In on screen after the motion settles. Reduced motion still opens Account.

Share copy matches the prototype: "Anyone with the link can read this chat. Costs and usage are hidden." Created state shows Public link, Copy Link, Preview Shared Page, Remove Link. Wide Share sits by its button. Dark phone Share is a sheet with Create Link.

With Use Memory on, empty copy is "Add a fact with the plus button." Add, save, edit, and delete-with-confirm work. Templates add and list. Shortcuts rebind with no customize step; reserved Escape cancels capture. Activity keeps `activity-switch-route`. Models keep `data-policy`, peak prices, and the unavailable policy text.

`dialogs-e2-glass.spec.ts` covers the guest lines, share create/remove ids, memory save, templates, shortcuts, activity, models, and the phone share sheet. It does not cover dirty Account discard, wide Share Tab, phone preview Escape, a late Account chunk, memory off, or failed revoke and delete. CI on this head: `api`, `changes`, `web-coverage-shard (1/4)` and `(3/4)` succeeded. The other e2e and coverage shards were still queued at review time.

## Non-blocking

- Guest Account opened from the Account menu shows the tools line. The prototype `#signin` scene does not. Build-spec shows that line when sign-in is for the tools.
- The thread passes only the first sentence. "Your message will be here when you're back." is not shown when the composer has a draft.
- Settings chrome is still the current dialog. Memory and templates put Add in the body because the E1 header plus is not there yet.
- Empty Memory copy still says "plus button" while the visible control is Add a fact.
- Wide Share popover has no Close button. Escape and an outside click still close it with the mouse path.
- Current `main` Account has no guest-chats warning. The glass dialog adds the spec line.
- Glass Account with the tools line is taller than the prototype 308 px dialog. Width and radius match.
- Share glass discards `conversationTitle`. Current description names the chat. The prototype Share Chat scene does not show the title.
- Empty model directory omits "No provider routes are configured." Live directory had providers, so this path was read in code.
- `KeyCapsGlass` `variant="row"` draws the caps with no `+` separators. Current row caps insert `+`.
- Memory delete confirm says "Delete this fact?" and does not name the fact. Current names a short prefix of the fact.

## Screenshot folder

Paired shots are under `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/E2/`. Names use `{browser}-{size}-{scheme}-{app|proto|flagoff}-{scene}.png`.
