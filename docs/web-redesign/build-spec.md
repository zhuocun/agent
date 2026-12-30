# Glassbell web redesign: build spec

One design for phone, tablet and desktop, released together. The interface is English only.

- **Prototype:** `docs/web-redesign/index.html`. The bar at the top picks a screen size and a state. It needs no server or network.
- **Phone baseline:** `docs/ios-redesign/index.html`, with its name and mark changed and the example prompts removed. Below 768 px the look is that file. This text and the prototype were checked against each other. **Section 15 settles every question the builders raised, area by area; read your area there first.** Where the two differ, the prototype wins for look, layout and visible wording. This text wins for accessible names, test ids, the chat list's Tab stop on touch (section 5), the ring on text fields under Increase Contrast (section 2) and anything settled in section 15. If you find another difference, report it so both can be corrected.
- **Primitives:** Base UI with the prototype's springs, as decided in `internal/ui-library-choice.md`.
- **Source checked:** `main` at `4b4df51`. File and line references are for that commit.
- **Text and data:** the models, prices, effort names and descriptions in the prototype are the ones to build (section 15, Model and effort). The names and prices of Claude and OpenAI models come from the API. The figures in sample chats and usage are samples.
- **Dividing the work:** section 13 covers the flag, what to build first, and who owns each file and behaviour.

## 1. Layouts

| Window | Chat list | Conversation | Details panel (sources, research) |
| --- | --- | --- | --- |
| Under 768 wide, or under 480 tall | Its own screen; the phone stack | Full screen | Sheet |
| 768 to 1023 | 264 px beside the chat | Column up to 680, which is 640 of text and 20 px of padding on each side. Composer up to 720 | 340 px. Floats over the chat under 908; beside it from 908 |
| 1024 to 1439 | 280 px | Same | 340 px beside the chat |
| 1440 and up | 300 px | Same, centred | 380 px beside the chat |

**When space runs out, the list steps aside first.** The conversation is never squeezed below 480 px (700 in Compare, 560 beside the details panel). So the list hides:

- when the details panel opens between 908 and about 1200 px. Under 908 the panel floats over the chat and the list stays. In Compare it floats under 1048
- when Compare opens below about 972 px, or its sources open beside the columns

It returns when that closes. While it is aside, the button at the top left floats it over the chat; a press outside or Esc closes it. The reader's own choice to hide the list is kept separately.

**A floating list or details panel is temporary.** It may cover the composer. It closes as soon as the reader presses the conversation, toolbar or composer, or moves keyboard focus there. The press still does its job, so one tap on the composer closes the panel and starts typing.

**Resizing across 768 px** keeps the open chat, the draft, the reading position and any open page.

| Part | Phone | 768 and up |
| --- | --- | --- |
| New chat | Greeting in the middle, notice and composer at the bottom | Greeting and composer just above the middle, notice at the bottom. On the first send the composer glides down |
| Menus | Grow from the button | Smaller menu at the pointer or button. Submenus open to the side |
| Model picker | Sheet | Popover by its button, 360 px wide, 8 px above or below it. See "Model and effort" in section 15 |
| Settings | Sheet with pages | Dialog, 880 × 660 at most, with a 236 px section list |
| Forms, sign-in | Sheet | Dialog, 400 to 460 px. Save and Cancel at the bottom right |
| Share | Sheet | Popover by its button, 380 px wide |
| Compare | One answer at a time, with a switch | Two columns up to 1160 px, a model menu over each |
| Search | On the Chats screen. ⌘K with a keyboard goes there too | Command palette, 640 px, with filters |
| Row actions | Swipe or long press | Options button on every row, right-click, swipe or long press |
| Toast | Under the toolbar, centred | See "Toast position" in section 4 |

### New chat

The screen holds four things: the mark, the greeting, the composer and the AI notice. There are no example prompts, and nothing replaces them.

| | Phone, and any window under 768 wide or 480 high | 768 × 480 and up |
| --- | --- | --- |
| Mark and greeting | The bell alone, no tile, 58 px high. One centred group, 16 px between them, centred in the space between the toolbar and the notice | The same group, 26 px above the composer |
| Composer | At the bottom, as in every chat | Under the greeting, up to 720 px wide. Space above the group to space below the composer is 5:6 |
| AI notice | Centred, 28 px above the composer | Centred, 16 px from the bottom of the pane |
| Keyboard open | The composer rides on the keyboard. The notice stays 28 px above it, and the greeting re-centres in what is left, in step with the keyboard | Everything re-centres in the space above the keyboard |
| Long draft | The composer grows upward to its limit; the greeting and notice move up with it | The composer grows down into the space below first, then the greeting moves up. It never reaches the notice |

**Keyboard open, in a chat with answers.** When the keyboard opens and the end of the last answer is visible or within 60 px of its resting place above the composer, chat and phone Compare scroll in the same frame as the composer, only as far as needed to keep that end where it was, using up any blank space first. Otherwise the page does not move; text that arrives later never scrolls it, and closing the keyboard adds no scroll. "The end" is the end of the last answer with its footer and follow-ups, not the blank space below it. While approval buttons are waiting and in view, their bottom edge counts as the end. After the keyboard closes they may rest higher, where the page ends.

- Greeting and notice lines are balanced, so neither leaves a single word on its own line.
- If it does not all fit, the page scrolls behind the composer. This happens at the largest text sizes with the keyboard open, and in a phone held sideways with a very long draft.
- The first send fades the greeting and notice out in .2 s.
- The notice shows on every new chat. Today someone who already has chats sees it only once.

## 2. Tokens

### Names

Copy the token block at the top of the prototype's style sheet, from `:root` to `.rt.ic.dark`, into `globals.css`, inside the flag's selector (section 13), and keep its names. **One exception:** rename `--scrim` to `--lg-scrim`, because the live design already has a `--scrim`. It holds every colour, glass and shadow value for light, dark, Reduce Transparency (`.rt`), Increase Contrast (`.ic`) and a picture on screen (`.pic`). The tables below are for reading and review.

### Colour

| Token | Light | Dark |
| --- | --- | --- |
| Page | `#f3f4f8` | `#000` |
| Grouped page (Settings) | `#f2f2f7` | `#1c1c1e` in sheets |
| Cell in Settings, sheets and dialogs | `#fff` | `#2c2c2e` |
| Cell elsewhere; code | `#fff` | `#1c1c1e`; `#141519` |
| Approval, plan, questions and research cards | `#fff` | `#1a1b1f`, not the code colour |
| Cell in a popover | white 55% | `rgba(200,204,225,.13)` |
| Panel (list, details; opaque) | `#f4f5f9` | `#212226` |
| Text | `#000` | `#fff` |
| Secondary text | `#5c5c62`; on glass `#3c3c43` | `#aeaeb6`; on glass `#dcdce4` |
| Tertiary, never for text | `#8a8a90` | `#7c7c84` |
| Accent and text on it | `#1b4b8f`, `#fff` | `#f2dfa7`, `#1c1707` |
| Question bubble | `#dde6f4` | `#25282f` |
| Red | `#b8001b`; on glass `#9e0016` | `#ff8c87`; on glass `#ff9d98` |
| Green, orange | `#0a7031`, `#8f4700` | `#4ad968`, `#ffb35c` |
| Separator | `rgba(60,60,67,.2)` | `rgba(120,120,132,.4)` |

Where Increase Contrast differs:

| Token | Light | Dark |
| --- | --- | --- |
| Secondary, tertiary text | `#3a3a3f`, `#5c5c62` | `#d8d8de`, `#aeaeb6` |
| Accent | `#0d2f63` | `#ffedb8` |
| Red; on glass | `#a30016`; `#8a0012` | `#ffa19d`; `#ffb3b0` |
| Green, orange | `#00561f`, `#6e3500` | `#7bea92`, `#ffcb8a` |
| Separator | black 50% | white 55% |
| Glass tint, controls / thick | white 96%, 98% | `rgb(10,10,12)` 96%, `rgb(12,12,14)` 98% |
| Glass rim | `#000` | `#fff` |

### States

| State | On a page, cell or card | On glass and panels |
| --- | --- | --- |
| Base fill of a button, segment or field | `--fill`: `rgba(118,118,128,.13)`; dark `rgba(120,120,128,.26)` | `--lg-fill`: `rgba(60,60,80,.10)`; dark `rgba(200,204,225,.13)` |
| Hover, mouse only | `--fill` on something that has no fill. A filled button keeps its fill at brightness .93; dark 1.12 | `--lg-fill` for rows and sources; `--lg-fill2` for controls. Exception: the composer's model button uses `--lg-fill`, because with chat text behind it `--lg-fill2` takes High and Max below 4.5:1 |
| Pressed | `--fill` on cells and icon buttons; brightness .88 on filled buttons | `--lg-fill`, or `--lg-fill2` with a mouse. Toolbar icons go to 55% opacity |
| You are here: open chat, settings section, chosen source, highlighted result | `--fill2`: `rgba(118,118,128,.22)`; dark `rgba(120,120,128,.38)` | `--lg-fill2`: `rgba(60,60,80,.17)`; dark `rgba(200,204,225,.21)` |
| Chosen option | Checkmark in the accent, never a fill alone | Same |
| Disabled | Full opacity, text and icon in `--label3`, and `--fill` only if the control normally has a fill. It ignores the pointer | Same, with `--lg-fill` |

"You are here" also sets `aria-current`. Under Increase Contrast it gets a 2 px inset outline in the text colour. A chosen source also fills its number with the accent, so it never looks like a hovered one.

### Focus

**One ring: 3 px in the accent, 2 px away from the control, following its corners.** It shows for the keyboard only.

- **Inside a container that clips,** the ring moves in: `outline-offset: -3px`. This covers rows in cards, menus, lists, tables, code headers, and any pane that takes focus itself.
- **First and last rows** of a card take the card's corner radius, so the ring follows the curve.
- **Buttons in the composer** use an offset of 0, because the composer clips at its edge.
- **Text fields show only the text caret:** message, search, sign-in, settings and edit fields. Apple recommends a ring there, so this is our own deviation.
- **Under Increase Contrast and forced colours, every text field also shows the 3 px outline.** The prototype does this only for forced colours.
- **Outlined whenever focused, in every setting, at offset 0:** the date and amount filters in search, and the answer fields in the questions before research. No outline at rest. The outline is 3 px, drawn with `outline` and not `box-shadow`, which forced colours removes.
- **A focused control is never under the toolbar or composer.** Every scrolling pane sets `scroll-padding-block`: toolbar height plus 20 px at the top, plus 52 when a notice shows; at the bottom, the composer's live height plus 68, which also clears the jump button. Dialogs use 78 and 20, or 84 at the bottom when Save and Cancel are pinned there.
- **Attachments, sheets and dialogs** also need one line of script: when Tab moves focus into one, call `scrollIntoView({block:'nearest',inline:'nearest'})`. Browsers do not scroll to a control that is already partly in view.

### Type

System font: `-apple-system, "SF Pro Text", Inter, system-ui`. Code: `ui-monospace, "SF Mono", Menlo`. No serif. Sizes are size/line height in px.

| Style | Touch, and the phone layout with a mouse | Mouse, 768 × 480 and up |
| --- | --- | --- |
| Large title | 34/41 | 26/32 |
| Title 1, 2, 3 | 28/34, 22/28, 20/25 | 23/29, 19/25, 17/23 |
| Body, headline | 17/22 | 15/22 |
| Answer text | 17/26 | 15/23 |
| Callout, subhead | 16/21, 15/20 | 14/20, 13/18 |
| Footnote, caption | 13/18, 12/16 | 12/16, 11/14 |

Touch follows Apple's Dynamic Type table from XS to AX5; the mouse scale grows in the same ratio. **Text you read has no upper limit.** The Status title is capped so its longest word fits the screen. **Text inside a control stops where the control still works:**

| Text | Stops at |
| --- | --- |
| Toolbar, composer and menu controls; list search, account and install rows; Settings section names | 23 px |
| Chat title beside its toolbar (768 and up); project under it | 23 px; 15 px |
| Dialog title, and the title of a question that asks for confirmation | 28 px. Confirmation titles wrap, also inside a very long word |
| Key caps | 15 px |
| Icons under an answer | 30 px on touch, 22 px with a mouse |

From AX1, follow-up questions stack as plain blocks, because WebKit measures them one line too short in a grid. Names wrap instead of being cut, and a mouse-size chat row puts its date under the title.
Text fields stay at 16 px or more on touch, so Safari does not zoom in.

### Space, radius, size

- **Space:** 4, 6, 8, 12, 14, 16, 20, 24, 36. Page margin 18 on the phone. Panels sit 8 px from the window edge.
- **Radius:** the table below. A control's radius is half its height.
- **Controls:** 44 px on touch at every width. With a mouse, at 768 × 480 and up, 36 px in toolbars, 32 px in menus and 24 px at the least. From that size, input type decides (`hover: none` or `pointer: coarse`), not width. A window under 768 wide or 480 high is the phone layout and uses the phone's 44 px controls and type, even with a mouse.

