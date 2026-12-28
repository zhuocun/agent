# Area preparation notes

**Started 2026-12-28, 01:58 SGT. PR 515 is merged. All ten areas start now from the latest `main`.** Coordinator decisions in this block win over anything below that disagrees.

## Working rules for every area

1. Create a new branch from the latest `main`. Never continue a parked branch.
2. Edit only your own files, listed below. If you need a shared file changed, message the coordinator with the exact change and keep working on the rest.
3. Build to the approved design: `docs/web-redesign/index.html` and `build-spec.md`. Do not redesign. If the design does not answer something, ask the coordinator.
4. With the flag off, nothing may change in look, behaviour or requests. Total flag-off first load may be up to 380 KB gzip (`main` is 378.7 KB), and your PR should add almost nothing.
5. Cover phone, tablet and wide; Light and Dark; keyboard, screen reader names, reduced motion and reduced transparency; loading, empty, error and slow states.
6. Test in Chromium and WebKit with `?glass=1`. Tests must be deterministic, and must also pass under coverage.
7. Open one PR into `main`, ready for review, with screenshots. Push early, watch CI, fix real failures. Do NOT merge: the coordinator does.
8. Run any subagent only on the newest Grok at High effort, normal speed, never Fast. No model names in commits, PRs or code.
   First-load CSS is almost at its gate (`main` 26821 bytes, gate 26828). Every new Tailwind utility class in a glass file lands in the global CSS, so put new styles in your own glass CSS file and reuse only utilities that exist on `main`. Run `pnpm build && pnpm check:bundle` before you push.
9. Report the PR URL and full head SHA as soon as your work is complete, without waiting for CI. Then report the CI result.

The foundation owner (bc-4b938c1e) is adding, in a separate PR: the real `usualCostUsd`, the list-only load failure for A, and the clarify setting in `shared-config.ts` for D. Build everything else first; add those parts when that PR is on `main`.

Section 15 of `docs/web-redesign/build-spec.md` wins over this file. Longer notes from the hold remain in this folder: `area-b-message-list-prep.md` (B1), `area-d-prep.md` (D), `settings-e1-prep.md` (E1), `area-f-prep.md` (F), `area-g-prep.md` (G). Treat those longer notes as history where they disagree with this file.

Start from the latest `main`. Do not continue a parked branch as the working branch. Copy only that area's own glass files from the parked branch, then rewrite them against the mounts below.

## What this head already gives you

- Named mounts load each area's glass file after `data-glass`. Each mount keeps the current component until the glass chunk arrives, and keeps it if the chunk fails.
- Local Chromium and WebKit, with `?glass=1`, showed a throwaway visible change from every area's glass file. Flag off kept the current look. One composer and one textarea stayed mounted.
- C1 can change the live composer field, padding, radius and toolbar from `composerGlassSkin` in `composer-glass.tsx`. A throwaway skin raised the live field from 44 px to 120 px.
- Flag-off first-load JavaScript on this head is 386215 bytes gzip (377.2 KB), under the 378 KB limit. Glass area chunks load only when the flag is on.
- `--dockb` and `--ch` follow the live composer.
- Shared glass primitives stay foundation-owned.
- B1 pin props, follow-up send, load-failure copy, and no welcome while a chat loads.
- Phone Compare is a glass screen. Wide Compare has Close Compare.

## Switch-on rule

Fill the `-glass` file named for your area. Do not edit the current file except for a fix. Do not edit a mount file. The mount already points at your glass file.

Put styles in your own glass files, or in a CSS file that only your glass files import. Do not edit a shared stub CSS file.

A throwaway visible change in each area's own glass file showed on the matching surface in Chromium and WebKit. D's change showed in the details pane. C1's skin change resized the live field and kept one textarea.

## First-load limit

Flag-off first load must stay at most 380 KB gzip in total. Glass files load on demand only. Do not add a glass area file to the flag-off first load. Do not import a glass area file from a mount, from `chat-thread.tsx`, or from any file the flag-off page already loads.

Measured on this head, flag off: 21 scripts, 386215 bytes gzip. CSS 26821 bytes gzip. Flag-off scripts contained no area glass chunk. Flag on then loaded those chunks.

## Shared requests still open

Ask the owner. Do not edit a file you do not own.

