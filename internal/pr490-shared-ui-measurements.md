---
cursor:
  subagentId: "bc-047cf0e9-f661-5c0a-b08e-b5747b8d58f2"
---

# PR 490 shared UI measurements

Head `2145f0d5c76ed2c2a0db45ab275a08629df061fb` on `cursor/glass-shared-ui-9113`.
Base is `main` at `11fa763eed57906410efc4dd4cd5c46c278fb2d3`, the squash of foundation `b67d4fa`.
Previous reviewed head `e3c61305`. This head adds the three design faults from that re-check, F18, the grabber flick, and caller `actionsRef`.
Gallery ran on `next dev` at `http://localhost:3000/glass-gallery`. Prototype ran from `docs/web-redesign/index.html?bare` on port 8765.
Measured 27 Dec 2026 morning SGT.

Toast stays out of scope. Area-prep items stay off this branch.

## Fixes on this head

| Fault | Drawn result |
| --- | --- |
| Phone menu glass | At 390 the glass covers the rows and sits by the button. Chromium "Open menu" rest is a full plate, not a 20 px bar. |
| Sheet height change | Open sheet follows 844 to 640, rotate, and grow back. A focused field stays with the sheet. |
| Mouse in a part-height sheet | Switch, label, Notifications row, and text box all take a real click. |
| Fast grabber flick | Expands the sheet. |
| Caller `actionsRef` | Closes dialog, menu, and popover. |
| Wide long menu | At 768 and 1280, Chromium and WebKit, light and dark, the glass sits at y 12 and stays inside the window. |

## Screenshot check

Every gallery overlay was opened at 390, 768 and 1280, light and dark, opened and settled, in Chromium and WebKit, next to the prototype Share and Settings sheets.

- Phone menus now have glass behind the rows. The earlier 20 px bar is gone.
- Phone sheets match the prototype Share sheet: grabber, Close, title, 8 px inset.
- Wide dialogs and menus sit by their buttons.
- Wide long menus were clipped at the top before the clamp. After the clamp they start at y 12.
- WebKit phone glass is more transparent than Chromium. The rows stay readable.

## Tests

`pnpm lint` passed.
`pnpm exec playwright test tests/e2e/ui-glass.spec.ts`: 35 passed in 1.2 min.

Drawn-bounds tests cover phone menu glass against rows, wide long menu on screen, sheet height follow, and mouse clicks on a switch, label, row and text box.

## Follow-up branch

`cursor/glass-overlay-gaps-58f2` is rebased onto this head. Head `5909aaf45bd05a707d3990e5bf06491be8a02216`. Overlay blockers, visual follow-ups, and section 15 shared components are on that branch. This 490 head is unchanged.

## Could not verify

- Real iPhone and Mac Safari glass blur.
- Product screens. Areas have not mounted these controls yet.
- GitHub required checks on `2145f0d` all succeeded: `api`, `web-e2e`, and `web-coverage`. `deploy-api` skipped on the pull request.
