---
cursor:
  subagentId: "bc-d94c00b3-2f5e-51c6-ba98-dd470d499bb3"
---

# Overlay-gaps visual review: `cursor/glass-overlay-gaps-58f2`

**Verdict: revise. Two merge blockers.**

Head `5909aaf45bd05a707d3990e5bf06491be8a02216`. Base `2145f0d5c76ed2c2a0db45ab275a08629df061fb` (PR 490). Only what this head adds over that base is judged. Read only: no code change, no pull request.

**References.** Prototype `docs/web-redesign/index.html` sha256 `cbf33157e27000b33a2bb30e27a62081634573157d6e0981a89c7114cdb7e34e`. Spec `docs/web-redesign/build-spec.md` sha256 `6948e24431fdf3d8b2f4e2362fedf1b974578af47e6264c1708abb97eb359843`, sections 1 to 9, 13 and 15. Builder notes `internal/overlay-gaps-shared-audit.md`. Method `internal/foundation-visual-review.md`, including the follow-up behaviour for this branch.

**How it was measured.** Gallery `http://127.0.0.1:3012/glass-gallery?glass=1` beside the prototype. Chromium and WebKit. Widths 390, 768 and 1280. Light and dark. Touch and mouse. Large text AX5, Reduce Motion, Reduce Transparency, Increase Contrast, forced colours. Bounds, type, colour, glass and motion came from computed style and `getBoundingClientRect`, plus timed frames. Every screenshot in `internal/overlay-gaps-visual-review/` was opened. Linux only, no real iPhone. The keyboard was a shortened visual viewport, not a device keyboard.

Pictures: gallery on its own unless the name says proto.

## Merge blockers

A user would notice both of these. A screen built on the shared control would inherit them.

### 1. Disclosure control uses body type, and stays 44 px high with a mouse

The work-line control is `CollapsibleGlassTrigger` with class `g-stp`. The prototype control is `button.stp.t-sh`. Spec section 2: subhead is 15/20 on touch and on the phone layout, 13/18 with a mouse at 768 and up. Spec section 2: mouse controls at that size are 32 px in menus and 24 px at the least. The prototype sets `.ptr .stp` to `min-height: 34px`.

`.g-stp` sets flex, gap 7, `min-height: 44px`, colour `--label2`, and no font size. It never takes `--sh` / `--sh-l`. There is no pointer rule.

| Case | Prototype | Build |
| --- | --- | --- |
| 390 touch, light and dark, Chromium and WebKit | 15/20, height 44, min-height 44 | 16/24, height 44, min-height 44 |
| 768 and 1280 mouse | 13/18, height 34, min-height 34 | 16/24, height 44, min-height 44 |
| 768 touch | 15/20, height 44 | 16/24, height 44 |
| AX5, 390 touch | 49/58, height 232, label wraps | 16/24, height 44, label stays one line |
| AX5, 1280 mouse | 41/56, height 112 | 16/24, height 44 |

Gap 7 and colour `rgb(92, 92, 98)` light, `rgb(174, 174, 182)` dark, match. Chevron turns 90 degrees when open. Forced colours set the label to black or white. The type and the mouse height do not.

Screenshots: `390-light-disclosure-gallery.png`, `1280-mouse-disclosure-gallery.png`, `1280-mouse-disclosure-proto.png`, `390-ax5-disclosure-gallery.png`, `1280-ax5-disclosure-gallery.png`.

### 2. At AX5, a short downward drag shrinks the phone sheet and cuts the body

Follow-up and prototype: a slow drag that does not pass the dismiss line springs back to the resting height. Prototype Share sheet at AX5, Chromium: rest top 311.7, height 524.3. After a 40 px drag at 4 px / 40 ms: top 312.7, height 523.3. WebKit rest height 523.3, after 523.3.

Build Share sheet at AX5, Chromium and WebKit: rest top 554, height 282. After the same drag: top 614, height 222. The body line "Phone sheet chrome." is cut. At the default size the same drag returns to top 616, height 220, and the line stays whole.

Pane child height stayed 124 px before and after. The sheet opened taller at AX5, then settled to the default medium height.

