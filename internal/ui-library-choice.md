---
cursor:
  subagentId: "bc-aafbcde7-f5ae-552d-ac12-ceaac857139c"
---

# UI library choice for the Liquid Glass refactor

Keep Base UI. Upgrade `@base-ui/react` from 1.5.0 to 1.10.0. Keep the current Dialog-as-drawer, and put the prototype interruptible springs on that Dialog. Do not adopt Base UI Drawer for the phone sheet. Lazy-load menus, sheets, dialogs, and popovers on first intent or idle. Do not put a native menu on the first-load path.

The phone sheet must use Base UI Dialog with the prototype springs. Base UI Drawer swipe works in Chromium, including real touch events. Drawer still cannot match the approved prototype sheet. The empty-page 84,050 gzip JavaScript bytes were close to the real app. Base UI is 82,240 gzip bytes of today's 523,037-byte first load. Lazy loading removes 59,512 gzip bytes from first paint of the 1.10.0 build. A hybrid that puts native springs on the first-load path is 986 gzip bytes heavier than lazy Base UI, and it does not buy a better first open.

Measurements below are from production Next.js 16.2.6 builds on 2026-12-26. Scratch copies lived on local disk. The repository `zhuocun/agent` was not changed. Each timed figure is seven runs unless a table says otherwise. Gzip sizes did not vary across those runs.

## Decision

**Keep Base UI, upgrade it, lazy-load overlays, and own the sheet with the prototype springs on Base UI Dialog.**

- **Why this wins.** The shipped app already wraps Base UI. Drawer cannot catch a sheet during open, cannot use the prototype dismiss rule, and uses library snap motion. Dialog plus the prototype springs can. Lazy loading is the first-load saving that matters. A native first-load menu saves almost no extra JavaScript after that lazy split.
- **Cost.** Upgrade to 1.10.0 adds 5,915 gzip JavaScript bytes to first load. Lazy overlays then take first-load JavaScript from 528,952 to 469,440 gzip bytes. A cold first open of the chat menu adds 92 ms until idle preload finishes. After 1.5 s idle, that delay is gone.
- **Main uncertainty.** Chromium CDP touch is not iPhone Safari. Sheet catch, flick, content scroll, and long press still need a real iPhone. VoiceOver was not run.

**Goals.** Best possible web performance, and an app that looks and behaves like the approved phone design. Tablet and desktop designs will add popovers, menus, dialogs, tooltips, and a command palette.

**Non-goals.** This note does not change `zhuocun/agent`, does not restyle the shipped app, and does not choose tablet or desktop layout.

## Foundation primitive map

The foundation change should follow this map. Load is the first-load rule after the lazy split. Springs means the prototype interruptible spring, not a library animation.

| Surface | Primitive | Load | Motion |
| --- | --- | --- | --- |
| Phone model sheet, nested pages, two heights | Base UI Dialog | Lazy | Prototype springs: 7 px claim, snap, flick dismiss, catch |
| Mobile navigation sheet | Base UI Dialog | Lazy | Prototype springs for open, close, and swipe |
| Settings, auth, share, memory, activity, shortcuts, template library, model directory | Base UI Dialog | Lazy | Prototype present and dismiss springs where the design uses a sheet |
| Command palette | Base UI Dialog now. Base UI Combobox when the palette is rebuilt | Lazy | None beyond the current dialog |
| Chat header menu, message-actions menu, sidebar menus, theme menu, model and tier menus | Base UI Menu | Lazy | Prototype morph from the trigger |
| Chat-row and message long press | Base UI Context Menu | Lazy | Prototype row lift |
| Composer plus, slash commands, template picker | Base UI Popover | Lazy | Prototype present spring |
| Composer, message, and user-message tooltips | Base UI Tooltip | May stay eager | None required |
| Exclusive segmented control | Base UI Radio Group | Eager if it is on first paint | Prototype thumb spring |
| Spend-analytics range control | Base UI Toggle Group until restyle | Eager if it is on first paint | None required |
| Buttons, inputs, checkbox, switch, tabs, collapsible, scroll area, separator, progress, toggle, badge | Current Base UI wrappers | Eager | None required |
| Toasts | Current custom toast | Eager | Prototype notice motion |
| Native select | Native `<select>` | Eager | None |

