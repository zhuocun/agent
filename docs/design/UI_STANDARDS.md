# UI Standards

The review bar for every rendered surface of this product: numbered clauses, each with a concrete check that decides pass or fail. Run it against a PR that touches UI, clear it before calling a component done, and cite its clause IDs in review comments. A clause that needs interpretation to decide is a defect in this document. Report it.

Four principles sit behind the clauses. When two pull apart, subtract.

- **Minimalism.** An element stays only if removing it costs the user something.
- **Peacefulness.** One thing moves at a time, in the place the user is looking. The periphery is still.
- **Nature.** Soft light, color and easing over a strict grid and type scale. Never a theme: no leaves, textures or beige.
- **High aesthetics.** Every value comes from the system, and every state is drawn on purpose.

---

## Design decisions in force

Comments and clauses that say "Decision NN" resolve here. "Live" and "New" are the two designs that section 0 explains.

| ID | Design | Decision |
| --- | --- | --- |
| 01 | Live | Cool-neutral low-chroma palette, hue around 250. |
| 02 | Live | A single iOS-blue accent. No second saturated hue, except the warm input to the welcome-only hero atmosphere (Decision 16). |
| 03 | Live | Color tokens are OKLCH. |
| 04 | Both | System font stack. No blocking font on the critical path. |
| 05 | Both | Lucide is the only icon family. |
| 06 | Both | Glass material on chrome only. Message surfaces stay flat. |
| 07 | Live | The composer focus glow is the only accent illumination on the working surface. Send is accent-filled on the welcome surface and neutral in a thread. |
| 08 | Live | Spring-derived entrance easing is the default motion curve. |
| 09 | Both | Reasoning collapses to "Thought for Xs". Hidden entirely when none is emitted. |
| 10 | Both | On mobile the composer sits in the thumb zone, and Stop is sticky in the Send slot. |
| 11 | Both | The welcome state owns the personality. The working thread stays calm. |
| 12 | Both | Transparency surfaces are first-class: attribution and substitution show without hover, BYOK is marked, and spend is one labeled control away. |
| 13 | Both | Reduced motion is designed as a peer of the default motion path. |
| 14 | Both | Generation status is announced through one separate polite live region. |
| 15 | Both | Message surfaces are flat and distinguished by alignment. Elevation is reserved for surfaces that float above the page. |
| 16 | Live | Welcome-only hero gradient, Instrument Serif, and composer glow. |
| 17 | New | Pale grey page in light, `#f3f4f8`. Pure black page in dark. Replaces 01. |
| 18 | New | One accent: night blue `#1b4b8f` in light, moonlight `#f2dfa7` in dark. Red, green and orange carry meaning only. Amber belongs to the product mark. Replaces 02. |
| 19 | New | Color tokens are hex and `rgba()`. Replaces 03. |
| 20 | New | One glass material, on controls and on things that float. Glass never sits on glass. Narrows 06. |
| 21 | New | No composer glow, hero gradient or display serif. Send and Stop are accent-filled everywhere. Replaces 07 and 16. |
| 22 | New | Movement uses springs that can be interrupted. Replaces 08. |
| 23 | New | A new question goes to the top of the view, and the page does not follow the answer. |
| 24 | New | Tools chosen in the composer last for one message. Only Settings changes the saved defaults. |
| 25 | New | The new-chat screen has no example prompts and no API-key prompt. The composer shows no running cost estimate. |
| 26 | New | Phone, tablet and desktop switch to the new design together, and the product name and icon switch with them. |

---

## 0. How to read a clause

- **Assertion**: the testable statement.
- **Source**: the shipped code, token or external criterion it rests on. A clause without one is this product's own ruling.
- **Verify**: the check, as a Playwright probe, a computed style, a grep, a command, or an explicitly manual step.

**Strength.** `[must]` marks a failure that costs a user access, data, trust, control or a measured budget, and it does not ship. `[should]` marks consistency and polish: a PR may deviate if its description says why, and a deviation that stays is recorded in section 15.

**Two designs.** The live design is what users see today. The new design is behind a flag that is off by default, and it stays off until phone, tablet and desktop are all ready. `?glass=1` turns it on and `?glass=0` turns it off. While it is on, `<html>` has `data-glass`.

- A clause with no mark governs both designs.
- "**Applies.** Live design only." or "**Applies.** New design only." limits the whole clause.
- A "**New design.**" paragraph applies only with the flag on. It replaces the parts of the clause it contradicts, and its checks. The rest still holds.

With the flag off, only the live rules decide. Review a PR for the new design with the flag on, then confirm that the live design has not changed. A new-design rule that is not built yet is not a defect in the live design. Where a check greps component files, the new design's files end in `-glass.tsx`, and each design's rules apply to its own files.

**External bar.** WCAG 2.2 Level AA. This document may be stricter than an external criterion, never looser. Where a clause goes past AA, its Source says so.

**Precedence.** This document decides what passes. The code decides what the product does today. When they disagree, one of them is a defect, and section 15 lists the disagreements already known.

**Citations.** `UI-LAYOUT-1` is a clause, `§15 C50` a register entry, `Decision 16` a row above. IDs are stable and never reused, so gaps are normal.

**Verification environment.** The e2e suite is Chromium-only (`web/playwright.config.ts`), so no probe here proves anything about WebKit. A clause about iOS Safari behaviour is manual and needs a real device. "Mobile" in a probe means emulated touch (`hover: none`) at ≤767 px. The fake provider's prompt markers (`RICH_MARKDOWN:` and others) are defined in `api/app/providers/fake.py`.

**Tokens.** They live in `web/src/app/globals.css`. A clause naming a token that no longer resolves there is stale; fix the clause. The new design's tokens sit under `:root[data-glass]`. Until they land, a clause that names one is not stale.

---

## 1. Layout, overflow and reflow — `UI-LAYOUT`

### UI-LAYOUT-1 [must] — No horizontal page scroll
**Assertion.** At every supported width from 320 px to 1920 px, in both themes, `document.scrollingElement.scrollWidth` is not greater than `clientWidth`; only designated scrollers (code blocks, tables, display formulas, the compare strip) scroll horizontally.
**Source.** WCAG 2.2 SC 1.4.10 Reflow (AA), which forbids two-dimensional scrolling for content at 320 CSS px equivalent.
**Verify.** Playwright: for each width in `[320, 375, 414, 768, 1024, 1440, 1920]`, `await page.setViewportSize(...)` then assert `await page.evaluate(() => document.scrollingElement.scrollWidth <= document.scrollingElement.clientWidth + 1)`.

### UI-LAYOUT-2 [must] — Wide content scrolls inside its own container
**Assertion.** Every `pre`, `table` and `.katex-display` inside streamed markdown has `overflow-x: auto` and `overscroll-behavior-x: contain` in computed style; none of them widens its message row.
**Source.** `web/src/app/globals.css` `.chat-md :where(pre)` / `:where(table)` / `.katex-display`
**Verify.** Computed style on a rendered fenced block, a rendered table and a rendered display formula: `overflow-x === "auto"` and `overscroll-behavior-x === "contain"`.

### UI-LAYOUT-3 [must] — Scrolling back does not move what is being read
**Assertion.** While the user scrolls through a long thread, rows entering or leaving the rendered window do not shift the rows already on screen.
**Source.** `.chat-message-row` in `web/src/app/globals.css` (role-specific `contain-intrinsic-size`) and the virtual window in `web/src/components/chat/message-list.tsx`.
**Verify.** Playwright on a 300-message thread: repeatedly scroll `.chat-scroll` up by 300 px with `behavior: "instant"`. After each step assert that a row visible before it moved by 300 px ±1. Do not assert a constant `scrollHeight`: estimates are replaced by measured heights, so the total legitimately changes. `document.body` never scrolls, so its height proves nothing.

### UI-LAYOUT-4 [must] — The message column is flat
**Assertion.** No message bubble, attribution row, reasoning panel, status line or control inside the message column carries a resting `box-shadow`. Elevation belongs to what floats above the page: header controls, composer, banners, jump-to-latest, menus, tooltips, toasts, sheets, drawers and dialogs.
**Source.** Decision 15.
**Verify.** Playwright: for `[data-testid="assistant-message"]`, `[data-testid="message-attribution"]`, `[data-testid="reasoning-panel"]` and `[data-testid="user-message-text"]`, assert `getComputedStyle(el).boxShadow === "none"`.

### UI-LAYOUT-5 [must] — Glass is chrome-only
**Assertion.** The `glass-*` and `chrome-frost` utilities appear only on chrome (header, composer, floating controls, drawer, dialog, sheet, popover, tooltip, toast), on cards nested in that chrome, and on the welcome surface. Nothing rendered inside a message uses them.
**Source.** Decision 06.
**Verify.** `rg -n 'glass-(regular|strong|clear|capsule)|chrome-frost' web/src/components` shows no hit in a message-part renderer, and `backdrop-filter` is `none` on the assistant message body. The code-block toolbar's own blur is Streamdown's and is outside this clause.
**New design.** Only controls and things that float are glass: toolbar buttons, composer, jump button, notices, toasts, menus, popovers, the command palette and part-height sheets. Never glass: messages, code, tables, settings content, dialogs, full-height sheets, the chat list and the details panel. The last two are opaque even when they float.

### UI-LAYOUT-6 [must] — Crossing the desktop breakpoint leaves one sidebar
**Assertion.** Resizing or rotating across 768 px swaps the navigation drawer for the sidebar rail without a reload. At any width exactly one sidebar is exposed, and no drawer or scrim outlives the layout that opened it.
**Verify.** Playwright: open the drawer at 390 px and resize to 1280 px. Assert that no `[role="dialog"]` or `[data-slot="drawer-backdrop"]` remains and that one conversation-history `navigation` is visible. Resize back and assert the drawer is closed.
**New design.** Below 768 px wide, or below 480 px tall, Chats is its own screen and there is no drawer. In a larger window the list sits beside the conversation, or floats over it when space is short. Crossing either limit keeps the open chat, the draft, the reading position and any open page.
- The conversation is never squeezed below 480 px, 560 px beside the details panel, or 700 px in Compare. The list steps aside first and returns when the space does. The user's own choice to hide it is kept separately.
- A floating list or details panel closes when the user presses or moves focus to the conversation, toolbar or composer, and that press still does its job.

Check at 390, 767, 768, 1024 and 1440 px wide, and at 844×390.

### UI-LAYOUT-8 [must] — RTL renders without layout breakage
**Assertion.** Under `dir="rtl"`, prose and user text align to the start edge, code stays LTR, icons that point along the reading direction are mirrored, no control overlaps another, and UI-LAYOUT-1 still holds.
**Source.** The RTL block in `web/src/app/globals.css` (`.rtl-flip`, `[data-rtl-flip]`).
**Scope.** Mirror back, forward and disclosure chevrons, and panel icons. Do not mirror vertical arrows such as Send, or checks, media controls and logos.
**Verify.** Playwright at `?rtl=1`: assert `getComputedStyle(pre).direction === "ltr"`, that `.chat-md` text aligns to the start edge, and the UI-LAYOUT-1 check. Then assert that each horizontal chevron on the surface has a `transform` with a negative horizontal scale.

### UI-LAYOUT-9 [must] — Message role is carried by alignment
**Assertion.** A user message ends at the column's end edge and may be narrower than the column. An assistant message spans the column. This difference is the only visual role signal, so nothing may remove it without a replacement.
**Source.** Decision 15. The programmatic role is UI-FOCUS-6's.
**Verify.** Playwright at 1280 px: send one short message and compare the boxes of the last `[data-testid="user-message-text"]`, `[data-testid="assistant-message"]` and `[data-testid="message-list-row"]` (the column). The user box's end edge is within 2 px of the column's and its width is smaller. The assistant box matches the column within 2 px.

### UI-LAYOUT-10 [must] — A code block names its language and copies its source
**Assertion.** Every fenced block whose fence names a language shows that language, and every fenced block has a copy control that writes the raw fence source to the clipboard.
**Scope.** Presence and payload. The control's name is UI-FOCUS-5's and its size is UI-TOUCH-1's.
**Verify.** Playwright: send `RICH_MARKDOWN:`. Assert `[data-streamdown="code-block-header"]` has `data-language="python"` and shows that text. Grant clipboard permissions, click `[data-streamdown="code-block-copy-button"]`, and assert the clipboard holds `print("hello")` and a newline. These hooks are Streamdown's: after an upgrade, read the new markup before filing a failure.

