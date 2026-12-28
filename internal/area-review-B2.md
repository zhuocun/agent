---
cursor:
  subagentId: "bc-7b8471e4-459a-5c9a-8612-fb755e0e6803"
---

# Area B2 review: answer content

Verdict: **Accept**

Head checked: `8ac449d04f843f44ac070186abd8e7648b8aa326`
Previous head: `7db6cacee1b179b0bc3f2f77c7e5c8ec6d4d2dac`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/520
Branch: `cursor/glass-answer-b2-bb7a`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The six findings from the review of `7db6cace` are fixed on this head. Display math written as `$$…$$` or `\[…\]` renders on Chromium and WebKit. A closed work line keeps `web-search-panel-glass` attached and hides the search detail until the line opens. The glass ungrounded line keeps the period, and the shared spec now expects that period. Error, rate-limit, and safety states use the prototype note. Enter on a citation focuses the source card, and Escape returns focus to that citation. After a saved Memory fact, Escape closes the dialog. Unsaved Memory text still opens Discard Changes?. Flag-off first load stayed 21 scripts and 378.2 KB gzip.

## Prior findings, rechecked

F1 Display math. Fixed. Chromium and WebKit glass `$$x^2+y^2=z^2$$` and `\[x^2+y^2=z^2\]` each rendered `.katex` count 1. `$x^2+y^2=z^2$` still rendered. A 1200 ms delay on the math chunks left `Above the formula.` in place (`dy: 0`) and then rendered KaTeX. Flag-off `$$` still rendered. Screenshots `chromium-phone-light-math-dollars-r2.png`, `chromium-phone-light-math-brackets-r2.png`, `webkit-phone-light-math-dollars-r2.png`, `webkit-phone-light-math-brackets-r2.png`.

F2 Closed work line. Fixed. After a settled search, Chromium work line `aria-expanded` was `false`. `web-search-panel-glass` stayed attached, `hidden`, `display: none`, height 0. The search panel height was 0. Opening the line set `aria-expanded` to `true` and showed `Web search 1 query · 3 sources`. WebKit matched: mount attached, panel height 0 while closed, panel height 24 after open. Screenshots `chromium-phone-light-search-closed-r2.png` and `chromium-phone-light-search-open-r2.png`.

F3 Ungrounded period. Fixed. Chromium and WebKit failed-search turns showed `Answered without live sources.` The work line read `Thought for 1 s · 1 search · 1 failed`. Screenshot `chromium-phone-light-failed-search-r2.png`. The shared spec now expects the period. Flag-off copy is unchanged.

F4 Error, rate-limit, and safety notes. Fixed. Chromium and WebKit glass error used `role="alert"` and class `g-note`, title `Message couldn't finish`, body, Try Again, and Check Status. Phone buttons measured 44 px high, radius 25 px. Rate title `Rate limited`. The wait sat on the button as `Try Again in 5 s`, disabled, then became `Try Again`. Safety title `We couldn't send this`, with Edit Message and Request Review, and no Try Again. Edit Message put `blocked phrase` in the composer. Request Review became `Review Requested`. Check Status href was `/status`. Try Again retried the failed turn. A long provider body still offered Details. The same note held on phone 390, tablet 820, and wide 1440, Light and Dark, Chromium and WebKit. Flag-off error stayed `Streaming failed` / `Retry` / `Check status`. Screenshots `chromium-phone-light-error-r2.png`, `chromium-phone-light-rate-r2.png`, `chromium-phone-light-safety-r2.png`, `chromium-phone-dark-error-r2.png`, `webkit-wide-dark-error-r2.png`, against `proto-chromium-phone-light-error.png` and `proto-chromium-phone-light-safety.png`.

F5 Citation focus. Fixed. Chromium and WebKit: focus started on `citation-marker` named `Jump to source 1`. Enter moved focus to `source-card` with `data-source-id="1"`. Escape returned focus to `citation-marker` with `data-citation-id="1"`. Screenshot `chromium-phone-light-citation-focus-r2.png`.

F6 Memory Escape. Fixed. After a saved fact, Escape closed Memory on Chromium (3 of 3) and WebKit (6 of 6). Discard Changes? did not open. Unsaved text opened Discard Changes? on Chromium (3 of 3) and WebKit (3 of 3), and Memory stayed open. The same two directions held with the flag off, on Chromium and WebKit. The Memory test in `answer-glass.spec.ts` passed on Chromium and on four isolated WebKit repeats. Screenshot `chromium-flag0-memory-saved-escape-r2.png`.

## Diff since 7db6cace

