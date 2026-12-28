---
name: Liquid Glass web refactor
overview: Refactor the shipped web app to the approved iPhone Liquid Glass design in small, separately deployable pull requests. Phone layout follows the prototype. Tablet and desktop layouts follow docs/web-redesign. No shipped feature is removed without a decision.
todos:
  - id: decide-open-questions
    content: "design: zhuocun decides the open questions in this plan before any visual pull request merges to main."
    status: completed
  - id: reconcile-tablet-desktop-spec
    content: "design: reconcile this plan with the tablet layouts, desktop layouts and build spec when they land in docs/web-redesign."
    status: pending
  - id: pr-known-failures
    content: "engineering: fix C29 and C65 on the current layout, with no visual redesign."
    status: completed
  - id: pr-first-load
    content: "engineering: upgrade Base UI, load overlays and Markdown rendering on demand, and gate first-load size in CI, with no visual change."
    status: completed
  - id: pr-standards-rewrite
    content: "design: rewrite UI_STANDARDS.md for Liquid Glass after the open visual decisions are made."
    status: pending
  - id: pr-tokens-and-glass-material
    content: "engineering: add Liquid Glass tokens and one chrome material, with Safari, reduced-transparency and increased-contrast fallbacks, behind a flag that defaults off."
    status: pending
  - id: pr-drafts-and-discard
    content: "engineering: save text, files and tools per chat, show a Draft row, and ask before discarding unsaved form or temporary-chat text."
    status: completed
  - id: pr-tools-for-one-message
    content: "engineering: make Deep Research and JSON Output apply to one message and reset after send; keep Web Search on, with an off choice per chat."
    status: pending
  - id: pr-follow-ups
    content: "engineering: drop the two generic follow-ups and keep only questions that the answer itself asked."
    status: pending
  - id: pr-message-work-line
    content: "engineering: restyle answers so reasoning, searches and tool calls share one work line, and keep every message action."
    status: pending
  - id: pr-composer
    content: "engineering: rebuild the composer as one glass control with a plus menu, tool chips, and dictate, send or stop in one slot."
    status: pending
  - id: pr-phone-stack
    content: "engineering: replace the phone drawer with Chats, Chat and Compare stack navigation, and keep the current wide layout until the tablet and desktop spec lands."
    status: pending
  - id: pr-settings-sheets
    content: "engineering: rebuild phone Settings as stacked sheets and keep Shortcuts, billing, install and every current settings action."
    status: pending
  - id: pr-public-pages
    content: "engineering: restyle the public share page, status page and not-found page."
    status: pending
  - id: pr-tablet-layout
    content: "design: implement the tablet layout from docs/web-redesign/build-spec.md."
    status: pending
  - id: pr-desktop-layout
    content: "design: implement the desktop layout from docs/web-redesign/build-spec.md."
    status: pending
  - id: pr-flag-on-and-cleanup
    content: "engineering: turn the new design on by default, remove the old glass utilities, and delete the flag after a soak."
    status: pending
  - id: pr-continue-in-place
    content: "engineering: API and client work so Continue grows the same stopped message."
    status: completed
---

# Liquid Glass web refactor

The shipped web app keeps every current feature and moves to the approved iPhone Liquid Glass design. Each pull request must be safe to deploy alone, because every merge to `main` goes live. The phone prototype is the visual authority for widths below the current 768 px breakpoint. For tablet, desktop and phone web, the authority is `docs/web-redesign/index.html` with `build-spec.md` (delivered 2026-12-26, review fixes in progress). Where older text below says those layouts are blocked or not designed, this replaces it.

