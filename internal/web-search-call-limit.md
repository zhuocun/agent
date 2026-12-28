---
cursor:
  subagentId: "bc-fbc7157b-c82e-5e71-a224-da533ca6b3da"
---

# Paid web-search cap: 12 per answer

Branch `cursor/web-search-call-limit-b3da`. Rebased head `703eb8386d2e8a6e6ef0ca6aeab4290249b93e76` onto main `960105a`. Previous heads: `5dd596a7343c756198c666f3cc67ba7132ccfc49`, `5b61d6fea02535bb33e52c3d416e2acdf867faf4`. PR https://github.com/zhuocun/agent/pull/513 merged by zhuocun at 2026-12-27 16:17 SGT. Merge commit `616a60cc2bdc0f965e8aa870d588d907ab423e05`. No migration. No new secret.

## Continue choice

Continue starts a new count of 12. The owner accepted that.

Continue is a new billed provider stream. Continue in place adds that stream's token cost onto the same assistant row (`added_cost_usd`) and records only the continuation's new cost on the usage rollup. Regenerating already starts a new count. Each Compare side is its own stream, so each side gets its own 12.

## Follow-up

One count now covers every provider call of the same answer, including a registry-tool round and a tool-approval resume.

Resume is a new HTTP request. The paused assistant row already stores `web_search` tool results in `Message.parts`. The resume path counts those paid results and starts from that used count. Empty queries and `Search limit reached.` results do not count. Backend failures do count. No migration.

Deep Research streams get an unlimited budget, so they keep only their own worker, round, and spend limits.

Agentic single mode can search. It uses the same shared 12 for the answer.

Direct `stream()` calls that omit a budget still cap at 12 per stream. That keeps Continue, regenerate, and Compare as a new count.

## Rebase onto main after #507 and #512

Rebase onto `960105a` completed with no conflicts. The only overlapping file was `api/app/streaming/handler.py`. The rebased handler kept #512's temporary usage writes and only added the search-count wiring. No product change beyond the rebase.

Temporary chats cannot resume a tool approval, so the in-memory count covers one temporary answer. A probe on the rebased head sent 8 searches, a registry tool, then 8 more searches on a temporary chat. It ran 12 searches.

Compare sides are separate temporary POSTs. A probe ran two concurrent sides that each asked for 14 searches. Each side ran 12, 24 in total.

## Other routes

- Anthropic hosted search already sets `max_uses: 3` on `web_search_20250305`. Left unchanged.
- Fake provider used by Playwright does not run the OpenAI-compatible loop, so the cap does not apply there.
- `TOOL_MAX_CALLS_PER_ROUND` still does not apply to provider-internal `web_search`.

## Tests

On `5b61d6fe`, the new handler tests failed:

- Tool rounds: 16 searches (`Left contains 4 more items, first extra item: 'b4'`).
- Resume: 15 searches (`Left contains 3 more items, first extra item: 'r2'`).
- Agentic single: 16 searches (`Left contains 4 more items, first extra item: 'b4'`).
- Deep Research worker: 12 of 13 searches (`Right contains one more item: 'w12'`).

On main `8033487`, the Deep Research worker test passed and ran all 13 searches.

API checks on rebased head `703eb83`: ruff, mypy, and pytest `1733 passed, 4 skipped, 1 xfailed`. CI on `703eb83`: `api`, `web-e2e`, and `web-coverage` succeeded. `deploy-api` skipped on the pull request.
