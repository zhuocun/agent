---
cursor:
  subagentId: "bc-9fe91220-312f-5797-9dec-acdbfa468fd1"
---

# Review: PR 513 paid web-search cap

**Verdict: accept**

PR https://github.com/zhuocun/agent/pull/513 at `5dd596a7343c756198c666f3cc67ba7132ccfc49` against merge base `8033487e129f23445b57e9329b372c624b260f8a`. Review only. No product edits, GitHub comments, merge, push, or production contact.

Owner decision: at most 12 paid web searches per message. Each Compare side is counted separately. Continue and Regenerate start a new 12. That choice is accepted.

During this review the pull request head moved to `703eb8386d2e8a6e6ef0ca6aeab4290249b93e76` after a rebase onto `960105a`. This report covers only `5dd596a`. The new head needs its own review if the rebase changed the patch.

The reviewed diff is 15 files, +1374/−8. No migration. No new secret.

## Blockers

None.

## Required checks

- Ordinary paths: one answer shares one count of 12 across several calls in one round, later provider rounds, registry-tool rounds, and a tool-approval resume. Agentic single mode uses the same count. A review probe sent 14 searches on a temporary chat and on each of two Compare sides. Each stream ran 12 searches. Guests never reach the search backend, so a guest temporary send ran 0 searches.
- Resume count: the server rebuilds the count from the paused assistant `Message.parts`. Empty queries and `Search limit reached.` results do not count. Failed backend calls do count. A probe paused after 10 failed searches, then resumed with client fields `searchCallsUsed: 0`, `paidSearchCalls: 0`, and `parts: []`. The resume ran 2 more searches, for 12 total. The client cannot lower the stored count.
- At the limit: every tool call gets a result. Leftover calls get `Search limit reached.` and never call the search backend. The answer finishes `done`. A 12-search turn and a 14-request turn both returned 36 sources from the 12 paid queries. The refused queries were absent from the sources. Both turns added the same usage cost.
- Empty queries: empty and whitespace queries do not count, including after the limit is already reached.
- Deep Research: those streams get an unlimited budget. The worker test ran 13 searches on `5dd596a`. The same Deep Research test also passed on merge base `8033487` and ran those 13 searches. With an unlimited budget, a non-empty query still calls the search backend, and the tool payload stays `{"results": ...}` as on the merge base.
- Continue and Regenerate: a probe ran 12 searches, then Continue ran 12 more, then Regenerate ran 12 more. Each of those streams started a new count. This matches the accepted choice.
- Setting: `SEARCH_MAX_CALLS_PER_MESSAGE` defaults to 12. Missing env keeps 12. `0`, `-3`, `abc`, empty, and `12.5` fail settings validation. `true` is accepted as 1, which still caps. No Alembic revision and no new Fly secret.
- Tests without the change: restoring every product file to the merge base made collection fail with `ModuleNotFoundError: No module named 'app.search.call_budget'`. Restoring only the OpenAI search loop to the merge base made 15 of 19 tests fail. The one-round test failed with `Left contains 2 more items, first extra item: 'q12'`. The last-loop test failed with `assert 16 == 12`. On the merge base itself, the Deep Research worker test passed and the one-round cap test failed with the same `q12` extra item.

## Backend review

Verdict: Mergeable
Scope: PR 513 at `5dd596a` vs merge base `8033487`; OpenAI-compatible search loop, shared answer budget, resume seed from stored parts, Deep Research exemption, setting, handler wiring; not covered: live Tavily / DeepSeek / OpenAI / Anthropic (tests use mocked completions and the fake search backend). The later rebase head `703eb83` is outside this review.

Findings
None.

Stories: no story set given
Pre-existing (not this change's findings): guests cannot search. Anthropic hosted search already sets `max_uses: 3`. The Playwright fake provider does not run the OpenAI-compatible search loop. On merge base `8033487`, temporary chats still skip usage recording; that is outside this patch.
Checked, no finding: cap on one round, later rounds, registry-tool rounds, resume, agentic single, temporary chat, and each Compare side; resume count from stored parts, including failed searches; client cannot lower the count; leftover calls answered without a backend search; sources and recorded turn cost at the limit; empty queries; Deep Research still runs 13 worker searches; Continue and Regenerate start a new 12; default 12 and rejected bad values; no migration
Not applicable / Not checked: live third-party search and model providers; the rebased head `703eb83`
Candidates: 8 checked — 0 confirmed, 0 uncertain, 8 not substantiated
Checks run: `uv run ruff check .` passed; `uv run mypy app` passed; `env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest -q` → 1714 passed, 3 skipped, 1 xfailed; search-limit files 19 passed; review probes 5 passed; merge-base Deep Research worker test passed; mutation of product files and of the OpenAI loop failed as quoted above; settings probe rejected 0, negative, text, empty, and fractional values
Workspace: review worktree `/tmp/review-513` restored to `5dd596a`; merge-base worktree `/tmp/review-513-base` cleaned of copied probe files; local `/agent/repos/agent` left on `main`
Pending gates: GitHub required checks on `5dd596a` were cancelled after the rebase. Local API checks on `5dd596a` passed. CI on the new head is a separate gate.

## Frontend review

Scope: PR 513 at `5dd596a`; no `web/` files in the diff
Findings: no confirmed defects in reviewed scope
Stories: none given
Pre-existing: none confirmed
Test gaps / suggestions: the fake provider used by Playwright ignores the new budget, so the browser suite does not exercise the 12-call cap
Skipped / unavailable: no frontend change to review
Checks: reading only
Workspace: unchanged; pending checks: none for this frontend scope

## Test gaps (not defects)

- Shipped tests do not drive temporary chat, Compare, sources, recorded cost, failed-search resume, a client attempt to lower the count, Continue, Regenerate, or bad setting values. The review probes covered those paths on `5dd596a`.
- The shipped resume test seeds a budget in the provider unit test and drives one successful HTTP resume. It does not assert the stored-parts count after failed searches.