Do not add Base UI Drawer, React Aria, Radix, Vaul, or a second primitive library. Do not replace the chat menu or the mobile sheet with native `popover` or `dialog` on the first-load path.

## Why the earlier 160 px mouse drag looked stuck

The first probe dragged 160 px after nested navigation, when the Base UI sheet was already large at top 23. It then sampled 400 ms after release. A snap back to that large rest looked like no movement.

A later probe sampled during the drag. From the medium rest at top 416, a 160 px mouse drag moved the sheet to top 566, with swipe movement 150 px. The sheet then dismissed. The Drawer did move. The first probe measured the wrong moment on the wrong snap.

## Sheet drag in Chromium

The Base UI slice used Drawer 1.10.0, snap points 0.55 and 1, and swipe direction down. Touch used Chrome DevTools Protocol `Input.dispatchTouchEvent` with `hasTouch`. Mouse used Playwright mouse events. The phone viewport was 440×920 around the 402×874 frame.

Base UI Drawer rest heights in this slice: medium top 416, large top 23.

| Gesture | Input | During drag | After release |
| --- | --- | --- | --- |
| Slow 160 px down from medium | Mouse | Top 566, swipe 150 px | Dismissed |
| Slow 160 px down from medium | Touch | Top 556, swipe 140 px | Snapped back to top 416 |
| Slow 240 px down from medium | Touch | Top 626, swipe 210 px | Snapped back to top 416 |
| Fast 240 px down from medium | Mouse | Top 596, swipe 180 px | Dismissed |
| Fast 240 px down from medium | Touch | Top 596, swipe 180 px | Dismissed |
| Drag 220 px up from medium | Mouse and touch | Top 212, swipe −204 px | Snapped to large, top 23 |
| Flick 90 px down, stepped touch moves | Touch | Top 484, swipe 68 px | Dismissed |
| Open, then sample for 176 ms | None | Top 416 on every 16 ms frame | Already at rest |
| Touch drag 120 px down, 80 ms after open | Touch | Top 512, swipe 96 px | Snapped back to top 416 |
| Drag down on overflowing content | Mouse | Sheet stayed at top 23. Content did not scroll | Same |
| Scroll content up | Touch | Content scrolled 150 px. Sheet stayed | Content 165 px |
| Drag content down while scrolled | Touch | Content scrolled 80 px to 0. Sheet stayed | Same |
| Drag content down at scroll top | Touch | Sheet moved to top 163, swipe 140 px | Snapped back to large |

**Catch during open.** The slice has no open animation. The first sampled frame is already at rest. A drag 80 ms after open moves a resting sheet. There is no mid-open sheet to catch.

**Content scroll.** Touch can scroll overflowing content, and a downward drag at the top of that content can take over the sheet. Mouse drag on content does nothing, because Drawer ignores mouse swipe that starts in Drawer content.

**Prototype match.** The approved prototype dismisses when `y + vy × 0.16` passes medium plus 42% of the remaining height. On this phone that line is about top 591 from a medium rest near 385. A slow 240 px prototype drag would dismiss. Base UI slow touch 240 px snapped back. Base UI mouse 160 px dismissed, while Base UI touch 160 px snapped back. Drawer snap and velocity thresholds are library rules. They are not the prototype springs.

**Native slice, same harness.** Native springs moved under mouse and touch. Touch scroll on overflowing content moved the sheet instead of scrolling the content. That slice is not a finished sheet. The prototype spring and claim logic still have to own content-versus-sheet arbitration.

**Verdict.** Base UI Drawer can move, snap, flick-dismiss, and hand touch from content to sheet. It cannot match the approved prototype sheet. The phone sheet needs the prototype springs on Base UI Dialog. Keep Dialog for focus trap, Escape, modal restore, and overlay history. Do not keep Drawer swipe.

