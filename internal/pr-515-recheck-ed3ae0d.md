---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 515 recheck at `ed3ae0d`

**Verdict: revise.**

PR: https://github.com/zhuocun/agent/pull/515
Head: `ed3ae0d00609c85c29d8b9bc3e42a8cd44b1e0ea`
Base: `main` `4cb9e23b59af27981e2eb4da3f2df0cfb85ab450`
Author report: `internal/pr-515-mounts-ed3ae0d.md`
Read only. Rechecked 27 Dec 2026.

The previous shared-file blockers are gone. Flag-off first load is smaller than `main`. The new flag-off risk is real: `ConversationArea` now loads after first paint, and a slow or failed load hides the chat or replaces the whole page. `composer-glass.tsx` cannot paint a different composer layout. The WebKit draft test is a race on `main` and on this head. PR 508 Compare search still works.

## Blockers

1. Flag off, `ConversationArea` is a `next/dynamic` import with no loading UI and no catch (`web/src/components/chat/chat-thread.tsx` lines 231–234). `main` still imports `ConversationArea` in the first-load bundle (`web/src/components/chat/chat-thread.tsx` line 88 on `4cb9e23`).
2. Filling `composer-glass.tsx` cannot change the composer layout. The file returns a hidden marker (`web/src/components/chat/composer-glass.tsx` lines 67–68). `ComposerArea` always mounts the current `Composer` (`web/src/components/chat/composer-area.tsx` lines 193–224).

## 1. Mounts after `b7e4d938`

Each area now has its own mount file. Filling that area's glass file is enough to turn the area on, except C1.

| Area | Mount file | Glass load |
| --- | --- | --- |
| A chat list and search | `chat-list-area.tsx` | `sidebar-glass`, `command-palette-glass` |
| B1 message list | `message-list-area.tsx`, `user-message-area.tsx` | `message-list-glass`, `user-message-glass` |
| B2 answers | `answer-area.tsx` | `assistant-message-glass` |
| C1 composer | `composer-area.tsx` | `composer-glass` as a hidden sibling. Slash and template glass inject into the live `Composer`. |
| C2 welcome and picker | `welcome-area.tsx`, `model-picker-area.tsx` | `welcome-screen-glass`, picker glass |
| D research | `research-area.tsx`, `research-answer-seam.tsx` | D glass panels |
| E1 settings | `settings-area.tsx` | `settings-dialog-glass` |
| E2 auth and share | `settings-account-area.tsx` | `auth-dialog-glass`, `share-dialog-glass` |
| F Compare | `compare-area.tsx` | `compare-view-glass` |
| G full pages | share seam, status seam, `not-found-seam.tsx` | page glass files |

C1 and C2 no longer share `composer-area.tsx`. E1 and E2 no longer share one settings file. `conversation-area.tsx` already mounts `MessageListArea`, `UserMessageArea`, and `AnswerArea`. `assistant-message.tsx` already has injection slots. `compare-view.tsx` already accepts `Column`. Area workers do not need to edit those shared files to turn their glass on.

C1 is the remaining mount gap. See section 3.

The Messages scroller remount stays with B1. This recheck does not block on it.

## 2. Flag off, ConversationArea after first paint

`pnpm build && pnpm check:bundle` on each production build of `/`:

| Build | JS gzip | JS brotli | Scripts | CSS gzip |
| --- | --- | --- | --- | --- |
| `main` `4cb9e23` | 375.3 KB | 324.0 KB | 21 | 26.2 KB |
| PR 515 `ed3ae0d`, flag off | 358.8 KB | 311.9 KB | 20 | 26.2 KB |

The author's 375.5 / 359.1 figures are 0.2–0.3 KB higher. The direction matches. First-load HTML of `/` does not name `conversation-area`. The ConversationArea implementation sits in deferred chunks `02rlybs7tqcf-.js` and `0vk8xmf3a_hzj.js`.

`/` has no conversation id in the URL. The direct-open path is reload, then open the chat from the sidebar.

Live Chromium and WebKit, production builds, `/?glass=0`, fake provider:

**Unthrottled first send.** Both heads showed the user message and the fake answer. No blank column.