1. **C1 cost median.** The thread still passes `usualCostUsd={null}`. Live `ComposerGlass` received `null` in Chromium and WebKit. Loaded chats already carry `attribution.costUsd`. Spec section 4 and the cost rule ask for the reader's median from those loaded chats. C1 does not receive the chats, so C1 cannot compute that median. The thread owner must pass a real number, or `null` only when no finished answer has a cost.
2. **List-only failure.** Spec "Waiting for data" still asks for "Couldn't Load Your Chats" in the list. This head has no `listFailed` prop. A failed bootstrap still replaces the shell. The list unmounts. A can draw loading bars from `listLoading`. A cannot show a list-only failure unless the thread owner keeps the list on screen and passes that failure.
3. **Clarify e2e.** D's questions-before-research path still needs `AGENTIC_CLARIFY_BEFORE_PLAN=true` in `shared-config.ts`. The foundation owns that file.
4. **This head and current main.** #518 is on `main` and not on this head. Rebase is the mounts owner's job.

## Area starts

### A. Chat list and search — ready

Own files: `sidebar-glass.tsx`, `command-palette-glass.tsx`. Styles: own files, or a CSS file only these glass files import. Spec: `*-glass.spec.ts` of your own.

Mount: `chat-list-area.tsx`. Do not edit it.

Props: current `SidebarProps`, plus `listLoading`. Live values: `listLoading` is true while bootstrap is held, then false. Palette props are the current ones. `listFailed` and `onRetryList` are gone.

Landmark stays `Conversation history`. Phone Cmd+K opens Chats search. Date group is `Previous 7 Days`. Hidden-list button is still `Open sidebar`.

Parked reuse: `cursor/glass-chat-list-1c0f` at `3efab2c7`. Copy `command-palette-glass.tsx` and the chat-list glass styles. Do not copy that branch's foundation files.

Tests to add: list loading bars, palette at 768 and up, phone Chats search.

### B1. Message list, questions and actions — ready

Own files: `message-list-glass.tsx`, `user-message-glass.tsx`, `message-actions-glass.tsx`. Styles: own files. Do not restyle B2.

Mounts: `message-list-area.tsx`, `user-message-area.tsx`. Do not edit them.

Props: `scrollPolicy`, `pinnedQuestionId`, current question props. Live send received `scrollPolicy: "pin-question"` and a real `pinnedQuestionId`. `MessageActionsGlass` is live through B2's answer wrapper. Do not edit B2's answer file.

The Messages scroller remount is yours. `MessageList` and `MessageListGlass` each own `[aria-label="Messages"]`. Arrival of `message-list-glass` remounts the scroller. Fix that in `message-list-glass.tsx`.

Keep `Copy`, `More actions`, `Jump to latest`, `continue-turn`. Continue is a visible button on the last stopped answer only.

Parked reuse: `cursor/glass-message-list-2426` at `89086b3a`. Copy `message-list-glass.tsx`, `user-message-glass.tsx`, `message-actions-glass.tsx` and the message-list glass styles. Do not copy that branch's foundation files.

Tests to add: pin-question, scroller identity across glass arrival, scroll restore, jump button, continue.

### B2. Answer content — ready

Own files: `assistant-message-glass.tsx`, `markdown-renderer-glass.tsx`, `markdown-link-glass.tsx`, `reasoning-panel-glass.tsx`, `attribution-row-glass.tsx`, `follow-up-chips-glass.tsx`, `ungrounded-marker-glass.tsx`. Styles: own files.

Mount: `answer-area.tsx`. Do not edit it.

`AssistantMessageGlass` already imports the nested B2 glass files and D's `research-answer-seam.tsx`. Fill those nested files. Do not edit the seam. Do not edit B1's `message-actions-glass.tsx`.

Pressing a follow-up sends it. Citation shows the number only. Keep `citation-marker`, `Suggested follow-ups`, `memory-used-chip`. Work line is yours. D supplies search and tool detail inside it.

Parked reuse: `cursor/glass-answer-content-bb7a` at `538c86da`. Copy the B2 glass files and answer glass styles. Do not copy that branch's foundation files.

Tests to add: follow-up send, citation name, memory chip, ungrounded line, work line.

### C1. Composer — ready, cost warning last

Own files: `composer-glass.tsx`, `slash-commands-popover-glass.tsx`, `template-picker-popover-glass.tsx`. Styles: own files.

Mount: `composer-area.tsx`. Do not edit it. That mount keeps one live `Composer`. `composerGlassSkin` from `composer-glass.tsx` is the live skin. Slash and template glass files are passed into the live composer. `ComposerGlass` still returns a hidden marker and receives the composer props.

Props on `ComposerGlass`: current composer props, tool flags, `composerSearch`, `resetToolsAfterSend`, `usualCostUsd`, `tiers`. Live values after bootstrap: guest `composerSearch.kind` is `guest`, `searchUnavailableReason` is `guest`, `searchEnabled` is false. After sign-in, `composerSearch.kind` is `on` and `searchEnabled` is true. `resetToolsAfterSend` is true with the flag on. `tiers` has Auto, Fast, Smart and Pro, with `listPriceInPerM` 0.15 and `listPriceOutPerM` 0.6 on this fake provider. `usualCostUsd` is `null`.

