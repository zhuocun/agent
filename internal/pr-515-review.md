---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 515 review at `b7e4d93`

**Verdict: revise.**

PR: https://github.com/zhuocun/agent/pull/515
Head: `b7e4d938a3ee69a75481b3e60da4f874fa678195`
Base: `main` `a3c6606856c1c5cb71d14184e13fc46dd5f3fc29`
Author report: `internal/glass-area-mounts-b7e4d93.md`
Read only. Reviewed 27 Dec 2026.

The flag-off size and the failed-chunk path hold. The PR is not ready for ten workers to start at once: filling a glass file does not turn most areas on, and C1 and C2 must both edit `composer-area.tsx`. The flagged chat column still remounts and loses scroll; that swap is already on `main`.

## 1. Flag off

Flag-off first load of `/`, from `pnpm build && pnpm check:bundle` on each head:

| Build | JS gzip | JS brotli | Scripts | CSS gzip |
| --- | --- | --- | --- | --- |
| `main` `a3c6606` | 370.6 KB | 320.3 KB | 20 | 26.2 KB |
| PR 515 `b7e4d93` | 370.3 KB | 319.8 KB | 19 | 26.2 KB |

The author's 370.8 / 370.4 figures are 0.2 KB higher on both heads. The direction matches: 515 is not larger than `main`.

Live Chromium on production builds of both heads, `/?glass=0`:

- no `data-glass`
- no `[data-testid="app-shell-glass"]`
- composer send produced the same fake answer
- Ctrl+K opened the palette
- WebKit on 515 matched the same flag-off checks

`AppShell` still returns `AppShellCurrent` when the flag is off (`web/src/components/chat/app-shell.tsx` lines 83–86). The new `details` / `compare` props are unused on that path.

First-load scripts do not contain `sidebar-glass`, `composer-glass`, `MessageListGlass`, or `loadGlassAreaCss`. `ConversationAreaGlass` appears only as the existing dynamic import in `chat-thread.tsx`.

## 2. Flag on

Held `conversation-area-glass` on `next dev`, Chromium and WebKit, viewport 1280×420:

- Composer text stayed. Composer DOM node stayed. Focus stayed on the composer.
- The in-flight answer stayed `submitted` / `Thinking…` across the swap, then reached `done` with the same text.
- The Messages scroller remounted. Scroll moved from 120 to 54. The same probe on `main` `a3c6606` produced the same remount and the same 120 → 54 jump.

That swap is `chat-thread.tsx` lines 684–699 on 515 and lines 684–699 on `main`: `ConversationView` starts as `ConversationArea` and becomes `ConversationAreaGlass` when the chunk arrives. 515 did not introduce it. It still fails the stated flag-on check.

Aborted glass chunks on `next dev`, Chromium and WebKit:

- Abort `conversation-area-glass`: glass shell stayed, send completed, composer stayed usable.
- Abort `app-shell-glass`: current shell stayed (`app-shell-glass` count 0), send completed, composer stayed usable.

`GlassSeam` and the chat-column import have no `catch`. On rejection they leave the current component mounted. Production chunk URLs do not contain `conversation-area-glass`, so the abort test used `next dev`.

Share `/status?glass=1` rendered the current status page. A missing route still showed `Page not found`. `not-found-glass.tsx` is not mounted.

## 3. Mounts that still render the current component

Filling a `*-glass.tsx` file does not turn these areas on. The glass files exist and nothing imports them, except B1/B2.

Exact lines on `b7e4d93` that an area worker must change:

| Area | File | Lines | What to change |
| --- | --- | --- | --- |
| A chat list | `web/src/components/chat/chat-list-area.tsx` | 19 | `export { Sidebar as ChatListSidebar }` |
| A search | same file | 3, 33–35 | `ChatListSearch` returns `CommandPalette` |
| C1 composer | `web/src/components/chat/composer-area.tsx` | 5, 162–189 | `ComposerArea` returns `Composer` |
| C2 welcome | same file | 8, 64–71 | `ComposerWelcome` returns `WelcomeScreen` |
| C2 picker | same file | 6, 166–187 | `modelPicker={<ModelModePicker …>}` |
| D research | `web/src/components/chat/research-area.tsx` | 23–26 | `ResearchArea` returns `null`. Do not edit `chat-thread.tsx` lines 5165–5171 or 5436–5440. |
| E1 settings | `web/src/components/chat/settings-account-area.tsx` | 17 | `export { SettingsDialog as SettingsAccountSettings }` |
| E2 sign-in | same file | 24 | `export { AuthDialog as SettingsAccountAuth }` |
| E2 share dialog | same file | 32 | `export { ShareDialog as SettingsAccountShare }` |
| F Compare | `web/src/components/chat/compare-area.tsx` | 5, 65–73 | `CompareArea` returns `CompareView` |
| F columns | `web/src/components/chat/compare-view.tsx` | 14–16, 233–244 | current `CompareView` still mounts `CompareColumn` |
| G not found | `web/src/app/not-found.tsx` | 17–48 | current server page. `not-found-glass.tsx` is unused. |
| G share page | `web/src/components/share/public-conversation-seam.tsx` | already loads glass | fill `public-conversation-view-glass.tsx` |
| G status page | `web/src/components/status/platform-status-seam.tsx` | already loads glass | fill `platform-status-view-glass.tsx` |

