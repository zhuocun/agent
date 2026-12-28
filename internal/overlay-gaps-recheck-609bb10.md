---
cursor:
  subagentId: "bc-d94c00b3-2f5e-51c6-ba98-dd470d499bb3"
---

# Overlay-gaps recheck: `609bb1019d83e77d18d54bf721d69cdb94316566`

**Current verdict for `7d52cc5264787c87b1d1242f3a8126009bf3b14f`: revise. One merge blocker.**

The AX5 phone confirm blocker from `609bb10` is closed. The phone confirm at normal text size grew from 232 px to 252 px. Tablet and desktop confirms kept the earlier sizes.

This file first judged commit `609bb1019d83e77d18d54bf721d69cdb94316566`. The section below records the later confirm recheck at `7d52cc5`. The `609bb10` findings stay after that section. Read only: no code change, no pull request.

## Recheck of the AX5 phone confirm at `7d52cc5`

This recheck judges commit `7d52cc5264787c87b1d1242f3a8126009bf3b14f` on `cursor/glass-overlay-gaps-rebased-58f2` (PR 504). It covers only the AX5 phone confirm, the longer delete text, and the confirm at normal text size on phone, tablet, and desktop.

**How it was measured.** Gallery `http://127.0.0.1:3014/glass-gallery?glass=1` from a worktree at `7d52cc5`. The `609bb10` gallery stayed on `http://127.0.0.1:3015/glass-gallery?glass=1` for the default-size comparison. Prototype `http://127.0.0.1:8766/index.html?bare`. Chromium and WebKit. Viewport 390 × 844 for the phone, 768 × 800 and 1280 × 800 for tablet and desktop. Bounds came from `getBoundingClientRect`. Screenshots for this recheck use the `7d52` and `609` prefixes in `internal/overlay-gaps-recheck-609bb10/`. Linux only.

The gallery confirm body is “This will delete this chat permanently.” The longer real delete text is the prototype sentence: This will delete “Which lock to use for stock updates” permanently. This can't be undone. The gallery opened with that longer sentence after the served gallery script used the prototype copy.

### Merge blocker

#### The phone confirm at normal text size grew from 232 px to 252 px

At `609bb10`, the gallery phone confirm at 390 and the default text size is 300 × 232, radius 30, title 17/22. Cancel ends 4 px above the plate bottom. The menu body scroll height is 252 and the visible body is 232, so the body can scroll 20 px. Chromium and WebKit match. This is the same 232 px height as the first review of `5909aaf`.

At `7d52cc5`, the same confirm is 300 × 252, radius 30, title 17/22. Cancel ends 24 px above the plate bottom. The body scroll height and the visible body are both 252, so the body does not scroll. Chromium and WebKit match.

The extra 20 px is empty space under Cancel. A person who opens Delete chat at the default text size on the phone sees a taller plate than at `609bb10`. That is a merge blocker.

Screenshots: `chromium-609-390-default.png`, `chromium-609-390-default-crop.png`, `chromium-7d52-390-default.png`, `chromium-7d52-390-default-crop.png`, `webkit-7d52-390-default.png`.

### AX5 phone confirm with the gallery copy

The author measured a 552 px plate at 390 by 844, title 28/36, scroll top 0. Those numbers match.

| | Chromium | WebKit |
| --- | --- | --- |
| Plate | 300 × 552 at top 4 | 300 × 552 at top 4 |
| Title | 28/36, two lines, height 72, top 32 | same |
| Delete | top 422, height 50, on the plate | same |
| Cancel | top 482, height 50, on the plate | same |
| Body scroll top | 0 | 0 |
| Body scroll | none, scroll height 552 | none, scroll height 552 |

The title and both actions are on screen when the confirm opens. The `609bb10` blocker on this gallery copy is closed.

Screenshots: `chromium-7d52-390-ax5-gallery.png`, `chromium-7d52-390-ax5-gallery-crop.png`, `webkit-7d52-390-ax5-gallery.png`, `webkit-7d52-390-ax5-gallery-crop.png`.