### UI-LAYOUT-11 [must] — An unbroken string wraps inside its own box
**Assertion.** A 300-character string with no break opportunity wraps inside its box in a user message and in assistant prose, and a 200-character conversation title truncates inside its sidebar row, so none of the three widens its container past the message column or the row.
**Source.** WCAG 2.2 SC 1.4.10 Reflow (AA); `web/src/app/globals.css` `.chat-md` and `.chat-md :where(a)`, which both set `overflow-wrap: anywhere` and are the shipped statement of intent for prose; `api/app/schemas/conversation.py`, whose title PATCH constraint (`max_length=200`) fixes the longest title a row must survive.
**Scope.** The strings in question are what users paste: URLs, hashes, base64 blobs.
**Why UI-LAYOUT-1 does not cover it.** UI-LAYOUT-1 reads the page's scroll width only. A bubble can overflow its column without moving the page when an ancestor clips it, and then the tail of the string is simply gone. This clause measures the box itself. The designated scrollers, `pre`, `table` and `.katex-display`, are UI-LAYOUT-2's and are exempt here.
**Verify.** Playwright at 320 px and at 1280 px, with `S = "https://example.com/" + "a".repeat(280)`. (1) Send `S`. For the last `[data-testid="user-message-text"]`, assert `scrollWidth <= clientWidth + 1`, and assert its right edge is at most the right edge of its `[data-testid="message-list-row"]` plus 1 px. (2) When that turn's assistant message reads `data-status="done"`, append a `p` containing `S` to the last `.chat-md` with `page.evaluate`, and assert the same two things on that `.chat-md`. The injection is deliberate: the fake provider echoes nothing back, and the property under test is the stylesheet, not the model. (3) Record the width of the conversation's `[data-conversation-id]` row, then rename the conversation to `"W".repeat(200)` through the row's "Conversation actions" → "Rename" flow, as `web/tests/e2e/conversation.spec.ts` does. Assert `[data-testid="sidebar-conversation-title"]` has `scrollWidth > clientWidth`, which proves it truncated rather than wrapped the row open, and that the row's width is unchanged. Re-run the UI-LAYOUT-1 assertion after each step.

### UI-LAYOUT-12 [should] — Truncated text keeps its full value within reach
**Assertion.** Every element that visibly truncates its text exposes the full string through a `title` on itself or an ancestor, or through a tooltip on its nearest interactive ancestor, and that ancestor's accessible name does not contradict it. On touch neither appears, so prefer wrapping or a two-line clamp there.
**Verify.** Playwright at 320 px and at 1280 px, on the thread, the sidebar carrying UI-LAYOUT-11's 200-character title, the command-palette results and the open model picker. Evaluate:
`[...document.querySelectorAll("body *")].filter(el => { if (!el.getClientRects().length) return false; const cs = getComputedStyle(el); const clipped = (cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) || (cs.webkitLineClamp !== "none" && el.scrollHeight > el.clientHeight + 1); if (!clipped) return false; const full = el.textContent.trim(); const ctl = el.closest('button, a[href], [role="button"], [role="menuitem"], [role="option"], [role="tab"]'); const titled = (el.closest("[title]")?.getAttribute("title") ?? "").includes(full); const tip = !!ctl?.matches('[data-slot="tooltip-trigger"]'); const label = ctl?.getAttribute("aria-label"); const named = !label || label.includes(full); return !((titled || tip) && named); }).map(el => el.textContent.trim().slice(0, 40))`
and assert the result is empty.

### UI-LAYOUT-16 [must] — Glass never stacks, and few layers blur
**Applies.** New design only.
**Assertion.** No glass surface is inside another, and no blur is inside another. No full-height surface blurs. At 768 px and wider, only the composer and the jump button blur at rest. An unused edge fade is `visibility: hidden`, because a layer at zero opacity still costs a frame.
**Source.** Decision 20. A blur redraws whatever moves behind it, so layers and their area are the cost.
**Verify.** Playwright: list the visible elements whose computed `backdrop-filter` is not `none`. Assert that none has an ancestor in the list that belongs to a different glass surface. At 1280 px on a resting thread, assert that each is in the composer or the jump button. Read frame times as C68 says.

## 2. Typography and measure — `UI-TYPE`

### UI-TYPE-1 [must] — No blocking font on the critical path
**Assertion.** No `@font-face` on the critical path uses a blocking `font-display`; the UI stack resolves from `--font-sans` / `--font-mono` immediately, and `--font-heading` (Instrument Serif) loads with `display: optional` and a metric-adjusted fallback so it never swaps in late.
**Source.** Decision 04 and Decision 16.
**Verify.** Grep the generated CSS for `font-display`; assert every face is `optional` (or absent). Lighthouse/DevTools: no render-blocking font request before first contentful paint.
**New design.** Neither the UI nor the greeting loads a web font.

### UI-TYPE-2 [must] — Display serif is welcome-only
**Applies.** Live design only.
**Assertion.** `--font-heading` is applied only to the welcome greeting at display size. The product name in the chrome is no exception: Instrument Serif is drawn for hero sizes and its hairlines break up at chrome size, so a wordmark there uses the UI sans.
**Source.** Decision 16.
**Verify.** `rg -n 'font-heading' web/src/components`: every hit is in `welcome-screen.tsx`.

### UI-TYPE-3 [must] — Every size is rem-based
**Assertion.** No rendered text has a `px`-literal `font-size`; the type ramp is expressed in `rem` (or Tailwind utilities that resolve to `rem`) so a raised root font size scales the whole interface.
**Source.** WCAG 2.2 SC 1.4.4 Resize Text (AA).
**Verify.** Playwright: set `document.documentElement.style.fontSize = "24px"`, assert the composer textarea's computed `font-size` scaled proportionally (≥ 24 px) and UI-LAYOUT-1 still holds.
**New design.** Text inside a control may stop growing at the size where the control still works, such as 23 px in the toolbar, composer and menus. Text the user reads never stops growing, and browser zoom still enlarges everything.

### UI-TYPE-4 [must] — Mobile type-role floors hold
**Assertion.** On a mobile viewport, list-row and body text render ≥ 16 px, title-subtitle secondary text ≥ 15 px, and captions/eyebrows ≥ 13 px; no ramp is inverted (desktop must never be larger than mobile for the same role).
**Source.** Shipped as `.ui-list-row` / `.ui-body` / `.ui-secondary` / `.ui-caption` / `.ui-eyebrow` in `web/src/app/globals.css`.
**Verify.** Playwright at 390×844 with `hasTouch`: for every text node inside the surface under review, read computed `font-size` and assert it clears the floor for its role utility; repeat at 1280 px and assert the desktop value is ≤ the mobile value.
**New design.** On touch at every width and at the default text size: list rows and body 17 px, secondary text at least 15 px, footnotes at least 13 px, captions at least 12 px. Captions may shrink to 11 px, and no further, when the user picks a smaller system text size (XS, S or M). With a mouse, nothing is smaller than 11 px. The decorative 11 px letters in source icons are exempt.

### UI-TYPE-5 [must] — Chat body uses the reading ramp
**Assertion.** Streamed assistant markdown renders through `.chat-md` at 17 px on mobile and 15 px on desktop with 28 px leading. No message-body renderer shrinks it for density.
**Source.** `.chat-md` in `web/src/app/globals.css`.
**Verify.** Computed style on `.chat-md`: `font-size` is `17px` at ≤767 px and `15px` at ≥768 px, `line-height` is `28px`.
**New design.** Answer text is 17 px on 26 px leading on touch, and 15 px on 23 px with a mouse. From 768 × 480 up, input type decides, not width. The phone layout uses the touch size, even with a mouse.

### UI-TYPE-6 [should] — Reading measure is capped
**Assertion.** On a viewport wider than the column, the assistant prose column is no wider than 80 `ch`.
**Source.** WCAG 2.2 SC 1.4.8 Visual Presentation, which caps lines at 80 characters. It is **AAA**, hence `[should]`. `ch` is the width of "0", wider than an average letter, so 80 `ch` of prose already holds more than 80 characters. Treat it as the ceiling, not the target.
**Verify.** Playwright at 1920 px: append an absolutely positioned `div` with `width: 80ch` to `.chat-md` and assert `.chat-md`'s `clientWidth` is not greater than the probe's. The shipped cap is `80ch` of the reading face.

### UI-TYPE-7 [should] — Monospace carries code and figures
**Assertion.** Code blocks, inline code, token counts and USD figures render in `--font-mono`, and figures that update or stack in a column also use tabular numerals. Prose never uses it.
**Verify.** Computed `font-family` on a rendered `pre`, on inline `code` and on the usage-meter figure resolves through `--font-mono`, and the meter figure's `font-variant-numeric` contains `tabular-nums`.
**New design.** Monospace carries code only. Token counts and prices use the UI font with tabular numerals.

### UI-TYPE-8 [must] — Text survives user spacing overrides
**Assertion.** With line-height 1.5, paragraph spacing 2em, letter-spacing 0.12em and word-spacing 0.16em forced, no text is lost and no control overlaps another.
**Source.** WCAG 2.2 SC 1.4.12 Text Spacing (AA).
**Verify.** Playwright: inject those four declarations with `!important`. Assert that no text element with `overflow: hidden` is clipped that was not already truncated by design, then compare screenshots for overlap.

### UI-TYPE-9 [should] — Layout survives string expansion
**Assertion.** With every visible text node expanded by 40%, no attribution row or composer control clips its text, overlaps a neighbour or causes horizontal page scroll.
**Verify.** Playwright at 390 px and at 1280 px. There is no pseudo-locale (`web/src/lib/i18n/messages.ts` has only a partial `en` catalog), so lengthen the text in place: walk the text nodes with a `TreeWalker` and pad each by 40%. Assert `document.documentElement.scrollWidth <= clientWidth + 1`, and the same for every element inside the attribution row and the composer.

## 3. Color, theme and contrast — `UI-COLOR`

### UI-COLOR-1 [must] — Zero hard-coded colors in feature code
**Assertion.** No component under `web/src/components/` renders a literal hex, `rgb()`, `hsl()` or `oklch()` color. All color comes from the tokens in `web/src/app/globals.css`.
**Source.** Decision 03.
**Verify.** `rg -n '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(|oklch\(' web/src/components`. Discard comments such as an issue number. The one exception is the export document built in `chat-thread.tsx`: it is a standalone HTML file, where the app's custom properties do not exist.

### UI-COLOR-2 [must] — One saturated accent
**Assertion.** In a thread and its chrome the only saturated hue at rest is `--brand`. Semantic colors appear only in their semantic context, and the BYOK and temporary-chat roles stay low-chroma tints. The welcome atmosphere may use `--accent-warm`, through the hero tokens only.
**Source.** Decision 02; Decision 16.
**Verify.** `rg -n 'accent-warm' web/src/components` returns nothing. Then review a thread screenshot in both themes against the token list.
**New design.** The accent is the one in Decision 18. The welcome surface has no exception. Amber appears only in the product mark.

### UI-COLOR-3 [must] — Body text meets 4.5:1 in both themes
**Assertion.** Every text and background pair reaches 4.5:1 in light and in dark, or 3:1 for text of at least 24 px, or 18.66 px bold. This includes text on tinted, translucent and filled surfaces, and in hover and focus states. Disabled controls are exempt.
**Source.** WCAG 2.2 SC 1.4.3 Contrast (Minimum) (AA).
**Verify.** Run axe `color-contrast` in both themes and resolve every "incomplete" result by hand. For a translucent fill, composite it over its real backdrop first: a `-foreground` token is only proven on its solid partner.

### UI-COLOR-4 [must] — Non-text UI meets 3:1
**Assertion.** Whatever a user needs to see to find a control or read its state reaches 3:1 against the adjacent color in both themes: the boundary of a control that nothing else identifies, checkbox and switch outlines, meaningful icons, and the focus indicator.
**Scope.** A card edge, table rule or divider owes nothing and stays on the quiet `--border`. So does a control identified by its text or icon, and a graphic whose value is also in text, such as the usage meter. A boundary that is the only sign of a control takes `--control-border`. The follow-up chip is the model case: its label is a sentence under body prose, so the outline is what says "button".
**Source.** WCAG 2.2 SC 1.4.11 Non-text Contrast (AA).
**Verify.** Compute the ratio of each such color against the page and against the control's own fill, at rest and on hover, per theme.

### UI-COLOR-5 [must] — Color is never the sole carrier of state
**Assertion.** Every state distinction (JSON valid vs invalid, approaching vs exceeded limit, playing vs paused, selected vs unselected) is carried by text or glyph in addition to color.
**Source.** WCAG 2.2 SC 1.4.1 Use of Color (A).
**Verify.** Manual: render the surface in grayscale (`filter: grayscale(1)` on `html`) and confirm every state is still distinguishable.

### UI-COLOR-6 [must] — Substitution is not an error color
**Assertion.** The served-vs-requested callout renders in `--color-substitution-callout` / `-foreground` / `-border`, never in the destructive role; the Stop control is neutral, never red.
**Verify.** Playwright against a forced-substitution fixture: assert `[data-testid="attribution-substitution"]` resolves its background to `var(--substitution-callout)` and does not contain `var(--destructive)`.
**New design.** The substitution note is plain text beside the answer, with no filled callout, and never red. Stop is accent-filled and never red.

### UI-COLOR-7 [must] — Light and dark are parity, not translation
**Assertion.** Every surface carries the same information, controls and semantics in light and in dark. Nothing is visible in one theme and invisible in the other.
**Verify.** Playwright screenshot pairs with `colorScheme: "light"` and `"dark"`: assert identical visible text and identical accessibility snapshots, then compare the pairs by eye.