Screenshots: `390-ax5-sheet-rest.png`, `390-ax5-flick-after-slow40.png`, `390-ax5-flick-after-slow40-webkit.png`, `390-ax5-proto-share-rest.png`, `390-ax5-proto-share-after-slow40.png`, `390-light-flick-slow40.png`.

## Design conflicts, not guessed

**AX5 confirm title.** Spec section 2: names wrap instead of being cut. Spec also caps a dialog title at 28 px. The prototype confirm title uses headline size, 53/62 at AX5 on the phone and 47/69 with a mouse, and it does not wrap. At 390 AX5 both plates clip "Delete conversation?" (`390-ax5-confirm.png`, `390-ax5-confirm-proto.png`). Title box width 383 on a 300 plate, height 124, in both. At 1280 AX5 both titles wrap to two lines and sit about 16 px wider than the plate (`1280-ax5-confirm-gallery.png`, `1280-ax5-confirm-proto.png`). The build matches the prototype. The spec wrap rule and the 28 px cap do not match the prototype. This review does not pick one.

**Wide dialog pages.** Spec: Settings is a sheet with pages on the phone, and a dialog at 768 and up. Follow-up D gives wide dialogs a `.32 / 1` page spring. The gallery opens pages only through `SheetGlass`, which forces sheet chrome. At 1280 that host is a 1264 × 220 sheet at y 572 (`1280-paged-usage.png`). Pages still slide, and Back is named "Back to Settings". A wide dialog with pages was not on the gallery, so that path was not measured.

## Matches

### Sheet pages

Phone sheet at 390: 374 × 220.5 at (8, 615.5). Title 17/21. Close 44 × 44. Push to Usage. Back named "Back to Settings". Focus stays in the sheet. The page under the new one moves to −28% and fades.

Chromium 390 push, from the first frame that has two panes:

| Time | Incoming x | Under x | Under opacity |
| --- | --- | --- | --- |
| first two-pane frame, 145 ms | 98.0% | −0.5% | 0.98 |
| 195 ms | 71.6% | −7.9% | 0.72 |
| 228 ms | about 52% | −13.4% | 0.52 |
| 432 ms | 1.6% | −27.5% | 0.02 |

Follow-up sample at 390: incoming 96% at 40 ms through 5% at 304 ms. The gallery clock starts later than that sample. The path is the same spring. Reduce Motion jumps to the end state by 45 ms: under −28% opacity 0, incoming 0% opacity 1 (`390-rm-pages-usage.png`). WebKit 390 follows the same transforms, with later frame times.

At 768 the gallery host is still a sheet, 752 wide. At 1280 see the design note above.

Screenshots: `390-light-pages-usage.png`, `390-light-pages-proto-usage.png`. The prototype Usage page has the real settings content. The gallery page is the stub "Usage page".

### Context menu lift

Phone only. After the press, the copy stays on the row. Gallery 390: source (24, 492, 162 × 44). Copy radius 26, fill white, source `visibility: hidden`. Menu (40, 546, 258 × 108), 10 px below the copy. Dim opacity 1. Pin and Delete stay on screen. Wide windows: no copy, menu 200 wide with a mouse and 240 on touch.

The gallery trigger is a short button, so the copy is not a full-width chat row. The prototype row copy is inset to x 5, width 380. Spec B describes chat rows and the user's bubble. The shared lift on the gallery button matches the placement rules.

Screenshots: `390-light-lift-gallery.png`, `390-light-lift-proto.png`.

### Anchored confirm

| | 390 | 768 / 1280 mouse | 768 / 1280 touch |
| --- | --- | --- | --- |
| Width | 300 | 320 | 320 |
| Radius | 30 | 14 | 22 |
| Height | 232 | 146 | 160 |
| Padding and gap | 20 16 16, gap 10 | 18 16 14, gap 6 | same as mouse |
| Buttons | stacked, 50 high, Delete then Cancel | side by side, 38 high, Cancel then Delete | side by side, 50 high |
| Title | 17/22 weight 650 | 15/22 weight 650 | 17/22 |
| Body | 15/20 `rgb(60, 60, 67)` | 13/18 | 15/20 |
| First focus | the plate | Cancel | Cancel |

