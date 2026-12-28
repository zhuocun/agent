---
cursor:
  subagentId: "bc-19114282-de45-5e39-a848-5603df31cc1f"
---

# Area mounts visual recheck: `ca24d914`

**Verdict: revise** `cursor/glass-area-requests-9113` at `ca24d9141ddc36c2739dfe72b190d6f33d3e6662`.

Read-only check against the prototype and the three asked fixes. Chromium 148 and WebKit 26.4. Fake provider. No push.

The restack sits on a newer `main` than `24a422f4`. Merge-base with that earlier head is `91644aa`. The three fixes are in `ca24d91`.

## Merge blocker

### Phone Compare overlaps the composer after the on-screen keyboard settles

The keyboard stand-in shortens the visual viewport from 844 to 500 and leaves the layout viewport at 844. The shell then shrinks to 500. The composer rides up.

After a 280 ms keyboard animation, Chromium and WebKit both settle here:

- Composer group top **368**. Field top **380**.
- `--dockb` **103px**. Compare pane bottom **397**.
- The top of the field is covered. `elementFromPoint` at the field top hits the Compare pane.
- Field centre and Send still take taps. Send still delivers the prompt.

One later `visualViewport` resize sets `--dockb` to **132px**. The pane then ends at **368**, level with the composer. The field top becomes hittable.

The dock measure runs on viewport resize and on composer size change. A keyboard move changes composer position and not composer size. If the last resize lands before the shell finishes shrinking, `--dockb` stays short. The app does not measure again on its own.

A shortened layout viewport of 390×500 keeps the composer clear. `--dockb` stays 132. Field and Send take taps. That path matches a keyboard that shrinks the layout viewport.

At rest, Compare stops at the composer top. Prototype phone Compare keeps Message Glassbell at the bottom.

Evidence: `ca24-chromium-compare-kb-anim.png`, `ca24-webkit-compare-kb-anim.png`, `ca24-chromium-compare-kb-repaired.png`, `ca24-chromium-compare-vp500.png`, `ca24-proto-compare.png`.

## The three asked fixes

### 1. Phone details close — pass

Gallery probe at 390. Live chat still has no details opener: `ResearchArea` returns null.

Open sheet: **374×523** at (8, 313), radius **36**. Chromium and WebKit.

Escape, Close, Back, and a downward drag each unmount the dialog. `main` is not `aria-hidden`. Open details stays in the accessibility tree. The sheet reopens. Focus returns to Open details.

Evidence: `ca24-chromium-details-open.png`, `ca24-chromium-details-closed-esc.png`, `ca24-webkit-details-closed-esc.png`.

### 2. Phone Compare and the composer — pass at rest and at AX5; fail after the keyboard

At rest, 390, light and dark:

- Compare pane **390×658** at y=54, bottom **712**.
- Composer group top **712**. `--dockb` **132px**.
- Field takes a tap. After text is present, Send takes a tap and the prompt appears.
- Prototype composer sits at (16, 778), **358×52**.

AX5 (`?text=AX5`) sets `data-glass-text` to AX5. The current composer field stays **17px**. Field and Send still take taps, and Send still works. Composer type at AX5 is area C.

The keyboard case is the blocker above.

Evidence: `ca24-chromium-compare-rest.png`, `ca24-chromium-compare-sent.png`, `ca24-chromium-compare-ax5b.png`, `ca24-chromium-390-dark-compare.png`.

### 3. Focus returns to Chat menu — pass

Escape closes phone Compare. Focus lands on Chat menu. Back to chat does the same. Chromium and WebKit.

## Restack pass since `24a422f4`

Quick look at 390, 820 and 1280, light, plus phone dark. Chromium and WebKit unless noted.

- Phone home: Open sidebar and Chat menu stay 44×44. Chat menu lists Temporary chat and Compare Models.
- Phone Chats title stays **34/41/700**.
- Wide list stays **264** at 820 and **280** at 1280. Hide keeps that width and translates away.
- Wide Compare opens on Chromium and WebKit. 1280 keeps the list. 820 hides the list and shows Open sidebar. Composer stays visible.
- Gallery details: 820 floats **340**. 1280 docks **340**.
- Flag off at 390 still shows the current header, not the glass toolbar.

No new restack blocker turned up on these screens. Current sidebar, welcome, composer, and Compare columns stay area contents.

Evidence: `ca24-chromium-390-home.png`, `ca24-chromium-390-chats.png`, `ca24-chromium-820-home.png`, `ca24-chromium-1280-home.png`, `ca24-chromium-1280-compare.png`, `ca24-webkit-1280-compare.png`, `ca24-chromium-390-flagoff-home.png`, `ca24-chromium-gallery-details-1280.png`.

## Not reopened

Live details still cannot open. That remains area D. Search on or off stays ignored. Dark `--grp` stays the earlier finding.

## Evidence

Store copies: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-mounts-recheck-visual-ca24d914/`.

Raw measures: `/tmp/glass-review/data/recheck-ca24d914.json`, `restack-ca24d914.json`.
