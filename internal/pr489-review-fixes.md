---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 489 review fixes

Measured 27 Dec 2026 morning SGT against prototype `index.html` `a6c9a898` and `build-spec.md` `49659e22`. Gallery ran on `next dev`. First-load bytes came from production `next build` of this branch and of current `main` `34c78f2`.

PR 490 was not pushed. Head remains `af2715c9b02ae6546f8982e57cb833527bb1c5ee`. PR 3 stays paused in the stash `paused pr3 shell notices toast`.

## Type and pointer

The spec table is the rule: touch type at any width; mouse type only at 768 and up. Control height follows the pointer at every width: 44 px touch, 36 px mouse.

| Case | App large title | Prototype | App `--ct` | Prototype `--ct` |
| --- | --- | --- | --- | --- |
| Chromium and WebKit, 390 touch | 34/41 | 34/41 | 44 | 44 |
| Chromium and WebKit, 390 mouse | 34/41 | 34/41 | 36 | 44 |
| Chromium and WebKit, 1280 mouse | 26/32 | 26/32 | 36 | 36 |
| Chromium and WebKit, 1280 touch | 34/41 | 34/41 | 44 | 44 |

A narrow mouse window keeps touch type, matching the prototype and the spec table. Its control height is 36 px from the spec, while the prototype still uses 44 px below 768.

Chosen size XL stayed XL after a resize from 1280 to 1100. Mouse XL large title was 29 px on both the app and the prototype.

## Visual items 2 to 10

Chromium and WebKit, light and dark:

- Reduce Transparency tinted glass: `--lg-tinted` 100%. Tinted fill computed as opaque `color(srgb ...)`.
- Reduce Transparency with Increase Contrast: `#fff` / `#fff` light, `rgb(10, 10, 12)` / `rgb(12, 12, 14)` dark. Matches the prototype.
- Reduce Transparency rim: fill inset `0px`, rim `display: none`. Matches the prototype rule.
- Filters at 1280 mouse: height 36, radius 18, padding `0px 4px 0px 12px`, 13 px text, fill `rgba(60, 60, 80, 0.1)`, no outline at rest, 3 px outline at offset 0 when focused. Prototype pill matched those rest values. Spec outline, not the prototype 2 px shadow.
- Palette and grown composer: host `box-shadow` none; thick shadow only on `.fx .s`.
- Reduce Motion: glow transition `0.01s`.
- Wide WebKit rim: `backdrop-filter` none at 1280. Phone WebKit still uses the 4.5 px bevel with `blur(0.6px)`, which the review allowed below 768.
- Press: scale about 1.043 on a 160 px plate (`1 + min(.09, 7/160)`). Lean after a 20 px drag was about 4.02 px, matching `sqrt(20)*0.9`.
- `pic` stayed off for a plain image and turned on for an in-view `.chat-md img`.

First paint with stubbed Reduce Transparency, Increase Contrast and Reduce Motion: `data-glass`, `rt`, `ic` and `rm` were present at `DOMContentLoaded`.

## Code review

- Flag-off first-load JS: 371904 gzip / 322191 brotli. Current `main`: 373114 / 323314. CSS gzip 26777 on both. First-load scripts contain none of `watchGlassLook`, `applyGlassLook`, `glass-runtime`. Flag-off HTML has no `/glass.css` link and no runtime script tag. Look code loads from `/glass-runtime.js` only after the boot script turns the flag on.
- `/?glass=1` with throwing storage: `data-glass` and the stylesheet were present at `DOMContentLoaded` in Chromium and WebKit.
- Gallery `useGlass()` followed a same-tab toggle: on, then off, then on.
- Gallery layout text stayed `wide / mouse` across 21 one-pixel resizes. Crossing to 767 px changed it once to `phone / mouse`.
- Panel spring value stopped changing after `document.hidden` and `visibilitychange`.
- Nested glass fill filter was `none` on the gallery pair and on a pair inserted into the page.

## Spec difference kept on purpose

Phone layout no longer forces `input: "touch"`. A narrow mouse window reports mouse and 36 px controls, as the spec says input type decides control size.

## Unverified

- Real iPhone Dynamic Type probe.
- Safari on a Mac, beyond Playwright WebKit.
- GitHub CI on the new head.
