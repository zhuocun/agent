---
cursor:
  subagentId: "bc-b3640406-c972-5059-8265-184939cba332"
---

# Chat-thread split and flagged behaviour

## PR 494

Head: `6836a153fb7ccec4d87e207a2558fb9657073a84` on `cursor/split-chat-thread-a332`.

This head merges `main` `2996785` after 493 squash-merged. GitHub reported a conflict in `chat-thread.tsx`. The merge kept 494's file. The tree equals `31e547ddb23eced328976c36360816ea428dde25`. Every file 493 touched equals `31e547dd`. GitHub now reports `mergeable: true`. CI on this head is still running.

Carried Continue changes:

- Continue merge keeps the error on failure: `web/src/components/chat/chat-thread.tsx`.
- Post-Continue refetch skips a failed Continue: the same file.
- `handleContinue` returns in a temporary chat: the same file.
- Continue stays hidden in a temporary chat: `web/src/components/chat/conversation-area.tsx`.
- Retry on a stopped answer calls Continue: the same file.
- A stopped answer with an error shows the error footer: `web/src/components/chat/assistant-message.tsx`.

Do not merge 494. Do not push 494 again unless asked.

## Flagged behaviour branch

Worktree: `/agent/repos/glass-thread-behaviour`
Branch: `cursor/glass-thread-behaviour-a332`
Head: `68d9dcbb182204ad7ee5bc8676da48acbe2a4de1`

This branch merges 494 `6836a15` after the review fixes. The pull request stays closed until asked. The branch is pushed at `68d9dcbb182204ad7ee5bc8676da48acbe2a4de1`.

Review fixes on this head, all with the flag on:

- Opening or switching a chat follows the latest answer. The pin applies only while a question id is set. New chat, temporary chat, and select clear the pin.
- Edit pins the edited question at the top.
- Retry after a failed first send reuses that send's stored tools.

Local Playwright with one worker: `thread-behaviour-glass.spec.ts` and `continue-failures.spec.ts`, 18 passed. The four new fix tests failed on `b069ceb` without the source fixes.

First-load JS with the flag off: 366.4 KB gzip / 317.1 KB brotli. The 494 plus 489 merge at `b7ecaae` measured 366.1 KB gzip / 316.9 KB brotli. The growth is 0.3 KB gzip / 0.2 KB brotli.
