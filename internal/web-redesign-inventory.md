---
cursor:
  subagentId: "bc-2b005868-945e-54c2-a9e4-dd2008a5a43f"
---

# Web redesign inventory

This inventory maps every current `web/` route, component and client-state surface in `zhuocun/agent` to the approved iPhone Liquid Glass prototype. It is the evidence file for `plans/web-redesign.plan.md`. The repository was read only. Tablet and desktop layouts are not designed here.

Sources: `/agent/repos/agent/web/`, `/agent/repos/agent/docs/design/UI_STANDARDS.md`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/ios-redesign/index.html`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/ios-redesign/design-notes.md`. Date of the read: 2026-12-26.

Disposition values:

- **Restyle.** Same feature and same structure. Tokens, chrome and layout change.
- **Rebuild.** Same feature. Structure, navigation or interaction changes to match the prototype.
- **New.** The prototype adds a surface or behaviour the current app lacks.
- **Removed.** The prototype drops the surface. The shipped web app must not drop it unless zhuocun decides to.
- **Keep.** The current app has the feature. The prototype omitted it. The web app keeps it.

Phone mapping uses the approved prototype. Tablet and desktop mapping is **blocked on design** wherever the prototype has no layout.

## Routes

| Current route | File | What it does today | Prototype counterpart | Disposition | Tablet / desktop |
| --- | --- | --- | --- | --- | --- |
| `/` | `/agent/repos/agent/web/src/app/page.tsx` | Mounts `ChatThread`. One client app owns welcome, thread, compare, sidebar and dialogs. | Phone stack: Chats, Chat, Compare. | Rebuild on phone. Restyle on wider widths after design. | Blocked on design for tablet and desktop shells. |
| `/share/[token]` | `/agent/repos/agent/web/src/app/share/[token]/page.tsx` | Public read-only conversation. | Shared Page sheet preview, plus a real public page. | Restyle. Keep the public route. | Restyle after the public-page spec. |
| `/status` | `/agent/repos/agent/web/src/app/status/page.tsx` | Public platform status. | Settings → Platform Status sheet. | Restyle. Keep the public route. The prototype also opens status from Settings. | Restyle after the public-page spec. |
| 404 | `/agent/repos/agent/web/src/app/not-found.tsx` | Not-found page with a link home. | None. | Restyle to the new tokens. Keep the page. | Same. |
| `/overlay-history-harness` | `/agent/repos/agent/web/src/app/overlay-history-harness/page.tsx` | Test-only overlay queue harness. Hidden in production. | None. | Keep. Update selectors if overlay markup changes. | Same. |
| Root layout | `/agent/repos/agent/web/src/app/layout.tsx` | Theme, i18n, tooltips, toasts, service worker, status-bar frost, Instrument Serif. | Prototype tokens, theme-color `#f3f4f8` / `#000`. | Restyle. Decision on Instrument Serif is open. | Same. |
| Manifest | `/agent/repos/agent/web/src/app/manifest.ts` | PWA manifest. | Prototype is a native-feeling phone UI. Install row is omitted there. | Keep the manifest. Install UI is a Keep item. | Same. |

The product has no other user-facing routes. Settings, search, compare, auth and share creation are overlays on `/`.

## Shell, navigation and chrome