Raw drag runs: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/ui-library-choice/results/drag-final.json`, `drag-followup.json`, and `followup-settle.json`.

## Real first-load cost

The earlier 84,050 gzip bytes compared a Base UI slice with an empty Next page. The shipped chat route already includes Base UI. First-load JavaScript here is the union of `/` chunks in the production route bundle, gzipped. The CI shell gate only sums Turbopack root main files and polyfills, so it undercounts route JavaScript. Browser first paint matched the route-bundle totals.

A scratch copy of `web/` was built four ways: installed 1.5.0, upgraded 1.10.0, 1.10.0 with lazy overlays, and a hybrid. Production `/api` rewrites still pointed at Fly, so the browser used a local proxy to a fake API. CSS first load was 26,749 gzip bytes on 1.5.0, 1.10.0, and lazy 1.10.0. Hybrid CSS was 26,815 gzip bytes.

| Build | First-load gzip JS | Chunks | Chat menu open median (min–max) | Command palette open median (min–max) |
| --- | --- | --- | --- | --- |
| Current 1.5.0, overlays eager | 523,037 B | 18 | 77 ms (63–122) | 22 ms (16–55) |
| Upgrade 1.10.0, overlays eager | 528,952 B | 17 | 69 ms (59–86) | 23 ms (20–58) |
| 1.10.0, overlays lazy | 469,440 B | 20 | Cold 161 ms (136–180). Idle 59 ms (50–96) | Cold 52 ms (30–108). Idle 22 ms (20–23) |
| Hybrid: native first-load menu and sheet, lazy Base UI for the rest | 470,426 B | 20 | Cold 58 ms (40–71) | Not the hybrid path |

**What Base UI costs today.** Source maps on a 1.5.0 maps build attributed 76,915 gzip bytes to `@base-ui/react` and 5,325 gzip bytes to `@base-ui/utils`, total 82,240. That is close to the empty-page 84,050. Maps rebuilds changed the 1.5.0 gzip total from 523,037 to 523,728, so comparisons use the no-maps builds. Next was 148,152 gzip bytes. App source was 126,845.

**Upgrade.** 1.10.0 adds 5,915 gzip JavaScript bytes. Chat-menu open median moved from 77 ms to 69 ms. Palette median moved from 22 ms to 23 ms.

**Lazy overlays.** Menus, sheets, dialogs, and popovers load on first pointer, key, or focus, or on idle. First-paint JavaScript fell by 59,512 gzip bytes against eager 1.10.0. Button, tooltip, toggle, and other Base UI primitives that first paint still needs remain in that 469,440. Cold chat-menu open is 92 ms slower than eager 1.10.0. Cold palette open is 29 ms slower. After 1.5 s idle, menu median is 59 ms and palette median is 22 ms. Idle preload removes the first-open delay.

Waiting for the chat menu before summing scripts pulls idle chunks into the total. First-paint measurement must stop at first paint.

Raw cost runs: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/ui-library-choice/web-cost/results/`.

## Hybrid comparison

The hybrid kept lazy Base UI for settings, dialogs, and later overlays. It put a native menu on the chat header and a native dialog plus springs on the mobile navigation sheet.

| Measure | Lazy Base UI | Hybrid |
| --- | --- | --- |
| First-paint gzip JS | 469,440 B | 470,426 B |
| First-paint gzip CSS | 26,749 B | 26,815 B |
| Cold chat-menu open median | 161 ms | 58 ms |
| Chat-menu keyboard | Base UI Menu, already passing in the earlier slice | After a hand fix: focus on Temporary chat, ArrowDown to Copy conversation, Escape returns to Chat menu |

Hybrid first paint is 986 gzip bytes heavier than lazy Base UI, because the native menu and spring code stay on first load while lazy Base UI overlays do not. Hybrid cold menu open is faster because that menu is already on the page. Lazy Base UI matches that open time after idle preload.

**Keyboard focus.** The earlier native slice left focus on the trigger button. ArrowDown did not move. A hand fix focuses the first item, moves with arrows, and restores the trigger on Escape. On the native slice that fix added 148 gzip JavaScript bytes, from 149,789 to 149,937. The hybrid menu used the same pattern and passed with six items after a conversation existed.

**Double-open.** The earlier probe reported two menus after one 650 ms mouse hold. A recount that ignores a closed `popover` shows one visible context menu. The closed chat menu stays in the document with `role=menu`, so a raw count of 2 was a measurement error. One long press still opens one context menu when both a 500 ms timer and `contextmenu` call the same state setter. No extra JavaScript is required to stop a double open that did not happen. A real iPhone long press still needs a device check, because iOS can fire `contextmenu` on hold.

**Fix cost.** Keyboard behaviour is the real native gap. Closing it is a small script, 148 gzip bytes on the slice, plus ongoing ownership of typeahead, inert background, and restore. Lazy Base UI already has that behaviour. Hybrid does not win first load, and it spends the keyboard work Base UI already paid for.

