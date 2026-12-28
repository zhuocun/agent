---
cursor:
  subagentId: "bc-9fe91220-312f-5797-9dec-acdbfa468fd1"
---

# Review: PR 506 guest Deep Research block

**Verdict: accept**

PR https://github.com/zhuocun/agent/pull/506 at `ff25113a8e7a2c696c118f1063a47152973b912d` against `main` `1eb41ad4a1ac29605070d94f42b0e99a519d5a21`. Review only. No product edits, GitHub comments, merge, push, or production contact.

Owner decision: guests cannot use Deep Research and see a hint to sign in. The server must refuse every start or resume. A guest request must still answer. Signed-in users, including free accounts, stay unchanged. The hint "Sign in to use Deep Research." is valid only if a signed-in free account can research on the platform key.

The PR branch is based on `6d94e15` and does not contain `#503`. The three-dot diff against current `main` is the same 33 files as the PR commit. `#503` touches other files.

## Blockers

None.

## Routes that can start or resume a run

The only HTTP entry that can start or resume Deep Research is `POST /api/conversations/{id}/messages`. Ordinary send, temporary send, compare (two temporary sends), edit, regenerate, continue, error retry, plan approval, clarify approval, and worker-tool approval all use that handler. `GET .../stream/{stream_id}` only replays. `GET /api/share/{token}` returns a snapshot. There is no scheduled chat job. The reaper and retention purge do not start a run.

`run_orchestrator` is reached only from `stream_and_persist` in `api/app/streaming/handler.py`. Both the inline path and the detached producer receive `user_id=user.id` and the gated mode.

The send handler clears the mode for a guest after the checkpoint pin:

```3025:3029:api/app/routes/conversations.py
        # Guests never start or resume Deep Research. Apply this after the
        # checkpoint pin so a paused run cannot restore the mode. The turn
        # still answers, the same way a flag-off server ignores the mode.
        if not deep_research_allowed_for_caller(is_anonymous=user.is_anonymous):
            effective_agentic_mode = None
```

The handler restores a worker-continuation mode from the checkpoint, then applies the same guest check again (`handler.py` 1262–1283). A guest `agenticMode: "deep_research"` or `"single"` becomes an ordinary turn. Old clients and crafted bodies cannot skip this: the gate reads `user.is_anonymous` from the session user, not from the body.

Identity: `current_user` loads the signed session cookie. A missing, bad, unknown, or expired session mints a new `User(is_anonymous=True)`. `POST /api/auth/upgrade` flips `is_anonymous` to false on the same user id. After that, Deep Research is allowed.

## Required checks

- Guest send, temporary, compare, edit, regenerate, continue, leftover plan-approval resume: `tests/test_guest_deep_research.py` passed. Each guest path returned 200 `done` with no `subagent_started` / `run_cost` frames.
- Leftover worker-tool pause: review probe paused a guest run with the gate patched off, then approved after restoring the gate. Resume returned 200 `done` with no research frames.
- Guest with `deepResearchDefault: true`: ordinary send and a crafted `agenticMode` send both answered without research.
- Leftover plan pause, then a new ordinary guest message: 200 `done`. The guest is not stuck. The older pause row can remain `awaiting_approval`.
- Missing cookie: create + send with `agenticMode` answered as an ordinary guest turn.
- Expired session: the old conversation returned 404. A new guest conversation answered without research.
- Signed-in free account: `test_signed_in_free_send_still_researches` signed in by upgrade, asserted `planLabel == "Free"`, and reached `awaiting_approval`. Code does not consult `_has_platform_pro_access` for Deep Research. `_enforce_platform_entitlement` still gates only the `pro` tier. BYOK is optional. Platform spend stays on the usage quota. The e2e `no-Pro deep research fans out without entitlement coercion` signs in and researches with no Pro grant. The hint that asks only for sign-in matches this.
- Guest web search ban from PR 502 still holds. `effective_web_search` still uses `web_search_allowed_for_caller`. `test_guest_web_search.py` passed, including `test_guest_deep_research_never_searches`. A guest send with both `agenticMode` and `webSearch: true` produced no sources and no search-backend calls.
- Removing the guest check in `deep_research_allowed_for_caller` made `test_guest_ordinary_send_does_not_research` fail with `AssertionError: assert False` because frames included `subagent_started`. `test_guest_resume_of_a_leftover_pause_does_not_research` failed the same way. The file was restored. After restore, those tests passed again.

## Backend review

Verdict: Mergeable
Scope: PR 506 at `ff25113` vs `main` `1eb41ad`; send, resume, bootstrap, auth identity, orchestrator entry, share, reaper; not covered: live DeepSeek / OpenAI / Anthropic (tests use the fake provider)

Findings
None.

Stories: no story set given
Pre-existing (not this change's findings): `docs/plans/02-agent-architecture.md` still says Deep Research coerces to single when the caller is not Pro and has no BYOK. The send handler comment and the free-account tests say the opposite. This PR does not change that doc.
Checked, no finding: authorization on `is_anonymous` from the session user; one send gate for ordinary, temporary, compare, edit, regenerate, continue, retry, plan approval, clarify, and worker resume; handler re-check after checkpoint restore; silent degrade for a guest research request; leftover pause can still be approved or followed by an ordinary send; signed-in free research on the platform key; PR 502 search gate unchanged
Not applicable / Not checked: live third-party providers
Candidates: 8 checked — 0 confirmed, 0 uncertain, 8 not substantiated
Checks run: `uv run ruff check .` passed; `uv run mypy app` passed; `env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest -q` → 1695 passed, 3 skipped, 1 xfailed; guest research + guest search tests → 31 passed; mutation of the guest check → ordinary send and leftover resume failed as quoted above
Workspace: review worktree `/tmp/review-506` restored to `ff25113`; local `/agent/repos/agent` left on `main`
Pending gates: GitHub `api`, `web-e2e`, and `web-coverage` were still running at review time. `changes` and Vercel preview had passed. `web-e2e-shard (3/4)` had passed.

## Frontend review

Scope: picker guest row, composer pass-through, send / regenerate / edit / continue / retry / approval gating, bootstrap fields, glass picker; revision `ff25113`
Findings: no confirmed defects in reviewed scope
Stories: none given
Pre-existing: none confirmed
Test gaps / suggestions: shipped e2e clicks the guest row and checks the hint text. It does not drive the row by keyboard or read the accessible name. The row reuses the guest web-search pattern (`menuitem` on desktop, button on the phone sheet).
Skipped / unavailable: keyboard and screen-reader pass on the new row — not re-driven in a browser this round
Checks: `pnpm exec playwright test tests/e2e/guest-deep-research.spec.ts tests/e2e/guest-web-search.spec.ts tests/e2e/agentic.spec.ts` → 21 passed
Workspace: unchanged after restore; pending checks: GitHub `web-e2e` and `web-coverage`

Guest UI: when `agenticEnabled` is true and the caller is a guest, both UIs show `deep-research-guest` with "Unavailable" and "Sign in to use Deep Research." Send paths use `effectiveDeepResearch`, which is false for a guest even if the saved preference is on. After in-place upgrade, bootstrap refresh reseeds preferences, so a saved research default can turn the toggle on.

## Test gaps (not defects)

- No shipped test covers a leftover worker-tool pause, a guest with `deepResearchDefault` already true, or a missing / expired session. Review probes covered those paths.
- No shipped test asserts that a guest ordinary send still works while a leftover research pause remains.