B1 and B2 are already on:

- B1: `conversation-area-glass.tsx` lines 4 and 49–83 mount `MessageListGlass` and `UserMessageGlass`. Fill those two glass files.
- B2: same file lines 5, 97–101 and 161–165 mount `AssistantMessageGlass`. Fill `assistant-message-glass.tsx`.

`conversation-area-glass.tsx` is shared by B1 and B2. They do not need to edit it if they only fill their own glass files.

### Shared-file collisions

**Blocker: C1 and C2 both edit `composer-area.tsx`.** C2's `ModelModePicker` sits inside C1's `Composer` return (lines 162–189). Those edits collide.

**E1 and E2 share `settings-account-area.tsx`.** The enable edits do not collide if E1 changes only line 17 and E2 changes only lines 24 and 32. A worker who rewrites the file still collides.

**F would collide with itself** if the Compare worker edits both `compare-area.tsx` and `compare-view.tsx`. One worker owns F, so that is not a ten-worker collision. After F turns on `CompareViewGlass`, column glass still needs `compare-view-glass.tsx` to mount `CompareColumnGlass`, or `compare-view.tsx` line 233.

Smallest fix:

1. Move `ComposerWelcome` into `welcome-area.tsx`.
2. Move the model picker into `model-picker-area.tsx`.
3. Leave `ComposerArea` in `composer-area.tsx`.
4. Move `SettingsAccountSettings` into `settings-area.tsx`. Leave auth and share in `settings-account-area.tsx`.
5. Point `chat-thread.tsx` at the new files in this PR, before the ten workers start.

After PR 501 merges, C1/C2 lines in `composer-area.tsx` move. On `cf2717e6`, `Composer` starts at line 188 and `ModelModePicker` at line 193, and `appReady` is a new prop.

## 4. Switch on without growing flag-off first load

A static import of a glass file from a first-load mount grows first load. The author left those live swaps out after they measured 373–374 KB.

Safe pattern, already used by the chat column and by the share/status seams:

- Keep the current component as the default render.
- When `useGlassAttr()` is true, `import()` the glass file.
- Keep the current component until the glass module arrives.
- On import failure, keep the current component.

Apply that pattern only inside the area's own mount file:

- A: `chat-list-area.tsx`
- C1: `composer-area.tsx` after the split
- C2: the new welcome and picker files
- D: `research-area.tsx`
- E1 / E2: the split settings files
- F: `compare-area.tsx`, then `compare-view-glass.tsx` for columns
- G not found: a client seam beside `not-found.tsx`, because that page is a server component
- B1 / B2: fill the already-loaded glass files

Do not add these surfaces to `glass-lazy-entry.ts`. That file is the shell/header/banner seam.

Do not statically import glass files from `chat-thread.tsx`, `composer-area.tsx`, or `lazy-chat-surfaces.tsx`.

Area CSS is already behind `loadGlassAreaCss()`, which the glass shell imports only after `data-glass` is on.

## 5. PR 501 and PR 508

`git merge --no-commit` of 515 with 501 `cf2717e6` succeeded. Overlap is `chat-thread.tsx`. The merged tree keeps 501's preboot welcome/composer path and 515's `ConversationAreaGlass` load. 501 also edits `composer-area.tsx`, `welcome-screen.tsx`, `model-mode-picker.tsx`, and `sidebar.tsx`. If 501 merges first, 515 must rebase, and the C1/C2 line numbers above change.

`git merge --no-commit` of 515 with 508 `d986b8eb` succeeded. Overlap is `chat-thread.tsx` and `thread-behaviour-glass.spec.ts`. The merge keeps 508's `searchForCompare = glass && searchEnabled && !guestSearchBlocked` and 508's test that both Compare columns send `webSearch: true`. 515 alone still has `searchForCompare = false` and the older test. 508's branch is behind current `main`; that rebase is 508's, not a 515 text conflict.

One merge hazard with 501: 515's new glass Compare slot reads `preferences.autoExpandReasoning` (`chat-thread.tsx` line 5180). After 501, the shell can render before `preferences` exists. The slot is behind `compareMode`, which starts false, so first paint does not read it. The other `CompareArea` in the merged tree already uses `preferences?.autoExpandReasoning ?? false`.

## Checks

- Built `main` and 515. Both `check:bundle` runs passed.
- Live flag-off send and palette on Chromium for both heads; WebKit for 515.
- Live flag-on column hold, scroll, stream, and chunk abort on Chromium and WebKit.
- Dry merges with 501 and 508.
- CI on `b7e4d93` was still running: `api` and `web-e2e-shard (3/4)` had passed; other shards were in progress. Author's 114 glass tests were not re-run here.

## Required revision

1. Split the shared mount files so C1 and C2, and E1 and E2, do not edit the same file.
2. Name, in the author report, the mount lines each worker must change. Filling the glass file is not enough for A, C1, C2, D, E1, E2, F, or G not-found.
3. Keep the flag-gated dynamic import in each area's own mount file so flag-off first load stays at the current size.

The chat-column remount and scroll jump should be fixed, but they are already on `main`.