### UI-COLOR-8 [must] — System theme is the default and boots without flash
**Assertion.** With no stored preference the app follows `prefers-color-scheme`; the correct theme class and `color-scheme` are set before first paint, so no wrong-theme frame is visible.
**Verify.** Playwright with `colorScheme: "dark"` and cleared storage: capture a trace and assert no frame renders the light background before the dark class is applied.

## 4. Focus and keyboard — `UI-FOCUS`

### UI-FOCUS-1 [must] — Every interactive element is keyboard reachable and operable
**Assertion.** Send, Stop, copy, regenerate, edit, thumbs, expand-reasoning, model picker, history navigation, command palette and every recovery action are reachable by Tab/Shift-Tab and operable by Enter/Space, with no keyboard trap outside a deliberate modal.
**Source.** WCAG 2.2 SC 2.1.1 Keyboard (A) and SC 2.1.2 No Keyboard Trap (A).
**Verify.** Playwright: walk the surface with `page.keyboard.press("Tab")`, collecting `document.activeElement`; assert the set of reached elements is a superset of the surface's interactive roles and that the walk terminates.
**New design.** The chat list is one Tab stop, with a mouse and on touch. Arrow keys, Home and End move inside it, and Enter opens a chat.

### UI-FOCUS-2 [must] — Focus is always visible
**Assertion.** Every focusable element shows a visible indicator on keyboard focus, in light, in dark and under `forced-colors: active`. A mouse click on a button shows none. A text field may show it on click, because `:focus-visible` always matches there.
**Source.** WCAG 2.2 SC 2.4.7 Focus Visible (AA). `--focus-ring` is the default indicator. Another is acceptable if it meets UI-COLOR-4.
**How to write it.** Forced colors removes every `box-shadow`, so a shadow ring alone disappears. `web/src/app/globals.css` restores a 2 px `Highlight` outline on `:focus-visible` under `@media (forced-colors: active)`, including on controls that set `outline-none`.
**Verify.** Playwright: Tab through the surface and assert each stop's computed `box-shadow` or `outline` differs from its unfocused value. Repeat with `emulateMedia({ forcedColors: "active" })`, where only a non-`none` `outline-style` or a changed border counts.
**New design.** The indicator is an outline: 3 px in the accent, 2 px away from the control. Inside a container that clips, it moves in to −3 px. Buttons in the composer use a 0 px offset.
- **Text fields** show only the text caret by default. This covers the message field, search, sign-in, settings and edit fields. It is a deviation, recorded in §15 C69.
- **Under `prefers-contrast: more` and forced colors,** every text field also shows the 3 px outline.
- **Outlined whenever focused, in every setting, at offset 0:** the date and amount filters in search, and the answer fields in the questions before research. No outline at rest.

It is an outline and not a shadow, because forced colors removes shadows. There it is drawn in `Highlight`. For a text field without an outline, check that it has focus and that its `caret-color` is not transparent, instead of comparing styles.

### UI-FOCUS-3 [must] — Focus is not obscured by sticky chrome
**Assertion.** A keyboard-focused element in the thread is never entirely hidden behind the header, a banner or the composer.
**Source.** WCAG 2.2 SC 2.4.11 Focus Not Obscured (Minimum) (AA), which partial overlap satisfies; the scroll margins on `.chat-message-row`.
**Verify.** Playwright: in a long thread, Tab forward and backward through every control in the message column. After each stop assert that the focused box is not fully contained in the union of the header, banner and composer boxes.
**New design.** No part of a focused control is under the toolbar, a notice, the jump button or the composer, in the thread or in a dialog. This is stricter than AA. Every scrolling pane sets `scroll-padding-block` from the live height of what floats over it. Assert that the boxes do not intersect. A control taller than the visible part of its pane is exempt, as a model row can be at the largest text size: it cannot fit, so its top edge must be in view.

### UI-FOCUS-4 [must] — Modals take, hold and return focus
**Assertion.** Every surface that blocks the page behind it is a named `role="dialog"` or `alertdialog`. It covers the whole viewport with its scrim, moves focus inside on open, keeps Tab inside, closes on Escape, and returns focus to the control that opened it, or to the next logical place if that control is gone.
**Source.** WCAG 2.2 SC 2.4.3 Focus Order (A) and SC 4.1.2 Name, Role, Value (A); the ARIA APG modal dialog pattern.
**Scope.** Drawer, sheets, dialogs and the command palette.
**Verify.** Playwright: record `document.activeElement`, open the surface, and assert focus is inside an element with the dialog role and a non-empty name. Tab past the last control and assert focus stays inside. Press Escape and assert focus is back on the recorded element.

### UI-FOCUS-5 [must] — Icon-only controls have accessible names
**Assertion.** Every icon-only control has a name that says what it does and does not depend on the icon.
**Source.** WCAG 2.2 SC 4.1.2 Name, Role, Value (A).
**Verify.** Run axe `button-name` and `link-name` on the surface, with its menus and dialogs open, and assert no violation.

### UI-FOCUS-6 [must] — Landmarks and message roles are programmatic
**Assertion.** The page exposes one `main`, a named `navigation` for conversation history, and each message as a `role="article"` named "You" or "Assistant".
**Source.** WCAG 2.2 SC 1.3.1 Info and Relationships (A).
**Verify.** Playwright at 1280 px on a thread: `getByRole('main')` has count 1, `getByRole('navigation', { name: /history/i })` is visible, and `getByRole('article', { name: 'You' })` and `{ name: 'Assistant' }` match the message counts. On mobile, open the drawer before checking the navigation.
**New design.** The navigation is named "Chats". On a phone, check it on the Chats screen.

### UI-FOCUS-7 [must] — Every shortcut and gesture has a visible equivalent
**Assertion.** Every keyboard shortcut, right-click action, swipe and long-press has a visible control that does the same with a single pointer and with the keyboard. No default shortcut is a bare letter, digit or punctuation key.
**Source.** WCAG 2.2 SC 2.5.1 Pointer Gestures (A), SC 2.5.7 Dragging Movements (AA) and SC 2.1.4 Character Key Shortcuts (A).
**Verify.** Manual: name the visible control for each entry of `KEY_BINDINGS` in `chat-thread.tsx` and for each gesture. A row with no control fails, and so does an entry with neither `mod: true` nor a non-printing key.
**New design.** On a phone, a chat row's swipe and long-press actions have two visible equivalents: the open chat's options menu, and Select Chats. A touch tablet shows an options button on every row.

### UI-FOCUS-8 [should] — Focus indicator meets the appearance target
**Assertion.** The indicator covers at least the area of a 2 CSS px perimeter around the control, and the pixels it changes differ by at least 3:1 between the focused and unfocused states, in both themes.
**Source.** WCAG 2.2 SC 2.4.13 Focus Appearance (**AAA**), hence `[should]`. Contrast against adjacent colors is UI-COLOR-4's.
**Verify.** Read the resolved `--focus-ring` (a 2 px background gap, then a 2 px brand ring) and compute the ring's contrast against the surface it replaces, per theme.
**New design.** Check the outline from UI-FOCUS-2 instead of `--focus-ring`. Text fields that show only the caret do not meet this clause (§15 C69).

### UI-FOCUS-9 [must] — Every image has a text alternative
**Assertion.** Every `<img>` has an `alt` attribute. An image inside a message has a non-empty one: the model's when it supplies one, the renderer's fallback label when it does not. Empty `alt` is only for decoration, such as the source favicon.
**Source.** WCAG 2.2 SC 1.1.1 Non-text Content (A).
**Verify.** Playwright: send `RICH_MARKDOWN:`, which emits an image with no alt text. Assert that every `img` on the page has an `alt` attribute and that every `img` inside `.chat-md` has a non-empty one.

### UI-FOCUS-10 [must] — A tooltip opens on focus, dismisses, stays hoverable, and is never essential
**Assertion.** Every tooltip opens on keyboard focus as well as on hover, closes on Escape without moving focus, stays open while the pointer moves onto it, and lasts until the user leaves or dismisses it. It says nothing that the trigger's name or another visible surface does not.
**Source.** WCAG 2.2 SC 1.4.13 Content on Hover or Focus (AA). The last sentence is this document's own.
**Verify.** Playwright at 1280 px without touch, on a finished turn. Tab to the first `[data-slot="tooltip-trigger"]` in `[role="toolbar"][aria-label="Message actions"]` and assert `[data-slot="tooltip-content"]` becomes visible. Press Escape: the content is hidden and `document.activeElement` is unchanged. Hover the trigger, move the mouse in ten steps to the content's centre, and assert it is still visible. For every trigger on the page, assert the tooltip's text is in the trigger's accessible name, or is a key combination the shortcuts dialog also lists.

### UI-FOCUS-11 [should] — Headings form an outline
**Assertion.** The page has exactly one `h1`, and no heading is more than one level deeper than the one before it. An open dialog restarts the count at its own title.
**Source.** Supports WCAG 2.2 SC 1.3.1 (A) and SC 2.4.6 (AA). Neither forbids a skipped level, hence `[should]`.
**Verify.** Playwright on the welcome surface, a thread and each dialog (Settings on every tab). Collect the exposed `h1`–`h6`. Outside `[role="dialog"]` assert one `h1` and the step rule. Inside each dialog apply the step rule from its title.
**New design.** The `h1` is the open chat's title, the greeting on a new chat, "Compare" in Compare, "Chats" on the phone's Chats screen, and "Glassbell" on the starting screen. It may be visually hidden in Compare and on the starting screen. Headings inside an answer start at `h2`.

### UI-FOCUS-12 [must] — A control's accessible name contains its visible label
**Assertion.** A control that shows text and takes its name from `aria-label` or `aria-labelledby` has a name containing that text, ignoring case and whitespace.
**Source.** WCAG 2.2 SC 2.5.3 Label in Name (A). A speech-input user says what they see.
**Scope.** Controls named by their content pass by construction. Shortcut hints and `aria-hidden` text are not part of the label.
**Verify.** Playwright at 1280 px on the welcome surface, a thread with its message overflow open, the sidebar with a row menu open, and Settings on every tab. Evaluate:
`[...document.querySelectorAll('button, a[href], [role="button"], [role="link"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="tab"], [role="switch"], [role="checkbox"]')].filter(el => el.getClientRects().length && (el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby"))).filter(el => { const norm = t => (t ?? "").toLowerCase().replace(/\s+/g, " ").trim(); const c = el.cloneNode(true); c.querySelectorAll('kbd, [aria-hidden="true"]').forEach(n => n.remove()); const visible = norm(c.textContent); if (!visible) return false; const name = el.hasAttribute("aria-labelledby") ? el.getAttribute("aria-labelledby").split(/\s+/).map(id => document.getElementById(id)?.textContent).join(" ") : el.getAttribute("aria-label"); return !norm(name).includes(visible); }).map(el => el.outerHTML.slice(0, 100))`
and assert the result is empty.

## 5. Touch targets and pointer — `UI-TOUCH`

### UI-TOUCH-1 [must] — 44 px floor on touch
**Assertion.** Where `hover: none` matches, every control's hit region, including any hit-slop, is at least 44×44 CSS px. Targets inside a sentence follow §15 C50 instead.
**Source.** Apple HIG, which asks for a 44×44 pt hit region on buttons as a general rule and gives it as the default iOS control size. It also matches WCAG 2.2 SC 2.5.5 Target Size (Enhanced), which is **AAA** and has the same inline exception. **Stricter than AA:** SC 2.5.8 asks for 24×24.
**Verify.** Playwright with `hasTouch: true` at ≤767 px: for every visible `button, a, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="switch"], [role="checkbox"]`, assert the union of `boundingBox()` and any `::before` hit-slop is ≥ 44 in both axes. Run against a production build, or exclude `[data-nextjs-*]`.

### UI-TOUCH-2 [must] — 24 px floor on pointer
**Assertion.** On a pointer device, every target is at least 24×24 CSS px, or a 24 px circle centred on it touches no other target and no other undersized target's circle. Links inside a sentence and unstyled browser controls are exempt.
**Source.** WCAG 2.2 SC 2.5.8 Target Size (Minimum) (AA).
**Verify.** Run axe `target-size` at 1280 px without `hasTouch`, then judge its "incomplete" results by hand.

### UI-TOUCH-3 [must] — Dense clusters do not steal taps
**Assertion.** On touch, no two controls' hit regions overlap, hit-slop included. A destructive control's region is at least 8 px from its neighbours'.
**Verify.** Playwright with touch emulation: for each pair of sibling controls assert that the hit regions do not intersect, and that the gap is ≥ 8 px when one deletes or discards. Then tap 1 px inside each facing edge and assert `document.elementFromPoint` returns the intended control.

### UI-TOUCH-4 [must] — Desktop density is not changed by a touch fix
**Assertion.** A rule added to satisfy a touch floor is gated on `@media (hover: none)` or `@media (pointer: coarse)`, so a mouse viewport renders the same before and after it.
**Verify.** Playwright screenshot diff at 1280 px without `hasTouch`, before and after the change: no difference.