## Earlier empty-page slice comparison

The first comparison still ranks libraries on one hard slice. The empty Next baseline first load was 145,813 gzip JavaScript bytes and 4,642 gzip CSS bytes. CSS was identical on every slice. Seven runs. Gzip spread was 0 bytes. Interaction latency used Chromium 4× CPU slowdown. Viewport 402×874.

| Slice | Added gzip JS | Hydration median (min–max) | Menu open median (min–max) | Sheet open median (min–max) | Segment median (min–max) | Chrome renders during stream |
| --- | --- | --- | --- | --- | --- | --- |
| Native + springs | 3,976 B | 88 ms (84–109) | 116 ms (102–132) | 80 ms (65–82) | 104 ms (94–114) | 1 → 1 |
| Radix + Vaul | 52,528 B | 105 ms (98–113) | 189 ms (184–222) | 108 ms (95–117) | 449 ms (440–461) | 2 → 2 |
| React Aria | 57,396 B | 126 ms (115–131) | 214 ms (193–223) | 139 ms (128–153) | 106 ms (99–119) | 2 → 2 |
| Base UI | 84,050 B | 129 ms (124–138) | 223 ms (208–273) | 111 ms (107–125) | 100 ms (90–105) | 2 → 2 |

Native still wins that empty-page table. The real app already ships Base UI, so the empty-page 84 KB is not a reason to rewrite the tree. Lazy loading is the way to take overlay JavaScript off first paint without a second accessibility layer.

Streaming the answer re-rendered the isolated stream pane about 110 times and did not re-render the slice chrome or composer after the first paint. That isolation is application structure, not a library feature.

Raw slice runs: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/ui-library-choice/results/measure.json`.

## Current stack

The web app uses Next 16.2.6, React 19.2.4, Tailwind 4, `@base-ui/react` 1.5.0, shadcn `base-nova` wrappers, lucide-react, and streamdown. Eighteen files under `web/src/components/` import Base UI. The current drawer wrapper is a Base UI Dialog with custom swipe dismiss, not Base UI Drawer. The command palette is a Base UI Dialog.

The approved prototype is vanilla HTML and JavaScript. It uses interruptible springs, a 7 px drag claim, a two-height sheet, nested pages inside one sheet, a menu that grows out of its button, long-press row lift, a radiogroup segmented control, and one glass material. Reduce Motion jumps springs to their end.

## Options considered

Four options were built as the same hard slice: a draggable two-height sheet with nested pages, a menu that grows out of its button, a long-press context menu, a segmented control, and the glass composer. Other options were rejected from current docs, release history, and issue trackers.

| Option | Verdict | Reason |
| --- | --- | --- |
| Keep Base UI, upgrade to 1.10.0, Dialog plus own springs, lazy overlays | Recommended | Already in the tree. Drawer cannot match the prototype sheet. Lazy overlays cut 59,512 gzip bytes from first paint. MIT. React 17+. Unstyled, Tailwind-compatible. |
| React Aria Components 1.23.0 | Strongest full-library alternative | Sheet, Menu, ComboBox, ToggleButtonGroup, Apache-2.0, strong accessibility and RTL. Sheet mouse drag is rejected by maintainers. Open short-sheet dismiss issue. Portal and snap needed extra work inside the phone frame. |
| Native dialog, popover, and hand springs | Strongest rejected option | Smallest empty-page JavaScript and fastest sheet open. Keyboard focus needed a hand fix. After lazy Base UI, a native first-load path saves no JavaScript. Tablet overlays would still need a full accessibility layer. |
| Radix 1.10.0 plus Vaul 1.1.2 | Rejected | Vaul README says the repo is unmaintained. Last publish 2024-12-14. Probe did not move focus into the Vaul sheet. Segment click median 449 ms. |
| Ariakit 0.4.46 | Rejected | Dialog, Menu, Popover, Combobox exist. No snap-point sheet. Would still need custom sheet physics. |
| Ready-made iOS or Liquid Glass kits | Rejected | Third-party visual systems, often WebGL or SVG, not the approved token, material, and motion rules. |
| Native APIs alone | Rejected | `dialog` and `popover` are Baseline. Anchor positioning became Baseline newly available in December 2026, with about 87.95% global usage on caniuse. These APIs do not supply menu keyboard behaviour, long press, or interruptible sheet springs. |
| Motion 15.0.3 | Optional, not required | MIT springs and drag. The prototype spring is already small. Adding Motion would add JavaScript the design does not need. |
| Base UI Drawer snap points | Rejected for the phone sheet | Swipe, snap, flick, and touch content handoff work in Chromium. Open has no interruptible animation. Slow touch dismiss does not match the prototype. Motion is library snap, not the prototype springs. |

Base UI 1.10.0 was published 2026-12-18, MIT, about 36.1 million weekly npm downloads. React Aria Components 1.23.0 was published 2026-12-02, Apache-2.0, about 8.1 million weekly downloads. Radix `radix-ui` 1.10.0 is MIT. Ariakit `@ariakit/react` 0.4.46 is MIT and was updated 2026-12-26.

React Aria issue 10749 is open: mouse drag does not move Sheet. Maintainers treat the handle as decorative and swipe as a scroll gesture. Issue 10854 is open: a short sheet can refuse a slow-drag dismiss because the close threshold is half the viewport.

## Prototype comparison

The same slice was captured in Chromium and WebKit, light and dark. The approved prototype remains the visual authority. Slice sheets use a short Model page, so they cannot match the prototype's full model list. Glass in the slices is the Safari-style fallback without SVG refraction.

**Sheets.** After snap CSS and viewport layout were applied, Base UI, Aria, and Vaul opened a medium sheet at about 55% of the phone. Native opened a similar medium sheet with the hand spring. Aria Sheet is built for the visual viewport. Inside the 402×874 phone the overlay had to be constrained, and the medium snap was applied by scrolling after open. Without that extra scroll, Aria opened full height.

**Menus.** After the grow animation, Base UI, Aria, native, and Radix menus reached 258×168 with the three labels visible. The morph is the prototype spring, not a library animation. Library positioners otherwise placed the menu at the button edge.

**Glass composer.** All four slices used the same composer markup and glass CSS. Composer look did not distinguish the libraries.

**Dark and WebKit.** Dark sheets stayed translucent, so list text showed through. That is the shared glass CSS, not a library difference. WebKit rendered the same structure as Chromium.

Screenshots and scripts are in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/ui-library-choice/`.

