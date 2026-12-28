---
cursor:
  subagentId: "bc-869d4333-c19b-54ca-82d9-1ada85b6bc0c"
---

# Glassbell web design review

> The latest verdict is in [Re-check](#re-check-27-december-2026) at the end. The rest of this page is the first review.

**Verdict: revise first.** The visual design is ready. Six defects need one more edit to the prototype and spec before several people build from them. None changes the approved look.

Reviewed a fixed copy: prototype `fb28525c`, spec `29b41344`, iPhone file `ba7206be` (SHA-256 prefixes). The example prompts on the new-chat screen are out of scope. Edits made after this copy have not been reviewed.

Tested at 390, 768, 1024, 1280, 1440 and 2560 px, light and dark, with mouse, touch events and keyboard. That includes 44 states at 390, 768 and 1280. Images are in `web-design-review/`.

## Must fix before build

| # | Where | Problem and evidence | Fix |
| --- | --- | --- | --- |
| 1 | Settings and model popover: single-row cards such as Sign Out and Provider | Keyboard focus is invisible. The ring is drawn 2 px outside the row, and the card's `overflow: hidden` cuts all of it off. Image 01 | In `.cells`, use `outline-offset: -3px` and match the card's corner radius on the first and last row. The inset ring was tested and shows; the corners still need the radius |
| 2 | Long chat, 1024 to 1440 px | Tabbing to Copy answer, Helpful or Answer options leaves the focused button under the composer. At 1280 the button is at y 719–751 and the composer at 706–784. Scrolled fully to the end by hand, nothing is covered. Image 02 | Add `scroll-padding-block` to the chat scroller: header height at the top, composer height plus 24 px at the bottom. 64 px and 112 px were tested at 1280, and all four controls cleared the composer. Update it as the composer grows |
| 3 | Tablet and desktop header, text size AX1 to AX5 | The chat title touches the subtitle at AX1 and is cut off by the top of the window at AX3 and AX5. The phone header is fine. Image 04 | Apply the 23 px cap for text in controls to the wide header too, or let the header grow in height |
| 4 | Toast at 768 and 1024 px | The toast covers the chat title, and its refraction shows a mirrored copy of the title above the message. Image 03 | At 768 and up, place it below the header or just above the composer, centred on the conversation |
| 5 | Chat rows on a touch tablet | The spec (sections 1 and 4) promises an options button. The prototype has only swipe and long press, so a chat that is not open has no visible way to reach Rename, Organize or Export. Image 09 | Show the options button on every row, or correct the spec if this is intended. The button is the better choice |
| 6 | Build spec | It contradicts the prototype and leaves out values that parallel builders will invent. See the next section | Correct the spec |

### Spec corrections for item 6

**Contradictions**

| Subject | Spec | Prototype |
| --- | --- | --- |
| Focus ring | 2 px | 3 px, with a 2 px gap |
| Answer text line height, touch | 17/22 | 17/26 |
| Answer text line height, mouse | 15/22 | 15/23 |
| Settings cells, dark | `#1c1c1e` | `#2c2c2e` |
| Answer text width | Up to 680 | 640 of text; say that 680 includes 20 px of padding each side |

"The prototype wins" settles these only if the builder notices the difference.

**Missing values**

- Fill colours for hover, pressed and selected, and the look of a disabled control.
- Shadow values for each glass level.
- Stacking order for the list, details panel, composer, menu, dialog, toast and tooltip.
- Corner radius for dialogs (26 px in the prototype) and sheets.
- Toast position at each width.
- Forced colors. Neither file handles it.
- Loading states. Only "Starting your session…" exists. Opening a chat, the first load of the list, and Usage have none.

## Fix during build

| Where | Problem | Fix |
| --- | --- | --- |
| Windows forced colors, all widths | The composer, menus and code blocks lose their edges, the open chat is not marked, and page text runs behind the menu. Image 05 | Under `forced-colors: active`: `Canvas` background, 1 px `CanvasText` border, `Highlight` for selection, no backdrop filter |
| Details panel, 768 to 907 px | It floats over the right half of the composer, including the model picker and Send. Image 06 | Accept it as a temporary layer, but close it when the reader presses the composer. Or narrow the composer beside it |
| Sources list | The selected source and a hovered source have the same grey fill. Image 07 | Lighter hover. Mark the selected one with an accent bar or filled number |
| Compare after Stop | An answer stopped before its first word is an empty column with a model name and a Copy button. Image 08 | Show "Stopped" with Try Again, and hide Copy |
| Chat page headings | The only level-one heading is "Chats"; the open chat's title is not a heading | Make the chat title the `h1` and Chats an `h2` |
| Toast with an action | It disappears after 8 s and has no close button. The spec already asks for this | Build it as the spec says |

## Optional taste

- At 2560 px the conversation is a 720 px column in a very wide empty page. It reads well and is correct. A slightly wider Compare or details panel would use the space better.
- At 768 px the list takes a third of the window. Hiding it by default in portrait would give the chat more room.

## The six checks

1. **iPhone consistency: pass.** At 402 × 874, the screens with the same content differ by less than 0.4% of pixels. Other differences come from the sample text. Image 12.
2. **Tablet and desktop: pass, except items 2 to 5.** It is a real adaptation: docked list, details panel, two-column Compare, palette, menus and tooltips. Resizing kept the draft, the stream and the open panel.
3. **Flows and states: mostly complete.** Missing: the loading states and the stopped Compare column above.
4. **Readability: pass, except items 1 to 3 and forced colors.** No text or icon failure was confirmed in the glass samples. The phone's Search label, bevel version, never fell below 8.2:1 in dark or 7.3:1 in light while the list scrolled. Reduce Motion, Reduce Transparency and Increase Contrast work.
5. **Spec: not ready.** See item 6. The work plan also still says tablet and desktop are not designed, so it needs updating with the spec.
6. **Blur claim: partly right.** See below.

## Does Playwright WebKit draw the blur?

**The conclusion about cost mostly holds. The statement "draws nothing" does not.**

| Browser on Linux | Is `backdrop-filter` drawn? |
| --- | --- |
| Playwright WebKit 26.4, `page.screenshot()` | No. Blur and `invert(1)` are both missing |
| Playwright WebKit 26.4, real window | No |
| Playwright WebKit 26.4, headless, recorded with `recordVideo` | **Yes**, both. Image 10 |
| WebKitGTK 2.52.6, real window | **Yes**. The glass closely matches Chromium's bevel version. Image 11 |

To separate the costs, I streamed and scrolled the phone layout at 390 px, 7 runs each:

| p95 frame time | Headless | Real window |
| --- | --- | --- |
| As designed | 31 ms (27–59) | 18 ms |
| Same layers, blur removed | 28 ms (27–30) | 18 ms |
| No backdrop filters | 18 ms (17–20) | 18 ms |

About 10 of the 13 ms comes from having the layers and about 3 ms from the blur, which here is drawn in software. This test is lighter than the one behind the spec's 141 ms, so compare the shares, not the totals.

What to change in the spec:

- Replace "draws nothing" with "screenshots and real windows do not show it; headless frames do".
- Run the 80 ms check headless. In a real window it cannot see the filters at all.
- Keep it as a layer budget. It still says nothing about an iPhone.
- Correct "Linux WebKit draws no blur" in section 8. WebKitGTK can check the phone's glass by eye before a real iPhone is available.

## Not verified

- Real Safari on an iPhone, iPad or Mac: frame time, contrast of the glass, edge swipe, the Safari toolbar and the on-screen keyboard.
- VoiceOver, NVDA and real Windows High Contrast. Forced colors was emulated in Chromium.
- Real fingers. Touch was simulated.
- San Francisco type. The test machine used a fallback font, so line breaks will differ.
- Contrast in every state. I sampled the main screens and did not repeat the spec's full measurement.

## Re-check, 27 December 2026

**Verdict: revise first, in the spec only.** The prototype is ready and needs no change. Section 13 needs the additions below before anyone builds from it.

Checked a fixed copy: prototype `6f958ada`, spec `357470cb`, against `main` at `1a8e534`. Image 13 shows the toast, large text, row options and model sheet.

### Must change before building: section 13

| # | Gap | Why it blocks | Add to the spec |
| --- | --- | --- | --- |
| 1 | It says to merge the foundation first, but not that the new design is behind a flag. It also says to replace the stacking scale in `globals.css` and rebuild `components/ui/*` | Every merge to `main` goes live. Followed literally, users would get a half-changed app. The work plan requires a flag that is off by default, with the old look kept beside the new one | State the flag, and who owns it. Say whether new components are new files or branches inside the current ones, and give the naming rule. Old tokens, stacking values and `glass-*` stay until the final cleanup. Rename the one clashing token, `--scrim` |
| 2 | Shared code and tests have no owner: `apiClient.ts`, `types.ts`, `stream-client.ts`, `draft-session.ts`, `cost-estimate.ts`, other files in `lib/`, and all of `web/tests` | Several areas need them. "No file has two owners" is true only of the files listed | Give the shared `lib/` files and test helpers to the foundation owner. Give each area its own specs, and new files for tests with the flag on |
| 3 | Behaviour changes have no owner: tools turning off, the cost warning, follow-ups, a new question pinned to the top, and removing the example prompts | They cross `chat-thread.tsx`, which only the foundation owner may edit, and an area's own files | Name one owner for each, and have the foundation provide the state and callbacks when it splits `chat-thread.tsx` |
| 4 | Section 10 says Continue in the same answer still needs API and storage work | #483 merged it today, so it could be built twice | Move it to "Already built", and check resumed research and temporary chats against `main` |

The rest of the split works. All the files it names exist, none has two owners, and every component in `chat/`, `share/` and `status/` is covered. With these additions, the seven areas can run in parallel once the foundation has merged.

The work plan still lists the older order, phone first and then tablet and desktop. Point it to section 13 so there is one order.

### The six must-fix items

| Item | Result |
| --- | --- |
| 1. Focus rings | Fixed. I tabbed through 35 views in Chromium and WebKit; no button's ring was cut off |
| 2. Focus under the composer | Fixed in all of those views |
| 3. Large text in the header | Fixed at AX1, AX3 and AX5, at 768 and 1280 |
| 4. Toast over the title | Fixed at 768, 1024, 1280 and 2560. Lowest text contrast at 768 over a scrolling chat is 4.71:1 |
| 5. Row options on touch | Fixed. 44 px, opens the menu, hidden while selecting, icon contrast at least 3.9:1 |
| 6. Spec contradictions and gaps | Fixed. Section 13 is new, and its gaps are above |

The items for builders are also settled: forced colours, the panel closing on one tap of the composer, chosen and hovered sources, stopped Compare with Try Again, headings, the toast's close button, and the loading and failure states.

**Nothing visible broke.** The phone screens still match the iPhone file: 0 to 0.7% of pixels differ on New chat, Usage, Model and Settings.

### The three decisions

| Decision | Holds up? |
| --- | --- |
| Declined: wider columns at 2560 | **Yes.** I measured a median of 89 characters in an answer line and 73 in Compare. Wider would read worse |
| Declined: hiding the list at 768 portrait | **Yes.** With the list open, a line holds a median of 55 characters on touch and 60 with a mouse |
| Flag: focus ring on a tall model row at AX5 | **Accept.** It also happens in Chromium, so it is not a WebKit fault. The Smart row is 551 px tall in a 523 px pane, so its ring cannot fit. Its top and sides stay visible, so the reader can tell where they are |

### For builders, not blocking

On touch at 768 and up, each chat row in the prototype is its own Tab stop. Section 5 says the list is one stop. Follow section 5.

### Not verified in the re-check

- Real iPhone, iPad and Mac Safari, screen readers, real Windows contrast themes, real fingers and Apple's font, as before.
- The spec's full contrast table and frame times. I checked only the new row button and toast.
- Every state at every size. The Tab check used five views at five sizes, and ten more at 1280.
