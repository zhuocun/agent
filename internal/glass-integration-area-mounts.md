---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# Glass integration: area requests and mount points

Branch `cursor/glass-integration-9113` head `24a422f4484553555b958e4d579070b887548a1f`. Pushed. No pull request.

Fidelity check of `cd2859d8` asked for six shell revisions. Those landed as new commits on top of `cd2859d`. Code review of `cd2859d` may still follow. 490 is not restacked. Dark `--grp` stays `#000`.

This head is rebuilt from `origin/main` `91644aa` (PRs 498, 499, 494, and 500). It merges 490 at `e3c61305`, not the later `2145f0d` F20 commit. It merges the accepted shell core at `ec7ab85b`. The shell core is not restacked.

## Commits on top of the accepted shell merge

- `513e298` Add on-demand glass mounts for each area file
- `c35e1c1` Split glass mounts so each area surface loads on its own
- `cd2859d` Apply shell and thread area requests behind the glass flag
- `cd01c17` Use the large title on the phone Chats screen
- `fcfe1bd` Travel the phone Chats screen with the stack spring
- `c6b9c01` Hide the wide list by translating it at full width
- `a2d4db3` Put Compare Models in the flagged phone Chat options
- `b3244cc` Draw phone Compare with the Back to chat chevron
- `0b96d5d` Open phone details in the shared glass sheet
- `24a422f` Keep the Chats screen hold without a setState effect

Brand keeps main's released bell-alone mark. Under the flag, Brand still draws that mark while `GLASSBELL_RELEASED` is false.

## Checks

- After the fidelity commits: `shell-glass` 52 passed on Chromium and WebKit
- `ui-glass`, Chromium: 29 passed
- Earlier on `cd2859d`: `shell-glass` + `thread-behaviour-glass`, Chromium and WebKit: 60 passed
- `drafts` + `drafts-review` + `compare`, Chromium: 39 passed
- Brand unit tests: 6 passed
- `src/` typecheck clean; `pnpm lint` clean; `pnpm build` clean
- Bundle gate passed: first-load JS 375.6 KB gzip / 327.5 KB brotli, 21 scripts; CSS 26.1 KB gzip; deferred parts absent
- Same gate on `origin/main` `91644aa`: 366.3 KB gzip / 317.0 KB brotli, 20 scripts; CSS 26.1 KB gzip

Flag-off first load is still above current main because this rehearsal branch already carries 490, the shell, and the behaviour commits. The mount split keeps Streamdown and compare off the welcome load.

## Area CSS rule

Each area owns a CSS file scoped under `:root[data-glass]`. `loadGlassSurface` in `web/src/lib/glass-lazy-entry.ts` imports that file, then the matching `-glass` module. Area CSS does not enter `glass.css` or the flag-off first load.

Files: `web/src/styles/glass-chat-list.css`, `glass-conversation.css`, `glass-composer.css`, `glass-research.css`, `glass-settings.css`, `glass-compare.css`, `glass-full-pages.css`.

Proof: flag off leaves `--glass-area-composer` empty; flag on loads composer area CSS and sets it to `1`. Covered in `shell-glass` on Chromium and WebKit.

## Mount points

Call sites import one file under `web/src/lib/glass-mounts/`. Most mounts use `GlassSeam`, which loads `@/lib/glass-lazy-entry` only when the flag is on. Composer, model picker, welcome, and sidebar keep the current instance and load the glass chunk on demand, because a swap remounts the field, closes a menu, or blanks the welcome.

| Surface | Mount | Current until the area fills `-glass` |
| --- | --- | --- |
| Chat list | `SidebarMount`, `CommandPaletteMount` | current Sidebar / lazy palette |
| Conversation | `MessageListMount`, `AssistantMessageMount`, `UserMessageMount`, plus answer-part mounts | current components |
| Composer | `ComposerMount`, `ModelModePickerMount`, `WelcomeScreenMount`, `AiDisclosureMount`, slash/template/tier mounts | current components |
| Research | `ResearchAreaMount` and tool/search/sources/subagent mounts | current components; `ResearchArea` still renders null |
| Settings | `SettingsDialogMount`, `AuthDialogMount`, `ShareDialogMount`, settings-body mounts, `KeyCapsMount` | current dialogs |
| Compare | `CompareViewMount` loaded only when Compare opens; `CompareColumnMount` | lazy current Compare |
| Public pages | `PublicConversationSeam`, `PlatformStatusSeam`, `NotFoundSeam` | current views |

`CompareViewMount` is imported dynamically from `compare-area.tsx` so the name `compare-view` stays out of the welcome scripts. The bundle gate treats that name as the compare implementation.

## Built area requests

Shell and `glass.css`: panel-left icon, label `Open sidebar`; wide list hide/show with spring .38/1 and `translateX`; phone Chats as its own stack screen with visible title Chats; one landmark, navigation `Conversation history`; live `--dockb`; details docked, floating, and sheet places; phone Compare screen with Back and title Compare; wide Close Compare; `.sec` colour; compare slot under the toolbar; chrome frost hidden under the flag.

`chat-thread.tsx` behind the flag: follow-up sends; phone Cmd/Ctrl palette opens Chats search; palette labels Show/Hide Sidebar; no welcome while a flagged chat loads or after a flagged load failure; failure surface "Couldn't Load This Chat" / Try Again; hide temporary banner on a flagged new chat; welcome gets `temporary` and `onTurnOffTemporary`; Compare answers stay until the next send; tool toggles do not write saved defaults; `compareOpen={compareMode}`; `scrollPolicy` and `pinnedQuestionId`; startup mounts the shell with "Starting your session…".

Brand draws the mark when the flag is on, even while `GLASSBELL_RELEASED` is false.

Glass list WebKit bottom snap assigns `scrollTop = scrollHeight`.

## Rejected or left for the area

- Usual-cost API: not added. Coordinator decision: leave the line out until a cost is known on the client.
- Drop hidden `.g-page-title`: keep it until the flagged welcome is mounted.
- Blanket print change that would show the chat toolbar: not done.
- E1 dark grouped-page token: confirm only. Dark `--grp` is currently `#000`; the spec says `#1c1c1e` in sheets.
- Sidebar list-loading, list-failed, and Try Again props: Sidebar has none of those props yet. Area A adds them.
- List loading bars during startup: area A. Startup currently mounts a starting status.
- `AGENTIC_CLARIFY_BEFORE_PLAN=true` in shared-config: not shell or mount ownership.
- Share sheet/popover drawing: E2. The mount loads `ShareDialogGlass` with current props.
- Public loading states and shared-answer drawing: G. Thin glass files still render the current views, which already keep steps and sources.
- Welcome still receives `suggestions`, `onPromptSelect`, `onConnect`, and `compact`, because the thin glass welcome still renders the current screen.
- Wide Search opening the palette: already the current wide path. Phone search stays on Chats.
- `Show sidebar` on the icon-only list button: rejected. Section 15 keeps today's name `Open sidebar`.
- D `g-field` 3 px focus outline: shared UI, owned with 490, not this shell commit.
- Overlay gaps (sheet pages, confirm menu, phone row lift): not this worker's accepted shell.

## Restack

Not done. 490 is still at `e3c61305` on this branch. F20 is at `4f114372` and under recheck. The coordinator will say when 490 has merged.
