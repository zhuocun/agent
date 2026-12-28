---
cursor:
  subagentId: "bc-c2aa110d-ea8c-5c41-abef-f6648c81cc48"
---

# Olune iPhone prototype: independent design review

**Verdict: revise.** The structure (Chats, Chat, Compare; one composer; sheets for settings) is sound and does not need a redo. Four things block acceptance: toolbar buttons that disappear, glass that does not read as glass, chat text showing through the title, and typed work that is silently lost.

Reviewed: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/ios-redesign/index.html`, sha256 `ee2b7ac2…4e32`. Line numbers refer to that version. I drove it in Chromium at 375, 402 and 440 pt, light and dark, with a mouse in the desktop frame and with touch emulation at 402 × 874. Apple's guidance was read at the source on 26 December 2026.

## Must fix

### 1. Dismissing a top-right menu leaves an empty white pill
- **Screens:** Chats and Chat, all widths. Reproduced with mouse and touch.
- **What happens:** Open Filter, More or Chat options, then tap outside. The pill stays but its buttons are invisible (opacity 0, still so after 2.5 s). They return only when something else forces a layout, such as scrolling the list. The same empty pill sits behind the Share sheet when it is opened from the menu.
- **Cause:** line 951. `Menu.close` runs `layout()` while `plate.hide` is still true. `fin` then calls only `plate.paint()`, which does not restore the button layer.
- **Fix:** in `fin`, use `m.plate.hide=false;layout()`. I tested this on a copy: opacity returns to 1. Add a flow test that opens each plate menu, dismisses it by tapping outside, and asserts that the buttons are visible.
- **Confidence:** certain.

### 2. The glass looks like white pills in light mode and grey pills in dark mode
- **Screens:** every toolbar, the composer, the search capsule. See `01-new-chat.png`, `03-long-answer.png`, `13-chats.png`.
- **What happens:** This misses the central request. With a table directly behind the composer, the inside of the light glass varies only from 244 to 255 (standard deviation 2.6). At 3× I could not tell refraction on from refraction off.
- **Cause:** three layers of near-white are stacked.
  - The scroll edge paints 94 to 100% page colour at the top and up to 100% at the bottom, so the glass has almost nothing to refract (lines 123 and 124).
  - `contrast(.62) brightness(1.24)` flattens what is left (line 25; dark, line 45).
  - A 58% white tint covers it (line 26; dark, line 46).
  - Separately, the compose button is 94% opaque (line 159). Apple's session 219 shows a solid fill as the wrong way to tint because it "breaks the visual character of Liquid Glass".
- **Fix:** let the blur protect legibility, not paint. These starting values made the content visibly pass through in both modes:
  - top edge colour 82% → 66% at 78% of its height → 0; bottom edge 0 → 35% → 55%
  - light: tint .30, `contrast(.72) brightness(1.12)`; dark: tint .34, `contrast(.8) brightness(.85)`
  - saturation 2, fallback blur 5 px
  - tinted button: about 75%, then check its icon contrast

  With those values, the light composer over the same table ranged from 218 to 249, and the placeholder computes to about 4.8:1 at the darkest sample. Rerun the full contrast check and judge the Safari fallback separately, since that is what an iPhone shows.
- **Confidence:** certain about the problem and its cause; high on the direction; the values need tuning.

### 3. Chat text shows through the navigation title
- **Screens:** any scrolled chat. Clearly visible in the designer's own `03-long-answer.png`.
- **What happens:** Pale but sharp lines of the answer run behind the title and project name, so two texts overlap. Session 219 says the effect exists so that floating titles "always remain clear".
- **Cause:** line 121. The blur mask starts fading at 55% of a 136 pt band, about y = 75. The title occupies y = 62 to 106.
- **Fix:** `mask-image:linear-gradient(#000 80%,transparent)` (and the `-webkit-` version), with a 7 px blur. Fix this before lightening the edge colour in item 2, or the ghosting gets worse.
- **Confidence:** certain.

### 4. Typed work is lost without warning
- **Custom Instructions:** type, tap Back, and the text is gone with no prompt. The same sheet mechanism discards a new fact, template or key, including by an outside tap (lines 1004 and 1015). Apple's Sheets page asks for a confirmation when unsaved changes would be lost.
- **New chat:** type a draft, tap Back, then tap Compose. The composer is empty, and the draft has no row in the list, so it cannot be reached.
- **Attachments:** leave a chat and return. The text is kept but the files are gone (`loadDraft`, line 1267; `openCompare`, line 1484).
- **Fix:** give form pages a `dirty()` check used by Back, Close, swipe and outside tap, showing "Discard Changes?" anchored to the button. Use one stable draft key for an unsent new chat (line 1239). Store `{text, attachments}` for each draft. Show "Draft" in the row's second line.
- **Confidence:** certain; each case reproduced except swipe, which I read in the code.

## Should fix

### 5. "For the Next Message" stays on for every message
- **Screen:** Model sheet, line 1297; `send`, line 1419.
- **What happens:** Web Search and Deep Research are still on after sending. The next casual follow-up starts another paid research plan. "Regenerate With › Pro" also changes the model for all later messages (line 1482).
- **Fix:** reset `web`, `deep` and `json` after a send, or rename the group "Tools" and show a removable chip in the composer. Prefer the reset for Deep Research. Let Regenerate With apply to that answer only.
- **Confidence:** certain.

### 6. Web Search and Deep Research are buried
- **Screen:** Model sheet at 375 and 402 pt.
- **What happens:** Both switches are below the fold of the half-height sheet. Turning on search takes four actions: open Model, expand or scroll, switch, close. Nothing on screen suggests they are there.
- **Fix:** put both in the composer's plus menu as checkmark items, which makes it two taps. Leave the Model sheet for model, reasoning and provider. This also helps the plus menu, where two of the three main items are disabled with the default provider.
- **Confidence:** high.

### 7. Command list is hard to read over content
- **Screen:** Commands at 375 pt. The large "Got an idea, 林悦?" heading is legible behind `/summarize` and `/explain`.
- **Cause:** the composer keeps the thin glass (2.6 px blur) when it grows to a panel. Session 219 says larger glass becomes thicker with softer scattering.
- **Fix:** add `thick` to the dock when it is taller than about 120 pt, and fade out the greeting as the suggestions already do.
- **Confidence:** certain. The contrast check cannot catch this, because it measures colour ratio and not clutter.

### 8. The Model sheet does not help anyone choose
- **What happens:** Fast and Smart show the same model and the same price, so they look identical. The descriptions exist in the data (lines 707 to 710) but only Auto shows its own. "$0.14 in, $0.28 out per million tokens" is the most prominent detail. In light mode the grey cells on grey glass (about 221 on 239) look muddy, then turn white when the sheet expands.
- **Fix:** show the one-line description under each name; move price to Models and Data Policies or to the selected row. When two tiers use the same model, say so. Make half-height cells lighter than the sheet, for example `rgba(255,255,255,.55)` in light mode (line 361).
- **Confidence:** high.

### 9. Several gestures and menus do not behave like iOS 26

| What the user meets | Apple's behaviour | Fix |
| --- | --- | --- |
| Swiping right in the middle of a chat does nothing; only a 20 pt edge works (lines 452, 1519) | Session 284: swipe back works anywhere in the content area | Attach the drag to the chat view; exclude code, tables and other horizontal scrollers |
| Scrolling a chat leaves the keyboard covering about a third of the screen | Chat apps normally dismiss it with the drag | Blur the field on a downward content drag |
| Long-pressing a chat puts the menu on top of that chat's title (line 1525) | Context Menus page: prefer a preview that clarifies the target | Lift the row, dim the rest, place the menu below or above it |
| Menu icons sit on the right (line 928) | Session 356 gives the shared order as selection indicator, icon, label, accessory | Move icons to the left; keep the right side for the submenu arrow |
| Confirmations anchored to a button include Cancel (line 926) | Session 284: inline action sheets have no Cancel button | Remove it, or keep it knowingly; the HIG text still allows it |

- **Confidence:** certain for the first three; high for icons; low priority for Cancel.

### 10. The brand mark reads as the digit zero
- **Screens:** New chat, and above all Deep Research running, where three rows begin with "0" and look like counts.
- **What happens:** The drawing is faithful to the app icon, but out of the icon it is a thin numeral. On a new chat it reads "0 Got an idea?".
- **Fix:** use a standard activity indicator for worker rows and streaming. Keep the mark for the new-chat greeting only, inside its dark icon tile, or drop it.
- **Confidence:** high that it misreads; the treatment is a matter of taste.

### 11. Continue breaks the answer in two
- **Screen:** Stopped answer › Continue (line 1466).
- **What happens:** The old half keeps "You stopped this response" and a live Continue button, and a second answer starts below with "Continuing from where it stopped". Regenerating that second part sends the first half as the question and returns an unrelated reply (line 1482).
- **Fix:** resume streaming into the same message and clear the stopped state. In `regen`, use the last preceding user message.
- **Confidence:** certain.

## Polish

- **Token count in the composer** ("17 tokens in"): meaningless to most people, and wrong for Chinese because it divides characters by four (line 1257). Remove it; warn only for a very large input.
- **"Tell me more / Give an example" under every answer:** two generic rows with no relation to the content (line 1133). The shipped app does this too, but the brief asked to reject such patterns. Show follow-ups only when they are specific.
- **A detached "…" beside every user message:** constant visual noise. Show it on the latest message only and use long press on the others, with an accessibility action.
- **Dictation has no Cancel and no live text** (line 1435). Add an X on the left and show words as they arrive.
- **Service notice wraps to two lines in a one-line pill at 402 pt.** Line 1206 reserves 150 pt for controls that need about 167. Use 170.
- **Largest text (AX3) splits words**, for example "recommendati / on". In `.ax`, put the "…" button below the bubble and use `overflow-wrap:break-word`.
- **Changing a compared model erases both answers at once** (line 1380). Keep them until the next prompt is sent.
- **Jump button covers the middle of a line while text streams.** Hide it while the keyboard is up.

## Claims in the design notes that do not hold

| Claim | Finding |
| --- | --- |
| "Every main flow and state … works", 64 of 64 | Item 1 breaks the toolbar on both main screens. No scripted flow dismisses a menu by tapping outside and checks the buttons |
| "Drafts are kept for each chat and survive errors and offline" | False for unsent new chats and for attachments (item 4) |
| Refraction is part of the visible material | The code exists, but its effect on the bars is not visible (item 2) |
| Text over glass was tested on "11 hostile backdrops" | `con.js` line 5 forces the scroll edge on above the backdrop. Toolbar and composer samples were therefore taken through mostly white or black paint. The ratios describe the current build but will not carry over once the edge is lightened |
| "Blur exists only in controls and where content passes under them" to keep text clear | The top blur fades out across the title (item 3) |
| One floating plane that follows Apple's current guidance | Placement is right: no glass in content, and none stacked in what I saw. The opaque tinted button and thin large panel depart from session 219 |

I did not rerun the 19,272 samples. I found no evidence that the reported ratios are wrong for this build.

## Not checked

- A real iPhone, Safari, or VoiceOver. The Safari look was judged from Chromium with refraction off and from the designer's `33-webkit-fallback.png`.
- WebKit flows, including whether item 1 reproduces there. The cause is plain JavaScript, so I expect it to.
- The real iOS keyboard, Chinese input composition, scrolling performance and haptics.
- San Francisco and PingFang. This machine substitutes other fonts, so fine typographic judgement is provisional.
- The walkthrough video, and Reduce Transparency, Reduce Motion and Increase Contrast beyond the code and supplied screenshots.

## Sources

[Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Scroll views](https://developer.apple.com/design/human-interface-guidelines/scroll-views), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus), [Action sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets), [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass), WWDC25 sessions [219](https://developer.apple.com/videos/play/wwdc2025/219/), [284](https://developer.apple.com/videos/play/wwdc2025/284/) and [356](https://developer.apple.com/videos/play/wwdc2025/356/).
