---
cursor:
  subagentId: "bc-b5863b2c-fc41-5e50-80ae-36ce53c6f34b"
---

# Pull request 510: Continue leaves `searched` unset on an older answer

This note records the Continue merge fix after the review of `390fae7a`. The reviewer report is `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/pr-510-live-sources-review.md`. That file was not overwritten.

## Blocker

Continue rewrote an older sources part with no `searched` field to `searched: false`. The new UI then hid "Answered without live sources" even when the answer still had a `web_search` step.

## Fix

Head is now `626e09afda1a47f9cbdfa7aa7f694251894a4ce4` (`Keep searched unset when Continue merges an older answer`).

- Write `true` when any stored sources part stored `true`.
- Write `false` only when every stored sources part stored `false` and none is missing the field.
- Leave the field unset otherwise, so the new UI can fall back to the saved search step.

The same rule is in `api/app/messages/continue_in_place.py` and `web/src/lib/continue-in-place.ts`.

## Tests

- `api/tests/test_continue_in_place_merge.py`: older answer with a `web_search` step and no `searched` field stays unset after Continue. Both sides storing `false` still write `false`.
- `web/tests/e2e/continue-in-place-merge.spec.ts`: the same older-answer merge leaves `searched` unset, and `shouldShowUngroundedMarker` still shows the line.

Local results on `626e09a`:

- `cd api && uv run ruff check . && uv run mypy app/messages/continue_in_place.py && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest -q tests/test_continue_in_place_merge.py tests/test_continue_in_place.py tests/test_citations.py` — 21 passed
- `cd web && pnpm lint && pnpm exec playwright test tests/e2e/continue-in-place-merge.spec.ts` — 30 passed

GitHub required checks for `626e09a` had not finished when this note was written.

## Pull request 507

Accepted commit `8c0ea7d3`. Current head `643590e0`. This branch was not pushed again.

The move from `8c0ea7d3` to `643590e0` is a rebase onto `80334879` (pull request 506, guest Deep Research). Range-diff shows four of the five 507 commits equivalent. The remaining commit kept both the 507 search behaviour and the 506 guest Deep Research gates in `chat-thread.tsx` and `composer-area.tsx`. The extra files in `8c0ea7d3..643590e0` are the 506 files, plus those two conflict files and the 506 sign-in lines in `web/tests/e2e/agentic.spec.ts`. No new 507 feature work landed.

## Pull request 508

Accepted code was `c911569d`. After the design check, 508 is rebased onto 510 `626e09a`. Head is `7154b62d9b7f39d6c3264570aca00eaa39704480`.

Design check against build-spec section 15:

- Try Again on one side reuses the search setting that question was sent with.
- The globe writes the opened chat's choice. The answers on screen stay. The next question uses the new setting.
- Each side sends `webSearch` only when the question asked for search and that side's `supportsWebSearch` is true. The chat's selected model does not gate Compare.
- Each column reports `off`, `unsupported`, `failed`, or `requested`.

Local Playwright: `compare-web-search.spec.ts` — 8 passed.

508 still merges after 507, 510, and the separate temporary-chat budget pull request from `bc-58bc5c54`.