| Current surface | File | Today | Prototype | Disposition | Tablet / desktop |
| --- | --- | --- | --- | --- | --- |
| App shell | `/agent/repos/agent/web/src/components/chat/app-shell.tsx` | Mobile drawer below 768 px. Persistent sidebar from 768 px. Edge swipe opens the drawer. Keyboard pins the shell to the visual viewport. | Stack navigation. Back is always visible. Swipe back from anywhere on Chat and Compare. | Rebuild on phone. | Blocked on design. Current 768 px drawer-to-rail swap stays until then. |
| Header | `/agent/repos/agent/web/src/components/chat/app-header.tsx` | Open sidebar, new chat, command palette, overflow with temporary chat, copy, Markdown, Word, PDF, share. | Floating 44 pt plates: back, title, new chat, chat menu. | Rebuild on phone. | Blocked on design. |
| Sidebar | `/agent/repos/agent/web/src/components/chat/sidebar.tsx` | History, pin, rename, archive, projects, tags, retention, select, bulk archive/tag/delete, search entry, install row. | Chats list with groups Pinned / Today / Yesterday / Previous 7 Days / Previous 30 Days / Older. Filter menu. Select mode. Row swipe and long press. | Rebuild on phone as the Chats screen. | Blocked on design. Desktop rail is a Keep until the desktop spec. |
| Theme toggle | `/agent/repos/agent/web/src/components/chat/theme-toggle.tsx` | Theme control in settings. | Appearance menu: Light, Dark, System. | Restyle. | Same. |
| Install app row | `/agent/repos/agent/web/src/components/chat/install-app-row.tsx` | Drawer row with Safari steps. | Omitted on iPhone. | Keep on the web app. | Placement blocked on design. |
| Command palette | `/agent/repos/agent/web/src/components/chat/command-palette.tsx` | Cmd/Ctrl+K. Also hosts advanced history search and filters. | Omitted on iPhone. Search lives on the Chats screen. | Keep the palette. Rebuild phone search as the Chats search capsule. | Palette placement blocked on design. |
| Shortcuts dialog | `/agent/repos/agent/web/src/components/chat/shortcuts-dialog.tsx` | Rebindable shortcuts. Settings tab. | Omitted on iPhone. | Keep. | Placement blocked on design. |
| Overlay history | `/agent/repos/agent/web/src/lib/use-overlay-history.ts` | Back closes the top overlay. | Sheets and menus close on Escape, grabber, Cancel and Back. | Restyle. Keep the history contract (UI-MOBILE-7). | Same. |
| Live region | `/agent/repos/agent/web/src/components/chat/live-region.tsx` | One polite status region. | Prototype `#live` region. | Restyle. Keep the contract (UI-STREAM-2). | Same. |
| Toasts | `/agent/repos/agent/web/src/components/ui/toast.tsx` | Severity toasts. Some carry actions. | One brief glass notice, with Undo where the action can be undone. | Rebuild presentation. Keep every current toast action. | Same. |
| Status-bar frost | `/agent/repos/agent/web/src/app/layout.tsx` | Fixed `chrome-frost` strip for the safe-area top. | Scroll-edge blur under the title. | Rebuild with the new edge effect. | Same on phone. Wider widths blocked on design. |

## Conversation list and organisation

| Current feature | Where it lives | Prototype | Disposition | Notes |
| --- | --- | --- | --- | --- |
| New chat | Sidebar and header | Compose button on Chats. Returns to an unsent draft when one exists. | Rebuild on phone. | Keep the action on every width. |
| Open chat | Sidebar row | Tap a row. Stack pushes Chat. | Rebuild on phone. | |
| Pin / unpin | Sidebar row and menu | Chat menu, row swipe, long press. | Restyle. | |
| Rename | Sidebar | Chat menu → Rename sheet. | Restyle. | |
| Archive / unarchive | Sidebar | Chat menu. Undo notice. | Restyle. | |
| Delete | Sidebar, with confirm | Confirm from the control. | Restyle. | |
| Projects | Sidebar collections | Filter menu, Projects and Tags settings, Organize sheet. | Rebuild presentation. Keep create, rename, delete, assign, defaults. | |
| Tags | Sidebar | Same. | Rebuild presentation. Keep create, rename, delete, assign. | |
| Retention hint | Sidebar row | Organize sheet and row meta “Expires in N days”. | Restyle. | |
| Select and bulk actions | Sidebar | Select Chats. Dock becomes Archive, Tag, Delete. | Rebuild on phone. | |
| Search | Sidebar search plus palette filters | Search capsule on Chats. Filters sheet: model, project, tag, dates, cost. | Rebuild on phone. Keep every current filter. | Current filters: model, project, cost min/max, date from/to, tag (`command-palette.tsx`). |
| Empty list | Sidebar empty copy | “No Chats Yet” and archive/project empty states. | Restyle. | |
| Draft row for an unsent new chat | Absent. New-chat draft uses IndexedDB key `__new_chat__` and does not appear as a list row. | Unsent new chat appears as a “Draft” row. | New. | Client-only. No API change. |
| Temporary chat | Header overflow and banner | Chat menu. Banner on the welcome surface. Leave asks “Discard this message?” when a draft exists. Temporary drafts are not written to IndexedDB today. | Restyle. Add session draft plus the leave confirmation. | Current app has no discard prompt, and it does not persist a temporary draft. |

## Thread, messages and streaming