Start now. Leave the live cost warning until `usualCostUsd` is real on `main`. The current phone skin puts Send at x=24 on the left, which is wrong: the design row is plus, tools, model picker, then Send on the right.

Placeholder and field name: `Message Glassbell`. Cost warning id stays `cost-estimate`. Globe id is `composer-search-toggle`. First-load rules still apply.

Parked reuse: `cursor/glass-composer-0279` at `d0ef829`. Copy slash, template and composer glass styles. That branch has no `composer-glass.tsx` skin object. Rewrite the live composer against `composerGlassSkin`. Do not copy that branch's foundation files.

Tests to add: slash list, template insert, globe, cost warning, first-load hydrate.

### C2. New chat and model picker — ready

Own files: `welcome-screen-glass.tsx`, `typing-indicator-glass.tsx`, `ai-disclosure-glass.tsx`, `model-mode-picker-glass.tsx`, `tier-picker-glass.tsx`. Styles: own files.

Mounts: `welcome-area.tsx`, `model-picker-area.tsx`. Do not edit them.

Props: `temporary` and `onTurnOffTemporary` reach `WelcomeScreenGlass`. Live welcome had `temporary: false` and a real callback. Picker props include four tiers with real prices. Tools stay on the current picker until you fill the picker glass file. Title must become `Model`. AI notice shows on every new chat.

E1's settings glass file imports `tier-picker-glass.tsx`. C2 owns that file. E1 must not edit it.

Parked reuse: `cursor/glass-welcome-picker-5982` at `066ecd0`. Copy the welcome and picker glass files and their styles. Do not copy that branch's foundation files.

Tests to add: temporary greeting, Turn Off, picker title `Model`, AI notice, no suggestions.

### D. Research, tools and sources — ready

Own files: `research-area-glass.tsx`, `research-answer-seam.tsx`, `sources-panel-glass.tsx`, `subagent-panel-glass.tsx`, `tool-part-glass.tsx`, `tool-group-panel-glass.tsx`, `web-search-panel-glass.tsx`, `agentic-assistant-parts-glass.tsx`. Styles: own files.

Mount: `research-area.tsx`. Answer tools go through `research-answer-seam.tsx`. Do not edit `research-area.tsx` or B2's answer file.

Props: live subagents, run cost, coercion, details open state, `sources`, `onStopResearch`. Live `sources` went from 0 to 3 after a search. `onStopResearch` is a function. During a research plan, `liveSubagents` held the planner and `liveRunCost` held a real subtotal and cap.

`chat-thread.tsx` also mounts a second `ResearchArea` inside a hidden wrapper. Filling `research-area-glass.tsx` paints that hidden copy too. The visible copy is the details pane. Current sources still expand in place until you fill the sources glass file.

Dark research cards use `#1a1b1f`. Clarify e2e still needs `AGENTIC_CLARIFY_BEFORE_PLAN=true` in `shared-config.ts`, which the foundation owns.

Parked reuse: `cursor/glass-area-d-research-51f1` at `f733202a`. Copy the D glass files and research styles. That branch has no `research-area-glass.tsx`. Write that file on this head. Do not copy that branch's foundation files.

Tests to add: sources sheet and panel, failed search, tool groups, research details, stop.

### E1. Settings, usage and keys — ready

Own files: `settings-dialog-glass.tsx`, `spend-analytics-panel-glass.tsx`, `usage-meter-glass.tsx`, `byok-form-glass.tsx`, `theme-toggle-glass.tsx`. Styles: own files.

Mount: `settings-area.tsx`. Do not edit it.

Current settings props are present. `settings-dialog-glass.tsx` already imports E2 nested bodies and C2's `tier-picker-glass.tsx`. Fill E1 nested files. Do not take E2's nested files. Do not edit `tier-picker-glass.tsx`.

Keep current spend, budget and delete-account ids. Web Search switch id is `web-search-default`. Guest tools row id is `defaults-tools-sign-in`.

Parked reuse: `cursor/glass-settings-da10` at `67a16b73`. Copy the E1 glass files and settings glass styles. Do not copy that branch's foundation files.

Tests to add: usage, spend switch, BYOK, theme, budget menus, guest tools row.

### E2. Dialogs — ready

Own files: `auth-dialog-glass.tsx`, `share-dialog-glass.tsx`, `memory-dialog-glass.tsx`, `template-library-dialog-glass.tsx`, `model-directory-dialog-glass.tsx`, `shortcuts-dialog-glass.tsx`, `activity-dialog-glass.tsx`, `key-caps-glass.tsx`. Styles: own files.

Mount: `settings-account-area.tsx`. Nested bodies already load from E1's settings glass file. Do not edit `settings-dialog-glass.tsx`.

