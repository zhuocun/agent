---
cursor:
  subagentId: "bc-8184ea28-6b2f-53c0-b638-b16bc88cc301"
---

# First-load review (PR 484)

Verdict: **revise**

Head: `43c9bb377a27a178e0ac9136133ea9d36b481442` (`cursor/first-load-perf-6e4c`)
Base: `661ef77b726b1eb10e615d7f189464ea4fdf2f6b` (`main`)

Scope: independent review of https://github.com/zhuocun/agent/pull/484. Author notes in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-perf-pr.md` and `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-perf-followup.md` were treated as claims. Budgets from `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/web-performance-baseline.md`. No code changes, no GitHub comments, no merge.

Lab: production `next build` / `next start`, fake provider, SQLite. Phone profile Chromium 390×844, 4× CPU, Slow 4G. Builds used `BE_ORIGIN=http://localhost:8000`. Failed-network probes returned 404 for every script that is not in the HTML of `/`, with the route armed before the first navigation.

Findings: 4 confirmed. No Blocker.

## Findings

F1 [Major] A missing overlay or markdown chunk leaves the surface blank, with no error and no retry until reload — `/tmp/pr-484/web/src/lib/lazy-overlay.ts:61`, `/tmp/pr-484/web/src/components/chat/lazy-chat-surfaces.tsx:35`, `/tmp/pr-484/web/src/components/chat/lazy-markdown-renderer.tsx:55`
  Trigger: Arm 404s for every script that is not in the HTML of `/`, then open `/`. Click Chat menu, press Control+K, open Settings, or send `RICH_MARKDOWN`. The same 404s stand in for a tab whose hashed overlay or Streamdown files disappeared after a new deploy, if those files were not already in memory.
  Contract: A failed open or a finished answer must stay usable. The assignment asks for first open on a failed network and for a tab left open across a deploy whose old script files are gone.
  Consequence: Chat menu, the command palette and Settings do not open. A markdown answer reaches `data-status=done` with an empty `aria-busy` placeholder. The snippet text is gone. A second click after the network returns still does nothing. Reload then recovers. On main, the same 404s still open Chat menu, the palette and Settings, and the markdown answer still shows `Here is a snippet`.
  Evidence: Live Chromium on the production builds. PR from-start 404: `menuOpened: false`, `paletteOpened: false`, `settingsOpened: false`, `pending: 1`, `pendingBusy: "true"`, `pendingText: ""`, `hasSnippet: false`, `status: "done"`. Failed URLs included Settings chunk `0c-0gigjj18ki.js`. Retry after unblocking: `afterClick: 0`. After reload: menu opened. Main from-start 404 of late scripts other than two send-path chunks: `menuOpened: true`, `paletteOpened: true`, `settingsOpened: true`, `hasSnippet: true`. After a 5 s idle wait on the PR, OverlayBoot had already fetched 21 late scripts. Later 404s of unused files then left Chat menu and the palette working. `loadModule` deletes the failed promise. `useLazyModule` catches the rejection and keeps the surface closed. The markdown fallback renders an empty `div`.
  Fix: On import failure, show a retryable error on the overlay or answer. Retry the import on the next open. Do not leave a finished answer as an empty busy placeholder.
  Verify: Arm the 404s before navigation, open the menu and send markdown, assert an error or retry control. Restore the network, open again without reload, assert the menu and the answer text.

F2 [Minor] Chat menu loses menu semantics until the menu chunk loads — `/tmp/pr-484/web/src/components/ui/lazy-trigger.tsx:50`, `/tmp/pr-484/web/src/components/ui/dropdown-menu.tsx:90`
  Trigger: Delay every script that is not in the HTML of `/`. Inspect the Chat menu button before the click and during the wait.
  Contract: The control that opens a menu exposes `aria-haspopup` and `aria-expanded`. After the chunk loads, the same button does.
  Consequence: A screen reader user who reaches Chat menu during the load window hears a named button. After the chunk arrives, `aria-haspopup=menu` and `aria-expanded=true` appear.
  Evidence: During delay: `ariaLabel: "Chat menu"`, `ariaHaspopup: null`, `ariaExpanded: null`. After open: `ariaHaspopup: "menu"`, `ariaExpanded: "true"`. The delayed first click still opened the menu in 1838 ms. The command palette accessible name was `Command palette` on both main and the PR.
  Fix: Keep `aria-haspopup` and `aria-expanded` on the passthrough trigger.
  Verify: Delay overlay chunks, assert those attributes on Chat menu before the menu chunk loads.