| Current surface | File | Today | Prototype | Disposition |
| --- | --- | --- | --- | --- |
| Chat thread owner | `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` | Owns bootstrap, conversations, send, stop, continue, compare, settings, palette, banners. | Same product state, new chrome. | Rebuild chrome. Keep the state machine. |
| Welcome | `/agent/repos/agent/web/src/components/chat/welcome-screen.tsx` | Instrument Serif greeting, glass suggestion pills that fill the composer (`handlePromptSelect` calls `setDraft`), optional “Connect your API key”, AI disclosure. | Brand tile, sans greeting, four suggestion rows that fill the composer, AI note. No key prompt. | Rebuild presentation. Keep fill-not-send. Remove the welcome key prompt only if zhuocun agrees. Keys stay in Settings either way. |
| AI disclosure | `/agent/repos/agent/web/src/components/chat/ai-disclosure.tsx` | Welcome note. `olune.ai-disclosure.shown`. | Same note on a new chat. | Restyle. Keep the once-per-device rule (UI-TRUST-9). |
| Message list | `/agent/repos/agent/web/src/components/chat/message-list.tsx` | Virtual window after 80 messages. Follows the bottom. Jump to latest. | New question pins to the top. Page does not chase the answer. Jump button when the end is off screen. | Rebuild scroll policy. Keep virtualization. |
| User message | `/agent/repos/agent/web/src/components/chat/user-message.tsx` | End-aligned text. Edit, copy, branch. | End-aligned bubble. Quiet more button. Long press menu. | Restyle. Keep edit, copy, branch. |
| Assistant message | `/agent/repos/agent/web/src/components/chat/assistant-message.tsx` | Flat column. Nested reasoning, tools, sources, attribution, actions, errors. | Flat answer. One work line. Cards only for approval, research and code. | Rebuild the work line. Keep every recovery action. |
| Reasoning | `/agent/repos/agent/web/src/components/chat/reasoning-panel.tsx` | “Thought for Xs”. | Folded into the work line with searches and tool calls. | Rebuild. Keep Decision 09: hidden when none. |
| Tool group | `/agent/repos/agent/web/src/components/chat/tool-group-panel.tsx` | Nested tool cards. | Work line plus approval card when pending. | Rebuild. |
| Tool part | `/agent/repos/agent/web/src/components/chat/tool-part.tsx` | Tool call, approval, plan, clarify form. | Approval card and research plan. Clarify form omitted in the prototype. | Restyle approval and plan. Keep the clarify form. |
| Web search panel | `/agent/repos/agent/web/src/components/chat/web-search-panel.tsx` | Search queries and results. | Work line lists searches, including failures. | Rebuild. |
| Sources | `/agent/repos/agent/web/src/components/chat/sources-panel.tsx` | Sources panel and cards. | “N sources” opens a sheet. Citation markers open the same sheet. | Rebuild presentation. Keep provenance. |
| Citations | `/agent/repos/agent/web/src/components/chat/citation-rehype.ts`, `markdown-renderer.tsx` | Inline markers. | Inline markers, 32×44 pt hit area. | Restyle. Keep UI-STANDARDS C50. |
| Markdown | `/agent/repos/agent/web/src/components/chat/markdown-renderer.tsx`, `markdown-link.tsx` | Streamdown, code, tables, math, links with host. | Same content rules. Code blocks are white cards. Tables scroll. | Restyle. Keep link-host, math, print and share rendering. |
| Attribution | `/agent/repos/agent/web/src/components/chat/attribution-row.tsx` | Served model without hover. Substitution callout. | Model name in the footer. Amber note only when the chosen tier was not honoured. Auto is plain attribution. | Rebuild the substitution presentation. Keep UI-TRUST-1 and UI-TRUST-2. |
| Memory used | `/agent/repos/agent/web/src/components/chat/assistant-message.tsx` | “Memory used here” chip opens Memory. | Omitted. | Keep. |
| Ungrounded marker | `/agent/repos/agent/web/src/components/chat/ungrounded-marker.tsx` | “Answered without live sources.” | Same line. | Restyle. |
| Message actions | `/agent/repos/agent/web/src/components/chat/message-actions.tsx` | Copy, regenerate, regenerate with tier, helpful, not helpful, read aloud, speed, voice, continue, branch, edit, view spend. | Copy on the footer. Overflow menu holds the rest. Voice choice omitted. | Rebuild the menu. Keep voice choice. |
| Follow-ups | `/agent/repos/agent/web/src/components/chat/follow-up-chips.tsx` | Questions from the last paragraph, else “Tell me more” and “Give an example”. Selecting fills the composer. | Only answer-specific questions. No generic pair. Prototype comment says real suggestions need the API. | Rebuild. Drop the generic pair without an API change. Model-written suggestions need an API change. |
| Typing indicator | `/agent/repos/agent/web/src/components/chat/typing-indicator.tsx` | Pre-token indicator. | Work line plus activity indicator. | Rebuild. Keep the 150 ms acknowledgement. |
| Agentic parts | `/agent/repos/agent/web/src/components/chat/agentic-assistant-parts.tsx`, `subagent-panel.tsx` | Research plan, workers, partial synthesis, coercion callout. | Research card with meter, workers, stop, partial result. | Restyle. Keep every research state. |
| Continue | `chat-thread.tsx` `handleContinue`, API `continueTurn` | Keeps the stopped partial and streams a **new** assistant bubble. | Continue grows the **same** message. | Partial. UI can restyle the current two-bubble continue. Same-message growth needs an API and persistence change. |
| Stop | Composer Stop, UI-STREAM-7 | Partial text stays. Stopped chip. | Stopped note and Continue. | Restyle. |
| Failed turn | Assistant error, Retry | Partial text and Retry survive reload. | Error note with Try Again, Check Status, Edit, Appeal, Sign In, View Usage. | Restyle. Keep every recovery. |
| Compare | `/agent/repos/agent/web/src/components/chat/compare-view.tsx`, `compare-column.tsx` | Two columns. Unsaved. | Third stack screen. Segmented control picks which answer to show. | Rebuild on phone. Wider compare layout blocked on design. |
| Print | `globals.css` print block | Prints the whole thread. | None. | Keep. |

