---
cursor:
  subagentId: "bc-6654daf6-b17b-51bd-a9b1-1c72203e2426"
---

# Area B1 message list: preparation note

Hold is in force. Area code stopped. Draft files are on `cursor/glass-message-list-2426` at `89086b3`. They are unmounted, untested, and not ready. After the foundation is on `main`, start from `main` and rewrite against the landed mount points.

## Component breakdown

| File | Role |
| --- | --- |
| `web/src/components/chat/message-list-glass.tsx` | Scroll region, virtual window, pin spacer, jump button, opening-chat bars, chat-load failure |
| `web/src/components/chat/user-message-glass.tsx` | Question bubble, attachments, edit, Copy / Edit / Branch menu, long press |
| `web/src/components/chat/message-actions-glass.tsx` | Answer footer: Copy, mouse ratings and regenerate, overflow menu |
| `web/src/components/chat/typing-indicator-glass.tsx` | Thinking row with the activity spinner |
| `web/src/lib/use-virtual-message-window-glass.ts` | Window after 80 messages; freeze sizes of rows that are not streaming |
| `web/src/components/chat/message-list-glass.css` | Area styles under `:root[data-glass]` |
| `web/tests/e2e/message-list-glass.spec.ts` | Not written yet |

The other Area B worker owns answer content: `assistant-message`, markdown, reasoning, attribution, follow-ups.

Owned behaviour: a named question pins to the top, the spacer keeps the space below it, and the page never follows the answer. Opening a chat lands on the latest turn (`last-1` at the top when there are more than two messages). Jump goes to the latest content, not into the spacer.

Prototype states for this half: Opening a chat; Trouble group as the list and question around the answer; list, question and action parts of Chinese content (`c7`).

## Changes needed in files this area does not own

**Chat thread / conversation mount**

On the current shell branch, `chat-thread.tsx` still mounts `MessageList`, `UserMessage` and `TypingIndicator`. Opening a chat calls `setMessages([])`, and `showWelcome` is true when `messages.length === 0`, so the greeting shows instead of the loading bars. A failed load only toasts.

Need, once the split lands:

- On-demand mount of `MessageListGlass`, `UserMessageGlass`, `TypingIndicatorGlass`, `MessageActionsGlass`, `ChatOpeningGlass`, `ChatLoadFailedGlass`.
- Pass `scrollPolicy`, `pinnedQuestionId`, and the streaming message id.
- While a chat is loading, keep the title and show opening-chat bars. Do not show the welcome screen.
- On load failure, show "Couldn't Load This Chat" with Try Again in the conversation.
- Keep the pin contract from `cursor/glass-thread-behaviour-a332`: `pin-question` plus `pinnedQuestionId` on send and edit; clear the pin when opening a chat.

**Shell**

- `--dockb` is hardcoded to `68px` in `app-shell-glass.tsx`. Jump and list padding need the live composer top.
- Confirm the messages scroller uses the glass `scroll-padding` already set on `[class*="chat-chrome-pad-top"]`.

**Shared components and tokens**

- `SkeletonGlass` announces "Loading" on every bar. Opening a chat needs one "Loading chat" status and silent bars.
- `ActivityGlass` uses `role="status"`. The typing row must stay `aria-hidden`; generation status stays on the live region.
- `glass.css` has no `.sec` or `.sr` utility. Area CSS can colour secondary text itself. A shared `.sec` would match the prototype.
- `html[data-glass].ax` type exists in `glass-type.ts`. Foundation CSS does not yet apply the prototype AX question layout. This area can scope that in its own CSS.
- Jump is a `Glass` control. No `backdrop-filter` in area files.

**Answer worker**

- `assistant-message.tsx` must import the glass typing indicator and glass actions when the flag is on.
- Edit Question in the answer menu needs an `onEditQuestion` callback.
- Trouble answers (failed, rate limit, safety, guest limit) stay in the answer file. This half only keeps the question and list around them.

## Design questions

- Keep current accessible names (`Copy`, `More actions`, `Save and resubmit`) or switch to the prototype names (`Copy answer`, `Answer options`, `Send Again`)?
- Prototype puts Continue on the stopped answer. The current app puts Continue in the overflow menu. Which one ships, or both?
- Inventory keeps read-aloud speed, voice, and View spend. The prototype answer menu omits them. Keep them in the overflow menu?
- Jump in the prototype hides after 2.2 s unless hovered or focused. The current app keeps it until the reader is at the latest message. Follow the prototype?
- Trouble group also includes Offline, Service degraded, Server unreachable, and Signed out. Those are notices, session, or welcome, not this list. Confirm this half only covers the question beside a failed answer.

## Could not check

No visual compare, no specs, no lint or build. The draft files were not run.