| Corner radius, px | Phone | Touch, 768 and up | Mouse |
| --- | --- | --- | --- |
| Composer | 26, or 28 once it has grown | 26 | 26 |
| Question bubble | 22 | 22 | 19 |
| Code; approval and plan cards; attachment | 16; 22; 16 | Same | Same |
| Settings card | 26 | 26 | 16 |
| Menu; its rows | 30; full width | 22; 9 | 14; 9 |
| Sheet, part height / full height | 36 / 38 at the top | – | – |
| Dialog; popover; palette | – | 26; 22; 22 | 26; 22; 22 |
| Chat list and details panel | – | 20 | 20 |
| Chat row; source; settings section; palette result | – | 14; 14; 10; 11 | 10; 14; 10; 11 |
| Tooltip | – | – | 9 |

### Shadow

Only things that float have one. Each also has a hairline: 0.5 px of `--lg-edge`, `rgba(16,26,56,.2)`; dark `rgba(0,0,0,.55)`.

| Token | Used by | Light | Dark |
| --- | --- | --- | --- |
| `--lg-shadow` | Toolbar, composer, jump button, notice, toast, docked panels | `0 1px 2px rgba(10,16,34,.08), 0 8px 24px rgba(10,16,34,.14)` | `0 1px 2px rgba(0,0,0,.4), 0 6px 24px rgba(0,0,0,.5)` |
| `--lg-shadow-thick` | Menus, popovers, palette, sheets, dialogs, floating panels, and the phone composer once it has grown | `0 2px 6px rgba(10,16,34,.08), 0 18px 56px rgba(10,16,34,.24)` | `0 2px 8px rgba(0,0,0,.4), 0 20px 60px rgba(0,0,0,.7)` |

The inner light (`--lg-inner`) and rim (`--lg-rim-a`, `--lg-rim-b`, 1.25 px) are in the token block.

### Stacking order

| Layer | `z-index` |
| --- | --- |
| Page; edge fades | 0; 3 |
| Toolbar, composer, jump button, notice | 20 |
| Chat list and details panel | 24 |
| Scrim; sheets, dialogs, popovers | 30; 31 |
| Toast | 33 |
| Command palette | 36 |
| Menus, including those opened from a dialog | 45 |
| Full pages: shared chat, status, not found | 50. A menu opened from one, such as Change theme, still shows above it |
| Tooltip | 70 |
| Skip link, while focused | 80 |

This scale is for the new components only. The current one, at the top of `globals.css`, stays for the current components until cleanup.

## 3. Glass

One material, from back to front: shadow, blurred backdrop with a tint, rim, inner light, content. Glass is for controls and things that float. Messages, code, tables and settings content are never glass, and glass never sits on glass.

| Value | Light | Dark |
| --- | --- | --- |
| Tint, controls | white 26% | `rgb(44,46,56)` 36% |
| Tint, thick surfaces | `rgb(249,249,252)` 60% | `rgb(36,37,44)` 64% |
| Backdrop | saturate 2, contrast .66, brightness 1.17 | saturate 2, contrast .74, brightness .84 |
| Tint while a picture is on screen, controls / thick | white 78%, 88% | 80%, 92% |

### What blurs, and by how much

| Surface | Phone | 768 and up |
| --- | --- | --- |
| Toolbar buttons | 6 px, plus a 0.6 px rim | No blur |
| Composer | 6 px; 18 px once it has more than one line or an attachment | 18 px |
| Jump button, notice, toast | 6 px | 6 px |
| Top fade | 3.5 px full width, plus 8 px over the middle 70% | No blur; a fade of the page colour |
| Bottom fade | 7 px over its lower 54% | No blur; a fade of the page colour |
| Menus, popovers, palette | 18 px while open | 18 px while open |
| Sheets | 18 px, then opaque at full height | Dialogs are opaque |
| Chat list, details panel | None | None, docked or floating |
| Rim (`blur(.6px)`) | Yes, without refraction | No; the rim keeps its light and tint |

Rules for the build:

- At 768 and up, only the composer and the jump button blur at rest. That is two layers and 4 to 6% of the window.
- Never blur a full-height surface, and never put one blur inside another.
- A layer at zero opacity still costs a frame. Hide unused edge fades with `visibility: hidden`.
- Keep the number of layers and their area low.
- Do not rebuild glass on streamed text. Keep it out of the message tree.

### Cost, against the 80 ms limit

**Run the 80 ms check headless, and read it as a layer budget.** Playwright's WebKit 26.4 on Linux does draw `backdrop-filter` in headless frames, which a headless video shows. It does not draw it in screenshots or in a real window. So a check in a real window cannot see the filters at all, and a screenshot cannot show the glass.

**The number says nothing about iPhone speed.** Here the blur is drawn in software; an iPhone draws it on its graphics chip. In the review's test about 10 of 13 ms came from having the layers and about 3 ms from the blur. The same applies to the drop from 143 to 53 ms in `internal/web-performance-baseline.md`. The figures below are from headless runs, so they include the blur.

| p95 while streaming and scrolling | WebKit | WebKit, filters off |
| --- | --- | --- |
| Approved iPhone file, 390 wide | 233 ms | – |
| Phone layout in the web prototype, 390 | 141 ms | 75 ms |
| 768 | 62 ms | 36 ms |
| 1024 | 57 ms | 35 ms |
| 1280 | 69 ms | 45 ms |
| 1440 | 89 ms | 69 ms |

Medians of 7 runs. They vary a lot: the seven phone runs ranged from 103 to 306 ms. Chromium held 17 ms, a full 60 frames a second, at 390 and 1440 with and without it. That was on an unthrottled computer.

- **Keep the 80 ms check in headless WebKit.** The phone and 1440 miss it today. Missing it means "too many or too large layers", not "slow on an iPhone".
- **Set the real limit on an iPhone.** Measure the first working build there before changing the approved look.
- Fewer and smaller blurred layers remain the right rule in either case.

### Without refraction

Safari cannot run SVG displacement as a backdrop, so **iPhone users see the bevel version**. Judge the design by it. It keeps the blur, tint, inner light and shadow, and draws the edge with a 4.5 px brightened rim and a 1.25 px highlight. Refraction is an extra in Chromium only, tested with `CSS.supports('backdrop-filter','url(#x)')`.

| Setting | What changes |
| --- | --- |
| Reduce Transparency | Opaque tints. No blur, no refraction. The opaque tint fills the surface to its edge; no translucent rim remains outside it. Opaque with Increase Contrast on too |
| Increase Contrast | Tint 96 to 98%, solid black or white rim, darker text colours |
| No `backdrop-filter` | Use the Reduce Transparency tints. `CSS.supports` is not proof that a browser draws it |

## 4. Components and states

Every control has rest, hover (mouse only), pressed, focus, disabled and, where it applies, selected. The values are in section 2, "States" and "Focus". Hover never moves anything.

| Component | States and rules |
| --- | --- |
| Chat row | Rest, hover, open, menu open, renaming, selected, draft, running. With a mouse, hover or keyboard focus swaps the time for an options button. On touch at 768 and up, every row shows a 44 px options button at its right edge: a plain ellipsis in secondary text at 72%, no fill until pressed. It moves with the row when swiped. Right Arrow opens the same menu. Hidden while selecting. The phone keeps swipe and long press |
| Composer | Empty, typing, multi-line, attachments, search on, off or not possible, one-message tools on, dictating, sending, streaming, offline, blocked. Grows to 40% of the window, then scrolls |
| Question | Rest, editing. Selectable text |
| Answer | Thinking, streaming, done, stopped, failed, rerouted. Streaming redraws only the growing block, so selected text and scrolled code stay put |
| Approval, research plan, questions before research | Waiting, answered, skipped. Every question is optional |
| Research run | Running, partial, done, over budget. Details open in the side panel at every width from 768; on the phone the card expands in place |
| Compare column | Each answer has its own work line, searches, citations, sources, model line and Copy; see "Web Search" in section 15. Waiting, searching, streaming, done, stopped, failed. Stopped keeps any text and its Copy button, then shows "You stopped this response." and Try Again. With no text there is no Copy and no model line, so the column is never blank. Failed looks the same, with the error sentence. Try Again reruns that column only |
| Source | Grouped cells in the phone sheet, separate rows in the wide panel. The whole row is one link. Rest, hover, chosen. Chosen has the stronger fill and an accent number |
| Menu | Mouse, arrows, Home, End, first letter. Hover opens submenus and allows a diagonal path |
| Dialog and sheet | Clean, unsaved, saving, failed. Closing with unsaved text asks first |
| Palette | Recent, results, filtered, nothing found |
| Tooltip | 0.5 s on hover, at once on keyboard focus, never on touch. Shows the shortcut |
| Notice | Offline, degraded. Stays under the toolbar until the cause ends or it is closed |
| Toast | A plain message leaves after 3.2 s and waits while the pointer or focus is on it. One with an action has a close button and stays until it is used, closed or replaced (UI-STATE-8). "Reading aloud" lasts as long as the reading. Announced once |
| Install row | Offered, instructions (iOS), dismissed |

### Toast position

| Situation | Where |
| --- | --- |
| Phone | 8 px under the toolbar, centred. Under the notice when there is one |
| 768 and up | The same, centred on the conversation, not the window. It fades in over the last 12 px |
| 768 and up, dialog open | At the top of the window, level with the toolbar, centred on the window, above the dialog |

It never covers the chat title, the toolbar or the composer. It may cover the first lines of the conversation, which scroll.

### Waiting for data

The app only has "Starting your session…" today. The prototype has these under "Loading".

| Waiting for | Shows | If it fails |
| --- | --- | --- |
| The session | "Starting your session…" in the conversation; bars in the list | "Can't Reach the Server", or "Taking Longer Than Usual", with Try Again. As today |
| The chat list | A group label and eight rows of grey bars. Search and New Chat work | "Couldn't Load Your Chats", with Try Again, in the list. New Chat still works |
| A chat | Its title at once, then one question and two paragraphs of grey bars. The composer keeps its draft | "Couldn't Load This Chat", with Try Again. The list still works |
| Usage | The period switch, then one card for the chart and one for the models | "Couldn't Load Usage", with Try Again |
| A shared chat | The page header, then one question and two paragraphs of grey bars | "Couldn't Load This Conversation", with Try Again |
| Platform status | The page header, then bars for the heading and one card | "Couldn't Load Platform Status", with Try Again |

- **Grey bars appear only after 200 ms.** A fast answer never flashes them. Data already on the device shows at once.
- **They match the real layout,** so nothing jumps when the content arrives.
- **Look:** `--fill`, radius 6, fading between 100% and 50% every 1.6 s. Still under Reduce Motion.
- **For a screen reader,** the bars are hidden and "Loading chat" is announced once.
- **Give up** at the request's own time limit, never later.

### Forced colours (Windows contrast themes)

Under `@media (forced-colors: active)`, the system removes shadows, tints and the glass. Draw everything with borders and system colours:

| Part | Drawing |
| --- | --- |
| Glass, dialogs, code, cards, question bubbles, buttons, fields, meters | `Canvas` with a 1 px `CanvasText` border. No glass layers, no `backdrop-filter` |
| Behind the toolbar and composer | Solid `Canvas`, with a line under the toolbar |
| Open chat, chosen source, settings section, focused menu item, selected segment or tag, checked box, switch that is on, main button | `Highlight` with `HighlightText`, and `forced-color-adjust: none` on that element |
| Focus | 3 px `Highlight` |
| Disabled; links | `GrayText`; `LinkText` |
| Icons | The colour of the text beside them |

**Behaviour that changes from today:**

- **Continue** extends the same answer. It does not start a new bubble.
- **Follow-ups** appear only when the answer ends by asking the reader something. Pressing one sends it.
- **Cost:** no running estimate. One line appears above the text, "About $0.24 to send, well above your usual", only when a message costs at least $0.05 and at least 10 times the reader's median. It uses the chosen model's price at that moment, so it doubles at DeepSeek's peak hours. Web Search does not change it (section 15, Web Search).
- **Web Search** needs an account. Signed in, it is on by default and stays on after every send. Turning it off in the composer lasts for that chat. Only Settings changes the default.
- **Deep Research and JSON Output** apply to one message, then turn off. Defaults saved in Settings switch them on for the first message of a new chat only.
- **A new question** goes to the top of the view, and the page does not chase the answer.

### Where the remaining web features live