## Accessibility, platform fit, maintenance

Behaviour probes ran in Chromium and WebKit. VoiceOver and TalkBack were not run.

| Check | Base UI | React Aria | Native + springs | Radix + Vaul |
| --- | --- | --- | --- | --- |
| Sheet role | `dialog` | Sheet node is a `div`. Dialog is inside | `dialog` | `dialog` |
| Focus moved into sheet | Yes | Yes | Yes | No in this probe |
| Escape closed sheet | Yes | Chromium yes. WebKit no | Yes | Yes |
| Nested page | Yes | Yes | Yes | Yes |
| Menu role and ArrowDown | Yes | Inner menu yes | Role present. Focus stayed on the trigger until the hand fix | Yes |
| Mouse long press 650 ms | No menu | No menu | One visible context menu. A raw count of 2 included a closed popover | No menu |
| Reduce Motion menu visible at 80 ms | Yes | Yes | Yes | Yes |
| `dir=rtl` | Set | Set | Set | Set |
| Composer typing | Yes | Yes | Yes | Yes |

Base UI Context Menu long press is a touch path. A mouse hold is not that path.

RTL set `document.dir` to `rtl`, but the slice menu button stayed on the physical right because it was positioned with `right: 16px`. That is a slice layout bug, not a library RTL failure. React Aria documents start/end mirroring. Base UI menus follow direction when positioned with logical sides.

React 19 and Next App Router: every slice was a client page. Base UI, React Aria, Radix, and Vaul all hydrated under React 19.2.4. Server Components can render the static shell. Overlays stay client components, which is already how the shipped wrappers work.

Tailwind 4: all four options are unstyled or styleable with classes. No option required a Tailwind plugin.

Licences: Base UI MIT, React Aria Apache-2.0, Radix MIT, Vaul MIT, Ariakit MIT, Motion MIT.

Maintenance: Base UI published 1.10.0 on 2026-12-18. React Aria published 1.23.0 on 2026-12-02. Vaul's README says the repository is unmaintained.

## Migration cost from the current components

Keeping Base UI is the smallest migration.

