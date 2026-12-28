---
cursor:
  subagentId: "bc-b8e113b9-62fa-534f-bd84-b73e1b18ed0e"
---

# Overlay gaps review 2: `cursor/glass-overlay-gaps-58f2`

**Verdict: accept.**

Head `5909aaf45bd05a707d3990e5bf06491be8a02216`. Base is PR 490 head `2145f0d5c76ed2c2a0db45ab275a08629df061fb`. Only the diff `2145f0d...5909aaf` was reviewed: 15 files, +1843 / −80. Earlier blockers F1 to F5 are in `internal/overlay-gaps-review.md`. Builder notes are in `internal/overlay-gaps-shared-audit.md`. Design rules are in `docs/web-redesign/build-spec.md`, including section 15. Overlay contract A to D is in `internal/foundation-visual-review.md`.

Lab: webpack `next dev` gallery on ports 3012 (head), 3013 (490), and 3014 (pre-fix `1a227b4`). Fake API on 8000. Chromium and WebKit. Phone 390×844 and wide 1280×800. Touch, mouse, and keyboard. Measured 27 Dec 2026 morning SGT. No product edits, no GitHub comments, no merge.

No merge blocker remains. F1 to F5 hold on this head. The newer shared parts work. Smaller points are listed after the checks.

## F1 to F5

All five earlier blockers are fixed on this head, in Chromium and in WebKit.

### F1 Phone confirmation stays on screen

- Trigger: 390×844, Delete chat. The trigger sits near y 632.
- Head rest: Chromium plate 300×232 at left 20, top 280, bottom 512. Title y 308. Delete y 398. Cancel y 458. WebKit rest: 300×232 at left 12.8, same vertical box. Title, Delete, and Cancel stay inside the window.
- First open frames are smaller while the plate grows. At t 0 WebKit still shows a 147×74 box. By 50 ms the plate is about 302×234, and the content is on screen.
- Resize from 844 to 700 while the plate is open: top 284, bottom 536, Cancel bottom 512, window 700. The plate stays on screen in both browsers.
- Cause of the old fault: `readSafeArea()` treated a collapsed probe as a full-window bottom inset. Head measures used `top` and `bottom` of a stretched probe (`glass-overlay-motion.tsx` 402–417). PR 490 at `2145f0d` already has that measurement. The first overlay commit `1a227b4` already places the plate on screen. The new geometry test passes on `1a227b4`.

### F2 Phone context lift keeps the copy on the row

- Trigger: 390×844, right-click Right-click menu. The row sits at y 468, height 44. A two-row menu fits below it.
- Head: copy stays at y 468. Pin y 530–576. Delete y 576–622. Both rows stay inside 844. Same numbers in Chromium and WebKit.
- Resize from 844 to 700 while the lift is open: copy y 468, Pin y 530, Delete bottom 622. Rows stay on screen.
- Escape, including Escape 80 ms after open, removes the copy and the dim and restores the row.

### F3 Phone confirmation focuses the plate

- Head: at 0, 50, 100, 200, 350, 500, 800, and 1200 ms, `document.activeElement` is the `alertdialog` plate. Chromium and WebKit.
- Wide 1280 confirmation still focuses Cancel.
- Pre-fix `1a227b4` focuses Delete. The new test `phone confirmation stays on screen and focuses the plate` fails there with `Expected: true Received: false` on the plate-focus poll. Head keeps focus with delayed `focus()` and `keepPlate` (`confirm-glass.tsx` 115–160).
- After Tab, focus moves between Delete and Cancel only. A later click on Delete closes the plate and returns focus to Delete chat, in both browsers.

### F4 Reduce Motion page push keeps focus in the sheet

- Head: Reduce Motion, open the paged sheet, choose Usage. Focus stays inside the dialog. Current pane transform is the identity matrix.
- Pre-fix `1a227b4` leaves focus outside the sheet. The Reduce Motion test fails there at `focusedInSheet`. Head calls `focusSheet()` after a push in both motion modes (`sheet-pages-glass.tsx` 144–163).

### F5 Leaving pane stays until the spring ends

- Head, Chromium and WebKit: 20 ms after Back, two panes stay mounted. Usage slides toward the right. Settings returns from the left. At 700 ms only Settings remains, at x 0.
- Pre-fix `1a227b4`: 20 ms after Back, one pane remains, Usage is gone, Settings sits at about −92 px. That is the old F5 fault.
- Head keeps the popped pane in `leaving` until `spring.done` (`sheet-pages-glass.tsx` 111–141).

## Newer shared parts

These held in Chromium and WebKit unless a line says otherwise.