| Feature | Place |
| --- | --- |
| Command palette | Search field above the list, or ⌘K / Ctrl+K. The phone has no palette: ⌘K opens search on Chats |
| History filters | Filters button in the palette: project, tag, model, date, cost |
| Shortcuts and key caps | Settings, Keyboard Shortcuts. Keys also show in menus and tooltips |
| Install | Row above the account; dismissible. Settings, General keeps it |
| Questions before research | In the conversation, before the plan |
| Read-aloud speed and voice | Settings, Chat Defaults |
| Default model and effort | Settings, Chat Defaults, the first group. A project can set its own default model |
| Models on the reader's own key | The model picker, Other Models |
| Web Search default | Settings, Chat Defaults, its own switch under Default Model and Effort |
| Saved defaults for Deep Research and JSON Output | Settings, Chat Defaults, "Already On in a New Chat" |
| What a chat cost | Chat options, View Spend, which opens Usage and Spend |
| Markdown, Word, PDF | Chat options, Export |
| Shared chat, status, not found | Full pages with a plain header |

### Example prompts: what the build removes

**The new new-chat screen never has them.** It is a new file that does not read `suggestions`. The current screen keeps them until the flag is on for everyone, so the removals below belong to the cleanup, not to area C's pull request.

The web and the API deploy separately, and the current page reads `suggestions.length` without a check. So clean up in two releases: first the web stops reading `suggestions`, then the API stops sending it. Leave a gap between the two, because a tab still open from before the first release would fail.

**1. Web, after the flag is on for everyone**

| File | Remove |
| --- | --- |
| `welcome-screen.tsx` | The `suggestions` and `onPromptSelect` props, `SUGGESTION_ICONS`, `Prompt`, `PROMPTS`, `bootstrapPrompts`, `fallbackPrompts`, the "Suggested prompts" list and the icon imports only it uses |
| `chat-thread.tsx` | `const suggestions` (`:4682`) and the two props passed to `WelcomeScreen` (`:4926-4927`). **Keep `handlePromptSelect`** (`:2127`): the follow-up questions use it at `:5048` |
| `types.ts`, `apiClient.ts` | `PromptSuggestion` (`types.ts:713-721`, and the mention in the comment at `:727`), its import and the `suggestions` field (`apiClient.ts:25`, `:43`) |
| `mock-data.ts:30`, `install-app-row.tsx:24` | The mentions in comments |
| `web/scripts/shoot.mjs:91` | The step that presses an example |
| `account-data.spec.ts:39` | The test that presses an example, and the header comment about it |
| `bootstrap.spec.ts:51` | It waits for the "Suggested prompts" list to know the page is ready. Wait for the greeting instead |

**2. API, after the web cleanup is live**

| File | Remove |
| --- | --- |
| `app/suggestions.py` | The whole file |
| `schemas/tier.py:101`, `schemas/bootstrap.py:11`, `:19` | `PromptSuggestion` and the `suggestions` field |
| `routes/bootstrap.py:27`, `:63` | The import and the value |
| `tests/test_bootstrap.py:65`, `:173-175` | The assertions on it |
| `bootstrap.spec.ts:74` | The check that the response has `suggestions` |
| Six web specs | `suggestions: []` in the stubbed responses: `cost-and-reasoning`, `message-list`, `model-popup-persistence`, `provider-selection`, `settings`, `spend` |

**Not part of this:** follow-up questions (`follow-up-chips.tsx`), prompt templates and slash commands are separate features and stay.

## 5. Keyboard and focus

Default shortcuts and all rebinding rules stay as shipped.

- **The list is one Tab stop, with a mouse and on touch.** In the prototype each row on touch is its own stop; do not copy that. Arrows, Home and End move; Enter opens; F2 renames; ⌘/Ctrl-click and Shift-click select.
- **Esc** closes only the top layer.
- **Focus** goes into a dialog and returns to the button that opened it. A citation moves focus to its source and back.
- **An opening panel must be visible from its first frame.** If it is hidden for even one, focus is lost and Esc stops working.
- **Landmarks:** a skip link, one navigation named `Conversation history`, one main area, one details panel.
- **Order in the page:** skip link, chat list, toolbar and title, conversation, composer, details panel, then overlays. The prototype draws its toolbar and composer together after the conversation; the build should follow this order.

**Headings:** exactly one level-one heading, and no skipped level.

| Page | `h1` | Below it |
| --- | --- | --- |
| Open chat | The chat's title in the toolbar | "Chats" is `h2` and its date groups `h3`. An answer's own headings start at `h2`; so do approval and plan cards and the details panel title |
| New chat | The greeting | Same |
| Compare | "Compare"; hidden visually at 768 and up | Same |
| Chats on the phone | "Chats" | Date groups `h2` |
| Starting; session failed | The product name, hidden visually; the failure title | – |
| Dialog or sheet | Starts again at its own title, `h2` | `h3` |

## 6. Motion

Springs, given as response in seconds / damping. All can be interrupted.

| Movement | Phone | 768 and up |
| --- | --- | --- |
| Menu | .34 / .8, grows from its button | .24 / 1, closes in .16 |
| Sheet; dialog or popover | .42 / .86 | .28 / 1, closes in .2 |
| Screen change | .44 / 1 | Cross-fade |
| List or details panel | – | .38 / 1. Text moves sideways once and does not re-wrap on each frame |
| Composer height | .32 / .9 | .32 / .9; first send .46 / .9 |
| Palette | – | .24 / 1 |

**Reduce Motion:** nothing travels; changes are immediate or a short fade. The activity indicator pulses, so work never looks stalled. Set transitions to `0s`, not to a very short time on every element: with a short time, a container that reappears becomes visible one level at a time, and Safari drops the focus just returned to a button inside it.

## 7. Phone layout inside Safari

Choose "iPhone 17 Pro, in Safari" in the prototype.

- **Height:** 402 × 714 with Safari's toolbar, 402 × 874 installed. Use `100dvh`. The app scrolls inside its own panes, so the toolbar stays put.
- **Bottom inset:** `env(safe-area-inset-bottom)` is 0 while the toolbar shows and 34 px when installed. The composer sits 8 px above whichever applies.
- **Edge swipe:** the outer 30 px belongs to Safari and works through browser history. The app's own swipe starts inside that. Installed, the app owns the whole width.
- **No double animation:** if `popstate` reports `hasUAVisualTransition`, skip ours.
- **Back** closes the top sheet, dialog or panel, then leaves the chat. Menus add no history, as today. Extend `use-overlay-history.ts`; the address stays `/`.
- **Tint:** Safari colours its bars from the page background, not `theme-color`. Keep closed overlays at `display: none`.

## 8. Contrast

Text meets 4.5:1. Icons and large text meet 3:1. Lowest measured values:

| | Phone | 768 and 1280 |
| --- | --- | --- |
| Text, light / dark | 4.95 / 4.71 | 4.70 / 4.67 |
| Icons and large text, light / dark | 3.43 / 3.37 | 3.43 / 3.37 |
| With Increase Contrast, text | 5.95 | 4.90 |

Measured from screenshots of every state, over real content and over solid black, white, red, blue, yellow and stripes. The phone was measured in Chromium, with refraction and with the bevel version that Safari shows. The wide layouts were measured in Chromium and WebKit.

**The phone still needs one check in real Safari.** WebKit screenshots on Linux leave out the blur, so the measurement could not cover the phone's glass there. In those pictures the phone's light tint alone is not enough: the lowest text falls to 1.25:1. The wide layouts pass even then. Until an iPhone is available, WebKitGTK 2.52 in a real window does draw the glass and can be used to check it by eye.

**Pictures need one extra rule.** Over a fully black picture in the light look, the approved glass falls below AA (2.2:1 for Undo in a toast). The earlier iPhone check missed this because its test backgrounds were never drawn. While a picture is on screen, the glass uses the denser tints in section 3, and the phone's top fade hides 90 to 95% of what is behind it. Nothing else about the approved look changes. To see it, choose "Dark picture behind the controls".

## 9. Name and mark

**The name is Glassbell. The approved mark is Swing, in Pearl:** an amber glass bell with a blue clapper. The installed icons put it on a tile, white in light and near-black in dark. Inside the app it stands alone, with no tile. Use the files in `docs/brand/final/` and follow `docs/brand/brand.md`, which has the colours, clear space, a file-by-file replacement table and three code edits (manifest, service worker version, `metadataBase`). Do not use `docs/brand/reserve/`.

**The name and the icon change together with the new look, in the same release.** Do not ship one before the other. New components use the new name and mark from the start, because only the flag shows them. Icons, the manifest, page titles and link previews cannot follow a flag, so they change in the release pull request.

**One definition.** The prototype holds the mark once, in `BRAND`. In the build, use one `Brand` component and one name constant.

**No layout depends on its shape.** The mark sits in a fixed slot and is scaled to fit: 58 px high in the greeting (54.65 wide), and 24 px high by at most 132 px wide in page headers. Square, tall and very wide test marks moved nothing else. The interface keeps its night blue and moonlight accents; amber appears only in the mark.

**The greeting shows the bell alone.** Draw it 58 px high, centred, with 16 px under it, at every width. It has no tile, corner radius, hairline or shadow, and it is the same with Increase Contrast, Reduce Transparency and larger text. In light, use `logo/bell-light.svg`: its rim is deep amber `#A95600` instead of white, because a white rim disappears on the page colour. The page headers (`lockup-light.svg`) and the light launch image have the same rim colour; in the launch image the rim is thinned to 2 px of the file, so it matches the greeting on a phone. In dark, use `logo/bell-dark.svg`, which is the same drawing as `symbol-dark.svg`. Hide it from screen readers; the greeting beside it is the heading.

| Place | Shows | Size | File in `final/` | Where today |
| --- | --- | --- | --- | --- |
| New chat greeting | Bell alone, light and dark | 58 high, 54.65 wide | `logo/bell-light.svg`, `bell-dark.svg` | `welcome-screen.tsx` |
| Shared chat, status and not-found headers | Mark and name together, linked to home | 24 px high, up to 132 wide | `logo/lockup-light.svg`, `lockup-dark.svg` | `public-conversation-view.tsx:127`, `platform-status-view.tsx:84`, `not-found.tsx:20` |
| Browser tab | Mark drawn for small sizes | 16, 32 | `favicon/favicon.svg`, `favicon.ico` | `src/app/icon.png` |
| iOS home screen | App icon, square corners | 180 | `web/apple-icon.png` | `src/app/apple-icon.png` |
| Android and desktop install | App icon | 192, 512, 512 maskable, 512 monochrome | `web/icon-*.png` | `public/icon-*.png`, `manifest.ts:45-63` |
| iOS launch screen | Launch image, light and dark | 1170 × 2532 | `web/splash-*.png` | `public/splash-*.png` |
| Shared link preview | Share image | See the file | `web/opengraph-image.png` | None today |

**The bell does not swing while an answer is written.** `brand.md` offers that motion; this design leaves it out, for three reasons:

- The approved screens have no mark in the conversation, so it would add one beside every answer.
- A bell swinging 54° without stopping, next to text being read, pulls the eye away. WCAG 2.2.2 would also ask for a way to pause it.
- Progress is already shown by the small activity indicator, the status text and the Stop button. Streaming is also when frames are scarcest.

If it is wanted later, use it where nothing is being read, such as the launch screen, and keep it still under Reduce Motion.

**The name as text:** page titles, manifest and install text (`layout.tsx:30-37`, `manifest.ts:7-8`, `install-app-row.tsx:44`), "Message Glassbell" (`messages.ts:12-13`), the AI notice, settings copy, loading and error text (`chat-thread.tsx:431` and `:4677`), and the share, status and not-found titles.

**Removed by this design:** the name above the list (`sidebar.tsx:1761`) and above the greeting (`chat-thread.tsx:4847`). The mark does not appear in the list or the chat header.

**Keep exactly as they are.** Changing these would sign people out, lose drafts and settings, or break links:

- the web address `olune-agent.vercel.app`, the API address, and the Vercel and Fly project names
- the session cookie, `sid`
- saved data: the `olune-offline` database, and the `olune.preferredProviderId`, `olune.tts.*`, `olune.ai-disclosure.shown` and `olune.install-hint.dismissed` keys
- internal names: the `olune-shell-` and `olune-runtime-` caches, `oluneOverlays` in history, `olune:stream`

"Message Glassbell" is longer than before. At the largest text sizes on a phone the placeholder shows only "Message"; the field keeps its full name for VoiceOver.

## 10. What the current app or API does not support