## Composer and per-message tools

| Current feature | File | Today | Prototype | Disposition |
| --- | --- | --- | --- | --- |
| Composer | `/agent/repos/agent/web/src/components/chat/composer.tsx` | Glass capsule. More actions, templates, camera, dictate, send/stop, model trigger, cost estimate. | One glass composer. Plus menu. Dictate / send / stop share the right button. | Rebuild. |
| Attachments | Composer file and camera inputs | Files and photos. DeepSeek rejects files. | Attach and Photo stay in the menu, explain why they are off, offer Change Provider. | Rebuild the disabled explanation. Keep camera and photo library. |
| Dictation | `/agent/repos/agent/web/src/lib/use-speech-recognition.ts` | Browser speech recognition. | Simulated dictation bar with cancel and keep. | Restyle. Keep the real Web Speech path. |
| Slash commands | `/agent/repos/agent/web/src/components/chat/slash-commands-popover.tsx` | `/` opens commands. | Commands grow inside the composer. | Restyle. |
| Templates | `template-picker-popover.tsx`, `template-library-dialog.tsx` | Insert a template. Library in Settings. | Plus menu → Use a Template. Inserts at the cursor. | Restyle. Keep library create, edit, delete. |
| Web search toggle | `chat-thread.tsx` `searchEnabled` | Session state. Preference `webSearchDefault` seeds it at bootstrap. Toggling also writes `webSearchDefault` through `persistPopupDefault`. Stays on after send. Turns off only when the tier cannot search. | Chip for this message. Resets after send. Saved with the draft. | Rebuild behaviour. Reset after send must not write the off state back as the saved default, unless zhuocun decides that. API already accepts `webSearch` per request. |
| JSON output | `jsonModeEnabled` | Session state. Preference `jsonModeDefault` seeds it. Toggling writes `jsonModeDefault`. Stays on after send. | Chip for this message. Resets after send. | Rebuild behaviour. Same default-write rule as Web Search. API already accepts `responseFormat`. |
| Deep Research | `deepResearchEnabled` | Session state. Preference `deepResearchDefault` seeds it. Toggling writes `deepResearchDefault`. Stays on after send. | Chip for this message. Resets after send. Disabled without Pro or a key. | Rebuild behaviour. Same default-write rule as Web Search. API already accepts `agenticMode`. |
| Model / provider / effort | `model-mode-picker.tsx`, `tier-picker.tsx` | Composer trigger. | Model sheet: tier, reasoning, provider. | Rebuild presentation. Keep directory and coming-soon providers. |
| Cost estimate | Composer `cost-estimate` | Pre-send estimate on the composer. | No token count in the composer. Price only on the selected model. Long-message cost note only when the draft is large. | Decision: keep or remove the estimate. UI-TRUST-4 still applies if any cost stays. |
| Draft text | `/agent/repos/agent/web/src/lib/offline-store.ts` | IndexedDB stores **text only**, keyed by conversation. Temporary chats and compare mode set `persistDrafts` false, so those drafts are not saved. | Draft stores text, files and tools. Saves on every change, including a temporary-chat draft for the current visit. Compare drafts use a compare key. | New client storage shape. No API. Temporary-chat drafts stay on the device only for the visit, then the leave prompt applies. |
| Attachment draft | Composer state | Attachments are not written to IndexedDB. A reload drops them. | Files are part of the draft. | New. |
| Send on Enter | Preferences | Setting exists. | Chat Defaults → Return Key Sends. | Restyle. |
| Show reasoning automatically | Preferences `autoExpandReasoning` | Setting exists. Work line can start open. | Chat Defaults → Show Reasoning Automatically. | Restyle. Keep the preference. |
| Offline send | Composer | Drafts stay on the device. | Send disabled while offline. Draft kept. | Restyle. |

## Settings, account and transparency

