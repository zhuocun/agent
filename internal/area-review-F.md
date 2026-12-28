---
cursor:
  subagentId: "bc-5a491821-1524-5196-8233-b2a004e928ab"
---

# Area F review: Compare

Verdict: **Accept**

Head checked: `6f8b2724001dac1ce13dfddfaed23b39194bea3f`
Previous head: `9b0c2362596ddaf15781605d3c9e62578de3030f`
Previous verdict: Revise
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/527
Branch: `cursor/glass-compare-area-f498`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The four claimed fixes hold on Chromium and WebKit. Phone Stop stops both columns. Guest and signed-in wide menus list Smart, and opening Compare no longer aborts `/api/bootstrap`. Mouse model pills measure 36 px at 1440 and 820. After the second glass Compare send, `ungrounded-search.spec.ts` now expects four columns, and the live page shows those four columns. Flag-off Compare is unchanged. `compare-web-search.spec.ts` was not edited. No shared mount was edited.

## Claimed fixes

**Phone Stop.** At 390 px with `?glass=1`, after sign-in and reload, a held Compare search showed Stop generating. A real pointer click stopped both columns. Both columns became `stopped`. Try Again count was 2. Both notes read "You stopped this response." Stop generating left the screen. One visible `compare-view` remained. Chromium and WebKit. Screenshots `chromium-recheck-phone-stop-light.png` and `webkit-recheck-phone-stop-light.png`. The new glass test uses a synthetic click. The live check used a pointer click.

**Offered tiers.** At 1440 px with `?glass=1`, the guest First model menu listed Auto, Fast and Smart on both browsers. After sign-in and reload, the same three tiers remained. This local free account is not Pro, so Pro stayed out of the menu. Bootstrap requests after Compare opened all returned 200. Aborted bootstrap count was 0 on Chromium and WebKit. Signing in from the account menu while Compare stayed open changed the Account menu label from Guest to the new account, left Compare open, and kept Smart in the menu. Guest Compare still sent two posts with no `webSearch`. After a signed-in reload, Compare sent `webSearch: true` on both sides.

**Mouse pills.** With a fine pointer, both pill buttons measured 36 px at 1440 and at 820. Computed height and min-height were 36 px. `data-control-size` was 36. Phone Change Models measured 44 px. Chromium and WebKit.

**Ungrounded Compare.** After sign-in, search on, and glass Compare, the first send left two columns and no ungrounded marker. The second send left four columns. The first pair still had no marker. The later pair each showed "Answered without live sources." Chromium and WebKit. Screenshot `chromium-recheck-ungrounded-four-light.png`. Local Chromium Playwright passed `glass Compare judges the ungrounded line on each side`.

## Scope

`git diff main...HEAD` is five files: `compare-view-glass.tsx`, `compare-column-glass.tsx`, `compare-glass.css`, `compare-glass.spec.ts`, and `ungrounded-search.spec.ts`. The ungrounded file is outside Area F's own list. The coordinator asked this recheck to confirm the four-column expectation in that file. The live page matches that expectation.

These files have no diff against `main`: `compare-area.tsx`, `chat-thread.tsx`, `compare-view.tsx`, `compare-column.tsx`, `app-header-glass.tsx`, `app-shell-glass.tsx`, `compare-web-search.spec.ts`.

## Flag off

At 1440 px with the flag off, Chromium and WebKit kept the current Compare view and the current tier bar. `data-glass` was absent. Compare glass mounts were 0. No Compare glass script loaded. A send produced two posts. Screenshot `chromium-recheck-flagoff-wide-light.png`. `pnpm build && pnpm check:bundle` passed: 21 scripts, 378.2 KB gzip JavaScript, 26.2 KB gzip CSS.

## Earlier findings

F1, F2 and F3 from head `9b0c2362596ddaf15781605d3c9e62578de3030f` are fixed on this head.

## Non-blocking

- Phone empty meta still omits the model name when Auto has an empty `modelLabel`.
- Sources and citation buttons still use the current answer names. Columns still render the current answer components.
- Wide pills can show bootstrap model labels while the column footer still shows the mount tier label.
- Opening Compare still adds extra bootstrap requests. Those requests now finish.
- The current CompareTierBar stays in the DOM, hidden.
- The phone Stop test clicks through `evaluate`. The live pointer click still stopped both sides.
- Creating an account from the account menu while the page stays open leaves search off for the next chat send and the next Compare send, on Chromium and WebKit. A normal chat send after that sign-in also omitted `webSearch`. After a reload, signed-in Compare sent `webSearch: true`. The send flag comes from `chat-thread.tsx`, which Area F does not own.
- CI `api` failed on `tests/test_pricing.py` promo cases. This pull request does not change `api/`. `web-e2e-shard (3/4)` succeeded. Other `web-e2e` and `web-coverage` shards were still running at recheck time.

## Checks

- Head `6f8b2724001dac1ce13dfddfaed23b39194bea3f` on detached review checkout. Pull request head SHA matched.
- Live app `http://localhost:3000/?glass=1` with fake provider, Chromium and WebKit, phone 390, tablet 820, wide 1440.
- `pnpm build && pnpm check:bundle` passed.
- `pnpm exec playwright test tests/e2e/compare-glass.spec.ts tests/e2e/compare.spec.ts tests/e2e/compare-web-search.spec.ts tests/e2e/ungrounded-search.spec.ts`: 28 passed. That run is Chromium only. WebKit coverage is the live probe.

## Media

Recheck screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/F/`