### UI-TOUCH-5 [must] — Touch floors are gated on pointer capability, not width
**Assertion.** A touch tablet at ≥768 px gets the desktop layout and keeps 44 px targets. From 768 × 480 up, input type decides the control size, not width. A window under 768 wide or 480 high is the phone layout and uses touch sizes and 44 px controls, even with a mouse.
**Source.** `buttonVariants` in `web/src/components/ui/button.tsx`.
**How to write it.** The dense size is the base and the floor is the override: `size-9 [@media(hover:none)]:size-11`. The inverted form, `size-11 md:size-9`, is the failure, and it looks correct until a tablet opens it.
**Verify.** `rg -n '(size-11|min-h-11|h-11)[^"]*\b(sm|md|lg):(size-|min-h-|h-)' web/src` returns nothing. Playwright at 1024×768 with `hasTouch: true`: icon buttons measure 44 px and the two-pane shell is rendered.

### UI-TOUCH-6 [must] — Hover is never the sole affordance
**Assertion.** Any control revealed on hover on a pointer device is persistently visible (or reachable through a labeled overflow control) on a touch device, and is revealed by `:focus-visible` for keyboard users.
**How to write it.** Persistent visibility is the base and the hover hide is the pointer-gated override: `opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/x:opacity-100`. A width-gated hide (`md:opacity-0`) leaves the control invisible at rest on a touch tablet, which is this clause's failure. `rg -n '(md|sm|lg):opacity-0' web/src` must return nothing.
**Verify.** Playwright with `hasTouch: true`: assert message footer actions and conversation-row controls are visible without any hover event; then on desktop, Tab to the row and assert the same controls become visible.

### UI-TOUCH-7 [should] — Press feedback within 100 ms
**Assertion.** Every tappable control shows a pressed state within 100 ms of touchdown. Under `prefers-reduced-motion` the scale is dropped and a fill or brightness change remains.
**Source.** `buttonVariants` (`active:…scale-[0.96]`, `active:…brightness-[0.92]`, `active:duration-[70ms]`).
**Verify.** Computed style under `:active` shows a changed transform, background or filter with `transition-duration` ≤ 100 ms. With reduced motion, `scale` is unchanged and the background or filter still changes.

## 6. Motion and reduced motion — `UI-MOTION`

### UI-MOTION-1 [must] — Nothing animates in the periphery while the column streams
**Assertion.** While a message streams, nothing outside the message column runs a looping animation, except the indicator of another operation the user started, such as dictation or an upload. Finite transitions at the start and end of a turn are allowed.
**Verify.** Playwright: one second into a `SLOW:` turn, collect running `document.getAnimations()` whose `effect.target` is outside every `[data-testid="message-list-row"]`. Assert each has finite `effect.getComputedTiming().iterations`.

### UI-MOTION-2 [must] — Idle surfaces are still
**Assertion.** With no operation in flight and no user input, nothing on the surface is animating.
**Source.** Stricter than WCAG 2.2 SC 2.2.2 Pause, Stop, Hide (A), which reaches only motion lasting over five seconds beside other content.
**Verify.** Playwright: wait for `data-status="done"` plus 1 s, and on the welcome surface 1.5 s after load, then assert `document.getAnimations().filter(a => a.playState === 'running').length === 0`.

### UI-MOTION-3 [must] — Streaming has exactly one cadence
**Assertion.** At any instant during a turn, at most one streaming-status animation is running: the reasoning shimmer (`--animate-shimmer`) or the pre-first-token pulse (`--animate-pulse-soft`), never both, and neither runs after the turn resolves.
**Verify.** Playwright: poll `document.getAnimations()` through a turn and assert the count of running shimmer/pulse animations never exceeds 1 and reaches 0 on `data-status="done"`.
**New design.** The status animation is the activity indicator. A turn shows one at most, except that a research run shows one for each step that is running. In Compare, each column counts as its own turn. To check, count the running animations with infinite `iterations` in the turn, instead of the shimmer and the pulse, and assert that the count reaches 0 when the turn ends.

### UI-MOTION-4 [must] — Layout does not animate while content streams
**Assertion.** No size, spacing or radius transition runs on a message or code block while tokens arrive.
**Verify.** Playwright: during a stream, for each running animation inside `[data-testid="message-list-row"]`, assert that no keyframe key matches `/^(width|height|min|max|padding|margin|border.*(Radius|Width)|inset|top|left|gap|flex|grid)/`.

### UI-MOTION-5 [must] — Every animation ships with a designed static alternate
**Assertion.** Under `prefers-reduced-motion: reduce`, nothing loops and nothing moves or scales. A short opacity fade may remain. Each state the animation carried is still readable at rest.
**Source.** Decision 13; the reduced-motion block in `web/src/app/globals.css`, which rejects a universal `animation-duration: 0`. **Stricter than AA:** WCAG 2.2 SC 2.3.3 Animation from Interactions is **AAA**.
**Verify.** Playwright with `reducedMotion: "reduce"`: sample `document.getAnimations()` through a turn. Assert that each is finite and that its keyframes change only opacity or color. Assert the reasoning label has a solid color and the typing dot is visible.
**New design.** One indicator, opacity only, between 1 and 0.35 over 1.6 s, only while work runs, with status text beside it until the answer starts; after that the growing text and Stop show progress. UI-MOTION-3 says what counts as one. Nothing else loops, and nothing moves or scales. In the check, the indicator is the only animation that may be infinite, and its keyframes change only `opacity`.

### UI-MOTION-6 [must] — Reduced motion also covers scroll and disclosure
**Assertion.** Under `prefers-reduced-motion: reduce`, programmatic scrolls use `behavior: "auto"`, and drawer/dialog/collapsible transitions complete instantly while still flipping state.
**Source.** `web/src/app/globals.css` reduced-motion block (`scroll-behavior: auto !important`; `[data-slot="drawer-content"]`, `[data-slot="dialog-content"]`, `[data-slot="collapsible-content"]` at `transition-duration: 0ms`)
**Verify.** Playwright with `reducedMotion: "reduce"`: tap jump-to-latest and assert the scroll completes in a single frame; open the drawer and assert it is at its final transform on the next animation frame.

### UI-MOTION-7 [should] — Movement uses the token curves
**Assertion.** Every entrance and every transition of position, size or scale uses `--ease-ios-smooth`, `--ease-ios-sheet`, `--ease-ios-spring` or `--ease-welcome`. Color and opacity fades may use the framework default, and continuous spinners are linear.
**Source.** Decision 08; the easing tokens in `web/src/app/globals.css`.
**Verify.** `rg -n 'cubic-bezier\(|\bease-(out|in|in-out|linear)\b' web/src/components`: no hit is on a movement transition.
**New design.** Movement uses the shared springs instead of the easing tokens. A new gesture or press can interrupt any of them.

### UI-MOTION-8 [should] — One disclosure moves at a time
**Assertion.** No two disclosure surfaces (drawer, sheet, dialog, popover) are in motion simultaneously; one completes before the next begins.
**Verify.** Playwright: trigger a second disclosure while the first is animating and assert `document.getAnimations()` never contains two running disclosure animations in the same frame.
**New design.** The chat list may step aside in the same movement that opens the details panel or Compare. That is one change of layout.

## 7. Forms and the composer — `UI-COMPOSER`

### UI-COMPOSER-1 [must] — 16 px input floor on mobile
**Assertion.** Every `input`, `textarea`, `select` and `contenteditable` renders at a computed `font-size` of at least 16 px below the `md` breakpoint, and `user-scalable=no` is never used to suppress iOS zoom.
**Verify.** Playwright at 390 px: `await page.$$eval('input, textarea, select, [contenteditable]', els => els.map(e => parseFloat(getComputedStyle(e).fontSize)))`; assert every value ≥ 16. Separately assert the viewport meta contains no `user-scalable=no`.
**New design.** The 16 px floor holds on touch at every width.

### UI-COMPOSER-2 [must] — The composer is never covered by the keyboard
**Assertion.** On iOS Safari, with the software keyboard open and the composer at any height from one line to its maximum, the composer and its Send/Stop control remain fully visible above the keyboard, and tapping the composer does not yank the thread scroll position.
**Source.** Platform behaviour: the iOS software keyboard resizes only the **visual** viewport, so `dvh`/`svh`/`lvh` do not shrink and `visualViewport` is the primary mechanism.
**Verify.** **Manual, real device.** Chromium-only Playwright cannot prove this (`web/playwright.config.ts`). Run a real-device pass across multiple iPhone and iOS versions, at one line and at the composer's max height, in portrait and landscape.

### UI-COMPOSER-3 [must] — Send and Stop occupy the same slot
**Assertion.** The Stop control appears in the same position and at the same size as Send, is reachable without scrolling during streaming, meets the 44 px touch floor, and is styled neutrally.
**Source.** Decision 10. Stop is 44×44 px minimum on mobile.
**Verify.** Playwright: record the Send button's `boundingBox()`, send a message, assert the Stop control's box matches within 1 px, that its computed background is not the destructive token, and that it is in the viewport without scrolling.
**New design.** Stop is accent-filled, like Send.

### UI-COMPOSER-4 [must] — Enter does what the platform and the setting say, and IME wins
**Assertion.** With a hardware keyboard and "send on Enter" on, Enter sends and Shift+Enter inserts a newline. With the setting off, Enter inserts a newline and Mod+Enter sends. On touch, Enter inserts a newline and Send sends. During IME composition neither Enter nor Escape is intercepted.
**Verify.** Playwright: at 1280 px assert each of the first two behaviours. At 390 px with touch, press Enter and assert a newline and no request. Dispatch a `keydown` with `isComposing: true` during a stream and assert generation continues.

### UI-COMPOSER-5 [must] — Composer focus is the only ambient accent illumination
**Applies.** Live design only.
**Assertion.** The focused composer shows its focus-glow treatment, and nothing else on the working thread carries a persistent brand glow. The hero glow tokens resolve on the welcome surface only.
**Source.** Decision 07; Decision 16. The focused composer shows the brand edge only (`--focus-glow-edge`). The edge meets 3:1 against the page and the capsule fill in both themes.
**Verify.** Playwright: focus the composer in a thread and assert the focus-edge layer is visible. Assert that no element there has a `box-shadow` containing the resolved `--hero-glow-edge` or `--hero-glow-halo`.

### UI-COMPOSER-6 [must] — The software keyboard matches the field
**Assertion.** The composer's `enterkeyhint` names what Enter does there (`enter` where it inserts a newline, `send` where it sends). Autocapitalization and autocorrection suit prose, and the field grows to a bounded height and then scrolls inside itself.
**Verify.** Playwright: read the attributes on `[data-testid="composer-textarea"]` and compare `enterkeyhint` with the behaviour UI-COMPOSER-4 observed. Type 20 lines and assert the height stops growing and `scrollHeight > clientHeight`.

### UI-COMPOSER-7 [must] — A control with no route is absent or disabled, never silently dead
**Assertion.** Capability-gated composer controls (attach, mic, web search, reasoning effort, provider section) are hidden or visibly disabled with a one-line reason when no capable route is configured; none renders as an enabled control that does nothing.
**Source.** A control with no capable route is hidden or clearly labeled. UI-MOBILE-8 states the same rule for platform features.
**Verify.** Playwright against the fake-provider fixture with the capability off: assert the control is absent, or present with `disabled` and an adjacent explanatory string.

### UI-COMPOSER-8 [must] — Fields declare their purpose and accept paste
**Assertion.** Every field has a programmatic label. A field about the user carries the matching `autocomplete` token: `email`, `current-password`, `new-password`. No password, code or key field blocks paste or a password manager.
**Source.** WCAG 2.2 SC 1.3.5 Identify Input Purpose (AA), SC 3.3.2 Labels or Instructions (A) and SC 3.3.8 Accessible Authentication (Minimum) (AA). An API key is not one of 1.3.5's listed purposes, so `autocomplete="off"` is right for it.
**Verify.** Playwright on the auth and BYOK forms: assert a non-empty accessible name on each field, the expected `autocomplete` on each user field, and that a paste event fills each secret field.

### UI-COMPOSER-12 [must] — Every chat keeps its own draft
**Assertion.** Unsent text, files and tool choices are kept for each chat and return after a chat switch and a reload. An unsent new chat has a row marked "Draft" in the chat list, which can be opened and deleted. Deleting it asks first. A temporary chat's draft is never written to storage and never gets a row.
**Verify.** `web/tests/e2e/drafts.spec.ts` covers each part, including separate drafts per account.

### UI-COMPOSER-13 [must] — A tool lasts for one message
**Applies.** New design only.
**Assertion.** Web Search, JSON and Deep Research turn off after each send, unless a saved default turns them on. A new draft starts from the saved defaults. Turning a tool on, or its reset, never changes a default: only Settings does. Continue uses the tools of the answer it continues.
**Source.** Decision 24.
**Verify.** Playwright: turn each tool on, send, and assert it is off in the composer and in the next request. Reload and assert the default in Settings is unchanged. Repeat with a default that is on, and assert that the tool stays on.

## 8. Streaming and live regions — `UI-STREAM`

### UI-STREAM-1 [must] — The message body is never a live region
**Assertion.** No element containing streamed assistant text carries `aria-live`, `role="status"`, `role="alert"` or `role="log"`, directly or by inheritance.
**Source.** Decision 14.
**Verify.** Playwright during a stream: `await page.$$eval('[data-testid="assistant-message"]', els => els.some(e => e.closest('[aria-live], [role=status], [role=alert], [role=log]')))`; assert `false`.

