---
cursor:
  subagentId: "bc-f192d6ff-d7d0-56ed-9e79-da75e9baea39"
---

# Olune iPhone prototype: delta review

**Verdict: revise.** The design itself is ready. Three interaction defects need small, local fixes; two of them show up as a broken screen when someone tries the prototype by touch. No visual redesign is needed.

- Reviewed file: `docs/ios-redesign/index.html`, sha256 `f0e8afbf…c10a` (confirmed), on a copy. Line numbers below refer to it.
- Method: driven at 375, 402 and 440 pt, light and dark, with refraction on and off, by mouse and by touch emulation in Chromium, plus a short WebKit pass. "Safari look" means refraction off.
- Evidence: `internal/ios-redesign-delta-review/` (files 1 to 9).

## Defects that decide the verdict

### 1. Swipe back fails, or freezes the app half way, while an answer is in progress

- **Screen:** any chat that is answering or running Deep Research. Touch only.
- **Reproduce:** open the running research chat and swipe right, starting on the research card. In 10 tries, 3 left the app frozen between Chats and the chat, with the composer half faded, and it was still frozen 5 s later. Back or a second swipe recovers it; tapping the page does not. Starting on a streaming answer, the swipe did nothing in 11 of 11 tries.
- **Evidence:** `1-swipe-frozen-halfway-402.png`
- **Cause:** `paintLast` (line 1232) replaces the message's DOM node every few milliseconds. `drag()` (lines 659 to 661) listens for `touchmove` and `touchend` on the page. Once the node first touched has been removed, those events no longer reach the page.
- **Fix:** in `touchstart`, add the `touchmove`, `touchend` and `touchcancel` listeners to `e.target`, and remove them when the gesture ends. On a scratch copy this gave 10 of 10 on the card and 5 of 5 on a streaming answer.
- **Why the checks missed it:** mouse drags listen on the window, and `touch.js` never swipes during an answer.
- **Confidence:** certain in Chromium. High for iPhone Safari, because the event rule is standard, but not tested there.

### 2. Long-pressing a tall message dims the screen and shows no menu

- **Screen:** a chat with a long user message. The first suggestion on New Chat asks for a stack trace, so this is a likely case.
- **Reproduce:** send a 26-line stack trace, then long-press it. The menu opens at y 874 to 1028 on an 874 pt screen, and at 667 to 821 on a 667 pt screen, so it is entirely off screen. By calculation this starts at a bubble height of about 558 pt at 402 × 874 and about 405 pt at 375 × 667.
- **Impact:** the newest message still has a "…" button. Older ones don't (line 266), so touch can't reach Copy or branch from that message. Edit is still available as Edit Question under the answer.
- **Evidence:** `2-tall-message-no-menu-then-candidate-fix.png`
- **Fix:** in `seat` (line 993), cap the lifted preview at `bot - top - h - gap` and crop it. On a scratch copy the menu then sat fully on screen at both sizes. A soft fade at the crop would finish it.
- **Confidence:** certain.

### 3. Use a Template erases a typed draft

- **Screen:** composer, plus menu, Use a Template.
- **Reproduce:** type a message, tap plus, choose Use a Template, choose Weekly update. The typed text is gone, with no prompt and no Undo. Same result in Chromium and WebKit.
- **Evidence:** `3-template-replaces-draft-webkit.png`
- **Impact:** it is the lost-work problem from first-review item 4 in a place the revision did not cover.
- **Fix:** in `templatesPage` (line 1447), insert the template at the cursor when the draft isn't empty. Alternatively, replace it and show "Draft replaced" with Undo.
- **Confidence:** certain.

## First-review findings

| Item | Status | Evidence |
| --- | --- | --- |
| 1. Empty pill after dismissing a menu | Fixed | Filter, More and Chat options: tapped outside each; the buttons returned |
| 2. Glass did not read as glass | Fixed, including the Safari look | File 4: rim, blur and shadow separate the controls from text in all four looks |
| 3. Text showing through the title | Fixed, including the Safari look | File 4 |
| 4. Lost work | **Partly fixed** | Chat drafts, an unsent edit and a form page all survived, and dragging a form sheet down asks "Discard Changes?". Templates still erase a draft (defect 3) |
| 5. Tools stay on | Fixed | Web Search and JSON Output were both off after sending; file 8 |
| 6. Search and research buried | Fixed | Both are at the top of the plus menu; file 7 |
| 7. Command list legibility | Fixed | File 9 |
| 8. Model sheet | Fixed | Plain descriptions, and it says when two choices share a model; file 9 |
| 9. Gestures and menus | **Partly fixed** | Icons lead, and previews work for rows and normal messages. Defects 1 and 2 remain. Keeping Cancel is fine: Apple says a SwiftUI confirmation dialog includes one by default |
| 10. Brand mark overused | Fixed | Mark on new chats only; a standard activity indicator elsewhere |
| 11. Continue | Fixed | Stopped twice and continued twice; the finished answer was complete, with no duplicate text or extra message |
| Polish items | Fixed where checked | Token counts and generic follow-ups removed; dictation has Cancel and live text; service notice fits at 402; Compare is clear at 375 |

