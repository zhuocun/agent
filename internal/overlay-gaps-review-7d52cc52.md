---
cursor:
  subagentId: "bc-b8e113b9-62fa-534f-bd84-b73e1b18ed0e"
---

# Overlay-gaps review: `7d52cc5264787c87b1d1242f3a8126009bf3b14f`

**Verdict: accept. No merge blocker remains.**

Head `7d52cc5264787c87b1d1242f3a8126009bf3b14f` on `cursor/glass-overlay-gaps-rebased-58f2` (PR 504). Base is main `1eb41ad4a1ac29605070d94f42b0e99a519d5a21`, which includes PR 490 and PR 503. Earlier accepted range ended at `41f7911650b58c90acc06ab7a465281b6c579ce8`. This review covers `41f79116..609bb101`, then the rebase, then `7d52cc52`. Read only: no product edits, no GitHub comments, no merge.

Lab: webpack `next dev` galleries on 3030 (`609bb10`), 3031 (`41f79116`), and 3032 (`7d52cc52`). App on 3033 for the PR 503 suite, proxying to the API on 8000. Chromium and WebKit. Measured 27 Dec 2026 afternoon SGT. Required checks `api`, `web-e2e`, and `web-coverage` were still queued or in progress on this head.

## `41f79116..609bb101`

Five commits: work-line type, AX5 sheet rest height, confirm title wrap, wide paged host, and the Base UI pointer-event type fix. Overlay files on the later rebase commit `27e3389` match `609bb101`.

These held on `609bb101`, in Chromium and in WebKit unless a line says otherwise.

- Work line at 390 touch: 15/20, min-height 44, height 44. At 1280 mouse: 13/18, min-height 34, height 34. At 768 touch: 15/20, height 44. AX5 phone: 49/58, height 232, label wraps. Click opens the disclosure.
- AX5 phone sheet: rest height 222, top 614. After a 40 px drag at 4 px / 40 ms: height 222, top 614. "Phone sheet chrome." stays visible. Default-size sheet stays 220.
- Confirm title wraps, `overflow-wrap: anywhere`, and stays at 28 px. A long word stays inside the plate.
- Paged host is a sheet at 390 and a dialog at 1280. Usage opens. Back returns to Settings.
- Context lift on Chromium touch opens Pin. Wide right-click opens Pin with no lift.
- Flag off: no `data-glass`, no `.g-btn`.
- `tsc` on `609bb101` reports no `menu-glass.tsx` error. `41f79116` still fails `menu-glass.tsx` with `PointerEvent<HTMLElement>` against `BaseUIEvent<PointerEvent<HTMLDivElement>>`.

Fail without those fixes, on `41f79116`:

- Work line stays 16/24, height 44, including AX5.
- AX5 sheet rest height 282, then 222 after the same drag. Delta 60.
- Confirm title 53/62, width about 383 on a 300 plate.
- Wide paged host stays a sheet.

The four new fidelity tests pass on `609bb101`. On `41f79116` the sheet-drag, confirm-title, and paged-host tests fail. The work-line test fails there because the base label is still "Work line".

On `609bb101` the AX5 phone confirm did not show the title and both actions together. That was a merge blocker on that commit. Chromium opened with plate height 398, body scroll 548, `scrollTop` 150, title top −75.6. WebKit opened with the title on screen and Cancel below the plate. At measure time the body `scrollHeight` was 398. After the plate settled at 300 px width, content grew to 548, and the plate did not grow. Base `41f79116` kept title and actions on a 488 plate, with the title overflowing to the right at 53 px.

## AX5 phone confirm fix on `7d52cc52`

`listHeight` now measures at the settled menu width. Confirm calls `remeasure()` after mount and sets body `scrollTop` to 0. Phone focus and `keepPlate` also reset that scroll. Title line height cap is 36 px.

Gallery copy "Delete conversation?" at 390 AX5, Chromium and WebKit:

| | Plate | Scroll | Title | Delete | Cancel |
| --- | --- | --- | --- | --- | --- |
| Head `7d52cc52` | 300 × 552, top 4 | 0 | 28/36, height 72, inside | inside | inside |
| Head `609bb101`, Chromium | 300 × 398 | 150 | top −75.6, outside | inside | inside |

Default-size phone confirm on `7d52cc52`: plate 300 × 252, title 17/22, both actions inside, plate focused. Wide AX5 confirm: title 28/36, both actions inside.

A longer title present at open, "Delete this conversation and every reply in it?", grows the plate to 588. Title, Delete, and Cancel stay inside, both engines.

The new test `AX5 phone confirm shows the title and both actions when it opens` passes on `7d52cc52`. Against the `609bb101` gallery it fails: `Expected: true Received: false` on `drawn.title`.

The earlier fidelity checks still hold on `7d52cc52`: work-line type, AX5 sheet drag delta 0 at height 222, paged host sheet then dialog, Chromium lift, wide Pin, flag off. Phone Open menu stays about 212 × 258 with Rename, Move to, and Delete. The five overlay tests pass on this head.

## Rebase and PR 503

`lazy-trigger.tsx` and `deferred-menu-press.spec.ts` on `7d52cc52` match main `1eb41ad`. `dropdown-menu.tsx`, `dialog.tsx`, `drawer.tsx`, and `popover.tsx` also match main. Those four files still import the lazy trigger. `mountImpl` stays false while `overlayPressHeld` is true.

Glass `menu-glass.tsx` does not use the lazy trigger. The rebase left the PR 503 hold in the unflagged menu files.

`deferred-menu-press.spec.ts` on `7d52cc52`: 7 passed. Ready-step Conversation actions, Chat menu, More actions, and the mobile model sheet still open. Mouse, touch, and keyboard open Conversation actions once. Slide-off does not open. A later press still opens after an earlier fallback.

## Smaller points

- `keepPlate` sets confirm body `scrollTop` to 0 until the user moves. That keeps the open title in view. It also undoes a scroll that happens before `userMoved`.
- `listHeight` writes the settled width, reads `scrollHeight`, then restores the previous inline width. A throw between those writes would leave the temporary width. `scrollHeight` does not throw in this path.
- After open, changing the title text does not remeasure. The gallery title is fixed. A longer title present at open does remeasure.
- `tsc --noEmit` still reports four unrelated test-file errors. Overlay and lazy-trigger files are clean.
- CI on `7d52cc52` had not finished.

## Workspace

Review worktrees: `/tmp/review-gaps-41f79116`, `/tmp/review-gaps-609bb10`, `/tmp/review-gaps-7d52cc52`. The product checkout stayed unchanged.