| Current surface | File | Today | Prototype | Disposition |
| --- | --- | --- | --- | --- |
| Settings dialog | `/agent/repos/agent/web/src/components/chat/settings-dialog.tsx` | Tabs: General, Activity, Memory, Templates, Models, Shortcuts. General holds account, billing, BYOK, appearance, chat defaults, custom instructions, project defaults, privacy, export, delete. | Full-height Settings sheet with grouped rows and pushed pages. Shortcuts omitted. | Rebuild on phone. Keep Shortcuts. Wider settings layout blocked on design. |
| Auth | `/agent/repos/agent/web/src/components/chat/auth-dialog.tsx` | Sign in and create account. | Account sheet. | Restyle. |
| BYOK | `/agent/repos/agent/web/src/components/chat/byok-form.tsx` | Keys in Settings. | Your API Keys pages. Guests must sign in. | Restyle. |
| Billing | Settings General | Upgrade to Pro, Buy credits, Manage billing, when checkout is available. | Account page says billing opens in Safari. | Keep the real checkout and portal. Restyle the rows. |
| Memory | `/agent/repos/agent/web/src/components/chat/memory-dialog.tsx` | Enable, add, edit, delete facts. | Memory page. | Restyle. |
| Activity | `/agent/repos/agent/web/src/components/chat/activity-dialog.tsx` | Processing rollup and events. | Activity page. | Restyle. |
| Model directory | `/agent/repos/agent/web/src/components/chat/model-directory-dialog.tsx` | Providers, policies, tiers. | Models and Data Policies. | Restyle. |
| Spend | `/agent/repos/agent/web/src/components/chat/spend-analytics-panel.tsx` | Ranges, daily bars, a screen-reader-only daily table, by-model breakdown, budgets, CSV and JSON export. | Usage and Spend: chart, visible table toggle, by model, top chats, budgets, CSV and JSON export. | Restyle. Add a visible “Show as Table” toggle. Keep both exports. |
| Usage meter and limits | `usage-meter.tsx`, `usage-limit-banner.tsx`, `usage-presentation.ts` | Meter and 80/95/100 notices. | Usage in Settings. Budget errors on the answer. | Restyle. Keep the working-surface notices (UI-STATE-4). |
| Custom instructions | Settings | Blur commits. Overlay Back still commits (UI-MOBILE-7). | Save button. Discard Changes? on leave. | Rebuild the save/discard contract. Keep the Back rule or replace it with an explicit decision. |
| Delete account | Settings, typed confirm in `chat-thread.tsx` | Type the account email, or `DELETE` when the account has no email. | Typed address. | Restyle. Keep the anonymous `DELETE` confirmation. |
| Data export | Settings | JSON download. | Export Your Data. | Restyle. |
| Platform status link | Settings and `/status` | Both exist. | Settings page. | Keep both. |
| Share dialog | `/agent/repos/agent/web/src/components/chat/share-dialog.tsx` | Create, copy and revoke a share link. Temporary chats cannot share. | Share sheet with a public-page preview. | Restyle. Keep create, copy, revoke and the temporary-chat refusal. |
| Shortcut key caps | `/agent/repos/agent/web/src/components/chat/key-caps.tsx` | Shortcut hints in the palette and shortcuts dialog. | Omitted on iPhone. | Keep with the palette and shortcuts. |
| Theme provider | `/agent/repos/agent/web/src/components/theme-provider.tsx` | `next-themes` class theme. | Appearance Light / Dark / System. | Keep. |
| Overlay harness | `/agent/repos/agent/web/src/app/overlay-history-harness/harness.tsx` | Nested overlay test surface. | None. | Keep. Update selectors if overlay markup changes. |
| Manifest shortcuts | `/agent/repos/agent/web/src/app/manifest.ts`, `chat-thread.tsx` | `/?action=new-chat`, `search`, `settings`. | None. | Keep. Phone search and settings must still open from those URLs. |

## Banners, errors and public pages

| Current surface | File | Prototype | Disposition |
| --- | --- | --- | --- |
| Offline banner | `/agent/repos/agent/web/src/components/chat/offline-banner.tsx` | Notice: Offline. Drafts stay on this device. | Restyle. Keep UI-CRAFT-11 stacking with the temporary banner. |
| Degraded banner | `/agent/repos/agent/web/src/components/chat/degraded-status-banner.tsx` | Notice with Status and Dismiss. | Restyle. |
| Temporary banner | `/agent/repos/agent/web/src/components/chat/temporary-chat-banner.tsx` | Welcome copy and title “Temporary Chat / Not saved”. | Restyle. Keep the banner contract (UI-TRUST-10). |
| Usage limit banner | `/agent/repos/agent/web/src/components/chat/usage-limit-banner.tsx` | Budget error actions. | Restyle. Keep the 80% working-surface notice. |
| Bootstrap timeout | `chat-thread.tsx` | Starting, Taking Longer Than Usual, Can't Reach the Server, Try Again. | Restyle. Keep UI-PERF-5. |
| Guest limit, rate limit, safety block and appeal | Assistant error actions | Same states in the prototype scenes. | Restyle. |
| Public share view | `/agent/repos/agent/web/src/components/share/public-conversation-view.tsx`, `public-attribution-row.tsx` | Shared Page preview. | Restyle the public route. Keep cost stripping (UI-TRUST-5). |
| Status view | `/agent/repos/agent/web/src/components/status/platform-status-view.tsx` | Status sheet. | Restyle the public route. |

## UI primitives

