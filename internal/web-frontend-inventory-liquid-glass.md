---
cursor:
  subagentId: "bc-3241df71-ee5c-544e-adee-198627f5bfe7"
---

# Web frontend inventory (Liquid Glass iPhone prototype mapping)

Read-only audit of `/agent/repos/agent/web/` as of this run. Sources: `web/src/app/**`, `web/src/components/**`, `web/src/lib/**`, `web/tests/e2e/**`, `web/.nycrc.json`.

---

## 1. Routes (`web/src/app/`)

| URL | File | Renders | Auth / session | User-facing |
| --- | --- | --- | --- | --- |
| `/` | `page.tsx` | `<ChatThread />` — full chat app | Anonymous-first session via `/api/bootstrap` (`Set-Cookie` on same-origin `/api/*` rewrite). All identity in signed cookie; no route guard. | Yes (primary product) |
| *(all pages)* | `layout.tsx` | Root shell: `ThemeProvider`, `I18nProvider` (`locale` default `en`, `dir` from `rtl` cookie), `TooltipProvider`, `Toaster`, safe-area status strip, prod SW register | `cookies().get("rtl")` for SSR `dir`; `DirController` syncs `?rtl=0|1` to cookie + `document.documentElement.dir` | Yes |
| `/share/[token]` | `share/[token]/page.tsx` | Server shell + `<PublicConversationView token={token} />` | Public read-only; client fetches share payload via `apiClient` | Yes (capability link; `robots: noindex`) |
| `/status` | `status/page.tsx` | `<PlatformStatusView />` | Public; `fetchPlatformStatus` | Yes (ops; `noindex`) |
| *(404)* | `not-found.tsx` | Static 404 + link home | None | Yes |
| `/manifest.webmanifest` | `manifest.ts` | PWA manifest (`standalone`, icons, shortcuts `/?action=new-chat|search|settings`) | N/A | Install surface |
| `/overlay-history-harness` | `overlay-history-harness/page.tsx` | `OverlayHistoryHarness` nested dialogs | **`notFound()` in production** — e2e/dev only | No (test harness) |
| Static assets | `globals.css`, `icon.png`, `apple-icon.png` | Global tokens (incl. Liquid Glass material vars), typography utilities | N/A | Yes |

**Deep links (same `/` route, client):** `chat-thread.tsx` handles `?action=new-chat|search|settings` (manifest shortcuts) and palette filter mode via sidebar “Advanced search”.

---

## 2. App shell and navigation

### Composition (`chat-thread.tsx` → `AppShell`)

- **`AppShell`** (`app-shell.tsx`): `flex h-dvh`; **desktop** persistent sidebar `aside` `md:flex`, width `md:w-72` when `sidebarOpen`, hidden below `md`; **mobile** same `<Sidebar />` inside **left `Drawer`** (`ui/drawer.tsx`).
- **Breakpoint 768px (`md`)**: Desktop rail replaces drawer; `useEffect` closes mobile drawer when `(min-width: 768px)` matches (resize must not leave scrim).
- **Edge swipe**: On `<main>`, touch/pen only, left **20px** zone, **32px** horizontal threshold; disabled when drawer open or desktop.
- **iOS keyboard**: `useVisualViewport` pins shell height/translate when `keyboardInset > 0`.
- **Haptics**: Drawer open/close centralized in `handleMobileNavOpenChange`.

### Header (`app-header.tsx`)

- **Mobile** (`md:hidden`): Menu → `onOpenMobileNav`; overflow menu (copy/download/print/docx/share/temporary ghost).
- **Desktop**: Optional second Menu when `!sidebarOpen` → `onOpenSidebar`.
- **Command palette** affordance in trailing pill (`onOpenCommandPalette`) + `KeyCaps` for effective `palette` shortcut.
- **Print / export**: `onPrintConversation`, `onDownloadDocx`, Markdown download — gated by `canCopyConversation` / share rules.
- **Center slot**: Welcome-only “Olune” wordmark (not display serif).

