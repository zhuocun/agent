---
cursor:
  subagentId: "bc-4f0d81b7-c45c-5ea3-90b6-730dd7c524a3"
---

# Continue in place

PR: https://github.com/zhuocun/agent/pull/483
Branch: `cursor/continue-in-place-24a3`
Head: `52bc0da624d34e1c8ee6f8c4e6967994a8589e75`
Base: `661ef77` (`origin/main` after PR 481)

## Decision

No database migration and no new secret. The stopped assistant row already stores `parts`, `status`, `attribution`, `cost_usd`, and `server_state`. Continue attempt ids live in `server_state.continueInPlace`.

## Design

The web app sends `continueTurn: true` and `continueInPlace: true`. The API grows the stopped assistant row. The live stream still carries only the new tokens. Persistence joins those tokens onto the same row, so reload, share, export, and search see one answer.

`continueInPlace` defaults to false. A web client from before the deploy still gets the two-message Continue. The new web client also handles an older API: if the terminal id is a different persisted message, it appends; if Stop left a local id, it merges and adopts the server id, then refetches.

A failed, stopped, or disconnected continuation stays `stopped`, keeps the original text plus any new tokens, and allows Continue again. An empty failure restores the original snapshot.

Each provider call is priced once at its own start. The message stores the summed cost. Replaying the same attempt id does not charge again. One active stream per conversation rejects a second Continue from another tab. The composer ignores Continue while a turn is streaming.

Temporary chats still reject Continue with `INVALID_INPUT`. Those chats have no persisted history to grow.

## Local evidence

- API: ruff clean, mypy clean, pytest with provider keys unset: 1651 passed, 3 skipped, 1 xfailed.
- On `main` `661ef77`, `test_continue_in_place_grows_the_same_assistant_row`, `test_failed_continue_in_place_keeps_original_and_allows_retry`, and `test_continue_in_place_replay_does_not_charge_twice` failed. Grow and replay failed because the terminal message id was a new assistant. The failed-continue test failed with `assert 2 == 1`.
- The updated Playwright Continue spec failed on `main` with `Expected: 1` / `Received: 2` assistant messages. On this branch it passed.
- Web lint and build passed.
- `pnpm test:e2e`: 406 passed. Three citation touch-target tests failed locally with the same widths on this branch and on `main`: `23.6875` vs `24`, `41.6875` vs `44`, `43.765625` vs `44`. GitHub `web-e2e` on `main` is green.
- Coverage floors passed: statements 78.11, lines 81.75, functions 79.17, branches 68.96. The coverage Playwright run had the same three local citation failures.

## Not checked

- GitHub CI for PR 483 was still queued when this report was written.
- Two-tab Continue was not exercised in a browser. The API already allows one active stream per conversation.
- Production was not deployed. The assignment said not to merge.