- Disclosure (`CollapsibleGlass`, gallery Work line): starts closed. Mouse click, Enter, Space, and touch open or close it. Chevron turns 90 degrees.
- Context lift: touch hold of 520 ms opens the lift and Pin. A move of more than 4 px cancels the press. A mouse hold on the phone does not open the menu. Wide right-click opens Pin with no lift. Escape restores the row.
- Sheets and the keyboard: mocked `visualViewport.height = 420`. A short Open sheet follows the keyboard, bottom about 412, grabber still `Expand sheet`. A long medium sheet grows to large, grabber `Make sheet smaller`, top about 9, bottom about 420. The form sheet keeps its field visible, field bottom 310, sheet bottom 412.
- Anchored confirm: Tab stays on the two buttons. Escape with no Tab, and Escape after Tab, close the plate and return focus to Delete chat. Outside click cancels. Escape 80 ms after open closes the plate. Reopen after settle focuses the plate.
- Sheet pages: Escape on Usage returns to Settings and leaves the sheet open. Escape on Settings closes the sheet. Browser Back does the same two steps. Resize from 844 to 700 while Usage is open keeps Usage, Back to Settings, and the sheet.
- Dialog action icon: plus sheet Add button draws `svg.lucide-plus`. Accessible name stays Add.
- Segment test ids: `period-7` and `period-30` are present. ArrowRight moves from 7 to 30 and checks 30.
- Loading: one status named Loading chat. Bars stay `aria-hidden`. A second skeleton can stay silent.
- Typing row: `ActivityGlass hidden` drops `role="status"` and sets `aria-hidden`. The live region list does not include Typing.
- Answer field: focused Answer outline is 3 px solid at offset 0. Ordinary Email stays caret only.
- Share: phone opens a sheet. Wide Share popover width is 380.
- Forced colours: confirm plate and sheet use Canvas fill and a 1 px border. Confirm buttons keep a 1 px border. Answer still draws a 3 px outline at offset 0. The outline colour is the tint (`rgba(5, 0, 73, 0.8)` in Chromium, `rgb(27, 75, 143)` in WebKit), including when `:focus-visible` matches. See smaller points.

## Flag off

- Diff touches glass CSS, glass components, the gallery, and `ui-glass.spec.ts`. Production gallery still returns not found.
- Home `/?glass=0`: no `data-glass`, no `.g-btn`, no confirm, no collapsible. Chromium and WebKit.
- Gallery `?glass=0` reports Flag off and has no `data-glass`. The gallery still mounts glass class names, because that page is the glass demo. That is not a flag-off change on the product home.

## Tests

Head Chromium `ui-glass.spec.ts` against the gallery: 53 passed.

Head WebKit: 48 passed, 5 failed. Those five also fail or flake on 490, except where noted:

- phone sheet swipe dismisses: flake. A later run passed.
- phone menu starts as the button and overshoots: first-frame width. Same on 490.
- interrupt no-preference motion: immediate Escape can leave Open menu expanded. Same on 490 WebKit, 3 of 3. Head Chromium menu or confirm immediate Escape failed 1 of 3. After the overlay settles, Escape works.
- sheet drag / tap / large / safe area: `waitSheetSettled` timeout. Same on 490.
- resize across phone limits: width 744 immediately after 760→1100. After 500 ms both head and 490 become a 460 px dialog. Race, already on 490.

Fail without the fix:

- New overlay tests against 490 Chromium: 16 failed, 3 passed. Failed as expected: submenu, lift, confirm, pages, Reduce Motion, grabber Enter, keyboard grow, Share 380, answer outline, work line, silent skeleton, segment test ids, plus icon, and the other gallery controls that 490 lacks. The three that passed already exist on 490 `2145f0d`: fast grabber flick, part-height content drag, leftover `large` / `full` classes on a wide popover.
- Against pre-fix `1a227b4` Chromium: F3 plate-focus test failed. F4 Reduce Motion focus test failed. Keyboard grow, Share, Answer, Work line, silent skeleton, and segment test ids failed because those later commits are absent. F1/F2 geometry tests passed on `1a227b4`, because 490 already fixed the safe-area read. The F5 page test passed on `1a227b4` even though the leaving pane unmounted at once. See test gaps.

No GitHub Actions run exists for `5909aaf`. Combined status is Vercel preview failure `dpl_2RL7hx5aAJ1ZnxoYzehDeEbqs8SG`. No open pull request uses this head.

## Smaller points

These do not hold the merge.

- The F5 test starts the two-pane wait before Back. During the push, two panes already exist, so the test passed on `1a227b4` while F5 was still broken. Runtime on head is the evidence that F5 is fixed.
- F1 and F2 geometry tests do not fail on `1a227b4`. They fail on 490 because Delete chat and the lift row are absent. The safe-area repair is already on 490 `2145f0d`.
- Phone `MenuGlassSub` still returns `PhoneMenuSub` and drops caller `actionsRef` and `onOpenChange` (`menu-glass.tsx` 487–512). Wide submenu still forwards both.
- Section D still asks for a Discard Changes confirmation when a page has unsaved text. `SheetGlassPages` has no unsaved flag. The gallery pages have no text field.
- Section C still asks a confirmation that follows a menu to close the menu, then open 60 ms later on the same button. The gallery has no such path.
- Forced colours: answer outline stays the tint, because `.g-field-outline:focus-visible` sets `outline: 3px solid var(--tint) !important` (`glass.css` 465–475). The earlier forced-colours rule asks for `3px solid Highlight`. The 3 px ring remains visible.
- Reduce Motion: `.g-stp-chev` still uses a 0.3 s transform transition. The chevron still turns.
- Immediate Escape during the open spring remains racy, mainly on WebKit menus, and that race is already on 490. Settled Escape works.
- Vercel preview failed. This review did not read the Vercel logs.

## Could not verify

- Real iPhone safe-area insets, where `env(safe-area-inset-bottom)` is not 0.
- A real on-screen keyboard. Keyboard checks mocked `visualViewport`.
- Frame-by-frame spring curves against the prototype pictures.
- A runtime caller `actionsRef` on a phone submenu.
- GitHub Actions CI. None ran for this commit.
- The official Playwright webServer path. Port 3000 already had a leftover Next process, so the suite ran against the gallery servers.

## Workspace

The review head stayed at `5909aaf`. Comparison used detached worktrees. Temporary gallery Playwright config is not part of the product tree.