### Sidebar (`sidebar.tsx`)

- Mounted twice in spirit: one instance passed to `AppShell` (rail + drawer).
- **Search**: Inline filter + optional `onOpenAdvancedSearch` → parent sets `paletteFilterMode` + opens `CommandPalette`.
- **Collections**: Projects, tags, archived sections; recency buckets (pinned/today/…); swipe actions on rows (touch).
- **Bulk select**: `sidebar-select-toggle`, checkboxes, bulk archive/tag/delete bar.
- **Footer**: Account chip, usage hints, settings, sign-in/out, **`InstallAppRow`**, collapse on desktop.

### Theme toggle (`theme-toggle.tsx`)

- Used in **Settings → Appearance** and **public** share/status headers.
- `next-themes`: light / dark / system; `aria-label="Change theme"`.

### Install app row (`install-app-row.tsx`)

- **`usePwaInstallMode`**: Chromium deferred prompt or iOS Share instructions toast.
- Dismiss → `localStorage` `olune.install-hint.dismissed`.
- `data-testid="install-app-row"`.

### Overlay history (`lib/use-overlay-history.ts`)

- Stack key: **`history.state.oluneOverlays`** (`OVERLAY_HISTORY_KEY`).
- **Push** on overlay open; **Back** closes topmost; UI close calls `history.back()` when top entry.
- Wired in: **`Dialog` root**, **`Drawer` root**, **`CommandPalette`** (stable `useId()` per instance).
- **Reload with open overlays**: boot walks `history.go(-depth)` to drop stale entries.
- **`reloadAfterIdentityChange()`**: sign-in/out/delete — unwind overlays then `location.replace` so bfcache does not show old guest UI.

---

## 3. Components (`web/src/components/`)

**Mount tree (main chat):** `ChatThread` owns almost all chat components; public routes mount share/status views separately.

### `chat/` (52 files)