F3 [claim] Phone first Settings was slower than main in the interleaved remasure — `/tmp/pr-484/web/src/components/chat/settings-dialog.tsx:954`
  Trigger: 7 interleaved phone-profile runs, main then PR. Settings timer starts at the Settings menu-item click and ends when the Settings dialog is visible. Palette timer starts at Control+K.
  Contract: The assignment asks whether Settings and palette are no slower than main. Judge against main, because the 350 ms Settings budget is already missed on main.
  Consequence: The author's first-Settings claim (379 ms versus 393 ms) did not reproduce. Later Settings and palette were not slower than main. The first-Settings spreads overlap, so this remasure does not prove a stable regression.
  Evidence: See Measurements. First Settings median 407 ms on the PR versus 381 ms on main. Spreads 250 ms and 115 ms. Later Settings 380 ms versus 401 ms. First palette 75 ms versus 73 ms.
  Fix: Treat first Settings as unproven. Remeasure after any further Settings change.
  Verify: Repeat the interleaved phone runs and compare medians and spreads.

F4 [Major] The CI bundle gate does not fail if the Settings chunk returns to the first load — `/tmp/pr-484/web/scripts/check-bundle-size.mjs:230`
  Trigger: Serve the built HTML of `/` with the Settings chunk added as an extra script. Run `pnpm check:bundle`.
  Contract: The gate comment says to keep Streamdown, overlays, Settings, the command palette and compare off the welcome load. The script budgets first-load JS at 430 KB gzip and 365 KB brotli, CSS at 26.2 KB gzip, and Streamdown absent.
  Consequence: A regression that puts Settings back on the welcome load can still pass CI. Streamdown returning, or JS over 430 KB gzip, does fail.
  Evidence: Baseline gate passed at 353.3 KB gzip / 306.5 KB brotli. Injecting Settings chunk `0c-0gigjj18ki.js` passed at 376.2 KB gzip / 326.2 KB brotli. Injecting a file that contains `streamdown` failed with `Streamdown is present in first-load scripts`. Injecting a large script failed with `first-load JS 470.8 KB gzip exceeds 430 KB`. Independent HTML measure: PR first-load JS 361805 gzip bytes. Slack under 430×1024 is 78515 bytes. The Settings chunk is 23401 gzip bytes. Main at 563141 gzip bytes would fail the new gate.
  Fix: Fail the gate when Settings, palette, compare, or overlay implementation strings appear in first-load scripts, or lower the byte budget so those chunks cannot return unnoticed.
  Verify: Add the Settings chunk to the HTML script list and assert `pnpm check:bundle` exits 1.

## Measurements

First-load assets from the built HTML of `/`, Node `gzipSync` / `brotliCompressSync`, matching the gate:

| Build | JS gzip | JS brotli | CSS gzip | Scripts | Streamdown in those scripts |
| --- | ---: | ---: | ---: | ---: | --- |
| main `661ef77` | 563141 B | 476260 B | 26756 B | 19 | present |
| PR `43c9bb3` | 361805 B | 313897 B | 26756 B | 19 | absent |

The claimed 563141 to 361805 bytes gzip reproduced exactly on this rebuild. CSS gzip is unchanged.

Phone profile, 7 interleaved runs, median / spread:

| Action | main | PR |
| --- | --- | --- |
| First Settings | 381 / 115 ms | 407 / 250 ms |
| Later Settings | 401 / 126 ms | 380 / 66 ms |
| First palette | 73 / 26 ms | 75 / 24 ms |
| Later palette | 64 / 40 ms | 58 / 34 ms |

Raw first Settings: main 355, 470, 381, 366, 361, 413, 455. PR 544, 519, 407, 358, 348, 598, 370.
Raw later Settings: main 306, 394, 427, 401, 402, 396, 432. PR 425, 391, 359, 380, 372, 374, 382.

Main later Settings median 401 ms misses the 350 ms budget. PR later Settings median 380 ms also misses it and is faster than main. Palette used Control+K, so those absolute times are not the author's click-path numbers. The comparison with main still holds.

