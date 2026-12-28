---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 515 mounts rewrite after rebase onto #501, #508 and #514

PR: https://github.com/zhuocun/agent/pull/515
Head: `ed3ae0d00609c85c29d8b9bc3e42a8cd44b1e0ea`
Base: `main` `4cb9e23b59af27981e2eb4da3f2df0cfb85ab450`
Do not merge.

## Composer choice

Not stuck. One live `Composer` stays mounted in `ComposerArea`. `ComposerGlass` is a hidden sibling marker. Text, focus, caret and IME stay. Flag-off first load stays under main because `ConversationArea` loads after first paint.

## Size

Measured with `pnpm build && pnpm check:bundle` after a production build of `/`.

| Tree | JS gzip | JS brotli | Scripts | CSS gzip |
| --- | --- | --- | --- | --- |
| `main` `4cb9e23` | 375.5 KB | 324.2 KB | 21 | 26.2 KB |
| PR 515 `ed3ae0d`, flag off | 359.1 KB | 312.1 KB | 20 | 26.2 KB |

Flag-off HTML of `/` does not name `sidebar-glass`, `composer-glass`, `welcome-screen-glass`, `message-list-glass`, `settings-dialog-glass`, `conversation-area`, or the other area glass chunks. The `glass.css` string is the existing boot script, also present on main.

## Area mounts

| Area | Own files | Mount |
| --- | --- | --- |
| A. Chat list and search | `sidebar-glass.tsx`, `command-palette-glass.tsx` | `chat-list-area.tsx` |
| B1. Message list, questions and actions | `message-list-glass.tsx`, `user-message-glass.tsx`, `message-actions-glass.tsx` | `message-list-area.tsx`, `user-message-area.tsx` |
| B2. Answer content | `assistant-message-glass.tsx` and nested B2 `*-glass.tsx` | `answer-area.tsx` |
| C1. Composer | `composer-glass.tsx`, `slash-commands-popover-glass.tsx`, `template-picker-popover-glass.tsx` | `composer-area.tsx` |
| C2. New chat and model picker | `welcome-screen-glass.tsx`, `typing-indicator-glass.tsx`, `ai-disclosure-glass.tsx`, `model-mode-picker-glass.tsx`, `tier-picker-glass.tsx` | `welcome-area.tsx`, `model-picker-area.tsx` |
| D. Research, tools and sources | `research-area-glass.tsx`, `research-answer-seam.tsx`, D tool and source `*-glass.tsx` | `research-area.tsx`; answer tools through `research-answer-seam.tsx` |
| E1. Settings, usage and keys | `settings-dialog-glass.tsx` and nested E1 `*-glass.tsx` | `settings-area.tsx` |
| E2. Dialogs | `auth-dialog-glass.tsx`, `share-dialog-glass.tsx` | `settings-account-area.tsx` |
| F. Compare | `compare-view-glass.tsx`, `compare-column-glass.tsx` | `compare-area.tsx` |
| G. Full pages | share, status and not-found `*-glass.tsx` | share seam, status seam, `not-found-seam.tsx` |

Each mount keeps the current component until the glass chunk arrives, and keeps it if the chunk fails.

## #501 and #508

- ComposerArea passes `appReady`, `onPrebootHandover`, `disabled={!appReady}` and fallback Auto picker tiers.
- Welcome keeps the empty greeting when `data-ap` is set and no user name is ready.
- Account hold still hides the signed-in name until handover: `userName={holdAccountDraft ? undefined : firstName}`.
- Temporary banner stays `{appReady && isTemporary}`.
- Compare still uses `searchForCompare = glass && searchEnabled && !guestSearchBlocked` and `requireSearchRanForUngrounded`.

## Messages scroller

One scroller is not easy after the split. `MessageList` and `MessageListGlass` each own `[aria-label="Messages"]`. `MessageListGlass` also implements pin-question. Arrival of `message-list-glass` remounts the scroller. Scroll restore did not hold in Chromium. B1 should take this.

## Tests

- `pnpm lint`: 0 errors, 1 warning on the #501 composer handover cleanup. Same warning on main.
- Chromium `glass-mounts.spec.ts` + `preboot-shell.spec.ts`: 51 passed.
- Chromium `shell-glass.spec.ts` + `thread-behaviour-glass.spec.ts`: 57 passed.
- WebKit glass mounts, shell and thread: 61 passed after the phone Compare keyboard wait polls for layout. That keyboard test then passed 5 WebKit repeats.
- WebKit `sending early typed text restores the saved account draft` timed out on this branch and on main. After bootstrap the field holds the combined draft, so the wait for exact `typed first` never fires.

## CI

Pushed. Required checks not settled yet.