Every file under `/agent/repos/agent/web/src/components/ui/` is a restyle, not a product feature: `alert`, `badge`, `button`, `card`, `checkbox`, `collapsible`, `dialog`, `drawer`, `dropdown-menu`, `input`, `kbd`, `label`, `native-select`, `popover`, `progress`, `scroll-area`, `separator`, `switch`, `tabs`, `textarea`, `toast`, `toggle`, `toggle-group`, `tooltip`.

`card.tsx` `CardTitle` applies `font-heading` and is unused. That is UI-STANDARDS C65. The composer attachment chips use `text-xs`, which is the other half of C65.

Glass today is `glass-regular`, `glass-strong`, `glass-clear`, `glass-capsule` and `chrome-frost` in `/agent/repos/agent/web/src/app/globals.css`. The prototype uses one `.lg` material, regular only, never stacked, never on messages.

## Client libraries

These files are not screens. They stay unless a later pull request names them.

| File | Role today | Disposition |
| --- | --- | --- |
| `apiClient.ts`, `types.ts`, `stream-client.ts` | HTTP, wire types, SSE buffer | Keep. Continue stays a new assistant message unless the optional API work lands. |
| `offline-store.ts` | Text drafts | Extend for files and tools. |
| `use-overlay-history.ts`, `use-visual-viewport.ts`, `use-virtual-message-window.ts` | Back stack, keyboard, virtualization | Keep. Phone stack must reuse the overlay history contract. |
| `use-speech-recognition.ts`, `use-speech-synthesis.ts` | Dictate and read aloud | Keep. |
| `use-keyboard-shortcuts.ts`, `shortcut-defaults.ts`, `shortcut-format.ts` | Shortcuts | Keep. |
| `use-pwa-install.ts`, `use-online-status.ts`, `use-haptic.ts` | Install, offline, haptics | Keep. |
| `use-swipe-actions.ts`, `use-swipe-dismiss.ts` | Row swipe and overlay dismiss | Restyle targets. Keep a visible control for every gesture. |
| `composer-enter.ts`, `cost-estimate.ts`, `format-attachment-size.ts` | Enter policy, cost, attachment size | Keep. Cost estimate stays until zhuocun decides. |
| `model-tiers.ts`, `reasoning-efforts.ts`, `money.ts` | Tier, effort, money copy | Keep. |
| `tool-groups.ts`, `strip-tool-markup.ts`, `empty-reply.ts`, `subagent-outcome.ts`, `agentic-layout.ts` | Tool and research presentation helpers | Keep behaviour. Work-line restyle may change the callers. |
| `markdown` helpers: `code-highlight-detect.ts`, `code-highlighter.ts`, `math-detect.ts`, `math-plugin.ts` | Code and math | Keep. |
| `chat-chrome-padding.ts`, `motion.ts`, `scheduler-yield.ts`, `telemetry.ts`, `mock-data.ts`, `utils.ts` | Layout, motion, telemetry, fixtures | Keep. |
| `i18n/context.tsx`, `i18n/messages.ts` | English UI strings | Keep English. Add strings for new chrome. Do not add a Chinese locale from the prototype samples. |

## Client state and storage

| State | Where | Prototype | Disposition |
| --- | --- | --- | --- |
| Session cookie | API `Set-Cookie` via the FE proxy | Signed-in and guest scenes | Keep |
| Bootstrap payload | `GET /api/bootstrap` | Session start | Keep |
| Conversation list and active id | `chat-thread.tsx` | `CHATS`, `S.cur`, `S.fresh` | Keep data. Rebuild navigation. |
| Messages and stream | `chat-thread.tsx`, `stream-client.ts` | Scripted stream | Keep. Isolate glass from per-frame message paints. |
| Compare | `compareMode`, two tier ids, one turn | `S.cmp` | Keep. Rebuild phone layout. |
| Temporary flag | `isTemporary` | `S.temp` | Keep. Add leave confirm. |
| Search, JSON, Deep Research | React state in `chat-thread.tsx` | Per-message chips | Rebuild lifetime. |
| Tier, provider, effort | Thread state and preferences | `S.tier`, `S.provider`, `S.effort` | Keep |
| Draft text | IndexedDB `olune-offline` | `S.drafts` | Extend to files and tools. |
| Preferred provider | `localStorage` `olune.preferredProviderId` | In-memory in the prototype | Keep |
| Theme | `next-themes` | Appearance | Keep |
| TTS rate and voice | `olune.tts.rate`, `olune.tts.voiceURI` | Rate only. System voice. | Keep voice choice. |
| AI disclosure | `olune.ai-disclosure.shown` | Shown on new chat | Keep |
| Install hint | `olune.install-hint.dismissed` | Omitted | Keep |
| RTL test hook | Cookie `rtl`, query `?rtl=1` | None | Keep. C29 still fails: `.rtl-flip` is unused. |
| i18n | `/agent/repos/agent/web/src/lib/i18n/messages.ts` | English UI. Sample chats include Chinese content. | Keep English UI. Chinese in the prototype is sample content, not a locale. |
| Shortcuts overrides | Preferences | Omitted | Keep |
| Overlay stack | `use-overlay-history.ts` | Sheet and menu stack | Keep |