## What held in the running app

- Delayed overlay chunks still opened the chat menu from the first click. Escape returned focus to Chat menu after the chunk loaded. Double tap on a delayed menu left one open menu.
- Keyboard Enter opened Chat menu. Settings dialog focus stayed inside the dialog on Tab, on main and on the PR. Escape closed Settings. Delayed Settings open moved focus into the dialog.
- Phone Settings opened on the section list. Custom instructions stayed hidden on that list. An unsaved General draft survived Back and a later Memory visit. Desktop tab switch kept the same draft.
- After `/?action=settings` opened Settings and overlay history was present, browser Back closed Settings and stayed on the chat. 4 of 4 runs closed on main and on the PR.
- Welcome load produced no hydration console errors. CLS stayed 0 on load and on Settings open.
- Slash popover opened with 8 options on both main and the PR. Base UI 1.10.0 dialog focus and Escape matched main on the Settings path that was compared.
- After a 5 s idle wait, later 404s of unused files left Chat menu and the palette working on the PR, because OverlayBoot had already fetched those chunks.
- `pnpm check:bundle` passed on the PR build.

## Shared send-path crash, not unique to this PR

A 404 of `/_next/static/chunks/0bdwc517yfsik.js` during send raised `ChunkLoadError: Failed to load chunk /_next/static/chunks/0bdwc517yfsik.js from module 244455` and showed `This page couldn’t load`. That happened on main and on the PR. Those two send-path chunks exist on both builds. This review does not treat that crash as a PR regression.

## Test gaps

- `first-open.spec.ts` delays late scripts only after bootstrap. OverlayBoot can finish those downloads before the delay arms.
- No test 404s overlay or markdown chunks.
- No test asserts Chat menu `aria-haspopup` during the load window.
- CI `web-e2e` on this head completed success. That suite does not cover F1.

## Unverified

- Real iPhone, Safari, or a live Vercel deploy of this head.
- Field LCP, INP, or CLS.
- The author's LCP, FCP, and first-token tables. This review remasured first-load bytes and phone Settings and palette only.
- Isolation of Base UI 1.10.0 alone on main. Dialog and menu behaviour was compared on the full PR versus main.
- `web-coverage` was still in progress when this report was written.

## Checks

- Independent HTML measurement of `/` on both production builds.
- `pnpm check:bundle` on the PR. Gate probes with injected Streamdown, oversize JS, and the Settings chunk.
- 7 interleaved phone Settings and palette runs.
- Playwright probes for delay, from-start 404, retry, reload, idle-then-404, drafts, focus, Back, hydration, CLS, markdown failure, palette name, and slash popover.

Workspace: review worktrees and production servers only. The repository under review was not edited.

## Re-review at `d300706` and current head `52b7de2`

Verdict: **accept**

Head reviewed: `52b7de275ec863345d3ca53b76f1565ec24f94f6`. The assignment named `d300706`. That commit failed CI lint (`prefer-const` in `lazy-overlay.ts`). `52b7de2` is the lint fix on the same recovery path. Live checks below ran against a production rebuild of `52b7de2`. Base: current `main` `42d69472011ee945610a9b775ff969bd55315c25`.