### UI-STREAM-2 [must] — Exactly one polite status region
**Assertion.** One visually hidden `role="status"` region announces generation status. It is polite and atomic, and it carries discrete transitions only, never message text.
**Source.** `web/src/components/chat/live-region.tsx`; WCAG 2.2 SC 4.1.3 Status Messages (AA).
**Verify.** Playwright: `expect(page.locator('[role="status"][aria-live="polite"][aria-atomic="true"].sr-only:not([aria-label])')).toHaveCount(1)`. The exclusions matter: toasts, copy status and attachment status are separate, legitimate regions.

### UI-STREAM-3 [must] — Every turn transition is announced once
**Assertion.** Start, completion, stop, failure and a pause for approval each reach the status region once per turn in which they occur. The finished body is navigable but not read out automatically.
**Verify.** Playwright: record the region's text with a `MutationObserver` across a normal, a stopped, a `FORCE_ERROR:` and a `TOOL_APPROVE:` turn. Assert the sequences: "Generating response", then "Response ready", "Generation stopped", a failure message, or "Action needs your approval", with none repeated. The start message may end in a zero-width character that forces a re-announcement.

### UI-STREAM-4 [must] — A turn acknowledges itself within 150 ms
**Assertion.** A typing indicator is visible within 150 ms of send, is `aria-hidden` (the status region carries its meaning), and is gone before the same message shows content.
**Source.** `web/src/components/chat/typing-indicator.tsx`.
**Verify.** Playwright: time from the click to the indicator's first visible frame, ≤ 150 ms. Then assert it is detached before the first token appears.

### UI-STREAM-5 [must] — Auto-scroll never fights the reader
**Assertion.** If the user has scrolled away from the bottom, incoming tokens do not move the viewport; the jump-to-latest control appears instead, and tapping it re-pins to the bottom and resumes following.
**Verify.** Playwright: mid-stream, scroll up 400 px, record `scrollTop`, wait 2 s, assert `scrollTop` is unchanged and `getByRole('button', { name: 'Jump to latest' })` is visible; click it and assert following resumes.
**New design.** On send, the question goes to the top of the view. The page then never follows the answer, so nothing re-pins it. The jump control appears when the answer runs below the view and again when the user scrolls, and it may fade after about 2 seconds without scrolling. Tapping it goes to the end once. Assert that `scrollTop` stays the same from the moment the question settles until `done`. One exception: when the answer stops to wait for approval and its buttons sit under the composer, the list scrolls once to bring them out, unless the reader has scrolled, is pressing, selecting or using a menu or dialog, or has unread answer text above the card. Until the buttons show or are answered, jump-to-latest stays up and goes to them.

### UI-STREAM-6 [must] — No focusable control is invisible
**Assertion.** A control hidden at rest either leaves the accessibility tree and tab order, as jump-to-latest does at the bottom of a thread, or becomes visible the moment it or its group receives focus, as the message actions do.
**Source.** WCAG 2.2 SC 2.4.7 Focus Visible (AA); `web/src/components/chat/message-list.tsx`.
**Verify.** Playwright: at the bottom of the thread, assert jump-to-latest has `aria-hidden="true"` and `tabIndex === -1`. Then Tab through the surface and assert that the effective opacity of each focused control, multiplied up its ancestors, reaches 1 within 300 ms.

### UI-STREAM-7 [must] — Stop preserves partial output
**Assertion.** After Stop, the partial message remains rendered and actionable (copy, regenerate available), a neutral "Stopped" marker is shown, and nothing in the UI implies the partial content was lost.
**Verify.** Playwright: stop mid-stream, assert the message text length is unchanged after 1 s, assert the copy and regenerate controls are enabled, and assert the "Stopped" chip's computed color is not the destructive token.

### UI-STREAM-8 [must] — A half-arrived construct never flashes as raw markup
**Assertion.** During streaming, no frame shows an unclosed fence marker, a bare emphasis or backtick run, or a partial table row that the finished message renders as formatting. An unclosed math delimiter stays readable source until the closer arrives; a lone `$` does not rewrite later text.
**Scope.** Constructs the renderer supports, including `$$...$$`, `\(...\)`, `\[...\]` and conservative `$...$`. Code, prices and escaped `\$` stay literal.
**Verify.** Playwright: sample the streaming message's `innerText` every animation frame through a fixture with emphasis, a fenced block and a table. Assert that no sample contains a marker absent from the final text. Separately, send an answer that stops mid-formula and assert the source remains visible and `.katex` is absent until the closer arrives.

### UI-STREAM-9 [must] — A failed turn keeps its body and offers recovery
**Assertion.** When a live turn ends in `error`, the partial text stays rendered and a named recovery control is present and enabled, or shows a countdown to when it will be.
**Scope.** The live turn and the same turn after a reload. A failed turn is persisted, so its partial text, failed state, and recovery control survive a reload. An interrupted stream also resolves to `error`.
**Verify.** Playwright: send `FORCE_ERROR:` and wait for `data-status="error"`. Assert the message text is non-empty and its **Retry** control is enabled. Reload, reopen the conversation, and assert the same partial text and **Retry** control are still present.

### UI-STREAM-10 [must] — Continue grows the same answer
**Assertion.** Continue on a stopped answer adds to that answer. It creates no new question and no second answer, and the text already there stays. Its sources and attribution are joined, and its cost is one total.
**Scope.** Saved chats only. Stopped research continues in the same answer too.
**Verify.** Playwright: stop a `SLOW:` turn and press Continue. Assert that the number of `[data-testid="assistant-message"]` elements is unchanged and that the message contains the earlier text. `web/tests/e2e/streaming.spec.ts` covers this.
**New design.** A temporary chat does not offer Continue. Its text and other actions stay.

### UI-STREAM-11 [must] — Follow-ups answer a question the answer asked
**Applies.** New design only.
**Assertion.** Suggested replies appear only under an answer that ends by asking the user something, and they answer that question. Pressing one sends it and leaves the user's draft, files and tools alone. There are no generic follow-ups.
**Verify.** Playwright: assert no suggestions after an answer that asks nothing. After one that ends with a question, type a draft, press a suggestion, and assert that one request is sent and that the draft is unchanged.

## 9. Transparency surfaces — `UI-TRUST`

### UI-TRUST-1 [must] — Every assistant message carries attribution without hover
**Assertion.** 100% of finished assistant messages render the attribution component showing served model and tier, visible without hover, focus or expansion — including after a reload.
**Source.** Decision 12.
**Verify.** Playwright: send three turns, reload, and assert `getByTestId('message-attribution')` has the same count as `getByTestId('assistant-message')` and each contains the served model label with no pointer interaction.

### UI-TRUST-2 [must] — Any substitution reason renders a visible callout
**Assertion.** When a turn carries a non-null substitution reason, a visible callout names the requested model/tier, the served model/tier and the reason; it is not hover-only and not an error treatment.
**Verify.** Playwright against forced `rate_limited`, `auto_downgrade` and `capacity_reroute` fixtures: assert `[data-testid="attribution-substitution"]` is visible and its text contains requested, served and reason.

### UI-TRUST-3 [must] — No per-turn cost figure in the thread
**Assertion.** No finished answer shows a cost figure. Each offers a named, keyboard-reachable **View spend** item in its overflow menu that opens the spend breakdown. An agentic run's own meter and its approval estimate are the exception: they gate a running decision.
**Source.** `web/src/components/chat/message-actions.tsx`. It is a menu item because it opens a dialog, and because the same control repeated under every answer is the noise this clause exists to prevent.
**Verify.** Playwright on a finished turn: the attribution row contains no `$`. Open `[data-testid="message-actions-overflow"]`, click `[data-testid="view-spend"]`, and assert `[data-testid="spend-analytics-panel"]` is in the viewport.
**New design.** **View Spend** is in the chat's options menu, not under each answer.

### UI-TRUST-4 [must] — Cost that is shown labels its confidence
**Assertion.** Wherever a cost appears (spend breakdown, usage meter, picker prices, agentic run meter), an inexact figure is labeled as an estimate or as unavailable. A route with no published rate never shows an exact `$0.00`.
**Verify.** Playwright against a fixture with `costConfidence: "estimate"`: assert the figure is adjacent to an estimate label.

### UI-TRUST-5 [must] — Public share strips cost, tokens and memory, keeps model and web sources
**Assertion.** A public share shows the served model, any substitution, and the turn's web sources. No cost, token count, or memory count or id reaches the page or the API response behind it.
**Source.** `PublicAttribution` in `api/app/schemas/share.py`, which has no field to carry them.
**Verify.** Playwright: share a conversation whose turn rendered a sources panel and open the public page. Assert the model label and the sources panel are visible. Assert that neither the page HTML nor the share API response contains `costUsd`, `inputTokens`, `outputTokens`, `reasoningTokens`, `cachedInputTokens`, `breakdown`, `memoryApplied` or `memoryFactIds`, in camelCase or snake_case. When a non-web source type ships, extend this check.

### UI-TRUST-6 [must] — Transparency chrome is typographically first-class
**Assertion.** The attribution row uses the same font stack as the answer, one step down the ramp, with a muted-but-readable color meeting the 4.5:1 body threshold; it is not a smaller secondary stack.
**Verify.** Computed style: the attribution row's `font-family` matches the body's, its `font-size` is the `.ui-caption` step, and its color/background pair computes ≥ 4.5:1. Assert the same values on `web/src/components/share/public-attribution-row.tsx`.
**New design.** The step is the footnote size: 13 px on touch, 12 px with a mouse.

### UI-TRUST-7 [must] — The expand control is keyboard-reachable and named
**Assertion.** Any attribution or reasoning detail that expands does so via a real button with an accessible name and a correct `aria-expanded` state.
**Verify.** Playwright: `expect(toggle).toHaveAttribute('aria-expanded', 'false')`, press Enter, assert it flips to `'true'` and the panel is in the accessibility tree.

### UI-TRUST-8 [must] — The collapsed summary is sufficient
**Assertion.** The collapsed reasoning panel states the duration ("Thought for Xs"), and the collapsed attribution row states served model and tier — so the common case needs no expansion.
**Source.** Decision 09.
**Verify.** Playwright on a reasoning-bearing turn: assert the collapsed bar's text matches `/Thought for \d+/` and the attribution row's text contains the model label before any expansion.

### UI-TRUST-9 [must] — The user is told they are talking to an AI
**Assertion.** Before a user's first message, the welcome surface shows a `role="note"` with a non-empty name, whose text says that the responder is an AI and that answers may be wrong. A user who already has a conversation sees that same note once on the welcome surface, then it stays hidden on this device.
**Source.** Regulation (EU) 2024/1689 (AI Act), Article 50(1) and 50(5): people must be informed clearly, at the latest at the first interaction, unless it is obvious. Applicable from 2 August 2026. This clause is a UI check, not a legal opinion.
**Scope.** The placement is the welcome surface only (`web/src/components/chat/ai-disclosure.tsx`). A user with no conversations always sees it there. A user who already has conversations sees it once; `localStorage` key `olune.ai-disclosure.shown` records that this device has shown it, after the note has been on screen and the user leaves the welcome or the page unloads. The note does not follow the user onto another device, and it does not appear in a thread. Do not file its absence from a thread.
**Verify.** Playwright on a fresh session: assert `getByTestId("ai-interaction-disclosure")` is visible, has role `note` and a non-empty `aria-label`, and passes UI-COLOR-3. Send a message, start a new chat, and assert the note has count 0. Clear `olune.ai-disclosure.shown`, reload, and assert the note is visible on the compact welcome. Send another message, reload, and assert it has count 0.
**New design.** The note shows on every new chat, to every user. Ignore the once-per-device rule and its `localStorage` key.

### UI-TRUST-10 [must] — A temporary thread says so, always
**Assertion.** While a conversation is temporary, the thread shows a banner that names the mode, says the chat is not saved, and offers a control to leave it. No other banner may take that information away.
**Verify.** Playwright: start a temporary chat and assert `getByTestId("temporary-chat-banner")` shows all three. Repeat with `/api/status` mocked as `degraded`, and with `context.setOffline(true)`: the mode and the not-saved statement are still visible.
**New design.** No banner. The new-chat screen names the mode, says the chat is not saved and offers a way to turn it off: a Turn Off button on a phone, and the pressed "Temporary chat" button in the toolbar at 768 px and wider. In a thread, the title area always shows "Temporary Chat" and "Not saved", and New Chat is the way out. A notice never replaces that text.

Check the new-chat screen, then send a message and assert that the `h1` reads "Temporary Chat" with "Not saved" visible beside it. Repeat the thread check with `/api/status` mocked as `degraded`, and with `context.setOffline(true)`.

### UI-TRUST-11 [must] — The composer names the selected route before send
**Assertion.** The composer shows the currently selected tier before anything is sent, in a control whose accessible name contains that tier's label, and it follows a change of selection. Under Auto the correct label is "Auto"; what was served is UI-TRUST-1's.
**Verify.** Playwright at 1280 px and at 390 px: assert a visible `[data-testid="model-mode-trigger"]` whose `aria-label` contains the selected tier's label. Change the tier and assert the label follows.