### AX5 phone confirm with the longer real delete text

The prototype keeps the title on screen at open. Cancel starts below the visible plate. The list scrolls.

| | Prototype | Build `7d52cc5` |
| --- | --- | --- |
| Visible plate | 300 × 760, top 14 | 300 × 820, top 4 |
| Title | 28/36, top 42, on screen | 28/36, top 32, on screen |
| Delete | top 722, on screen | top 712, on screen |
| Cancel at open | top 782, below the visible plate | top 772, bottom 822, on the plate |
| List at open | scroll top 0, scroll height 842, visible height 760 | scroll top 0, scroll height 842, visible height 820 |
| After the list scrolls to the end | scroll top 82. Cancel is on screen. The title leaves. | scroll top 22. Title and Cancel stay on screen. |

Chromium and WebKit match on both surfaces. The prototype screenshots show Delete at the bottom of the plate and no Cancel. After the prototype list scrolls, Cancel is on screen.

The build keeps the title on screen. The build also keeps Cancel on screen at open. The prototype hides Cancel until the list scrolls. The request said that matching the prototype is enough, and that this check should not ask for a new layout. The build shows Cancel at open, so this longer text is not a merge blocker.

Screenshots: `chromium-7d52-390-ax5-long-open.png`, `chromium-7d52-390-ax5-long-open-crop.png`, `webkit-7d52-390-ax5-long-open.png`, `chromium-7d52-390-ax5-proto-long.png`, `chromium-7d52-390-ax5-proto-long-scrolled.png`, `webkit-7d52-390-ax5-proto-long.png`.

### Confirm at normal text size on tablet and desktop

These sizes match `609bb10` and the first review.

| Case | Width | Height | Radius | Title |
| --- | --- | --- | --- | --- |
| 768 and 1280, mouse | 320 | 146 | 14 | 15/22 |
| 768 and 1280, touch | 320 | 160 | 22 | 17/22 |

Chromium and WebKit match. Buttons stay side by side, Cancel then Delete. Mouse buttons are 38 px high. Touch buttons are 50 px high.

Screenshots: `chromium-7d52-768-mouse-default.png`, `chromium-7d52-768-touch-default.png`, `chromium-7d52-1280-mouse-default.png`, `chromium-7d52-1280-touch-default.png`.

### Limits

Linux Chromium and WebKit. No real iPhone. The product chat list still uses the dialog confirm. This recheck used the gallery confirm and the prototype confirm. The longer gallery copy came from the served script, so the confirm opened with that sentence.

## Earlier recheck at `609bb10`

**Verdict at that commit: revise. One merge blocker.**

This recheck judges commit `609bb1019d83e77d18d54bf721d69cdb94316566` on `cursor/glass-overlay-gaps-rebased-58f2` (PR 504). The branch was being rebased onto main during the check. Read only: no code change, no pull request.

The first review of `5909aaf` is `internal/overlay-gaps-visual-review.md`. This recheck covers only the four items named for this commit, plus the AX5 sheet rest-height question.

**References used now.** Prototype `docs/web-redesign/index.html` sha256 `9d9dbe9b038927ccbe9fef24e9ce2a295cb688a53832323bf26fe29a28fcc19f`, served at `http://127.0.0.1:8766/index.html?bare`. Spec `docs/web-redesign/build-spec.md` sha256 `aa0dcf07bf97a737238fc2ab4fa48f685f47ef45a96b6809352ba016164419c4`. Those files changed after the first review. The first review used prototype `cbf33157…` and spec `6948e244…`. The current spec caps a confirmation title at 28 px and says the title wraps, including inside a long word. The current prototype confirm title uses the same 28 px cap and wrap.

**How it was measured.** Gallery `http://127.0.0.1:3014/glass-gallery?glass=1` from a worktree at `609bb10`. Chromium and WebKit. Disclosure at 390 touch, 768 and 1280 mouse and touch, and AX5. Sheet drag at 390, default size and AX5. Confirm at AX5, 390 touch and 1280 mouse. Paged host at 390, 768 and 1280. Bounds and type came from computed style and `getBoundingClientRect`. Screenshots are in `internal/overlay-gaps-recheck-609bb10/`. Linux only.