| File | Purpose | Key UX / testids / a11y | Parent |
| --- | --- | --- | --- |
| `activity-dialog.tsx` | Activity tab body: data-processing rollup, event list, load-more, switch-route CTA | `activity-dialog`, `activity-list`, `activity-event`, `activity-load-more`, `data-processing-bucket` | `SettingsDialog` tab |
| `agentic-assistant-parts.tsx` | Renders agentic message parts (reasoning, answers, warnings) for streaming/commit | `partial-synthesis-warning`, `assistant-answer`, `assistant-empty-fallback` | `AssistantMessage` |
| `ai-disclosure.tsx` | First-send regulatory copy on welcome | `ai-interaction-disclosure`; key `olune.ai-disclosure.shown` | `WelcomeScreen` |
| `app-header.tsx` | Top toolbar | `aria-label="Chat toolbar"`; mobile menu, overflow | `ChatThread` top chrome |
| `app-shell.tsx` | Sidebar + drawer + main layout | Edge swipe on `main` | `ChatThread` |
| `assistant-message.tsx` | Assistant bubble: parts, errors, tool HITL, subagent, actions | `assistant-message`, `reasoning-panel`, tool panels, `stopped-chip`, `assistant-error-*`, safety, `memory-used-chip` | `MessageList` |
| `attribution-row.tsx` | Model/cost/substitution footer on answers | `message-attribution`, `attribution-substitution` | `AssistantMessage` |
| `auth-dialog.tsx` | Sign-in / sign-up modal | Form labels; no testids | `ChatThread` |
| `byok-form.tsx` | BYOK key entry per provider | Telemetry events; guest → sign-in | `SettingsDialog` General |
| `chat-thread.tsx` | **Root controller** (~5k LOC): bootstrap, messages, stream, compare, settings, palette, sidebar props | Many dialogs; see §4 | `app/page.tsx` |
| `citation-rehype.ts` | Rehype plugin for `[n]` citations | — | `MarkdownRenderer` |
| `command-palette.tsx` | Cmd/Ctrl+K command + history search/filter mode | `search-dialog`, `search-query-input`, `palette-filter-toggle`, `search-results`, `search-result`, filters | `ChatThread` |
| `compare-column.tsx` | Single compare column stream | `compare-column`, `compare-column-tier` | `CompareView` |
| `compare-view.tsx` | 2-up compare layout + tabs | `compare-view`, `compare-tab`, `compare-slot-0/1`, `CompareTierBar` → `compare-tier-bar` | `ChatThread` when `compareMode` |
| `composer.tsx` | Message input, attachments, dictation, templates, model picker slot | `composer-textarea`, `composer-send`, `composer-send-blocked`, `composer-more-actions`, `composer-file-input`, `composer-camera*`, `composer-dictate`, `composer-templates`, `cost-estimate` | `ChatThread` bottom chrome |
| `degraded-status-banner.tsx` | Polls `/api/status`, dismissible degraded pill | `degraded-status-banner` | `ChatThread` top (hidden when offline) |
| `follow-up-chips.tsx` | Suggested follow-ups on last answer | `follow-up-chips`, `follow-up-chip` | `AssistantMessage` |
| `install-app-row.tsx` | PWA install hint | `install-app-row` | `Sidebar` footer |
| `key-caps.tsx` | Renders shortcut hint chips | — | `AppHeader`, shortcuts UI |
| `live-region.tsx` | `aria-live` announcements | — | `ChatThread` |
| `markdown-link.tsx` | Safe links + host label in tests | `markdown-link-host` | `MarkdownRenderer` |
| `markdown-renderer.tsx` | Streamdown + Shiki + mermaid + math | `citation-marker` | Messages / public view |
| `memory-dialog.tsx` | Memory CRUD + enable toggle | `memory-dialog`, `memory-list`, `memory-fact`, `memory-enabled-switch`, edit/delete controls | Settings tab |
| `message-actions.tsx` | Copy, feedback, regenerate menu, continue, branch, read-aloud, view spend | `copy`, `message-actions-overflow`, `continue-turn`, `branch`, `read-aloud*`, `view-spend`, `regenerate-with-tier-${id}` | `AssistantMessage` |
| `message-list.tsx` | Scroll region, virtualization, jump-to-latest | `role="list"` / `listitem`; `message-list-row` | `ChatThread` |
| `model-directory-dialog.tsx` | Model/policy directory | `model-directory-dialog`, `directory-tier`, `directory-provider`, `data-policy` | Settings tab |
| `model-mode-picker.tsx` | Tier, provider, effort, web search, deep research, JSON toggles | `model-mode-trigger`, `picker-advanced`, `web-search-toggle`, `deep-research-toggle`, `json-mode-toggle` | `Composer` slot |
| `offline-banner.tsx` | Offline pill | `offline-banner` | `ChatThread` top |
| `reasoning-panel.tsx` | Collapsible thinking trace | `reasoning-panel`, `ui-caption` trigger | Assistant parts |
| `settings-dialog.tsx` | Hub: General + Activity/Memory/Templates/Models/Shortcuts tabs | Tab testids: `open-activity-button`, `open-memory-button`, `open-templates-button`, `open-model-directory-button`, `open-shortcuts-button`; `settings-back-button`; spend/BYOK/project panels | `ChatThread` |
| `share-dialog.tsx` | Create/revoke share links | `share-create-link`, `share-remove-link`, `share-revoke-*` | `ChatThread` |
| `shortcuts-dialog.tsx` | Shortcut list + rebind | `shortcuts-customize-toggle`, `shortcut-rebind-${id}`, `shortcut-reset-*` | Settings tab |
| `sidebar.tsx` | Nav, history, org, bulk actions | Extensive `sidebar-*` testids (see §9) | `AppShell` |
| `slash-commands-popover.tsx` | `/` commands list | Combobox `aria-*` with composer | `Composer` |
| `sources-panel.tsx` | Web sources list | `sources-panel`, `source-card`, `sources-provenance` | Assistant / public |
| `spend-analytics-panel.tsx` | Spend charts + CSV/JSON export | `spend-analytics-panel`, `spend-range-${days}`, exports | Settings General |
| `subagent-panel.tsx` | Deep research worker rows | `subagent-panel`, `subagent-row`, outcome icons, `run-cost-meter` | `AssistantMessage` agentic |
| `template-library-dialog.tsx` | Template CRUD | `template-dialog`, `template-item`, add/edit/delete testids | Settings tab |
| `template-picker-popover.tsx` | Composer template picker | `template-picker`, `template-picker-option` | `Composer` |
| `temporary-chat-banner.tsx` | Off-the-record mode | `temporary-chat-banner` | `ChatThread` top |
| `theme-toggle.tsx` | Theme dropdown | `aria-label="Change theme"` | Settings, public pages |
| `tier-picker.tsx` | Default tier in settings | — | `SettingsDialog` |
| `tool-group-panel.tsx` | Grouped tool calls | `tool-group-panel`, `tool-group-trigger` | `AssistantMessage` |
| `tool-part.tsx` | Single tool call/result; plan approval/clarify forms | `tool-call-part`, `tool-result-part`, `tool-approve`, `tool-deny`, `plan-clarify-detail`, `plan-clarify-answer-${idx}` | Assistant |
| `typing-indicator.tsx` | Welcome exit loading | `typing-indicator` | Welcome overlay |
| `ungrounded-marker.tsx` | Ungrounded answer badge | `ungrounded-marker` | Public view |
| `usage-limit-banner.tsx` | Budget limit pill | `usage-limit-banner` | `ChatThread` top |
| `usage-meter.tsx` | Budget meter in settings | — | `SettingsDialog` |
| `usage-presentation.ts` | Pure helpers for meter/limit copy | — | Banners / meter |
| `user-message.tsx` | User bubble + inline edit | `user-message-text`, `user-message-edit` | `MessageList` |
| `web-search-panel.tsx` | Search runs collapsible | `web-search-panel`, `web-search-run`, `web-search-trigger` | Assistant / subagent |
| `welcome-screen.tsx` | First-run hero + suggestions | `font-heading` greeting; mounts `AiDisclosure` | `ChatThread` when empty |

