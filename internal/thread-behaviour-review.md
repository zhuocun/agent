---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# Thread behaviour review (`cursor/glass-thread-behaviour-a332`)

Verdict: **revise**

Head: `b069ceb4338cc445d7771fdfcf23cbd62e91c408`
Base: `b7ecaae154edccb4d2d0aa6fb743e657b3b6b572` (PR 494 `31e547d` merged with PR 489)
Spec: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/web-redesign/build-spec.md` sha256 `7f49373b595743162334268fcfee4fdd1aec50937127d11a3ee4ffeb61b0737e`

This review checks the flagged thread behaviour branch against the build spec. With the flag off, behaviour, visible text and first load must match the base, apart from an accepted 0.2 KB gzip. With the flag on, the review tested a slow load of the flag-only chunks, long streams, scrolling up mid-stream, Stop, Retry, Edit, temporary chats and switching chats. No code was changed. No GitHub comment was posted. No pull request was opened.

## Must change

**1. Opening or switching to an existing chat with the flag on leaves the list at the top.** Spec section 3: a new question goes to the top. Opening a chat is a different action. On the base, and on this head with the flag off, opening a long chat follows the latest answer (`scrollTop` 329, distance from bottom 0). With the flag on, the same switch left `scrollTop` at 0 and 731 px from the bottom. `useQuestionScrollPolicy(true)` always returns `pin-question` (`web/src/components/chat/use-question-scroll-policy.ts` lines 28-31). `MessageListGlass` then skips follow-bottom even when `pinnedQuestionId` is null (`web/src/components/chat/message-list-glass.tsx` lines 277-281). `handleSelectConversation` never clears or sets a pin for the opened chat.

**2. Edit with the flag on does not put the edited question at the top.** After a send, the question sat at offset 0. After Edit and Save, the edited question sat at offset 88, with the spacer still present. `handleSend` calls `pinQuestion` (`web/src/components/chat/chat-thread.tsx` lines 2127-2129). `handleEditUserMessage` does not (`web/src/components/chat/chat-thread.tsx` lines 2718-2768). Spec section 3: a new question goes to the top of the view.

**3. Retry after a failed first send drops the tools that send used.** With the flag on, a send with Web Search posted `webSearch: true`. Tools then reset. Retry posted `regenerate: true` and omitted `webSearch`. With the flag off, and on the base, Retry still posted `webSearch: true`. `resetAfterSend` runs on send (`chat-thread.tsx` lines 2127-2128). `handleErrorRetry` reads the live composer flags (`chat-thread.tsx` lines 2813-2816). Spec section 10: Continue must reuse the stopped answer's tools after the composer tools turn off. Retry of a failed send is the same recovery path for that turn.

**4. Flag-off first load is 0.6 KB gzip above the base, not the accepted 0.2 KB.** Clean production builds, `pnpm check:bundle`:

| Tree | JS gzip | JS brotli |
| --- | --- | --- |
| Base `b7ecaae` | 365.7 KB | 316.3 KB |
| Head `b069ceb` | 366.3 KB | 316.7 KB |

The flag-only chunks stay off first load: `0p8s-o6s4duy6.js` is 3260 gzip bytes and holds `ConversationAreaGlass` and `pin-question-spacer`; `0tn-t6u16.fh8.js` is 511 gzip bytes and holds `resolveGlassContinueTurnTools`. The first-load chat chunk only names those modules for the dynamic import. The extra 0.6 KB gzip is still above the accepted 0.2 KB.

## Flag off

Browser checks on this head and on the base, webpack dev, fake provider, flag off:

- Visible name stayed `Olune`.
- Web Search stayed on after send.
- No pin spacer. The list followed the answer (`userTop` -111, distance from bottom 0).
- Continue after turning search off omitted `webSearch`.
- Retry after `FORCE_ERROR` kept `webSearch: true`.
- Switching chats followed the latest answer.
- The flag-only chunks were not requested.

The three remaining `Olune` strings in `chat-thread.tsx` now read `PRODUCT_NAME` from `lib/brand.ts`. `GLASSBELL_RELEASED` is false, so the visible text stays `Olune`.

Existing specs were not edited. The branch adds `web/tests/e2e/thread-behaviour-glass.spec.ts` only.

## Flag on, checks that passed

- Tools turned off after send. A new chat restored the saved default. The author's glass spec passed.
- A new question stayed at the top while a long answer grew (`userTop` 0, spacer present).
- Scrolling up mid-stream stayed put (`scrollTop` 8 then 8).
- Stop left the answer `stopped`.
- Continue after the composer turned search off posted `webSearch: true` and `continueInPlace: true`. Continue after reload also posted `webSearch: true`.
- A temporary chat reset tools, pinned the question, and hid Continue.
- Slow load of the flag-only chunks: during a 2.5 s delay the old list held scroll and did not follow the answer. After the chunks arrived, the spacer appeared and the question moved to offset -12.

Playwright on this head: `thread-behaviour-glass.spec.ts` 4 passed, `continue-failures.spec.ts` 8 passed, `streaming.spec.ts` 7 passed on rerun. One JSON-mode streaming test failed in the parallel run with `sqlite3.OperationalError: database is locked`, then passed alone.

## Could not verify

- CI. This branch has no pull request, and the assignment did not ask to wait for CI.
- Deep Research Continue after reload. The live Continue check used Web Search. Reload inference for research depends on persisted subagent parts.
- iPhone Safari, and a full existing-spec suite beyond the files named above.

---

# Follow-up review at `68d9dcb`

Verdict: **accept**

Head: `68d9dcbb182204ad7ee5bc8676da48acbe2a4de1`
Previous reviewed head: `b069ceb4338cc445d7771fdfcf23cbd62e91c408`
Fix commit: `b854f7994212d5b882509ff4bc532338098efd88`

This follow-up checks the three behaviour fixes from the last review, plus switching to a chat that is still streaming, and Retry after the user changes the tools again. The assignment accepts a first-load growth of 0.3 KB gzip. No code was changed. No GitHub comment was posted.

## Must change

None.

## Opening or switching chats

`useQuestionScrollPolicy` now returns `follow-bottom` when no question is pinned (`web/src/components/chat/use-question-scroll-policy.ts` lines 20-25). `handleSelectConversation`, new chat, and temporary chat clear the pin (`web/src/components/chat/chat-thread.tsx` lines 2994, 3060, 3111). A missing pin after a switch no longer remaps onto the opened chat's last question (`chat-thread.tsx` lines 690-696).

Browser check, flag on, webpack dev, fake provider, viewport 1280×420:

- Open a finished long chat: `scrollTop` 241, distance from bottom 0, no pin spacer.
- Leave a streaming chat and open a finished chat: distance from bottom 0, no spacer.
- Return to the chat that had been streaming: the leave path stops the stream (`chat-thread.tsx` line 3101). The chat opened `stopped`, distance from bottom 0, no spacer.

The author's tests `opening an existing chat follows the latest answer` and `switching chats while a reply is streaming still opens at the latest answer` passed.

## Edit

`handleEditUserMessage` now pins the new user bubble when the flag is on (`chat-thread.tsx` lines 2767-2768). After Edit and Save, the edited question sat at offset 0 with the spacer present. The author's test `Edit keeps the edited question at the top` passed. A new send still pinned at offset 0.

## Retry

A failed first send with Web Search stores `turnTools` on the error answer (`chat-thread.tsx` lines 1491-1497). `FORCE_ERROR` Retry goes through regenerate, which reuses those stored tools when the flag is on (`chat-thread.tsx` lines 2464-2472). After the failure, the composer search was off. The user then turned Web Search and JSON on again. Retry posted `webSearch: true` and `regenerate: true`, and it omitted `responseFormat`. The author's test `Retry after a failed first send reuses that send's web search` passed.

## Flag off around the fixes

With the flag off, Web Search stayed on after send. Retry kept `webSearch: true` while the composer still had search on. Switching chats followed the latest answer. No pin spacer appeared.

Playwright on this head, one worker: `thread-behaviour-glass.spec.ts`, 10 passed.

## Could not verify

- CI. This branch has no pull request.
- A live stream that keeps running after the reader opens another chat. Selecting another chat stops the current stream, so a return visit opens the stopped answer.
- First-load JS on this head. The assignment accepts 0.3 KB gzip. This follow-up did not remeasure it.
- Deep Research Retry, iPhone Safari.