### UI-TRUST-12 [must] — No reasoning means no panel and no affordance
**Assertion.** When a turn emits no reasoning, its message has no reasoning panel and no control to expand one.
**Source.** Decision 09.
**Verify.** Playwright: send `NO_REASONING:`. Within that message assert `getByTestId("reasoning-panel")` has count 0 and no control's name matches `/reasoning|thought/i`.

### UI-TRUST-13 [must] — A link in an answer shows where it goes and opens apart from the chat
**Assertion.** The user can see a link's destination host before anything opens. The destination then opens in a new tab with no `window.opener` and no referrer, and the chat stays where it was. The host shown is that of the real URL, not of the link text. A repeated host suffix is omitted only when the visible text itself is a URL or host whose host exactly equals that destination.
**Source.** The text comes from a model and can misstate its target. Answer links are real `a[target="_blank"]` elements with `rel` containing `noopener` and `noreferrer`. The real host is rendered beside the link text unless that text already names the same host. A mismatch, userinfo, lookalike, subdomain difference, or punycode/Unicode spelling still shows the real host. There is no confirmation step.
**Scope.** Links in `.chat-md`, including the public share page. Source chips and citation chips are out of scope.
**Verify.** Playwright: the fake provider emits no link, so fulfil `**/api/conversations/*/messages` with an SSE body containing `[the guide](https://example.com/docs/page)`, in the frame shape `web/tests/e2e/streaming.spec.ts` uses. Assert the link is an `a` whose visible text includes `example.com`, with `target="_blank"` and a `rel` containing `noreferrer`. Activate it, take the page from `context.waitForEvent("page")`, and assert `window.opener === null`, `document.referrer === ""` and an unchanged chat URL. Repeat the host assertion for `[paypal.com](https://evil.example/phish)`, which must show `evil.example`. A bare `https://example.com/docs/page` must not repeat `(example.com)`. `https://paypal.com@evil.example/phish`, a lookalike host, a subdomain difference, and a Unicode host spelling must still show the real host.

### UI-TRUST-14 [must] — One line sums up the work behind an answer
**Applies.** New design only.
**Assertion.** Reasoning, searches and tool calls collapse into one line above the answer, such as "Thought for 4 s · 3 searches · 1 failed". It counts only what happened, and a failure is always in it. It is a button that opens the steps and follows UI-TRUST-7.
**Scope.** With no reasoning, search or tool call there is no line, as UI-TRUST-12 requires.
**Verify.** Playwright on a turn with reasoning, on one with a successful and a failed search, and on `NO_REASONING:`. Compare the line with the steps it opens.

### UI-TRUST-15 [must] — Only an unusually costly message warns before send
**Applies.** New design only.
**Assertion.** The composer shows no running estimate. One line above the text, labeled as an estimate, appears only when the message would cost at least $0.05 and at least 10 times the user's median message. It never blocks Send.
**Source.** Decision 25. UI-TRUST-4 governs how the figure is labeled.
**Verify.** Playwright with stubbed prices and history: no line at $0.04, none at 9 times the median, and a line when both limits are met.

## 10. Error, empty and limit states — `UI-STATE`

### UI-STATE-1 [must] — Severity decides presentation
**Assertion.** An error appears where the action failed, with its recovery beside it. `info`, `warning` and a recoverable `error` never use the destructive color; only `fatal` does. A blocked send says why next to the composer or the failed turn, never in a toast alone.
**Source.** The `severity` union `info | warning | error | fatal`, shared by `api/app/errors.py` and `web/src/lib/apiClient.ts`.
**Verify.** Playwright: fulfil a send with an envelope of each severity. Assert the placement, and that only `fatal` resolves the destructive color.

### UI-STATE-2 [must] — Announcement role matches severity
**Assertion.** Non-urgent messages announce through `role="status"`. `role="alert"` is used only where the user must act at once. A stream error is announced once, when generation ends.
**Source.** WCAG 2.2 SC 4.1.3 Status Messages (AA).
**Verify.** Playwright: fulfil a send with a `warning` and with a `fatal` envelope. Assert the role on each and that live regions receive the error title once.

### UI-STATE-3 [must] — A wait shows how long, and ends by itself
**Assertion.** When the server gives a `retryAfterMs`, the surface shows a countdown computed from it, keeps Retry disabled until zero, and then enables it with no reload. Screen readers hear the wait when it starts and when it ends, not every second.
**Source.** WCAG 2.2 SC 4.1.3 Status Messages (AA) for the announcement; the retry footer in `web/src/components/chat/assistant-message.tsx`.
**Verify.** Playwright: fulfil a send with a 429 whose `retry_after_ms` is 5000. Assert the visible count drops within 2 s and Retry is enabled at zero. With a `MutationObserver`, assert the live region changes at most twice.

### UI-STATE-4 [must] — Limits warn before they block
**Assertion.** Below 80% of quota only the meter shows usage. From 80% a notice appears on the working surface, not only in Settings. From 95% it adds a way to continue, such as a cheaper tier or the user's own key. At 100% send is blocked with the reason, and no provider call is made.
**Source.** `BUDGET_WARNING_THRESHOLD_PCT` in `api/app/config.py` (default 0.8); `web/src/components/chat/usage-presentation.ts`.
**Verify.** Playwright: step the usage fixture through 79, 80, 95 and 100 and assert the pattern at each. An API test asserts that a turn at 100% makes no provider call.

### UI-STATE-5 [must] — Error copy leads with outcome and offers recourse
**Assertion.** Every user-visible error states what happened before why, offers one to three actions, does not blame the user for a provider failure, and does not suggest that visible partial content was lost.
**Verify.** Manual copy review of each envelope's `title`, `body` and `actions[]` plus the controls the surface adds, such as Retry.

### UI-STATE-6 [must] — The usage meter is exposed as a labeled value
**Assertion.** The meter has `role="meter"` or `role="progressbar"`, an accessible name, `aria-valuenow`, `aria-valuemin` and `aria-valuemax`, and an `aria-valuetext` with the human-readable detail.
**Source.** WCAG 2.2 SC 4.1.2 (A). ARIA defines `meter` for a level within a range and `progressbar` for task progress, so prefer `meter` in new code. The shipped `progressbar` is accepted.
**Verify.** Playwright: locate `[role="meter"], [role="progressbar"]` and assert each attribute is present and non-empty.

### UI-STATE-7 [must] — The empty state is one hero plus a small card set
**Assertion.** The empty/welcome state renders one hero element and a small set of prompt cards (3–4) — not a feature grid, capability wall, marketing copy or dismissable banner — and unmounts after the first send.
**Source.** Decision 11.
**Verify.** Playwright: on a fresh session assert the prompt-card count is ≤ 4; send a message and assert the welcome surface is detached and does not reappear in the same conversation.
**New design.** The new-chat screen shows only the product mark, one greeting, the composer and the AI note. It has no prompt cards and no API-key prompt, and nothing replaces them.

### UI-STATE-8 [must] — A self-dismissing toast waits for the user who is reading it
**Assertion.** A toast's timer pauses while the pointer is over it or focus is inside it. A toast that carries an action, or information shown nowhere else, does not dismiss itself.
**Source.** WCAG 2.2 SC 2.2.1 Timing Adjustable (A) applies when the toast is the only place to get the information or action. Pausing in every case is this document's stricter ruling. The timer is in `web/src/components/ui/toast.tsx`.
**Verify.** Playwright at 1280 px on a finished turn: activate "Branch in new chat", hover the resulting `info` toast for 6 s, and assert it is still visible. Move away and assert it closes. Repeat with focus on its "Dismiss notification" button. Code read: a record with `actions` resolves its duration to `null` at every severity.

### UI-STATE-9 [must] — Deleting stored data can be undone or is confirmed
**Assertion.** An action that permanently deletes something the user saved (conversation, project, tag, memory, template, key, account, share link) either offers undo or asks first, naming what will be deleted. One stray tap never destroys data.
**Source.** WCAG 2.2 SC 3.3.4 Error Prevention (Legal, Financial, Data) (AA).
**Verify.** Playwright: activate each delete control once. Assert that no `DELETE` request is sent until a second, explicit step, or that an undo control restores the item.

### UI-STATE-10 [must] — Unsaved text is never lost without asking
**Assertion.** Closing a settings form that has unsaved text asks "Discard Changes?" first. Leaving a temporary chat that has an unsent draft asks first too. The safe choice keeps the text and the surface as they were. With nothing unsaved, neither asks.
**Scope.** Every way out counts: Back, Escape, the close button, the backdrop and opening another chat. UI-MOBILE-7 covers the history side.
**Verify.** `web/tests/e2e/overlay-history.spec.ts` and `web/tests/e2e/drafts.spec.ts`.
**New design.** The rule covers every form in a dialog or sheet.

### UI-STATE-11 [must] — A slow load shows the shape of what is coming
**Applies.** New design only.
**Assertion.** The chat list, an opened chat and usage show grey bars once a load passes 200 ms, never sooner. The bars match the real layout, so content does not jump when it arrives. They are hidden from screen readers, and the load is announced once. A failure replaces them with what happened and Try Again, at the request's own time limit at the latest. The rest of the screen keeps working.
**Verify.** Playwright: delay each request by 100 ms and assert the bars never show. Delay it by 1 s and assert the bars show, one announcement, and no layout shift above 0.1. Fail it and assert that Try Again sends the request again.

## 11. Mobile viewport and safe areas — `UI-MOBILE`

### UI-MOBILE-1 [must] — `viewport-fit=cover` is set
**Assertion.** The document's viewport meta includes `viewport-fit=cover`, without which every `env(safe-area-inset-*)` resolves to zero.
**Source.** Shipped in the `viewport` export of `web/src/app/layout.tsx` (`viewportFit: "cover"`).
**Verify.** Playwright: assert the rendered `<meta name="viewport">` content contains `viewport-fit=cover`.

### UI-MOBILE-2 [must] — Edge-anchored chrome honors its safe-area insets
**Assertion.** Header, composer, sheets, drawer, command palette, banners and toasts apply the safe-area inset on every viewport edge they touch, so nothing sits under the notch, the home indicator or a landscape inset.
**Verify.** Playwright with the four `env()` values shimmed: assert each element's padding on each anchored edge is ≥ the inset. Confirm landscape on a real iPhone.

### UI-MOBILE-3 [must] — The bottom inset has a desktop floor
**Assertion.** Bottom-anchored chrome positions from `--bottom-inset` (`max(env(safe-area-inset-bottom), 1.5rem)`), so it never sits flush against the viewport edge on a device with no inset.
**Source.** `web/src/app/globals.css` `--bottom-inset`
**Verify.** `rg -n 'safe-area-inset-bottom' web/src/components` — a bottom-anchored surface using the raw inset instead of `--bottom-inset` fails unless it also supplies its own floor via `max()`.
**New design.** On a phone the composer sits 8 px above `env(safe-area-inset-bottom)`, whatever the inset is. At 768 px and wider it sits 16 px from the bottom of the window, except on a new chat, where it is under the greeting. The 1.5 rem floor does not apply at any width.

### UI-MOBILE-4 [must] — Full-height surfaces use `dvh`, never raw `vh`
**Assertion.** No app-shell or full-height surface sizes with raw `vh`; the shell uses `dvh`, with `svh`/`lvh` only where the specific behaviour is wanted.
**Source.** Sizing to `lvh` shows a white strip on iOS until first scroll. The shell uses `dvh`.
**Verify.** `rg -n '\b[0-9]+vh\b|h-screen' web/src` returns no hit on a layout surface.

### UI-MOBILE-5 [must] — Overscroll cannot reload the page or scroll what is behind
**Assertion.** `html` and `body` set `overscroll-behavior: none`, so a pull never reloads a streaming thread. Scrollers inside a drawer, sheet, dialog or popover set `overscroll-behavior: contain`. No surface adds pull-to-refresh to the conversation.
**Source.** The base layer in `web/src/app/globals.css`.
**Verify.** Playwright: assert the computed value on `html` and `body`, and `contain` on each scrollable element inside an open overlay.

### UI-MOBILE-6 [should] — Primary actions live in the thumb zone
**Assertion.** On mobile, Send, Stop and the tier picker sit in the bottom third of the viewport with the keyboard closed. New chat is there or in the drawer, never only in the top-right corner.
**Source.** Decision 10.
**Verify.** Playwright at 390×844 in a thread: assert the `boundingBox().y` of Send, Stop and the visible tier control is ≥ 2/3 of the viewport height, and that the drawer offers New chat.
**New design.** New Chat is at the bottom of the Chats screen. A second one may sit in a chat's toolbar.

