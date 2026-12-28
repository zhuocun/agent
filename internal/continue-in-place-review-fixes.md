---
cursor:
  subagentId: "bc-4f0d81b7-c45c-5ea3-90b6-730dd7c524a3"
---

# Continue-in-place review fixes

PR: https://github.com/zhuocun/agent/pull/483
Branch: `cursor/continue-in-place-24a3`
Head: `1e3f098903a8d85da7502faa1c154f8fe1a64b35`
Previous head: `52bc0da624d34e1c8ee6f8c4e6967994a8589e75`
Base: `661ef77` (`origin/main`; merge was already up to date)
Do not merge.

## Rulings

F1–F6 accepted. F7 declined: a branch made mid-continuation still copies the saved answer.

## Fixes

- F1: An empty continuation skips the empty-reply fallback, restores the original parts, and keeps `stopped`. Billed tokens still add to the message total and usage once. A continuation that billed nothing keeps the original receipt.
- F2: Original source ids stay. Each new URL gets the next free number. Continuation `[n]` markers rewrite to those numbers, including after a split chunk. Original text, code, and links stay unchanged. Server and web merges share the same cases.
- F3: Same rates sum tokens and keep those rates. Different rates store each call in additive `callBreakdowns`. Tokens, rates, and totals agree. No migration.
- F4: Web merge skips tagged worker parts, matching the server. Worker text stays in tagged parts.
- F5: GET conversation joins the owner's vote. Share pages still omit votes. A thumb survives reload.
- F6: Run summaries collapse to one whose `subtotalUsd` equals the message total.

## Tests that failed on 52bc0da and pass now

- `api/tests/test_continue_in_place_review.py` — 8 tests, all failed on `52bc0da`, all passed after the fix.
- `api/tests/test_continue_in_place_merge.py::test_shared_merge_cases_match_the_web_helper` — failed on `52bc0da` (`See continuation [1].` instead of `[4].`).
- `web/tests/e2e/continue-in-place-merge.spec.ts` — 6 failed on `52bc0da`, 7 passed after the fix.
- `web/tests/e2e/chat-message-actions.spec.ts` `a thumb survives a normal reload` — passed after the GET vote join.

## Checks

- API: ruff, mypy, pytest with provider keys unset — 1660 passed, 3 skipped, 1 xfailed.
- Web: `pnpm lint` and `pnpm build` passed.
- E2E: 413 passed. Three local citation touch-target failures with the same widths as earlier local `main` (`23.6875`/`24`, `41.6875`/`44`, `43.765625`/`44`). One bootstrap settings flake passed on rerun.
- Coverage floors passed: statements 77.57 / lines 81.08 / functions 79.32 / branches 68.51.

## CI

Head `1e3f098`: `changes` queued at 22:41 SGT. Required `api`, `web-e2e`, and `web-coverage` had not reported yet.

## Could not check

- Two-tab Continue in a browser.
- Real DeepSeek or Tavily search Continue.
- A real provider pausing for tool approval during Continue.
- Production.
- GitHub `web-e2e` / `web-coverage` on this head, still pending at report time.