### `share/`

| File | Purpose | testids | Parent |
| --- | --- | --- | --- |
| `public-conversation-view.tsx` | Read-only shared thread + header | `public-conversation-title`, `public-user-message`, `public-assistant-message`, `public-assistant-answer`, `public-unavailable`, `public-failed-state` | `share/[token]/page` |
| `public-attribution-row.tsx` | Attribution on public messages | `public-attribution`, `public-attribution-substitution` | Public assistant rows |

### `status/`

| File | Purpose | testids | Parent |
| --- | --- | --- | --- |
| `platform-status-view.tsx` | Operational/degraded summary | `platform-status` | `status/page` |

### `theme-provider.tsx`

- Thin re-export of `next-themes` `ThemeProvider` (`attribute="class"`, `defaultTheme="system"` in layout).

### `ui/` (primitives — Base UI + Tailwind)

Shared building blocks: `alert`, `badge`, `button`, `card` (+ **`CardTitle`** with `font-heading` — rarely used directly; settings bodies use `Card` without `CardTitle` in most places), `checkbox`, `collapsible`, **`dialog`** (overlay history), **`drawer`** (overlay history + swipe dismiss), `dropdown-menu`, `input`, `kbd`, `label`, `native-select`, `popover`, `progress`, `scroll-area`, `separator`, `switch`, `tabs`, `textarea`, **`toast`** (`showToast`, `Toaster` in layout), `toggle`, `toggle-group`, `tooltip`.