- **Upgrade 1.5.0 to 1.10.0** and restyle the existing Dialog, Menu, Popover, Tooltip, and Toggle Group wrappers to the Liquid Glass tokens. The wrappers already sit on Base UI.
- **Keep the Dialog drawer.** Attach the prototype springs, 7 px claim, two-height snap, flick dismiss, catch, and content-versus-sheet arbitration. Keep nested pages as content inside one dialog. Do not switch this wrapper to Base UI Drawer.
- **Lazy-load** Dialog, drawer, Menu, Popover, and the command palette on first intent or idle. Keep Button, Tooltip, and other first-paint primitives eager.
- **Keep custom springs** for catch-up, menu morph, and swipe back.
- **Add Context Menu** for chat-row long press, Radio Group or the current Toggle Group for exclusive segments, and Combobox when the command palette is rebuilt.
- **Do not switch to React Aria or Radix.** That would rewrite the eighteen Base UI import sites, the overlay history helpers, and the command palette, then still require custom glass and springs.
- **Do not put native menus or sheets on first load.** After lazy Base UI, that hybrid does not reduce first-paint JavaScript.

A native rewrite would delete those wrappers and reimplement focus, inert background, menu typeahead, and modal restore. That cost is larger than any remaining JavaScript saving after the lazy split.

## What would change this recommendation

- **A real iPhone Safari check shows Dialog plus the prototype springs cannot snap, catch, dismiss, or scroll content** in the way the prototype does. Then the sheet physics need another pass. That failure would not by itself restore Base UI Drawer, unless Drawer on that device matches the prototype and Dialog springs do not.
- **A bundle budget cannot absorb the remaining eager Base UI** after overlays are lazy, and a later production measurement shows first-paint Base UI is the cause. Native plus a small in-house accessibility layer would then need a new comparison. The hybrid measured here did not produce that saving.
- **React Aria fixes Sheet mouse drag and short-sheet dismiss, and an accessibility audit fails Base UI** on the rebuilt sheets or the command palette. React Aria would then be the stronger primitive set, at the cost of rewriting the current wrappers.
- **Tablet and desktop design requires interactions Base UI 1.10.0 does not have.** Recheck Combobox, Menu, Popover, Tooltip, and Dialog against that spec before adding a second library.

## How the strongest rejected option would beat this

Native dialog, popover, and the prototype springs would beat Base UI if the product can own accessibility and if first paint still carried eager overlay JavaScript. In the empty-page harness native added 3,976 gzip JavaScript bytes against Base UI's 84,050, hydrated in a median 88 ms against 129 ms, and opened the sheet in a median 80 ms against 111 ms under 4× CPU slowdown. After the real-app lazy split, that JavaScript advantage is gone. Native would still have to own keyboard menus, long press, and later desktop overlays.

## What still needs a real iPhone

These items are unverified on a physical iPhone. Chromium CDP touch and desktop WebKit are not a substitute.

- Safari sheet drag, snap, flick dismiss, catch during open, and content scroll, with the Dialog plus springs implementation.
- Safari long press for Context Menu, including whether `contextmenu` and a timer can fight.
- VoiceOver on the sheet, menus, and command palette.
- Physical blur, refraction, Reduce Transparency, and Increase Contrast cost.
- Touch long press on the current Base UI Context Menu path.

## What was not tested

- Real iPhone Safari, listed above.
- TalkBack.
- 4× CPU slowdown in WebKit. CDP throttling is Chromium-only.
- Anchor-positioned menus in browsers that still lack full anchor support.
- The approved prototype's SVG refraction.
- Command palette, tooltip, and desktop popover slices against a finished tablet or desktop spec. Those designs are still in progress.
- Hybrid command-palette open delay. The hybrid kept the lazy Base UI palette.

## How to rerun

Copy `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/ui-library-choice/` to a local disk, then follow `README.md` in that folder. Do not install `node_modules` on the Project store.

```bash
pnpm install
pnpm exec playwright install chromium webkit
pnpm build
pnpm start
node scripts/capture.mjs
node scripts/behavior.mjs
node scripts/measure.mjs
node scripts/drag-final.mjs
node scripts/followup-settle.mjs
```

Compare `results/measure.json`, `results/behavior.json`, `results/drag-final.json`, and `web-cost/results/` with the tables in this note. Gzip totals should match unless dependency versions change. Timing medians will move with machine load. The ranking is the claim to recheck.
