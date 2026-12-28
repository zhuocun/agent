---
cursor:
  subagentId: "bc-4eb0a81e-44f3-5e1b-a967-5d103cd73a8c"
---

# PR 478 correctness review

**Verdict: revise**

Head `6aed327a91cc0150eee02ae783e75e353da74a3d` of [PR 478](https://github.com/zhuocun/agent/pull/478) persists failed answers, counts usage like Stop, and restores the envelope on a normal private GET. Three defects remain. Confidence is high on those three because each was reproduced with a focused test on this head.

## Issues

### F1. Branch private GET drops the failed-turn envelope

- Location: `/agent/repos/agent/api/app/db/repositories/conversations.py:524-535` copies `status`, `parts`, and `attribution`, and does not copy `server_state`. Private GET at `/agent/repos/agent/api/app/db/repositories/conversations.py:590-593` projects `error` only when `server_state` holds the envelope.
- Contract: review brief check 4, private reads restore the error envelope. The approved plan says a private GET restores `code`, `title`, `body`, and `retryAfterMs`.
- Reproduction: `FORCE_RATE_LIMIT` on a stored chat, then `POST /api/conversations/{id}/branch` through the failed assistant, then `GET` the branch. Source GET returned `error.code=RATE_LIMITED`. Branch GET returned `status=error` and `error=None`. After reload, `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:338-341` hydrates the envelope only when `message.error` is present, so the branched bubble falls back to "Message couldn't finish" and loses `retryAfterMs`.
- Fix: in `branch_for_user`, copy only the stored `errorEnvelope` onto the new row when `status=="error"`. Do not copy the rest of `server_state`, because that blob can hold HITL continuation data. Add a test that branches a failed turn and asserts the branch GET restores `code` and `retryAfterMs`.

### F2. Account export includes the private error envelope

- Location: `/agent/repos/agent/api/app/routes/account_data.py:140-145` builds the export with `get_for_user`. `/agent/repos/agent/api/app/schemas/account.py:182` reuses `Conversation`, whose messages are `ChatMessage`. `/agent/repos/agent/api/app/schemas/message.py:323-325` now carries `error` on that private shape.
- Contract: review brief check 4, exported output reveals no error details, internal messages, or keys. The plan says failed rows enter the export JSON and does not require the envelope there. Share already omits the envelope.
- Reproduction: `FORCE_RATE_LIMIT`, then `GET /api/account/export`. The JSON contained `"code":"RATE_LIMITED"`, `"title":"Rate limited"`, the rate-limit body, and `"retryAfterMs":4200`.
- Fix: when building `AccountExport`, strip `ChatMessage.error` from every exported message and keep `status=error` plus the partial parts. Add a test that the export JSON contains the failed partial and does not contain `RATE_LIMITED` or `retryAfterMs`.

### F3. Retry after a first-turn failure leaves the title as "New chat"

- Location: `/agent/repos/agent/api/app/streaming/handler.py:3313-3315` fires title autogen only when `is_initial` is true. `/agent/repos/agent/api/app/routes/conversations.py:2630-2635` sets `is_initial` false for regenerate. `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2494-2510` makes Retry after reload a regenerate. `/agent/repos/agent/api/app/db/repositories/messages.py:540-557` ignores error rows in the assistant count, which helps a later new send and does not help Retry.
- Contract: the approved plan test list says that after a first-turn failure, a later successful completion still autogens the title. Retry is the recovery control on the failed bubble.
- Reproduction: first turn `FORCE_ERROR`, rewrite the stored user text so the retry can succeed, then `regenerate: true`. The retry ended `terminal`. After 2 seconds the title was still `New chat`. A separate probe that sent a new user message after the failed first turn did autogen the title. After Retry succeeds, a later new send sees a `done` assistant, so the title stays `New chat`.
- Fix: on a successful `done` persist, autogen the title when `count_assistant_messages == 0` and the trailing replaced row was `status=error`, including regenerate. Keep the current `is_initial` guard for regenerate of a previously successful first answer, so a user rename is not overwritten. Add a test for first-turn failure, then successful Retry, then a title other than `New chat`.

## What held

- Provider error after the first token (`FORCE_ERROR`, `FORCE_RATE_LIMIT`) stores one `status=error` row with partial parts. Pre-token `FORCE_FALLBACK_RETRY` with no fallback also stores one error row. The live stream still ends with the original `error` frame.
- Failed usage uses `costConfidence=estimate` and increments the rollup once. Replay of the same `clientMessageId` does not increment again. Two concurrent posts with the same id left one user row, one error assistant, and `used==1`.
- Regenerate after a failed turn left one user message and one assistant. Continue after Stop still keeps the stopped row. Empty error rows stay out of later history.
- Persist failure still returned the original `RATE_LIMITED` envelope with `retryAfterMs=4200`.
- Temporary `FORCE_ERROR` stored no conversation, message, or usage rollup.
- Public share returns the partial and `status=error` with no envelope. Search can find the partial and does not return `PROVIDER_UPSTREAM`. Markdown and HTML copy skip `status=error` rows.
- Setup `AppError` still writes no assistant row. That path is a request conflict, not a generated answer.
- CI on this head: `api` 1592 passed, 3 skipped, 1 xfailed. `web-e2e` 289 passed, including reload of a failed turn with Retry still enabled. `web-coverage` succeeded, including the coverage floor. Completed at 15:10, 15:18, and 15:35 SGT.

## Unchecked

- Live Postgres. Tests and CI used SQLite. `server_state` already uses `JsonVariant` (`JSONB` on Postgres).
- Client disconnect at runtime. The existing stream tests mark that path xfail because the test client cannot surface a mid-stream disconnect. The handler still persists disconnect as `stopped`.
- Agentic mid-run throw at runtime. The error persist path builds parts from the same accumulator Stop uses.
- A dedicated provider timeout injection. Run wall-clock trips still finish as `done` with a labeled partial, per the plan.
- A browser click of Retry after reload. The e2e test asserts Retry is enabled after reload and does not click it.
- SIGKILL / OOM. The plan leaves that path with no assistant row.

## Workspace

The review checkout stayed at `6aed327a91cc0150eee02ae783e75e353da74a3d`. Temporary probe tests were deleted. No product files were edited.