## Features the prototype omits and the web app must keep

These are Keep items. Removing them would drop a shipped feature.

- Command palette and rebindable shortcuts.
- Install-app row and the service worker.
- Deep Research clarifying form (`plan-clarify-detail`).
- Read-aloud voice choice.
- Real camera, photo library and file picker. The prototype simulates them.
- Real billing checkout and portal. The prototype shows a message.
- Word download and PDF print. The prototype shows a message. The web app already builds both in `chat-thread.tsx` and `app-header.tsx`.
- Public `/share/[token]` and `/status` routes. The prototype previews them inside sheets.
- Share create, copy and revoke.
- “Memory used here” on an answer that used saved facts.
- Manifest shortcuts `/?action=new-chat`, `search` and `settings`.
- Web Search preference default, which the current app already seeds at bootstrap.
- Print of the live conversation.
- Desktop sidebar, 768 px breakpoint, and hover tooltips.
- RTL test hook.
- Cost estimate in the composer, until zhuocun decides.
- “Connect your API key” on the welcome surface, until zhuocun decides.

## Prototype features the current app or API does not fully support

| Prototype behaviour | Current support | What it would take |
| --- | --- | --- |
| Continue grows the same stopped message | API `continueTurn` keeps the partial and streams a new assistant message. | API, persistence and client change so the stopped row is appended in place. Temporary chats reject continue today. |
| Follow-ups written for this answer | Client heuristic, plus two generic fallbacks. No suggestion field on the stream. | Dropping the generic pair is client-only. Model-written suggestions need a new response field and fake-provider fixtures. |
| Draft row, files and tools in the draft | Text-only IndexedDB draft. No list row. Attachments are memory-only. | Client storage and list UI. No API. |
| Tools reset after each send | Tools stay on for the session. Toggling a tool also writes `webSearchDefault`, `jsonModeDefault` or `deepResearchDefault`. | Client change. Reset the chip after send. Do not write that reset into the saved default unless zhuocun decides that. Decide whether preferences still seed the next draft. |
| Discard Changes? on settings forms | Custom instructions commit on blur. No discard prompt. | Client change. Reconcile with UI-MOBILE-7, which requires Back to commit custom instructions. |
| Leave temporary chat asks before discarding a draft | No such prompt. Temporary chats also skip IndexedDB drafts. | Client change. Keep temporary chats off the saved-chat Draft row. Hold the draft only for the visit, then ask on leave. |
| Suggestions fill the composer | Already true. Welcome pills and follow-up chips call `setDraft`. They do not send. | Restyle only. |
| Answer-specific follow-up from the model | Absent | API, if zhuocun wants more than the heuristic. |
| Spend chart “Show as Table” | Daily spend is a bar chart. The same values exist in a screen-reader-only table. CSV and JSON export already ship. | Add a visible table toggle. Restyle the existing exports. |
| Billing, camera, Word and PDF as system sheets | Web already implements billing, camera, Word and PDF in browser form. | No new capability. Do not replace working web actions with the prototype’s placeholder message. |
| In-place research continue after stop | Stop keeps the partial research result. `continueTurn` keeps that stopped assistant row and streams a new assistant message. `continueTurn` cannot resume a tool-approval checkpoint. | Same-message growth is the same API gap as ordinary Continue. Resuming a paused approval stays on the approval path. |
| Swipe back during streaming | Not a current gesture. Drawer edge swipe exists. | Client gesture work on the phone shell. |
| Liquid Glass refraction | Current glass is blur and tint. | Client CSS/SVG. Safari cannot run the prototype’s SVG backdrop filter. Ship the bevel fallback. |
| Dynamic Type AX sizes | Rem-based type exists. No iOS text-style table. | Client type ramp. Keep UI-TYPE-3. |

## Open UI-STANDARDS items that belong to this refactor

**C29.** Clause UI-LAYOUT-8. `/agent/repos/agent/web/src/app/globals.css` defines `.rtl-flip` and `[data-rtl-flip]`. No component uses them. Phone Back chevrons and disclosure chevrons must flip under `?rtl=1`.

**C65.** Clauses UI-TYPE-2 and UI-TYPE-4. Unused `CardTitle` in `/agent/repos/agent/web/src/components/ui/card.tsx` uses `font-heading`. Composer attachment chips and the attachment notice use `text-xs` with no mobile type step.

## E2E and audit surfaces that will move

The suite is Chromium-only (`/agent/repos/agent/web/playwright.config.ts`). Coverage floors in `/agent/repos/agent/web/.nycrc.json`: statements 73, lines 77, functions 75, branches 64.