Start frame at 390: 179 × 143, radius 26. Interrupt mid-open, then Escape: closed. Light glass `blur(18px) saturate(2)`, fill `rgba(249, 249, 252, 0.6)`. Dark fill `rgba(36, 37, 44, 0.64)`. Reduce Transparency fill `rgb(248, 248, 251)`, no blur. Prototype 1280 Sign Out plate 321 × 146. Destructive text `rgb(158, 0, 22)`.

Screenshots: `390-light-confirm-gallery.png`, `390-light-confirm-proto.png`, `1280-mouse-confirm-gallery.png`, `1280-mouse-confirm-proto.png`, `768-touch-confirm-gallery.png`, `390-dark-webkit-confirm-gallery.png`, `390-rt-confirm.png`.

### Flick to dismiss

Default 390: rest top 615.4 to 616. Fast downward drag: mid top about 857, then gone. Slow 40 px drag: still open, top 616. Prototype fast drag also closes. Reduce Motion slow 40 px: still open, top 616.

The AX5 rest failure is blocker 2.

Screenshot: `390-light-flick-dismissed.png`.

### Keyboard and sheets

Long sheet before the keyboard: top 311.5, height 524.5, grabber "Expand sheet". After the viewport shortens: top 9.4, height 410.6, large, grabber "Make sheet smaller". Form sheet top 192, height 220. Field top 266, bottom 310, visible. Same numbers in Chromium and WebKit, light and dark, at 390.

Screenshots: `390-light-keyboard-sheet.png`, `390-light-keyboard-form.png`.

### Dialog action icons

Plus sheet at 390: Add, 44 × 44, plus glyph, no check. Default Save stays a check, and it is disabled until the field has text. At 1280 mouse the Add control is 32 × 32. Prototype Memory uses a plus named "Add a fact". Spec section 15: an icon-only control keeps today's name. The gallery name is "Add".

### Field outlines

Answer field, `outline="always"`: 3 px solid, offset 0, when focused. Light `rgb(27, 75, 143)`. Dark `rgb(242, 223, 167)`. Increase Contrast light `rgb(13, 47, 99)`, dark `rgb(255, 237, 184)`. Email stays caret-only at rest and on focus: outline style none. Increase Contrast and forced colours also outline Email, 3 px, offset 2. Click and Tab on Answer at 1280 keep offset 0. AX5 Answer type 53/62, height 84 to 86, outline still 3 px at offset 0.

A later `.focus()` pass at 1280 reported outline style none. Click and Tab rechecks showed the 3 px ring. The click result is the one used here.

Screenshots: `390-light-answer-outline.png`, `390-fc-fields.png`, `1280-fc-fields.png`.

### Loading and typing

Skeleton: radius 6, fill `rgba(118, 118, 128, 0.13)` light, `rgba(120, 120, 128, 0.26)` dark, animations `glass-wait-in` 0.2 s then `glass-wait` 1.6 s, delay 0.2 s and 0.4 s. Spec section 4: radius 6, `--fill`, 1.6 s pulse, wait 200 ms. Reduce Motion: animation none, opacity 1. One status "Loading chat". "Still working" spinner 20 px, `glass-spin` 0.9 s. Reduce Motion spinner fades 1.6 s and does not spin. Typing row `aria-hidden`, no `role="status"`.

Screenshot: `390-light-skeleton-typing.png`.

## Other differences

These are listed apart from the merge blockers.

- Phone confirm left edge is 20 in Chromium and 12.6 in WebKit. Both plates stay on screen. Spec asks for 12 px from the window edge.
- Forced-colours Answer outline is 3 px at offset 0 in both engines. Chromium uses `rgba(5, 0, 73, 0.8)`. WebKit 1280 uses `rgb(27, 75, 143)`. The ring is visible in both.
- Gallery lift copy padding measured 18 px. Spec B chat-row padding is 12. The gallery source is a padded button, not a chat row.
- Prototype skeleton radius in one loading scene measured 22. Spec and gallery bars are radius 6. The gallery matches the spec.

## Limits

Linux Chromium and WebKit. No real iPhone, no Safari blur. Touch drags used Playwright mouse down/move/up on a touch context. Keyboard open was a visual-viewport shrink. Wide dialog pages were not on the gallery.