### UI-MOBILE-7 [must] — Back closes the topmost overlay first
**Assertion.** With the mobile navigation drawer, a sheet, a dialog or the command palette open, Back closes the topmost overlay and stays on the chat. Nested overlays close one at a time, from the top. Closing by Back uses the same path as Escape, the close button and the backdrop, so a destructive confirmation is cancelled rather than skipped. If a settings form has unsaved text, Back, Escape, the close button and the backdrop ask “Discard Changes?” and keep the form open until the user discards or keeps editing. Closing an overlay by any of those paths leaves no stale history entry. Forward reopens the overlay that Back closed. A reload with an overlay open drops the leftover overlay entries so the next Back is not a no-op.
**Scope.** Drawer, sheets, dialogs and the command palette. History lives in one hook shared by those surfaces, separate from styling.
**Verify.** Playwright at 390 px: open Settings (or the palette), `page.goBack()`, and assert the overlay is closed and the URL is unchanged. Repeat with the drawer under Settings: the first Back closes Settings and leaves the drawer open. Open a delete confirmation, `page.goBack()`, and assert the item is still present. Type unsaved custom instructions, `page.goBack()`, and assert “Discard Changes?” is shown and Settings stays open. Close an overlay with Escape, then `page.goBack()`, and assert the chat URL is gone.
**New design.** There is no drawer. Back closes the top sheet, dialog or floating panel, and with none open it returns from the chat to Chats. Menus add no history entry.

### UI-MOBILE-8 [should] — Unsupported platform features are hidden, not broken
**Assertion.** On a platform where a capability is unavailable (Web Speech in an installed iOS PWA, web push in a Safari tab, haptics on iOS), the affordance is hidden or clearly labeled and the rest of the surface degrades silently.
**Verify.** **Manual** on the real platform, plus a code check that the capability is feature-detected rather than user-agent-sniffed.

## 12. Forced colors, contrast and transparency preferences — `UI-PREF`

### UI-PREF-1 [must] — Boundaries survive forced colors
**Assertion.** Under `forced-colors: active`, every glass surface and every flat-filled bubble keeps a visible boundary drawn with a system color keyword, not an inset box-shadow (which forced colors strips).
**Source.** `web/src/app/globals.css`, `@media (forced-colors: active)` block (restores `border: 1px solid CanvasText` on the glass utilities and on the user-message bubbles); WCAG 2.2 SC 1.4.11 Non-text Contrast (AA).
**Verify.** Playwright: `await page.emulateMedia({ forcedColors: 'active' })`; assert `borderTopWidth !== "0px"` on the composer capsule, dialog and user bubble, and screenshot for visual confirmation.
**New design.** Buttons, fields, cards and code blocks get the same 1 px `CanvasText` border. Selected items and the main button use `Highlight` with `HighlightText`.

### UI-PREF-2 [must] — Reduced transparency collapses glass to a solid surface
**Assertion.** Under `prefers-reduced-transparency: reduce`, no element has a `backdrop-filter`, and every former glass surface is opaque with a visible hairline.
**Source.** The `prefers-reduced-transparency` block in `web/src/app/globals.css`.
**Verify.** Playwright's `emulateMedia` has no option for this preference and ignores an unknown one, so a probe written that way passes while testing nothing. Use CDP: `(await context.newCDPSession(page)).send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] })`. With a dialog open, sweep every element and assert `backdropFilter === "none"`, then assert an opaque background on each `.glass-*` element.
**New design.** The live rule holds: every glass tint is fully opaque, and nothing has a `backdrop-filter`. The opaque tint fills the surface to its edge; no translucent rim remains outside it. There is no refraction, and it stays so when Increase Contrast is on too. Use the same CDP call. With a sheet or menu open, sweep every element and its `::before` and `::after` for `backdropFilter`. Then assert that `--lg-tint` and `--lg-tint-thick` resolve to colors with alpha 1, and that the tint layer of every glass surface paints one.

### UI-PREF-3 [must] — Increased contrast zeroes decorative atmosphere
**Assertion.** Under `prefers-contrast: more`, `--welcome-ambient` and `--hero-gradient` resolve to `none` and the hero glow tokens resolve to a no-op shadow, so no atmospheric wash erodes text contrast; glass fills densify rather than thinning.
**Source.** `web/src/app/globals.css`, `@media (prefers-contrast: more)` block; Decision 16.
**Verify.** Playwright with `{ contrast: 'more' }` emulated: assert the resolved value of `--welcome-ambient` and `--hero-gradient` is `none`, and that `--hero-glow-halo` is a transparent no-op shadow rather than `none` (it must stay valid inside a composed `box-shadow` list).
**New design.** Every glass tint is at least 96% opaque, with a solid black rim in light and a white one in dark. Text and accent colors get stronger. There is no atmosphere to remove.

### UI-PREF-4 [must] — Glass has a no-support fallback
**Assertion.** Where `backdrop-filter` is unsupported, glass surfaces fall back to an opaque `--card` / `--popover` fill retaining the shadow stack; no surface becomes transparent or illegible.
**Source.** `web/src/app/globals.css`, the `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` block.
**Verify.** Manual in a browser without `backdrop-filter` support, or by temporarily disabling the feature flag; confirm the composer capsule and dialog remain opaque and bounded.
**New design.** The fallback is the Reduce Transparency tints from UI-PREF-2.

### UI-PREF-5 [must] — Printing gives the whole conversation and nothing else
**Assertion.** Printing the live page hides the chrome (header, sidebar, composer, banners, toasts) and prints every message, first to last, on white, including the rows a virtual window leaves out of the DOM.
**Source.** The `@media print` block in `web/src/app/globals.css`.
**Verify.** Playwright: `page.pdf()` on a thread of more than 80 messages (`VIRTUALIZE_AFTER` in `message-list.tsx`; a shorter one never virtualizes). Assert that the extracted text has the first and last messages and not the composer's placeholder.

## 13. User-visible performance budgets — `UI-PERF`

### UI-PERF-1 [must] — Initial JS stays within budget
**Assertion.** The JavaScript in the built HTML of `/` is at most 430 KB gzip and 365 KB brotli. First-load CSS is at most 27.0 KB gzip. Streamdown is absent from those first-load scripts.
**Source.** `web/scripts/check-bundle-size.mjs`. The gate sums every script and stylesheet in the built HTML of `/`. The older Turbopack shell total is still printed and is not the first-load budget.
**Verify.** `cd web && pnpm build && pnpm check:bundle`. A PR that raises a budget says why.

### UI-PERF-2 [must] — Heavy renderers are lazy
**Assertion.** Mermaid, and any syntax highlighter or math renderer added later, stays out of the initial load and is fetched only when a message needs it.
**Verify.** Playwright network log: a plain-text turn requests no renderer chunk, a `MERMAID:` turn requests Mermaid, a `RICH_MARKDOWN:` turn requests the syntax highlighter, and a turn whose answer contains a closed formula requests the math renderer.

### UI-PERF-3 [must] — Core Web Vitals stay good
**Assertion.** At the 75th percentile of page loads, on mobile and on desktop separately, LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1.
**Source.** The Core Web Vitals "good" thresholds.
**Verify.** The product collects no field vitals (§15 C60), so only the lab proxy is decidable today: a Lighthouse mobile run for LCP and CLS, plus a Playwright probe that types in the composer during a stream and reads `event` timing entries. A lab pass is not evidence of the field value.

### UI-PERF-4 [must] — Streaming does not re-render per token
**Assertion.** Deltas are buffered and flushed at most once per animation frame, and the only movement they cause is the growth of the message itself.
**Source.** `web/src/lib/stream-client.ts`.
**Verify.** Playwright: during a stream, count `MutationObserver` callbacks on the last `.chat-md` against `requestAnimationFrame` ticks and assert callbacks ≤ ticks. Assert that no `layout-shift` entry names a node above the streaming message.

### UI-PERF-5 [must] — Bootstrap is bounded and offers a retry
**Assertion.** The first-paint bootstrap fetch is bounded by `BOOTSTRAP_TIMEOUT_MS`; on a stall, the surface shows a retry affordance rather than an unbounded spinner.
**Source.** `AGENTS.md`, "Debugging in production" item 1; shipped as `BOOTSTRAP_TIMEOUT_MS` in `web/src/components/chat/chat-thread.tsx`
**Verify.** Playwright: `page.route('**/api/bootstrap', r => {})` to hang the request; assert a retry control becomes visible within `BOOTSTRAP_TIMEOUT_MS` + 1 s and that clicking it re-issues the request.

### UI-PERF-6 [must] — Long threads are virtualized
**Assertion.** A thread past 80 messages renders a bounded window of rows, and scrolling it stays responsive on a mid-tier phone.
**Source.** `VIRTUALIZE_AFTER` in `web/src/components/chat/message-list.tsx`.
**Verify.** Playwright on 300 messages: `[data-testid="message-list-row"]` count stays under 80 while scrolling end to end, and with 4× CPU throttling no `longtask` entry exceeds 200 ms.

### UI-PERF-8 [must] — A message image defers its load and stays in the column
**Assertion.** Every image in a message or source list sets `loading="lazy"`. A message image is never wider than the reading column and shows a placeholder until its bytes arrive.
**Scope.** A model-supplied URL has no known dimensions, so exact space cannot be reserved. An image the app sizes itself sets `width` and `height`.
**Verify.** Playwright: send `RICH_MARKDOWN:`. Assert `loading="lazy"` on every `.chat-md img`, a `max-width` of `100%`, and a `background-color` that is not transparent.

### UI-PERF-9 [must] — A session's seams do not shift the layout
**Assertion.** From navigation through bootstrap, welcome, first send, stream and one second past `done`, layout shifts without recent input sum to at most 0.1.
**Source.** The CLS threshold. CLS proper is the worst burst, not the whole-session sum, so this is stricter. It covers the seams a page-load audit never reaches.
**Verify.** Playwright at 390×844 with touch and at 1280×800, in both themes, with `installClsObserver` from `web/tests/audit/probes.ts` installed before navigation. Assert the sum, and on failure report each entry's `sources`.

## 14. Visual craft and state completeness — `UI-CRAFT`

Sections 1–13 decide whether a screen works. This one decides whether it is made to one system, with every state drawn and nothing in the way of anything else.

### UI-CRAFT-1 [should] — Spacing sits on the 4 px grid
**Assertion.** Margins, padding and gaps between components resolve at the default root size to 0, 1 px or a multiple of 4 px. Inside a control or inline chip, multiples of 2 px up to 14 px are also allowed (§15 C38).
**Verify.** (1) `rg -nP '(?<![\w-])-?(p[xytrblse]?|m[xytrblse]?|gap(-[xy])?|space-[xy])-\[' web/src/components web/src/app/globals.css`: every hit is a composition with `safe-area-inset` or `--bottom-inset`. (2) The spacing probe in `web/tests/audit/probes.ts`, which `pnpm audit:ui` runs on every surface. Discard `auto` margins: their computed value is leftover space, not a chosen one.
**New design.** The steps are 4, 6, 8, 12, 14, 16, 20, 24 and 36 px. The phone's page margin is 18 px.

### UI-CRAFT-2 [should] — Radius comes from the token ladder
**Assertion.** Every rounded corner is a ladder step from `rounded-sm` to `rounded-3xl`, or its per-corner form, or `rounded-full`, `rounded-none` or `rounded-[inherit]`.
**Source.** The `--radius-*` steps in `web/src/app/globals.css`. Bare `rounded`, `rounded-xs`, `rounded-4xl` and arbitrary values compile to fixed lengths that ignore `--radius`.
**Verify.** (1) `rg -nP '(?<![\w-])rounded(-(t|r|b|l|s|e|tl|tr|br|bl|ss|se|es|ee))?(?=["'"'"'\x60\s;])' web/src/components web/src/app/globals.css`: discard comments. (2) `rg -nP '(?<![\w-])rounded(-(t|r|b|l|s|e|tl|tr|br|bl|ss|se|es|ee))?-(xs|4xl|\[(?!inherit\]))' web/src/components web/src/app/globals.css`. Both should be empty.
**New design.** A control's radius is half its height. Every other corner uses the one radius set for its kind of surface, such as card, menu or sheet. That radius may differ between phone, touch tablet and mouse.

### UI-CRAFT-3 [should] — Elevation is composed from shadow tokens
**Assertion.** Every `box-shadow` a component writes is a shadow token — `shadow-glass-*`, `shadow-float`, `shadow-pill`, `shadow-focus-*`, `shadow-hero-*`, `var(--focus-ring)` or a `glass-*` utility — or an arbitrary stack whose colors all come from a token `var()`, and never a stock Tailwind elevation utility (bare `shadow`, `shadow-xs` through `shadow-2xl`).
**Source.** `web/src/app/globals.css`, the shadow tokens in `@theme inline` (the glass stack, and `--shadow-float` / `--shadow-pill` as the "iOS-style elevation tokens")
**Scope.** UI-LAYOUT-4 decides *where* elevation may appear on the thread. This clause decides what elevation is made of, on every surface, dialogs included, where UI-LAYOUT-4 does not reach.
**Verify.** `rg -nP '(?<![\w-])shadow(-(xs|sm|md|lg|xl|2xl))?(?=["'"'"'\x60\s])' web/src/components` — a hit in a class string fails and a hit in a comment is discarded. `rg -n 'shadow-\[[^]]*(rgba?\(|#[0-9a-fA-F]{3})' web/src/components` returns nothing.
**New design.** Only things that float have a shadow. `--lg-shadow` is for controls and docked panels. `--lg-shadow-thick` is for menus, popovers, the command palette, sheets, dialogs, floating panels, and the phone composer once it has grown.

