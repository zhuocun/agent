---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# Foundation code review: PR 489 and PR 490

Independent review of the Liquid Glass foundation. No code changes, no GitHub comments, no merge. GitHub CI was not waited on. A designer reviews the look separately.

| PR | Head | Base | Verdict |
| --- | --- | --- | --- |
| [#489](https://github.com/zhuocun/agent/pull/489) | `d11a333fa5c19dadd37b12f355119876b713d8eb` | `main` `4b4df512146dfad39d7aa24a0f11b25cbb2c4e66` | **revise** |
| [#490](https://github.com/zhuocun/agent/pull/490) | `af2715c9b02ae6546f8982e57cb833527bb1c5ee` | PR 489 head | **revise** |

Lab: production `next build` / `next start` of `main`, PR 489 and PR 490 on ports 3000, 3001 and 3002. Gallery checks used `next dev` on ports 3011 and 3012, origin `http://localhost`, because production `/glass-gallery` returns 404. Fake-provider API on port 8000, SQLite. Chromium Playwright. Measured 27 Dec 2026 morning SGT.

Contracts: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/web-redesign/build-spec.md` sections 1, 3, 4, 5, 6 and 13. Budgets: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/web-performance-baseline.md`. Menu-race history: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-review.md`.

Findings: 14 confirmed. No Blocker.

## PR 489 — revise

Head `d11a333fa5c19dadd37b12f355119876b713d8eb`.

### Must change now

F1 [Major] Flagged look code ships in the first-load JavaScript of `/` — `/agent/repos/review-489/web/src/components/glass/glass-boot.tsx:21`, first-load chunk `013j3t6hz_qsu.js`
  Trigger: Load `/` with the flag off on the production build. Read every script in the HTML.
  Contract: Section 13: people with the flag off do not download the new files. The assignment asks that flagged code loads on demand and that flag-off first-load size matches `main`.
  Consequence: Every welcome load downloads `watchGlassLook` and the flag helpers. First-load JS is 372060 gzip bytes and 322333 brotli bytes, against `main` 371646 and 321925. CSS gzip stays 26777. The CI gate still passes, and `web/scripts/check-bundle-size.mjs` is unchanged.
  Evidence: Production HTML of `/` on port 3001 lists 20 scripts. Chunk `013j3t6hz_qsu.js` contains `watchGlassLook`, `olune.glass` and `data-glass-css`. Flag-off Chromium did not request `/glass.css`. `pnpm check:bundle` passed at 363.3 KB gzip / 314.8 KB brotli.
  Fix: Keep the boot script tiny. Load look, type and Glass only after the flag is on, in a chunk that is absent from the HTML of `/`. Make flag-off first-load bytes match `main`.
  Verify: Assert those strings are absent from first-load scripts, and that flag-off gzip and brotli equal `main`.

F2 [Major] `?glass=1` does not apply before first paint when storage throws — `/agent/repos/review-489/web/src/lib/glass-flag-boot.ts:4`
  Trigger: Block `localStorage`, then open `/?glass=1`.
  Contract: Section 13: `?glass=1` turns the flag on. The choice is kept in storage when storage works. The assignment asks that the flag works with storage blocked. The attribute must be set before the first paint, as the theme is.
  Consequence: At `DOMContentLoaded`, `data-glass` is absent and `/glass.css` is not linked. About 1.5 s later `GlassBoot` sets the attribute. The first paint is the current design, then the flagged design.
  Evidence: Chromium with `localStorage` replaced by throwing methods: `atDom { dataGlass: false, css: false }`, `later { dataGlass: true, css: true, token: "#f3f4f8" }`. The boot script wraps `setItem` and the attribute write in one `try`. A throw on `setItem` skips the attribute. `isGlassEnabled()` already treats `?glass=1` as on without storage.
  Fix: Apply the query even when storage throws. Write storage in its own `try`.
  Verify: Block storage, open `/?glass=1`, assert `data-glass` and `/glass.css` at `DOMContentLoaded`.

F3 [Major] `useGlass()` does not hear a same-tab flag write — `/agent/repos/review-489/web/src/lib/use-glass.ts:7`
  Trigger: Call `persistGlassFlag(true)` or `syncGlassFlagFromLocation()` in the same tab. Read `useGlass()`.
  Contract: Section 13: `useGlass()` gives components the same answer as `data-glass` on `<html>`. Seven areas will mount `-glass` trees from that hook.
  Consequence: `data-glass` can be on while `useGlass()` stays false until a `storage` or `popstate` event. Same-tab `localStorage.setItem` fires neither. Areas that branch on the hook keep the current tree after the flag turns on.
  Evidence: The subscriber listens only to `storage` and `popstate`. No product component calls `useGlass()` yet. The gallery writes the flag and does not use the hook.
  Fix: Notify subscribers from `persistGlassFlag` and `syncGlassFlagFromLocation`. Keep the server snapshot `false` only if the first client snapshot matches the boot attribute, or document the post-hydration switch.
  Verify: Mount a probe that renders `useGlass()`, call `persistGlassFlag(true)`, assert the probe updates with no reload.

F4 [Major] `useLayout` writes React state on window resize — `/agent/repos/review-489/web/src/lib/use-layout.ts:133`
  Trigger: Mount a component that calls `useLayout()`, then change the window width by 1 px, 21 times.
  Contract: The assignment asks that `useLayout` is safe during server rendering and does not re-render on every resize pixel. Section 13: nobody else reads the window width.
  Consequence: Every consumer re-renders during a drag resize. `DialogGlassContent` is already a consumer.
  Evidence: Server `readMedia()` returns 1280×800, so the hook does not read `window` during SSR. After hydration, `resize` calls `setMedia(readMedia())`. On the PR 490 gallery, 21 one-pixel resizes produced 11 React commits.
  Fix: Keep the last layout in a ref or an external store. Notify React only when a returned field changes: mode, input, panel place, or the published widths.
  Verify: Resize by 1 px inside one breakpoint and assert the consumer commit count stays 0. Cross 768 px and assert one update.

F5 [Major] A spring keeps running while the document is hidden — `/agent/repos/review-489/web/src/lib/use-spring.ts:39`
  Trigger: Start the panel spring, set `document.hidden` to true, fire `visibilitychange`, wait 350 ms.
  Contract: The assignment asks that springs stop when hidden or unmounted. Section 6: springs are interruptible. Reduce Motion jumps to the target.
  Consequence: A background tab keeps the animation frame loop alive.
  Evidence: Transform moved from `translateX(3.4192px)` to `translateX(79.0634px)` while `document.hidden` was true. Unmount of the gallery during a spring produced no page error. Reduce Motion jumped to `matrix(1, 0, 0, 1, 80, 0)`. A second click during travel reversed the value, then it settled at `translateX(0px)`.
  Fix: On `visibilitychange` to hidden, pause or finish live springs and cancel the frame loop. Resume only if a spring is still live.
  Verify: Start a spring, hide the document, assert the value stops changing. Unmount and assert the same.

F6 [Major] Nested glass still blurs until an effect runs — `/agent/repos/review-489/web/src/components/glass/glass.tsx:54`, `/agent/repos/review-489/web/public/glass.css:244`
  Trigger: Render one `Glass` inside another.
  Contract: Section 3: glass never sits on glass. Never put one blur inside another. Section 13: `Glass` draws all layers. Nobody else writes `backdrop-filter`.
  Consequence: The inner surface paints with blur, then the effect sets `data-glass-stacked` and CSS turns the blur off. The first frames stack blur.
  Evidence: Stacking is detected in `useEffect` through `parentElement.closest("[data-glass-surface]")`. The first render never sets the attribute. The gallery itself nests no `Glass`. A DOM move of an already mounted surface did not re-run the effect, so that probe did not remount a nested React pair.
  Fix: Detect a parent surface during render, or refuse to draw blur layers when a parent `[data-glass-surface]` exists. Do not wait for an effect.
  Verify: Mount nested `Glass`, read the inner `.a` filter on the first paint, assert no `blur(` and no `url(`.

### Can wait

- Tokens live in `/glass.css` under `html[data-glass]`, not in `globals.css` under `:root[data-glass]`. Flag-off CSS gzip matched `main`. Cleanup can move them if the release still wants one sheet.
- `/glass-gallery` returns 404 in production and is absent from the HTML of `/`. The production build still emits a gallery chunk on disk. The same pattern exists for `/overlay-history-harness`.
- The gallery spring demo writes React state on every animation frame: 23 style mutations in 400 ms. `useSpring` itself writes `valueRef` and does not call `setState`. Areas must copy the ref, not the gallery loop.
- The gallery calls `computeLayout` with `window.innerWidth` during render. At 390 px Chromium raised `Hydration failed because the server rendered text didn't match the client` (`wide` versus `phone`). Production gallery is 404. The gallery should call `useLayout`.
- Opening `/glass-gallery` with no query sets `data-glass` in a gallery effect, after `GlassBoot` has already returned. Tokens stay empty and blur stays `none` until `?glass=1` or a stored flag. Specs call `enableGlass` first, so they miss this.
- `computeLayout` forces `input: "touch"` on every phone layout, including a narrow mouse window.
- `GlassBoot` cleanup can run before the dynamic import finishes, so `watchGlassLook` can start with no stop.
- `foundation-glass.spec.ts` line 110 reads `webkitBackdropFilter`. `tsc --noEmit` fails on that line. `main` already fails `tsc` on four older specs. CI runs `pnpm lint`, which passed, and `next build`, which succeeded.
- Phone `nolens` rim uses `blur(.6px)`. That matches section 3. It is extra blur area, not a stacked plate.

### What held on PR 489

- Flag off: welcome screenshot hash matched `main` (`a83b2e6db19db747`). Body colour, font, composer, `/api/bootstrap` and `/api/status` matched. No `/glass.css` request. No hydration error.
- Flag on: `/?glass=1` set `data-glass` and loaded `/glass.css` before `DOMContentLoaded`. Reload without the query kept the flag. `?glass=0` cleared it. Storage blocked with no query left the flag off.
- Existing `components/ui` files, `globals.css` and the bundle-size script are unchanged.
- Production `/glass-gallery` returned 404. The gallery UI was absent.
- Reduce Motion, Reduce Transparency, Increase Contrast, forced-colour field outline, disabled opacity, and the activity fade matched the new specs. Those 9 specs passed in 5.6 s. `pnpm lint` passed.

## PR 490 — revise

Head `af2715c9b02ae6546f8982e57cb833527bb1c5ee`, stacked on PR 489. PR 490 inherits every PR 489 must-change item.

Flag-off welcome screenshot hash still matched `main`. First-load JS was 371468 gzip bytes and 321801 brotli bytes, 178 gzip bytes under `main`, with 19 scripts. Chunk `0x9der65nanot.js` still contains `watchGlassLook`. CSS gzip stayed 26777. Existing `components/ui` files are unchanged. New files sit beside them.

### Must change now

F7 [Major] `DialogGlass` does not keep Tab inside the dialog — `/agent/repos/review-490/web/src/components/ui/dialog-glass.tsx:47`
  Trigger: Open the gallery dialog. Press Tab eight times.
  Contract: The assignment asks for a focus trap and return. Section 5: focus goes into a dialog and returns to the button that opened it. A modal dialog keeps Tab inside.
  Consequence: After three Tabs on Close, focus leaves the dialog and lands on gallery controls behind it. Escape does return focus to Open dialog.
  Evidence: Current Settings on `main` kept all eight Tabs inside the dialog. The glass dialog left `inertCount` at 0. Background selects, fields and buttons stayed tabbable. The popup has `role=dialog` and no `aria-modal`.
  Fix: Use the same Base UI modal focus path as the current dialog. Keep background content inert while the dialog is open.
  Verify: Open the dialog, Tab through more stops than the dialog has, assert focus stays inside. Escape and assert focus returns to the trigger.

F8 [Major] Segment arrows change the value and leave focus behind — `/agent/repos/review-490/web/src/components/ui/segment-glass.tsx:52`
  Trigger: Focus `7 Days`, press ArrowRight.
  Contract: A radio group moves focus with the arrows. The assignment asks for keyboard support. Areas must not edit this file.
  Consequence: `30 Days` becomes checked. Focus stays on `7 Days`, whose `tabIndex` is now `-1`. The next arrow key does not move from the checked option.
  Evidence: After ArrowRight, `activeName` was `7 Days`, `7 Days` had `aria-checked=false` and `tabindex=-1`, `30 Days` had `aria-checked=true` and `tabindex=0`.
  Fix: Move focus to the newly checked radio in the same key handler.
  Verify: ArrowRight from `7 Days`, assert focus and `aria-checked` are both on `30 Days`.

F9 [Major] The shared switch has no accessible name unless the caller adds one — `/agent/repos/review-490/web/src/components/ui/switch-glass.tsx:8`
  Trigger: Render `SwitchGlass` as the gallery does, with a visible “Switch” label beside it and no `aria-label`.
  Contract: The assignment asks for screen reader names. Section 13: areas use these components and do not edit them.
  Consequence: A screen reader meets a switch with an empty name. The current `Switch` has the same gap, and the new API still does not require a name.
  Evidence: Gallery switch: `role=switch`, `aria-label=null`, `aria-labelledby=null`, text empty.
  Fix: Require `aria-label` or `aria-labelledby` in the props type. Associate the gallery label.
  Verify: Render the gallery switch and assert a non-empty accessible name.

F10 [Major] The menu API has no submenu parts — `/agent/repos/review-490/web/src/components/ui/menu-glass.tsx`
  Trigger: An area needs a submenu, as Chat menu and model menus do today.
  Contract: Section 4: menus open submenus. Section 13: areas use `components/ui/*` and do not edit them. Current `dropdown-menu.tsx` exports `DropdownMenuSub`, `DropdownMenuSubTrigger` and `DropdownMenuSubContent`.
  Consequence: An area cannot build a submenu without editing `menu-glass.tsx`.
  Evidence: `menu-glass.tsx` exports root, trigger, content, item, separator and label only. Base UI Menu already has submenu primitives.
  Fix: Export glass submenu root, trigger and content, with the same names pattern as the other parts.
  Verify: Typecheck a caller that opens a submenu from `menu-glass`.

F11 [Major] Toast is missing from the foundation set — section 13, `/agent/repos/review-490/web/src/components/ui/`
  Trigger: An area needs the shared toast.
  Contract: Section 13 lists toast in foundation `components/ui/*`. Notices and the toast belong to the foundation because every area uses them. The PR body leaves toast to the shell pull request.
  Consequence: Seven areas have no glass toast to import. A later shell change becomes a second owner of a foundation file.
  Evidence: New files are button, icon button, segment, switch, field, card, menu, sheet, dialog, popover, tooltip and skeleton. `toast.tsx` is untouched. No `toast-glass.tsx`.
  Fix: Add the glass toast in this foundation set, with the section 4 timing, action, close and live-region rules.
  Verify: Gallery or a spec shows a plain toast and a toast with an action. Areas can import it without editing it.

### Can wait

- Sheet surfaces are opaque `.g-sheet`. Section 3 asks for 18 px blur, then opaque at full height. Look is for the designer. Opaque sheets also keep the blur count down.
- `DialogGlass` always renders a Close button. Callers cannot omit it.
- Overlay history and swipe dismiss stay with the shell owner. The new dialog does not call those hooks yet.
- Tooltip delay is 500 ms on hover, shows on keyboard focus, and stayed closed after a touch tap. Section 4 matches.
- Menu pointer open waited until mouse up. The PR 484 race was a lazy trigger swap. These menus are not lazy. The race did not return on this click path.
- `MenuGlassSeparator` is a `div`, not the Base UI separator. Keyboard and screen reader behaviour of that part is untested.
- Popover then dialog: opening the dialog closed the popover. Escape then closed the dialog. A true nested pair never stayed open, so nested Escape order is only partly checked.
- `ui-glass.spec.ts` has 3 tests. It clicks the segment, switch, menu and dialog. It does not assert trap, arrow focus, names, nested Escape, Reduce Motion or forced colours on the new controls.
- Product blur budget cannot be scored yet. Flag-on `/` still uses the current chrome blur, 9 layers at 1280. The gallery at 1280 rest showed 5 glass filter layers. Areas have not mounted the new chrome.

### What held on PR 490

- Flag off matched `main` in look, composer, bootstrap and status. No `.g-btn` on the welcome page.
- Flag on first load set `data-glass` and loaded `/glass.css`.
- Menu: Enter opened it, arrows moved, Escape returned focus to Open menu. `aria-haspopup=menu` and `aria-expanded=true` were present.
- Dialog: focus entered, Escape returned to Open dialog. Phone open used `g-sheet`. Resize from 1280 to 390 changed an open dialog from `g-dlg` to `g-sheet`.
- Forced colours hid `.fx`, drew a 1 px glass border, and outlined the field at 3 px.
- Existing `components/ui` files are additions only. The 12 glass specs passed in 9.2 s. `pnpm lint` passed.

## Assignment checks

| Check | Result |
| --- | --- |
| Flag off: look, behaviour, requests, first-load size versus `main` | Look, composer, bootstrap and status matched. First-load JS size did not match. 489 grew 414 gzip bytes. 490 shrank 178 gzip bytes and dropped one script. |
| Flag off: flash or hydration mismatch | None on `/`. |
| Flag off: gallery in the production build | `/glass-gallery` returns 404. HTML of `/` does not load the gallery. A gallery chunk is still emitted on disk. |
| Flag on: first load, reload, `?glass=0`, storage blocked | First load, reload and `?glass=0` worked. Storage blocked plus `?glass=1` missed the first paint (F2). Storage blocked with no query stayed off. |
| Flagged code on demand; CI size gate unchanged | `/glass.css` is on demand. Look JavaScript is not (F1). Gate script unchanged and passing. |
| Existing `components/ui` untouched; PR 484 menu race | Existing files untouched. New menu click opened after mouse up. The lazy swap is absent, so that race did not return. |
| Keyboard, trap, return, Escape, nested overlays, names, Reduce Motion, forced colours | Menu keyboard and Escape return held. Dialog trap failed (F7). Segment focus failed (F8). Switch name failed (F9). Nested overlay pair did not stay open. Reduce Motion and forced colours held on the checked surfaces. |
| Springs interruptible, stop when hidden or unmounted, no React render per frame | Interrupt and Reduce Motion held. Unmount produced no error. Hidden did not stop the spring (F5). `useSpring` itself does not render per frame. The gallery demo does. |
| Glass never stacked; blur layer count inside budget | Gallery nests no glass. Stacking guard is late (F6). Product layer budget is not measurable until areas mount chrome. |
| `useLayout` safe in SSR; no re-render on every resize pixel | SSR default 1280×800 avoids a hook mismatch. Resize writes state (F4). Gallery bypasses the hook and mismatches on a phone. |
| API typed and consistent; areas can use it without editing it | Lint passed. Menu has no submenu exports (F10). Toast is absent (F11). Switch name is optional (F9). `tsc` fails on a new spec line and on older `main` specs. |
| Tests fail if behaviour broke; CI time limits | New specs passed locally in under 10 s. They would not fail on F1–F11. Full `web-e2e` and coverage shards were not run. GitHub CI was not waited on. Shard limits stay 20 min and 35 min. |

## Could not verify

- GitHub CI conclusion and shard times for these heads.
- The full existing Playwright suite with the flag off.
- Playwright WebKit, a real iPhone, Safari, or a live Vercel deploy.
- VoiceOver or another screen reader. Names were read from the accessibility tree and attributes.
- A nested React `Glass` pair on first paint.
- Nested overlay Escape order with two glass layers open at once.
- Product blur-layer count after the seven areas mount chrome.
- Whether a coverage shard stays under 35 min after these specs join the suite.

## Checks run

- Production builds of `main` `4b4df51`, PR 489 `d11a333`, PR 490 `af2715c`.
- `pnpm check:bundle` on all three. All passed.
- `pnpm lint` on both PR heads. Both passed.
- `foundation-glass.spec.ts` on PR 489: 9 passed, 5.6 s. Same file plus `ui-glass.spec.ts` on PR 490: 12 passed, 9.2 s. Servers were the existing `next dev` gallery hosts, not the Playwright `webServer` block.
- Chromium probes listed above.

Workspace: review worktrees and servers only. The repository under review was not edited.

## PR 489 re-check — accept

Head `0cdbb2cbf82bc650c56f3e99d20538cb6b3d0573`. Previous heads `d11a333` and `dfa05d37`. Current `main` for first-load comparison: `34c78f22738ecd0e6b95ff94f6316db3eec1330d`. PR 490 was not re-checked.

Lab: production `next build` / `next start` of this head on port 3001. Gallery on `next dev` port 3011, origin `http://localhost`. Current `main` production on port 3003. Fake-provider API on port 8000. Chromium Playwright. Measured 27 Dec 2026 morning SGT. Author notes: `internal/pr489-recheck-fixes.md`. Those notes are claims. The numbers below are from this lab.

Merge blockers: none.

### Earlier must-change items

F1 held. Flag-off first-load JavaScript is 370795 gzip bytes and 322005 brotli bytes, against current `main` 371475 and 322467. CSS gzip is 26585 on both. First-load scripts contain none of `watchGlassLook`, `applyGlassLook`, `glass-runtime`, `olune.glass` or `data-glass-css`. Flag-off `/` does not request `/glass.css` or `/glass-runtime.js`. `pnpm check:bundle` passed.

F2 held. `/?glass=1` with throwing storage set `data-glass` and applied `/glass.css` before first paint. Local first paint was 60 ms, stylesheet end 47.8 ms, body `rgb(243, 244, 248)`. With `/glass.css` delayed 800 ms, first paint waited until 928 ms, after stylesheet end 858.6 ms, and the body was already the glass colour. Slow 4G plus 150 ms latency: first paint 772 ms, stylesheet end 758.8 ms, body glass colour. The inserted link has `blocking="render"`. `DOMContentLoaded` is no longer the proof.

F3 held for a same-tab write. Gallery `useGlass()` read on, then off, then on, with `data-glass` matching after each toggle. Reload kept the stored flag. `?glass=0` cleared it.

F4 held for the stale width. After a resize from 1280 to 1260, `conversationWidth` moved from 992 to 972 with no other click. Each further 1 px step changed `conversationWidth` by 1. Discrete probe text stayed `wide mouse docked hidden 36`.

F5 held. After hide, the panel spring value stayed `translateX(12.5149px)` for 350 ms. Reduce Motion jumped to `translateX(80px)`.

F6 held. Nested inner fill filter was `none` on the first painted frame of the gallery, including Slow 4G and an 800 ms stylesheet delay. The outer fill kept `blur(18px)`. The CSS rule `html[data-glass] .lg .lg` covers the first frame. `data-glass-stacked` was still absent at that frame.

### New layout comparison

Gallery `useLayout({ detailsOpen, compareOpen })` after a resize:

| Case | Probe | `conversationWidth` |
| --- | --- | --- |
| Details open, 1280 then 900 | `wide mouse docked floating 36` | 628 |
| Fresh load at 900, details open | `wide mouse docked floating 36` | 628 |
| Compare on, 1280 then 960 | `wide mouse hidden hidden 36` | 960 |
| 390 × 844, mouse | `phone touch screen hidden 44` | 390 |
| 1280 × 460, mouse | `phone touch screen hidden 44` | 1280 |

`--ct` was 36 px on the wide mouse cases and 44 px on both phone cases. Spec section 13: phone always returns touch.

The store now notifies on every resize. `layoutKey` includes `conversationWidth`, and a ref returns the previous object when that key is unchanged. No `getServerSnapshot` cache warning appeared.

### Image-load listener

An empty in-view `.chat-md img` left `pic` off. After the image loaded, with no scroll, `pic` turned on. Moving that image below the viewport turned `pic` off. Production `/?glass=1` did the same through `/glass-runtime.js`.

Cleanup: `watchGlassLook` removes the capture `load` listener, disconnects the picture `IntersectionObserver`, and disconnects both mutation observers. `/glass-runtime.js` never stops. That matches a page-lifetime boot script. After leaving the gallery, `pic` still turned on, because the runtime stays on the document.

Cost on production `/?glass=1`: welcome load ran 68 `.md img, .chat-md img` queries and 0 image `getBoundingClientRect` calls. With 30 answer images present, 50 later DOM mutations ran 2 scans and 30 image rects. One unrelated image load ran 4 scans and 60 image rects. Inserting 30 answer images ran 121 scans and 1395 image rects while those images arrived. That burst is limited to image insertion. It is not a merge blocker.

### What else held

- Flag-off welcome body colour matched current `main`. No hydration error. Production `/glass-gallery` returned 404.
- Nested glass, Reduce Motion, Reduce Transparency, forced colours, type, picture load, layout resize, phone touch size, and the blocking-attribute spec: `foundation-glass.spec.ts` 16 passed in 7.8 s. The blocking spec only reads the attribute. Paint wait was measured separately.
- `pnpm lint` passed.
- Existing `components/ui` files, `globals.css` and the bundle-size script are unchanged against current `main`.

### Can wait

- Gallery first painted frame still reads `Flag off` while `data-glass` is on. `useGlass()` hydrates from the server snapshot `false`, then updates. After load the gallery reads `Flag on`. No product tree calls `useGlass()` yet.
- `watchGlassLook` starts `pictures()` once, then `watchImages()` calls `pictures()` again.
- Tokens stay in `/glass.css` under `html[data-glass]`.
- `glass-boot.tsx` is unused. Layout no longer imports it.
- Visiting `/glass-gallery` with no query still turns the flag on in a gallery effect, after first paint.
- The author's blocking spec would still pass if `blocking="render"` failed to delay paint. Keep the attribute check, and keep a paint-wait check if this path changes again.

### Could not verify

- Playwright WebKit, a real iPhone, Safari, or a live Vercel deploy. WebKit was not installed in this lab.
- GitHub CI on `0cdbb2c`.
- The full existing Playwright suite with the flag off.
- Coverage-shard time after these specs join the suite.

### Checks run

- Production build of PR 489 `0cdbb2c`. Current `main` `34c78f2` was already built.
- First-load byte count of flag-off `/` against that `main`.
- Chromium first-paint probes with throwing storage, delayed `/glass.css`, and Slow 4G.
- Gallery layout, picture, spring, toggle and nested-glass probes.
- `foundation-glass.spec.ts`: 16 passed, 7.8 s, against `next dev` on port 3011.
- `pnpm lint` and `pnpm check:bundle`.

Workspace: review worktrees and servers only. The repository under review was not edited.


## PR 490 re-check — revise

Head `a5c93fd49af118fcce66759f419a7be09ea625be`. Base `b67d4fad330dbe58f7c666d1dedb5b23b9b43f82`. Previous reviewed head `af2715c`. Toast stays in the next pull request. PR 489 was not re-opened.

Lab: production `next build` / `next start` of this head on port 3002. Gallery on `next dev` port 3012, origin `http://localhost`. Current `main` `34c78f2` on port 3003. Fake-provider API on port 8000. Chromium Playwright. Measured 27 Dec 2026 morning SGT. Author notes: `internal/pr490-shared-ui-measurements.md`. Those notes are claims. The numbers below are from this lab.

Merge blockers: F7, F12, F13.

### Earlier must-change items

F7 still fails. After the gallery dialog opens, twelve Tab presses with no delay moved focus to gallery controls behind the dialog in 7 of 8 runs. Names included `Toggle details`, `Toggle compare`, `Toggle flag`, the text-size select, `Focus ring target` and `Message`. Escape still returned focus to `Open dialog`. The popup has `aria-modal=true`. Background `MAIN` is `aria-hidden`. `inert` count stayed 0. With 16 ms or 80 ms after each Tab, 8 of 8 runs kept focus in the dialog. The author spec waits with `expect.poll` until focus is inside again, so it passed 8 of 8. A keyboard user who presses Tab again at once continues from the gallery control.

F8 held. ArrowRight from `7 Days` moved focus and `aria-checked` to `30 Days`. A second ArrowRight moved both to `90 Days`.

F9 held. Gallery switch name is `Switch` through `aria-labelledby=gallery-switch-label`. `SwitchGlassProps` requires `aria-label` or `aria-labelledby`.

F10 held. `MenuGlassSub`, `MenuGlassSubTrigger`, `MenuGlassSubContent` and `MenuGlassGroup` are exported. Clicking `Move to` showed `Archive`. Escape closed the submenu and left the parent menu. A second Escape closed the parent.

F11 is out of scope.

### New code

F12 [Major] Reduce Motion leaves a closed dialog or sheet on screen — `/agent/repos/review-490/web/src/components/ui/glass-overlay-motion.tsx:169`
  Trigger: Turn on `prefers-reduced-motion: reduce`. Open the gallery dialog or the phone sheet. Press Escape.
  Contract: Section 6: Reduce Motion makes changes immediate or a short fade. The assignment asks for spring interruption and cleanup. Overlay close uses `actionsRef.unmount`.
  Consequence: The dialog stays visible at opacity 1. The scrim stays and still takes pointer events. `Open dialog` cannot be clicked. The phone sheet also stayed visible after Escape.
  Evidence: Reduce Motion media matched. Dialog open jumped to `matrix(1, 0, 0, 1, 0, 0)`. After Escape the dialog remained for 2000 ms with `data-closed`, `display: block`, opacity `1`. Scrim `pointer-events` was `auto`. Without Reduce Motion the same dialog unmounted by 500 ms and opened again. Reduce Motion menu Escape did unmount the menu.
  Fix: After the Reduce Motion close jump, unmount on the next frame, or wait until Base UI has stored `preventUnmountOnClose`. Keep the no-motion path able to open the same overlay again.
  Verify: With Reduce Motion, Escape the dialog and the sheet, assert both nodes leave the document, then open them again.

F13 [Major] The menu API has no checkbox or radio parts — `/agent/repos/review-490/web/src/components/ui/menu-glass.tsx`
  Trigger: Area C builds the plus menu. Area E builds appearance, model and retention menus. Area A builds chat filters. Area B builds answer options.
  Contract: The prototype menu renderer uses `menuitemcheckbox` and `menuitemradio`. Section 13: areas use `components/ui/*` and do not edit them. Current `dropdown-menu.tsx` exports `DropdownMenuCheckboxItem`, `DropdownMenuRadioGroup` and `DropdownMenuRadioItem`. Base UI Menu already has those primitives.
  Consequence: An area cannot build those menus without editing `menu-glass.tsx`.
  Evidence: `menu-glass.tsx` exports root, trigger, content, item, separator, label, submenu parts and group. A search of `*-glass.tsx` found no checkbox or radio export. Prototype plus menu marks tools with `multi: true`. Settings and filter menus set `on` for a single choice.
  Fix: Export glass checkbox item, radio group and radio item, with the same name pattern as the other parts.
  Verify: Typecheck a caller that renders a checked checkbox item and a radio group from `menu-glass`.

### Assignment checks that held

- Segment focus, switch name type, submenu open and nested Escape held. Menu over dialog: Escape closed `Copy Link` and left `Share Chat`. Inner dialog Escape closed `Stop Sharing?` and left the outer dialog. A later Escape closed the outer dialog.
- Back closed the open dialog and the phone dialog. Nested Back closed the inner dialog first, then the outer dialog. The address stayed `/glass-gallery?glass=1`. Opening a menu did not grow `history.length`.
- Phone sheet swipe closed the sheet after the open spring settled, and also when the swipe started during the last 30 px of travel.
- Overlay spring interrupt: Escape during close left the dialog connected at opacity `0.45876`. A later open settled at identity. Unmount during motion produced no page error. `bindNode` writes `transform` and `opacity` on the node. After settle, dialog `style.transform` stayed `scale(1)` while the gallery spring loop ran.
- Flag off: production `/` first-load JavaScript is 370849 gzip bytes and 321917 brotli bytes, against current `main` 371475 and 322467. CSS gzip is 26585 on both. First-load scripts contain none of `watchGlassLook`, `applyGlassLook`, `glass-runtime`, `button-glass` or `dialog-glass`. Flag-off `/` did not request `/glass.css` or glass UI chunks. No `.g-btn`. `pnpm check:bundle` passed. Production `/glass-gallery` returned 404.
- Existing `components/ui` files, `globals.css` and the bundle-size script are unchanged against the base.
- `pnpm lint` passed.

### Can wait

- `ui-glass.spec.ts` trap test uses `expect.poll`, so it still passes when a fast Tab lands on a gallery control.
- One full `ui-glass.spec.ts` run failed submenu open and sheet swipe. Isolated re-runs of those two tests passed.
- `DialogGlass`, `MenuGlass` and `PopoverGlass` discard a caller `actionsRef`.
- Phone `PopoverGlass` stays a popover. Area C can mount `DialogGlass` as a sheet on phone.
- `MenuGlass` has no shortcut part. Tooltip already has `shortcut`.
- `FieldGlass` does not require an accessible name.
- Gallery spring demo still writes React state on every animation frame.
- Popover Back adds no history. Spec section 7 names sheet, dialog, panel and menu.

### Could not verify

- Playwright WebKit, a real iPhone, Safari, or a live Vercel deploy. WebKit was not installed in this lab.
- GitHub CI on `a5c93fd`.
- VoiceOver or another screen reader.
- The full existing Playwright suite with the flag off.
- Product screens. Areas have not mounted these controls yet.

### Checks run

- Production build of PR 490 `a5c93fd`.
- First-load byte count of flag-off `/` against current `main` `34c78f2`.
- Chromium gallery probes for trap, segment, switch, submenu, nested Escape, Back, swipe, spring interrupt, Reduce Motion close, overlay style writes and flag-off requests.
- `ui-glass.spec.ts` against `next dev` on port 3012: 11 passed, 2 failed, then the two failed tests passed in isolation. Trap spec 8 passed.
- `pnpm lint` and `pnpm check:bundle`.

Workspace: review worktrees and servers only. The repository under review was not edited.

## PR 490 re-check — accept

Head reviewed in this lab: `7ba2966bace691ee8d34a7a6400d2352dd6cdfc5`. The same glass tree is now on `dcdc972ce15cb2cb2862717e5a9561326aa8bf28`, stacked on `main` `11fa763eed57906410efc4dd4cd5c46c278fb2d3`. Previous reviewed head `a5c93fd`. Toast stays out of this pull request. PR 489 was not re-opened.

Lab: production `next build` / `next start` of `7ba2966` on port 3002. Gallery on `next dev` port 3012, origin `http://localhost`. Current `main` `11fa763` on port 3003. Fake-provider API on port 8000. Chromium Playwright. Measured 27 Dec 2026 morning SGT. Author notes: `internal/pr490-shared-ui-measurements.md`. Those notes are claims. The numbers below are from this lab.

`git diff 7ba2966 dcdc972` on `web/src/components/ui`, `web/public/glass.css`, `web/src/app/glass-gallery` and `web/tests/e2e/ui-glass.spec.ts` is empty. The later head also changes unrelated `main` files. This verdict covers the glass tree.

Merge blockers: none.

### Earlier must-change items

F7 held. After the gallery dialog opened, twelve Tab presses with no delay kept focus in the dialog in 8 of 8 runs. Names cycled `Dialog menu`, `Nested dialog`, `Close`. Escape returned focus to `Open dialog`. Nested dialog trap held. Phone sheet trap held. The spec now reads `document.activeElement` after each Tab and does not poll.

F12 held. With Reduce Motion, Escape left dialog count 0 and scrim count 0. The dialog opened again. The phone sheet count was 0 and the sheet opened again. Immediate reopen after Reduce Motion Escape stayed open.

F13 held. Search was `menuitemcheckbox` with `aria-checked=true`. Click set it to false and left the menu open. Dark radio click closed the menu. Reopen kept Dark checked. `MenuGlassCheckboxItem`, `MenuGlassRadioGroup`, `MenuGlassRadioItem` and `MenuGlassShortcut` are exported.

### New motion, drag and scroll

- Overlay spring interrupt: Escape during close left the dialog connected at opacity `0.286774`. A later open settled at identity. Unmount during motion produced no page error.
- Overlay frames wrote `transform` on the node: `scale(0.979401)` through `scale(0.999961)`. Commits during about 300 ms: 3. After settle: 1. The overlay path does not re-render React on each frame.
- Listener cleanup: after dialog close, Tab from `Open dialog` moved to `Open sheet`. Dialog count 0. Long dialog fade opacity went from 0 to 1 after scroll. After Escape, dialog count 0. Document `keydown` and `focusin` listeners are removed in the layout-effect cleanup. Pane `scroll` and window `resize` listeners are removed the same way. Overlay spring cleanup calls `spring.set` and clears the spring ref.
- Long phone sheet: height about 523, pane scroll 1654 / client 523, overflow `auto`.
- Grabber click expanded the sheet to top about 10, label `Make sheet smaller`. A second click returned it to medium.
- Touch drag-up on the grabber expanded the sheet to top 10, label `Make sheet smaller`.
- Slow mouse drag-up moved the sheet with the pointer. Past the midpoint it settled large, top 10. A shorter slow drag settled back to medium.
- Swipe down on the grabber closed the sheet.
- Long-sheet scroll then grabber drag kept top 10 and `scrollTop` 200. The pane scroll did not start a dismiss drag.

### Flag off and first load

Flag-off production `/` on port 3002: `data-glass` absent, `.g-btn` count 0. The page did not request `/glass.css`, `glass-runtime`, or glass UI chunks. Production `/glass-gallery` returned 404.

First-load JavaScript of flag-off `/`: 370837 gzip bytes and 321911 brotli bytes, against current `main` `11fa763` 371504 and 322534. CSS gzip is 26585 on both. First-load scripts contain none of the flagged needles. `pnpm check:bundle` passed at 363.0 KB gzip / 314.4 KB brotli. `pnpm lint` passed.

### Follow-up presentation items

The four remaining presentation differences can be added later without breaking the current caller API. Areas have not mounted these controls yet. Gallery is the only caller.

- Phone submenu: `MenuGlassSub`, `MenuGlassSubTrigger` and `MenuGlassSubContent` stay the public parts. A later change can replace the nested popup with list-and-Back inside those parts.
- Context menu: `ContextMenuGlass` and `ContextMenuGlassTrigger` already exist. Row lift and page dim can be added inside that component.
- Confirmations: `DialogGlass` already has title, description and actions. An anchored plate can be a new export, or an optional presentation, without changing current dialog callers.
- Sheet page push: `SheetGlassContent` already has `back` and `onBack`. Stacked-pane motion can change inside the sheet without a new required prop.

### Can wait

- Pointer capture starts only after a move that still hits the sheet. The prototype listens to `mousemove` on `window`. A fast mouse flick up from the grabber can leave the sheet before capture, and the sheet then stays put. Slow mouse drag, touch drag, grabber click and swipe dismiss work.
- `ui-glass.spec.ts` plus-menu width: this lab measured `308.59375` against the test bound `toBeLessThan(308)`. 23 of 24 tests passed. The author notes claim 24 passed.
- `DialogGlass`, `MenuGlass` and `PopoverGlass` still discard a caller `actionsRef`.
- Gallery spring demo still writes React state on every animation frame.
- The four presentation differences above stay in the follow-up pull request.

### Could not verify

- Playwright WebKit, a real iPhone, Safari, or a live Vercel deploy. WebKit was not installed in this lab.
- GitHub CI on `7ba2966` or `dcdc972`.
- VoiceOver or another screen reader.
- The full existing Playwright suite with the flag off.
- Product screens. Areas have not mounted these controls yet.

### Checks run

- Production build of PR 490 `7ba2966`. Confirmed the glass tree matches `dcdc972`.
- First-load byte count of flag-off `/` against current `main` `11fa763`.
- Chromium gallery probes for trap, checkbox and radio, Reduce Motion close, spring interrupt, unmount mid-animation, overlay frames, listener cleanup, sheet click, mouse drag, touch drag, swipe and long-sheet scroll.
- `ui-glass.spec.ts` against `next dev` on port 3012: 23 passed, 1 failed on plus-menu width `308.59375`.
- `pnpm lint` and `pnpm check:bundle`.

Workspace: review worktrees and servers only. The repository under review was not edited.

## Shell branch — revise

Branch `cursor/glass-shell-notices-9113`. Head `6c671107c739e398636bd47b00485225f03474f5`. No pull request. Parent `dcdc972ce15cb2cb2862717e5a9561326aa8bf28`. This review covers only that one commit. PR 490 was not re-opened.

Lab: production `next build` / `next start` of this head on port 3004. Parent `dcdc972` on port 3005. Gallery on `next dev` port 3014, origin `http://localhost`. Fake-provider API on port 8000. Chromium Playwright. Measured 27 Dec 2026 morning SGT.

Merge blockers: F14, F15, F16, F17.

### Must change now

F14 [Major] Flag-off first load of `/` grew, and the HTML scripts now carry the glass seam — `web/src/lib/glass-seam.tsx`, first-load chunks `0vd5duoqfhn34.js` and `15msabdgunua8.js`
  Trigger: Load `/` with the flag off on the production build. Read every script in the HTML.
  Contract: The assignment asks that with the flag off nothing changes, including first load and requests. Section 13: people with the flag off do not download the new files.
  Consequence: Flag-off first-load JavaScript is 372369 gzip bytes and 323237 brotli bytes, against parent `dcdc972` 370868 and 321966. Script count is 20 against 19. CSS gzip stays 26585. The new HTML scripts contain `GlassSeam`, `AppShellGlass`, `AppHeaderGlass`, `ToasterGlass` and `OfflineBannerGlass`. The glass implementations themselves still load only after the flag is on.
  Evidence: Production HTML of `/` on port 3004 lists 20 scripts. Parent port 3005 lists 19. Flag-off Chromium did not request `/glass.css`, `glass-runtime`, or the later glass chunks. Flag-on `/` requested 9 extra scripts, including `AppShellGlass` and `ToasterGlass`. Flag-off `/api/bootstrap` and `/api/status` match the parent. `pnpm check:bundle` passed at 364.5 KB gzip / 315.7 KB brotli.
  Fix: Keep the seam small enough that flag-off first-load bytes match the parent. Do not put glass implementation names or bodies in the HTML scripts of `/`.
  Verify: Assert flag-off gzip and brotli equal `dcdc972`, and that those glass names are absent from first-load scripts.

F15 [Major] Flag-on new chat has no named level-one heading — `web/public/glass.css` (`h1.sr-only { display: none }`), `web/src/components/chat/app-header-glass.tsx:115`, `web/src/lib/glass-chrome.ts:79`
  Trigger: Open `/?glass=1` on a new chat. Read the heading tree.
  Contract: Section 5: exactly one level-one heading, and no skipped level. New chat `h1` is the greeting.
  Consequence: The existing `h1.sr-only` with text `New chat` is `display: none`. The toolbar `h1` is visible and empty, because `readToolbarTitle` returns `""` for `New chat`. The greeting `Got an idea?` stays `h2`. A screen reader gets an empty `h1`.
  Evidence: Chromium flag-on `/`: headings were `H1 New chat display:none`, `H1 "" display:flex`, `H2 Got an idea?`.
  Fix: Keep one named `h1`. On a new chat that name is the greeting. Do not hide the current named `h1` until the replacement `h1` has text.
  Verify: Flag-on new chat exposes one `h1` whose accessible name is the greeting, or another single named `h1`. No empty `h1`.

F16 [Major] A plain toast cannot take focus, so focus cannot pause it — `web/src/components/ui/toast-glass.tsx:216`
  Trigger: Show the gallery plain toast `Saved on this device`. Press Tab. Try to focus the toast body.
  Contract: Section 4: a plain message leaves after 3.2 s and waits while the pointer or focus is on it. The assignment asks for toast timing with hover and focus.
  Consequence: The toast body has `tabIndex -1` and no focusable child. `focus()` does not move focus onto it. Twenty Tab presses never enter the toast. The toast leaves after about 3.2 s. A keyboard user cannot pause a plain toast. Hover pause held. An action toast stays until Dismiss.
  Evidence: Gallery Chromium: `plainFocusable { tabIndex: null, focusables: 0 }`. Focus attempt `{ active: false, tabIndex: -1 }`. Tab probe `reached: false`, `stillAfter3400: false`. Hover 3400 ms left the toast visible. After the pointer left, the toast hid. Action toast stayed 3600 ms and closed on Dismiss. Plain toast visible time 3344 ms.
  Fix: Give a plain toast a way to receive focus, and pause the 3.2 s timer while that focus stays on it. Resume when focus leaves.
  Verify: Show a plain toast, move focus onto it, wait more than 3.2 s, assert it is still visible, then move focus away and assert it leaves.

F17 [Major] The shell API cannot take details or compare state — `web/src/components/chat/app-shell.tsx:21`, `web/src/components/chat/app-shell-glass.tsx:26`
  Trigger: Area D opens the details panel. Area F opens Compare. The list must step aside from section 1.
  Contract: Section 13: areas use foundation files and do not edit them. The shell owns panes and `useLayout`. The assignment asks that seven area engineers can plug in without editing the shell files.
  Consequence: `AppShellProps` still has only sidebar, mobile nav and children. `AppShellGlass` calls `useLayout({ listOpen, listFloated })`. `detailsOpen` and `compareOpen` stay false. `useGlassShell` exposes only list float. Area D and Area F cannot tell the shell that those panes are open without editing `app-shell.tsx` or `app-shell-glass.tsx`.
  Evidence: Search of `app-shell-glass.tsx` found no `detailsOpen` or `compareOpen`. `useGlassShell` is used only by `app-header-glass.tsx`. Banner and toast seams keep the current props, so Areas can mount those without editing shell files. Pane layout for details and compare is not on that seam.
  Fix: Add details and compare state to the shell props or to `useGlassShell`, and pass them into `useLayout`. Keep the current call sites working with defaults.
  Verify: Typecheck a caller that sets details open and compare open from outside the shell files, and confirm the list steps aside.

### Assignment checks that held

- Flag off, after load: `data-glass` absent, no glass shell, no skip link, current `Chat toolbar` header. No `/glass.css` request. API requests match the parent. Composer visible. `h1` text `New chat`.
- Flag on hydration: no page error and no hydration console message. `data-glass` and `/glass.css` were present at `DOMContentLoaded`. The glass shell mounted after the seam load. Production `/glass-gallery` returned 404.
- Focus order, wide: first Tab `Skip to message`. Then list controls, then `Search and commands`, `New chat`, `Chat menu`, welcome controls, then `composer-input`. Skip link became visible at top 12. Enter moved focus to `composer-input`.
- Focus order, phone: `Skip to message`, `Open sidebar`, search, new chat, chat menu, welcome controls, composer. Open sidebar showed the Chats dialog. Escape closed it.
- Notices: gallery offline banner `role=status`, text `Offline. Drafts stay on this device.` Temporary banner `role=note`. Product offline mounted the same status notice and removed it when the network returned. The live region stayed empty during the temporary notice.
- Toast announce surface: plain toast body `role=status`, text `Saved on this device`.
- Toast hover: held, as above.
- Listener cleanup: toast timer, pointer and focus listeners are removed in the effect cleanup. Placement `resize` listener and `MutationObserver` disconnect on effect cleanup. Notice width `resize` listener is removed. Shell Escape `keydown` is removed. Header title `MutationObserver` disconnects through `useSyncExternalStore`. A second gallery toast still appeared and left. No page error after a resize following dismiss.
- `shell-glass.spec.ts` against `next dev` on port 3014: 7 passed. `pnpm lint` passed.

### Can wait

- Flag-on first paint still shows the current shell until the glass chunk loads. `data-glass` is already set.
- Wide shell wraps the current sidebar `nav` named `Conversation history` in an `aside` named `Chats`. Area A still owns the sidebar.
- Header glass ignores `centerSlot` and `paletteShortcut`.
- Toast and notice springs write React state on every animation frame.
- Some `chat-thread.tsx` paths already call `setLiveMessage` and `showToast` with the same title. That pair is older than this commit.
- Glass warning and error toasts without an action now leave after 3.2 s. The current toaster keeps those until dismiss.

### Could not verify

- Playwright WebKit, a real iPhone, Safari, or a live deploy. WebKit was not installed in this lab.
- VoiceOver or another screen reader. Roles and names were read from the DOM.
- GitHub CI. This branch has no pull request.
- The full existing Playwright suite with the flag off.
- Area screens. Areas have not mounted details or compare panes on this shell yet.

### Checks run

- Production builds of shell `6c67110` and parent `dcdc972`.
- First-load byte count of flag-off `/` against `dcdc972` and current `main` `11fa763`.
- Chromium probes for flag-off requests, flag-on hydration, focus order, skip link, notices, toast timing, hover, focus and listener cleanup.
- `shell-glass.spec.ts` on port 3014: 7 passed.
- `pnpm lint` and `pnpm check:bundle`.

Workspace: review worktrees and servers only. The repository under review was not edited.

## PR 490 re-check — revise

Head `e3c6130502810ba96deaed0c74ac35b638a20002`. Range `dcdc972ce15cb2cb2862717e5a9561326aa8bf28..e3c6130`. Two commits: plus-menu width wait, then overlay state fixes. The shell branch was not part of this range.

Lab: production `next build` / `next start` of this head on port 3006. Parent `dcdc972` on port 3005. Gallery on `next dev` port 3015, origin `http://localhost`. Parent gallery stayed on port 3012. Fake-provider API on port 8000. Chromium Playwright. Measured 27 Dec 2026 morning SGT.

Merge blocker: F18.

### Must change now

F18 [Major] A settled phone sheet stays at the old top after the window height shrinks — `web/src/components/ui/glass-overlay-motion.tsx:676`
  Trigger: Open a medium sheet at 390×844. Wait until it rests. Set the viewport to 390×640.
  Contract: The assignment asks for states that can get stuck, and for resize during an animation. A sheet that stays open must remain usable in the new window.
  Consequence: The sheet stays at top 616 and bottom 836. The grabber ends at 660, below the 640 px window. The Close control runs from 636 to 680, mostly below the window. A fresh sheet at 390×640 rests at top 412 and bottom 632. Escape still closed the stuck sheet. A pointer user cannot reach the grabber or Close.
  Evidence: Chromium gallery. Settled top 616. After the height change, top stayed 616 and the grabber bottom was 660. The same sheet opened already at height 640 rested at 412. A width-only change from 390 to 430 updated the sheet width to 414. A rotate to 844×390 reseated the sheet, because the old top 616 was then below the new window height. Dialog resize from 1280×800 to 1100×700 recentred the dialog. The resize handler updates the spring only when the sheet is already within 2 px of the new rest, or when the spring value is below the new window height.
  Fix: On resize, set a settled or opening sheet to the rest position for the new window. Keep a drag in progress on the pointer.
  Verify: Open a medium sheet at 390×844, resize to 390×640, and assert the sheet top matches a sheet opened at 390×640. Assert the grabber and Close stay inside the window.

### Assignment checks that held

- Interrupted close: sheet and dialog closed after Escape during the open spring. After the overlay left, no Base UI inert node remained. The next control opened. Focus returned to the trigger on the existing dialog Escape test.
- Pointer capture: grabber pointerdown took capture. Pointerup released it. Header drag still expanded the sheet. Grabber click still expanded the sheet.
- Overlay state grid on this head: 29 `ui-glass.spec.ts` tests passed, including interrupt, sheet drag, large sheet, safe area, resize across the phone limits, and long-sheet scroll.
- The same new tests on parent gallery `dcdc972`: interrupt with normal motion failed because the Models sheet stayed mounted. The sheet rest assertion received 675.98 against a limit of 620. Resize across the phone limits received dialog width 38067.45 against a limit of 500. Reduce Motion interrupt, swipe dismiss, mid-animation close, and long-sheet scroll still passed on the parent.
- Public props: `menu-glass.tsx` is unchanged. `DialogGlassContent` and `PopoverGlassContent` keep `sheet` and `size`. The shell still uses `MenuGlass`, `MenuGlassTrigger`, `MenuGlassContent` and `MenuGlassItem`.
- Flag off: production `/` first-load JavaScript is 370868 gzip bytes and 19 scripts, the same as `dcdc972`. No glass implementation name is in those scripts. Chromium did not request a glass control chunk.
- Menu popup overflow is `visible`. The gallery disabled row uses the muted colour. Phone menu top stayed at or below the safe-area inset in the new test.

### Can wait

- `bindNode` ignores a null ref, so the controller keeps the last node after close. A resize after close paints a detached node. No stuck overlay followed.
- A grabber drag that does not pass the settle midpoint returns to the medium rest. The new test drags the header by 420 px, which does expand the sheet.

### Could not verify

- Playwright WebKit, a real iPhone, Safari, or a live deploy.
- GitHub CI. The author notes say the required checks on this head passed. This review did not wait for CI.
- The full existing Playwright suite with the flag off.

### Checks run

- Production builds of `e3c6130` and the existing `dcdc972` server.
- Flag-off first-load byte count against `dcdc972`.
- Chromium probes for interrupt restore, pointer capture, grabber and header drag, height resize, width resize, rotate, and dialog resize.
- `ui-glass.spec.ts` on port 3015: 29 passed. The overlay grid on parent port 3012: 3 failed, 4 passed.

Workspace: review worktrees and servers only. The repository under review was not edited.

## Shell branch re-check — accept

Branch `cursor/glass-shell-notices-9113`. Head `414f4a13b06dc85ad53049cc3d8cfcf46fa0a0cc`. Range `6c671107c739e398636bd47b00485225f03474f5..414f4a13`. Three commits. Parent remains `dcdc972`. This head does not contain 490 `e3c6130`. PR 490 was reported above and is not re-opened here.

Decisions applied: F16 is declined. Plain toasts get no tab stop. The hidden shell `h1` is the agreed fallback for F15. Flag-off first-load growth is accepted, because the old UI goes away after release. The remaining F14 question is whether the lazy entry caused the extra bytes, and whether undoing that entry is better.

Lab: production `next build` / `next start` of this head on port 3007. Parent `dcdc972` on port 3005. Previous shell `6c67110` on port 3004. Gallery on `next dev` port 3016. Fake-provider API on port 8000. Chromium Playwright. Measured 27 Dec 2026 morning SGT.

Merge blockers: none.

### F14 first load

Flag-off `/` on this head: 20 scripts, 372019 gzip bytes at level 9, 322949 brotli bytes. Parent `dcdc972`: 19 scripts, 370868 gzip, 321966 brotli. Delta: +1151 gzip, +983 brotli, +1 script. CSS gzip stays 26585. Previous shell `6c67110`: 20 scripts, 372369 gzip, 323237 brotli. This head is 350 gzip bytes smaller than that previous shell.

The claimed +2262 gzip bytes did not match this measurement.

The lazy entry did not cause the extra script or the extra bytes. The extra script was already present at `6c67110`, before `glass-lazy-entry.ts`. First-load scripts on this head contain `GlassSeam` and `loadGlassSurface`. They no longer contain `AppShellGlass`, `AppHeaderGlass`, `ToasterGlass` or `OfflineBannerGlass`. Flag-off Chromium did not request `/glass.css`, `glass-runtime`, or a glass implementation chunk. Flag-on `/` requested `/glass.css`, `glass-runtime.js` and 10 extra scripts.

Undoing the lazy entry is not better. The previous seam already added one script and more gzip bytes, and it put the glass implementation names in the first-load scripts.

### Earlier blockers

F15 holds on the agreed fallback. Flag-on new chat: `h1.sr-only` is `display: none`. The toolbar title is a `div`, not an empty `h1`. The shell adds `h1.g-page-title` with text `Got an idea?`, clipped to 1 px. The accessibility tree has one level-one heading, named `Got an idea?`. After a send, the open chat has one level-one heading, named `Quick chat about the topic`. Flag-off `h1` stays `New chat`.

F16 stays declined. Plain toast body still has no tab stop. Hover pause still holds in `shell-glass.spec.ts`.

F17 holds. `AppShellProps` now has optional `detailsOpen` and `compareOpen`. `useGlassShell` exposes those flags and setters. Gallery probe: Open details at width 1024 hides the list. Open compare at width 900 hides the list. `chat-thread.tsx` does not pass the new props yet. Area D and Area F can set them through the shell props or through `useGlassShell` without editing the shell files.

### Design fixes checked

- Wide docked layout renders no left toolbar plate. Phone and hidden-list layouts keep the left plate. Toolbar top test passed, including the 59 px inset.
- Phone toast leave moves up by about 40 px while opacity falls to 0, then the node unmounts.
- Usage notice stacks actions when the pane is a phone or the measured width fills the pane. The degraded-notice width test passed.
- Flag-on toast queue keeps one toast. Flag-off `showToast` still appends, because the replace path runs only when `data-glass` is set.
- `shell-glass.spec.ts` on port 3016: 17 passed.

### Can wait

- Flag-on first paint still shows the current shell until the glass chunk loads.
- Header glass still ignores `centerSlot` and `paletteShortcut`.
- Toast and notice springs still write React state on every animation frame.
- Product `chat-thread.tsx` does not yet pass `compareOpen` from `compareMode`. The shell API can take that value when Area F mounts.

### Could not verify

- Playwright WebKit, a real iPhone, Safari, or a live deploy.
- VoiceOver or another screen reader. Roles and names were read from the DOM.
- GitHub CI. This branch has no pull request.
- The full existing Playwright suite with the flag off.
- The claimed +2262 gzip figure. This lab did not reproduce that number.

### Checks run

- Production build of shell `414f4a13`.
- Flag-off first-load byte count against `dcdc972`, `6c67110` and `main` `11fa763`.
- Chromium probes for flag-off requests, flag-on headings, wide left plate, and toast leave motion.
- `shell-glass.spec.ts` on port 3016: 17 passed.

Workspace: review worktrees and servers only. The repository under review was not edited.

## Shell fade commit — revise

Branch `cursor/glass-shell-notices-9113`. Head `3e6c86b1644c2a0da0fb360d7988ff4cc2c1d3f8`. Parent `414f4a13b06dc85ad53049cc3d8cfcf46fa0a0cc`. This review covers only that one commit. Later commits were not on the branch tip at review time. The earlier shell accept of `414f4a13` is not re-opened except where this commit changes the fade.

Lab: production `next build` / `next start` of this head on port 3008. Parent `414f4a13` on port 3007. Fake-provider API on port 8000. Chromium and Playwright WebKit 26.4, both headless. Measured 27 Dec 2026 morning SGT.

Merge blocker: F19.

### Must change now

F19 [Major] The new phone middle blur stays on under forced colours — `web/public/glass.css:861`, `web/public/glass.css:967`
  Trigger: Open `/?glass=1` at 390×844 with forced colours active. Scroll the chat so `.under-t` turns on.
  Contract: The assignment asks that this layer is off under forced colours. Build spec section 5: under forced colours the system removes the glass, and the band behind the toolbar is solid `Canvas`. The prototype hides `.edge.top::before` in `@media (forced-colors: active)`.
  Consequence: After scroll, Chromium and WebKit both keep `.g-edge-top::before` at `display: block` with `blur(8px)`. The new layer stays in the forced-colours look.
  Evidence: Chromium `forcedColors: "active"` matched `(forced-colors: active)`. After scroll, `::before` display was `block`, opacity `1`, filter `blur(8px)`. WebKit forced colours: display `block`, filter `blur(8px)`. The forced-colours block in `glass.css` does not hide this pseudo-element. Reduce Transparency and Increase Contrast do hide it: both set `display: none`.
  Fix: Under forced colours, hide `.g-edge-top::before`. The prototype also hides `.g-edge-blur`.
  Verify: With forced colours on a phone, scroll until `.under-t` is set, and assert `getComputedStyle(.g-edge-top, "::before").display` is `none`.

### Assignment checks that held

- Taps: `.g-edge-top` and its `::before` both compute `pointer-events: none`. After scroll, `elementFromPoint` at the middle of the fade hits the toolbar or the Open sidebar icon, not the fade. WebKit hit the toolbar.
- Flag off: no `data-glass`, no `.g-edge-top`, and Chromium did not request `/glass.css`.
- Wide screen: at 1280×800, `::before` and `.g-edge-blur` both compute `display: none`.
- Reduce Transparency: `html` has class `rt`, and `::before` computes `display: none`.
- Increase Contrast: `html` has class `ic`, and `::before` computes `display: none`.
- Phone rest: `::before` content is `""`, filter `blur(8px)`, left 54.59 px and right 62.39 px on a 390 px fade. That is 14% and 16%. After scroll, opacity is `1` and visibility is `visible` in Chromium and WebKit. The 3.5 px layer stays `blur(3.5px)`.
- The new test reads `getComputedStyle(node, "::before")` on `.g-edge-top`. Parent `414f4a13` has `::before` content `none` and filter `none`, so the assertion `content` is not `none` fails without this layer. The test checks the 8 px filter, the 3.5 px layer, the middle inset, the scrolled opacity, the wide `display: none`, and Reduce Transparency. It does not check forced colours, Increase Contrast, flag off, or taps. The test passed on this head: 1 passed.

### Frame time

The builder reported WebKit p95 frame times of 42 to 58 ms with the blur, against 48 ms without. That band crosses 48 ms. A range that sits both below and above the without value is noise, not a shown slowdown.

This lab ran 7 headless WebKit scroll passes at 390 on each variant. With the middle layer: 49, 64, 53, 64, 55, 51 and 79 ms, median 55. With that layer hidden on the same head: 45, 46, 51, 50, 46, 43 and 58 ms, median 46. Parent `414f4a13`: 54, 51, 46, 56, 48, 51 and 48 ms, median 51. The ranges overlap. The median is higher with the middle layer. That does not turn the builder's 42 to 58 ms band into a real slowdown. Build spec section 6: headless WebKit p95 varies a lot, and the number is a layer budget, not iPhone speed.

### Can wait

- The older 3.5 px `.g-edge-blur` also stays `display: block` under forced colours. Parent `414f4a13` already did that. This commit did not add that layer.

### Could not verify

- A real iPhone, Safari, or a live deploy.
- GitHub CI. This branch has no pull request.
- The builder's raw frame-time runs. Those figures were not in the store.

### Checks run

- Production build of `3e6c86b`.
- Chromium probes for flag off, phone rest and scroll, taps, wide layout, Reduce Transparency, Increase Contrast, and forced colours.
- WebKit probes for the scrolled layer, taps, forced colours, and 7 scroll p95 runs on this head with the layer, this head with the layer hidden, and the parent.
- The new fade test on port 3008: 1 passed.

Workspace: review worktrees and servers only. The repository under review was not edited.

## Shell F19 re-check — accept

Branch `cursor/glass-shell-notices-9113`. Head `ec7ab85b46856d463b976116658efca952391e10`. Parent `3e6c86b1644c2a0da0fb360d7988ff4cc2c1d3f8`. This review covers only that one commit. The verdict is for the shell core at this head. Later commits were not on the branch tip.

Lab: production `next build` / `next start` of this head on port 3009. Gallery on `next dev` port 3018. Parent fade head `3e6c86b` stayed on port 3008. Fake-provider API on port 8000. Chromium and Playwright WebKit 26.4, both headless. Measured 27 Dec 2026 morning SGT.

Merge blockers: none. F19 is fixed.

### F19

Under forced colours, both fade blur layers now compute `display: none`. Chromium and WebKit, production and gallery: after scroll, `.g-shell` has `under-t`, `(forced-colors: active)` matches, `.g-edge-top::before` is `display: none`, and `.g-edge-blur` is `display: none`. The same hide holds when forced colours is already on at load. After forced colours turns off, both layers return to `display: block` on the phone. A hit in the middle of the fade still lands on the toolbar.

The extended test reads `getComputedStyle(.g-edge-top, "::before").display` after it confirms forced colours. On this head the fade test passed in Chromium and WebKit. On parent `3e6c86b` the same Chromium test failed: expected `none`, received `block`.

### Shell core at this head

The earlier fade checks still hold in Chromium and WebKit. Flag off has no fade node. Phone rest keeps `blur(8px)` over the middle and `blur(3.5px)` full width. After scroll both layers are visible. Taps do not hit the fade. Wide 1280 hides both blur layers. Reduce Transparency and Increase Contrast hide both blur layers. Returning from 1280 to 390 restores the phone layer.

`shell-glass.spec.ts` on gallery port 3018: Chromium 18 passed, WebKit 18 passed.

### Can wait

- The fade test asserts the middle `::before` under forced colours. It does not assert `.g-edge-blur`. Both layers hid in the probes.
- Under forced colours the fade colour layer is still the translucent page fade. The prototype uses solid `Canvas` and a line under the toolbar. That gap was already present before this commit.

### Could not verify

- A real iPhone, Safari, or a live deploy.
- GitHub CI. This branch has no pull request.

### Checks run

- Production build of `ec7ab85`.
- Chromium and WebKit probes for flag off, phone rest and scroll, taps, forced colours on and off, wide layout, Reduce Transparency, and Increase Contrast.
- The fade test on production port 3009: Chromium and WebKit passed. The same test on parent port 3008 failed.
- `shell-glass.spec.ts` on gallery port 3018: Chromium 18 passed, WebKit 18 passed.

Workspace: review worktrees and servers only. The repository under review was not edited.

## PR 490 re-check — revise

Head `2145f0d5c76ed2c2a0db45ab275a08629df061fb`. Range `e3c6130502810ba96deaed0c74ac35b638a20002..2145f0d5`. One commit: phone menus, sheet height, mouse capture, grabber flick, caller `actionsRef`, and a wide long-menu clamp. The shell branch was not part of this range.

Lab: `next dev` gallery of this head on port 3019. Parent gallery `e3c61305` on port 3020. Origin `http://localhost`, with `?glass=1` and `localStorage olune.glass=1`. Chromium and Playwright WebKit 26.4. Measured 27 Dec 2026 morning SGT.

Merge blocker: F20.

### Must change now

F20 [Major] A downward header drag that should shrink a large sheet can dismiss it — `web/src/components/ui/dialog-glass.tsx:422`, same path in `popover-glass.tsx:347`
  Trigger: Open a medium sheet at 390×844. Expand it. Drag the header down 420 px in eight steps of 24 ms, then release.
  Contract: The existing overlay test shrinks a large sheet with that drag and asserts the sheet stays near the medium rest. Parent `e3c61305` keeps that rest. A swipe dismiss is a separate gesture.
  Consequence: The sheet can close. The next control is the page, not the medium sheet. WebKit mouse: 3 of 5 shrinks closed. Chromium touch: 1 of 3 closed. Chromium mouse stayed at top 616 in 3 of 3 samples. Parent Chromium and WebKit stayed at top 616 in every sample.
  Evidence: Head `onSheetPointerUp` keeps the last move velocity when pointerup comes within 90 ms. `settleSheet` then uses `spring.v + velocity * 0.16`. A 420 px drag over about 192 ms is about 2200 px/s, so the projected top crosses the close line even though the release top is near 430. Parent computes velocity from the last move to pointerup only, so a release at the last point has velocity 0 and settles by position. The grabber flick test needs the kept velocity. The same keep now applies to an ordinary shrink drag. One head WebKit run of `sheet drag, tap during open, large size, and safe area` failed in `waitSheetSettled` after the mouse shrink. A later WebKit run kept the sheet open on that mouse shrink, then failed because the touch half needs Chromium CDP. The Chromium test passed when run alone.
  Fix: Keep the last-move velocity for a flick. Settle an ordinary drag from its release position, as parent did. Keep the close line for a real dismiss swipe.
  Verify: Expand a sheet, drag the header down 420 px, and assert the sheet stays open near the medium rest, in Chromium and WebKit, with mouse and touch. Keep the fast grabber flick test.

### The three named faults

- Phone menus: parent glass height 20, rows 212, top 4, in Chromium and WebKit. Head "Open menu" glass height 212, top 400, next to the button at y 400. Long, plus, and choice menus cover their rows and stay inside the window. Chromium with a 59 px top inset: menu top 144, height 212.
- F18: head sheet at 390×844 rests at top 616. After 390×640, top 412, grabber bottom 456, Close bottom 476. A fresh sheet at 640 also rests at 412. Parent stayed at top 616, grabber bottom 660, Close bottom 680. The same head resize held in Chromium and WebKit. After that resize, mouse Close dismissed the sheet.
- Mouse capture: parent click on the Account row took pointer capture in Chromium and WebKit. Head click on Account did not. Head mouse, touch, and keyboard used the switch, the Notify label, the Notifications row, and the note field.

### Flick and `actionsRef`

- Fast grabber flick expands the sheet on this head. The new flick test passed in Chromium and WebKit. The same test failed on parent: `Make sheet smaller` was missing.
- Caller `actionsRef` closes the dialog, the menu, and the popover on this head. Parent `DialogGlass`, `MenuGlass`, and `PopoverGlass` still discard the caller ref with `void actionsRef`.

### New tests against parent

The six new tests passed on head in Chromium and WebKit: 12 passed. The same tests failed on the parent gallery: 12 failed.

- Wide long menu: parent top about −146, height about 1000.
- Fast grabber flick: `Make sheet smaller` missing.
- Phone menu glass: `waitMenuSettled` failed because height stays 20.
- Open sheet follows height: grabber bottom 660 against window 640.
- Caller `actionsRef`: parent gallery has no `Close dialog actions` button, so the test timed out on the missing control. The parent source still discards the ref.
- Mouse on a part-height sheet: parent gallery has no `Sheet notify` switch, so the test timed out on the missing control. Parent capture was measured on the Account row.

### Assignment checks that held

- Phone menu mouse, touch, and keyboard: glass covers the rows. Touch Rename and keyboard Enter on Rename close the menu. Escape closes the phone menu and the wide menu.
- Wide dialog: Tab stays inside. Escape closes it. Wide long menu at 1280 sits from y 12 to y 788.
- Sheet Escape, grabber click, Tab to Close, and touch Close work on this head.
- Flag off on head `/?glass=0`: no `data-glass`, no `/glass.css`.
- Head Chromium gallery tests except the flag-off `/` test: 33 passed in the long run, then the sheet drag test passed alone. The first Chromium sheet-drag failure did not repeat.

### Can wait

- The sheet drag test starts a Chromium CDP session for the touch half. WebKit then fails with `browserContext.newCDPSession: CDP session is only available in Chromium`. Parent `dragBy` already used CDP for touch.
- The `actionsRef` test and the mouse-sheet test need the new gallery controls, so a parent run does not isolate those two code faults.
- `keepWideOverlayOnScreen` reads `window.innerHeight`, not `viewHeight()`.

### Could not verify

- A real iPhone, Safari, or a live deploy.
- GitHub CI. This review did not wait for CI.
- The flag-off `/` test, because that test needs the app bootstrap, not only the gallery.
- A full WebKit gallery suite. One long run lost the head gallery after Chromium finished. The six new WebKit tests passed in the earlier targeted run.

### Checks run

- Source diff of `e3c61305..2145f0d5`.
- Six new tests on head gallery 3019 and parent gallery 3020, Chromium and WebKit.
- Chromium and WebKit probes for phone menus, sheet resize, mouse capture, switch, label, row, text box, Escape, flick, `actionsRef`, and large-sheet shrink.
- Head Chromium `ui-glass.spec.ts` gallery tests, then the sheet drag test alone.

Workspace: review worktrees and servers only. The repository under review was not edited.

## PR 490 F20 re-check — revise

Head `4f114372e342ca9908902ebe671722a33f307632`. Range `2145f0d5c76ed2c2a0db45ab275a08629df061fb..4f11437`. Four files: `dialog-glass.tsx`, `popover-glass.tsx`, `glass-overlay-motion.tsx`, and `ui-glass.spec.ts`. The integration branch was not part of this range.

Lab: `next dev` gallery of this head on port 3024, origin `http://localhost`, with `?glass=1` and `localStorage olune.glass=1`. Chromium and Playwright WebKit. Measured 27 Dec 2026 morning SGT.

Merge blocker: F20 remains.

### Must change now

F20 [Major] A downward header drag that should shrink a large sheet can still dismiss it — `web/src/components/ui/glass-overlay-motion.tsx:355`, used from `dialog-glass.tsx:426` and `popover-glass.tsx:351`
  Trigger: Open a medium sheet at 390×844. Expand it. Drag the header down 420 px and release while the gesture is still under 160 ms.
  Contract: The overlay shrink drag must leave the sheet open near the medium rest. A swipe dismiss is a separate gesture. The earlier F20 trigger was that 420 px shrink. Parent `e3c61305` kept the medium rest.
  Consequence: The sheet can close. The next control is the page, not the medium sheet.
  Evidence: `sheetReleaseVelocity` keeps the last-move velocity only when the whole gesture is under 160 ms, pointerup is within 90 ms of the last move, and speed is at least 600 px/s. Otherwise it returns 0 and `settleSheet` uses position. The 8×24 ms shrink now stays at medium: Chromium mouse 10 of 10, Chromium touch 10 of 10, WebKit mouse 10 of 10. A 140 ms pause at the end stayed 6 of 6 in those three modes. A slower 420 px drag stayed 6 of 6. Flick from medium still expands: Chromium 6 of 6, WebKit 6 of 6, label `Make sheet smaller`, top 10. A real downward flick still dismisses: Chromium mouse 6 of 6 in 47–51 ms, Chromium touch 6 of 6 in 84–97 ms, WebKit mouse 6 of 6 in 36–46 ms. The official tests `header drag down from large settles at medium`, `fast grabber flick expands the sheet`, and `phone sheet swipe dismisses` passed in Chromium and WebKit. Those shrink tests use eight steps of 24 ms, so they do not cover a 420 px drag under 160 ms. Chromium mouse, eight steps of 10 ms: 5 of 10 closed. The five closed gestures lasted 146–148 ms. The five that stayed lasted 162–200 ms. Chromium mouse, eight steps of 8 ms: 8 of 8 closed, gestures 144–145 ms. WebKit mouse, eight steps of 16 ms: earlier samples closed when the pointer gesture was 158 ms, and when a wall-clock drag of 199 ms closed. A later WebKit run of twelve 8×16 ms drags stayed, with gestures 161–178 ms. WebKit mouse, six steps of 12 ms: 8 of 8 closed, gestures 95–103 ms. Chromium touch CDP could not finish the 420 px drag under 160 ms, so those touch shrinks stayed. After a 420 px shrink from large, the release top is near 430. At 390×844 the close line is about 712. A kept velocity near 2800 px/s projects past that line.
  Fix: Keep last-move velocity for a real flick. Settle a 420 px shrink from its release position even when that shrink finishes in under 160 ms. Keep the close line for a real dismiss swipe.
  Verify: Expand a sheet, drag the header down 420 px in under 160 ms, and assert the sheet stays open near the medium rest, in Chromium and WebKit, with mouse and touch. Keep the pause case, the grabber flick test, and a real downward flick.

### Checks that held

- Slow 420 px shrink, pause at the end, and medium-speed 420 px drag stay at medium in Chromium mouse, Chromium touch, and WebKit mouse.
- Flick from medium still expands. A real downward flick still dismisses. The official swipe-dismiss test still passes.
- The new test repeats the 8×24 ms shrink eight times, with mouse and with Chromium touch.

### Could not verify

- A real iPhone, Safari, or a live deploy.
- GitHub CI. This review did not wait for CI.
- The popover sheet path. The same `sheetReleaseVelocity` helper is on that path. The probes used the dialog sheet.

### Checks run

- Source diff of `2145f0d5..4f11437`.
- Repeated 420 px shrinks, pause, near-threshold, medium speed, grabber flick, and downward flick on the head gallery.
- Official Chromium and WebKit runs of the three named gallery tests against that gallery.

Workspace: review worktrees and servers only. The repository under review was not edited.
