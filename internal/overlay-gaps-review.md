---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# Overlay gaps review: `cursor/glass-overlay-gaps-58f2`

**Verdict: revise.**

Head `fe8722e69ddaaf220268940df19fa7d8d2e0a9e6`. Base is PR 490 head `e3c6130502810ba96deaed0c74ac35b638a20002`. Only the follow-up commit was reviewed. bc-95f92251 reviews 490 itself.

Lab: `next dev` gallery on ports 3012 (this head) and 3013 (490). Chromium Playwright, 390×844 and 1280×800. Measured 27 Dec 2026 morning SGT. No code changes, no GitHub comments, no merge.

Contract: `internal/foundation-visual-review.md`, section "Follow-up PR: exact behaviour". Author notes: `internal/pr490-shared-ui-measurements.md`.

## Findings

Five merge blockers. Phone confirmations and phone context lift are unusable. Two focus and page-stack rules also fail.

### F1 [Blocker] Phone confirmation content sits above the window

- Trigger: At 390×844, open Delete chat. The trigger sits at y 632.
- Contract: Section C. The plate grows over its button. Width `min(300, W − 32)`. First focus is the box.
- Consequence: The title, Delete, and Cancel are above the top of the window. A pointer cannot reach Cancel. Playwright reports Cancel as outside the viewport.
- Evidence: Plate box x 20, y 4, 300×20. Title y −200. Delete y −110. Cancel y −50. Screenshot `/tmp/confirm-phone-top.png` shows no plate. Wide 1280 confirmation is on screen, with Cancel focused. See `/tmp/confirm-wide.png`.
- Cause: `readSafeArea()` treats a zero-height probe as a full-window bottom inset. The probe sets `top` and `bottom` to `env(safe-area-inset-*)` and `height: 0`. In this Chromium the box is top 0, bottom 0, so the bottom inset becomes 844. Then `bot = H − 844 − 8`, and menu height becomes negative. Placement clamps the box to 20 px. A confirmation whose button is in the lower half opens upward, and the list is pinned to the bottom of that 20 px box, so the content leaves the window.
- The same safe-area read is already on 490. Ordinary 490 phone menus also rest at height 20, but a downward list still paints its rows. This commit newly uses the upward phone path for confirmations.
- Fix: Measure the safe-area insets from the used `top` and `bottom`, not from a collapsed box. Then place the plate from the real content height.
- Verify: At 390, Delete chat shows the title and both buttons inside the window, over the button.

### F2 [Blocker] Phone context lift moves the row to the top and hides the menu

- Trigger: At 390×844, right-click or long-press Right-click menu. The row sits at y 632, height 44. A two-row menu fits below it.
- Contract: Section B. Keep the copy on the row when the menu fits below or above. Move the copy up only when neither fits. The menu sits 10 px below or above the copy.
- Consequence: The copy jumps to y 4. Pin is at y −76 and Delete is at y −30. The dim covers the page. The menu rows are off screen.
- Evidence: Rest transform `translateY(-640px) scale(1.015)`. Frames show the copy leave y 644 and reach y −3 while the menu box stays 20 px high and the list stays pinned to the bottom. Screenshot `/tmp/lift-again.png`. Escape, including Escape 80 ms after open, removes the copy, the dim, and the host, and restores the row. Resize from 844 to 700 during the open lift left the copy at the top and the rows off screen.
- Cause: The same safe-area height makes `measureLiftMenu` decide that the menu fits neither below nor above, then clamps the copy to the top. The list opens upward from the 20 px box.
- Fix: Same safe-area repair as F1, then place the copy and the menu from the real menu height.
- Verify: With the row near the bottom and a short menu, the copy stays on the row and Pin and Delete stay inside the window.

### F3 [Blocker] Phone confirmation focuses Delete, not the plate

- Trigger: Open Delete chat at 390. Read focus at 20, 40, 80, 200, and 500 ms.
- Contract: Section C. Phone first focus is the box itself. Wide first focus is Cancel.
- Consequence: A keyboard user lands on the destructive action.
- Evidence: All five samples focused the Delete button. The plate does call `focus()` after 30 ms. The menu then moves focus to the first button. Wide confirmation focused Cancel.
- Fix: Keep focus on the plate after the menu finishes its own focus move.
- Verify: After open, `document.activeElement` is the `alertdialog` plate.

### F4 [Blocker] Reduce Motion page push leaves focus on the document body

- Trigger: Emulate Reduce Motion, open the paged sheet, choose Usage.
- Contract: Section D. After a push, focus goes to the sheet. Reduce Motion swaps the page at once.
- Consequence: Focus leaves the sheet. The next key goes to the page behind it.
- Evidence: After the push, `document.activeElement` was `BODY`. The current pane transform was the identity matrix, so the swap itself was immediate. With motion on, the same push focused the dialog.
- Cause: `push` focuses the dialog only when Reduce Motion is off.
- Fix: Move focus to the sheet after a push in both motion modes.
- Verify: With Reduce Motion, Usage leaves focus inside the sheet.

### F5 [Blocker] A popped sheet page is removed before the slide ends

