---
cursor:
  subagentId: "bc-25b935c0-3dcb-5c9f-adfc-a8a4faeeaf77"
---

# Review: pull request 510, ungrounded line only after a search ran

**Verdict: accept.**

Reviewed commit `626e09afda1a47f9cbdfa7aa7f694251894a4ce4` (`Keep searched unset when Continue merges an older answer`) against pull request 507 head `643590e0b592f7fb0f9c47c2d306d6e2cf73f640`. This later round reviews only the change since `390fae7a8e68fafbaaa0bede2b180191a9d51da0`, and it checks the earlier F1 fix. Review only. No product edits, GitHub comments, merge, or production contact.

F1 is fixed. Continue now leaves `searched` unset when an older sources part has no value, so the new UI can still fall back to the saved search step. GitHub required checks `api`, `web-e2e`, and `web-coverage` succeeded on `626e09a`.

## Earlier finding

### F1. Continue stores `searched: false` on an older answer that did search

Status: fixed on `626e09a`.

The earlier trigger was a stopped answer with empty items, `requested: true`, no `searched` field, and a `web_search` tool step. Continue then wrote `searched: false`, and the new UI hid "Answered without live sources".

The new merge writes `true` when any stored sources part stored `true`. It writes `false` only when every stored sources part stored `false` and none is missing the field. Otherwise it leaves the field unset. The same rule is in `api/app/messages/continue_in_place.py:144-170` and `:326-336`, and in `web/src/lib/continue-in-place.ts:108-151` and `:231-235`. Continue persist uses `merge_continue_parts`. `api/app/streaming/handler.py:2546-2550`.

A local merge on `626e09a` of the earlier F1 parts left `searched` absent. Both sides storing `false` still wrote `false`. A stored `true` stayed `true` when the other side was missing or `false`. Two missing fields stayed unset.

`tests/test_continue_in_place_merge.py` covers the older-answer case and the both-false case. The Playwright case `continue leaves searched unset on an older answer that still has a search step` passed, and it asserts that `shouldShowUngroundedMarker` still shows the line.

## What changed since `390fae7`

Four files: the two Continue merge helpers and their tests. No other product file changed.

## Checked, no finding

- A live new-UI turn hides the line when search was on and the model never called the tool. That rule was already on `390fae7` and is unchanged.
- A live new-UI turn shows the line when a search failed and returned no sources. Reload still shows the line. Unchanged.
- Old clients still receive the empty `requested` sources frame. Unchanged.
- Flag-off and the share view still use `requested` alone. Unchanged.
- Each Compare column still keeps its own `searched` state. Unchanged.

## Checks

- `cd api && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest tests/test_continue_in_place_merge.py tests/test_citations.py` on `626e09a`: 13 passed.
- `cd web && pnpm exec playwright test tests/e2e/continue-in-place-merge.spec.ts -g "older answer" --workers=1` on `626e09a`: 1 passed.
- GitHub checks for `626e09a`: `api`, `web-e2e`, and `web-coverage` completed success. `deploy-api` skipped on the pull request.

## Not covered

- A browser Continue of a stored older answer through the chat thread. The merge helpers, the persist call, and the UI rule were checked directly.
- Live production.

Workspace: the checkout moved from `390fae7` to `626e09a` for this review. No product files were edited.
