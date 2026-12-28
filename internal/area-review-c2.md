---
cursor:
  subagentId: "bc-d181146f-2c36-58cb-9eea-be90b20efcd2"
---

# Area C2 review: new chat and model picker

Verdict: **Accept**

Head checked: `4710a0323592128f06f121d19d4f6b445e36ded5`
Previous head: `38d44abe3a544a83af3acd3f384edab83b1a39e8`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/522
Branch: `cursor/glass-c2-welcome-picker-5982`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

F6 is fixed. On a 390 px phone, Chromium and WebKit, the Model sheet scrim computes to z-index 51. The sheet host stays at 52. Settings and its backdrop stay at 50. The portal still inserts a node between the scrim and the sheet host, and the new general-sibling rule still matches. A tap on Back to Settings hits the scrim. Settings stays on Default model. Close and Escape close only the sheet. A click on Fast still chooses Fast.

The earlier five fixes still hold. Flag-off first load is 378.4 KB gzip. The pull request still changes only the seven C2 files. The shared popover file is unchanged.

The first-paint switch from the current welcome to the glass welcome is accepted while the flag is on. The release pull request will remove that switch.

## Prior findings

F1 Glassbell notice: still fixed. Chromium and WebKit, wide, phone, and a temporary new chat, the notice is `Glassbell is an AI assistant and can make mistakes. Check important information.` Flag off still shows `You're chatting with an AI assistant. Responses may be inaccurate — verify important information.`

F2 price line: still fixed. With Fast selected, `Fake · $0.15 in, $0.60 out per million tokens` is a separate block under the description, `display: block`, and it sits below the description.

F3 radio keyboard and names: still fixed. ArrowDown on the closed composer trigger does not open the picker. ArrowDown from Auto selects Fast only, and the picker stays open. Escape closes the composer picker. Settings uses the same keys: ArrowDown selects Fast, Settings stays open, and the picker stays open. Escape closes that picker, leaves Settings on Default model, and returns focus to `Model: Fast. Change model tier.` The Fast radio has no `aria-label`.

F4 Extended: still fixed. Wide Chromium and WebKit, the Extended segment text is `Extended`, and scroll width 76 equals client width 76.

F5 Settings Default model click: still fixed. Wide and phone, Chromium and WebKit, a real click on Fast changes the trigger from Auto to Fast, and Settings stays open. Wide picker host z-index is 52. Settings dialog and backdrop stay at 50. Flag-off Settings still opens a visible menu above the dialog, z-index 60.

F6 phone Settings reachable while the Model sheet is open: fixed. See the live recheck below.

## Findings

None blocking.

## Diff since 38d44abe

The new commit changes two files: `welcome-picker-glass.css` and `welcome-picker-glass.spec.ts`. The pull request still changes only the seven C2 files against `main`. Mounts, `popover-glass.tsx`, and `settings-dialog.tsx` are untouched.

The scrim rule now uses the general sibling combinator `~` in place of the adjacent sibling combinator `+`. The intended z-index is still `calc(var(--z-full) + 1)`, which computes to 51. The new test opens the phone Settings Model sheet, checks that the point over Back to Settings hits the scrim or the sheet, taps that point, and expects Settings to stay on Default model. It then checks Close, Escape, and a Fast click.

## Live recheck of F6

Phone portal children on Chromium and WebKit are `.g-scrim` at z-index 51, an extra `div` at `auto`, then `.g-sheet-host` at z-index 52. Settings dialog and overlay compute to 50.

`document.elementFromPoint` at the centre of Back to Settings hits `.g-scrim`. The hit is not in Settings and not in the sheet. A coordinate click at that point, about x 193 y 285, closes the sheet. Settings stays visible. Default model stays visible. The General section button stays absent. The trigger stays Auto.

Close then leaves Settings on Default model. Escape then leaves Settings on Default model and returns focus to the Default model trigger. A click on Fast changes the trigger to Fast. `document.elementFromPoint` on Fast hits the Fast row.

Screenshots: `r4-chromium-settings-phone-sheet.png`, `r4-webkit-settings-phone-sheet.png`, `r4-chromium-settings-phone-after-back.png`, `r4-webkit-settings-phone-after-back.png`, `r4-chromium-settings-phone-after-fast.png`, `r4-webkit-settings-phone-after-fast.png`.

## What held

**Composer picker.** Title `Model`. Arrow keys select only the landed radio and leave the picker open. A closed picker stays closed when the trigger receives ArrowDown. Fast price is a separate line. Extended is fully visible. Composer host z-index stays 31.

**Flag off.** Current welcome, old notice, and Advanced picker. Settings Default model opens a visible menu above the dialog. Production flag-off first load is 378.4 KB gzip.

**Settings click.** Wide and phone, Chromium and WebKit, a real click on Fast changes Default model to Fast. Wide screenshots: `r4-chromium-settings-wide-after-fast.png`, `r4-webkit-settings-wide-after-fast.png`.

**Local C2 spec.** `welcome-picker-glass.spec.ts` passed 26 of 26 against the production build, Chromium and WebKit, including the new phone Settings test.

## CI

Workflow run for head `4710a0323592128f06f121d19d4f6b445e36ded5`: https://github.com/zhuocun/agent/actions/runs/52206521341

At this update, `changes`, Vercel Preview Comments, `web-e2e-shard (3/4)`, and `web-coverage-shard (3/4)` had passed. `api` and `web-e2e-shard (2/4)` had failed. The other `web-e2e` and `web-coverage` shards were still running. This review did not classify CI on the previous head `38d44abe3a544a83af3acd3f384edab83b1a39e8`.

`api` failed for a cause outside this pull request. The log says:

- `FAILED tests/test_pricing.py::test_active_promo_reprices_at_promo_rates - assert 0.003 == 0.0015 ± 1.5e-09`
- `FAILED tests/test_pricing.py::test_lapsed_promo_is_inert - assert 0.006 == 0.003 ± 3.0e-09`

`web-e2e-shard (2/4)` failed on the expected picker-tool tests. The log says `2 failed` and `186 passed`. The failed tests are:

- `[chromium] › tests/e2e/glass-mounts.spec.ts:329:7 › glass area mounts › flag on mounts every area glass file` — `waiting for getByTestId('picker-advanced')`
- `[chromium] › tests/e2e/guest-deep-research.spec.ts:83:7 › guest Deep Research › the glass UI shows the same guest Deep Research row` — `waiting for getByTestId('deep-research-guest')`

This pull request changes only web C2 files. Failures from tests that still look for tools in the picker stay expected until pull requests 519 and 526 are on `main`. These two shard-2 failures do not change the Accept verdict.

## Non-blocking

- The glass picker still drops the current DeepSeek peak-price line. The prototype picker also has no peak line.
- Auto shows a price because the app copies the provider price onto Auto. The prototype Auto row has no price. The spec keeps the app prices.
- On WebKit phone, Settings text shows through the glass Model sheet. The Fast row is still readable, and a click still chooses Fast.

## Checks

- Production build of head `4710a0323592128f06f121d19d4f6b445e36ded5`, `pnpm check:bundle`: 378.4 KB gzip.
- Local `web/tests/e2e/welcome-picker-glass.spec.ts`: 26 passed.
- Live recheck on Chromium and WebKit for the phone scrim, Back to Settings, Close, Escape, Fast click, the earlier five fixes, and flag-off Settings.
- Diff against `main`: seven C2 files only. `popover-glass.tsx` is unchanged.
- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/c2/`