**Excluded from coverage (may be stale paths):** `.nycrc.json` lists `history-search-dialog.tsx`, `spend-dialog.tsx`, `skeleton.tsx` — **not present** under `web/src/components/chat/` today; advanced search lives in **`command-palette.tsx`** filter mode.

---

## 4. Client state (`ChatThread` + storage)

### Server-hydrated (bootstrap once, then local mutations)

| Domain | State | Source / notes |
| --- | --- | --- |
| Identity | `bootstrap.account` → `AccountInfo` | Guest vs registered `isAnonymous` |
| Preferences | `bootstrap.preferences` → `UserPreferences` | Optimistic `putPreferences` queue in `chat-thread.tsx` |
| Usage / caps | `bootstrap.usage` → `UsageBudget` | Drives `UsageLimitBanner`, `UsageMeter`, send blocking |
| Model registry | `bootstrap.modelTiers` | Tier/provider effective routing |
| Conversations list | `conversations` hydrated from `bootstrap.conversations` | Sidebar + palette |
| Projects / tags | `projects`, `tags`, `activeTagId` | Sidebar filters & assignments |
| Suggestions | `bootstrap.suggestions` | Welcome chips |
| Agentic flag | `bootstrap.agenticEnabled` | Gates deep research UI + wire `agenticMode` |

### Active session (React state in `chat-thread.tsx`)

| Concern | State vars / refs |
| --- | --- |
| Current thread | `activeConversationId`, `messages`, `isTemporary` |
| Streaming | `useApiStream` → `state`, `pendingId`, `pendingMessage`; `isStreaming`, `isBusy` |
| Composer model | `selectedTierId`, `selectedProviderId`, `selectedReasoningEffortId` |
| Composer toggles | `searchEnabled`, `jsonModeEnabled`, `deepResearchEnabled` (+ `*AtSendRef` captured per turn) |
| Compare | `compareMode`, `compareTierIds`, `compareTurn`, `compareUserMessage`, `compareStreaming` |
| Shell UI | `sidebarOpen`, `mobileNavOpen`, `settingsOpen`, `settingsInitialTab`, `settingsInitialFocus` |
| Overlays | `paletteOpen`, `paletteFilterMode`, `authOpen`, `shareOpen`, `paletteCreate` |
| Search | `conversationSearch`, `conversationSearchState` (debounced API) |
| Selection / branch | `branchingMessageId`, sidebar bulk selection owned in `Sidebar` local state |
| Banners | `degradedActive` (from `DegradedStatusBanner`), `online` (`useOnlineStatus`), usage limit derived |
| Welcome animation | `welcomeExiting`, `welcomeSeamLanding` |
| Delete account | `pendingDeleteAccount`, `deleteConfirmText` |

### Composer-local (`composer.tsx`)

- Draft text, **`attachments`** (cleared on send), slash/template popover indices, dictation (`useSpeechRecognition`), template list fetch.

### Drafts (IndexedDB `olune-offline`, store `drafts`)

- Keys: conversation id or **`__new_chat__`** (`NEW_CHAT_DRAFT_KEY`).
- Disabled when `isTemporary` or `compareMode` (`persistDrafts={false}`).

### localStorage keys

| Key | Module | Purpose |
| --- | --- | --- |
| `olune.ai-disclosure.shown` | `ai-disclosure.tsx` | Hide welcome disclosure after first send |
| `olune.preferredProviderId` | `chat-thread.tsx` | Provider fast-path (mirrored to `preferences.defaultProviderId`) |
| `olune.install-hint.dismissed` | `install-app-row.tsx` | Hide install row |
| `olune.tts.rate` | `use-speech-synthesis.ts` | Read-aloud speed |
| `olune.tts.voiceURI` | `use-speech-synthesis.ts` | Voice selection |
| `theme` | **next-themes** (implicit) | Theme class on `<html>` |

### Cookies

| Cookie | Purpose |
| --- | --- |
| `rtl` | `0`/`1` for document direction (SSR + `DirController`) |
| Session cookie | BE `sid` via `/api/*` (not FE-stored) |