- Trigger: Open Usage, then Back to Settings.
- Contract: Section D. The leaving page slides out. Remove a popped pane when the spring ends.
- Consequence: Usage disappears at once. Settings slides back from about −92 px. The leave motion is missing.
- Evidence: 20 ms after Back, the pane list had one entry and no Usage text. Later frames only show Settings returning to x 0.
- Cause: `pop` slices the stack in the same update that starts the spring. The leaving pane unmounts before it can slide.
- Fix: Keep the popped pane mounted until the spring ends, then remove it.
- Verify: During Back, both panes stay mounted, and Usage leaves to the right.

## Checks that held

- Phone submenu: one menu. Keyboard Enter on Move to shows Back and Archive, hides Rename, and moves focus to the menu. ArrowDown moves to Back. Back restores Rename. Archive closes the whole menu. Escape from the submenu returns focus to Open menu. Wide Move to still opens a side menu, with two menus and no Back row.
- Sheet pages with motion on: push slides, the non-current pane is inert, focus goes to the dialog, and the Back control is named "Back to Settings". Escape and browser Back each return to Settings and leave the sheet open. Escape on Settings closes the sheet. Resize from 844 to 700 during a push left Usage current, Settings inert, and Back to Settings present.
- Confirm names: `role="alertdialog"`, accessible name "Delete conversation?". Tab and arrows stay on Cancel and Delete. Escape and a tap outside close the plate and return focus to Delete chat.
- Lift input: touch hold of 520 ms lifts and opens the menu. A move of more than 4 px cancels the press. Right-click also lifts on the phone. A mouse hold on the phone does not open the menu. Wide right-click opens Pin with no lift. The copy is `aria-hidden`. The original row is `visibility: hidden` until close.
- Reduce Motion: submenu, lift, confirmation, and page swap appear without waiting for a spring. Lift still places the copy at the top, which is F2.
- Existing wide dialog, menu, and context menu still open. Gallery still passes the old dialog and menu props.

## Sheet flick and `actionsRef`

Both changes fix faults that 490 has on its own.

- Fast grabber flick: on 490, the sheet moved during the drag from top 574 to 332, then settled back at 574 with label `Expand sheet`. On this head, the same drag ended at top 10 with label `Make sheet smaller`. 490 computes release velocity from the last move to pointerup only. This head keeps the last move velocity when pointerup comes within 90 ms. The new flick test fails on 490 and passes on this head.
- Caller `actionsRef`: 490 `DialogGlass`, `MenuGlass`, and `PopoverGlass` discard the caller ref with `void actionsRef` and pass only the motion ref. This head writes both refs through `useForwardedActionsRef`. The gallery has no caller ref, so this check is from the source, not from a runtime caller. Phone `MenuGlassSub` still drops `onOpenChange` and `actionsRef`, because the phone path returns `PhoneMenuSub` and does not mount the submenu root.

## Tests

The follow-up tests fail on 490 and pass on this head:

- `fast grabber flick expands the sheet`
- `phone submenu fills the same menu and Back restores it`
- `phone context menu lifts the pressed row`
- `confirmation is a plate anchored to its button`
- `sheet pages slide and Back returns to the first page`
- `Reduce Motion jumps confirm, lift, submenu, and sheet pages`

On 490 the flick test failed with `Make sheet smaller` missing. The submenu test failed with Back missing. The lift tests failed with `.g-lifted` count 0. The confirm and paged-sheet tests timed out because those gallery controls are absent.

Those passing tests do not catch F1, F2, F4, or F5. The confirm test checks role and button names, and Playwright still counts an off-screen button as visible. The lift test checks that a copy exists, not where the copy or the rows sit. The Reduce Motion test does not read focus after a page push. The page test does not keep the leaving pane during Back.

The full `ui-glass.spec.ts` suite was not run. Playwright starts its own API on port 8000 and will not reuse a server. Port 8000 was already serving the leftover fake API. The overlay tests ran against the gallery already on port 3012, and the same tests ran against 490 on port 3013.

## Spec gaps that are not separate blockers

- Section D asks for a Discard Changes confirmation when a page has unsaved text. `SheetGlassPages` has no unsaved flag and does not open that confirmation. The gallery pages have no text field.
- Section C asks a confirmation that follows a menu to close the menu, then open 60 ms later on the same button. The gallery has no such path.

## Pre-existing

- `readSafeArea()` on 490 already returns a bottom inset equal to the window height when the inset is 0. Phone menus on 490 already rest at height 20. Downward 490 menus still show their rows. This commit did not introduce that measurement. It did put confirmations and lift menus on the upward path that the bad height makes unusable.

## Could not verify

- Real iPhone safe-area insets, where `env(safe-area-inset-bottom)` is not 0.
- WebKit.
- Frame-by-frame spring curves against the prototype pictures.
- A runtime caller `actionsRef`, because the gallery does not pass one.
- The full Playwright suite, including flag-off bootstrap, while port 8000 stayed occupied.

## Workspace

The review head stayed at `fe8722e`. The 490 comparison used a detached worktree at `/tmp/review-490-e3c6130`.