**Held ConversationArea chunk until after send.** On `main`, the user message and answer were already on screen. On 515, welcome stayed for the whole hold (`Got an idea?`, no Messages scroller, no user text). After release, the same user text and answer appeared. Chromium and WebKit matched. The send was not lost from state. The chat stayed hidden compared with `main`.

**Blocked ConversationArea chunk, then first send.** On `main`, the chat stayed usable. On 515, the page became `This page couldn't load` with `ChunkLoadError: Failed to load chunk /_next/static/chunks/02rlybs7tqcf-.js from module 337496`. The composer disappeared. Chromium and WebKit matched.

**Held chunk, then open an existing chat.** On `main`, the saved messages appeared. On 515, welcome stayed until release, then the saved messages appeared.

**Blocked chunk, then open an existing chat.** On `main`, the saved messages appeared. On 515, the same full-page `ChunkLoadError` replaced the app.

**Chromium 3G (500 KB/s, 400 ms latency), first send.** First user message at 248 ms on `main` and 4467 ms on 515. WebKit had no CDP throttle, so that run is not a 3G result.

**Chat switch, running stream, scroll, offline, chunk already loaded.** After the chunk was present, 515 matched `main`: switch showed the other chat, a stream completed, scroll stayed at 40, and going offline kept the messages and showed the offline banner.

The preload in `chat-thread.tsx` lines 727–729 hides this on a fast local network. A slow or failed chunk does not match `main`.

## 3. ComposerGlass and one live Composer

One `Composer` stays mounted. Live Chromium on 515, flag turned on after typing:

- Composer DOM node stayed the same.
- Text stayed.
- Focus stayed.
- Caret stayed at index 4.
- IME composition `にほん` stayed on that same node.
- `[data-glass-mount="composer-glass"]` appeared as a hidden `span`.
- Composer count stayed 1.

Account hold with the flag on: `data-ap` stayed set, the greeting stayed empty, typed text `typed first` stayed, then the field became `saved account draft\ntyped first`.

`composer-glass.tsx` cannot render a different layout. It ignores its props and returns the hidden marker. Slash and template glass can replace those popovers through `ComposerArea`. A different composer layout would need a change in `composer-area.tsx`, which C1 owns, or a different mount. As written, C1 cannot turn on a glass composer by filling `composer-glass.tsx`.

## 4. WebKit draft test

Test: `sending early typed text restores the saved account draft` in `web/tests/e2e/preboot-shell.spec.ts` lines 1285–1321.

The wait requires `field.value === "typed first"` and send enabled, then clicks send. After bootstrap, PR 501 combines early typed text with the saved draft (`web/src/components/chat/composer.tsx` lines 1073–1132). If combine wins first, the field becomes `saved account draft\ntyped first` and the wait never sees exact `typed first`.

The send path restores the saved draft only when send happens before combine (`composer.tsx` lines 1268–1294). When the wait succeeded, the product sent `typed first` and restored `saved account draft` on both heads.

Repeats of that wait on production builds:

| Head | WebKit fail | Chromium fail |
| --- | --- | --- |
| `main` `4cb9e23` | 6 / 8 | 1 / 4 |
| PR 515 `ed3ae0d` | 4 / 8 | 1 / 4 |

This is a test race against the 501 combine, not a 515 regression. When the race loses, the product keeps the combined draft. That combine is the 501 sibling test. 515 does not make the race worse. This item does not block 515.

## 5. PR 508 Compare search

Source on 515 still has:

- `searchForCompare = glass && searchEnabled && !guestSearchBlocked` (`chat-thread.tsx` line 2467)
- `webSearch: searchForCompare || undefined` (line 2481)
- `requireSearchRanForUngrounded={glass}` on Compare (lines 5490 and 5660) and on the thread (line 5734)

`CompareArea` passes `requireSearchRanForUngrounded` into the current `CompareView`. `CompareViewGlass` spreads the same prop through `CompareView`.

Live Chromium, flag on, signed-in, Web Search on, Compare send: both `main` and 515 posted two `/messages` bodies with `"webSearch": true`. Two Compare columns rendered.

## CI

At recheck time, `api` and `web-e2e` had passed. `web-coverage` was still running. CI is not the reason for revise.