### sessionStorage

- **Not used** in `web/src`.

### Feature / env gates

| Signal | UI effect |
| --- | --- |
| `bootstrap.agenticEnabled` | Shows `deep-research-toggle`; sends `agenticMode: "deep_research"` |
| Tier `supportsWebSearch` | Web search toggle + auto-clear off-tier |
| Tier attachments/vision | Attachment UI, camera, auto-strip images |
| `account.billing.*` | Pro/credits checkout, portal, guest upgrade CTA |
| `account.byokEnabled` | BYOK section (settings) |
| `NODE_ENV === "production"` | SW registration in layout; harness 404 |

Keyboard shortcuts: persisted in **`preferences.keyboardShortcuts`** (server), merged with `shortcut-defaults.ts` — not localStorage.

---

## 5. Composer and tools

| Capability | Implementation | Persistence across messages |
| --- | --- | --- |
| Attachments | Up to 4 files, 5MB; images/PDF/text; `composer-file-input`, camera on touch | **Reset on send** (`setAttachments([])`); cleared when tier unsupported |
| Dictation | Web Speech API; `composer-dictate`; shortcut `toggle-dictation` | N/A (transcript → draft) |
| Slash commands | `MOCK_COMMANDS` + `slash-commands-popover.tsx` | Insert text only |
| Templates | `fetchPromptTemplates`; picker + settings library | Prefill composer; **no** model change |
| Web search | `model-mode-picker` toggle → `searchEnabled` | **Session toggle**; defaulted from `preferences.webSearchDefault`; persisted on change via `persistPopupDefault`; snapshotted at send |
| Deep research | Toggle when `agenticEnabled` | Same pattern as search (`deepResearchDefault`) |
| JSON output | `json-mode-toggle` | Same (`jsonModeDefault`) |
| Model / tier / provider | `ModelModePicker` + `TierPicker` in settings | Per-turn composer state + DB defaults / `defaultProviderId` |
| Reasoning effort | Picker efforts (`lib/reasoning-efforts.ts`) | `defaultReasoningEffortId`; gated if provider ignores effort |
| Cost estimate | `cost-estimate` under composer when `estimateTier` set | Live from draft + tier |
| Send blocked | `composer-send-blocked` + reason string | Budget / stream in progress |

**Tool approval / clarify:** `tool-part.tsx` — plan approval cost, clarify multi-field form (`plan-clarify-answer-${idx}`); resume sends carry `deep_research` when applicable.

---

## 6. Message thread

| Area | Behavior |
| --- | --- |
| Roles | `UserMessage` / `AssistantMessage` in `MessageList` (`<ol>`) |
| Reasoning | `ReasoningPanel`; auto-expand from `preferences.autoExpandReasoning` |
| Tools | `ToolPartView`, `ToolGroupPanel`, nested in agentic `SubagentPanel` |
| Web search | `WebSearchPanel` per group |
| Sources / citations | `SourcesPanel`, `citation-marker` in markdown, `AttributionRow` |
| Follow-ups | `FollowUpChips` on last assistant when not streaming |
| Actions | Copy, thumbs, regenerate (optional tier menu), **Continue** (`stopped` only), branch, read-aloud + voice/rate, view spend |
| Stop / continue | Stop → `stopped` status + `stopped-chip`; Continue streams **new** assistant bubble (`continue-turn`) |
| Regenerate | Last assistant only; `canRegenerate` includes `stopped` |
| Errors | `assistant-error`, retry countdown, safety appeal, settings/degraded links |
| Virtualization | `useVirtualMessageWindow` when **> 80** messages (`VIRTUALIZE_AFTER`); ResizeObserver per row; overscan ~1100px |
| Live region | `LiveRegion` for stream announcements |

**Pending stream bubble:** `pendingMessage` from `useApiStream` state merged into list tail.

---

## 7. Settings and account

### Settings hub tabs (`SettingsDialog`)