| In the design | What it needs |
| --- | --- |
| Deep Research and JSON Output turn off after each message | Client. See the owners in section 13 |
| Web Search stays as set in each chat | Client: the choice is kept on the device. See section 15, Web Search |
| Web Search only for people who are signed in | API: refuse it for guests and report `webSearchUnavailableReason: "guest"`, apart from `supportsWebSearch`. Merged in [#502](https://github.com/zhuocun/agent/pull/502) |
| Deep Research only for people who are signed in | API: refuse it for guests on every path and report `deepResearchUnavailableReason: "guest"`; `agenticEnabled` stays the feature flag. In [#506](https://github.com/zhuocun/agent/pull/506). Any signed-in account can use it, also a free one, on the platform's key. Neither the Pro plan nor the reader's own key is needed |
| Choosing a model | API: requests, chats, preferences and projects take a model id in place of a tier id. Bootstrap lists each model with its provider, short and full name, price now, whether it needs an account, whether it is available, and what it can read |
| Effort | API: `off`, `low`, `high` or `max`, saved for the person; unset until they choose. Each model reports the efforts it takes, and the request leaves effort out for a model that reports none. Check this for every configured OpenAI model: some refuse the parameter, and today's default never sends it |
| Old choices | API: read a stored tier as in "Old choices" in section 15. Keep reading them until no chat, default or project holds one |
| V4 Pro needs an account | API: refuse it for guests on every path, Compare, edit and regenerate included. It does not need the Pro plan, so `tier_requires_pro` must not apply to it |
| One switch when a model fails | API, in [#578](https://github.com/zhuocun/agent/pull/578): V4 Pro is answered once by V4.1 Flash, on the same key and at the same effort. V4.1 Flash goes to Claude Haiku, then OpenAI. Claude and OpenAI models go to DeepSeek first. **Not in it yet:** skip a model that can't read the image or file in this message. Today it answers from the text alone. See "When a model fails" in section 15 |
| Naming both models on a switched answer | API: on the answer and on its shared copy, `modelId`, `servedModelLabel`, `effort` and `isByok` describe the model that answered. `requestedModelId` is the one asked for, and `substitution.reasonCode` the reason. **Two new fields,** stored with the answer: `requestedModelLabel`, because a model can leave the list, and `requestedEffort`, empty if that model has no effort setting. #578 has the other fields but not these two. Without them, take the name from the model list by its id, and leave out "It ran at High, not Max." |
| The error after a failed switch | API: `MODEL_UNAVAILABLE` names the model asked for, not the one that stood in. New in its `meta`: `triedModelId` and `triedModelLabel`, absent if nobody could take over. Its text is in "Errors" in section 15. Drop `fallbackModelId` here and keep it on `SIGN_IN_REQUIRED` |
| Effort on the attribution line | API: store the model name and the effort with each answer. `served_model_label` exists today; effort does not |
| Deep Research on V4.1 Flash | API: use it for planner, workers and answer, whatever the chat's model is |
| Peak prices | API: report the price now and when it changes. The client must not work out Chinese public holidays |
| The draft on screen survives signing in to an existing account | Client: today only a new chat's draft is carried over, and it is dropped if the account has one |
| Web Search on for people who never chose | Approved: the saved default is unset, on or off, and unset means on in the new design only. The migration turns today's saved off into unset. See `internal/web-search-default.md` |
| "Answered without live sources" only after a search that found nothing | API: today `requested` is true whenever search was allowed, even if none ran |
| Follow-ups only from a question in the answer | Client. Remove the generic pair |
| Cost warning | Client: prices exist; the reader's median comes from loaded chats |
| Swipe back, sheet dragging, refraction, type sizes | Client |
| Questions before research, research plan | Built, but behind `AGENTIC_CLARIFY_BEFORE_PLAN` and `AGENTIC_PLAN_APPROVAL` |
| Compare | Client only. Results are not saved, as today. Each of its two requests now sends `webSearch` for its own side |

**Already built.** Keep these and only restyle them:

- **Drafts (#482):** text, files and tools are kept per chat. The list shows a Draft row. Unsaved text and temporary drafts ask before they are lost.
- **Continue in the same answer (#483):** a stopped answer grows in place. Its sources, receipt and total cost are joined.
- **Resume stopped research (#483):** also in the same answer. It runs another research pass, keeps the finished text and shows one summed cost. It works only if the request says Deep Research, and today that comes from the composer's switch. Once Deep Research turns off after a send, **Continue must reuse the stopped answer's own mode and tools.**
- **Not in temporary chats:** the API refuses Continue there with a 400, yet the current app still shows the button. In the new design, do not show Continue in a temporary chat. Keep the text and the other actions.

Sample data, billing, camera, file picking and sign-in are simulated in the prototype. Keep the real ones.

## 11. Decisions and conflicts

**To settle on a real iPhone, with the first working build:** frame time and contrast of the phone's glass. No lab here can measure either in Safari. If it is too slow, first replace the top fade's two blurs with a fade of the page colour, as on wide screens. If that is not enough, the composer and buttons need denser, unblurred glass, which visibly changes the approved look and would need zhuocun's approval.

**`docs/design/UI_STANDARDS.md` needs edits before the build,** because the approved design differs:

| Rule | Design |
| --- | --- |
| Decisions 01, 03 and 02: OKLCH tokens, iOS-blue accent | Night blue and moonlight, section 2 |
| Decisions 07 and 16: composer glow, serif greeting, gradient | None of the three |
| UI-CRAFT-12: no pure black | Dark page is `#000` |
| UI-STREAM-5: follow the bottom until the reader scrolls | The question is pinned to the top and the page never follows |
| UI-LAYOUT-4: no resting shadow in messages | Met; questions stay flat |
| UI-TRUST-1, -8: the attribution line shows model and tier | The model and its effort, the effort in its own type and colour. An old answer shows only the model recorded with it |
| UI-TRUST-2: a substitution names the requested tier | It names the model that answered, the model asked for and the reason. An old answer says another model answered, without the old tier name |
| UI-TRUST-11: the composer shows the tier, and "Auto" | It shows the model and its effort at every width, also on a phone at rest. There is no Auto |
| Usage notices at 95%: "a cheaper tier"; the thumb-zone rule: "tier picker" | A cheaper model; model picker |

C29 (arrows in right-to-left) and C65 (small text on attachments) were fixed in #481. Keep both working: directional arrows mirror under `dir="rtl"`, and no text on touch is below 12 px at the default text size.

## 12. The seven minor items from the review

| Item | Result |
| --- | --- |
| 1. Dead strip at the left edge | Fixed: the strip is gone |
| 2. Streaming clears selected text | Fixed |
| 3. Jump button covers text | Fixed: moved to the right |
| 4. Answer menu too long | Fixed: speed and voice are in Settings, Chat Defaults; spend is in chat options |
| 5. Reduce Motion freezes the indicator | Fixed: it pulses |
| 6. Stop is slow while thinking | Fixed: immediate |
| 7. Tapping a swiped-open row opens the chat | Fixed: it closes the row |

None declined.

## 13. Dividing the build

**Build the foundation first, and merge it before the rest starts.** After that the areas below can run at the same time, because no file and no behaviour has two owners.

### The flag

Every merge to `main` goes live, so the new design stays behind one flag, off by default. The foundation owns it. **One release pull request turns it on for everyone, at every screen size.** No area turns it on.

| Subject | Rule |
| --- | --- |
| Turning it on for review | `?glass=1` turns it on and `?glass=0` off. The choice is kept in `localStorage` under `olune.glass`. No server setting |
| When it applies | Before the first paint, as the theme does, by setting `data-glass` on `<html>`. A hook, `useGlass()`, gives components the same answer |
| New UI | New files beside the current ones, named with `-glass`: `sidebar.tsx` stays, `sidebar-glass.tsx` is new. No branches inside current components |
| Where the two meet | Only where a component is mounted: in `app-shell.tsx`, `chat-thread.tsx` and the route pages. Load the new files on demand, so people with the flag off do not download them |
| New tokens | Only under `:root[data-glass]`, and `.dark`, `.rt`, `.ic` and `.pic` inside it |
| Current tokens, stacking scale, `glass-*` utilities and components | Unchanged until cleanup. Fix bugs in them as usual |
| Behaviour changes | Behind the same flag. With it off, the app behaves as today |

**Cleanup is a separate pull request after the release.** It deletes the old components, tokens and `glass-*` utilities, drops the `-glass` suffix and removes the flag.

### Who owns what

**Questions already settled for each area are in section 15.** A file listed below means the current file and its `-glass` version. The owner builds the second and leaves the first as it is, except for fixes.

| Foundation | Contents and files |
| --- | --- |
| Tokens and type | The token block, type scale, states, focus ring, shadows, stacking order, forced colours: `globals.css` |
| Flag | The switch, `useGlass()`, the release pull request and the cleanup |
| `Glass` | One component with `level` (`control`, `thick`, `opaque`) and `radius`. Draws all layers. Nobody else writes `backdrop-filter` |
| `useSpring` | The springs in section 6, interruptible, with Reduce Motion built in |
| `useLayout` | Returns `phone` or `wide`, touch or mouse (`phone` always returns touch), and which panels are docked, floating or hidden (section 1). Nobody else reads the window width |
| `components/ui/*` | Button, icon button, segment, switch, field, card with rows, menu, sheet, dialog, popover, tooltip, toast, skeleton, on Base UI. Areas use these and do not edit them |
| Shared code | Every file in `web/src/lib/` that no area lists, including `apiClient.ts`, `types.ts`, `stream-client.ts`, `draft-session.ts`, `offline-store.ts`, `cost-estimate.ts` and `continue-in-place.ts`; the on-demand loading files (`lazy-*`, `chunk-recovery-banner.tsx`, `overlay-boot.tsx`) |
| Test helpers | `helpers.ts`, `coverage-fixture.ts`, `shared-config.ts`, the Playwright settings and `web/tests/audit/` |
| Shell | `app-shell.tsx`: panes, landmarks and page order, `scroll-padding`, `--dockb` (window bottom to composer top), history and Back; `app-header.tsx`, `live-region.tsx`, `chat-chrome-padding.ts`, `use-visual-viewport.ts`, `use-overlay-history.ts`, `use-swipe-dismiss.ts` |
| Brand | `Brand`, the name constant, icons, `layout.tsx`, `manifest.ts`, `i18n/messages.ts`, `install-app-row.tsx` |

| Area | Owns | Prototype states |
| --- | --- | --- |
| A. Chat list and search | `sidebar.tsx`, `command-palette.tsx`, `use-swipe-actions.ts` | Chats group; Command palette; Starting up |
| B. Conversation | `message-list.tsx`, `assistant-message.tsx`, `user-message.tsx`, `message-actions.tsx`, `markdown-renderer.tsx`, `attribution-row.tsx`, `reasoning-panel.tsx`, `follow-up-chips.tsx`, `markdown-link.tsx`, `typing-indicator.tsx`, `ungrounded-marker.tsx`, `use-virtual-message-window.ts`, `citation-rehype.ts` | Long answer to Chinese content; Opening a chat; Trouble group |
| C. Composer | `composer.tsx`, `model-mode-picker.tsx`, `tier-picker.tsx`, `slash-commands-popover.tsx`, `template-picker-popover.tsx`, `welcome-screen.tsx`, `ai-disclosure.tsx` | New chat, Keyboard and draft, Commands, Attachments, the Composer button group, the Model and effort group |
| D. Research, tools and sources | `agentic-assistant-parts.tsx`, `subagent-panel.tsx`, `tool-part.tsx`, `tool-group-panel.tsx`, `web-search-panel.tsx`, `sources-panel.tsx` | Sources; approval, questions, plan, running and finished research |
| E. Settings and accounts | `settings-dialog.tsx`, `auth-dialog.tsx`, `share-dialog.tsx`, `memory-dialog.tsx`, `spend-analytics-panel.tsx`, `usage-meter.tsx`, `usage-presentation.ts`, `byok-form.tsx`, `shortcuts-dialog.tsx`, `key-caps.tsx`, `activity-dialog.tsx`, `template-library-dialog.tsx`, `model-directory-dialog.tsx`, `theme-toggle.tsx` | Settings and dialogs groups; Usage loading |
| F. Compare | `compare-view.tsx`, `compare-column.tsx` | Compare models; Compare, choosing one side; Compare, one model at two efforts; Compare, both sides the same; Compare, one side switched; Compare, one side failed; Compare, one search failed; Compare, one model can't search; Compare, stopped early |
| G. Full pages | `public-conversation-view.tsx`, `public-attribution-row.tsx`, `platform-status-view.tsx`, `not-found.tsx`, the `share` and `status` pages | Shared chat, link removed, status, not found |

**`chat-thread.tsx` has its own owner,** who is splitting it now. That person owns the file and every hook taken out of it. State and requests stay there; each area receives what it needs as props and callbacks.

**To change a file you do not own,** ask its owner, who makes the change in a separate pull request. Do not edit it in yours.

**Notices** (`offline-banner.tsx`, `degraded-status-banner.tsx`, `usage-limit-banner.tsx`, `temporary-chat-banner.tsx`) and the toast belong to the foundation, because every area uses them.

### Behaviour changes

All of these are behind the flag.

| Change | State and callbacks | Interface |
| --- | --- | --- |
| Deep Research and JSON Output turn off after a send | `chat-thread.tsx` owner: resets them after each send. A new chat starts with the saved defaults, and only Settings changes those. Continue reuses the stopped answer's tools | Area C: draws the tools |
| Web Search stays on | `chat-thread.tsx` owner: keeps each chat's choice, never resets it on a send, and never writes it to the saved default | Area C: the globe and the plus menu. Area E1: the switch in Settings. Area F: each side's searches, sources and notes |
| A new question is pinned to the top | `chat-thread.tsx` owner: says which question to pin, and when | Area B: applies it in the list, keeps the space below it and never follows the answer |
| Follow-ups only when the answer asked | `chat-thread.tsx` owner: sends the one that is pressed | Area B: shows only questions the answer asked, and drops the two generic ones |
| Cost warning in place of the running estimate | Area C: works out when to warn, using `cost-estimate.ts` | Area C |
| New-chat screen without example prompts | None | Area C |

### Tests

- **Each area adds its own specs in new files,** named `*-glass.spec.ts`, which open the app with the flag on.
- **Existing specs stay as they are and keep passing** with the flag off. The cleanup removes or converts them.
- **Keep the current test ids** in the new files. Section 15 has the rule and the few exceptions. The coverage floor still applies.

### Done

**Every area is done when,** at 390, 768, 1024, 1280 and 1440, in light and dark, with touch and mouse:

- it matches its prototype states, including AX5 text;
- Tab reaches every control, the whole ring is visible, and nothing focused is covered;
- it works under Reduce Motion, Reduce Transparency, Increase Contrast and forced colours;
- text and icons meet section 8.

The release pull request waits until every area is done. It also carries the new icons, manifest, page titles and link previews.

## 14. Results of the independent review

| Item | Result |
| --- | --- |
| 1. Focus rings cut off in cards | Fixed, also in code, tables, menus, attachments, the palette and the sheet handle. 3 px is the standard |
| 2. Focus under the composer | Fixed at every size with `scroll-padding`, and for buttons under the jump button |
| 3. Large text in the header | Fixed with limits, also for dialog titles, Settings names, the list, Compare and page headers |
| 4. Toast over the title | Fixed: below the toolbar, centred on the conversation |
| 5. No options button on touch rows | Fixed: a quiet ellipsis on every row at 768 and up |
| 6. Spec contradictions and gaps | Fixed. Sections 2, 4, 5 and 13 are new or extended |
| Details panel over Send, 768 to 907 | Settled: it closes when the composer or toolbar is used |
| Chosen and hovered source look the same | Settled: accent number and a stronger fill |
| Blank Compare column after Stop | Settled: message, Try Again, no Copy |
| Forced colours | Settled and drawn in the prototype |
| Chat title is not a heading | Settled: one `h1` on every page |
| Toast with an action disappears | Settled: it stays and has a close button |
| Loading states missing | Settled and drawn: list, chat, usage, and their failures |
| Blur statement | Corrected in sections 3 and 8 |
| Optional: use the space at 2560 | **Declined.** At 2560 a Compare line already holds a median of 72 characters and an answer line 88. Wider columns would be harder to read, and the panel already grows to 380 |
| Optional: hide the list at 768 in portrait | **Declined.** With the list open, a line still holds a median of 54 characters, a comfortable length. List and chat together is what the brief asks for at this width, and one button hides the list |

## 15. Decisions by area

These settle the builders' questions. They add no feature and remove none.

### For every area

**Accessible names**

- A control with visible text is named by that text. If the wording changed, the name changed with it.
- A control with only an icon keeps today's name, even where the prototype's markup says something else. The composer's globe is new, so its names are in "Web Search" below.
- Landmarks, lists and live regions keep today's names.

| Visible label changed | Now reads, and is named | Today |
| --- | --- | --- |
| Save an edited question | Send Again | Save, named "Save and resubmit" |
| Message field (placeholder and name) | Message Glassbell, from the brand constant. On a phone at rest the placeholder is "Message" where the long one does not fit; the name stays | Message with the current product name |
| Model picker title | Model | Model and reasoning |
| Effort control | Effort | Reasoning effort |
| Other providers' models | Other Models | Provider |
| Plus menu, when the model can't do something | Change Model | Change Provider |
| Group in chat dates | Previous 7 Days | Previous 7 days |
| Research card's button | Deep Research, with the number of workers. Keeps `subagent-panel-trigger` | The card's title and "toggle details" |
| Speed for reading aloud | Speed | Slower and Faster |

**Test ids**

- An id belongs to a function and moves with it, to whichever control now does that job.
- An id on a section that used to fold open goes on the row that now opens that page: `byok-section-toggle`, `custom-instructions-toggle`, `project-defaults-toggle`, `advanced-privacy-toggle`.
- Four ids have no control left to name, so the new files do not use them: `read-aloud-slower` and `read-aloud-faster` (one Speed row replaces both; its id is `read-aloud-speed`), `shortcuts-customize-toggle` (every row can be changed directly) and `picker-advanced` (nothing is folded away). The features stay. The current files keep the ids until cleanup.

**Punctuation.** New interface text has no em dashes.

### A. Chat list and search

| Question | Decision |
| --- | --- |
| Landmark | `Conversation history`, on both layouts |
| ⌘K on the phone | Opens Chats with the search field focused. The palette exists only at 768 and up |
| Editing projects and tags | Both places: More in the list, and Settings, Projects and Tags. Keep the current ids in the list |
| Date group | "Previous 7 Days" |

### B1. Message list, questions and actions

| Question | Decision |
| --- | --- |
| Icon names | `Copy` and `More actions`, on questions and answers. The prototype's "Copy answer" and "Answer options" are not used |
| Question menu | Copy, Edit, Branch in New Chat |
| Answer menu | Regenerate, Regenerate With, ratings, Read Aloud, Branch in New Chat, Edit Question. Copy is beside the menu. With a mouse, ratings and Regenerate are also beside it |
| Regenerate With | One press for each model and effort. See "Model and effort" |
| Continue | A visible button under "You stopped this response.", on the last answer only, id `continue-turn`. It is not repeated in the menu, and never appears in a temporary chat |
| Speed and voice | Not in the menu. Settings, Chat Defaults |
| View Spend | In chat options, id `view-spend`. It opens Usage and Spend |
| Jump button | As drawn: it hides 2.2 s after the reader stops moving. It stays while hovered or focused, and wherever it covers no text. Keep the name `Jump to latest` |
| Trouble states | B1 draws the question and the list around a failed answer. B2 draws the error itself. Notices belong to the foundation, a lost session to the shell, and signed out to the thread and area C |

### B2. Answer content

| Question | Decision |
| --- | --- |
| Pressing a follow-up | Sends it |
| Which follow-ups show | Only questions the answer asks at its end. Full-width question marks (？) count, so Chinese answers work. Keep the group name `Suggested follow-ups` |
| Citation | Shows the number only. Keep today's accessible name and `citation-marker` |
| Memory | "Memory used here". Keep the full name with the number of facts, and `memory-used-chip`. It opens Memory |
| Maths loading late | Finished blocks never move. Until the maths code arrives, keep the space the formula needs or show its source; do not re-lay the blocks above |
| Errors | Keep Details, Try Again, the countdown, Check Status, and Request Review for a safety block |
| Work line | B2 draws it: thinking, searches and tools in one line that opens in place. D supplies the search and tool detail inside it and draws no second line |

### C1. Composer

| Question | Decision |
| --- | --- |
| Esc in the command list | Closes the list and keeps the text. It opens again only for a new command: once the draft no longer starts with a slash word and then does |
| Matching | On the name and the description. Names may contain hyphens, as in `/draft-email` |
| Nothing matches | "No commands match. Keep typing for a regular message." Return then sends the text as it is |
| Inserting a template | Joins the draft at the cursor, with a blank line on each side that has text. It never replaces the draft. The first `{{blank}}` is selected. A template chosen by its command replaces only the typed command |
| Web Search in the row beside plus | See "Web Search" below |
| Cost estimate for Chinese, Japanese and Korean | Count 0.7 token for each such character and 1 token for every 4 others. This only decides when the cost warning shows, never what is charged. The warning keeps the id `cost-estimate` |
| Cancelling dictation | Drops only the words heard since it began. The earlier draft stays |
| Placeholder | "Message Glassbell", also the field's name |

### C2. New chat and model picker

| Question | Decision |
| --- | --- |
| Tools | All three are in the plus menu. Deep Research and JSON Output also show in the composer's row while on. Web Search has its own rules, below. The picker has none. `web-search-toggle`, `json-mode-toggle` and `deep-research-toggle` move to the menu rows |
| Picker title | "Model". Its content is in "Model and effort" below |
| Temporary new chat | Its own text replaces the greeting. There is no banner; `temporary-chat-banner` goes on that text. The phone has "Turn Off" under it. At 768 and up the ghost button in the toolbar turns it on and off |
| Temporary chat with messages | The title reads "Temporary Chat", with "Not saved" under it |
| AI notice | On every new chat, temporary ones included |

### Model and effort (B1, B2, C1, C2, E1, E2, F, G and the thread's owner)

zhuocun decided on 28 December 2026 that people choose a model and an effort. The four tiers (Auto, Fast, Smart, Pro) are gone, and there is no automatic choice of model. Only when the chosen model fails may another answer, and the answer says so (see "When a model fails"). Scenes: the "Model and effort" group.

**Models**

| Model | Short name, for buttons | Id sent | Who | In / out / cached, per million tokens |
| --- | --- | --- | --- | --- |
| DeepSeek V4.1 Flash. The default | V4.1 Flash | `deepseek-flash` | Everyone | $0.15 / $0.60 / $0.003 |
| DeepSeek V4 Pro | V4 Pro | `deepseek-v4-pro` | Any account | $0.66 / $1.98 / $0.022 |
| Claude Haiku 4.5, Sonnet 4.6, Opus 4.7 | Haiku 4.5, Sonnet 4.6, Opus 4.7 | As today | With the reader's own Anthropic key | As today |
| The OpenAI models the operator configured | Their ids | As today | With the reader's own OpenAI key | As today |

- DeepSeek prices are exactly double from 01:00 to 04:00 and 06:00 to 10:00 UTC, Monday to Friday, except Chinese public holidays. Every price on screen is the price now, except in Models and Data, which lists off-peak prices and says so.
- **The model is always "V4 Pro", never "Pro". The plan is always "Pro plan",** or "Pro" beside the word Plan. Nothing may suggest that V4 Pro needs the plan.
- The monthly limit of $5 for each account does not change.

**Effort**

| Label | Sends | Text under the control | In an export, and read aloud on the attribution line |
| --- | --- | --- | --- |
| Instant | `off` | Answers without thinking first. | Instant |
| Low | `low` | Thinks briefly first. | Low effort |
| High. The default | `high` | Thinks it through. | High effort |
| Max | `max` | Thinks longest, costs most. | Max effort |

- Never offer `medium` or `xhigh`: DeepSeek treats both as `high`.
- **Claude models have no effort setting.** The control gives way to "Claude Sonnet 4.6 has no effort setting. High is kept for your other chats."
- **An OpenAI model shows only the efforts it really takes,** the `efforts` the API reports for it: o1 has Low and High. With none, as for gpt-4o, the control gives way to the same words as for Claude: "gpt-4o has no effort setting. High is kept for your other chats."
- For an OpenAI model that has the effort: Low sends `medium`, and the text adds "OpenAI calls this medium." With Max saved it runs at High, and the text says "OpenAI models stop at High. Max is kept for DeepSeek models." With Instant saved, a model without Instant runs at Low (`applied_effort` in `api/app/providers/models.py`), and the text says "o1 can't answer without thinking. Instant is kept for your other chats.", with that model's short name. Like the Max text, it replaces the whole text under the control. In Compare the second sentence is "For this comparison only." If the chat holds Instant from an old choice and the person has saved no effort, the text for old choices below stays.

**What is remembered**

| Question | Decision |
| --- | --- |
| Model | Belongs to the chat, from its first message. A new chat takes its project's default, else the default in Settings. Choosing a model in a chat never changes a default |
| Effort | One for the person, on every device and in every chat. Choosing it beside the message box or in Settings is the same act. Compare is the exception |
| Guests | V4.1 Flash, with all four efforts |
| Branch | Copies the chat's model |

**Old choices.** A chat, default or project that still holds a tier is read like this, and its answers stay as they are:

| Held | Model | Effort |
| --- | --- | --- |
| Auto | V4.1 Flash | High |
| Fast | V4.1 Flash | Instant |
| Smart | V4 Pro | High |
| Pro | V4.1 Flash | Max |

- **The effort in this table applies only until the person has chosen one.** From then on their choice is used everywhere, old chats included. Someone who set today's reasoning effort has already chosen: Minimal becomes Low, Standard becomes High, Extended becomes Max, and Auto counts as not chosen.
- An old chat with Instant or Max says so under the control: "This chat keeps Max from before. A choice here applies to all your chats."
- **A guest whose choice was Smart gets V4.1 Flash,** and the line above the text says why. After a guest sends a message, that chat stays on V4.1 Flash; a stored default of Smart becomes V4.1 Flash too, so later chats do not repeat the line.

**Composer button.** It keeps `model-mode-trigger`.

**Effort follows the model's name in its own type and colour,** with no border and no fill, so "V4 Pro" and "Max" never read as one product. zhuocun asked for this on 29 December 2026, in place of the outlined tag. In this section `[Max]` stands for the effort drawn this way.

- **Type does the separating, colour adds to it.** The effort is the interface font in italic at the size of the name: weight 600, and 700 for Max. The name stays upright at 500. No font is added.
- **The colour grows with the effort.** Instant is the grey of secondary text, Low a quiet tint, High the brand colour, Max the only one with three colours.
- **The gradients are only for the model buttons:** the composer's, and the two over Compare's columns. The phone's switch in Compare, the attribution line and shared pages use the solid colours, because the text is 13 to 14 px.

| Token | Light | Dark |
| --- | --- | --- |
| `--ef-off` | `#3c3c43` | `#dcdce4` |
| `--ef-low` | `#33496b` | `#e6dfca` |
| `--ef-high` | `#1b4b8f` | `#f2dfa7` |
| `--ef-max` | `#7b2d8e` | `#ffd2b0` |
| `--ef-high-g` | `linear-gradient(90deg,#1b4b8f,#0a6078)` | `linear-gradient(90deg,#f2dfa7,#ffd08a)` |
| `--ef-max-g` | `linear-gradient(90deg,#1b4b8f,#7b2d8e 52%,#a3245f)` | `linear-gradient(90deg,#f2dfa7,#ffbd8f 52%,#ff9db5)` |

```css
.eft{display:inline-block;flex:none;font-style:italic;font-weight:600;white-space:nowrap;padding-right:.12em;color:var(--ef-high)}
.eft[data-e=off]{color:var(--ef-off)}
.eft[data-e=low]{color:var(--ef-low)}
.eft[data-e=max]{font-weight:700;color:var(--ef-max)}
/* .pill is a model button */
@supports ((-webkit-background-clip:text) or (background-clip:text)){
  .pill .eft:is([data-e=high],[data-e=max]){background:var(--ef-high-g);-webkit-background-clip:text;background-clip:text;color:transparent}
  .pill .eft[data-e=max]{background-image:var(--ef-max-g)}
}
/* .ic is Increase Contrast: the setting, or prefers-contrast: more */
.ic .eft.eft[data-e]{background:none;color:inherit}
@media (forced-colors:active){.eft.eft[data-e]{background:none!important;color:inherit!important}}
```

- The space before the effort is 6 px in a button, 5 px in the phone's switch and 0.38em in a line of text. The padding on the right belongs to the effort: without it the gradient cuts off the slanted last letter.
- **Increase Contrast and forced colours** have no gradient and no effort colour. The effort takes the colour of the text around it, `HighlightText` in a selected segment, and only the type sets it apart.
- **Contrast is at least 4.5:1 at the weakest point of each gradient,** on the glass as drawn, with text or a picture behind it, and on hover. Lowest on hover, with `--lg-fill`: 4.98 in light and 5.24 in dark, measured in the app with chat text behind the button; 5.45 and 5.89 calculated with no text behind it. On a phone 5.05 and 5.81. In the phone's switch, selected, 8.05 and 4.85.
- All four efforts have it, the default High included. A model without an effort setting shows only its name.
- **It is used wherever a control or an answer shows a model with its effort:** this button, both buttons over Compare's columns, the phone's switch in Compare, the attribution line and shared pages. Sentences, titles, exports and accessible names write "V4 Pro · Max" in plain text. The effort control in the picker keeps its look: nothing there stands beside a name.

| Where | Shows | Name |
| --- | --- | --- |
| Every width, at rest and while writing | V4 Pro `[Max]` | `DeepSeek V4 Pro · Max. Model and effort. Change.` |
| Model without effort | Sonnet 4.6 | `Claude Sonnet 4.6. Model. Change.` |
| Compare, two models | V4.1 Flash `[High]` + V4 Pro `[High]` | `V4.1 Flash · High + V4 Pro · High. Models being compared. Change.` |
| Compare, one model | V4.1 Flash `[High]` + `[Max]` | `V4.1 Flash · High + Max. Models being compared. Change.` |

**When the phone's row is too narrow, the effort always stays.** The rest gives way in this order, and only as far as needed. Plus, Send, the microphone and a globe that says something unusual never go.

1. At rest, the placeholder becomes "Message". At 390 it always does.
2. A tool chip loses its word, Research or JSON, and shows its icon and the X. The button's arrow goes; it is also gone whenever a tool chip is on.
3. The name takes its short form: Flash, Haiku, Sonnet, Opus. V4 Pro stays V4 Pro, because "Pro" is the plan. This list is fixed in the client.
4. A long OpenAI id is cut with an ellipsis.
5. The name goes and the effort stays. Then "Search Off" beside the globe loses its word, the plain globe goes, because the plus menu has Web Search, and with two tools on their chips lose the X. Pressing a chip still removes it. If the row is still too narrow, the effort's text goes from 15 to 12 px, keeping its type and colour; the button stays at least 44 px wide and high, and nothing goes below 12 px.
6. Only if the row is still too narrow with the effort at 12 px, the placeholder "Message" goes. The field keeps its name.

Widths at the button's fixed 15 px, measured in Inter; measure again in SF Pro:

| Effort | The effort | V4 Pro with it | Gone at 320, at rest |
| --- | --- | --- | --- |
| Instant | 52 px | 123 px | The name. "Instant" alone is 68 px |
| Low | 32 px | 102 px | Only the arrow |
| High | 36 px | 106 px | Only the arrow |
| Max | 34 px | 104 px | Only the arrow |

The arrow adds 22 px. Reserve the width measured for that effort, weight 700 for Max included.

In Compare, both names go together. At 390 and at rest, Flash and V4 Pro fit with any two of Low, High and Max (194 to 201 px of 213), with 5 px of padding at each end of the button. A pair with Instant, such as `[Instant]` + `[Max]`, and any pair of two models on a narrower phone, shows the two efforts alone. The switch at the top of Compare still names both models.

Accessible names never change with the width. Scenes: the "Composer button" group. "The four efforts, light and dark" shows them side by side; that page is only for the prototype.

**Picker**

| Part | Decision |
| --- | --- |
| Models | Radio rows, `model-option-<id>`: the full name, then what it is for and its price now, as in "For most questions · $0.15 in, $0.60 out". If the chat uses another provider's model, it is the third row |
| Under them | "Per million tokens. Double at peak hours." During peak: "Per million tokens. Peak until 18:00, double.", in the reader's own time. At 1280x800 this stays on one line, with times as long as "10:30 AM" |
| Effort | A segmented control named `Effort`, `effort-option-<value>`, with one line under it: what it does, then "Applies to all your chats." |
| Other Models | A row, `picker-other-models`, with "Claude and OpenAI, with your own key". It opens a page of the same popover or sheet. A provider with a key lists its models and "Billed to your Anthropic key." One without a key has one row, "Add an OpenAI Key", which opens the key page. Hidden for guests |
| Provider | **There is no Provider control.** Choosing a model chooses its provider. The last line of the picker gives that provider's data policy and whether it reads files and images. `olune.preferredProviderId` is no longer written |
| Choosing | Applies at once and leaves the picker open, so the effort can follow. Files the new model can't read are removed, with Undo, as today |
| Signed out | V4 Pro has its own card, not dimmed and not a radio: "Sign in to use V4 Pro. Any account works.", with Sign In. Id `model-sign-in`. It opens the Account sheet with the same sentence. After signing in, this chat uses V4 Pro and the toast says "Signed in. This chat uses V4 Pro." From a side of Compare, see Compare below |
| Not available | The row is disabled and says "Not available right now". If it is the chat's model, it stays checked |
| Can't read the chat | The row says "Can't read the image in this chat" and can still be chosen |
| Keyboard | One Tab stop for the models and one for effort. Arrows move and choose. Esc goes back a page, then closes; focus returns to the button |

**Popover, 768 and up**

- It opens 8 px above or below its button, on the side with more room, with its right edge on the button's. The menu over Compare's first column lines up on the left when there is no room.
- It stays with its button. When choosing a model adds or removes the line above the text, the composer changes height and the popover moves with it.
- It is never taller than the room on that side, down to 240 px, so it covers as little of the message box as it can. Covering part of it is acceptable.
- **When the content is taller, only the content scrolls.** The glass, the title and the thick shadow stay still.
- Rows use the popover cell colour from section 2, never the page colour: white 55%, dark `rgba(200,204,225,.13)`.

**The line above the text.** One line in the composer, in the place and style of the cost warning, says when the chosen model can't do what the chat asks. **It never changes the model.** Id `model-note`. It is announced once. Only the first that applies shows:

| When | Text | Button |
| --- | --- | --- |
| Deep Research is on and the model isn't V4.1 Flash | Deep Research runs on V4.1 Flash, not V4 Pro. With an image in the chat: "It can't read the image in this chat." | None |
| The model is known to be unavailable, and the last answer doesn't already say so | V4 Pro isn't available right now. | Change |
| The key was removed | Sonnet 4.6 needs your Anthropic key. Send is disabled | Change |
| A guest's chat held V4 Pro or Smart | V4 Pro needs an account, so this chat uses V4.1 Flash. | Sign In |
| The chat has an image or file the model can't read | V4 Pro can't read the image in this chat. It answers from the text only. | Change |
| Compare, one side's model has no key, or both sides use that model | Sonnet 4.6 needs your Anthropic key. Send is disabled | Change |
| Compare, two models without a key, one provider | Sonnet 4.6 and Opus 4.7 need your Anthropic key. Send is disabled | Change |
| Compare, two models without a key, two providers | Sonnet 4.6 needs your Anthropic key, and gpt-4o needs your OpenAI key. Send is disabled | Change |
| Compare, both sides equal | Both sides are V4.1 Flash · High. Change one to compare. Send is disabled | Change |

Sending accepts the guest and image lines; they do not come back in that chat until the model changes. Change is named `Change model`, or `Change models` in Compare.

**Change Model, and Change here, appear only when the person can use another model.** Count what they can use: V4 Pro doesn't count for a guest, and a Claude or OpenAI model counts only with that provider's key. In an error, leave out the models that have just failed.

**When a model fails.** zhuocun decided on 29 December 2026 that the app may switch by itself. **V4.1 Flash answers for V4 Pro, at Flash prices.**

| Question | Decision |
| --- | --- |
| When | Once for each request, after a temporary error (a rate limit or a failure at the provider), and only before any text has appeared. Any other refusal shows its own error |
| V4 Pro | V4.1 Flash, on the same key and at the same effort. There is no second switch: if V4.1 Flash fails too, a saved Anthropic or OpenAI key is not tried |
| V4.1 Flash | Claude Haiku, then the OpenAI model of that size, if the platform or the reader has a key |
| Claude and OpenAI models | DeepSeek first: V4 Pro for Sonnet and the OpenAI model of that size, V4.1 Flash for the others. Then the other provider |
| Effort | The chosen one, or the nearest the model has. Claude and some OpenAI models have none, so `effort` is absent |
| From the reader's own key to the platform's | Allowed while the monthly limit has room. The note says so |
| Files | A model that can't read what this message brought doesn't take over |
| The chat | Keeps its model. The next message, Try Again and Regenerate ask that model first |
| "The model asked for" | The one chosen for this answer. With Regenerate With or Answer with V4.1 Flash, that is the model named there |
| Cost | Usage, the limits and Activity count the model that answered, at its price. The cost warning before sending still uses the chosen model's price |
| While it happens | Nothing new: the work line goes on. The note comes with the finished answer, also when it was stopped |

**The note.** Under the answer's text and above its sources, with the `route` icon in secondary text, never orange or red, and no `role="alert"`. Id `attribution-substitution`. The attribution line under it names the model that answered.

| Case | Note |
| --- | --- |
| V4 Pro, unavailable | DeepSeek V4.1 Flash answered instead of DeepSeek V4 Pro, which wasn't available. |
| `rate_limited` | The same, ending "which had too many requests." |
| The effort was not the one chosen | Then, in secondary text: "It ran at High, not Max." or "It has no effort setting." Nothing if it is the same, as from V4 Pro to V4.1 Flash, or if the chosen model has none |
| The reader's own key paid | Nothing more in the note. The attribution line says it: Claude Haiku 4.5 · Your Anthropic key |
| The chosen model was on the reader's own key and the platform paid | Then, in secondary text: "It counts toward your monthly limit, not your Anthropic key." Show it when `requestedModelId` is a Claude or OpenAI model and `isByok` is false. The attribution line has no key mark. A shared page leaves the sentence out |
| Compare, both sides now equal | On the side that switched, once both have finished: "Both answers now come from the same model and effort." |

- **Screen readers:** the note is ordinary text in the answer. The live region says "Response finished. DeepSeek V4.1 Flash answered instead of DeepSeek V4 Pro."
- **Reopened and shared chats** show the same note and line from what was stored. On a shared page the line under the note starts "Answered with…".
- **Copy Conversation, Markdown, Word and PDF** write "DeepSeek V4.1 Flash · High effort, instead of DeepSeek V4 Pro".
- **Deep Research** always asks V4.1 Flash, so its note names V4.1 Flash as the model replaced. If only a worker switched, that worker's row says "Answered by Claude Haiku 4.5." and the answer has no note.
- **Your API Keys** says: "If a model fails, another may answer, on your key or on your monthly limit. The answer says so."

Scenes: "V4.1 Flash answered for V4 Pro", "A model on your key answered", "V4 Pro answered for a model on your key", "Compare, one side switched" and "Shared chat after a switch".

**Errors.** One shows only when nobody could take over, or when the model that did failed too.

| Case | Title and text | Buttons |
| --- | --- | --- |
| V4 Pro failed, then V4.1 Flash | V4 Pro isn't available right now. "V4.1 Flash couldn't answer either. Your message is saved." | Try Again; Change Model |
| Another model failed, then its replacement | V4.1 Flash isn't available right now. "Haiku 4.5 couldn't answer either. Your message is saved." | Try Again; Change Model |
| Nobody could take over, or text had already appeared | V4.1 Flash isn't available right now. "Your message is saved." | Try Again; Change Model |
| The server refuses V4 Pro for a guest, for example after the session ended | Sign in to use V4 Pro. "Guests can use V4.1 Flash. Any account can use V4 Pro, and your message is saved here." | Sign Up or Sign In; Answer with V4.1 Flash |
| Compare, one side | The same title, without "Your message is saved." The other side is not touched | Try Again |
| Regenerate or Try Again on a question whose image or file the model can't read | A toast: "V4 Pro can't read this image", with Change Model. The answer on screen stays | |

- **Try Again** asks the chat's model, so it uses a new choice made with Change Model.
- **There is no "Answer with V4.1 Flash" after a failure.** V4.1 Flash has just failed, or it was the model chosen. The button stays only where a guest was refused V4 Pro and V4.1 Flash has not been tried. It is for that answer only.
- Someone with no key of their own has no third model after V4 Pro and V4.1 Flash fail, so they see only Try Again. A guest does too.
- A temporary chat leaves out "Your message is saved."

The API sends these texts in `MODEL_UNAVAILABLE`, and "Try again, or let V4.1 Flash answer this one." goes:

| Field | Value |
| --- | --- |
| `title` | `{chosen model} isn't available right now`, as today |
| `body`, another model was tried | `{tried model} couldn't answer either. Your message is saved.` |
| `body`, none was tried | `Your message is saved.` |
| `body`, temporary chat or Compare | The same without `Your message is saved.`, so empty if none was tried |
| `actions` | Only `Try Again`, `kind: "retry"`, as today. The client adds Change Model, because it knows which models this person can use |

**File content is not stored,** so no model, Claude included, sees an earlier image again: a new message, Regenerate and Continue have only the text and the file's name.

**Regenerate With.** A heading for each DeepSeek model, then one item for each effort, with a check on the model and effort that really wrote this answer. After a switch that is the model that stood in, never the one asked for; if it has no row here, nothing is checked. Providers with a key follow, one item for each model, at the person's effort or the one that model runs it at. It applies to this answer only. Items are named `Max, V4 Pro`; ids are `regenerate-with-<model>-<effort>`. A model that can't be used is one disabled row with the reason, and for a guest V4 Pro is one row that signs in. Under a researched answer the first item is "Research Again", with "Runs on V4.1 Flash"; the headings read "V4 Pro, without research".

**Deep Research always runs on V4.1 Flash.** With V4 Pro a run is estimated at $2.38 to $4.75, above the $2 limit for one run, so every run would be refused. With another model chosen, three places say so: the plus menu, "Next message only. Runs on V4.1 Flash, not V4 Pro. You approve a plan first"; the line above the text; and the plan, "Runs on V4.1 Flash, not V4 Pro. Estimated …". It can't read files, so its row is disabled while files are attached, and attaching is disabled while it is on.

**Attribution line**

| Answer | Shows |
| --- | --- |
| New | DeepSeek V4 Pro `[High]`. A screen reader hears "High effort" |
| Switched | The model that answered and the effort it ran at, under the note in "When a model fails": DeepSeek V4.1 Flash `[High]` |
| Claude | Claude Sonnet 4.6 · Your Anthropic key |
| Researched | Deep Research on DeepSeek V4.1 Flash. If the chat's model was another: "Deep Research on DeepSeek V4.1 Flash, not V4 Pro" |
| Old, model recorded | The recorded name, unchanged, and nothing else: DeepSeek V4 Flash |
| Old, nothing recorded | Model not recorded |
| Old, answered by another model | The note reads "DeepSeek V4 Flash answered instead of the model you chose.", then the stored reason |

Never work out an old answer's model from its tier: old Smart answers came from either DeepSeek model. Shared pages say "Answered with DeepSeek V4 Pro" and the effort in its type and solid colour, or "Answered by Deep Research on DeepSeek V4.1 Flash". Copy, Markdown, Word and PDF use the attribution line's words.

**Settings.** The first group of Chat Defaults is Default Model (`default-model`) and Effort (`default-effort`), two menus. Under it: "New chats start with this model. Effort applies to all your chats. You can also change both beside the message box." A project has Default Model (`project-default-model`), with Inherit and what it inherits, and says "Effort isn't set for a project. It is the same in all your chats." These menus list V4.1 Flash, V4 Pro and the models the reader has a key for. A guest who picks V4 Pro signs in.

**Compare**

| Question | Decision |
| --- | --- |
| Model and effort | Each side has both. They are for the comparison only and never change the chat's model or the person's effort |
| First pair | The chat's model and effort, against the other DeepSeek model at the same effort. On the defaults that is V4.1 Flash · High and V4 Pro · High. If the chat uses a Claude or OpenAI model, the other side is V4.1 Flash. A guest: V4.1 Flash · High and V4.1 Flash · Instant |
| Remembering the pair | Once the person changes it, it is kept in memory while the app is open and never written to the device. It does not carry over to another account |
| A remembered side can't be used when Compare opens | Start again from V4.1 Flash · High and V4 Pro · High, or the guest pair |
| Opening with equal sides | Never. If they would be equal, the other side is V4.1 Flash. If both are V4.1 Flash already, it is V4 Pro, or for a guest V4.1 Flash · Instant, or High if the first side is Instant |
| Phone | Change Models opens one sheet: First and Second, each with a Model menu and an effort control, named `First model`, `First effort` and so on |
| 768 and up | The composer's button opens one panel with both sides, titled Compare Models, in the same menu layout as the phone sheet. The button over each column opens the full picker for that side. It is titled First Model or Second Model, and its effort line ends "For this comparison only." |
| A side's model has no key | It stays listed in the menu and in that side's picker, checked and disabled, with "Needs your Anthropic key". The line above the text says it, and Send waits |
| Signing in from a side | Never changes the chat's model. If Compare is still open afterwards, that side becomes V4 Pro. The toast leaves out "This chat uses V4 Pro." |
| Both sides equal | Allowed while choosing, so any pair can be reached in any order. The line above the text says it, and Send waits |

**Search and usage.** The model filter lists the names recorded on answers, old names included. A switched answer counts for the model that wrote it. Effort is not a filter, and answers with no recorded model match no name. Usage groups spend the same way, at any effort, and puts what has no name under "Model not recorded".

**Cost warning.** The chosen model's price now, for the text, the files and the chat so far, plus 400 tokens of answer. Thinking can't be known beforehand and is left out. There is no warning with Deep Research on, because the plan has its own estimate.

**First load.** First-load JavaScript is within 2 KB of its 380 KB limit. Load the picker, Other Models and Compare's sheet on demand, as today's picker area does; the button needs only names. Everything here uses components that exist: radio rows, the segmented control, menus, the popover and the cost line. Remove the Provider menu, the tier descriptions and the "Cheapest" badge.

### Web Search (C1, C2, E1, F and the thread's owner)

zhuocun decided on 27 December 2026 that Web Search is only for people who are signed in. For them it is on by default, stays on after every send, and is turned off for one chat at a time. **The composer shows the exception, not the normal state.**

**The control** is one globe beside plus, in the row that is already there. It adds no height. Scenes: "Web search off in one chat", "Model that can't search" and "Search and research for a guest".

| State | Phone, one line at rest | Phone, writing or taller than one line | 768 and up |
| --- | --- | --- | --- |
| On, as in Settings | Nothing | Accent globe | Accent globe |
| Off in this chat | Struck globe | Struck globe and "Search Off" | Struck globe and "Search Off" |
| Off in Settings and in this chat | Nothing | Grey struck globe | Grey struck globe |
| Off in Settings, on in this chat | Accent globe | Accent globe and "Search On" | Accent globe and "Search On" |
| The provider can't search | Struck globe | Struck globe and "Can't Search" | Struck globe and "Can't Search" |
| Nothing can search | Nothing | Nothing | Nothing |
| Guest | Nothing | Nothing | Nothing |
| Compare | As in the chat it was opened from, in the place of plus | The same | The same |

- One press switches it for this chat. The text, the files and the other tools stay.
- With another tool chip in the row, the phone drops the word and keeps the globe. At 768 and up both show.
- Icons are Lucide `Globe` and `GlobeOff`. The state is never shown by colour alone: off always has the strike.

**What a chat remembers**

| Question | Decision |
| --- | --- |
| How long it lasts | Through every send, leaving the chat, and a reload. It is kept on the device |
| What is kept | Only a choice that differs from the default. Setting the chat back to the default removes it. A chat without its own choice follows Settings, at once when Settings changes |
| What changes the default | Only Settings. The composer never does |
| New chat; branch | Starts at the default; copies the choice of the chat it came from |
| Drafts | Search is not part of a draft. It creates no Draft row and is not lost with a discarded one |
| Temporary chat | The same control, on by default. The choice is held in memory for that chat and never written to the device. Turning Temporary on or off in an empty chat keeps it |
| Edit, Try Again, Regenerate, a pressed follow-up | Use what the chat's globe says now |
| Continue | Uses what the stopped answer used |
| Deep Research | Separate, as today. With search off, research runs without the web, and both show in the row |

**Names and ids**

| Control | Name | Id |
| --- | --- | --- |
| Globe, no word | `Web Search on. Turn off for this chat.` or `Web Search off. Turn on for this chat.` | `composer-search-toggle` |
| Globe with a word | `Search Off for this chat. Turn on.` or `Search On for this chat. Turn off.` | the same |
| Globe, provider can't search | `Can't Search with DeepSeek. Change model.`, with the provider's name | the same |
| Plus menu row | `Web Search`, a checked or unchecked menu item | `web-search-toggle`, as today |
| Switch in Settings | `Web Search` | `web-search-default` |

The names say the state, so the globe has no `aria-pressed`. After a press the live region says "Web Search on for this chat" or "Web Search off for this chat", and focus stays on the globe. If the globe leaves, as on the phone at rest once search is back to normal, focus goes to plus. If the text had focus, it keeps it, so the phone keyboard stays up.

**Plus menu.** Web Search has a check mark while on, and "Stays as you set it in this chat" under it. Deep Research reads "Next message only. You approve a plan first". JSON Output reads "Next message only. Replies with a JSON object".

**Settings, Chat Defaults.** Web Search is a switch in its own group under Default Model and Effort: "Used when a question needs it." Under it: "On in every chat. To turn it off in one chat, press the globe in the message box." When off: "Off in every chat. To use it in one chat, press the globe in the message box."

**Guests**

Web Search and Deep Research need an account. Any account will do: Deep Research needs neither the Pro plan nor the reader's own key, and nothing may say it does. The composer never mentions either tool to a guest, in any chat or on any screen size. Only the plus menu and Settings do, in **one shared row with one way to sign in**.

The hint for Deep Research on its own is always "Sign in to use Deep Research.", word for word, wherever it is named alone. The shared row covers two tools, so there it reads "Sign in to use them.".

| Question | Decision |
| --- | --- |
| Plus menu | One row, first and not dimmed: "Web Search and Deep Research", with "Sign in to use them." under it. A plain menu item, not a checked one. Id `tools-sign-in`. It replaces both tools' rows in every guest chat |
| Only one of the two exists | The row names that tool alone. No provider can search: "Deep Research", "Sign in to use Deep Research.", id `deep-research-guest`; Web Search stays below, disabled, with "Not available right now". Deep Research is off on the server: "Web Search", "Sign in to use Web Search.", id `web-search-guest` |
| Pressing it | Opens the usual Account sheet or dialog on Sign In. Above the switch: "Sign in to use Web Search and Deep Research. Your message will be here when you're back.", or the one tool's name. With no text or files, only the first sentence |
| Settings, Chat Defaults | The same name and hint in one row, with "Sign In" at the right. It opens the same sheet. Id `defaults-tools-sign-in`. It replaces both switches, so "Already On in a New Chat" shows only JSON Output |
| Closing without signing in | The text and files are as they were, and focus returns to plus |
| After signing in | The text and files are in the composer, unsent. Search is on, so the globe shows. The toast says "Signed in. Web Search is on." or "Account created. Web Search is on.". If the account has search off in Settings, the toast is only the first sentence. Deep Research is not switched on; it is in the plus menu like any other tool |
| Create Account | The same chat, with its draft. All guest chats and drafts move to the account, as today |
| Sign In to an existing account | Today the server deletes the guest's chats. So under the fields, when the guest has any: "Chats you started as a guest will be deleted. To keep them, create an account." The draft on screen, also one typed inside a guest chat, opens in a new chat |
| That account already has an unsent new chat | Keep both: the saved text first, a blank line, then the guest's text. Files join up to the limit of four, the guest's first. Today the guest's draft is dropped |
| Temporary chat with text, files or messages | Signing in to an existing account reloads the app, and temporary text is never written to the device. So it asks first: "Leave this temporary chat?", "Signing in ends it. Its messages and your unsent text aren't saved.", Continue or Cancel. An empty one goes straight to sign-in. Every way into sign-in does this |
| Answers | A guest's answers never search or research, never say "Answered without live sources", and never claim that research ran. Compare too |
| Signing out | The globe goes, and choices kept for chats go with the drafts |
| Only the chosen provider can't search | The shared row, unchanged |
| Research a guest started before this rule | A finished answer stays readable. A plan or questions still waiting keep their text; in place of their buttons are "Sign in to use Deep Research." and Sign In. Stopped research has no Continue. Regenerate gives an ordinary answer |

The server refuses both tools for a guest too, and still answers. Hiding the control is not enough.

**When search is not possible**

- **This provider can't:** "Can't Search" shows only if the chat wants search. Pressing it opens the model picker. In the plus menu the row is disabled, with "DeepSeek can't search right now", and Change Model is offered. The chat's choice is kept, so search returns with a model that has it. Sending still works.
- **No provider can:** there is no globe. The plus menu row and the switch in Settings are disabled, with "Not available right now". The saved default does not change.
- The client tells the two apart with `supportsWebSearch`: the second is when no provider offers it. A guest is recognised by `webSearchUnavailableReason: "guest"` and `deepResearchUnavailableReason: "guest"`, never by `supportsWebSearch` or `agenticEnabled`.

**Compare**

zhuocun decided on 27 December 2026 that Compare searches the web, and that each side runs its own search. The two can look up different things and read different pages. That is part of what is being compared, so neither side ever sees the other's results. Scenes: "Compare models", "Compare, one search failed" and "Compare, one model can't search".

| Question | Decision |
| --- | --- |
| The setting | The choice of the chat Compare was opened from, so on by default. The same globe, states, names and id as in a chat. Pressing it changes that chat's choice, and it is still so when Compare closes |
| When a press counts | From the next question. The answers on screen stay, and it does not start a fresh comparison |
| The globe leaves while focused (phone, at rest) | Focus goes to the model button, because Compare has no plus |
| Progress | Each side has its own work line: "Searching" and what it looks up, then "Thought for 4 s · 3 searches". It opens that side's steps |
| Sources | Each side has its own citation numbers, starting at 1, and its own sources button under the answer |
| Opening them | The title names the side: "3 Sources · V4 Pro · High". Phone: the usual sheet. 768 and up: the details panel. It stands beside the columns when they keep 700 px, and floats under 1048. It closes on leaving Compare, on Try Again for that side, and when a fresh comparison starts |
| One side's searches all fail | That side still answers, without citations, and says "Answered without live sources." Its work line counts the failures. The other side is not touched |
| One side's model can't search | The globe stays on and the other side searches. Under this side's answer: "V4.1 Flash can't search the web.", with its own name. Only when the other side did search; if neither did, there is no difference to explain. The picker adds "Can't search" to that model's row |
| Neither side can search | Struck globe and "Can't Search", named `Can't Search with either model. Change models.` It opens the choice of models. If nothing at all can search there is no globe |
| Guest | No globe, no search, no hint and no sign-in. Both sides answer without the web and neither says so |
| Stop | Stops both, also during a search. A side with no text yet shows only the message and Try Again |
| Try Again on one side | Searches if its question was sent with search on, whatever the globe says now, so both answers to one question had the same chance. This differs from Try Again in a chat |
| Phone | One side at a time. The switch shows that side's work line, sources and notes. The hidden side goes on searching |
| 768 and up | Both work lines show at once, each in its own column. A line that comes or goes in one column never moves the other |
| Screen readers | "V4 Pro · High is searching the web" once for each side, then "V4 Pro · High finished". Buttons name the side: `3 sources, V4 Pro · High` and `Source 1, V4 Pro · High` |
| Ids | Existing ids, inside each side's `compare-column` |

Each request sends `webSearch` on its own: the question's setting, and that side's `supportsWebSearch`. The server checks both again. A side that is still searching redraws only itself, so focus and selection in the other stay.

**"Answered without live sources"** shows only when a search ran and found nothing usable. The model decides whether a question needs a search, so an answer without one is normal and says nothing. Until the API can report that a search ran, use the search steps in the answer: no steps, no line. In Compare this is judged for each side.

**Cost warning: unchanged, and there is none in Compare.** The client can't know beforehand whether a search will run, so the warning leaves it out and never mentions it. One search adds roughly 600 input tokens, and each round of searching reads the conversation again. That is well under a cent for an ordinary chat at today's prices.

### Deep Research and JSON Output: defaults and turning off (C1, C2, E1 and the thread's owner)

- A newly opened chat with no draft starts with the defaults saved in Settings.
- After every send both are off, even if saved as on. So a default covers the first message of a chat, not each one.
- Switching one on or off in the composer never changes the saved default. Only Settings does.
- The app already stores these preferences: `deepResearchDefault` and `jsonModeDefault`. Nothing new is stored.

### D. Research, tools and sources

| Question | Decision |
| --- | --- |
| Dark card fill | `#1a1b1f` for approval, plan, questions and research. Code stays `#141519` |
| Partial answers | "Partial answer. 1 worker failed.", "Partial answer. Stopped early to stay within the run budget.", "Partial answer. Some research steps did not finish.", "Partial answer. You stopped the run." |
| Work line | B2's. See above |
| Opening finished research | At 768 and up, the side panel, always; it floats under 908. The panel's title is "Research Details". The button's `aria-expanded` follows the panel. On the phone the card expands in place |
| Sources | Phone sheet: grouped cells. Wide panel: separate rows (`.sc`). Both show the number, title, site and extract. The whole row is one link that opens a new tab; keep `source-card`. An address that is not http or https stays plain text |
| Answer fields | A 3 px accent outline at offset 0 whenever focused. The foundation adds this as a variant of the shared field; the search filters use it too |

### E1. Settings, usage and keys

| Question | Decision |
| --- | --- |
| Budget amounts | A menu of common amounts, No Limit, and "Custom Amount…", which opens a page that accepts any amount from 0, as today. The same for the limit per chat and per project; the project menu also has Inherit. `budget-cap-input`, `conversation-cap-input`, `project-cap-input` and their `-save` ids are on that page. Keep the line that appears when the platform's own limit is lower |
| Total and remaining spend | Both stay, as the two sides of one switch: Everything (`spend-total-cumulative`) and Kept Chats Only (`spend-total-surviving`). Both totals stay in the CSV and JSON files. The monthly meter is the "Used This Month" row. With the reader's own key that row says so instead, as today |
| Sign Out | Asks first: "Drafts on this device will be removed." Signing out already removes them today; now it says so |
| Delete Account for guests | Stays, by typing `DELETE`. Someone signed in types their email |
| Platform Status in Settings | A page inside Settings, with the same data and sentences as `/status`. `/status` stays for people with the link |
| Projects and Tags | Listed and edited here, as drawn. The chat list keeps its editing too |
| Default model and effort | The first group of Chat Defaults. See "Model and effort" |
| Saved tool defaults | Web Search is its own switch under Default Model and Effort (see "Web Search" above). A guest has the shared sign-in row in place of Web Search and Deep Research. Two switches under "Already On in a New Chat": Deep Research and JSON Output, with "For the first message only. Each tool turns off after you send." |
| Focus after a switch | Stays on the switch. The page never moves it by redrawing |
| Read-aloud speed and voice | Chat Defaults only. Speed offers 0.5× to 2× in steps of 0.25. Voice keeps `read-aloud-voice` |
| First page at 768 and up | Account when signed in, General for a guest. `initialTab` and `initialFocus="spend"` win over both |
| Saving text | Phone: Save in the sheet header. Wide: Save and Cancel at the bottom right. Both keep `custom-instructions-save` |
| Project instructions | Their own page, with the same Save rule and `project-instructions-save`. They are added after the custom instructions and never replace them, as today |

### E2. Dialogs

| Question | Decision |
| --- | --- |
| Sign-in title | "Account", with Sign In and Create Account as a switch |
| Signing in for Web Search or Deep Research, and what happens to guest chats | See "Web Search", Guests, above. The line about deleted chats shows however sign-in was opened |
| Show password | Icon only, named `Show entered text` or `Hide entered text`, as today |
| Share | Phone: sheet. 768 and up: a popover by its button. Create Link, then Copy Link, Preview Shared Page and Remove Link. Remove asks first. Keep `share-create-link`, `share-remove-link`, `share-revoke-cancel` and `share-revoke-confirm`, and the name `Public share link` on the address |
| Preview Shared Page | Phone: a page inside the sheet. Wide: the full page |
| Memory and Prompt Templates | A list, and a page to add or edit one item. Delete is on that page and asks first. All current `memory-*` and `template-*` ids move with their function |
| Keyboard Shortcuts | A row in Settings on both layouts. Press a shortcut to change it. Each changed row has Reset, and the page has Reset All. Keep the default keys, the refusals and their messages, and `shortcut-rebind-`, `shortcut-reset-`, `shortcut-error-<id>` and `shortcut-reset-all` |
| Activity | As drawn, and keep what the drawing leaves out: counts by provider and key, re-routed answers, and Load More (`activity-load-more`). Change Model keeps `activity-switch-route` |
| Models and Data | As drawn, and keep the policy label and the text when a policy is unavailable. One row for each model: off-peak price in, out and cached, context, what it can read and who can use it. Context and what it can read share one line under the price. The note under the DeepSeek card starts "Prices shown are off-peak, per million tokens. They double at peak hours: …". Under the OpenAI card it says only "With your own key."; each OpenAI row lists the efforts that model really takes, as in "Effort can be Low or High", or says "No effort setting" |

### F. Compare

| Question | Decision |
| --- | --- |
| Choosing the other side's model | Allowed: one model can be compared with itself at two efforts. The two are never swapped. See "Model and effort" for two equal sides |
| Changing models with answers on screen | The answers stay until the next send, which starts a fresh comparison with the new pair |
| Empty screen | The title is "Same Prompt, Two Answers". Phone: "Compare two models, or one model at two efforts. Send a message below. Switch between the answers at the top. Each question is answered on its own." 768 and up: "Compare two models, or one model at two efforts. Both answers appear side by side. Each question is answered on its own. Comparisons aren't saved." |
| Several questions | Earlier ones stay on screen while Compare is open. **Each question is still sent on its own, without the earlier ones:** two requests, one temporary conversation, nothing saved. Each may also search the web. The empty screen says so |
| Model and effort | Each side has its own of both. See "Model and effort" |
| Web search | Yes, each side on its own. See "Web Search", Compare, above |
| What an answer keeps | Reasoning, tools, citations, sources, the model line and Copy. No ratings and no Regenerate, because the answers are not saved. Try Again reruns one side |
| Phone switch | A radio group named `Model to show`; each option shows the model and its effort, in its type and solid colour, and is named as in `V4.1 Flash · High`. It keeps the model asked for after a switch. Each keeps `compare-tab`; its element id is `compare-tab-<index>`, because one model can be on both sides |
| Unsent text | Kept in memory while the app is open, separate from the chat's draft. Not written to the device |
| Testing one side failing | Intercept one of the two requests in the spec. The fake provider does not change |
| Model buttons over the columns | F's component, in a slot the header provides. They keep `compare-slot-0` and `compare-slot-1`, inside `compare-tier-bar` |

### G. Full pages

| Question | Decision |
| --- | --- |
| Appearance | A menu with Light, Dark and System, as today |
| Its button | Icon only, named `Change theme`. It shows a moon in light and a sun in dark |
| Shared answers | Keep the steps, attachments, citations, sources, "Answered with…" with model and effort (see "Model and effort"), the note when another model answered, the own-key note, "Failed", and "This conversation has no messages yet." |
| Citations | Buttons, as today. Pressing one opens the source list under that answer and moves focus to the source |
| Status | Keep the sentence under the heading, the note under the card, and the date as well as the time |
| Loading and errors | Drawn; see "Waiting for data". Error text: "Something went wrong reaching the server. Check your connection and try again." |
| Not found | Has the same header and appearance button as the other pages. The "404" label goes; the heading is "Page Not Found" |
| Page titles in the browser | Unchanged until the release pull request |
