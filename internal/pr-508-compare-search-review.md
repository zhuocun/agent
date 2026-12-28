---
cursor:
  subagentId: "bc-25b935c0-3dcb-5c9f-adfc-a8a4faeeaf77"
---

# Review: pull request 508, Compare search

**Verdict: accept** for the change this pull request adds on top of pull request 510.

Reviewed commit `bd4492792281c3677ada232f90c6a750b6ba9d31` (`Keep an early spring click from being dropped`) against pull request 510 head `626e09afda1a47f9cbdfa7aa7f694251894a4ce4`. The earlier accept was `c911569d`. This later round reviews what 508 now adds on that 510 base, and it checks the Compare rows in section 15 of the build spec. Review only. No product edits, GitHub comments, merge, or production contact.

GitHub required checks `api`, `web-e2e`, and `web-coverage` succeeded on `bd44927`.

## What changed since `c911569d`

The branch was rebased onto 510. The 508 commits on that base are:

- `224741c` Let Compare search in the new UI
- `7154b62` Match Compare search to the question and the opened chat
- `bd44927` Keep an early spring click from being dropped

Nine files, `+724/−37`. The new work since the earlier accept is the opened-chat choice, Try Again on one side, the per-side search flag, and the spring hook.

## Compare spec, section 15

**The setting.** With the glass flag on, Compare reads and writes the opened chat's search choice. `handleToggleSearch` no longer treats Compare as a temporary chat. `web/src/components/chat/chat-thread.tsx:4000-4026`. Playwright "pressing search in Compare changes the opened chat and waits for the next question" passed. After the press, the first answers stayed, and the next Compare question sent no search.

**When a press counts.** The same test covers this. The press does not restart the answers on screen.

**Each request sends `webSearch` on its own.** `handleCompareSend` sets the question flag from the chat choice. `compare-view.tsx:175-176` then sends `webSearch` only when that question asked for search and that side's `supportsWebSearch` is true. Playwright "each Compare side sends its own search flag and reports a distinct state" passed. Fast sent `webSearch: true`. Smart, mocked as unable to search, did not.

**Try Again on one side.** Each column stores the question's search flag and that side's sent flag. `retrySide` resends those stored values. `web/src/components/chat/compare-column.tsx:231-240`. Playwright "Compare Try Again reuses the search setting the question was sent with" passed. The question went out with search on. The test then turned search off and pressed Try Again on one column. That retry still sent `webSearch: true`. The error footer uses the same `retrySide`. `compare-column.tsx:278`.

**Flag off.** Playwright "the current UI still sends Compare without Web Search" passed. Both bodies omitted `webSearch`.

**Guest.** The client does not send search. Playwright "a guest Compare send does not search" passed. `test_guest_compare_sides_never_search` sent a temporary Compare turn and recorded no search call.

**One side fails.** `test_one_compare_search_failure_leaves_the_other_side_grounded` passed. Playwright "a failed Compare search is distinct from a side that cannot search" passed. Both columns reported `failed`.

**Ungrounded line.** Each column still passes `requireSearchRanForUngrounded` when the glass flag is on. `chat-thread.tsx:5275`. The line stays a per-side judgment from pull request 510.

Rows this commit does not draw, and that the current picker still owns:

- The visible notes "Pro can't search the web." and "Can't Search with either model."
- The struck globe when neither Compare side can search.
- Guest copy with no globe, no hint, and no sign-in. The current picker still shows the guest search row.

Those rows need the later composer screen. `composer-area.tsx:159` still ignores `composerSearch`. This review does not treat that missing screen as a defect in the send change.

## Spring hook

`useSpring` now creates the spring on the first `to` or `set`, and the mount effect reuses that spring. `web/src/lib/use-spring.ts:158-190`. A click that lands before the effect is no longer dropped.

The only `useSpring` caller is the glass gallery panel spring. `web/src/app/glass-gallery/gallery.tsx:75` and `:229`. Reduce Motion still jumps to the target. Playwright "reduce motion skips spring travel" passed.

The other new-UI motion does not use this hook. Overlay motion and glass press create a `Spring` directly. `web/src/components/ui/glass-overlay-motion.tsx:536` and `web/src/components/glass/glass.tsx:161`. The class itself did not change. Playwright `ui-glass.spec.ts` passed, 36 tests, including open, close, interrupt, Reduce Motion, and sheet drag.

## Pull request 512

A merge of `bd44927` with 512 head `3c418dd338dcf8c1027eab3e9bf7a4c0effdf896` completed with no conflict. The shared files are `api/app/schemas/preferences.py` and `api/app/streaming/handler.py`. Those files come from the 507 and 510 stack, not from 508's own nine files. The merged tree kept 512's temporary usage write. `handler.py` on that merge records temporary usage on the done path.

508's own product code does not skip the monthly budget. Compare still sends `isTemporary: true`. After 512, that path counts toward the monthly budget and the usage rollup.

One 508 test will fail after that rebase. `test_signed_in_compare_sides_each_search_and_report_cost` asserts that the usage rollup count stays 0. `api/tests/test_compare_web_search.py:137-143`. After 512, those two signed-in Compare turns write rollup rows. The module docstring still says temporary Compare turns skip the meter and the monthly gate. Update that assertion and that docstring when 508 is rebased onto 512. This is a test conflict, not a product-code conflict.

On the current 510 base, Compare still skips the meter. That is the pre-512 rule. The earlier budget probe on `c911569d` still describes that base.

## Checks

- `cd api && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest tests/test_compare_web_search.py tests/test_guest_web_search.py` on `bd44927`: 25 passed.
- `cd web && pnpm exec playwright test tests/e2e/compare-web-search.spec.ts tests/e2e/foundation-glass.spec.ts tests/e2e/thread-behaviour-glass.spec.ts --workers=1` on `bd44927`: 44 passed.
- `cd web && pnpm exec playwright test tests/e2e/ui-glass.spec.ts --workers=1` on `bd44927`: 36 passed.
- Git merge of `bd44927` and `3c418dd`: no conflict. The merged handler kept 512's temporary usage write.
- GitHub checks for `bd44927`: `api`, `web-e2e`, and `web-coverage` completed success.

## Not covered

- A browser Try Again after a question that was sent with search off.
- The later composer screen for the Compare notes and the struck globe.
- Live production.

## Workspace

Checkout stayed at `bd4492792281c3677ada232f90c6a750b6ba9d31`. A temporary merge worktree was used only to inspect 508 with 512, then removed. No product files were edited.