| Tab | `data-testid` nav | Content |
| --- | --- | --- |
| General | *(none on General itself)* | Account, billing, budget caps, spend analytics panel, BYOK collapsible, appearance/theme, default tier, send-on-enter, auto-expand reasoning, custom instructions, temporary default, retention, training/telemetry opt-in, projects section, export/delete |
| Activity | `open-activity-button` | `ActivityBody` |
| Memory | `open-memory-button` | `MemoryBody` + `memoryEnabled` preference |
| Templates | `open-templates-button` | `TemplateLibraryBody` |
| Models | `open-model-directory-button` | `ModelDirectoryBody` |
| Shortcuts | `open-shortcuts-button` | `ShortcutsBody` (read-only in hub unless customize) |

**Mobile:** List → detail with `settings-back-button`.

### Other dialogs (siblings on `ChatThread`)

- **`AuthDialog`**: email/password sign-in & upgrade-from-guest.
- **`ShareDialog`**: link mint/revoke (persisted convos only).
- **`CommandPalette`**: actions + conversation search/filter.
- **Delete account confirm**: `delete-account-confirm-input`, `confirm-delete-account`.
- **Palette quick create**: project/tag name dialog.

### Guest / privacy

- Guest: no export path emphasis on BYOK; “Sign in to upgrade” billing.
- **Export:** `export-data-button` → JSON download.
- **Delete account:** typed `DELETE` confirmation.
- **Temporary chat:** no draft persistence, no share, limited regenerate paths.
- **Memory / training / telemetry:** preference toggles on General / Memory.

---

## 8. Features a phone prototype might omit

| Feature | Location |
| --- | --- |
| Command palette + advanced history filters | `command-palette.tsx`, shortcuts `palette`, `search-history` |
| Keyboard shortcuts + rebind UI | `shortcuts-dialog.tsx`, `preferences.keyboardShortcuts` |
| PWA install row + manifest shortcuts + SW | `install-app-row.tsx`, `layout.tsx`, `manifest.ts` |
| Compare mode (2-up tiers) | `compare-view.tsx`, palette action |
| Print + Word export | `app-header.tsx` handlers in `chat-thread.tsx` |
| RTL test hook | `?rtl=`, `DirController`, `globals.css` rtl-flip rules (**no `data-rtl-flip` usage in components today**) |
| i18n | `lib/i18n/*` — catalog exists; **default locale `en` only** in layout |
| Billing / Stripe checkout | `settings-dialog.tsx` |
| Camera capture | `composer-camera`, `composer-camera-input` |
| PDF/Word/markdown conversation export | Header overflow |
| Deep research clarify form | `tool-part.tsx` `plan-clarify-detail` |
| TTS voice picker | `read-aloud-voice`, localStorage voice URI |
| Desktop sidebar rail + collapse | `md:w-72`, `onCollapse` |
| Overlay history / Android back stack | All dialogs/drawer/palette |
| E2E harness route | `/overlay-history-harness` |
| Service degraded poll banner | `degraded-status-banner.tsx` |
| Usage analytics CSV/JSON | `spend-analytics-panel.tsx` |
| Bulk sidebar operations | `sidebar.tsx` |
| Swipe-to-archive row actions | `use-swipe-actions` in sidebar |

---

## 9. Test hooks (e2e)

### Coverage floors (`web/.nycrc.json`)

- statements **73%**, lines **77%**, functions **75%**, branches **64%**
- Excludes: `src/app/**`, phantom dialog paths, `tests/**`

### `data-testid` in source

~**230** unique values under `web/src` (see shell extract in repo). High-risk renames for e2e:

**Core chat:** `composer-textarea`, `composer-send`, `composer-send-blocked`, `assistant-message`, `user-message-text`, `message-list-row`, `model-mode-trigger`, `picker-advanced`, `web-search-toggle`, `deep-research-toggle`, `json-mode-toggle`