Auth props: `open`, `onOpenChange`, `onSuccess`, `guestSignInCopy`. Live guest copy was `Sign in to use Web Search and Deep Research.` The current dialog does not show that line yet. Share props are the current four.

Sign-in title is `Account`. Share is a phone sheet and a wide popover. Keep current share, memory, template and shortcut ids.

Parked reuse: `cursor/glass-dialogs-e8e9` at `7bc25142`. Copy the E2 glass files and dialog styles. Do not copy that branch's foundation files.

Tests to add: guest sign-in copy, share create and remove, memory, templates, shortcuts, activity, models.

### F. Compare — ready

Own files: `compare-view-glass.tsx`, `compare-column-glass.tsx`. Styles: own files.

Mount: `compare-area.tsx`. Do not edit it.

Props: `layout`, `onExit`, `onSelectTier`. Live wide Compare received `layout: "single"`, plus both callbacks. Phone Compare also receives `layout="single"`.

Phone Compare is already its own screen with Back to chat. Wide has Close Compare. Model buttons belong in the header slot and keep `compare-slot-0`, `compare-slot-1`, `compare-tier-bar`. Phone switch is a radio group named `Model to show`. Columns still use current answer and question components until you fill `compare-column-glass.tsx`.

Each side searches on its own. Cost warning stays out of Compare.

Parked reuse: `cursor/glass-compare-f498` at `c2e4bbc`. Copy the compare glass files and compare styles. Do not copy that branch's foundation files.

Tests to add: phone single column, model swap, per-side search, stop, Try Again.

### G. Full pages — ready

Own files: `public-conversation-view-glass.tsx`, `public-attribution-row-glass.tsx`, `platform-status-view-glass.tsx`, `not-found-glass.tsx`. Styles: `glass-full-pages.css`. Load that CSS from the glass views.

Mounts: `public-conversation-seam.tsx`, `platform-status-seam.tsx`, `not-found-seam.tsx`. Do not edit them. `not-found.tsx` already uses the seam.

Appearance stays Light, Dark and System. Theme button name stays `Change theme`. Not-found heading becomes `Page Not Found`. Shared answers keep steps, citations, sources and the current attribution lines.

Parked reuse: `cursor/glass-full-pages-1281` has no commits. Start from this head.

Tests to add: shared chat, removed link, status, not found, appearance menu.

## Shared files nobody may edit

- `chat-list-area.tsx`, `composer-area.tsx`, `welcome-area.tsx`, `model-picker-area.tsx`, `message-list-area.tsx`, `user-message-area.tsx`, `answer-area.tsx`, `conversation-area.tsx`, `research-area.tsx`, `settings-area.tsx`, `settings-account-area.tsx`, `compare-area.tsx`
- share, status and not-found seams
- `glass-areas-glass.ts`, `glass-published-areas.ts`, `thread-behaviour-glass.ts`
- `glass-chat-list.css`, `glass-conversation.css`, `glass-composer.css`, `glass-research.css`, `glass-settings.css`, `glass-compare.css`, `glass-full-pages.css`
- `load-glass-area-css.ts`
- `lazy-overlay.ts`, `lazy-chat-surfaces.tsx`, `lazy-markdown-renderer.tsx`: foundation
- `chat-thread.tsx`: thread owner
- `glass.css`, `app-shell-glass.tsx`, `app-header-glass.tsx`: foundation
- `glass-helpers.ts`, `shared-config.ts`, `helpers.ts`: foundation
- `glass-mounts.spec.ts`: foundation mount coverage
- current area components listed in build-spec section 13
- another area's glass files, even when your file already imports them

Ask the owner. Do not edit a file you do not own.

## First-load rules for C1 and C2

Read `internal/mobile-lcp-welcome-and-glass-boot.md` before building the welcome or composer. Hydrate the same server-rendered nodes. Skip the entrance when `data-preboot-shown` is set. Never show suggestions. Keep Send disabled until the app is ready.

## Branches from the hold

These SHAs are the hold copies, not this mounts head. Reuse only the named area files.

- A: `cursor/glass-chat-list-1c0f` at 3efab2c7
- B2: `cursor/glass-answer-content-bb7a` at 538c86da
- C2: `cursor/glass-welcome-picker-5982` at 066ecd0
- C1: `cursor/glass-composer-0279` at d0ef829
- D: `cursor/glass-area-d-research-51f1` at f733202a
- B1: `cursor/glass-message-list-2426` at 89086b3a
- E1: `cursor/glass-settings-da10` at 67a16b73
- E2: `cursor/glass-dialogs-e8e9` at 7bc25142
- F: `cursor/glass-compare-f498` at c2e4bbc
- G: `cursor/glass-full-pages-1281`, no commits