Specs that select the current shell and will fail if the phone drawer, sidebar test ids or header labels change without a matching test update:

- `app-shell.spec.ts`, `drawer-resize.spec.ts`, `banners-coachmark.spec.ts` — “Open sidebar”, `role=dialog` Navigation, install row.
- `conversation.spec.ts`, `conversation-org.spec.ts`, `history-search.spec.ts`, `projects.spec.ts`, `retention.spec.ts` — sidebar rows, rename, search filters.
- `command-palette.spec.ts`, `shortcuts.spec.ts` — palette and shortcuts must remain reachable.
- `settings.spec.ts`, `memory.spec.ts`, `activity.spec.ts`, `model-directory.spec.ts` — settings tabs and test ids such as `open-memory-button`.
- `composer-extras.spec.ts`, `composer-enter.spec.ts`, `vision.spec.ts`, `voice.spec.ts`, `prompt-templates.spec.ts` — composer controls.
- `chat-message-actions.spec.ts`, `cost-and-reasoning.spec.ts`, `tool-approval.spec.ts`, `tool-group.spec.ts`, `agentic.spec.ts`, `web-search-panel.spec.ts` — message chrome.
- `compare.spec.ts` — compare columns and tabs.
- `share-dialog.spec.ts`, `share-view.spec.ts` — share.
- `auth-dialog.spec.ts`, `account-data.spec.ts`, `spend.spec.ts`, `usage-limit-notice.spec.ts` — account, export, spend and budget notices.
- `overlay-history.spec.ts`, `persistence.spec.ts`, `bootstrap.spec.ts`, `ai-disclosure.spec.ts` — Back, drafts, first paint, disclosure.
- `provider-selection.spec.ts`, `model-popup-persistence.spec.ts`, `theme-i18n.spec.ts`, `first-turn-typing.spec.ts` — model, theme, typing acknowledgement.
- `markdown-*.spec.ts`, `math-detect.spec.ts`, `leaked-markup.spec.ts`, `ui-primitives.spec.ts`, `bug-hunt-frontend.spec.ts` — rendering and primitives. These fail if markup or roles change without a matching update.
- `a11y-structure.spec.ts`, `medium-a11y.spec.ts`, `touch-targets.spec.ts`, `low-ui-standards.spec.ts`, `focus-contrast.spec.ts` — landmarks, 44 px targets, contrast.
- `streaming.spec.ts`, `message-list.spec.ts`, `print-conversation.spec.ts` — stream, virtualization, print.
- `tests/audit/ui.audit.ts` — walks drawer, palette, settings tabs and both public routes.

Keep existing `data-testid` values unless a PR updates every spec that uses them in the same change.

## Tablet and desktop

The approved prototype is a phone. Its desktop chrome is a preview frame around that phone, not a product layout. Until `docs/web-redesign/` lands:

- Do not replace the 768 px sidebar with the phone stack on tablet or desktop.
- Do not invent a two-pane Liquid Glass shell.
- Token, material, message, composer, draft and settings-content work can proceed on the current wide layout.
- Phone stack, phone Chats screen and phone sheet navigation wait for a width gate: apply them below the current mobile breakpoint only after zhuocun accepts that split, or wait for the tablet and desktop spec and apply one navigation model.

## Current glass and standards conflicts with the prototype

- Decision 02 and 16: iOS-blue accent, welcome hero gradient, Instrument Serif, composer glow. The prototype uses night blue / pale moonlight, no hero gradient, sans greeting, brand tile.
- Decision 06 and UI-LAYOUT-5: glass on chrome. The prototype agrees, and also forbids stacked glass.
- Decision 07 and UI-COMPOSER-5: composer focus glow. The prototype uses glass highlight, not the current glow.
- UI-LAYOUT-4: no resting shadow inside the message column. A filled user bubble must stay flat, or the clause must change.
- UI-LAYOUT-9: role by alignment. The prototype keeps end-aligned user bubbles, so alignment can stay.
- UI-COMPOSER-7: a control with no capable route is hidden or disabled with a reason. The prototype keeps Attach and Photo visible, explains why they are off, and offers Change Provider. That matches the “disabled with a reason” branch.
- UI-STREAM-5: follow the bottom unless the reader scrolled away. The prototype pins a new question to the top and does not chase the answer.
- UI-STATE-7: one hero plus 3–4 prompt cards. The prototype uses four suggestion rows.
- UI-FOCUS-6: named history navigation. A phone Chats screen must still expose that landmark.
- UI-TYPE-1 and UI-TYPE-2: Instrument Serif on the welcome greeting. The prototype does not use it.
- Light page `#f3f4f8` and dark page `#000`. Current tokens are a cool near-white and a navy canvas. UI-CRAFT-12 forbids large pure black surfaces. The prototype dark page is pure black. That conflict needs a standards ruling.