**Settings nav:** `open-activity-button`, `open-memory-button`, `open-templates-button`, `open-model-directory-button`, `open-shortcuts-button`, `settings-back-button`

**Sidebar:** `sidebar-new-chat`, `sidebar-conversation-link`, `sidebar-select-toggle`, `sidebar-bulk-*`, `sidebar-project*`, `sidebar-tag*`

**Palette / search:** `search-dialog`, `search-query-input`, `search-result`, `search-filter-*`

**Agentic / tools:** `tool-approve`, `tool-deny`, `tool-call-part`, `subagent-row`, `plan-approval-detail`, `partial-synthesis-warning`

**Regenerate menu:** `regenerate-with-tier-${tierId}` (dynamic)

**Message actions:** `copy`, `continue-turn`, `branch`, `read-aloud`, `message-actions-overflow`

E2e references ~**441** `getByTestId("...")` strings (includes dynamic tier ids and duplicated specs). Full union spans all `web/tests/e2e/*.spec.ts`.

### Roles / aria (selected)

- `AppHeader`: `aria-label="Chat toolbar"`
- `MessageList`: list semantics, `aria-posinset` / `aria-setsize` on rows
- Composer: `composer.inputLabel` via `t()`, placeholder `composer.placeholder`
- Tool/dialog patterns: `DialogTitle`, `role="status"` on banners

---

## 10. C29 / C65 evidence

### RTL flip (`rtl-flip`)

- **CSS only:** `web/src/app/globals.css`  
  `[dir="rtl"] .rtl-flip` and `[dir="rtl"] [data-rtl-flip]:not([data-no-flip]) { transform: scaleX(-1); }`
- **No component** under `web/src` assigns `rtl-flip` or `data-rtl-flip` today (grep empty). Direction still toggles via cookie/query.

### `CardTitle` / `font-heading`

- **`CardTitle`** defined in `web/src/components/ui/card.tsx` with classes `font-heading text-base ...`
- **Usages of `Card`:** `activity-dialog`, `memory-dialog`, `model-directory-dialog`, `template-library-dialog` — typically structural, not always `CardTitle`.
- **`font-heading` on welcome:** `welcome-screen.tsx` hero greeting (`text-4xl` … `lg:text-7xl`).
- **Root font:** `layout.tsx` loads Instrument Serif → CSS var `--font-heading` (display optional).

### Composer hint / type sizes

| Element | Classes / token |
| --- | --- |
| Textarea input | `text-[1.0625rem] leading-7` → `md:text-[0.9375rem]` (~17px mobile, 15px desktop) |
| Send-blocked hint | `ui-caption` → `globals.css`: **13px mobile, 12px (`text-xs`) md+** |
| Attachment chips | `text-xs` |
| More-actions menu rows | `text-sm` |
| Placeholder | `placeholder:text-muted-foreground` |
| Cost estimate | `data-testid="cost-estimate"` (muted caption styling in composer footer) |

Global typography utilities (`globals.css`): `ui-body` / `ui-list-row` = 16px → 14px md; `ui-eyebrow` = 13px → 11px md.

---

## File index (components — 80 files)

All paths under `/agent/repos/agent/web/src/components/`:

`chat/*` (52), `share/*` (2), `status/*` (1), `theme-provider.tsx`, `ui/*` (25).

## Lib modules touching UI state (selected)

`/agent/repos/agent/web/src/lib/`: `apiClient.ts`, `stream-client.ts` (`useApiStream`), `offline-store.ts`, `use-overlay-history.ts`, `use-keyboard-shortcuts.ts`, `use-virtual-message-window.ts`, `use-pwa-install.ts`, `use-speech-synthesis.ts`, `use-speech-recognition.ts`, `use-online-status.ts`, `use-visual-viewport.ts`, `chat-chrome-padding.ts`, `i18n/context.tsx`, `types.ts`, `shortcut-defaults.ts`, `telemetry.ts`.

---

*End of inventory.*