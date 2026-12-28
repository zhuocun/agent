---
cursor:
  subagentId: "bc-19114282-de45-5e39-a848-5603df31cc1f"
---

# Glass integration visual review

**Verdict: revise** `cursor/glass-integration-9113` at `24a422f4484553555b958e4d579070b887548a1f`.

Read-only fidelity check against the approved prototype and `build-spec.md`. This pass checks only the six faults from `cd2859d8`, plus nearby surfaces the seven new commits touch. Search on/off differences stay ignored. Area contents that still show the current screens stay out of scope. Shell core at `ec7ab85b` stays accepted.

## Head

Seven commits sit on `cd2859d8`: `cd01c17`, `fcfe1bd`, `c6b9c01`, `a2d4db3`, `b3244cc`, `0b96d5d`, `24a422f`.

The diff touches `glass.css`, `gallery.tsx`, `app-header-glass.tsx`, `app-header.tsx`, `app-shell-glass.tsx`, `chat-thread.tsx`, and `shell-glass.spec.ts`.

Build ran with the fake provider from `AGENTS.md`. Prototype: `docs/web-redesign/index.html?bare`. Widths 390, 820, 1280. Light and dark. Reduce Motion. Chromium 148 and WebKit 26.4.

## The six earlier faults

### 1. Phone Chats title — fixed

Prototype `h1.t-lt` on the Chats screen (`scene("list")`): **34px / 41px / 700**, x=20, y=66.

Build `.g-chats-title`: **34px / 41px / 700**, letter-spacing 0.136px, padding 8px 20px 6px. Same on Chromium and WebKit, light, dark, and Reduce Motion.

The title sits at y=0 because this Chats screen still has no prototype toolbar. The list under the title is still the current sidebar. Both stay area A.

Evidence: `recheck-proto-390-list.png`, `recheck-chromium-390-light-chats.png`, `recheck-webkit-390-light-chats.png`, `recheck-chromium-390-dark-chats.png`.

### 2. Phone Chats stack spring — fixed

Inbound travel on Chromium light: x from about **-116** to about **-2.5**, 21 unique positions. Outbound returns toward **-116**, then the screen unmounts. WebKit shows the same travel in coarser steps.

Halfway interrupt at about 180 ms: mid x about **-29.6**, `translateX(-7.6%)`. Escape then continues the close to about **-116**. 21 unique positions. Screen gone. Focus returns to Open sidebar.

Reduce Motion inbound stays at x=0. That matches the Reduce Motion rule.

### 3. Wide list hide and show — fixed

Hide and show keep width **264** at 820 and **280** at 1280 on every sampled frame. Only `translateX` changes. Chromium and WebKit.

Hide ends `visibility: hidden`, translate about **-276** at 820 and **-292** at 1280. Show returns to x=8. Mid-hide width stays 264 or 280. Reduce Motion jumps the transform and keeps width 280.

Evidence: `recheck-chromium-1280-list-hidden.png`.

### 4. Phone entry to Compare — fixed

On a 390 glass session, Chat menu lists **Temporary chat** and **Compare Models**. Compare Models opens the Compare screen. Back to chat closes it and restores Open sidebar. Chromium and WebKit, light and dark.

Flag off at 390, Chat menu still lists only **Temporary chat**. Ctrl+K still lists Compare models.

### 5. Phone Compare bar — fixed

Prototype: Back to chat **44×44** at (16, 10). Title **Compare** in the 44 px toolbar.

Build: Back to chat **44×44** at (16, 10). Title **Compare** in the glass toolbar at (74, 10), 44 high. Search and Open sidebar stay hidden. Screen **390×790** at y=54. Chromium and WebKit, light and dark.

Build toolbar title is **17/21/600**. That matches the accepted glass toolbar. Prototype toolbar title is 16/400. The earlier Back text pill is gone.

Evidence: `follow-proto-chromium-390-light-compare.png`, `recheck-chromium-390-light-compare.png`, `recheck-webkit-390-light-compare.png`, `recheck-chromium-390-dark-compare.png`.