Author notes in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-review-fixes.md` were treated as claims. No code changes, no GitHub comments, no merge.

Lab: production `next build` / `next start`, fake provider, SQLite. API from current `main`, so bootstrap includes guest `account.id` and drafts can bind. Phone profile Chromium 390×844, 4× CPU, Slow 4G. Failed-script probes armed 404, `abort("failed")`, or `abort("connectionfailed")` for every script that is not in the HTML of `/`, before the first navigation.

Earlier F1, F2 and F4 from the review at `43c9bb3` are closed on this head. F3 stays a timing claim, not a revise finding. Settled first-load, overlay, focus, Back, hydration and CLS points stay settled.

### Recovery

A 404, an aborted request, and a dropped connection each left Chat menu, the command palette and Settings closed, and showed a recovery banner. Markdown answers stayed readable as plain text, including `Here is a snippet` and `print("hello")`. The page did not reload by itself. A window probe id survived Retry.

| Failure | Banner | Markdown |
| --- | --- | --- |
| 404 | `This part of the app is missing. Reload to get the latest version.` Reload, no Retry | plain text, `data-status=done`, pending 0 |
| abort | `This part of the app did not load. Check your connection, then try again.` Retry, no Reload | same plain text |
| dropped connection | same Retry banner | same plain text |

After the network returned, Retry opened Chat menu, the palette and Settings, and cleared the banner, on both abort and drop. Markdown Retry after abort rendered the Streamdown answer. Choosing Reload after a 404 restored the unsent draft `reload keeps this draft`. Draft restore after a normal reload also held on main and on the PR once the API returned `account.id`.

### Chat menu semantics

With late scripts delayed 2500 ms, Chat menu had `aria-haspopup="menu"` and `aria-expanded="false"` before the menu script loaded. After the click, `aria-expanded` was `"true"`. After the menu opened, both attributes stayed `menu` and `true`.

### CI gate

`pnpm check:bundle` on the `52b7de2` build passed at 361.6 KB gzip / 313.5 KB brotli JS, 26.1 KB gzip CSS, deferred parts absent. Independent HTML measure: PR 370286 gzip bytes / 320974 brotli bytes, 20 scripts. Main 570110 gzip / 481818 brotli, 19 scripts.

Injecting the Settings chunk made the gate exit 1: `deferred parts are present in first-load scripts: Settings (/_next/static/chunks/0d88x4y_f.yx7.js)`. JS was 385.1 KB gzip, still under 430 KB. Injecting the palette chunk also exited 1, naming the command palette and the dialog marker. The gate now fails when a deferred part returns to the first load.

### Drafts and Settings on demand

Draft restore after reload kept `restore draft main` and `restore draft pr`. Settings discard after the lazy Settings load showed `Discard Changes?` on main and on the PR. Keep Editing kept the unsaved custom instructions. Discard Changes closed Settings. The same prompt appeared when Settings scripts were delayed 2 s. Closing Settings with Escape while those scripts were delayed 3 s left Settings closed after the scripts arrived (`laterVisible: false`).

An earlier lab run used a stale API without `account.id`. Drafts then failed on both main and the PR with `Draft could not be saved`. That result was a lab mismatch, not a PR regression. The retest used current `main` API.

### Phone Settings against current main

7 interleaved phone runs, main then PR. Settings timer: Settings menu-item click to Settings dialog visible. Measured 2026-12-27 00:28 SGT.

| Action | main median / spread | PR median / spread |
| --- | --- | --- |
| First Settings | 321 / 119 ms | 451 / 80 ms |
| Later Settings | 407 / 82 ms | 397 / 116 ms |
| First palette | 68 / 19 ms | 70 / 18 ms |
| Later palette | 51 / 20 ms | 58 / 23 ms |

Raw first Settings: main 321, 436, 432, 407, 317, 321, 317. PR 497, 451, 483, 443, 442, 492, 417.
Raw later Settings: main 407, 435, 379, 389, 391, 423, 461. PR 432, 389, 466, 350, 409, 397, 370.

Later Settings on the PR is not slower than main. First Settings medians differ, and the spreads still overlap (main max 436 ms, PR min 417 ms). This remasure does not prove a stable first-Settings regression. The author's earlier 379 ms versus 393 ms claim still does not reproduce. This is the same F3 claim as the first review, not a new user-facing break.

### CI on this head

On `d300706`, `web-e2e` failed lint: `'promise' is never reassigned. Use 'const' instead`. On `52b7de2`, local `pnpm lint` passed. At report time, `api` and `changes` had succeeded. `web-e2e` and `web-coverage` were still in progress.

### Unverified

- Real iPhone, Safari, or a live Vercel deploy of this head.
- Field LCP, INP, or CLS.
- Final CI conclusion for `web-e2e` and `web-coverage` on `52b7de2`.

Workspace: review worktrees and production servers only. The repository under review was not edited.

## Re-review at `ca533a6`

Verdict: **accept**

Head reviewed: `ca533a6bc642fda2c2d4232dfdd4aaf399c2f2e7`. Previous accepted head: `52b7de275ec863345d3ca53b76f1565ec24f94f6`. Base for this pass: current `main` `1a8e534` (Continue-in-place #483 and Playwright shards #486).

Scope: only what changed after `52b7de2` and did not come from `main`. That is the Settings idle/touch prefetch (`0519fbe`), the recovery-banner stacking change (`ca533a6`), and the merge of `main` into the deferred-load branch (`c78b8f6`). Author notes in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-settings-20.md` were treated as claims. No code changes, no GitHub comments, no merge. CI was not waited on.

