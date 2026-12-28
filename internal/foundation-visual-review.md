---
cursor:
  subagentId: "bc-869d4333-c19b-54ca-82d9-1ada85b6bc0c"
---

# Visual review of the first two build PRs

| PR | Head reviewed | Verdict |
| --- | --- | --- |
| [#489](https://github.com/zhuocun/agent/pull/489): tokens, type, `Glass`, springs, layout | `d11a333fa5c19dadd37b12f355119876b713d8eb` | **Revise** |
| [#490](https://github.com/zhuocun/agent/pull/490): shared components | `4f114372e342ca9908902ebe671722a33f307632` | **Accept** |
| [#501](https://github.com/zhuocun/agent/pull/501): first-load preboot shell | `3d991d2e752340aebea22267f7d21a9af6a056bc` | **Revise** |

The colours, normal glass and basic control sizes match the prototype. The main faults are text one step too small, Reduce Transparency that is not opaque, and menus, sheets and dialogs that have neither the prototype's shape nor its motion.

**References.** I measured against `index.html` `f072e2fa` and `build-spec.md` `8aa1a846`. Both files have changed since. I read the differences: the prototype gained two Reduce Transparency rules, and the spec now says the same about the rim and says filters are outlined only when focused. The findings below follow the newer text.

**How it was measured.** Computed styles were compared in 34 combinations of browser (Chromium, WebKit), width (390, 768, 1280), light and dark, touch and mouse, AX text and the accessibility settings. Hover, press, focus and motion were measured in Chromium only. Findings marked "source" were read in the code, not measured. Screenshots are in `foundation-visual-review/`; in pairs, the app is on the left and the prototype on the right.

## PR 489

### Must change now

**1. Text is one size step too small outside iOS.** `readIosBodyTextStep()` probes `-apple-system-body`. Other browsers reject it, so the probe reads the inherited 16 px as step M. Probe only on iPhone and iPod, as the prototype does; everywhere else use L. Also keep a chosen size when the window is resized or the look changes; `applyGlassLook()` now discards it.

| Style | Touch: expected | Touch: actual | Mouse: expected | Mouse: actual |
| --- | --- | --- | --- | --- |
| Large title | 34/41 | 33/40 | 26/32 | 24/30 |
| Title 1 | 28/34 | 27/33 | 23/29 | 22/27 |
| Body, headline | 17/22 | 16/21 | 15/22 | 14/21 |
| Subhead | 15/20 | 14/19 | 13/18 | 12/17 |
| Footnote | 13/18 | 12/16 | 12/16 | 11/15 |

Screenshots: `490-gallery-390-light.png`, `490-gallery-1280-light.png`.

**2 to 9.**

| # | Component | Expected | Actual | Screenshot |
| --- | --- | --- | --- | --- |
| 2 | Tinted glass, Reduce Transparency | Opaque | 78% light, 88% dark, no blur. Text behind reads through the label. Set `--lg-tinted:100%` | `489-rt-tinted.png` |
| 3 | All glass, Reduce Transparency with Increase Contrast | Opaque | 96%, and 98% for thick. The `.rt.ic` and `.rt.ic.dark` tokens are missing | `489-rt-ic-control.png` |
| 4 | Glass rim, Reduce Transparency | Tint reaches the edge | Tint stops 4.5 px short; sharp text shows in the ring. Add `.rt .fx .a{inset:0;border-radius:inherit}` and `.rt .fx .e{display:none}` after the `.nolens` rules, as the prototype now has. Check the no-`backdrop-filter` fallback for the same gap and for item 2 | `489-rt-control.png` |
| 5 | Date and amount filters | No outline at rest; 3 px at offset 0 when focused. Pill: `--lg-fill`, 44 px high (36 mouse), radius half the height, padding `0 4px 0 12px`, subhead text | 3 px outline always, offset 2. No fill or padding, radius 0, 24 px high, 16/24 text | `489-filter-outline-at-rest.png` |
| 6 | Command palette, grown composer | One thick shadow, on `.fx .s` | The same shadow is also on the host, so it draws twice and looks too dark. Remove the host's | `490-palette-shadow.png` |
| 7 | Reduce Motion | No sliding or glow transition | The prototype's `.rm` transition reset is missing; the press glow still takes 0.35 s | Timing only |
| 8 | Glass rim at 768 and up, WebKit and Increase Contrast | No rim blur | `.fx .e` still has `blur(.6px)` | Computed style only |
| 9 | Press on glass (source) | Glow, a swell of `1 + min(.09, 7/width)` on a .3/.55 spring, and a lean of up to 7 px | Glow only | Motion only |

**10. Simpler glass over pictures (source).** `pic` mode should turn on only for pictures in answers. It now turns on for any visible image, so an account picture or logo would change the glass across the app.

### Can wait, until the part that needs it

- Closing springs: phone menu .26/1, wide menu .16/1, sheet .34/1, dialog .2/1. Also toast .4/.78, sheet page .38/1 and dialog page .32/1. `useSpring` will need a change or done callback for closing.
- Dark dialog cells `#2c2c2e`, the softer rim on dark panels, edge fades, and the light shadow on the wide composer.
- (Source) `rt`, `ic` and `rm` are set after a dynamic import, so the first paint could flash the wrong glass. Fix before the flag is turned on.
- (Source) A sidebar opened as a floating panel becomes docked when the window widens, even if the user had it closed. The prototype keeps it closed.
- Gallery: a hydration mismatch on phones shows a "2 Issues" badge.

### Matches

Colour tokens; normal glass tint, blur, rim, inner light and shadow; opening spring values, and the panel spring's shape; list and details widths and the points where they dock.

## PR 490

### Must change now

| # | Component | Expected | Actual | Screenshot |
| --- | --- | --- | --- | --- |
| 1 | Card row text | 17/22 touch, 15/22 mouse; 53 px at AX5 | 16/24 always, including AX5 | `490-ax5.png` |
| 2 | Destructive button on a page | `--red`: `#b8001b`, dark `#ff8c87` | The on-glass red: `#9e0016`, dark `#ff9d98`. Use `var(--red)`; `.lg` already remaps it | `490-gallery-390-light.png` |
| 3 | Segment, arrow keys | Focus moves with the selection and its ring shows | Selection moves but focus stays on the old option, whose ring is then hidden. The keyboard user sees no ring | `490-segment-focus-lost.png` |
| 4 | Card row focus | 3 px ring at offset -3, following the card's corners | Offset 2, so the card clips it to a single line | `490-row-focus.png` |
| 5 | Phone menu | Radius 30, list padding `8px 0`, rows 46 px, row padding `9px 20px`, gap 14, 258 wide for the chat menu | 14, `6px`, 44, `8px 12px`, 10, 220 | `490-menu-390l.png` |
| 6 | Menu, touch at 768 and up | Radius 22, minimum width 240 | 14, 220 | Computed style only |
| 7 | Menu, mouse | Minimum width 200; highlighted row `--lg-fill2` (17%, dark 21%) | 220; `--lg-fill` (10%, dark 13%) | `490-menu-1280l.png` |
| 8 | Menu position | At least 12 px from the window edge | 5 px | `490-menu-390l.png` |
| 9 | Phone sheet | 8 px from the edges, thick glass at part height, radius 36 on every corner. 72 px header, centred 17/21 title, 44 px filled round Close with an icon at the left | Full width and flush with the bottom, opaque, radius on top only. Left-aligned 20/25 title, bare "×" at the right | `490-dialog-390l.png`, `490-dialog-390d.png` |
| 10 | Dialog | Header 54 px (60 touch); Close 32 px (44 touch) with `--lg-fill` and an icon; glass rim and inner light; top at `(room - height) / 2.2` | Close is 36 px, unfilled, "×"; no rim or inner light; exactly centred | `490-dialog-1280l.png`, `490-dialog-1280d.png` |
| 11 | Popover | 54 px header (60 touch), title 17/23 (20/25 touch), body text on the type scale | No header; 16/24 text | `490-popover-1280l.png` |
| 12 | Opening and closing motion | Springs. For example, the wide menu grows from .94 and is within 1% of full size at about 125 ms | Menu, popover and dialog appear at full size at once; no component, sheet included, uses `SPRING` | Motion only |
| 13 | Hover, mouse | Button brightness .93, dark 1.12; icon button `--lg-fill`; card row `--fill` | None of them changes | Measured only |
| 14 | Reduce Motion | Segment thumb and switch jump | Thumb slides for .38 s, switch for .25 and .32 s. Item 7 in PR 489 should fix this | Timing only |

For item 10, the pair shows the prototype's share popover beside the app's dialog. The numbers come from the prototype's dialog rules, not from that picture.

### Can wait

- Tooltip gap is 6 px; expected 7.
- Forced colours: the prototype hides the segment thumb and the app keeps it. The selected option is still clear (`490-forced-colours.png`).
- A single field with a mouse is 44 px high with radius 14 and padding `11px 14px`; the prototype uses 38, 12 and `8px 12px`. Fix before the first mouse form uses it.
- Gallery: use the real icons in place of "···" and "×".

### Matches

Button, icon button, segment and switch sizes and radii; pressed switch; skeleton; activity indicator, including Reduce Motion; focus ring on buttons, icon buttons and the switch.

## My corrections from PR 488

| Correction | State |
| --- | --- |
| Caret in the text colour | In |
| Text field outline under Increase Contrast and forced colours | In |
| Disabled controls | In |
| Activity indicator | In |
| Opaque Reduce Transparency | Partly: PR 489 items 2 to 4 |
| Thick shadow on palette and composer | In, but drawn twice: PR 489 item 6 |
| Filter outline | Wrong: PR 489 item 5 |

The filter outline is partly my fault. My first PR 488 note said to "always show" it, meaning in every setting whenever focused; it was built as permanent. The merged rule and the spec now say this correctly.

## Limits

- WebKit screenshots on Linux do not draw background blur, so WebKit glass was compared by computed style. It still needs one look on a real iPhone and in Safari on a Mac.
- The gallery shows components alone. Placement inside real screens is not covered.

## PR 489 re-check at `dfa05d37`

**Verdict: revise.** Head `dfa05d37a5867b04be8cd57cf0ebb710684823e6`. Nine of the ten items are right. Item 10 is only half fixed, and this head adds two layout faults.

### Must change before merge

| # | Component | Expected | Actual | Fix |
| --- | --- | --- | --- | --- |
| A | Glass over pictures in answers (item 10), Chromium | `pic` turns on when a picture appears on screen | A picture that finishes loading after it is inserted never turns it on until the user scrolls. Its box is empty when the code checks, and nothing checks again on load | Also run the check on image `load` (capture), or use an `IntersectionObserver` as the prototype does. Change both `glass-runtime.js` and `glass-look.ts` |
| B | `useLayout` when the window is resized with details or Compare open | At 900 px: list docked, details floating. In Compare at 960 px: list hidden | Shrinking from 1280 to 900 leaves the list hidden and details docked; Compare at 960 leaves the list docked. A fresh load at each width is right | `publishedKey()` compares a layout with details and Compare closed, so it misses their thresholds. Compare each caller's own layout, or notify on every width change |
| C | Controls in a narrow or short window with a mouse | 44 px, as in the prototype | 36 px in both `--ct` and `useLayout` | See the decision below. Make `phone` return touch and 44 again, and limit the 36 px rule to `(min-width:768px) and (min-height:480px)` |

### The ten items

| # | Item | Result |
| --- | --- | --- |
| 1 | Type scale | Fixed. All six styles checked equal the prototype at 390, 768 and 1280, touch and mouse, and at 1280 × 460. A chosen size survives a resize |
| 2 | Tinted glass, Reduce Transparency | Fixed: opaque, light and dark. `489-dfa05d37-reduce-transparency.png` |
| 3 | Reduce Transparency with Increase Contrast | Fixed: opaque, light and dark |
| 4 | Rim, Reduce Transparency | Fixed: tint reaches the edge. Same screenshot |
| 5 | Date and amount filters | Fixed: right pill, no outline at rest, 3 px at offset 0 when focused, also in forced colours. `489-dfa05d37-filters.png` |
| 6 | Doubled thick shadow | Fixed: none on the host |
| 7 | CSS transitions under Reduce Motion | Fixed: 0.01 s, and animations off. A press neither swells nor leans |
| 8 | Rim blur at 768 and up | Fixed in WebKit, and under Increase Contrast in both browsers |
| 9 | Pressed swell and lean | Fixed. Settles at 1.090, 1.044 and 1.021 on 44, 160 and 340 px glass; lean is 4.02 px after a 20 px drag and stops at 7 px. These equal the prototype's formulas, and the overshoot fits its .3/.55 spring |
| 10 | Picture glass only for answers | Half fixed: other images no longer turn it on, but see A |

**First paint.** The accessibility classes are now set before the first paint. One gap remains, listed below.

### Decision: a narrow window with a mouse

The prototype is right: 44 px. Under 768 wide or 480 high the design is the phone layout, whose bars, rows and text were all drawn for 44 px controls. The app's mix of 17 px phone text and 36 px controls was never designed or approved. `build-spec.md` is corrected in three places: the type table heading, "Controls" and the `useLayout` row. The prototype is unchanged. Touch at 768 and up stays at 44 px.

### Can wait

- **Before the flag is turned on:** if `glass.css` arrives late, Chromium paints the page without it first. With the file held for 1.5 s, first paint came at 84 ms, unstyled. Setting `blocking="render"` on the inserted stylesheet link made the first paint wait for it.
- Browsers with no `backdrop-filter` still get the 4.5 px see-through ring, because `.nolens .fx .a` and `.nolens .fx .e` outrank the new fallback rules. Add `.nolens` to those two selectors.

### Limits

Reduce Transparency was emulated in Chromium and stubbed in WebKit. The gallery ran on `next dev`. The iPhone text-size probe and Safari on a Mac still need real devices. CI was still running at the time of this check.

## PR 489 re-check at `0cdbb2cb`

**Verdict: revise, for one sentence in `UI_STANDARDS.md`.** Head `0cdbb2cbf82bc650c56f3e99d20538cb6b3d0573`. All five code fixes pass in Chromium and WebKit, so no further visual check is needed once the sentence is changed.

### Must change before merge

Line 179 exists on `main`: it arrived with PR 488, after this branch was cut. A trial merge with `main` (`34c78f22`) has no conflicts and keeps both rules, so they contradict each other:

- **UI-TYPE-5, line 179:** "Answer text is 17 px on 26 px leading on touch, and 15 px on 23 px with a mouse. Input type decides, not width."
- **UI-TOUCH-5, line 342:** a window under 768 wide or 480 high "uses touch sizes and 44 px controls, even with a mouse".

For a 390 px window with a mouse, the first asks for 15 px answers and the second for 17. Merge `main` into the branch and replace "Input type decides, not width." with:

> From 768 × 480 up, input type decides, not width. The phone layout uses the touch size, even with a mouse.

### Fixes checked

| Fix | Result |
| --- | --- |
| Picture glass on load | Off before the picture loads, on after it with no scroll. On when a picture moves into view, off when it is removed. Other images never turn it on |
| `useLayout` after a resize | Matches a fresh load at all nine steps from 1280 to 700 and back, with details open and with Compare open |
| Phone layout controls | 44 px and 17 px text at 390 × 844, 767 × 800 and 1280 × 479 with a mouse. 36 px and 15 px at 768 × 800 and 1280 × 480. Touch at 1024 stays at 44 px |
| `blocking="render"` | With `glass.css` held for 1.5 s, first paint waits for it: 1.60 s in Chromium, 1.63 s in WebKit |
| Rim without `backdrop-filter` | Fill reaches the edge and the rim is hidden, light and dark. Tested by forcing the fallback rules on |

### Can wait

Dark tinted glass in that same fallback is 88% opaque, not 100%, because `.dark` resets `--lg-tinted`. Add `--lg-tinted: 100%` to the fallback's `.dark` block.

CI was still running at the time of this check.

## PR 490 re-check at `a5c93fd4`

**Verdict: revise.** Static sizes, type, hover, press and focus now match the prototype. What fails is what a table of resting values cannot show: long content, how surfaces open and close, and how the layers look on top of each other.

I opened the same content in the app and in the prototype (`index.html` `a6c9a898…`) at 1280 × 800, 768 × 1024 touch and 390 × 844, light and dark. In each pair the app is on the left. Values are CSS pixels.

### Must change before merge

| # | Problem | App | Expected |
| --- | --- | --- | --- |
| 1 | A long phone sheet cannot scroll, so its lower rows cannot be reached (Chromium and WebKit) | 30 rows: sheet 523 high, inner pane 1654 high, last row at y 1895 in an 844 window | The pane scrolls inside the sheet. `.g-sheet-glass` and its `.lg-body` need the height limit and flex column that `.g-dlg-glass` has |
| 2 | A long menu runs off the window and scrolls the page behind it | 40 items: 1292 high at 1280, 1772 at 768, 1856 at 390. End puts the last item at y 1412 in an 800 window | At most window height − 24, scrolling inside (776 at 1280, 1000 at 768; the prototype's phone menu is 756) |
| 3 | Dialog rows scroll straight through the title | No fade behind the header | The prototype's `.shedge`: 60 high, `--elev` at 80% to clear, appearing over 2 to 20 px of scroll, in dialog and sheet |
| 4 | Dialog title is indented by an empty spacer | Title x 468; 224 on touch at 768 | 430; 174. Remove the left `g-shh-spacer` in the dialog |
| 5 | "Resize sheet" does nothing | Tap leaves the sheet unchanged | Tap or drag switches part and full height. Full height is inset 0, top radius 38, opaque `--elev`, glass off; the label follows the state |
| 6 | The dimmed backdrop snaps on and off | Opacity 1 from the first frame until it is removed | Follows the spring both ways (dialog opens 0, .12, .40, .62, .78, .90) |
| 7 | Surfaces grow from their own centre | Menu origin `100px 54px`, popover `170px 102px` | Menu: the corner at its button (`0 0`, or `201px 0` on the right). Popover: `23px 0`, the centre of its button. Dialog: `50% 40%` |
| 8 | The phone menu does not grow out of its button, and nothing overshoots | A fixed box scales .86 to 1, starting 50 below the button's top (y 170). Values are clamped at 1 | Starts as the button's box (60 × 44, y 120), grows over it to 258 wide with a small overshoot (260 at 250 ms), and shrinks back into it. Remove the clamp for size and position |
| 9 | Menus and popovers are centred on the button, then pushed to the window edge | Left button x 12, right edge 1268; phone x 12 and 120 | Lined up with the button's near edge: x 20, right edge 1260; phone x 20 and 112. Use `align` start or end by the half of the window the button is in |
| 10 | Wrong surface colours on dialog and cards | Dialog `--panel` (`#f4f5f9`, dark `#212226`) with a bright glass rim in dark; dark dialog cards `#1c1c1e`; opaque cards on glass sheets and popovers | Dialog `--elev` (`#f2f2f7`, dark `#1c1c1e`), no rim; dark dialog cards `#2c2c2e`; cards on glass `--lg-cell` (white 55%, dark `rgba(200,204,225,.13)`) |
| 11 | The closing sheet stops with a strip showing, then vanishes | Stops at y 836 of 844 | Travels fully off screen. Add the 8 px inset to the distance, opening and closing |
| 12 | Tooltip opens above its button | Above | Below by 7; above only when there is no room |
| 13 | The highlighted menu row is lost in forced colours and weak under Increase Contrast | Forced colours: `rgba(255,255,255,.17)`. Increase Contrast: no outline | Forced colours: `Highlight` with `HighlightText`. Increase Contrast: 2 px inset `--label` outline |

Pairs: `490-a5c93fd4-sheet-long.png` (1), `490-a5c93fd4-menu-long.png` (2, 9), `490-a5c93fd4-dialog-scrolled.png` (3, 4), `490-a5c93fd4-dialog-dark.png` (4, 10), `490-a5c93fd4-sheet-card.png` (10), `490-a5c93fd4-menu-phone.png` (8, 9), all in `foundation-visual-review/`.

### Confirmed correct

- Hover and press on buttons, icon buttons, card rows and menu rows, light and dark.
- Focus: card row ring 3 px, drawn inside; the segment moves with the arrow keys and shows a 3 px ring.
- Menu radius, padding, row size and highlight colour.
- Phone sheet at rest: inset, corners, header, centred title, 44 px Close, glass fill.
- Dialog Close 32 with a mouse and 44 on touch; long dialog 460 × 720 at (410, 36).
- Spring timing for wide menus, popovers and dialogs.
- Menu and three-row dialog and sheet at the largest text size: no clipped text.

### Not needed for this merge

- Decide before the model picker PR: the prototype shows that popover as a sheet on phones; `PopoverGlass` stays a floating popover.
- The popover's card starts 6 px low. Dialog cards are 420 wide against 428 (side padding 20 against 16).
- The menu has no checkmark, second-line or shortcut parts yet; the screens that need them can add them.

### Limits

Linux Chromium and WebKit only, not a real iPhone. WebKit screenshots here do not draw background blur, so the blur was judged in Chromium. I did not re-measure every row of the author's table.

## PR 490 re-check at `7ba2966b`

**Verdict: revise.** All 13 earlier items are fixed at rest, and the opening motion now follows the prototype. Eight new faults block the merge. Most are in the new sheet and resize code.

`dcdc972c` has the same glass files as `7ba2966b`; it differs only by unrelated work from `main`. These findings apply to both.

### Must change before merge

| # | Problem | Measured | Expected |
| --- | --- | --- | --- |
| 1 | The phone sheet from `PopoverGlass sheet` cannot be closed | Close, Escape and a tap outside all start the exit, then it springs back to y 570. A second Escape does the same (Chromium and WebKit) | Travels to window height + 30 and is removed, like `DialogGlass`. Look at `setRefs` first: it is a new function on every render, so `bindNode` probably runs again on close and restarts the open spring. `DialogGlass` has the same pattern but closes correctly |
| 2 | Resizing past the phone limit with a dialog open covers the window | 760 → 1100 wide: dialog 32032 × 6501. Same for 1280 × 460 → 800 high | The spring holds pixels for a sheet and 0 to 1 for a dialog. When the kind changes, set it to that kind's resting value |
| 3 | A touch on the grabber or the content throws the sheet to full height, whichever way the finger moves | Drag down from the grabber or from the content: ends at y 10, full height. Only the header beside the grabber works | At part height the whole sheet follows the finger. At full height, only the header, or content already scrolled to its top and pulled down. The browser cancels the touch and reports y 0, which is read as a fast upward flick. Add `touch-action: none` to `.g-grab` and stop the browser taking the drag at part height; on `pointercancel`, spring back to the current size |
| 4 | A tap while the sheet is opening leaves it stuck | Rests at y 630 to 687 instead of 574 | Carries on to its resting place. Stop the spring only after 7 px of movement, or restart it on release |
| 5 | `size="l"` opens at part height | y 313, and the first tap on the grabber only changes the state | Opens at full height with "Make sheet smaller". The spring's target is set before the size is |
| 6 | Full height ignores the top safe area | `sheetTopL` is always 10. With a 59 px inset, Close sits at y 30, under the status bar | Safe area + 6, or 10 when there is none. Phone menus: at least safe area + 4 at the top and safe area + 8 at the bottom |
| 7 | The phone menu's shadow is cut to a square | Grey corners outside the rounded menu, no soft shadow. Pair: `490-7ba2966b-phone-menu-shadow.png` | `overflow: hidden` belongs on the layer inside the glass that holds the list, not on the popup |
| 8 | Disabled menu rows look enabled | Label is full black. The rule uses `:disabled`, but the rows are not native buttons | `--label3` for the label and `--label2` for the second line. Use `[data-disabled]` |

### Confirmed correct

- Opening frames for the wide menu, popover, dialog, phone menu and sheet, including the phone overshoot (260, then 258) and the backdrop. Closing times match within 20 ms.
- Long sheet and long menu scroll inside. Header fade, title position, grabber tap, alignment to the button, colours, tooltip side.
- A `DialogGlass` sheet closes from part and full height by Escape and by a tap outside.
- Checkbox and radio rows: check column, second line, 280 width. Wide submenus open to the side.
- A sheet grows when its content grows. Rotating between two phone sizes works.
- Four quick open and close cycles leave nothing behind.

### Small, fix when convenient

- On close, right-hand menus and popovers shrink towards the wrong corner (popover x 20 → 28, expected 21). Keep the origin measured at open.
- Dragging a nested sheet also drags the sheet under it, and leaves the inner one 12 px low. The follow-up below removes the need to nest.

### Follow-up PR: exact behaviour

Values are CSS pixels. Springs are `response / damping`. `W` and `H` are the window size; `lerp(a, b, v)` runs from a to b. Line numbers refer to `docs/web-redesign/index.html` (`a6c9a898…`). Pictures: `490-followup-prototype-lift-submenu-confirm.png` (row lifted with the menu below; Export opened; row lifted with the menu above; Sign Out on a phone) and `490-followup-prototype-confirm-wide.png`.

#### A. Phone submenu replaces the list (`Menu.fill`, lines 1391 to 1412)

- One menu box. Tapping a row with a submenu swaps the list inside it. No second popup, and the box keeps its left edge, top edge and width.
- New list: a "Back" row with `chevron-left`, a separator, then the submenu's rows. The list starts at its top.
- The swap is immediate, with no slide or fade. Only the height moves, from the old to the new, with `.3 / .95`. Example: Export goes from 305 to 259 high at x 24, y 409, width 258.
- A menu that opened upwards keeps its bottom edge and moves its top.
- Back restores the first list and its height. Focus goes to the menu itself after opening a submenu.
- Choosing a row closes the whole menu. The parent row keeps its 17 px chevron.
- Wide windows are unchanged: the submenu opens to the side.

#### B. Context menu lifts the pressed item (`lift`, `seat`, `place`, lines 1414 to 1427; CSS 411 to 414; trigger 2470 to 2476)

Phone layout only. It applies to chat rows and to your own message bubble (menu width 252).

- **Start:** 480 ms press, cancelled when the pointer moves more than 4 px in one event. Clear any text selection. Swallow the click that follows release.
- **Copy:** draw a copy of the item in the menu layer, `aria-hidden`, and hide the original with `visibility: hidden` until the menu has gone. If the item is wider than `W − 20`, inset it 8 on each side (a 390 row becomes x 8, width 374).
- **Chat row look:** fill `--cell`, radius 26, side padding 12, no margin. A bubble keeps its own look.
- **Dim:** a full-window layer in `--scrim` behind the copy, opacity `clamp(v)`.
- **Copy motion:** scale `1 + .015 × v` from `50% 0`; shadow `0 (10v)px 40px rgba(0,0,0,.22v)`, with v held to 0 to 1.
- **Place:** menu 10 below the copy when it fits, otherwise 10 above. If neither fits, move the copy up so both fit. If the copy is taller than the room left (at least 80), crop it to that room and fade its last 56 px.
- **Menu:** grows from an 80 × 40 box with radius 20, starting 16 in from the copy's left edge (x 24 for a row). For an item whose centre is right of the middle, the box starts 80 in from the copy's right edge. Final x is held 12 from the window edges. Opacity goes from 0 to 1 over the first 30% of v.
- **Springs:** open `.34 / .8`, close `.26 / 1`. The copy, the dim and the menu all follow the same v. On close, everything runs back and then the original returns.
- **Frames, row at y 337:** menu width 80, 145 (66 ms), 188 (100 ms), 255 (216 ms), 260 (266 ms), 258 at rest. Dim 0, .36, .61, .99, 1, 1.
- **Reduce Motion:** the end state appears and disappears at once.
- **Wide windows:** with a mouse there is no lift. The menu opens 2 right and 2 below the pointer, and flips to the left near the right edge.

#### C. Confirmations grow out of their button (`confirmAt` line 1436, `Menu.fill` 1391 to 1398, `openW` 1947 to 1955, `keyMenuW` 1969; CSS 430 to 433 and 591 to 593)

Used for Sign Out, every delete, Remove Key, Remove Link and Discard Changes. It is the menu component with different content: `role="alertdialog"`, thick glass, no dimmed backdrop of its own. The page or sheet behind stays visible and cannot be used.

| | Phone | Wide |
| --- | --- | --- |
| Width | `min(300, W − 32)` | 320 |
| Radius | 30 | 14 mouse, 22 touch |
| Padding and gap | `20 16 16`, gap 10 | `18 16 14`, gap 6 |
| Buttons | Stacked, 50 high, radius 25, action first, Cancel below | Side by side in equal columns, gap 8, Cancel left, action right. 38 high with a mouse, 50 on touch |
| Position | Grows over its button, using the phone menu's rules. A button wider than 120 starts as a 44 px box at its right end | 6 below the button, on its near edge; above when there is no room |
| Motion | Open `.34 / .8`, close `.26 / 1` | Scale .94 to 1, open `.24 / 1`, close `.16 / 1` |
| First focus | The box itself | Cancel |

- Title: headline size (17 / 22, or 15 / 22 with a mouse), weight 650. Text: subhead (15 / 20, or 13 / 18), `--label2`. Side padding 6 on phones, 4 on wide.
- Both buttons are filled with `--lg-fill2` (dark `--lg-fill`). A destructive action has `--red` text. A safe action uses the primary style.
- Escape or a tap outside cancels. Tab and the arrow keys move between the two buttons only. Focus returns to the button that opened it. The action runs after closing starts.
- On a phone sheet, the box stays attached if the sheet moves.
- When a confirmation follows a menu, close the menu first and open the confirmation 60 ms later on the same button.
- If its button is no longer on screen in a wide window, centre the box horizontally and place it at `(H − height) / 2.4`.
- Example at 390: Sign Out at (24, 729, 342 × 52) ends as a 300 × 252 box at (66, 529). At 1280: 321 × 146 at (743, 443).

#### D. Sheet pages slide (`push`, `pop`, `slide`, `render`, lines 1457 to 1494; wide spring line 1989)

- One sheet holds a stack of panes. The header stays still; its title and buttons change at once. X becomes Back, labelled "Back to" plus the previous title.
- Page position `n` follows a spring: `.38 / 1` on phones, `.32 / 1` in wide dialogs.
- For pane `i`, `k = i − n`:
  - incoming or leaving on the right (`k > 0`): `translateX(k × 100%)`
  - the page underneath (`k < 0`): `translateX(k × 28%)`, opacity `1 + k`
  - opacity for `k ≥ 0`: `1.4 − 1.2k`, held to 0 to 1
- A pane is hidden once it is .995 of a page away, except the top one. Every pane except the current one is inert. Remove a popped pane when the spring ends.
- **Frames for a push at 390:** incoming 96%, 78%, 58%, 34%, 19%, 5% at 40, 71, 104, 154, 204, 304 ms. Underneath −1%, −6%, −12%, −19%, −23%, −26%.
- Each page keeps its scroll position. A new page starts at its top with the header fade off; Back restores the fade to match the scroll position.
- Phone sheet: the height moves to the new page's height at the same time with `.42 / .86`. A page marked large takes the sheet to full height.
- Phone gesture: a rightward drag anywhere except on fields, segments and horizontally scrolling areas moves the pages by `drag / W`. On release it goes back if `n − velocity / W × .18` is less than half a page from the previous one, otherwise it returns.
- Browser Back and Escape both go back one page. On the first page they close the sheet.
- If the page has unsaved text, going back or closing first shows the Discard Changes confirmation from C, attached to the header's left button, or the sheet's Close button when wide.
- After a push, focus goes to the sheet. Reduce Motion: pages swap at once.
- In wide Settings, choosing another section in the sidebar swaps the page without a slide.

### Limits

Chromium and WebKit on Linux, no real iPhone. Touch drags were sent through Chromium only. I tested the safe area with emulated insets.

---

## Shell review: `cursor/glass-shell-notices-9113` at `6c671107`

**Verdict: revise. Eight merge blockers.** I reviewed only this commit, on top of `dcdc972c`. The PR 490 blockers are not counted here. The chat list, conversation, composer and settings were ignored.

The new tests pass over most of this because they check notices and toasts on the gallery page, not in the app.

### Merge blockers

1. **Toolbar buttons stack on top of each other instead of sitting side by side.** Every plate with two or more buttons is affected, at every width and in both themes.
   - `.g-tb-plate` is a flex row, but `Glass` puts its children in `.lg-body`, which is not.
   - At 390 both plates are 92 × 44 at y 0, with buttons at y −22 and 22. At 1280 they are at −18 and 18.
   - With the list hidden at 1280 there are three buttons, and "Open sidebar" is at y −36, fully off the screen. A mouse user cannot get the list back from the toolbar.
   - The plate is also only sized for two buttons plus one gap; check its width with three.
   - Expected: one row, each button 44 (36 with a mouse), centred in the plate, 6 between groups on wide and 4 on phones.
2. **The toolbar's top position is wrong, with and without a safe area.**
   - No safe area: it touches the window edge at y 0. Expected 10 on phones, 12 from 768 up.
   - Safe area 59: it sits at y 118, because the strip around it and the plates each add the inset. Expected 59. The notice lands at 168 instead of 109, while chat padding counts the inset once (161), so the notice covers the first lines.
   - Use one value everywhere: `max(safe area, 10)` on phones, `max(safe area, 12)` from 768 up. Base the notice, toast and chat padding on it.
3. **The title is unreadable over scrolled text, and long titles are cut without an ellipsis.**
   - `.chrome-frost` is hidden and nothing replaces it, so messages scroll straight through the title and between the plates. The prototype fades content under the toolbar with `.edge.top` whenever something is scrolled beneath it.
   - The `h1` is a flex box, so `text-overflow` does nothing. At 390 a long title is centred and loses both ends ("thread on your re"). At 1280 it stops mid-title.
   - Put the text in its own block with the ellipsis. On phones use the real space between the plates.
4. **Toasts with a second line are unreadable, and they pile up.**
   - `title` and `body` are two shrinking spans in a box measured from the title only. In the failed-send toast they print over each other ("Request failed" over "HTTP 500 with unexpected body shape.") at 390, 768 and 1280. Most error toasts in the app have a body.
   - Expected: title, then body below it, in one text column that wraps, with the width measured from the longer line up to pane − 32. The box grows in height.
   - Three failed sends show three toasts, covering y 44 to 231 at 1280. The design shows one; a new toast replaces the old.
5. **The usage notice breaks on phones and tablets.**
   - At 390 it is 326 × 247 with a text column 59 wide, about one word per line. At 768 it is 432 × 95 and five lines.
   - Its two actions need about 210, but only 172 is allowed for icon, padding and actions.
   - Expected on phones: text on the full width, with the actions on their own row below. From 768 up: one row when it fits, otherwise the same two-row form.
   - Chat padding assumes 52 per notice, so this one covers the greeting. Measure the notice stack and use its real height for the padding and scroll padding.
6. **Short notices wrap when they should not.** `.g-notice` has `max-width: calc(100% − 32px)` inside a slot that already has 16 on each side. At 390 the limit is 326 instead of 358, so "Some requests may fail." takes two lines. The prototype shows it on one line, 340 wide. The temporary notice is too long for one line at 390 either way. Remove one of the two limits. The "Status" link also sits above the text's centre line, because it is an inline link with a fixed height; make it a centred flex box.
7. **Chat menu icons sit above their labels.** All rows, all widths. The icons are passed as children instead of through `MenuGlassItem`'s `icon` prop. Expected: icon and label on one line.
8. **The phone list opens as a dialog that does not behave like one.** Focus stays on the hidden "Open sidebar" button and the page behind is not inert, so a keyboard or VoiceOver user is still in the page behind. The new × sits in the same place as the list's own "Collapse sidebar" button. Move focus in, make the rest inert, return focus on close, and keep one close button.

### Confirmed correct

- Offline notice at 390, 768 and 1280: size, width, radius, icon and text match the prototype. Its distance from the toolbar matches too, so fixing the top position fixes its place.
- Notice entry motion: 12 px and fade, settled by about 400 ms at 1280.
- Two and three notices keep their order and do not overlap each other. A toast goes under the last notice.
- Skip link: first Tab stop, at 12, 12, 44 high, above everything. The branch's own test covers focus moving to the composer.
- Keyboard open on a phone (430 high, with and without 120 of page shift): toolbar, notice and composer all stay in the visible part. The only fault is the doubled inset from blocker 2.
- Reduce Transparency gives solid surfaces, Increase Contrast gives clear outlines, light and dark. Under Reduce Motion the notice ends in the right place; the code skips its spring.
- AX sizes: notices stay at 15 px, as in the prototype, and do not change size.
- The phone list closes with Escape, ×, the list's own button and browser Back.

### Can wait, but needed before the flag goes on

- Notices and toasts vanish at once. The prototype slides them back out on the same springs.
- From 768 up with the list docked, the prototype has no left plate. Here search and new chat stay there.
- The list button uses a hamburger; the prototype uses `panel-left`, labelled "Show sidebar".
- The wide title has no second line with the project name.
- The phone list and the floating list appear with no motion.
- On load the old shell shows for about 100 ms before the glass one replaces it (386 to 505 ms at 390).
- After tabbing onto ×, the first Escape did not close the phone list in one run. I did not find the cause.

### Limits

Chromium on Linux only; no real iPhone and no WebKit run for this commit. The keyboard and safe area were emulated, and AX sizes were set through the type variables. The dialog-plus-toast position and floating list were read in code, not tested.

Screenshots in `foundation-visual-review/`: `shell-6c671107-*.png` (nine files). Pairs in the `-vs-prototype` files show the app first, except the phone one: app list, prototype, app toast, app scrolled chat.

---

## First-load check: `cursor/mobile-lcp-a332` at `6ee47518`

**Verdict: revise. Four merge blockers.** Production build, Slow 4G (562 ms delay, 1.47 Mbps), 4x CPU, local API, Chromium. 390 and 1280, light and dark, flag on and off. Only the load was checked; the old toolbar and list were ignored.

All eight combinations behave the same. First paint is at about 1.47 s, and the app takes over at about 4.55 to 4.7 s.

### Merge blockers

1. **The page empties and builds itself again when the app takes over.** This is the main fault.
   - The greeting, the line under it, the key button, the suggestions and the blue background all disappear, then fade in and rise again. At 390 light the screen is almost blank from 4565 ms, and the greeting is fully back by about 4.97 s.
   - Cause: `PrebootShell` is thrown away and a new welcome screen mounts, so its entrance animation runs a second time.
   - Expected: nothing on the welcome screen changes at that moment. Keep the same elements, or switch the entrance off when a server-drawn welcome screen was already showing. The new toolbar and list may appear, but the welcome screen and composer must not move.
   - Reduce Motion does not have this fault.
2. **Send looks ready and does nothing.**
   - Before: a solid blue circle with the word "Send" squeezed edge to edge at 17 px. After: a grey arrow, with a plus and "Auto" on the left. So the button changes colour, content and meaning, and the two left controls pop in.
   - Its handlers only attach at about 4.4 s, roughly 0.1 to 0.2 s before the app takes over. A tap in the 3 s before that is lost: the text stays, nothing is sent and nothing says so. Enter adds a line break instead.
   - The branch's test misses this because it holds back the API but not the scripts, so the handlers are already attached when it clicks.
   - Expected: draw the real composer's resting state from the start, with the grey arrow, the plus and "Auto" in place and all of them disabled. Send stays grey with text in the box until the app is ready, then turns blue. Before that, Enter must not add a line break; that needs a small inline script, because React is not running yet.
3. **Focus is lost while typing.** The text box is replaced at about 4.53 s and focus goes to the page. Typing steadily through the change kept 30 of 62 characters, at both 390 and 1280; everything typed after it was lost. On a phone this should also close the keyboard, but I could not test that. The box also shows its placeholder for a moment before the typed text returns. Expected: focus, cursor position, selection and text all carry over with no empty frame.
4. **The suggestions change wording and do nothing before the change.** The server draws a built-in set because it passes `suggestions={[]}`, then the app shows the set from the API with different words and icons. Tapping one early has no effect. Expected: the same set in both, and either working from the first paint or visibly disabled.

### Confirmed correct

- Greeting, line under it, key button, text box, composer card and send button keep the same position and size for a new visitor with an empty box. No layout shift was recorded.
- Fonts and text sizes stay the same. The page background colour stays the same, light and dark, flag on and off. No light flash in dark.
- Text typed before the change is kept.

### Can wait

- **First frame:** at 1.47 s only the background and composer are there; the greeting is invisible and fades in by about 1.8 s. It looks unfinished for about 0.3 s. Drawing the greeting without its entrance animation fixes this. If both the server version and the app's version skip that animation on first load, it also fixes the fade in blocker 1.
- **Returning visitor:** the key button and the line under the greeting vanish, the greeting drops 22 px, four suggestions become two, and the list shows "No chats yet" for a moment before the chats. The server does not know the visitor has chats; a small cookie could tell it.
- With text in the box, the token line appears under the composer and pushes it up 22 at 390 and 4 at 1280.
- At 1280 the empty left column is a slightly different shade with nothing in it for 3 s.

### Limits

Chromium on Linux, local API with no server delay beyond the emulated network, no real phone or on-screen keyboard. Screenshots: `foundation-visual-review/lcp-6ee47518-*.png` (seven files).

---

## PR 490 re-check at `e3c61305`

**Verdict: revise.** Six of the eight blockers are closed and a seventh is closed for sheets. The new code adds three faults, all with small fixes: phone menus have no glass behind them, sheets do not follow a change in window height, and a mouse cannot use switches in a part-height sheet.

### Must change before merge

1. **Every phone menu is broken.** The glass is a 20 px bar at the top of the screen, and the rows hang below it over the page with nothing behind them. The menu also opens at the top of the screen instead of at its button. Seen in "Open menu", "Open long menu", "Open plus menu" and "Open choice menu" at 390 × 844, in Chromium and WebKit. Wide menus are fine.
   - Cause: `readSafeArea()` in `glass-overlay-motion.tsx`. Its probe sets `top`, `bottom` and `height: 0` together, so the browser ignores `bottom`. The bottom inset is then read as the whole screen height (844 with no inset), and the menu's height becomes negative.
   - Fix: remove `height: 0` from the probe, or read the top and bottom insets with two separate elements.
   - With only that number corrected in the browser, all four menus had the right size, place, corners and shadow, in light and dark (`490-e3c61305-phone-menus-inset-corrected.png`). This also settles the old shadow blocker.
   - Add a test that the phone menu's glass is as tall as its rows. The current tests pass with the fault present.
   - Screenshot: `490-e3c61305-phone-menus-broken.png`.
2. **An open sheet does not follow a change in window height.** It worked at `7ba2966b`. The Android keyboard and rotation both cause this.

   | Change | Result |
   | --- | --- |
   | Form sheet, 844 → 500 high with the text box focused | Top stays at y 436, so only the header shows and the text box is off screen |
   | Popover sheet, 844 → 500 | Top stays at y 485, so 15 px of the sheet show |
   | Short sheet, 390 × 844 → 844 × 390 → back | Comes back stretched to 680 high with full-width styling, still labelled "Expand sheet" |

   - Cause: the resize handler compares the old position with the new resting place and moves the sheet only when they are within 2 px, or when the sheet is fully off screen.
   - Fix: remember whether the sheet was resting at part height or full height before the resize, then set it to the same resting place for the new height. Leave it alone only during a drag.
   - Screenshot: `490-e3c61305-sheet-height-change.png` (keyboard form, keyboard popover, then two sheets after rotating back).
3. **A mouse cannot use switches, labels or clickable rows in a part-height sheet.** Clicking does nothing in a narrow desktop window. Buttons, touch and full-height sheets work. Settings rows would be dead there.
   - Cause: the sheet captures the pointer on press for everything except `button, a, input, textarea, .g-seg`, so the click goes to the sheet.
   - Fix: capture only after the pointer has moved 7 px. The move handler already does this, so the capture on press can be limited to the grabber.

### The eight blockers from `7ba2966b`

| # | Blocker | Now |
| --- | --- | --- |
| 1 | Popover sheet would not close | Fixed: X, Escape, tap outside, browser Back, and reopening |
| 2 | Crossing the phone limit while open | Fixed for dialogs, large sheets and popovers, by width and by height, both directions |
| 3 | Touch drag threw the sheet to full height | Fixed: it follows the finger and settles correctly |
| 4 | Tap while opening | Fixed: it settles at its resting place |
| 5 | `size="l"` | Fixed: opens at full height |
| 6 | Safe area | Fixed for sheets (y 65 with a 59 px inset). For menus, recheck after item 1 |
| 7 | Phone menu shadow | Shadow no longer cut, but see item 1 |
| 8 | Disabled menu rows | Fixed in light and dark |

### Confirmed correct

- Four fast open and close cycles leave no scrim and no scroll lock.
- With Reduce Motion, sheets open at the right place and close.
- The small popover on a phone and the model picker sheet have correct boxes.

### Follow-ups

- Dragging the content of a part-height sheet does not move the sheet, and pulling content down at full height does not lower it. The grabber and header do both.
- After a mouse drag on the grabber, the first Enter on it is ignored because `skipGrabClick` stays set.
- A popover that was a sheet keeps the `large full` classes when it becomes a popover again. Its box and look are unaffected.

### Limits

Run on the fake provider with Chromium touch emulation and WebKit on Linux. The keyboard was simulated by shrinking the window. No real iPhone or Android phone was used.

---

## Shell re-check: `cursor/glass-shell-notices-9113` at `414f4a13`

**Verdict: revise. One merge blocker remains.** I reviewed only this commit against the eight shell blockers from `6c671107`. The PR 490 blockers are not counted here. Settled and deferred items from the coordinator stay out of the merge count: a later toast may replace an action toast; the list icon, wording and motion; notice exit motion; the project line in the title; the old shell flash on load.

**How it was measured.** The build ran at `http://localhost:3492/?glass=1`. The prototype ran from `docs/web-redesign/index.html`. I compared Chromium at 390, 768 and 1280, light and dark, touch and mouse, and WebKit at 390 and 1280. I used each named control with the mouse, the keyboard and touch. Screenshots are in `foundation-visual-review/` as `shell-414f4a13-*.png`. In the fade pairs, the build is on the left and the prototype is on the right.

### Remaining merge blocker

1. **The phone top fade is missing the 8 px blur over the middle 70%.** Blocker 3 from `6c671107` asked for the prototype fade under the toolbar. The title is now readable, and a long title ends with an ellipsis. The fade itself is incomplete.
   - Spec table, phone: "Top fade | 3.5 px full width, plus 8 px over the middle 70%".
   - Prototype at 390: `.edge.top` height 84 px; `.b` is `blur(3.5px)`; `::before` is `content: ""`, `blur(8px)`, opacity 1, visibility visible, inset about 55 px from the left and 62 px from the right.
   - Build at 390: `.g-edge-top` height 84 px; `.g-edge-blur` is `blur(3.5px)`; `::before` content is `none`. The 8 px layer is absent.
   - Under the title, after the same scroll, the build band has luminance mean 224.4 and standard deviation 23.3. The prototype band has luminance mean 233.4 and standard deviation 6.2. Scrolled message text stays readable under the build title. The prototype washes that text.
   - At 1280 both sides use a page-colour fade and no blur. That wide fade matches.
   - Expected: add the prototype `.edge.top::before` layer on phones, with the same 8 px blur, middle inset and mask.

### The eight blockers from `6c671107`

| # | Blocker | Now |
| --- | --- | --- |
| 1 | Toolbar buttons stacked | Fixed. At 390 the left plate is 16, 10, 92 × 44 and the right plate is 282, 10, 92 × 44. Buttons sit in one row at y 10. At 1280 with a mouse the right plate is 1186, 12, 78 × 36, with 36 px buttons. With the list hidden the left plate is 16, 12, 114 × 36 and holds three 36 px buttons. At 768 with a mouse after a chat, the plate is 674, 12, 78 × 36. At 768 with touch the buttons are 44 px, matching the prototype at that size. |
| 2 | Toolbar top and safe area | Fixed. With no inset the plates sit at y 10 on 390 and y 12 on 768 and 1280. With a 59 px inset the plates sit at y 59, the notice at y 109, and chat padding is 155 px. The inset is counted once. |
| 3 | Title unreadable, no ellipsis | Ellipsis and title contrast are fixed. The phone fade is not. At 390 a long title occupies 146 px and ends with an ellipsis. At 1280 the title box is 862 px and a 1448 px string ends with an ellipsis. `.under-t` turns on after scroll. The 8 px middle blur is still missing. See the remaining blocker. |
| 4 | Toast overlap and pile-up | Fixed. Title and body stack. One toast shows. A later toast replaces the previous one. Send again, tap dismiss and keyboard dismiss all work. The toast exit uses a spring. |
| 5 | Usage notice on phones and tablets | Fixed. At 390 the notice is 358 × 127, the text is 302 px wide, and the actions sit below. Chat padding is 187 px, and the greeting stays visible. At 768 the notice is 464 × 76. At 1280 it is 896 × 44 on one row. Add your key opens Settings. Use Fast works by tap and by keyboard. |
| 6 | Short notice wrap and Status alignment | Fixed. At 390 the degraded notice is 340 × 46 on one line. The prototype offline notice is 301 × 46. Status and Dismiss centres are both y 83 at 390 and y 74 at 1280. Status tap, click and keyboard Enter open `/status`. Dismiss closes the notice. |
| 7 | Chat menu icons above labels | Fixed. Icons sit on the same line as the labels at 390, 768 and 1280. Mouse, keyboard and tap all open the menu. Escape returns focus to Chat menu. |
| 8 | Phone list dialog | Fixed. Focus stays in the list. `#glass-main` is inert. Escape returns focus to Open sidebar. One close control remains. Tap opens and closes the list. |

### Design questions

None for this shell check. The spec table that lists 23 px for the chat title is the stop size for large text, not the default. Default headline type is 17 px on the phone and 15 px with a mouse from 768 up. The prototype and the build both measure those defaults.

### Confirmed correct

- Offline notice size, width, radius and place match the prototype at 390, 768 and 1280.
- Two and three notices keep their order. A toast sits under the last notice.
- Skip link is the first Tab stop, at 12, 12, 44 high.
- Light and dark both keep the toolbar geometry.
- Search in the list, Ctrl+K, Share, collapse and open sidebar, New chat, and the chat menu all work with the mouse. Search, New chat, Status, notice Dismiss, toast Send again and Dismiss, Add your key, Use Fast, list open and close, and the chat menu all work with touch.
- WebKit at 390 and 1280 matches the Chromium toolbar boxes.

### Out of this check

- Home screen: this branch still shows example prompts and a tiled key control. The current spec asks for the bell alone, with no tile and no example prompts. That work sits outside the eight shell blockers.
- PR 490 overlay faults.

### Limits

Chromium and WebKit on Linux, fake provider. Safe area and the keyboard were emulated. No real iPhone or Android phone was used.

## Shell re-check: `cursor/glass-shell-notices-9113` at `3e6c86b1`

**Verdict: accept.** The remaining phone top-fade blocker from `414f4a13` is closed. I remeasured this commit on 27 Dec 2026 at 09:39 SGT. [PR 490](https://github.com/zhuocun/agent/pull/490) was still at `e3c6130502810ba96deaed0c74ac35b638a20002`.

**How it was measured.** The build ran at `http://localhost:3492/?glass=1` from `/tmp/wshell` at `3e6c86b1644c2a0da0fb360d7988ff4cc2c1d3f8`. The prototype ran from `docs/web-redesign/index.html`. I sent a long chat, scrolled `.chat-scroll` to 160 px, and compared Chromium at 390 and 1280, light and dark, against the prototype. Screenshots are in `foundation-visual-review/` as `shell-3e6c86b1-*.png`. In the fade pairs, the build is on the left and the prototype is on the right.

### Phone 390, light and dark

The missing 8 px layer is present and matches the prototype.

- Spec table, phone: "Top fade | 3.5 px full width, plus 8 px over the middle 70%".
- Prototype at 390: `.edge.top` height 84 px. `.b` is `blur(3.5px)`. `::before` is `content: ""`, `blur(8px)`, opacity 1, visibility visible, inset 54.6 px from the left and 62.4 px from the right. The mask is the prototype middle-70% pair.
- Build at 390, light and dark: `.g-edge-top` height 84 px. `.g-edge-blur` is `blur(3.5px)`. `::before` is `content: ""`, `blur(8px)`, opacity 1, visibility visible, the same insets and the same mask. `.under-t` is on after the scroll.
- Chromium light, under the title: with the 8 px layer the band has luminance mean 233.3 and standard deviation 2.3. With `::before` hidden the standard deviation is 6.8. The prototype band has luminance mean 242.2 and standard deviation 1.6. At `414f4a13` the build standard deviation was 23.3.
- Chromium dark, under the title: with the 8 px layer the band has luminance mean 34.4 and standard deviation 7.9. The prototype band has luminance mean 4.5 and standard deviation 3.6. The remaining gap is the high-contrast blue user bubble under the build title. The prototype text under the title is pale grey.
- Hiding the 8 px layer changes the middle of the Chromium crop and leaves the edges unchanged. Light mean absolute difference is 2.23 in the middle and 0.0 at both edges. Dark mean absolute difference is 1.91 in the middle and 0.0 at both edges. The prototype shows the same middle-only change.
- Light and dark both wash the scrolled line under the title. With the 8 px layer hidden, that line is readable again.

### Wide 1280, light and dark

The wide fade is unchanged.

- Build and prototype at 1280: both blur layers have `display: none`. The colour fade has `display: block`.
- Light colour fade on both sides: `linear-gradient(rgb(243, 244, 248) 66%, page colour at 0.7 alpha 82%, transparent)`, with no mask.
- Dark colour fade on both sides: `linear-gradient(rgb(0, 0, 0) 66%, black at 0.7 alpha 82%, transparent)`, with no mask.
- Spec for 768 and up: no blur, a fade of the page colour. The screenshots match that rule. Scrolled text under the title stays readable on both sides, as the wide spec asks.

### The eight blockers from `6c671107`

All eight stay closed. Blocker 3 now includes the phone 8 px middle blur.

### Out of this check

- Home screen example prompts and the tiled key control.
- PR 490 overlay faults.
- First-load recheck of `cursor/mobile-lcp-a332`.
- Forced colours. A later commit on this branch is outside the requested SHA.

### Limits

Chromium on Linux, fake provider. No real iPhone or Android phone was used. This remeasure used Chromium, which is the engine that paints the 8 px `::before` blur. Linux WebKit does not paint that blur on the prototype or the build.

---

## First-load re-check: `cursor/mobile-lcp-a332` at `6dfcbf95`

**Verdict: revise.** The four first-load blockers from `6ee47518` stay closed. Early typing now survives a reload. An early tap is kept and runs after the app is ready. After the finger lifts, the tapped control looks idle until that moment. I measured this commit on 27 Dec 2026 at 10:20 SGT. [PR 490](https://github.com/zhuocun/agent/pull/490) was still at `2145f0d5c76ed2c2a0db45ab275a08629df061fb`, so I did not remeasure the overlays.

**How it was measured.** Production `next start` at `http://localhost:3491` from `/tmp/wlcp` at `6dfcbf95bc6e48ca03709da7c54dc17c15f8b1ec`. Main ran at `http://localhost:3493` from `/tmp/wmain` at `02b75f961de827c993d115d26c4ee24b442c9bc8`. Slow 4G: 562.5 ms delay, 1.47 Mbps down, 675 kbps up, 4x CPU. Chromium, 390 and 1280, light and dark, flag on and off. Design files: prototype `cbf33157`, build spec `6948e244`. The first-load screens were not in the list of changed drawings. I judged the change from first paint to ready, not the final glass welcome. Screenshots: `foundation-visual-review/lcp-6dfcbf95-*.png` and `lcp-6dfcbf95-*.jpg`.

### First paint against main

Three runs each. Median first contentful paint:

| Build | Width | Flag | Median FCP | What first paint shows |
| --- | --- | --- | ---: | --- |
| main `02b75f96` | 390 | off | 1420 ms | Spinner and `Loading Olune…` |
| `6dfcbf95` | 390 | off | 1460 ms | Greeting, composer, plus, Auto |
| `6dfcbf95` | 390 | on | 1488 ms | Same welcome, glass look |
| main `02b75f96` | 1280 | off | 1428 ms | Spinner and `Loading Olune…` |
| `6dfcbf95` | 1280 | off | 1496 ms | Sidebar, then greeting and composer |
| `6dfcbf95` | 1280 | on | 1528 ms | Same, glass look |

The builder's 1444 ms off and 1476 ms on sit in the same band as this lab. Main paints a spinner at about 1.42 s. The branch paints the welcome about 40 to 100 ms later, and that paint already has the greeting and composer. Main still shows the spinner until about 5.0 s.

### The four blockers from `6ee47518`

1. **Takeover rebuild: closed.** Greeting y stays 160 at 390 flag off, 280 at 390 flag on, 184 at 1280 flag off, and 316 at 1280 flag on. Opacity stays 1. Animation stays `none`. No blank frame and no second entrance. Layout-shift scores stay empty at 390. At 1280 the only shifts are the greeting arriving and the later suggestion chips, both under 0.04.
2. **Send looks ready: closed for the named fault.** Send stays disabled from first paint. Plus and Auto start disabled. Enter before ready adds no line break. After ready, typed text turns Send blue. The send arrow is still missing until ready. That leftover is under Must change.
3. **Typing focus: closed.** Thirty-six characters typed through takeover stayed, at 390 and 1280, flag off and flag on in dark. Focus stayed on the composer. No placeholder flash.
4. **Suggestions change wording: closed for the named fault.** The server draws an empty rail. After ready, flag off shows the four API prompts, and a tap fills the composer. Flag on keeps the rail hidden.

### Saved early typing

Text typed before ready is in the composer after takeover. After ready, `olune.prebootDraft` holds `typed before ready`. Reload paints that text on the first composer frame, and it stays after ready. Screenshot: `lcp-6dfcbf95-draft-reload.png`.

### Early taps

I tapped Open sidebar, Connect your API key, Chat menu, and Search and commands before ready.

- During the press, Open sidebar darkens (`brightness(0.92)`). Connect your API key takes a darker fill. Search and commands takes a light fill.
- After the finger lifts, the welcome looks the same as before the tap. The drawer, Settings, the chat menu, and the command palette stay closed. The tap sits in the queue.
- At ready, flag off first adds the suggestion chips and the send arrow. The greeting y does not change.
- About 0.8 s after ready, the queued sidebar tap opens the drawer. About 2.1 s after ready, the queued Connect tap opens Settings. Three Connect retries all opened Settings at about 6.67 s. A Connect tap after ready opened Settings in 1.63 s. Chat menu and Search and commands also opened after ready.
- The greeting and composer do not jump when the queued action runs. The overlay then covers the welcome, which is the action itself.

Screenshots: `lcp-6dfcbf95-tap-sidebar-held.png`, `lcp-6dfcbf95-tap-sidebar-after.png`, `lcp-6dfcbf95-tap-sidebar-ready.png`, `lcp-6dfcbf95-tap-sidebar-open.png`, `lcp-6dfcbf95-tap-connect-held.png`, `lcp-6dfcbf95-tap-connect-open.png`.

### Must change

1. **An early tap leaves no lasting visible response.** The press highlight ends when the finger lifts. For about 3 s the control looks unused. Then ready paints the chips and the arrow, and only after that does the queued overlay open. Expected: after the tap, the control shows that the tap was kept, and the welcome does not change again before the queued action runs.
2. **The send arrow is missing from first paint until ready.** Plus and Auto are there. The send control is an empty 44 px target at opacity 0.5, flag off, until about 4.6 s, then the grey arrow fades in. The same empty send control is on `d4f07df6`. Expected: the grey arrow is in the resting composer from first paint.

### Can wait

- At 1280 the first content frame can show the sidebar and the key button before the greeting and composer. The next frame, about 24 ms later, is complete.
- Flag off, the four suggestion chips appear at ready and fill the empty middle. The greeting and composer stay put.
- At ready the model label changes from `Auto` to `Auto Fake` in this lab, because the fake provider name arrives with bootstrap.

### Confirmed correct

- Dark first paint is dark at 390 and 1280, flag on and off. A later 1280 dark recapture showed no white frame.
- Flag on hides the suggestion rail after ready.
- A new visitor sees the key button and the line under the greeting from first paint.

### Limits

Chromium on Linux, local API, emulated Slow 4G and 4x CPU. No real phone or on-screen keyboard. Temporary-chat draft storage was not remeasured on this commit. WebKit was not run.

---

## PR 490 re-check at `2145f0d5`

**Verdict: accept.** The three overlay faults from `e3c61305` are closed. Phone menus now draw as glass at the full height of their rows. An open sheet follows a change in window height. A mouse can use the controls in a part-height sheet. I measured this head on 27 Dec 2026 at 10:09 SGT. [PR 490](https://github.com/zhuocun/agent/pull/490) was still at `2145f0d5c76ed2c2a0db45ab275a08629df061fb`.

**How it was measured.** The gallery ran at `http://localhost:3490/glass-gallery?glass=1` from `/tmp/w490`. The prototype ran from `docs/web-redesign/index.html?bare` (`cbf33157`). The build spec is `6948e244`. I compared Chromium and WebKit at 390 and 1280, light and dark. Phone sheets used touch. Mouse checks used a narrow window with no touch. The four extra interactions stay with the other worker. Screenshots: `foundation-visual-review/490-2145f0d5-recheck-*.png`.

### The three faults from `e3c61305`

1. **Phone menus: closed.** At 390, "Open menu", "Open long menu", "Open plus menu" and "Open choice menu" each draw a glass plate as tall as the rows, next to the button, with radius 30. Chromium "Open menu" is 258 × 212 at y 400, matching the button. The long menu is 258 × 820 at y 4. The same boxes appear in light and dark, Chromium and WebKit. The prototype phone menu is 258 wide with radius 30. Chromium paints the 18 px blur and the thick shadow on the inner glass layers. With a 59 px top inset, the long menu starts at y 63.
   - Screenshots: `490-2145f0d5-recheck-menu-chromium-l-Open-menu.png`, `490-2145f0d5-recheck-menu-chromium-d-Open-menu.png`, `490-2145f0d5-recheck-menu-chromium-l-Open-long-menu.png`, `490-2145f0d5-recheck-safe-long-menu.png`.
2. **Sheets follow a height change: closed.** The form sheet, with the text box focused, moves from y 616 at 844 high to y 271 at 500 high. The field stays on screen (bottom 389). The model-picker sheet does the same. After 390 × 844 → 844 × 390 → 390 × 844, the short sheet returns to y 616, width 374, labelled "Expand sheet". A large sheet stays at y 10 when the window shrinks to 640. Chromium and WebKit both follow.
   - Screenshots: `490-2145f0d5-recheck-form-keyboard-chromium.png`, `490-2145f0d5-recheck-popover-keyboard-chromium.png`, `490-2145f0d5-recheck-rotate-back-chromium.png`.
3. **Mouse in a part-height sheet: closed.** At 390 and at 700, with a mouse, the switch turns on, the Notify label turns it off, the Notifications row records the click, and the text box takes `hello`. Light and dark, Chromium and WebKit.
   - Screenshot: `490-2145f0d5-recheck-mouse-field-chromium-l.png`.

### Nothing accepted before has moved

- Phone sheet at rest: x 8, width 374, height 220, Close 44 × 44. The prototype Share sheet is the same inset and width.
- The phone sheet and the model-picker sheet close with Escape, Close, and a tap outside, in Chromium and WebKit.
- A long phone menu scrolls inside. End puts Item 40 in view.
- At 1280 the short menu sits above its button (200 × 153 at y 457). The long menu stays inside the window (y 12, height 776) and End shows Item 40. The Share dialog is 460 × 126 at (410, 306), Close 32 with a mouse.
- A full-height sheet with a 59 px inset starts at y 65, and Close sits at y 85.

### Follow-ups

- Linux WebKit still draws phone glass more clearly than Chromium. The rows stay readable. This limit was already recorded.
- Dragging the content of a part-height sheet, and the first Enter on the grabber after a mouse drag, stay as follow-ups from `e3c61305`.

### Limits

Linux Chromium and WebKit. The keyboard was simulated by shrinking the window. No real iPhone or Android phone was used. The four extra interactions were not part of this check.

---

## First-load re-check: `cursor/mobile-lcp-a332` at `eb735934`

**Verdict: revise.** The send arrow is on the first complete composer frame. An early tap now shows a spinner on the tapped control until the app is ready. The spinner then leaves, and the queued overlay still opens later. I measured this commit on 27 Dec 2026 at 10:46 SGT.

**How it was measured.** Production `next start` at `http://localhost:3491` from `/tmp/wlcp` at `eb73593445b4d13ae2c23934cd4a488f2b305d70`. Slow 4G: 562.5 ms delay, 1.47 Mbps down, 675 kbps up, 4x CPU. Chromium, 390 and 1280, light and dark, flag on and off. I judged only the two faults from `6dfcbf95`, and whether anything else on that screen moved. Screenshots: `foundation-visual-review/lcp-eb735934-*`.

### Send arrow from first paint: closed

On the first complete composer frame, the grey send arrow is drawn in all eight combinations. Computed opacity of the arrow wrap is `1` and visibility is `visible`. Send stays disabled. Flag off, the send control stays at opacity 0.5. Flag on, it is at opacity 1.

| Width | Theme | Flag | First complete composer | Arrow |
| --- | --- | --- | ---: | --- |
| 390 | light | off | 1876 ms | drawn |
| 390 | dark | off | 1495 ms | drawn |
| 390 | light | on | 1488 ms | drawn |
| 390 | dark | on | 1490 ms | drawn |
| 1280 | light | off | 1520 ms | drawn |
| 1280 | dark | off | 1517 ms | drawn |
| 1280 | light | on | 1533 ms | drawn |
| 1280 | dark | on | 1529 ms | drawn |

At 390 light flag off, one earlier frame at 1864 ms shows the greeting and an empty composer bar. The next frame, 12 ms later, has plus, Auto, and the arrow. That one-frame gap matches the earlier first-load notes. The arrow does not fade in at ready.

Crops: `lcp-eb735934-send-*.png`. Full frames: `lcp-eb735934-first-*.jpg`.

### Early tap waiting: still open

After the finger lifts, the tapped control shows a 14 px spinner. The icon inside the control drops to opacity 0.28. The live region reads `<Control> waiting`. That spinner stays until ready. I tapped Open sidebar, Connect your API key, and Chat menu at 390, and Search and commands, Collapse sidebar, and Connect your API key at 1280, in all eight combinations. All 24 taps kept the spinner until ready.

At ready the spinner leaves. The overlay is not yet open. Then the queued action runs:

| Tap | Width | Idle after ready, before the action shows |
| --- | --- | --- |
| Open sidebar | 390 | 673 to 771 ms |
| Chat menu | 390 | 1235 to 1440 ms |
| Connect your API key | 390 | 1995 to 2093 ms |
| Search and commands | 1280 | 807 to 1241 ms |
| Connect your API key | 1280 | 2118 to 2196 ms |
| Collapse sidebar | 1280 | 56 to 63 ms, then the sidebar finishes closing |

Connect at 390 light flag off is the clear case. At 4620 ms the spinner is still on the key button. At 4918 ms the app is ready, the spinner is gone, the suggestion chips are there, and Settings is closed. At 6597 ms Settings is still closed. At 6684 ms the Settings sheet is open. The same idle welcome appears after a sidebar tap, a menu tap, and a search tap.

Expected: the waiting state stays until the queued action runs. The welcome should not look idle between ready and that action.

Screenshots: `lcp-eb735934-tap-connect-wait-4620.jpg`, `lcp-eb735934-tap-connect-idle-4918.jpg`, `lcp-eb735934-tap-connect-idle-6597.jpg`, `lcp-eb735934-tap-connect-open-6684.jpg`, and the matching after, ready, and open files for the other taps.

### Nothing else on that screen moved

With no tap, greeting y stays 160 at 390 flag off, 280 at 390 flag on, 184 at 1280 flag off, and 316 at 1280 flag on. The composer box stays put after the first complete frame. Flag off, the four suggestion chips still appear at ready. At 1280 the model label still changes from `Auto` to `Auto Fake` in this lab. Those two ready changes were already recorded on `6dfcbf95`. The send arrow no longer appears at ready, because it is already there.

On a tap, the greeting and composer stay put until the queued overlay opens, except Collapse sidebar, which moves the greeting as the sidebar closes. That move is the action itself.

### Must change

1. **The waiting state ends at ready, before the queued action runs.** After ready, the tapped control looks unused for about 0.7 s to 2.2 s. Then the overlay opens. Keep the spinner, the faded icon, and the live-region text until that action is on screen.

### Limits

Chromium on Linux, local API, emulated Slow 4G and 4x CPU. No real phone. WebKit was not run.

---

## PR 490 sheet-release check at `4f114372`

**Verdict: accept.** A slow drag from large now rests at medium. Slow drag, medium-speed drag and flick land where the prototype lands, up and down. I measured this head on 27 Dec 2026 at 11:10 SGT. [PR 490](https://github.com/zhuocun/agent/pull/490) was still at `4f114372e342ca9908902ebe671722a33f307632`.

**How it was measured.** The gallery ran at `http://localhost:3490/glass-gallery?glass=1` from `/tmp/w490`. The prototype ran from `docs/web-redesign/index.html?bare` (`cbf33157`). Viewport 390 × 844. Chromium used touch and mouse, light and dark. WebKit used mouse, light and dark. Each drag started on the sheet header. Slow drag: 420 px in about 1.1 to 1.4 s. Medium-speed drag: 420 px in about 230 to 370 ms, and 180 px in about 330 to 430 ms. Flick: 180 px in about 15 to 125 ms. I recorded the rest top, the release top, the settled top, and the top at 40, 80, 140, 220, 340, 500 and 750 ms after release. Screenshots: `foundation-visual-review/490-4f114372-*.png`.

The only code change since `2145f0d5` is the release speed. A drag keeps its speed only when it lasts under 160 ms, the last move is under 90 ms old, and the speed is at least 600 px/s. Any other drag settles from the release position.

### Where the sheet lands

Gallery large rest is y 8 to 10. Prototype large rest is y 18 to 20. Both medium rests are y 616. After settle, the gallery grabber reads `Expand sheet` at medium and `Make sheet smaller` at large, matching the prototype.

| Start | Direction | Speed | Gallery | Prototype |
| --- | --- | --- | --- | --- |
| Large | Down | Slow 420 | Medium, y 616 | Medium, y 616 |
| Large | Down | Medium 420 | Medium, y 616 | Medium, y 616 |
| Large | Down | Medium 180 | Large, y 10 | Large, y 20 |
| Large | Down | Flick 180 | Medium, y 616 | Medium, y 616 |
| Large | Up | Slow, medium, flick | Large, y 10 | Large, y 20 |
| Medium | Down | Slow, medium, flick | Closed | Closed |
| Medium | Up | Slow 420 | Large, y 10 | Large, y 20 |
| Medium | Up | Medium 420 | Large, y 10 | Large, y 20 |
| Medium | Up | Medium 180 | Medium, y 616 | Medium, y 616 |
| Medium | Up | Flick 180 | Large, y 10 | Large, y 20 |

The 420 px header drag from large stayed open at medium in every Chromium run, touch and mouse, light and dark, and in every WebKit gallery run. The model-picker sheet did the same on Chromium mouse: expand, drag the header down 420 px, rest at y 616.

On WebKit, one of five prototype medium-speed 420 px drags from large closed. The other four rested at medium. The gallery stayed at medium in all five.

### How it settles

After a slow 420 px drag down from large, both sheets ease from the release top to y 616. Chromium mouse, gallery: 429, 441, 475, 559, 595, 615, 616. Prototype: 424, 442, 479, 549, 597, 615, 616.

After a medium-speed 420 px drag down from large, both still ease to y 616 with no overshoot past that rest. Chromium mouse, gallery: 429, 450, 487, 554, 593, 615, 616. Prototype: 388, 443, 494, 566, 605, 616, 616. The prototype starts a little higher because its large rest is lower, then follows the same path.

After a downward flick from large, both keep the flick speed. Chromium mouse, gallery: 188, 259, 393, 496, 574, 616. Prototype: 169, 241, 381, 490, 583, 616. An upward flick from medium does the same toward large. An upward flick from large rubber-bands past the top, then returns to large.

A short 80 px downward flick from medium closes on both.

### Limits

Linux Chromium and WebKit. No real phone. Touch on WebKit was not run. The four extra interactions stay with the other worker.

---

## Prototype check: 420 px downward drag from large

**Result: the prototype dismisses the sheet.** I ran the gesture on 27 Dec 2026 at 12:50 SGT. The prototype file is `index.html` `9d9dbe9b`. Viewport 390 × 844, mouse, light. The sheet started large. The drag went 420 px down on the header in 8 moves.

The lab could not hold 144 to 148 ms. A mouse move on this machine takes about 15 ms, so 8 moves 8 to 10 ms apart finish outside that window. Every run still dismissed:

- Chromium: 10 of 10 closed. In-page time from press to release was 135 to 140 ms. Earlier Chromium runs at 139 to 161 ms also closed, 56 of 56.
- WebKit: 10 of 10 closed. With 8 to 10 ms between moves, in-page time was 72 to 79 ms. Runs at 131 to 155 ms also closed, 56 of 56.

Release top was about y 386 to 388. After release the sheet left the screen. It did not rest at medium.

---

## PR 501 first-load recheck (`fed2e7ef`)

**Verdict: Revise.** I ran this check on 27 Dec 2026 at 13:50 SGT. Head `fed2e7efc45404e2a0d97c7e75aaf8ee77c9e5d2`. Base `main` `8033487e129f23445b57e9329b372c624b260f8a`. Pull request: [#501](https://github.com/zhuocun/agent/pull/501). Read only. No GitHub comment.

The last tap blocker is closed. An early tap on the slow phone profile looks continuous: the spinner stays on the control until the overlay paints. Three other faults remain. A signed-in Chromium load paints the guest greeting and an empty composer, then replaces that text. Takeover then moves the signed-in composer up 22 px and adds the token line. With the flag off, tablet and desktop no longer match production: the greeting sits 62 px higher and the suggestion rows sit farther apart.

Lab: production `next start` of this head on port 3501, `main` on port 3503, fake-provider API on port 8000. Phone profile for taps and quoted times: Chromium 390 × 844, 4× CPU, Slow 4G (150 ms latency, 1.6 Mbps down, 750 kbps up), flag off (`?glass=0`). WebKit phone used the same viewport and a 150 ms delay plus transfer time on each request. Production comparison: `https://olune-agent-zhuocuns-projects.vercel.app`. Screenshots sit in `foundation-visual-review/` with the `501-fed2e7e-` prefix.

### Merge blockers

**1. Flag off, loaded tablet and desktop do not match production.** The suggestion rail now keeps `min-h-[13.5rem]` (216 px) at every width. Production and `main` size that rail to the chips: 216 px on the phone, 92 px at 768 and 1280. The extra 124 px lifts the welcome block by 62 px.

| Width | Production greeting y | Head greeting y | Production rail height | Head rail height |
| --- | --- | --- | --- | --- |
| 390 | 160 | 160 | 216 | 216 |
| 768 | 364 | 302 | 92 | 216 |
| 1280 | 246 | 184 | 92 | 216 |

Chromium and WebKit both show this. Phone loaded look matches production, including greeting, chips, composer and colours. Lab model labels read `Auto Fake` after ready. Production reads `Auto`. That label is the fake provider, not a layout fault.

Screenshots: `501-fed2e7e-head-tablet-l.png`, `501-fed2e7e-prod-tablet-l.png`, `501-fed2e7e-head-desktop-l.png`, `501-fed2e7e-prod-desktop-l.png`, `501-fed2e7e-head-phone-l.png`, `501-fed2e7e-prod-phone-l.png`.

**2. Signed-in Chromium first paint changes the greeting and the draft.** On the slow phone profile, the first painted frame shows `Got an idea?` and an empty composer. The next frame, 11 to 13 ms later, shows the account greeting and `Keep this draft across reload`. Light: frames at 595 ms and 606 ms. Dark: frames at 620 ms and 633 ms. In-page samples held the guest text for 34 ms in light and 39 ms in dark. The greeting also grows from one line to two, so the block jumps. WebKit first samples already had the name and the draft. I did not catch a guest frame there. WebKit first paint on this profile arrived near 1.5 s, after the boot script had already filled the fields.

Screenshots: `501-fed2e7e-signed-flash-guest-l.jpg`, `501-fed2e7e-signed-flash-named-l.jpg`, `501-fed2e7e-signed-flash-guest-d.jpg`, `501-fed2e7e-signed-flash-named-d.jpg`.

**3. Signed-in takeover still moves the composer and adds text.** After the name and draft are on screen, takeover keeps that text. The composer then moves from y 724 to y 702. The send control turns blue. The line `8 tokens in` appears under the composer. Chromium light and dark, and WebKit light and dark, all show the 22 px move. Chromium layout shift on that path was 0.006. Guest takeover on the phone does not move the greeting or the composer. Layout shift was 0. The chips fill the reserved rail. The model label changes from `Auto` to `Auto Fake` in this lab.

Screenshots: `501-fed2e7e-signed-early-l.png`, `501-fed2e7e-signed-takeover-l.jpg`, `501-fed2e7e-signed-takeover-send-l.jpg`, `501-fed2e7e-signed-ready-l.png`, `501-fed2e7e-guest-early-l.png`, `501-fed2e7e-guest-ready-l.png`.

### Early tap continuity

The last blocker is closed. On the slow phone profile, a tap before ready puts a spinner on the control within 11 to 36 ms. The spinner stays through ready. The overlay paints in the same screenshot in which the spinner is gone. I found no sampled frame with the spinner gone and the overlay still absent.

Chromium phone, light and dark, ready-to-open:

| Control | Ready to overlay |
| --- | --- |
| Open sidebar | 120 to 169 ms |
| Chat menu | 95 to 115 ms |
| Search and commands | 113 to 139 ms |
| Connect your API key | 160 to 190 ms |

Those times sit near the author's 155, 0, 157 and 180 ms. The spinner covers the wait, so the eye sees the control working until the overlay arrives.

WebKit phone: spinner on within 14 to 36 ms. Overlay painted in the same screenshot as spinner clear, in light and dark, for all four controls.

Tablet 768 and desktop 1280, Chromium and WebKit: Search, Connect and Chat menu each kept the spinner until the overlay opened. Idle gap 0 ms in every run.

Screenshots: `501-fed2e7e-tap-sidebar-wait.png`, `501-fed2e7e-tap-sidebar-open.png`, `501-fed2e7e-tap-connect-wait.png`, `501-fed2e7e-tap-connect-open.png`, `501-fed2e7e-tap-menu-open.png`.

### Composer visible and LCP

Same phone profile, flag off, five cold loads each. Median of five.

| Build | Composer visible | LCP | First paint | Ready |
| --- | --- | --- | --- | --- |
| `main` `8033487e` | 2759 ms | 2776 ms | 564 ms | not marked |
| Head `fed2e7ef` | 591 ms | 604 ms | 600 ms | 2679 ms |

`main` composer runs: 2838, 2759, 2745, 2789, 2749. LCP runs: 2860, 2776, 2772, 2804, 2760.

Head composer runs: 584, 598, 591, 593, 586. LCP runs: 600, 612, 604, 608, 600.

Head composer visible is 2168 ms sooner than this `main` median. Head LCP is 2172 ms sooner. The author quoted 2975 ms to 654 ms. This lab's `main` median is lower than 2975 ms, and this lab's head median is lower than 654 ms. The drop is the same kind of change.

### Guest takeover

Phone, light and dark, Chromium and WebKit: greeting, composer, send control and Connect your API key stay put. Layout shift 0. Chips appear in the reserved rail. Tablet and desktop guest takeover also keep the greeting in place on this head. Those loaded pages still fail the production look in blocker 1.

### Limits

Linux Chromium and WebKit. No real phone. No iPhone Safari. Quoted times are Chromium only, as the author measured them. The fake provider supplies the model list, so ready labels read `Auto Fake` in this lab.

---

## PR 501 first-load recheck (`d6ddda6a`)

**Verdict: Accept.** I ran this check on 27 Dec 2026 at 16:27 SGT. Head `d6ddda6a869ce9c312a971f80dc8be4a7f4834f7`. Base `main` `d5ed973ea0254642960e86e64670ef78c4b62642`. Pull request: [#501](https://github.com/zhuocun/agent/pull/501). Read only. No GitHub comment.

The three blockers from `fed2e7ef` are closed. With the flag off, loaded tablet and desktop match production. A signed-in first frame already shows the account greeting and the saved draft. Takeover then keeps the composer, the blue Send control, and the token line where they were. Guest phone loading and early taps still look right.

Lab: production `next start` of this head on port 3505, fake-provider API on port 8000. Phone profile for first paint, taps and quoted times: Chromium 390 × 844, 4× CPU, Slow 4G (150 ms latency, 1.6 Mbps down, 750 kbps up), flag off (`?glass=0`). WebKit used the same viewports and a 150 ms delay plus transfer time on each request. Production comparison: `https://olune-agent-zhuocuns-projects.vercel.app`. Screenshots sit in `foundation-visual-review/` with the `501-d6ddda6-` prefix.

### Blocker 1: flag off, loaded tablet and desktop match production

The suggestion rail is 216 px on the phone and 92 px at 768 and 1280. Greeting y, rail box and composer y match production in Chromium and WebKit, light and dark.

| Width | Production greeting y | Head greeting y | Production rail height | Head rail height | Production composer y | Head composer y |
| --- | --- | --- | --- | --- | --- | --- |
| 390 | 160 | 160 | 216 | 216 | 724 | 724 |
| 768 | 364 | 364 | 92 | 92 | 904 | 904 |
| 1280 | 246 | 246 | 92 | 92 | 680 | 680 |

Lab model labels read `Auto Fake` after ready. Production reads `Auto`. That label is the fake provider, not a layout fault.

Screenshots: `501-d6ddda6-head-tablet-l.png`, `501-d6ddda6-prod-tablet-l.png`, `501-d6ddda6-head-desktop-l.png`, `501-d6ddda6-prod-desktop-l.png`, `501-d6ddda6-head-tablet-d.png`, `501-d6ddda6-prod-tablet-d.png`, `501-d6ddda6-webkit-head-tablet-l.png`, `501-d6ddda6-webkit-head-desktop-d.png`.

### Blocker 2: signed-in first frame already shows the account greeting and the draft

On the slow phone profile, the first complete Chromium frame shows `Got an idea, <name>?` and `Keep this draft across reload`. Light: 607 ms. Dark: 607 ms. I found no guest greeting and no empty composer on any later frame. Greeting box and composer box stay put through ready. WebKit first samples, near 1.55 s, already had the name and the draft. Tablet and desktop first complete frames show the same name and draft.

Screenshots: `501-d6ddda6-signed-first-l.jpg`, `501-d6ddda6-signed-first-d.jpg`, `501-d6ddda6-signed-first-l.png`, `501-d6ddda6-webkit-signed-first-l.png`, `501-d6ddda6-webkit-signed-first-d.png`, `501-d6ddda6-signed-tablet-first-l.png`, `501-d6ddda6-signed-desktop-first-l.png`.

### Blocker 3: signed-in takeover does not move the composer

From the first complete frame through ready, the composer stays at y 702 on the phone, y 900 at 768, and y 676 at 1280. Send is blue from that first frame. On the phone, `8 tokens in` is visible from the first frame. At ready the same line stays in the same place. Phone layout shift was 0 in Chromium and WebKit, light and dark.

At 768 and 1280 the token line stays hidden at rest, both before and after ready. That matches the loaded composer on those widths. The composer does not move. Chromium layout shift on those signed-in loads was 0.008 at 768 and 0.005 at 1280, from the suggestion chips filling the reserved rail. WebKit layout shift was 0.

The chips still appear at ready. The model label still changes from `Auto` to `Auto Fake` in this lab. Those two ready changes were already recorded on earlier heads.

Screenshots: `501-d6ddda6-signed-ready-l.png`, `501-d6ddda6-signed-tablet-ready-l.png`, `501-d6ddda6-signed-desktop-ready-l.png`.

### Guest phone loading and early taps

Guest phone first paint through ready keeps greeting y 160 and composer y 724. Layout shift 0 in Chromium and WebKit, light and dark. The chips fill the reserved rail at ready.

On the slow phone profile, a tap before ready puts a spinner on the control. Chromium spinner times after the tap: 36 to 49 ms. WebKit: 40 to 55 ms. The spinner stays through ready. The overlay paints with no idle gap.

Chromium phone, light and dark, ready-to-open:

| Control | Ready to overlay |
| --- | --- |
| Open sidebar | 128 to 146 ms |
| Chat menu | 107 to 116 ms |
| Search and commands | 131 to 151 ms |
| Connect your API key | 186 to 199 ms |

WebKit phone: overlay painted in the same sample as ready, idle gap 0 ms, in light and dark, for all four controls.

Screenshots: `501-d6ddda6-guest-first-l.png`, `501-d6ddda6-guest-ready-l.png`, `501-d6ddda6-guest-first-d.png`, `501-d6ddda6-tap-sidebar-wait.png`, `501-d6ddda6-tap-sidebar-open.png`, `501-d6ddda6-tap-connect-wait.png`, `501-d6ddda6-tap-menu-wait-d.png`, `501-d6ddda6-tap-search-open.png`.

### Composer visible and LCP

Same phone profile, flag off, five cold loads. Median of five.

| Build | Composer visible | LCP | First paint | Ready |
| --- | --- | --- | --- | --- |
| Head `d6ddda6a` | 579 ms | 592 ms | 588 ms | 2638 ms |

Composer runs: 584, 573, 579, 585, 573. LCP runs: 596, 588, 592, 600, 588.

The author quoted 626 ms and 584 ms. This lab's medians sit near those figures. An earlier five-run pass on the same head, at 16:20 SGT, had composer 592 ms and LCP 608 ms.

### Limits

Linux Chromium and WebKit. No real phone. No iPhone Safari. Quoted times are Chromium only, as the author measured them. The fake provider supplies the model list, so ready labels read `Auto Fake` in this lab. WebKit tap screenshots after the tap often arrived after the overlay, because the screenshot itself waited. The in-page samples are the tap evidence for WebKit.

---

## PR 501 signed-in privacy recheck (`0bc0a0e6`)

**Verdict: Revise.** I ran this check on 27 Dec 2026 at 17:32 SGT. Head `0bc0a0e67578febd1a237dd4736048331ac71c50`. Base `main` `616a60cc2bdc0f965e8aa870d588d907ab423e05`. Pull request: [#501](https://github.com/zhuocun/agent/pull/501). Read only. No GitHub comment.

The privacy change keeps the account name and the saved draft off the page until bootstrap confirms the session. The reserved space holds that layout on a slow bootstrap. Guest first screens are unchanged. Bootstrap failure settles on the error screen with no name and no draft.

When the text appears, the composer moves. On the phone it drops 22 px, the token line leaves, and Send loses its blue fill. About 40 ms later the draft appears and those three return. Tablet and desktop move 4 px in the same gap.

Lab: production `next start` of this head on port 3506, fake-provider API on port 8000. Flag off (`?glass=0`). Phone profile: Chromium 390 × 844, 4× CPU, Slow 4G. WebKit used a 150 ms delay plus transfer time on each request. Slow bootstrap held `/api/bootstrap` for 1.8 s after first paint. Short draft: `Keep this draft across reload`. Long draft: four lines. Screenshots sit in `foundation-visual-review/` with the `501-0bc0a0e-` prefix.

### Merge blocker

When bootstrap confirms a signed-in session, the greeting appears before the draft. In that gap the reserved token line and the blue Send fill drop, and the composer moves. Then the draft appears and the composer returns.

| Width | Composer y while reserved | Composer y in the gap | Composer y after the draft | Move |
| --- | --- | --- | --- | --- |
| 390, short draft | 702 | 724 | 702 | 22 px |
| 390, long draft | 546 | 568 | 546 | 22 px |
| 768, short draft | 900 | 904 | 900 | 4 px |
| 768, long draft | 760 | 764 | 760 | 4 px |
| 1280, short draft | 676 | 680 | 676 | 4 px |
| 1280, long draft | 592 | 596 | 592 | 4 px |

Chromium and WebKit, light and dark, short and long drafts, all showed this gap on a held bootstrap. The gap lasted 35 to 86 ms. Chromium phone loads with no hold showed the same 22 px move. WebKit phone loads with no hold skipped the gap in the samples; the held WebKit phone loads still showed it.

The greeting itself stays at the reserved y. The AI note stays. The move is the composer, because the reserved token line leaves before the real token line arrives.

Screenshots: `501-0bc0a0e-short-phone-jump-l.jpg`, `501-0bc0a0e-long-phone-jump-l.jpg`, `501-0bc0a0e-short-tablet-jump-l.jpg`, `501-0bc0a0e-short-desktop-jump-l.jpg`.

### What held

Until bootstrap returns, the greeting stays empty and the composer stays empty. No guest greeting, no account name, and no draft text appeared in any sample or first-frame screenshot. Chromium first complete frames on the phone were near 680 ms. The reserved greeting height matches the later named greeting: 80 px on the phone, 180 px at 768, 144 px at 1280. The reserved composer height matches the later draft: 44 px for the short draft, 200 px for the long draft on the phone.

On a slow bootstrap the reserved screen is a blank greeting gap, the AI note, an empty suggestion rail, and an empty composer. The long draft leaves a tall empty composer. That look is sparse. It does not collapse, overlap, or show the hidden text.

After the draft appears, the greeting, composer, blue Send, and phone token line sit where the reserved layout put them.

Screenshots: `501-0bc0a0e-short-phone-held-l.png`, `501-0bc0a0e-short-phone-ready-l.png`, `501-0bc0a0e-long-phone-held-l.png`, `501-0bc0a0e-long-phone-ready-l.png`, `501-0bc0a0e-short-phone-held-d.png`, `501-0bc0a0e-long-tablet-held-l.png`, `501-0bc0a0e-long-tablet-ready-l.png`, `501-0bc0a0e-short-desktop-held-l.png`, `501-0bc0a0e-long-desktop-held-d.png`, `501-0bc0a0e-webkit-long-phone-held-l.png`, `501-0bc0a0e-webkit-short-phone-held-d.png`.

### Bootstrap failure

A forced `/api/bootstrap` 500 settled on `Couldn't start your session` with `Try again`. Phone, tablet, and desktop, Chromium and WebKit, light and dark. The account name and the draft never appeared. The reserved welcome left the screen.

Screenshots: `501-0bc0a0e-fail-phone-l.png`, `501-0bc0a0e-fail-tablet-d.png`, `501-0bc0a0e-fail-desktop-l.png`.

### Guest first screen

Guest first paint through ready still shows `Got an idea?` and an empty composer. Greeting y, rail height, and composer y match the last accept.

| Width | Greeting y | Rail height | Composer y |
| --- | --- | --- | --- |
| 390 | 160 | 216 | 724 |
| 768 | 364 | 92 | 904 |
| 1280 | 246 | 92 | 680 |

Phone layout shift stayed 0. Tablet and desktop layout shift stayed at the chip fill already recorded on `d6ddda6a`.

Screenshots: `501-0bc0a0e-guest-phone-l.png`, `501-0bc0a0e-guest-tablet-l.png`, `501-0bc0a0e-guest-desktop-d.png`.

### Limits

Linux Chromium and WebKit. No real phone. No iPhone Safari. The fake provider supplies the model list, so ready labels read `Auto Fake` in this lab. Account names in this lab are the generated local part of the sign-in email, so the named greeting wraps more than a short first name would.

---

## PR 501 signed-in handover and flag-on switch (`3d991d2e`)

**Verdict: Revise.** I ran this check on 27 Dec 2026 at 17:58 SGT. Head `3d991d2e752340aebea22267f7d21a9af6a056bc`. Base `main` `616a60cc2bdc0f965e8aa870d588d907ab423e05`. Pull request: [#501](https://github.com/zhuocun/agent/pull/501). Read only. No GitHub comment. GitHub reports the pull request as `dirty` against `main`.

The last blocker is closed. When bootstrap confirms the account, the greeting, the draft, the phone token line, and Send appear in the same frame. The composer does not move. Text typed before the saved draft appears keeps the saved draft first, then the typed text on the next line.

With the flag on, the first screen does switch to the new frame. On the phone and on the desktop the greeting and the composer stay put. On the tablet the composer moves 16 px left and grows 16 px, and the greeting moves 8 px left.

Lab: production `next start` of this head on port 3507, fake-provider API on port 8000. Signed-in takeover and early typing used flag off (`?glass=0`). The flag-on check used `?glass=1`. Phone profile: Chromium 390 × 844, 4× CPU, Slow 4G. WebKit used a 150 ms delay plus transfer time on each request. Held bootstrap held `/api/bootstrap`. Every animation frame was sampled. Screenshots sit in `foundation-visual-review/` with the `501-3d991d2-` prefix.

### Last blocker: signed-in handover

Forty-eight runs: Chromium and WebKit, phone 390, tablet 768, desktop 1280, light and dark, short and long drafts, held and normal loads. Every run had two sampled states only. The first state is the reserved screen: empty greeting, empty composer, reserved token line, blue Send. The next state has the named greeting and the full draft together. No frame showed the greeting without the draft. Composer y stayed the same from the reserved frame through ready. The largest y change was 0.

| Width | Short draft composer y | Long draft composer y | Greeting y |
| --- | --- | --- | --- |
| 390 | 702 | 546 | 152 |
| 768 | 900 | 760 | 304 |
| 1280 | 676 | 592 | 210 |

On the phone the reserved token line stayed visible through the hold (`8 tokens in` for the short draft, `54 tokens in` for the long draft). After the reveal the real token line was present. Send kept the same fill across the reveal. Chromium phone screencast frames show the reserved screen, then the greeting and the draft together, with the composer unmoved.

Until bootstrap returns, the greeting stays empty and the composer stays empty. The reserved greeting height matches the later named greeting. The reserved composer height matches the later draft: 44 px for the short draft, 200 px for the long draft on the phone.

Screenshots: `501-3d991d2-short-phone-held-l.png`, `501-3d991d2-short-phone-ready-l.png`, `501-3d991d2-short-phone-cast-reserved.jpg`, `501-3d991d2-short-phone-cast-reveal.jpg`, `501-3d991d2-long-phone-held-l.png`, `501-3d991d2-long-phone-ready-l.png`, `501-3d991d2-short-tablet-held-l.png`, `501-3d991d2-short-tablet-ready-l.png`, `501-3d991d2-short-desktop-held-l.png`, `501-3d991d2-short-desktop-ready-l.png`, `501-3d991d2-webkit-short-phone-held-l.png`, `501-3d991d2-webkit-short-phone-ready-l.png`.

### Text typed before the saved draft

Held bootstrap, type `typed first`, then release. Twelve runs: Chromium and WebKit, three widths, light and dark. The held composer stayed empty. After the person typed, the composer showed `typed first`. After the owner was confirmed, the composer showed `saved account draft` on the first line and `typed first` on the next line. The greeting was present. The phone token line read `8 tokens in`.

Screenshots: `501-3d991d2-early-phone-l.png`, `501-3d991d2-webkit-early-phone-l.png`, `501-3d991d2-early-tablet-l.png`.

### Flag on: first screen switch

Guest first paint with `?glass=1` shows the welcome shell: hamburger, `Olune`, search, more. After the new frame mounts, the phone header becomes the glass toolbar (menu and search on the left, compose and more on the right). Tablet and desktop keep the sidebar and replace the old header with the glass more control. Greeting y and composer y stay the same on every width.

On a slow Chromium load the glass toolbar arrived about 1.4 s after the composer was visible. On a slow WebKit load it arrived about 0.4 s after. Fast loads switched within a few tens of milliseconds. After the switch, every settle run showed the glass toolbar.

Held phone loads typed `typed before the frame`, set the caret to 6–12, and tapped Open sidebar before the frame switch. Chromium and WebKit kept the text, the focus, and the caret across the switch. After ready, the Chats sheet opened and the typed text stayed. Focus left the composer because Chats took it.

### Merge blocker

On the tablet, the flag-on switch moves the first screen. Chromium and WebKit, light and dark, slow and fast, all showed the same shift.

| Box | Before the glass frame | After the glass frame | Move |
| --- | --- | --- | --- |
| Composer | x 312, width 432, y 904 | x 296, width 448, y 904 | 16 px left, 16 px wider |
| Greeting | x 406, y 407 | x 398, y 407 | 8 px left |

Phone composer stayed `[24, 724, 342, 44]`. Desktop Chromium composer stayed `[465, 680, 638, 44]`. Desktop WebKit composer stayed `[429, 680, 709, 44]`. Those widths did not jump.

Screenshots: `501-3d991d2-flag-phone-shell-l.png`, `501-3d991d2-flag-phone-glass-l.png`, `501-3d991d2-flag-phone-glass-d.png`, `501-3d991d2-flag-webkit-phone-glass-l.png`, `501-3d991d2-flag-tablet-shell-l.png`, `501-3d991d2-flag-tablet-glass-l.png`, `501-3d991d2-flag-webkit-tablet-glass-l.png`, `501-3d991d2-flag-desktop-shell-l.png`, `501-3d991d2-flag-desktop-glass-l.png`, `501-3d991d2-flag-webkit-desktop-glass-l.png`, `501-3d991d2-flag-held-chromium-glass-l.png`, `501-3d991d2-flag-held-chromium-chats-l.png`, `501-3d991d2-flag-held-webkit-glass-l.png`, `501-3d991d2-flag-held-webkit-chats-l.png`.

### Limits

Linux Chromium and WebKit. No real phone. No iPhone Safari. The fake provider supplies the model list, so ready labels read `Auto Fake` in this lab. Account names in this lab are the generated local part of the sign-in email, so the named greeting wraps more than a short first name would. This check did not send the early typed text. Tablet and desktop token lines stay hidden until hover or focus, so the handover check on those widths used composer y, greeting, draft, and Send fill.
