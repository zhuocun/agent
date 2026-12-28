---
cursor:
  subagentId: "bc-047cf0e9-f661-5c0a-b08e-b5747b8d58f2"
---

# Shared components against section 15

Spec sha256 `6948e24431fdf3d8b2f4e2362fedf1b974578af47e6264c1708abb97eb359843`. Prototype sha256 `cbf33157e27000b33a2bb30e27a62081634573157d6e0981a89c7114cdb7e34e`. Rechecked on `cursor/glass-overlay-gaps-58f2` head `5909aaf45bd05a707d3990e5bf06491be8a02216`, rebased onto 490 `2145f0d`.

## Section 15 items the user named

| Item | Status | Notes |
| --- | --- | --- |
| Answer fields, 3 px outline at offset 0 | Done | `FieldGlass` / `FieldAreaGlass` take `outline="always"`. Ordinary Email stays caret only. Increase Contrast still outlines every field. Playwright measures outline width 3 px and offset 0. Gallery screenshot shows the Answer ring. |
| Share: popover on wide, sheet on the phone | Done | `PopoverGlass sheet` switches by layout. Wide Share uses `width={380}`. Playwright measures phone `.g-sheet` and wide popover width 380. Screenshots: phone sheet, wide popover. |
| Shortcut rows change directly | Shared control already enough | Spec: every row can be changed; `shortcuts-customize-toggle` is unused. `CardRowGlass as="button"` is a pressable row. E2 draws the Keyboard Shortcuts page. No shared control was missing. |

## Area-prep items

| Item | Status | Notes |
| --- | --- | --- |
| Disclosure for the work line | Done | `CollapsibleGlass`. Work line opens in place. Chevron turns 90 degrees. |
| Context lift on long press | Done | Copy stays on the row. Pin and Delete stay inside 390×844. |
| Phone sheets lift and grow with the keyboard | Done | Sheets follow `visualViewport`. A medium sheet grows to large when the keyboard is up and content no longer fits. |
| Plus as dialog action icon | Done | `actionIcon="plus"` draws a plus. Default remains check. |
| Anchored confirm menu | Done | Phone plate stays on screen and takes first focus. Wide still focuses Cancel. |
| Test ids on `SegmentGlass` options | Done | Optional `testId` on each option. |
| One "Loading chat" from `SkeletonGlass` | Done | `announce={false}` leaves one status. |
| `aria-hidden` typing row in `ActivityGlass` | Done | `hidden` drops `role="status"`. |
| 3 px outline on `g-field` | Done as variant | Same as the answer-field row. |
| Brand | Out of scope | Belongs to `bc-4b938c1e`. |

## Overlay-gaps blockers and follow-ups

F1 phone confirm on screen, F2 lift on screen, F3 phone confirm focuses the plate, F4 Reduce Motion page push keeps focus in the sheet, F5 leaving pane stays until the spring ends.

Follow-ups: part-height content drag, grabber Enter after a mouse drag, leftover `large`/`full` classes on wide popovers.

## Tests

`pnpm lint` passed.
`pnpm exec playwright test tests/e2e/ui-glass.spec.ts`: 53 passed in 1.4 min.

## Screenshots

- `/opt/cursor/artifacts/phone_confirm_on_screen.png`
- `/opt/cursor/artifacts/phone_lift_on_screen.png`
- `/opt/cursor/artifacts/phone_share_sheet.png`
- `/opt/cursor/artifacts/wide_share_popover.png`
- `/opt/cursor/artifacts/answer_field_outline.png`
- `/opt/cursor/artifacts/work_line_open.png`
- `/opt/cursor/artifacts/phone_plus_sheet.png`