### UI-CRAFT-4 [should] — One icon family, drawn in the text's color
**Assertion.** Every icon inside a control is a Lucide glyph whose stroke or fill is the control's text color.
**Source.** Decision 05.
**Scope.** Vendored chrome counts when the vendor accepts an icon override. Diagrams and the brand mark do not.
**Verify.** (1) `rg -n '<svg' web/src/components` returns nothing, and `web/package.json` names no icon package besides `lucide-react`. (2) Playwright on a finished `RICH_MARKDOWN:` turn: every `button svg, a svg, [role="menuitem"] svg` has class `lucide`, and its computed `stroke` or `fill` equals the control's `color`.
**New design.** In lists of settings, the leading icon uses the accent while its label uses the text color.

### UI-CRAFT-5 [should] — Icons in one cluster share size and weight
**Assertion.** Within one control cluster — the app header, a message's action toolbar, the composer's control row, an open menu — every icon renders at the same box size and the same `stroke-width`, and that stroke width is between 2 and 2.25.
**Verify.** Playwright at 390 px with touch and at 1280 px. For each cluster root — `header`, `[role="toolbar"][aria-label="Message actions"]`, each open `[role="menu"]`, and the nearest common ancestor of `[data-testid="composer-more-actions"]` and `[data-testid="composer-send"]` — collect the visible `svg.lucide` descendants. Assert `new Set(svgs.map(s => s.getBoundingClientRect().width.toFixed(1))).size === 1`, and that the set of `parseFloat(getComputedStyle(s).strokeWidth)` values has one member between 2 and 2.25. The computed value is read, not the attribute, so a CSS override is caught.
**New design.** The stroke width is 1.9. Icon-only buttons in one cluster differ by at most 3 px in icon size. An icon beside text may be smaller, and small chevrons and checkmarks may be as heavy as 2.6.

### UI-CRAFT-6 [should] — Every control has distinct hover and disabled renderings
**Assertion.** On a pointer device every enabled interactive control changes visibly on hover in at least one of background, text color, border color, shadow, opacity, transform or text decoration, and every disabled control is dimmed to an opacity of 0.5 or less and ignores the pointer.
**Scope.** Focus-visible is UI-FOCUS-2's and pressed is UI-TOUCH-7's; this clause completes the set. Links inside `.chat-md` are excluded: they are prose, they carry an underline at rest, and their styling is Streamdown's. A control already in its selected state — `[aria-selected="true"]`, `[aria-current]`, `[data-state="active"]` — is exempt from the hover half, because its resting rendering is already the emphasized one.
**Verify.** Playwright at 1280 px without touch. For every visible, enabled `button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], [role="checkbox"]` outside `.chat-md` and not matching `[aria-selected="true"], [aria-current], [data-state="active"]`, snapshot the computed `backgroundColor`, `color`, `borderColor`, `boxShadow`, `opacity`, `transform`, `textDecorationLine` and `filter` of the control, its parent and each of its descendants, so a `group-hover` change painted on a child or a hover painted on a wrapper both count. Call `locator.hover()`, wait 350 ms (the longest shipped control transition is 280 ms), snapshot again, and assert at least one value differs. Then, for every `:disabled`, `[aria-disabled="true"]` or `[data-disabled]` control, assert that its own computed `opacity`, or that of the nearest ancestor carrying the disabled state, is ≤ 0.5, and that its `pointer-events` is `none` or its `cursor` is `not-allowed` or `default`.
**New design.** Full opacity, text and icon in `--label3`, and the base fill only if the control normally has a fill. It ignores the pointer.

### UI-CRAFT-7 [should] — An async action shows it is pending and cannot fire twice
**Assertion.** A control that starts a server round-trip other than a chat turn — branch, save, share, delete, key test — switches on activation to a pending rendering, disabled and showing a spinner or a pending label, and ignores further activation until the request settles.
**Source.** The shipped idiom in `web/src/components/chat/message-actions.tsx`, where Branch swaps to `Loader2` and "Branching" and sets `disabled` while `isBranching`.
**Scope.** A chat turn's own pending state is UI-STREAM-4's and UI-COMPOSER-3's, and this clause does not re-assert either.
**Verify.** Playwright on a finished turn. `page.route("**/api/conversations/*/branch", r => setTimeout(() => r.continue(), 2000))` and count requests to that URL. Activate the control named "Branch in new chat", opening the message overflow first if it lives there. Within 100 ms — a probe tolerance for one render, not a product value — assert the control is disabled (or `aria-disabled="true"`) and its accessible name reads "Branching". Activate it again, let the request settle, and assert exactly one request was made. Repeat the shape for every other async control a surface under review adds.

### UI-CRAFT-8 [must] — Hover and focus never move layout
**Assertion.** Hovering or keyboard-focusing any control leaves the layout box — offset position and size — of that control, its parent and its siblings unchanged, so hover and focus feedback is paint or transform only.
**Verify.** Playwright at 1280 px, over the same control set as UI-CRAFT-6. Record `[offsetLeft, offsetTop, offsetWidth, offsetHeight]` for the control, its parent and each of the parent's children. `offset*` ignores transforms, so the sanctioned micro-lift does not register. Hover, wait 350 ms, record again and assert equality. Repeat with keyboard focus reached by Tab. As a backstop, `rg -nP '(hover|focus|focus-visible|group-hover[^:\s"]*):(font-(medium|semibold|bold)|border-[0-9]|p[xytrblse]?-[0-9]|m[xytrblse]?-[0-9]|w-|h-|size-|text-(xs|sm|base|lg|xl))' web/src/components` returns nothing.

### UI-CRAFT-9 [must] — Overlays stack by the layer scale and stay on screen
**Assertion.** Every open overlay paints above the surface that opened it and lies inside the viewport at 320 px wide. Every z-index in component code comes from the documented layer scale.
**Source.** The z-index scale at the head of `web/src/app/globals.css`; WCAG 2.2 SC 1.4.10 Reflow (AA).
**Verify.** (1) `rg -noP '(?<![\w-])z-(\[[^\]]+\]|[0-9]+)' web/src/components`: every value is one of `z-0`, `z-10`, `z-20`, `z-30`, `z-50`, `z-[60]`, `z-[70]`, `z-[100]`. (2) Playwright at 320×568 with touch and at 1280×800: open in turn the message overflow, the composer's more-actions, the model picker, a conversation row's menu, and the theme menu inside Settings. Assert each open `[role="menu"]`, `[role="listbox"]` or `[role="dialog"]` is within the viewport ±1 px, and that `document.elementFromPoint` at its centre is inside it.
**New design.** The layer scale is 0 page, 3 edge fades, 20 toolbar, composer, jump button and notices, 24 chat list and details panel, 30 scrim, 31 sheets, dialogs and popovers, 33 toast, 36 command palette, 45 menus, 50 full pages, 70 tooltip, 80 skip link.

### UI-CRAFT-10 [must] — Floating chrome never covers resting content
**Assertion.** On the welcome surface, and in a thread scrolled to either end, no banner, status strip or floating control covers message text or the centre of a visible control.
**Verify.** Playwright with `devices["iPhone 13"]` and at 1280 px, with no toast on screen. For each prompt card, follow-up chip and message action, assert `el.contains(document.elementFromPoint(x, y))` at its centre. Then show each banner in turn, scroll to the top, and assert its box does not intersect the first message's. Repeat with the temporary banner stacked on the offline banner and on the degraded banner.

### UI-CRAFT-11 [must] — Status banners may stack with the temporary notice
**Assertion.** Offline and degraded never show together. The temporary-chat banner stays visible beside either of them, and the stack does not cover the first message or the composer.
**Source.** `web/src/components/chat/chat-thread.tsx` hides the degraded pill while offline and keeps the temporary pill mounted for the whole temporary chat. Toasts are transient and are not banners.
**Verify.** Playwright: mock `/api/status` as `degraded` and start a temporary chat. Assert `temporary-chat-banner` and `degraded-status-banner` are both visible. Repeat with `context.setOffline(true)`: assert `temporary-chat-banner` and `offline-banner` are both visible, and `degraded-status-banner` is not. At 390 px and at 1280 px, send a message, scroll to the top, and assert no visible banner intersects the first message or the composer.
**New design.** The temporary-chat text is in the title area, so it never stacks with a notice. Offline and degraded still never show together.

### UI-CRAFT-12 [should] — No large surface is pure white or pure black
**Applies.** Live design only.
**Assertion.** In both themes, no element covering at least 10% of the viewport has an opaque pure white or pure black background. Print and the opaque fallbacks (§15 C43) are out of scope.
**Verify.** Playwright at 390×844 and at 1280×800, in both color schemes, on the welcome surface, a thread, the open drawer and each dialog. For every element whose box, clipped to the viewport, covers ≥ 10% of it, paint its computed `backgroundColor` on a 1×1 canvas (which normalizes `oklch()`) and assert the pixel is neither `[255,255,255,255]` nor `[0,0,0,255]`.

### UI-CRAFT-13 [should] — One accent-filled control per view
**Assertion.** The page, and each open dialog or sheet, shows at most one control of 24×24 px or more filled with `--brand` or `--brand-fill`.
**Verify.** Playwright at 390 px and at 1280 px, in both themes, with a typed draft: on the welcome surface, a thread, a `TOOL_APPROVE:` turn awaiting approval, and each dialog. Normalize colors as in UI-CRAFT-12 and count the matching `button`, `a` and `[role="button"]` elements per view.
**New design.** At most two controls are filled with `--tint`: Send or Stop, and one main button, either on a card waiting for an answer or Try Again on a failed load. On the phone's Chats screen, New Chat takes the place of Send. An open dialog or sheet has at most one.

Count buttons whose own background, or that of a child or of the glass behind them, is `--tint`. Do not count the account picture, selected items or checkboxes.

---

## 15. Conflict and silence register

Read this before filing a defect: an entry here is already diagnosed. Remove a known failure when it is fixed.

### Rulings

**C38 — The spacing grid admits a 2 px sub-step inside controls.** Optical balance inside a chip or button needs it. Between components and in container gutters it does not apply. The audit harness implements the same predicate.

**C43 — The opaque fallbacks may be pure white.** Without glass, light-theme dialogs fall back to `--card` and `--popover`, which are pure white. A user who asked for less transparency gets a legible solid, so UI-CRAFT-12 does not apply. The new design has its own fallback, in UI-PREF-4.

**C46 — No rule for loading skeletons in the live design, copy casing, or empty states beyond the welcome surface.** Do not file these by taste. The clauses that cover any surface still apply to them. UI-STATE-11 covers loading in the new design.

**C50 — A target inside a sentence is as tall as its line.** A 44 px hit region in 28 px leading would steal taps from the lines above and below. An inline citation's touch region is at least 44 px wide and exactly its line box tall, never under 24 px. The new design's line is 26 px on touch. An inline text link keeps its natural width. Both WCAG 2.2 SC 2.5.5 and SC 2.5.8 exempt inline targets.

**C68 — In the new design, Safari shows glass without refraction.** Safari cannot bend a backdrop through an SVG filter, so there the edge is a brightened rim and a highlight. That is the design for iPhone, not a defect. Chromium may add refraction on top. Playwright's WebKit on Linux draws the blur in software, so its frame times only say whether there are too many or too large layers. They say nothing about iPhone speed, and its screenshots leave the blur out. Speed and contrast on an iPhone need a real one.

**C69 — In the new design, most text fields show focus with the caret alone.** The approved look has no ring there. This deviates from UI-FOCUS-8 and from Apple's guidance, which recommends a focus ring for text fields, so do not cite Apple for it. UI-FOCUS-2 lists the fields that have an outline whenever they are focused. Increase Contrast and forced colors add it to all the others.

### Known failures

The clause is right and the code has yet to follow.

| ID | Clause | What fails |
| --- | --- | --- |
| C60 | UI-PERF-3 | No field vitals are collected. |

Fixed: C29 (UI-LAYOUT-8, arrows that did not mirror in right-to-left) and C65 (UI-TYPE-2 and UI-TYPE-4, a serif card title and composer text below the touch floor). Their ids are not reused.

---

## 16. Running a review

1. Read section 15, and settle which design the PR changes (section 0).
2. List the renderings the surface has: light, dark, keyboard, screen reader, touch, reduced motion, reduced transparency, increased contrast, forced colors and print. They are renderings of one UI. A PR that adds or changes a surface shows evidence for each it affects, in that PR.
3. Walk sections 1–14 in order. Skip one only when the surface has no instance of it, and say so.
4. File each `[must]` failure against its clause ID. For each `[should]` deviation, ask for the reason in the PR.
5. On a PR that adds a dependency or a component, run `pnpm check:bundle` (UI-PERF-1) and the coverage gate described in `AGENTS.md`.
6. What this document cannot decide goes to section 15, not to the reviewer's taste.
7. For a review that spans surfaces, run `pnpm audit:ui` in `web/` first (see `web/README.md`, "UI audit"). It captures every surface at five viewports in both themes and writes probe results to `web/test-results/audit/probes.md`. A probe hit is a lead to check against the clause, not a finding.
