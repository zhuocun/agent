---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# Chat-thread split review (PR 494)

Verdict: **revise**

Head: `8f77a32139bf970e24c39b91368874bd891e4846` (`cursor/split-chat-thread-a332`)
Base: `4b4df512146dfad39d7aa24a0f11b25cbb2c4e66` (`main`)
Pull request: https://github.com/zhuocun/agent/pull/494

This is an independent review of the chat-thread split. The assignment required a pure refactor: no visual, behaviour, timing, accessibility, or test-id change. No code was changed. No GitHub comment was posted. CI was not waited on.

## Must change

**Delete-account Cancel now clears the typed confirmation.** On `main`, Cancel only sets `pendingDeleteAccount` to false (`/tmp/agent-main/web/src/components/chat/chat-thread.tsx` line 5536). The dialog `onOpenChange` handler clears `deleteConfirmText` only when the dialog itself reports a close. On this head, Cancel calls `onOpenChange(false)` (`/agent/repos/agent/web/src/components/chat/settings-account-area.tsx` lines 81-84), and the parent clears the text (`/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 5218-5220).

Browser check, fake provider, webpack dev, direct API origin:

- `main`: type `KEEPME`, Cancel, reopen Settings, open Delete account. The field still holds `KEEPME`.
- This head: the same steps leave the field empty.

Restore the `main` Cancel path: close the dialog without going through the handler that clears the text. Escape and overlay close can keep clearing, because that is what `main` already does.

## What can wait

These items do not change shipped behaviour. They do limit the later parallel redesign.

- Area D has no working mount. `ResearchArea` returns null (`/agent/repos/agent/web/src/components/chat/research-area.tsx`). Sources, tools, search, and subagent panels still render from `assistant-message.tsx`, which section 13 assigns to Area B. Area B and Area D still meet in that file.
- Area G is an unused constant (`/agent/repos/agent/web/src/components/chat/full-pages-area.ts`). Full pages do not mount `ChatThread`, so this does not block the split. The file is not imported.
- Pin-to-top, tools-off-after-send, and Continue-keeps-answer-tools are stubbed, which is correct for this pure refactor. `useQuestionScrollPolicy` always returns follow-bottom. `ConversationArea` accepts `scrollPolicy` and `pinnedQuestionId` and ignores them. `resetToolsAfterSend` is unused. `resolveContinueTurnTools` still returns the composer switches and ignores the stopped answer.
- Shared edit surfaces that remain:
  - `chat-thread.tsx` still owns state, requests, notices, banners, and the temporary-chat discard dialog. The thread owner and any area that needs a new callback still edit this file.
  - `assistant-message.tsx` is Area B and still imports Area D panels.
  - The composer strip in `chat-thread.tsx` mounts both `CompareComposerBar` (Area F) and `ComposerArea` (Area C).
  - Continue failure work from PR 493 now spans `chat-thread.tsx` and `conversation-area.tsx`.
- Hook order changed because tool state moved into `useComposerTools`. Fresh loads keep the same initial values. The bootstrap effect now also depends on stable `seedFromPreferences`. This is a development Fast Refresh risk, not a shipped behaviour change.
- First-load JavaScript is 1.7 KB gzip above `main`. See the measurement section. Lazy-loading the new area files would change first paint. Stripping unused stubs would recover only a small part of the growth.

## Moved code versus main

The message map in `conversation-area.tsx` matches the `main` map after the callback rename. Keys stay `m.id`. Continue still hides the stopped row while the continuation streams. `canContinue`, regenerate, branch, approval, follow-ups, and error retry use the same conditions.

Welcome, Compare, sidebar props, Settings, Auth, Share, create-project, delete-draft, and delete-conversation dialogs match `main` markup and close paths. The one close-path change is delete-account Cancel, recorded above.

Send, regenerate, edit, retry, and approval still capture composer tools at send time. Only Continue goes through `resolveContinueTurnTools`, which currently returns those same composer values.

`ChatThread` handler logic matches `main` after the tool-hook substitutions. Tests were not edited.

## Behaviour checks

Targeted Playwright on this head: 186 passed, 1 failed. The failure is `composer-extras.spec.ts` “a long model label truncates on one row at 320px”: `expect(layout.truncated).toBe(true)` received `false`. Five isolated reruns on this head: pass, fail, pass, fail, pass. Five isolated reruns on `main`: fail, fail, pass, pass, pass. This flake is already on `main`.

The targeted run covered streaming, Stop, Continue in the same answer, edit, regenerate, branch, Compare, research plan approval, tool approval, drafts, temporary chats, command palette, settings, virtualised long chats, offline, and degraded status.

Additional browser checks on this head:

- Stop on a `SLOW:` answer leaves status `stopped` and shows the Stopped chip.
- Continue from the overflow menu grows the same answer. One assistant bubble, one user bubble, and the answer contains `continued:`.
- Bootstrap abort shows “Can't reach the server” and “We couldn't load your session. Check your connection and try again.” `main` shows the same copy.
- Delete-account Cancel differs from `main`, as recorded above.

The earlier targeted run did not include `persistence.spec.ts` or `account-data.spec.ts`. Error retry after reload and the full delete-account submit path were not re-run in this review. Streaming, Continue, and bootstrap error were re-run in the browser.

## Renders per streamed token

Webpack dev, fake `SLOW:` answer, count of `ChatThread` commits from the first visible `part 0` through `part 19`, five runs each. The browser talked to the API directly, matching the Playwright suite.

| Tree | Median | Values |
| --- | --- | --- |
| `main` | 55 | 39, 59, 59, 49, 55 |
| this head | 56 | 49, 50, 58, 56, 56 |

The ranges overlap. This measurement does not show a higher render count on this head. The pull request author's medians, 42 on `main` and 40 on this head, were not reproduced with this counter. `ConversationArea`, `MessageList`, and `AssistantMessage` commit once per `ChatThread` commit on this head, which matches an unmemoised child of `ChatThread`.

## First-load JavaScript

Clean production builds, `pnpm check:bundle`:

| Tree | JS gzip | JS brotli | Raw JS | Scripts |
| --- | --- | --- | --- | --- |
| `main` `4b4df51` | 363.2 KB | 314.6 KB | 1204.7 KB | 20 |
| this head | 364.9 KB | 315.6 KB | 1208.9 KB | 20 |

The gzip delta is 1.7 KB. CSS stays 26.1 KB gzip. Deferred Settings, palette, Compare, markdown, and overlay parts stay absent from first load.

Almost all of the growth is the chat chunk: `main` `0a3ib5clvca-2.js` is 68130 gzip bytes, this head `14~.1ybw0a082.js` is 69721 gzip bytes, a difference of 1591 bytes. The other first-load scripts change by about 123 gzip bytes combined, from module-id remapping.

The extra bytes are the new first-load wrappers and stub seams: `ConversationArea`, `ComposerArea`, `ComposerWelcome`, `CompareArea`, list and settings dialogs, `ResearchArea`, `useComposerTools`, `useQuestionScrollPolicy`, and `resolveContinueTurnTools`. The production chat chunk still contains `follow-bottom`, `resetToolsAfterSend`, and `stoppedAnswer`.

This growth is not cheap to remove without undoing the split or lazy-loading the new mounts. Lazy-loading would change first-load timing. Removing the unused stubs would recover only a fraction of the 1.7 KB.

## Split purpose

Section 13 keeps state and requests in `chat-thread.tsx` and gives each area props and callbacks. Areas A, C, E, and F now have typed mounts. Area B has `ConversationArea`, with unused pin props ready for a later flagged change. Area D and Area G do not yet give those owners a file they can edit without touching another area's file.

The later flagged work can land in the stubs:

- Pin a question: thread owner sets `pinnedQuestionId` and `scrollPolicy`; Area B applies it in `conversation-area.tsx` and `message-list.tsx`.
- Tools off after send: thread owner resets tools in `useComposerTools`; Area C draws them in `composer-area.tsx`.
- Continue keeps the answer's tools: `resolveContinueTurnTools` already receives the stopped answer.

## Tests

The pull request changes 12 source files and no test file. No assertion was weakened.

## PR 493 Continue-failure lines on this head

PR 493 is still open. Its current head is `a8d8bce67c277df9bc904b700237b0ddceb50410`. On this PR 494 head, the lines that change currently live here:

- Continue merge status and `error: undefined`: `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 1448-1468.
- Post-Continue refetch guard: the same file, line 1475, `if (continueTargetId && !isTemporary && activeConversationId)`.
- `handleContinue` early return: the same file, lines 2463-2464, `if (isStreaming) return;`.
- `canContinue`: `/agent/repos/agent/web/src/components/chat/conversation-area.tsx` lines 178-182.
- `onErrorRetry`: the same file, lines 197-201.

PR 493 also edits `assistant-message.tsx`, which this split did not move.

## Could not verify

- CI on this head. The assignment said not to wait for CI.
- The author's exact stream-render medians of 42 and 40. This review used a different counter and found overlapping ranges around 55 and 56.
- `persistence.spec.ts` and `account-data.spec.ts` on this head.
- Pixel comparison of every screen. Behaviour checks used Playwright and targeted browser flows, not a full visual sweep.
- Production deploy, iOS Safari, and screen-reader output.

## Checks run

- Compared moved blocks with `main` at `4b4df51`, not only the pull request diff.
- `pnpm build` and `pnpm check:bundle` on this head and on a fresh `main` worktree.
- Targeted Playwright on this head, plus 320px flake reruns on this head and on `main`.
- Webpack browser checks for streaming render counts, Stop, Continue, bootstrap error, and delete-account Cancel.

---

# Follow-up review at `31e547d`

Verdict: **accept**

Head: `31e547ddb23eced328976c36360816ea428dde25` (`cursor/split-chat-thread-a332`)
Main used for Cancel, Escape, and overlay: `1112f3c4055506853175f945cb39dffef04e8e59`
PR 493 used for Continue: `1da099fe754efe9745b50f054f6b04754e37156e`
Pull request: https://github.com/zhuocun/agent/pull/494

This follow-up checks only two things. The restored delete-account Cancel path must match current `main`. Every Continue change from PR 493 must still behave the same after the split, with none lost or duplicated. No code was changed. No GitHub comment was posted. CI was not waited on.

## Must change

None.

## Delete-account Cancel, Escape, and overlay

On current `main`, Cancel only sets `pendingDeleteAccount` to false (`/tmp/agent-main/web/src/components/chat/chat-thread.tsx` lines 5533-5536). The dialog `onOpenChange` handler still clears `deleteConfirmText` when the dialog reports a close (`/tmp/agent-main/web/src/components/chat/chat-thread.tsx` lines 5500-5503).

On this head, Cancel calls `onCancel` (`/agent/repos/agent/web/src/components/chat/settings-account-area.tsx` lines 83-87). The parent `onCancel` only sets `pendingDeleteAccount` to false (`/agent/repos/agent/web/src/components/chat/chat-thread.tsx` line 5228). The parent `onOpenChange` still clears the typed confirmation (`/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 5224-5227). Escape and overlay close still go through `onOpenChange`.

Browser check, fake provider, webpack dev, direct API origin. Each tree typed `KEEPME`, closed the dialog, then opened Delete account again:

| Close path | `main` `1112f3c` | PR 494 `31e547d` |
| --- | --- | --- |
| Cancel | `KEEPME` | `KEEPME` |
| Escape | empty | empty |
| Overlay | empty | empty |

The new Playwright test `cancelling delete account keeps the typed confirmation` passed on this head.

## PR 493 Continue changes after the split

PR 493 against `main` `1112f3c` changes five files: `api/app/providers/fake.py`, `api/tests/test_continue_in_place.py`, `web/src/components/chat/assistant-message.tsx`, `web/src/components/chat/chat-thread.tsx`, and `web/tests/e2e/continue-failures.spec.ts`.

On this head, `fake.py`, `test_continue_in_place.py`, `continue-failures.spec.ts`, and `assistant-message.tsx` match PR 493 byte for byte.

The four Continue edits that lived in `chat-thread.tsx` on PR 493 now sit as follows. Each appears once.

- Continue merge keeps the error on failure: `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 1449-1468. Same body as PR 493 lines 1472-1491.
- Post-Continue refetch skips a failed Continue: the same file, lines 1476-1481. Same guard as PR 493 lines 1499-1504.
- `handleContinue` returns in a temporary chat: the same file, line 2470. Same guard as PR 493.
- Continue stays hidden in a temporary chat: `/agent/repos/agent/web/src/components/chat/conversation-area.tsx` lines 178-183. PR 493 had this on `chat-thread.tsx` lines 5016-5021. `ChatThread` still passes `handleContinue` as `onContinue` (`/agent/repos/agent/web/src/components/chat/chat-thread.tsx` line 4932).
- Retry on a stopped answer calls Continue: `conversation-area.tsx` lines 198-203. PR 493 had this on `chat-thread.tsx` lines 5041-5046. The split file calls `onContinue()`, which is `handleContinue`.
- A stopped answer with an error shows the error footer: `assistant-message.tsx` lines 295-297 and 531. Same as PR 493.

`chat-thread.tsx` no longer holds `canContinue` or the stopped-answer Retry branch. Those two edits live only in `conversation-area.tsx`.

The author's line list at the end of `internal/split-chat-thread-size-fix-local.md` matches these lines.

Playwright on this head: `continue-failures.spec.ts` (8 tests) and the Cancel test above. 9 passed.

## Could not verify

- CI on this head. The assignment said not to wait for CI.
- The same Continue-failure suite on the PR 493 tree itself. This follow-up compared 493 source with the split files, then ran the 493 suite on this head.
- First-load JS, stream-render counts, and the rest of the first-review scope. This follow-up did not remeasure them.
