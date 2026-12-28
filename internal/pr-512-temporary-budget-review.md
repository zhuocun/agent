---
cursor:
  subagentId: "bc-9fe91220-312f-5797-9dec-acdbfa468fd1"
---

# Review: PR 512 temporary and Compare monthly budget

**Verdict: accept**

PR https://github.com/zhuocun/agent/pull/512 at `3c418dd338dcf8c1027eab3e9bf7a4c0effdf896` against `main` `8033487e129f23445b57e9329b372c624b260f8a`. Review only. No product edits, GitHub comments, merge, push, or production contact.

Owner decision: temporary chats and model Compare count toward the monthly budget, and the server stores only usage and cost. Before this change those turns skipped the budget check and the usage record.

The merge-base is current `main`. The diff is 6 files, +851/−20.

## Blockers

None.

## Required checks

- Monthly gate: temporary sends, including guests, now call the same `has_platform_allowance` check saved chats use. BYOK stays exempt. Compare columns send `isTemporary: true`, so both sides hit that gate.
- Usage record: a finished, stopped, failed, or paused temporary turn adds one rollup increment. A later ordinary temporary send is a new billed generation. Review probes confirmed regenerate, edit, continue, and tool approval still return 400 on a temporary chat, and a follow-up send bills a second time.
- Concurrent Compare: the rollup upsert adds `used` and `cost_usd` in one statement. The shipped concurrent test passed. Two sides neither lose nor double count.
- Concurrent overshoot: ordinary temporary turns and ordinary saved turns use the same post-paid check. A turn may start while any allowance remains, and that turn's own cost is not capped. In a review probe, two concurrent temporary turns and two concurrent saved turns each overshot by the same amount: remainder half of one turn, then both turns ran, and the ledger ended one and a half turns past the cap. Saved Deep Research also reserves a hold. Temporary Deep Research does not, because reservation requires a saved chat. A signed-in temporary Deep Research probe paused for plan approval, recorded usage, and left no reservation row.
- Content: temporary create stores no conversation row. Temporary send stores no message. Tests assert the prompt is absent from the chat list, search, and export. Turn logs carry cost and token counts, with `conversation_id` null. A review probe found the prompt absent from analytics rows and the rollup.
- BYOK: a temporary turn on the caller's key skips the monthly gate, increments `used`, and adds nothing to platform `cost_usd`. That matches saved BYOK turns.
- Over budget: the server returns the existing `PLATFORM_BUDGET_EXCEEDED` envelope. E2E showed the existing copy in temporary chat and in Compare, with send disabled.
- Per-conversation cap: `get_conversation_cost` sums surviving assistant `message.cost_usd`. Temporary chats persist no messages, so that sum is always 0. Enforcing the cap would need a stored cost ledger beyond the monthly usage row. The author's reason holds.
- Tests without the change: restoring the three product files to `main` made all 13 tests in `tests/test_temporary_budget.py` fail, plus `test_temporary_chat_increments_usage_without_persisting`. Recording tests failed with `assert None is not None`. Gate tests failed with `assert 200 == 429`. After restore, the PR tests passed again.

## Backend review

Verdict: Mergeable
Scope: PR 512 at `3c418dd` vs `main` `8033487`; temporary send gate, usage rollup, BYOK, per-conversation cap, list/search/export, pause and resume rejection; not covered: live DeepSeek / OpenAI / Anthropic (tests use the fake provider)

Findings
None.

Stories: no story set given
Pre-existing (not this change's findings): temporary chats already reject regenerate, edit, continue, and tool approval. A tool or Deep Research pause on a temporary chat still cannot be approved. The composer can still send a new ordinary temporary message.
Checked, no finding: monthly gate on every temporary send, including guests and both Compare sides; one usage increment per temporary terminal; concurrent rollup upsert; BYOK exemption and zero platform cost; no conversation or message persistence; list, search, and export stay empty; per-conversation cap still reads stored messages
Not applicable / Not checked: live third-party providers
Candidates: 7 checked — 0 confirmed, 0 uncertain, 7 not substantiated
Checks run: `uv run ruff check` on the changed API files passed; `uv run mypy app` passed; `env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest -q` → 1708 passed, 3 skipped, 1 xfailed; mutation of the three product files to `main` → 14 failed as quoted above; review probes for rejected modes, pause, concurrent overshoot, and temporary Deep Research reservation
Workspace: review worktree `/tmp/review-512` at `3c418dd`; local `/agent/repos/agent` left on `main`
Pending gates: none. GitHub `api`, `web-e2e`, and `web-coverage` succeeded on this head. `deploy-api` skipped on the pull request.

## Frontend review

Scope: over-budget copy in temporary chat and Compare; usage refresh after a turn; revision `3c418dd`
Findings: no confirmed defects in reviewed scope
Stories: none given
Pre-existing: none confirmed
Test gaps / suggestions: Compare columns do not refresh bootstrap usage after a turn. Temporary chat refreshes usage only after `done`. If a Compare turn itself spends the last allowance, the composer block can lag until the next bootstrap refresh. The server still refuses the next send. The shipped e2e spends a saved chat first, which does refresh usage, then opens temporary chat and Compare.
Skipped / unavailable: browser pass of a Compare turn that itself crosses the limit
Checks: `pnpm exec playwright test tests/e2e/temporary-budget.spec.ts tests/e2e/compare.spec.ts tests/e2e/usage-limit-notice.spec.ts` → 11 passed
Workspace: unchanged product files; pending checks: none

## Test gaps (not defects)

- Shipped tests do not cover a temporary tool pause, a temporary Deep Research pause, or a follow-up send after a rejected approval.
- The fake search turn records the same token cost as a plain turn. The shipped search test checks that the rollup equals the terminal cost after a search turn. It does not show a separate search surcharge.
- Stopped and failed temporary tests assert that usage was recorded. They do not assert the exact cost.