Lab: production `next build` / `next start`, fake provider, SQLite. API from `main` `1a8e534`, bootstrap `account.id` present. Builds used `BE_ORIGIN=http://localhost:8000`. Phone profile Chromium 390×844, 4× CPU, Slow 4G where timing ran. Measured 2026-12-27 02:30–02:52 SGT.

Earlier accepted points from `52b7de2` stay settled unless this revision regresses them.

### Prefetch versus first load

The built HTML of `/` lists no overlay, Settings, palette, or markdown chunk. OverlayBoot no longer calls `requestOverlays()` at module load. Idle prefetch waits until `[data-testid="composer-textarea"]` exists, then `requestIdleCallback` with a 1500 ms timeout.

With `requestIdleCallback` held, the only deferred file that loaded before idle was the idle helper `0tq8fllnc91c0.js`. Settings `0d88x4y_f.yx7.js`, menu, dialog, drawer, popover, palette, and markdown stayed absent. After the held idle callback ran, those overlay chunks loaded once. A further 2.5 s wait did not fetch them again (`settingsCount: 1`, `menuCount: 1`, `overlayRepeats: []`).

On a natural phone load, composer appeared at 237 ms. Overlay chunks started 12–13 ms after the composer. Markdown started 50 ms after the composer. The idle helper started 107 ms before the composer. That helper is not an overlay chunk.

A touch on Open sidebar and Account menu, while idle was still held, started the overlay chunks and opened the menu. Data saver left only the idle helper after 3 s.

### Failed prefetch

Idle prefetch with late scripts aborted showed `This part of the app did not load. Check your connection, then try again.` and Retry. After the network returned, Settings opened without Retry, and the banner cleared. A second abort run left Settings closed while the failure stood. After the network returned, Retry cleared the banner, and Settings opened.

Idle prefetch with late scripts at 404 showed `This part of the app is missing. Reload to get the latest version.` and Reload. After the 404 route was removed, Account menu and Chat menu still did not open. Reload then restored Settings. That matches the accepted 404 recovery path: a missing chunk stays closed until Reload.

### Banner stacking

The banner wrapper is now `relative z-[80]`. Dialogs, sheets, and the palette stay at z-50. Menus stay at z-60. The banner stays in document flow above the page.

Live stacking used a markdown-chunk abort so the banner stayed visible while overlay chunks could still load.

| Surface | Banner box | Surface box | Overlap |
| --- | --- | --- | --- |
| Phone Account menu | top 4, bottom 101 | top 565, bottom 749 | no |
| Phone Chat menu | top 4, bottom 101 | top 158, bottom 210 | no |
| Phone Settings sheet | top 4, bottom 101 | top 423, bottom 844 | no |
| Desktop Settings dialog | top −52, bottom 0 after a 56 px scroll | top 60, bottom 740 | no |
| Desktop palette | top 4, bottom 56 | top 160, bottom 640 | no |

On the phone Chat menu, Retry remained the element at the Retry button centre. The Settings sheet and desktop Settings dialog kept the point at the top of the surface inside that surface. The banner bottom and the Chat toolbar top both sat at 101 px, so they meet and do not cover each other. Open sidebar stayed clickable.

z-80 is above dialogs, sheets, and menus. In these layouts the in-flow banner did not occupy the same pixels as those surfaces.

### Bundle gate

`web/scripts/check-bundle-size.mjs` is unchanged from `52b7de2`. Limits stay JS ≤ 430 KB gzip / 365 KB brotli and CSS ≤ 26.2 KB gzip. The script still measures every script in the built HTML of `/`.

`pnpm check:bundle` on the `ca533a6` build passed at 362.9 KB gzip / 314.6 KB brotli JS, 26.1 KB gzip CSS, 20 scripts, deferred parts absent. Independent HTML measure: PR 371597 gzip bytes / 322111 brotli bytes, 20 scripts. Main `1a8e534`: 571427 gzip / 483095 brotli, 19 scripts. These match the author numbers.