### 6. Phone details sheet geometry — fixed, dismiss is not

Live details still never open: `ResearchArea` returns null. Places open from the glass gallery probe.

Prototype phone Sources: sheet **374×524** at (8, 312), radius about **36**.

Build gallery sheet: **374×523** at (8, 313), radius **36**. Close is 44×44, named Close. 820 floats a 340 panel. 1280 docks a 340 panel. Chromium and WebKit.

WebKit screenshots leave out the blur, so gallery content shows through the sheet. Spec section 8 already records that Linux WebKit limit.

Evidence: `follow-proto-chromium-390-details.png`, `recheck-chromium-gallery-details-390.png`, `recheck-webkit-gallery-details-390.png`.

## Blockers

### 1. Phone details sheet does not dismiss

On the gallery probe at 390, Chromium and WebKit:

- Escape slides the sheet to y=**874**. The dialog stays mounted, `data-open`, `aria-modal="true"`.
- Close does the same. Focus stays on Close.
- Browser Back does the same. Address stays `/glass-gallery?glass=1`.
- After each of those, `main` stays `aria-hidden="true"`. Open details drops out of the accessibility tree. A mouse press on Open details does not reopen the sheet.
- Focus after Escape stays on Expand sheet.

The gallery looks closed. The modal layer is still open, so the page behind it stays blocked.

Cause in this pass: the sheet close path calls only `onDetailsOpenChange`. The gallery opens details through the shell setter, which also sets the shell's own open flag. Close never clears that flag, so the controlled sheet stays open at the off-screen rest position.

Spec section 5: Esc closes only the top layer. Focus returns to the button that opened the dialog. Spec section 7: Back closes the top sheet.

Evidence: `recheck-chromium-details-after-close.png`, `recheck-chromium-details-after-esc-mouse.png`. Measures: `/tmp/glass-review/data/nearby2-24a422f.json`.

Live chat still cannot open details, so this close path was measured on the gallery probe, the same place used for the sheet geometry.

### 2. Phone Compare covers the composer

Prototype phone Compare keeps the composer at the bottom: **358×52** at (16, 778), placeholder Message Glassbell. Empty copy: "Send a message below."

Build phone Compare screen is `position: fixed` from y=54 to the bottom, z-index 31. The chat composer stays in the tree at y=**724**, height 44. Send stays 44×44 at (322, 768). `elementFromPoint` on both hits the Compare pane. A pointer press on the field or Send times out. Chromium and WebKit.

Tab can still focus the covered field. Typing `Hidden compare prompt` and pressing Enter sends. The answer appears. The composer stays invisible after the send. A phone reader has no visible field and no pointer path to Send.

Wide glass Compare at 1280 still shows the composer. That path is fine.

The Compare columns are still the current view. That content stays out of scope. The missing visible composer is the phone Compare place, which this pass opened.

Evidence: `recheck-chromium-390-light-compare.png`, `recheck-chromium-compare-typed.png`, `recheck-chromium-1280-compare.png`.

### 3. Escape from phone Compare does not return focus

Escape closes the Compare screen. Focus then lands on the welcome text, not on Chat menu. Chromium and WebKit.

Spec section 5: focus returns to the button that opened the layer. Chats Escape already returns focus to Open sidebar.

## Nearby checks that are not blockers

- Phone Compare exposes one level-one heading named Compare. The chat `h1` is `display: none` under the glass flag.
- Flag-off phone Chat menu stays Temporary chat only.
- Wide list Reduce Motion still jumps transform and keeps width.
- Dark `--grp` stays the earlier finding: prototype token `#000`, build token `#000`.

## What this pass did not reopen

Unchanged results from `cd2859d8` stay: Open sidebar geometry, list widths, wide Compare chrome, follow-up send, composer dock, brand mark, flag-off against `main` `91644aa`. Current sidebar, welcome, composer, and Compare columns stay area contents.

## Evidence files

Store copies: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/glass-integration-visual-review/`.

Raw measures: `/tmp/glass-review/data/recheck-24a422f.json`, `nearby-24a422f.json`, `nearby2-24a422f.json`.