## Regression checks

- **Swipe back against content:** works over bubbles, cards, the code header and the screen edge. It correctly gives way to scrollable code, tables, the composer and segmented controls. Vertical scrolling over code still works. The app has no sliders to test.
- **Safari look, judged separately:** it passes. It loses only the bent edge, and the glass still reads as one material. It is slightly calmer than the refracting version, which mirrors a line of text along the composer's top rim.
- **Drafts:** turning off a temporary chat keeps its draft. An edit in progress survives swiping away and back.

## Whole design

- **Hierarchy, type and spacing:** strong. One clear title, one primary action per screen, and answers sit directly on the page instead of in cards.
- **Material:** consistent. Glass stays on controls, menus and sheets, and content stays opaque, which matches Apple's Materials guidance. The stronger scroll edge behind the title is supported by Apple's June 2026 update on scroll edge effects.
- **Copy:** short, plain and honest about limits and cost.
- **Dark mode:** as good as light.
- **Large text:** AX3 reflows without overlap or clipping (file 5). At AX5 I checked New Chat only, and it holds.
- **Reduce Transparency and Increase Contrast:** both work in light and dark (file 6).
- **Reduce Motion:** works, apart from minor item 5 below.

## Minor improvements (these do not affect the verdict)

1. **The left 20 pt of the page doesn't scroll or respond to taps**, on Chats and in chats (0 pt scrolled, against 409 pt beside it). `#edge`, line 491. Hide it on Chats and set `touch-action: pan-y`. Certain.
2. **Reading during an answer is disturbed:** selected text is deselected, and code scrolled sideways jumps back. Line 1232. Update only the block that is growing. Certain.
3. **The jump button covers text** in the middle of the last visible line. Move it to the right margin, or show it only while scrolling. Certain; the choice is taste.
4. **The answer menu has nine items in four groups.** Apple suggests about three groups. Move Reading Speed to Settings and View Spend to the chat menu. Line 1570.
5. **Reduce Motion freezes the activity indicator**, so a running task looks stalled. Line 454. Exempt the indicator, or pulse its opacity. Certain.
6. **Stop during "Thinking" takes about a second to respond**, because the code finishes a 1.5 s wait first. Line 1480.
7. **Tapping a row that is swiped open opens the chat.** iOS closes the row first.

## Contrast check audit

**It now covers the real scroll edge and real content.** It scrolls the app's own chats, lists and tables behind the controls in small steps and leaves the edge in the state the app gives it. That answers the first review's objection.

I reran the two Safari-look groups: 11,774 samples, no failures. Lowest text 5.00 (Delete in a confirmation), lowest symbol 3.37 (Settings). I did not rerun the other groups, so the 47,448 total and the 4.78 text minimum remain the designer's figures.

Remaining limits:
- It reports the first percentile, not the worst pixel, and skips disabled controls. The notes say so.
- It measures colour ratio, not clutter. I judged clutter by eye.
- It runs with Reduce Motion on, so moments in the middle of a transition are not measured.
- In the artificial-background part, a selector targets `.edge.top::after`, but the prototype uses `::before`. This does not weaken the real-content result.

## Designer's other claims

- Touch: 13 of 13 passed on my rerun. None of the 13 swipes during an answer.
- Flows: Chromium 103 of 103. WebKit 102 of 103 with several checks running at once; the one failure, "sheet close interrupts open", depends on timing and passed 3 of 3 when run alone. I count the claim as confirmed.

## Not checked

- A real iPhone, real Safari, VoiceOver, a real Chinese keyboard, scrolling performance, haptics, and how San Francisco and PingFang render.
- Touch gestures in WebKit. Playwright only let me send real touch input in Chromium.
- AX5 beyond New Chat, and large text in dark mode.
- Blur in WebKit: the automated build doesn't draw it, so I judged the Safari look in Chromium with refraction off.
- I tested the fixes for defects 1 and 2 only on scratch copies, and did not test one for defect 3.

## Apple sources

Read on 26 Dec 2026: Human Interface Guidelines pages for [Scroll views](https://developer.apple.com/design/human-interface-guidelines/scroll-views), [Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), [Context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus) and [Action sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets).