Injecting the Settings chunk made the gate exit 1: `deferred parts are present in first-load scripts: Settings (/_next/static/chunks/0d88x4y_f.yx7.js)`. Injecting the palette chunk also exited 1, naming the command palette and the dialog marker.

### Author Settings method

The author protocol is fair for this comparison. Each run uses a fresh context, waits until the composer is visible, then times the Settings menu-item click to the Settings dialog. The delayed case waits 3 s after the composer. Order is main then branch. The phone profile matches the earlier reviews. The timer starts at the Settings item, so sidebar and Account menu time sit outside the measurement. Pointer-down on Account menu can start the overlay load on the branch. That is the real open path.

A 3-run delayed sanity sample had the branch slower than main. That disagreed with the author delayed medians, so timing was rerun for 7 interleaved phone runs.

| Case | main median / spread | PR median / spread |
| --- | --- | --- |
| Immediate | 381 / 76 ms | 311 / 76 ms |
| Delayed 3 s | 347 / 60 ms | 316 / 103 ms |

Raw immediate: main 370, 399, 363, 381, 402, 326, 385. PR 321, 331, 286, 255, 330, 311, 303.
Raw delayed: main 338, 332, 378, 379, 367, 319, 347. PR 316, 329, 309, 311, 370, 267, 316.

The remasure keeps the author direction: the branch is faster than current main on both the immediate open and the 3 s delayed open. The 20-run author medians (immediate 297.5 vs 396, delayed 320 vs 372.5) were not fully rerun after this 7-run check agreed with that direction.

### Merge with Continue and drafts

`chat-thread.tsx` on the branch keeps lazy Settings, palette, and compare, markdown preload, `requestLeaveTemporary`, draft bind, and Continue-in-place (`continueInPlace`, `handleContinue`).

Draft restore after reload kept `restore draft main ca533a6` and `restore draft pr ca533a6`. Settings discard after the lazy Settings load showed `Discard Changes?` on main and on the PR. Keep Editing left Settings open.

Playwright shard workflow files came from `main` and do not change the first-load path.

### Other changes in this revision

Dropdown menu content now starts pending enter animations on mount. Control+K still opened the palette after keydown overlay intent was removed. The idle `requestAnimationFrame` wait is not cancelled on unmount. That wait is local to this page.

### Unverified

- Live Continue-in-place after Stop. In this lab the SLOW answer stayed on `Thinking…` until the stream finished, on both main and the PR. Direct SSE still delivered the first `part` token at about 0.23 s. Stop during `Thinking…` removed the assistant bubble on both builds, so Continue could not be clicked. Code on the branch still wires Continue-in-place.
- Real iPhone, Safari, or a live Vercel deploy of this head.
- Field LCP, INP, or CLS.
- CI conclusion for this head.

Workspace: review worktrees and production servers only. The repository under review was not edited.

## Re-review at `360b253`

Verdict: **accept**

Head reviewed: `360b253d762379028f4737bb51cad68a18d68d58`. Previous reviewed head: `ca533a6bc642fda2c2d4232dfdd4aaf399c2f2e7`. Base: current `main` `1a8e534`.

Scope: the delta since `ca533a6` in `dialog.tsx`, `drawer.tsx`, `dropdown-menu.tsx`, `dropdown-menu-impl.tsx`, `lazy-trigger.tsx`, `popover.tsx`, `lazy-overlay.ts`, `lazy-overlay-idle.ts`, and `tests/e2e/low-ui-standards.spec.ts`. Author causes were treated as claims: pointer-down swapped the placeholder trigger before the click ended, and Streamdown prefetch delayed the typing indicator. No code changes, no GitHub comments, no merge. CI was not waited on.

Lab: production `next build` / `next start` of `360b253` on port 3001, `main` `1a8e534` on port 3000, fake provider, SQLite. Builds used `BE_ORIGIN=http://localhost:8000`. Measured 2026-12-27 03:53–04:20 SGT.

The `ca533a6` accept stays historical. This pass checks whether the CI defects are fixed and whether the fix introduces a new open, focus, retry, Streamdown, or Settings regression.

### Overlay open while the chunk arrives