Four commits: `7e03237`, `408bf07`, `60b8254`, `8ac449d`. Seven files, +523 / −188.

- `markdown-renderer-glass.tsx`: Streamdown key is now `${mathPlugin ? "math-ready" : "math-pending"}:${idsKey}`.
- `reasoning-panel-glass.tsx`: `CollapsibleGlassContent` uses `keepMounted`.
- `assistant-message-glass.tsx` and `answer-glass.css`: prototype notes, citation focus and return, partial-answer sentences.
- `answer-glass.spec.ts`: 16 tests, including math, notes, citation focus, closed-line search mount, and partial research.
- Approved shared edits: `ungrounded-search.spec.ts` expects the period. `memory-dialog.tsx` reports dirty state from `useLayoutEffect`.

No regression found in follow-up send, link sanitising, flag-off math, flag-off error look, or flag-off Memory Escape. Chromium `answer-glass.spec.ts`, `glass-mounts.spec.ts`, and `ungrounded-search.spec.ts`: 27 passed. WebKit `answer-glass.spec.ts`: two later full runs 16 passed. One earlier full WebKit run failed `waitForBootstrap` after sign-in reload because `data-app-ready` stayed unset for 15 s. The page had hydrated and the composer was visible. Three isolated repeats of that test passed. Two later full WebKit files passed. That miss did not repeat.

## What held

**Scope.** This head adds the two approved shared files. It still does not edit `answer-area.tsx`, B1 `message-actions-glass.tsx`, or D `research-answer-seam.tsx`.

**Flag off.** Live Chromium `/?glass=0` had no `data-glass`. Flag-off `$$` math rendered. Flag-off error kept the current chip. Flag-off Memory closed after a saved fact and opened Discard Changes? for unsaved text. `pnpm check:bundle` on the production build from this head: `JS 378.2 KB gzip / 326.6 KB brotli (1248.1 KB raw, 21 scripts)` and `CSS 26.2 KB gzip`.

**Follow-ups and links.** Pressing a follow-up sent `Would you like a worked example?` on Chromium and WebKit. `javascript:` became `[blocked]`. The safe link kept `https://example.com/docs`.

**Partial research.** Chromium and later WebKit runs asserted `Partial answer. 1 worker failed.`

## Non-blocking

- The safety body is 108 characters, so the glass note also shows Details. The prototype safety scene has no Details. Build-spec section 15 keeps Details. The full safety sentence is already visible, so Details repeats that sentence.
- Details measures 20 px high on the phone. Flag-off Details also measured 20 px. The prototype note actions measure 44 px.
- `answer-glass.css` still styles `.g-chev`. The live trigger uses `.g-stp-chev`.
- `MarkdownRendererGlass` still mounts a hidden `https://example.invalid/glass-mount` link.
- Citation hit width on the phone stays 32 px, matching the prototype `::after` inset.
- One WebKit `answer-glass.spec.ts` run failed in shared `waitForBootstrap`: `Expected: ""`, received `null` for `data-app-ready`. Later runs passed.
- C2 typing still forwards the current `Thinking…`. D search and sources panels still forward the current panels.

## Checks

- Checkout: detached HEAD `8ac449d04f843f44ac070186abd8e7648b8aa326`.
- Live app: `http://localhost:3000/?glass=1`, fake API on `8000`. Chromium and WebKit. Phone 390, tablet 820, wide 1440. Light and Dark.
- Prototype: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/web-redesign/index.html`. Scenes: error, rate, safety.
- `answer-glass.spec.ts`: Chromium passed as part of 27. WebKit 16 passed on two later full runs. Memory test 4 of 4 on WebKit.
- CI on this head: `api` success. `web-e2e` success. All four `web-e2e-shard` jobs success. `web-coverage-shard (2/4)`, `(3/4)`, and `(4/4)` success. `changes` success. `deploy-api` skipped. `web-coverage-shard (1/4)` failure, job `161285747242`. Required `web-coverage` failure, job `161303538373`, because that shard failed.
- The counted shard failure is `compare-web-search.spec.ts:217`: `locator('[data-slot="dropdown-menu-item"]:visible').filter({ hasText: 'Smart' }) resolved to 2 elements`. That failure is excluded, as requested. The same shard recorded one flake that passed on retry: `a11y-structure.spec.ts:72` `desktop › model picker: Advanced is a menu item reachable by arrow keys`, `getByRole('menu')` not found. No other CI job failed.
- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/B2/`.

## Workspace

Review only. Product files unchanged. Local review servers on ports 3000 and 8000 left running.