## Merge blocker

### AX5 phone confirm does not show the title and the actions together

The title now wraps and stops at 28 px. Spec section 2: confirmation titles wrap, and a dialog or confirmation title stops at 28 px. At 1280 AX5 with a mouse, the gallery title is 28/34, two lines, height 68, and Cancel and Delete stay on the plate (`chromium-1280-ax5-mouse-confirm.png`). The prototype title at 1280 AX5 is 28/36 and also wraps.

On the phone at AX5 the plate is 300 × 532. The visible menu body is 398 px high and scrolls. The title and the two buttons do not fit in that body at the same time.

| Engine | When the confirm opens | After the plate is scrolled |
| --- | --- | --- |
| Chromium | Body scroll top 150. Title top −75.6, bottom −7.6, off the window. Delete and Cancel are on screen. | Scroll top 0 shows the title at top 74.4. The buttons leave the visible plate. |
| WebKit | Body scroll top 0. Title top 74.4, on screen. Delete top 460.4 and Cancel top 520.4 sit below the 398 px body. | Scroll top 150 shows Delete and Cancel. The title leaves the visible plate. |

Page scroll does not move the title. Chromium `window.scrollTo(0, 0)` left the title at top −75.6.

The prototype phone confirm at AX5 keeps the title on screen: title top 42, height 72, font 28/36 (`chromium-390-ax5-proto-confirm-followup.png`).

A person who opens Delete chat at AX5 on the phone cannot read the question and the actions together. Chromium hides the question. WebKit hides the actions. That is a merge blocker.

Screenshots: `chromium-390-ax5-confirm-settled.png`, `chromium-390-ax5-confirm-body-top.png`, `webkit-390-ax5-confirm-settled.png`, `webkit-390-ax5-confirm-body-bottom.png`.

## The four checks

### 1. Disclosure type and height

The work-line control now uses subhead type. Spec section 2: subhead is 15/20 on touch, 13/18 with a mouse at 768 and up. The prototype sets the mouse control to a minimum height of 34 px. Touch stays 44 px.

| Case | Prototype | Build |
| --- | --- | --- |
| 390 touch | 15/20, height 44, min-height 44 | 15/20, height 44, min-height 44 |
| 768 and 1280 mouse | 13/18, height 34, min-height 34 | 13/18, height 34, min-height 34 |
| 768 and 1280 touch | 15/20, height 44 | 15/20, height 44 |
| AX5, 390 touch | 49/58, height 232, label wraps to 4 lines | 49/58, height 232, label wraps to 4 lines |
| AX5, 1280 mouse | 41/56, height 112, 2 lines | 41/56, height 168, 3 lines |

The 1280 AX5 height differs because the gallery label is longer: “Thought for 12 s · 3 searches · approved”. The prototype label is “Thought for 4 s · 3 searches · 1 failed”. Type and minimum height match. Chromium and WebKit match.

The first review blocker on disclosure type and mouse height is closed.

Screenshots: `chromium-390-touch-disc.png`, `chromium-1280-mouse-disc.png`, `chromium-390-ax5-disc.png`, `chromium-390-ax5-proto-disc.png`, `chromium-1280-ax5-mouse-disc.png`, `chromium-1280-ax5-mouse-proto-disc.png`.

### 2. Slow 40 px drag on the phone sheet at AX5

The author reported that the sheet is now 222 px high both at rest and after the drag. That number is correct. The first review measured rest height 282.

Gallery Share sheet at 390 AX5, Chromium and WebKit:

| | Rest | After a 40 px drag at 4 px / 40 ms |
| --- | --- | --- |
| Top | 614 | 614 |
| Height | 222 | 222 |

The same drag at the default size stays at top 616, height 220.

