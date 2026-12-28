---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 489 re-check fixes

Head `0cdbb2cbf82bc650c56f3e99d20538cb6b3d0573` on `cursor/glass-foundation-tokens-9113`. Spec `build-spec.md` `7f49373b`. Code re-check of `dfa05d37` had not arrived.

## Measured

Chromium and WebKit, gallery on `next dev`:

- Answer image with an empty box: `pic` off. After the image loaded, with no scroll: `pic` on.
- Details open, 1280 then 900: `wide mouse docked floating 36`. Fresh load at 900 with details open matched.
- Compare on, 1280 then 960: `wide mouse hidden hidden 36`.
- 390 × 844 with a mouse: `phone touch`, `--ct` 44px, large title 34px.
- Inserted `glass.css` link has `blocking="render"`.

`foundation-glass.spec.ts`: Chromium 16 passed, WebKit 16 passed. `pnpm lint` passed.

## UI standards line

Line 179 of `docs/design/UI_STANDARDS.md` is blank, under the contrast clause. The phone-layout rule was added to UI-TOUCH-5.

## Not in this push

PR 3 remains stashed. PR 490 was not pushed. Code re-check findings were not available.