The mapping of every route, component and state is in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/web-redesign-inventory.md`.

## Scope

In scope:

- Restyle or rebuild the current web surfaces to the prototype.
- Keep command palette, shortcuts, install, clarifying form, read-aloud voice, camera, billing, Word export, PDF print, share create and revoke, public share, public status, print, memory-used chip, manifest shortcuts, and the wide sidebar until a later layout replaces the sidebar.
- Fix UI-STANDARDS C29 and C65.
- English-only interface. Chinese strings in the prototype are sample chat content.

Out of scope until zhuocun adds them:

- Model-written follow-up suggestions.
- Tablet and desktop layout invention.

The welcome suggestions are removed; see Decisions.

## Recommended defaults

The Decisions section below is final where it differs.

- **Feature flag.** Ship visual work behind a client flag that defaults off. Behaviour fixes that change live product rules may ship unflagged only after zhuocun accepts the new rule.
- **Phone first.** Apply the phone stack only below 768 px. Leave the current wide shell in place until the tablet and desktop spec lands.
- **Keep omitted phone features on the web.** The prototype left them out because it is an iPhone study.
- **Drop generic follow-ups now.** Do not wait for an API.
- **Keep billing, camera, Word and PDF as working web actions.** Do not copy the prototype’s placeholder message.

## Feature flag and coexistence

A flag is required for any pull request that changes chrome, navigation or glass. Without it, a half-finished phone stack would ship to every user.

Recommended flag: a `localStorage` key plus a `?glass=1` query for review. Default off. No new Fly or Vercel secret.

Coexistence rules:

- Old `glass-*` utilities stay until the last cleanup pull request.
- New material lives beside them and is used only when the flag is on.
- Test ids stay stable so the unflagged suite keeps passing.
- The flagged path gets its own Playwright project or a tagged describe, and coverage must still clear the floor on the default path.
- Phone stack, when it lands, is gated on width and on the flag. At 768 px and above the current sidebar remains.

Behaviour pull requests that change drafts, tools or follow-ups change the live product for every user. They do not need the visual flag. They do need zhuocun’s acceptance of the new rule before merge.

## Pull request order

Each item is one concern. A later item may start only after its dependency has merged, except where the parallel column says otherwise.

| Order | Pull request | Flag | Depends on | Can run in parallel with | Tablet / desktop |
| --- | --- | --- | --- | --- | --- |
| 1 | C29 and C65 | No | None | Drafts, tools, follow-ups | No |
| 2 | UI_STANDARDS rewrite | No | Visual decisions | Order 1 if C29 and C65 land first | Wide clauses wait for the later spec |
| 3 | Tokens and glass material | Yes, default off | Order 2 | Drafts, tools, follow-ups | Material is shared. Layout is not. |
| 4 | Drafts, Draft row, discard prompts | No | Acceptance of the new draft rules | Orders 1, 2, 3, 6 | Draft row placement on wide layouts blocked on design. Ship the storage first. |
| 5 | Tools for one message; Web Search stays on | Yes | Order 4 if tools join the draft. Reset and Web Search rules accepted. | Orders 1, 2, 3, 6 | No |
| 6 | Drop generic follow-ups | No | Acceptance of dropping the pair | Orders 1 through 5 | No |
| 7 | Message work line and answer chrome | Yes | Order 3 | Orders 4, 5, 6 if those have merged or do not touch the same files | Wide message column follows the same restyle. Scroll policy waits on the pin-to-top decision. |
| 8 | Composer rebuild | Yes | Orders 3 and 5 | Order 7 only after message files settle. Both touch the thread. | Wide composer placement blocked on design. Keep the current wide composer structure until then. |
| 9 | Phone stack, Chats list, search, select | Yes | Orders 3, 4, 8, and the phone-first decision | Public pages | Yes. Do not change the 768 px sidebar. |
| 10 | Phone Settings sheets | Yes | Order 9 | Public pages | Wide Settings layout blocked on design. Restyle the current dialog until then. |
| 11 | Public share, status, not-found | Yes | Order 3 | Orders 9 and 10 | Public-page layout blocked on design. Token restyle can ship. |
| 12 | Tablet layout | Yes | Tablet spec and order 9 | Desktop layout if files do not overlap | Blocked on design. |
| 13 | Desktop layout | Yes | Desktop spec and order 9 | Tablet layout if files do not overlap | Blocked on design. |
| 14 | Flag default on, remove old glass | Removes the flag | Orders 9 through 13, or 9 through 11 if zhuocun accepts phone-only first | None | Needs the wide layouts, or an explicit phone-only ship decision. |

Orders 1, 4, 5 and 6 can start immediately. They do not need the new glass.

Orders 7 and 8 both edit `chat-thread.tsx` and message or composer files. Do not run them in parallel.

Orders 9 and 10 both edit shell and thread files. Run them in series.

Orders 12 and 13 wait for design. They are not estimated as layouts here.

## What each pull request changes

**Order 1.** Apply `.rtl-flip` to Back and disclosure chevrons. Remove `font-heading` from unused `CardTitle`. Give composer chips and the attachment notice a mobile type step. Verify with the RTL probe, the type-floor probe, `pnpm test:e2e` and the coverage gate.

**Order 2.** Rewrite the decisions and clauses named later in this plan. Docs-only, so the heavy CI jobs skip. Do not change product code in this pull request.

**Order 3.** Add tokens for the pale grey page, night-blue and moonlight tint, and one glass material. Implement Safari bevel fallback, reduced transparency, increased contrast, forced colours and no-backdrop fallback. Do not put glass on messages. Verify contrast on glass, UI-PREF clauses, bundle size, and a real Safari check of blur cost.

**Order 4.** Extend IndexedDB drafts from text to text, files and tools. Show a Draft row for an unsent new chat. Keep temporary chats and compare off the saved Draft row. Hold a temporary-chat draft only for the visit, and ask “Discard this message?” on leave. Ask Discard Changes? on dirty settings forms. Verify reload, conversation switch, temporary leave, and the existing draft tests.

**Order 5.** Show Deep Research and JSON Output as removable chips and reset them after send. Keep Web Search as it is set in each chat, through every send, with the globe described in `docs/web-redesign/build-spec.md` section 15. Never write a composer choice or a reset into `webSearchDefault`, `jsonModeDefault` or `deepResearchDefault`. Those defaults seed a new chat. Guests see one shared sign-in row for Web Search and Deep Research, in the plus menu and Settings only; the server refuses both for them. In Compare each side sends its own search setting and shows its own progress, sources and failures. Verify that a follow-up cannot start Deep Research by accident, and that a reload still restores the saved defaults.

**Order 6.** Show follow-ups only when the answer itself asked a question. Drop “Tell me more” and “Give an example”. Keep fill-not-send. Verify follow-up specs.

**Order 7.** Collapse reasoning, searches and tool calls into one work line. Keep approval cards, research cards, sources, citations, attribution, substitution, memory-used, feedback, read aloud, voice, branch, edit, spend, retry and appeal. If zhuocun accepts pin-to-top, change the scroll policy in this pull request and update UI-STREAM-5 in the same merge or the standards pull request. Verify streaming, tool, search, research and action specs. Keep stream updates on the animation-frame buffer.

**Order 8.** One composer. Plus menu. Disabled attach and photo explain the provider and offer Change Provider. Dictate, send and stop share one slot. Keep camera, templates, slash commands and the 16 px input floor. Verify composer, vision, voice, template and keyboard specs, plus a real iPhone keyboard pass.

**Order 9.** Below 768 px, replace the drawer with Chats, Chat and Compare. Back and swipe back. Search capsule. Select mode. Keep every organise action. Keep the history landmark. Manifest shortcuts must still open new chat, search and settings. Update drawer specs in the same pull request. At 768 px and above, leave the current shell.

**Order 10.** Phone Settings becomes stacked sheets. Keep Shortcuts as a row. Keep billing, BYOK, memory, templates, projects, tags, activity, privacy, export, spend table toggle and typed account deletion. Verify settings, auth, memory, activity, billing rows and overlay Back.

**Order 11.** Restyle `/share/[token]`, `/status` and the not-found page. Keep cost stripping and public status.

**Orders 12 and 13.** Implement only the layouts in the later spec. Until then these todos stay pending.

**Order 14.** Default the flag on, soak, then delete old utilities and the flag.

## Unsupported prototype features

| Feature | Status | Work |
| --- | --- | --- |
| Continue grows the same message | API continues as a new assistant message. Temporary chats reject continue. | Optional API, persistence and client change |
| Model-written follow-ups | Client heuristic, plus two generic fallbacks. No per-answer API field. | Dropping the generic pair is client-only. Model-written suggestions need an API field and fake-provider fixtures. |
| Draft row, file drafts, tool drafts | Text-only drafts. Attachments are memory-only. | Client storage and list UI |
| Deep Research and JSON Output reset after send; Web Search stays as set in each chat | Tools stay on. Toggling a tool also writes the saved default. | Client change. Neither the reset nor a chat's search choice is saved as the default. The saved default becomes unset, on or off; unset means on in the new design only (approved). |
| Temporary-chat draft and leave prompt | Temporary chats skip IndexedDB drafts. No leave prompt. | Client change. Hold the draft for the visit only. |
| Discard prompts | Absent. Custom instructions commit on blur. | Client change. Conflicts with UI-MOBILE-7 until zhuocun decides. |
| Liquid Glass refraction in Safari | Current blur glass | Client fallback. Safari cannot run the prototype filter |
| Visible spend table toggle | Bars plus a screen-reader-only table. CSV and JSON export already exist. | Small client addition |
| Dynamic Type AX ramp | Rem-based type. No iOS text-style table. | Client type ramp |
| Swipe back during streaming | Drawer edge swipe only | Client gesture work on the phone shell |

Billing, camera, Word and PDF are supported in the current web app. The prototype only simulates them.

## Risks and verification

**Safari blur cost.** Many `backdrop-filter` layers stall scrolling on iPhone. Use one material, never stack glass, and keep messages flat. Measure a long thread on a real iPhone in Safari. Chromium Playwright cannot prove this.

**SSE streaming re-renders.** Token paints must stay inside the streaming message. Do not rebuild glass maps or re-layout chrome on each token. Keep the animation-frame buffer in `stream-client.ts`. Verify UI-PERF-4 and UI-MOTION-4 during a `SLOW:` turn.

**Accessibility.** Keep one `main`, a named history navigation, article roles, visible focus, 44 px touch targets, and a visible control for every gesture. The prototype was not tested with VoiceOver. Add a VoiceOver pass on the phone stack before the flag defaults on. Keep UI-STREAM-1 through UI-STREAM-3. Citation hit areas stay on C50.

**E2E and coverage.** Drawer, sidebar, settings-tab and header selectors will break when those surfaces move. Update the specs in the same pull request as the surface. Keep test ids. The coverage floor is statements 73, lines 77, functions 75, branches 64. A restyle that drops reachable branches fails CI. New gesture and storage paths need tests.

**Verification for every pull request.** `pnpm lint`, `pnpm build`, `pnpm test:e2e`, `pnpm test:e2e:coverage`, and `pnpm audit:ui` when a rendered surface changes. Flagged work also runs the flagged path. Phone work needs a 390 px touch pass. Safari and keyboard need a real device.

## UI_STANDARDS.md changes

Rewrite the document so it describes the new system. Keep clause ids stable. Do not reuse ids.

Decisions to replace or retire:

- Decision 02: one tint, night blue in light and pale moonlight in dark. Semantic red, amber and green only.
- Decision 06: one regular glass material, chrome only, never stacked.
- Decision 07: remove the composer focus glow if the prototype highlight replaces it.
- Decision 11 and 16: welcome uses the brand tile and sans greeting. Retire the hero gradient and Instrument Serif unless zhuocun keeps them.
- Decision 15: keep flat messages. User bubbles may be filled if alignment still carries role and UI-LAYOUT-4 still holds.

Clauses to change:

- UI-LAYOUT-4: keep the no-shadow rule, or record a ruling if a filled bubble gains elevation.
- UI-LAYOUT-5 and UI-LAYOUT-6: new material name. Phone stack replaces the drawer below 768 px. The wide-sidebar rule waits for the later spec.
- UI-LAYOUT-8: C29 closes when chevrons flip.
- UI-TYPE-1 and UI-TYPE-2: C65 closes when `CardTitle` and composer chips are fixed. Drop the serif clauses if the serif is retired.
- UI-COLOR-2: new accent.
- UI-COMPOSER-5: new focus treatment.
- UI-COMPOSER-7: keep the disabled-with-reason rule. The prototype’s Attach and Photo explanation fits that rule.
- UI-STREAM-5: if the new scroll policy ships, a new question pins to the top and the page does not chase the answer.
- UI-STATE-7: the welcome has no example prompts.
- UI-CRAFT-12: the prototype dark page is pure black. Either change the token or record a ruling.
- UI-MOBILE-7: if discard prompts ship, Back on a dirty form must ask, or the clause must keep blur-commit.
- UI-PREF clauses: point at the new material and the Safari bevel fallback.
- Section 15: remove C29 and C65 when fixed. Add rulings for citation size, Safari blur, and any accepted deviation.

Add clauses for: glass never stacked, Deep Research and JSON Output reset after send, Web Search stays on with an off choice per chat, Draft row, discard prompts, and work-line summary.

## Decisions (2026-12-26)

Chosen by zhuocun:

- Users see the new design on all screen sizes together. The flag stays off until phone, tablet and desktop are all ready.
- Continue extends the same answer. This API work is in scope. Follow-ups written by the model are not.
- The product is renamed from Olune to Glassbell, with Swing in Pearl (an amber glass bell on white) as its logo and app icon (`docs/brand/final/`, `docs/brand/brand.md`). Letter G is kept in `docs/brand/reserve/` and is not used in the product. The name and icon change together with the new design. The web address, hosting names, stored-data names and session cookie stay; moving the address is a separate step that needs approval.
- Remove the composer cost estimate and the welcome API-key prompt. Warn only when a message is unusually costly. Keys stay in Settings.
- Remove the four example prompts from the new-chat screen at every size, with nothing in their place.
- Guests can't use Web Search. Signed-in people have it on by default (2026-12-27). Guests can't use Deep Research either, and see it as available after signing in (2026-12-27). Any signed-in account can use it; neither Pro nor a personal key is needed.
- Compare searches the web, and each side runs its own search. It follows the chat's search setting. (2026-12-27; replaces no search in Compare.)
- For signed-in people, Web Search stays on after every send. Turning it off in the composer lasts for that chat; only Settings changes the default. Deep Research and JSON Output still apply to one message and reset. (2026-12-27; replaces the earlier rule that all three reset.)

Settled by the approved design:

- Retire Instrument Serif, the hero gradient and the composer glow. The dark page is pure black.
- A new question pins to the top. Dirty forms ask before discarding.
- A new chat starts with Deep Research and JSON Output off unless a saved preference turns them on, and both reset after send.
- Choosing a tool in the composer, or its reset after send, never changes the saved default. Only Settings does.
- A temporary chat's draft lasts for the visit only and is never written to storage.
- Drop the generic follow-ups.
- Keep the command palette, shortcuts, install, clarifying form and read-aloud voice.

Release rule: C29, C65, full drafts and same-answer Continue go live when ready. The tools reset, Web Search staying on, follow-up removal, the estimate and key-prompt removals, and pin-to-top change with the new design, behind the flag. Where this section conflicts with the text above, this section wins.

## Definition of done

Set 2026-12-26, from zhuocun's request for the best web performance and an app exactly the same as the design.

- [ ] Every screen and state in the approved phone, tablet and desktop designs matches the app in side-by-side screenshots, light and dark, in Chromium and WebKit. Any difference is listed and approved by zhuocun.
- [ ] Gestures, motion and interaction states match the design's behaviour.
- [ ] Every performance budget in `internal/web-performance-baseline.md` is met, and no metric is worse than the app before the refactor.
- [ ] Every feature in the inventory still works, except the removals listed under Decisions.
- [ ] Contrast meets WCAG AA. Keyboard, focus, Reduce Motion, Reduce Transparency and Increase Contrast work.
- [x] The UI library is chosen from measured prototypes in `internal/ui-library-choice.md` before component work starts. Result: Base UI 1.10.0, loaded on demand. The phone sheet uses Base UI Dialog with the prototype's springs, not Base UI Drawer. No second library and no glass kit.
- [ ] Each PR passes CI, an independent visual review and an independent code review.
- [ ] All screen sizes switch on together, and the live site is checked after release.

Before the design review: one PR for a lighter first load (Base UI upgrade, on-demand loading, CI size gates), with no visual change and no flag.

**Current build order (2026-12-27, replaces the table above):** three parallel PRs first: glass foundation, a pure split of `chat-thread.tsx`, and the Glassbell name and icons. Then areas A to G in `docs/web-redesign/build-spec.md` section 13 run in parallel, and one release PR switches everything on.

Earlier build order after the design review: one PR for tokens, glass and shared components, then as many parallel PRs as can avoid editing the same files.

## After the tablet and desktop spec

Reconcile this plan with `docs/web-redesign/` before orders 12 and 13. Do not start those orders from the phone prototype alone.