The placeholder trigger now holds the real overlay until the opening click ends. Pointer-down starts the chunk load and does not swap the trigger. Pointer-up releases after a timeout of 0 ms so the click can finish first. Keyboard and a click with no pointer events still request open at once.

Chat menu results on the production build:

| Case | Result |
| --- | --- |
| Chunk already loaded, mouse click | Menu opened. Close returned focus to Chat menu. |
| Chunk held until after the click | Menu stayed closed during the hold, then opened. Close returned focus to Chat menu. |
| Chunk released during mouse down | Placeholder stayed, `aria-expanded` stayed `false`, menu stayed closed. After mouse up the menu opened. |
| Enter, Space, ArrowDown, chunk held until after the key | Menu opened after the chunk arrived. Close returned focus to Chat menu. |
| `HTMLElement.click()` with no pointer events | Menu opened after the chunk arrived. |
| Touch tap, chunk held until after the tap | Menu opened after the chunk arrived. |
| Touch hold, chunk released during the hold | Menu stayed closed during the hold, then opened on touch end. |
| Press then drag off | Menu stayed closed. A later click opened it. |
| `pointercancel` | Menu stayed closed. A later click opened it. |
| Long press 800 ms | Menu stayed closed during the hold, then opened on touch end. |
| Slow menu chunk | Menu opened after the chunk arrived. |

A rapid double click left the menu closed. One click opened it, and a second click closed it. The double click is two toggles, not a lost open.

While the menu chunk was held, focus stayed on the Chat menu button after the click. After the menu opened, focus moved to the menu. Escape returned focus to Chat menu. Phone Settings close returned focus to Account menu.

### Failed chunk and retry

A failed menu chunk left Chat menu closed, set `aria-expanded` to `true`, and showed the Retry banner. After the network returned, Retry cleared the banner and opened the menu with no second click.

### Streamdown on send

Idle prefetch no longer starts Streamdown. Composer focus and typing no longer start it. `chat-thread.tsx` still starts Streamdown on send.

On the PR, the markdown chunk was absent before typing, after typing, and after composer focus. It loaded after send. Main still ships Streamdown in the first-load HTML. The PR first-load HTML does not.

Typing indicator on the PR, 5 runs: 17, 15, 16, 12, 19 ms. All under 150 ms.

First visible `RICH_MARKDOWN` answer text, 5 runs: main 506, 474, 497, 488, 476 ms. PR 491, 483, 472, 487, 484 ms. The PR was not slower than main.

The first visible answer on both builds was formatted `chat-md` HTML. The pending markdown placeholder did not appear in the 30 ms samples. No raw fence or `**` text appeared. Starting Streamdown only on send did not delay the first visible answer, and it did not flash unformatted markdown in this lab.

### `selectTier` test change

The old helper clicked the model trigger, then immediately asked whether the phone sheet was visible. On a lazy overlay that check can run before the sheet or menu exists. The new helper polls until the sheet or a visible menu item appears, then selects the tier.

That wait matches the on-demand load. It still fails if neither surface appears. Live phone select, with the dialog chunk held until after the click: the sheet stayed closed during the hold, opened after release, and Smart closed the sheet. Desktop Smart select closed the menu on both main and the PR. The test change does not hide a menu that never opens.

### Phone Settings

7 interleaved phone runs, Chromium 390×844, 4× CPU, Slow 4G. Timer: Settings menu-item click to Settings dialog.

| Side | median | spread | raw |
| --- | --- | --- | --- |
| main | 430 ms | 113 ms | 449, 458, 454, 345, 347, 430, 347 |
| PR | 292 ms | 94 ms | 292, 313, 291, 303, 277, 367, 273 |

Phone Settings on this head is still faster than main.

### Bundle gate

`pnpm check:bundle` on the `360b253` build passed at 363.5 KB gzip / 315.1 KB brotli JS, 26.1 KB gzip CSS, deferred parts absent. Limits stay 430 / 365 / 26.2.

### Unverified

- A real screen reader. The assistive-technology case used `HTMLElement.click()` with no pointer events.
- Real iPhone, Safari, or a live Vercel deploy of this head.
- Field LCP, INP, or CLS.
- CI conclusion for this head.

Workspace: review worktrees and production servers only. The repository under review was not edited.