The rest height fell from 282 to 222. The earlier 282 px rest counted the sheet title in the height. The title already sits in the 74 px top padding, so that count made the resting sheet taller than the content. After the slow drag, the old build settled to 222. The new build opens at 222 and stays there.

Content at rest, compared with the prototype:

- Gallery stub text is “Phone sheet chrome.” At AX5 it is 53/62 and wraps to two lines. The text box runs from top 688 to bottom 812. The sheet runs from 614 to 836. Glyphs end 19 px above the sheet bottom in Chromium and 23 px above it in WebKit. Close and title stay inside the sheet. The pane does not scroll, because the stub fits.
- Pixel rows on the Chromium rest crop: the last dark text row is 11 px above the sheet bottom. The after-drag crop has the same 11 px gap.
- The first review said the 222 px sheet cut “Phone sheet chrome.” Pixel rows on that earlier after-drag screenshot also end 11 px above the sheet bottom. The stub text was already fully painted at 222. The new rest state matches that painted result. The extra 60 px at the old rest was empty space under the text.
- The prototype Share sheet at AX5 is a large sheet, height 524.3 in Chromium and 523.3 in WebKit. Its body is longer, and the link row continues below the first paragraph. After the same slow drag it stays about 523 px high. The gallery stub is a short sheet, so the two heights are not the same surface. Both keep their own content reachable. The prototype large sheet keeps the first paragraph on screen and leaves the rest of the Share content in the sheet.

The slow-drag shrink from the first review is closed. The resting sheet is shorter, and the stub content is still visible.

Screenshots: `chromium-390-ax5-sheet-rest.png`, `chromium-390-ax5-sheet-rest-crop.png`, `chromium-390-ax5-sheet-after-slow40-crop.png`, `webkit-390-ax5-sheet-rest-crop.png`, `webkit-390-ax5-sheet-after-slow40-crop.png`, `chromium-390-ax5-proto-share-rest.png`.

### 3. AX5 confirm titles

Where the title is on screen, it wraps and stops at 28 px.

| Case | Title font | Wrap | Title on screen at open |
| --- | --- | --- | --- |
| Gallery 390 AX5, Chromium | 28/34 | anywhere | no, top −75.6 |
| Gallery 390 AX5, WebKit | 28/34 | anywhere | yes, top 74.4, two lines, height 68 |
| Gallery 1280 AX5 mouse, both engines | 28/34 | anywhere | yes |
| Prototype 390 AX5, both engines | 28/36 | anywhere | yes |
| Prototype 1280 AX5 mouse, both engines | 28/36 | anywhere | yes |

The 28 px cap and the wrap match the current spec. The phone AX5 open state is the blocker above. Line height on the build is 34 px. The prototype uses 36 px. The spec caps the size, and it does not name a line-height cap.

### 4. Paged content on a wide window

Paged content on a wide window now opens as a dialog. At 390 it stays a phone sheet.

| Case | Host | Box | After Usage |
| --- | --- | --- | --- |
| 390 touch | sheet, radius 36 | 374 × 220 at (8, 616) | title Usage, Back to Settings |
| 768 mouse and touch | dialog, radius 26 | 460 × 220 at (154, 263.6) | same page change, host stays a dialog |
| 1280 mouse and touch | dialog, radius 26 | 460 × 220 at (410, 263.6) | same |

Chromium and WebKit match. The first review measured a 1264 × 220 sheet at 1280. That sheet host is gone.

The gallery stub is 460 × 220. Spec section 1 says Settings at 768 and up is a dialog, 880 × 660 at most, with a 236 px section list. This recheck asked only whether the wide paged host is a dialog. It is. The stub size is the gallery sample, and it is not the Settings layout.

Screenshots: `chromium-390-touch-paged.png`, `chromium-1280-mouse-paged.png`, `chromium-1280-mouse-paged-usage.png`, `webkit-1280-mouse-paged.png`.

## Limits

Linux Chromium and WebKit. No real iPhone. Touch drags used mouse down, move, and up on a touch context. The gallery Share sheet is a one-line stub. The prototype comparison sheet is the Share scene.
