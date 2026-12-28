---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# Area mounts restack after #505

PR: https://github.com/zhuocun/agent/pull/515
Head: `b7e4d938a3ee69a75481b3e60da4f874fa678195`
Base: `main` `a3c6606856c1c5cb71d14184e13fc46dd5f3fc29` (squash of #505 at `47e9a14f`)
Do not merge.

## Size

Flag-off first load of `/`:

| Build | JS gzip | JS brotli | Scripts | CSS gzip |
| --- | --- | --- | --- | --- |
| `main` / #505 | 370.8 KB | 320.5 KB | 20 | 26.2 KB |
| mounts `b7e4d93` | 370.4 KB | 320.0 KB | 19 | 26.2 KB |

Live swaps of first-load area files grew first load to 373–374 KB. Those swaps were left out.

## Checks

- `pnpm lint`: clean
- `pnpm build && pnpm check:bundle`: passed at the size above
- Chromium and WebKit: `shell-glass.spec.ts` and `thread-behaviour-glass.spec.ts`, 114 passed

## Ten area mounts

| Area | Flagged mount |
| --- | --- |
| A | `ChatListSidebar` / `ChatListSearch` still render current `Sidebar` / `CommandPalette`. Fill `sidebar-glass.tsx` and `command-palette-glass.tsx`. |
| B1 | `chat-thread.tsx` loads `ConversationAreaGlass`, which renders `MessageListGlass` and `UserMessageGlass`. |
| B2 | The same glass chat column renders `AssistantMessageGlass`. |
| C1 | `ComposerArea` still renders current `Composer` so the composer does not remount. Fill `composer-glass.tsx`. |
| C2 | Current `WelcomeScreen` and `ModelModePicker`. Fill `welcome-screen-glass.tsx` and `model-mode-picker-glass.tsx`. |
| D | Glass details slot renders `ResearchArea`. Fill `research-area-glass.tsx` and the D glass files. |
| E1 | `SettingsAccountSettings` still renders current `SettingsDialog`. Fill `settings-dialog-glass.tsx`. |
| E2 | Current auth and share dialogs. Fill `auth-dialog-glass.tsx` and `share-dialog-glass.tsx`. |
| F | `CompareArea` still renders current `CompareView`. Phone Compare uses the glass compare screen. Fill `compare-view-glass.tsx` and `compare-column-glass.tsx`. |
| G | Share and status seams load glass views on demand. Not found stays the current server page. Fill `not-found-glass.tsx`. |

## Production after #505

Checked 27 Dec 2026, 18:59 SGT.

- `https://olune-agent-server.fly.dev/healthz`: 200
- FE `/api/bootstrap`: 200, `via: fly.io`, first-party `Set-Cookie`
- `/?glass=0`: no `data-glass`, no `/glass.css`, no glass shell, composer present
- `/?glass=1`: `data-glass` set, `/glass.css` loaded, `[data-testid="app-shell-glass"]` present, composer present

## CI

PR 515 CI was still starting when this report was written. Required checks were not yet complete.
