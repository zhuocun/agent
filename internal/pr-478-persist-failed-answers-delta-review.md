---
cursor:
  subagentId: "bc-c2609bb1-aab4-544f-856d-83341f233757"
---

# PR 478 delta correctness review

**Verdict: pass**

Head `c774f3c08c1a49112a9a172463422fbda895e2bf` of [PR 478](https://github.com/zhuocun/agent/pull/478) fixes F1 and F3 from `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/pr-478-persist-failed-answers-review.md`. A branch of a failed turn now copies only the stored error envelope. A successful Retry after a failed first turn now autogens the title, and a title other than `New chat` stays. Confidence is high on those two fixes because the new tests failed on `6aed327a91cc0150eee02ae783e75e353da74a3d` and passed on this head, and the named Retry, branch, rename, and concurrent probes matched the brief.

## Issues

None that this delta introduced or that the brief required this head to fix.

## What held

- F1: `/agent/repos/agent/api/app/db/repositories/conversations.py:525-545` copies `server_state` only when `status=="error"`, and only after `get_error_envelope_from_server_state`. A probe that injected `hitlContinuation` onto the source row left the branch row with only `errorEnvelope`. Private GET on the branch restored `RATE_LIMITED` and `retryAfterMs=4200`. Branching through a later successful turn still restored the earlier failed-turn envelope and left the `done` row with `server_state=None`.
- F3 Retry: `/agent/repos/agent/api/app/routes/conversations.py:3397-3402` sets `retrying_failed_turn` when the trailing assistant is `status=error`. `/agent/repos/agent/api/app/streaming/handler.py:3319-3320` then autogens when that flag is true and `count_assistant_messages==0`. Two failed Retries, then a successful Retry, left a title other than `New chat`. Retry after a failed later turn kept the title from the first successful turn.
- User rename: PATCH to `Title set after the failure` survived a successful Retry. A PATCH during a slowed `_autogen_title` `complete()` call kept `User during autogen`. Removing the write guard at `/agent/repos/agent/api/app/streaming/handler.py:674-675` made both of those checks fail.
- Concurrent Retry: two regenerate posts after a rewritten first-turn failure returned `200` and `409`. One user row and one `done` assistant remained, and the title autogened.
- Ordinary successful chats: first send still autogened once. A second send made no extra `FakeProvider.complete` call. Regenerating a previously successful first answer still kept a user title. The new write guard adds no model call on that path. Retry of a failed first turn adds the same one title `complete()` call that a first successful send already makes.
- Envelope text: persist paths write the live `ErrorEnvelope`. Unknown exceptions use the canned body at `/agent/repos/agent/api/app/streaming/handler.py:2388-2394` and `:3518-3529`. OpenAI and Anthropic mappers keep raw SDK text out of `body`. Stored `FORCE_ERROR` and `FORCE_RATE_LIMIT` envelopes held no `forced provider error`, `FORCE_ERROR`, `sk-`, or `API_KEY`.
- Tests without the fix, with the new test file overlaid on `6aed327`: `test_successful_retry_after_first_turn_failure_autogens_title` failed with `assert 'New chat' != 'New chat'`. `test_branch_of_failed_turn_restores_envelope_only` failed with `TypeError: 'NoneType' object is not subscriptable`. On this head those tests passed. `test_retry_after_first_turn_failure_keeps_a_user_rename` passed on the previous head because Retry did not autogen there. It failed only after the write guard was removed on this head.
- Browser: `pnpm exec playwright test tests/e2e/persistence.spec.ts` on this head: 2 passed, including the Retry click after reload. The stored prompt still starts with `FORCE_ERROR`, so that click fails again and leaves Retry enabled.
- Combined PR against `main`: the delta adds no migration, secret, or dependency. Branch still copies `status`. Title autogen still requires a first terminal. F2 stays rejected: this review did not re-open account export.
- CI on this head: `api` succeeded at 15:47 SGT with `1596 passed, 3 skipped, 1 xfailed`. `web-e2e` and `web-coverage` were still in progress at the last poll.

## Checked, not defects

- A chat PATCHed to the title `New chat` between a failed first turn and a successful Retry became `Brief thread on your request`. `/agent/repos/agent/api/app/db/models.py:175` and `/agent/repos/agent/api/app/streaming/handler.py:674` treat that string as the unset default. The same overwrite already happens on a first successful send. Distinguishing a deliberate `New chat` needs a stored flag, which this change was not approved to add.
- Edit and resend of the first message after a first-turn failure left the title `New chat`, including after a later new send. The same sequence on `main` (`1ed9397`) also left `New chat`. `/agent/repos/agent/api/app/routes/conversations.py:2632-2637` still sets `is_initial` false for edit. The plan line "首轮失败后再成功完成时，标题仍会自动生成" is broader than Retry. This delta did not worsen the edit path.

## Unchecked

- Live Postgres.
- GitHub `web-e2e` and `web-coverage` on this head, still running when this review ended. Local persistence e2e passed.
- The new e2e Retry click on `6aed327`. That click does not depend on F1 or F3.
- Client disconnect, agentic mid-run throw, SIGKILL, and a live provider timeout, same as the first review.
- Account export contents, because F2 was rejected on purpose.

## Workspace

The review checkout ended at `c774f3c08c1a49112a9a172463422fbda895e2bf` with a clean tree. Temporary probe tests were deleted. No product files remain edited.
