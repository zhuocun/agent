---
cursor:
  subagentId: "bc-018b17ba-157d-5ab1-8c46-da5020ebda10"
---

# Area E1 Settings: hold prep

Read-only prep after the foundation hold. Incomplete glass files sit on `cursor/glass-settings-da10` at `67a16b7`. They are unmounted. Restart from `main` when the coordinator says the foundation is there.

## Component breakdown

Owned glass files, beside the current ones:

- `settings-dialog-glass.tsx`: phone sheet with a root list and pushed pages; wide 880×660 window with a 236 px section list. Hosts current Memory, Templates, Models, Shortcuts and Activity bodies until the other E worker’s glass files exist.
- `spend-analytics-panel-glass.tsx`: period switch, chart, visible table toggle, by-model, top chats, budgets live on Usage, CSV and JSON export, usage loading and failure.
- `usage-meter-glass.tsx` and `usage-presentation-glass.ts`: meter in Settings. Presentation logic can re-export the current module.
- `byok-form-glass.tsx`: provider list, key page, guest sign-in, replace and remove.
- `theme-toggle-glass.tsx`: Appearance menu, Light / Dark / System.
- `settings-glass.css`: area styles under `:root[data-glass]`. Load with the settings chunk.

Pages to keep, including current features the prototype omits or simplifies:

- Root / General: account or sign-in, usage, appearance, chat defaults, custom instructions, memory, templates, projects, shortcuts, models, keys, activity, privacy, status, install.
- Account: email, plan, credits, real Upgrade / Buy credits / Manage billing, sign out.
- Usage and Spend: current meter, monthly cap, per-chat cap, cumulative meter, surviving messages, spend table, exports.
- Chat Defaults: default model, Return sends, show reasoning, read-aloud speed and voice.
- Custom Instructions: explicit Save, discard if dirty.
- Projects and Tags: current project defaults (model, retention, cap, shared instructions). Tag create and rename stay in the list unless a later decision moves them.
- Your API Keys, Privacy and Data, Delete Account with typed email or `DELETE`.
- Hosted pages: Memory, Templates, Models, Shortcuts, Activity.

Prototype states: Settings group, Usage loading. Also cover Usage did not load.

## Shared changes needed

Do not copy these. Foundation or the named owner should land them.

1. **Settings chrome in `dialog-glass.tsx` / `glass.css`.** Wide Settings is a dialog, 880×660 at most, with a 236 px section list. Current `g-dlg` is `min(460px, …)` and has no section list. Phone Settings is a large sheet whose pages slide.
2. **Sheet pages and anchored confirm.** `sheet-pages-glass.tsx` and `confirm-glass.tsx` are on `cursor/glass-overlay-gaps-58f2`, not on this base. Discard Changes, Sign out, and Remove key use the anchored confirm.
3. **On-demand mount.** `lazy-overlay.ts` `loadSettingsDialog` and `lazy-chat-surfaces.tsx` must load `settings-dialog-glass` when the flag is on. Foundation owns those loaders.
4. **`chat-thread.tsx`.** Keep the current props. `onDeleteAccount` currently closes Settings and opens a typed confirm in the current `Dialog`. With the flag on, that confirm needs the glass dialog, or Settings needs a callback that receives the typed text. `onRequestSignIn` currently closes Settings; the other E worker owns the glass auth dialog.
5. **`segment-glass.tsx`.** Spend range tests use `spend-range-7`, `spend-range-30`, `spend-range-90`. SegmentGlass does not take per-option test ids.
6. **Tokens.** Dark Settings cells are `#2c2c2e` in the spec. `glass.css` already paints that on large sheets and dialogs. Dark `--grp` is `#000`; the spec says grouped Settings page `#1c1c1e` in sheets. Confirm which token the Settings sheet uses.

## Design questions

1. Budget caps: the prototype uses preset menus. The current app uses a free-form amount and Save. Keep free-form so any cap still works?
2. Spend figures: keep cumulative meter and surviving messages beside the prototype chart and table toggle?
3. Sign out: the prototype asks first because drafts on this device are removed. The current Settings signs out at once. Add the confirm?
4. Delete Account: the prototype hides it for guests. The current app lets a guest delete after typing `DELETE`. Keep guest delete?
5. Platform Status: the prototype draws a status page inside Settings. Area G owns `/status`. Link to `/status`, or host a glass status body?
6. Projects and Tags: the prototype lists projects and tags. Current Settings only edits project defaults. Keep defaults here and leave tag edits in the list?
7. Saved tool defaults (`webSearchDefault`, `jsonModeDefault`, `deepResearchDefault`): Decisions say only Settings changes them. Neither current Settings nor the prototype Chat Defaults shows them. Add rows?
8. Read-aloud speed and voice: the spec puts voice in Settings, General. Current controls live on the answer menu. Put them in Chat Defaults and keep the answer-menu choice?
9. Wide Settings opens Account when signed in, General when guest. Keep that, and still honour `initialTab` and `initialFocus="spend"`?
10. Custom Instructions: the prototype puts Save in the sheet header. Current Settings uses a Save button in the page. Use the header Save on the phone sheet?

## Unfinished branch files

These files are incomplete and unused: `byok-form-glass.tsx`, `spend-analytics-panel-glass.tsx`, `theme-toggle-glass.tsx`, `usage-meter-glass.tsx`, `usage-presentation-glass.ts`, `settings-glass.css`. `settings-dialog-glass.tsx` was not written. No PR.
