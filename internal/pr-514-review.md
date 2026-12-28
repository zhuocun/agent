---
cursor:
  subagentId: "bc-9fe91220-312f-5797-9dec-acdbfa468fd1"
---

# Review: PR 514 production monthly usage budget of 5 USD

**Verdict: accept**

PR https://github.com/zhuocun/agent/pull/514 at `6c8eda14e1340cf55a6a82a5d8f17bfd2f3a49e8` against merge base `616a60cc2bdc0f965e8aa870d588d907ab423e05`. Review only. No product edits, GitHub comments, merge, push, or production contact.

Owner decision: 5 USD per account per month for guests, free, and Pro accounts on platform keys. Accounts that use their own API key stay exempt.

The reviewed diff is 3 files, +150/−2: `api/fly.toml`, `api/.env.example`, and `api/tests/test_budget.py`. No migration. No new secret is required for the chosen value.

## Blockers

None.

## Required checks

### 1. fly.toml value reaches the app as 5 and production startup checks pass

Pass.

- `api/fly.toml` `[env]` sets `USAGE_BUDGET_USD = "5"`.
- Fly documents that `[env]` becomes process environment, and that a secret of the same name overrides it. Source: https://fly.io/docs/reference/configuration/
- The app reads `USAGE_BUDGET_USD` through `Settings.usage_budget_usd` in `api/app/config.py`. The code default stays `0.0`.
- Local production simulation injected the fly.toml `[env]` block plus dummy required production values. Result: `settings.env` was `production`, `usage_budget_usd` was `5.0`, and `assert_prod_safe()` passed. `assert_prod_safe()` does not inspect this setting. A value of 5 is a legal float.
- With `USAGE_BUDGET_USD` unset, `Settings()` returned `0.0`. A process value of `9` overrode the fly.toml figure, which matches Fly secret precedence.
- The Docker image does not copy `fly.toml` or `.env`. Production receives the value from the Fly machine environment.
- This review did not run `flyctl secrets list` and did not contact the live Fly app. The PR claim that no `USAGE_BUDGET_USD` secret exists is unverified.

### 2. Every paid path respects the cap. Own-key accounts are not blocked.

Pass.

The send handler computes one effective monthly cap from `settings.usage_budget_usd` and the user cap, then refuses a platform-key turn when `has_platform_allowance` is false. The gate runs for saved chats and for temporary chats. Compare columns send temporary chats. Deep Research uses the same send path, then a hold against the same effective cap. Tool-approval resume uses the same send path, and the monthly gate runs before the resume continues. BYOK turns skip the gate because `resolved_api_key is None` is required.

Review probes with `USAGE_BUDGET_USD=5` and current-month spend of `$5.00`:

- Saved chat send returned 429 `PLATFORM_BUDGET_EXCEEDED`.
- Temporary chat send returned 429.
- Both Compare sides returned 429.
- Signed-in Deep Research returned 429.
- Tool-approval resume after a pause returned 429.
- Saved and temporary BYOK turns still streamed with `isByok: true`.

A guest saved send under `$5` still returned 200. The shipped five-dollar test also showed that previous-month spend of `$5.00` does not block, and current-month spend of `$5.00` does.

The monthly gate does not branch on guest, free, or Pro. Guests, free accounts, and Pro accounts share the same figure.

### 3. New tests fail if the setting is removed or ignored. Local development and CI stay unchanged.

Pass.

- Changing fly.toml from `"5"` to `"4"` failed `test_fly_toml_sets_production_usage_budget_to_five_usd` with `AssertionError: assert '4' == '5'`.
- Removing `USAGE_BUDGET_USD` from fly.toml failed the same test with `KeyError: 'USAGE_BUDGET_USD'`.
- Making the five-dollar fixture leave the setting unset failed `test_five_dollar_setting_reaches_bootstrap_and_budget_check` with `assert 0.0 == 5.0 ± 5.0e-06`.
- After restore, both new tests passed.
- The code default remains `0.0`. `api/.env.example` still comments `# USAGE_BUDGET_USD=0`. The CI `api` job does not set `USAGE_BUDGET_USD`. Playwright `BE_ENV` does not set it. Pytest and e2e do not load fly.toml.
- Local API suite at this head, with provider keys and `USAGE_BUDGET_USD` unset: 1738 passed after excluding three temporary review probes. GitHub `api` succeeded on this commit.

### 4. Settings wording with the cap on

The wording does **not** mislead enough to block.

Local UI with `USAGE_BUDGET_USD=5`, guest account, no personal cap:

- Live Settings and glass Settings (`?glass=1`) showed the same card.
- The meter read `$5.00 left this month`.
- The helper under Platform credits read `Platform-key requests count toward this monthly cap.`
- The Monthly budget cap field was empty, with placeholder `No cap`.
- The helper under that field read `Enforced cap: $5.00 — the platform cap is tighter than your setting.`

The author's description is accurate. The empty field says `No cap` because the user has not set a personal cap. The helper then says the platform cap is tighter than a setting the user does not have. That clause is inaccurate.

It does not hide the platform cap. The same card already shows `$5.00 left this month` and `Enforced cap: $5.00`. A reader can see the binding limit without using the personal-cap field. This is copy to correct later. It is not a merge blocker.

Live and glass share one editor. There is no second Settings budget component.

Smallest fix, both UIs, `web/src/components/chat/settings-dialog.tsx`:

- Line 412: change the monthly-cap placeholder from `No cap` to `No personal cap`. Leave the per-conversation placeholder on line 502 unchanged. That field has no platform cap.
- Lines 439–444: when `userCap == null`, keep `Enforced cap: $5.00` and drop `the platform cap is tighter than your setting.` Use that tighter-than-your-setting clause only when the user has a personal cap above the platform cap.

## Backend review

Verdict: Mergeable
Scope: PR 514 at `6c8eda1` vs merge base `616a60c`; fly.toml `[env]`, Settings load, `assert_prod_safe`, bootstrap quotas, saved / temporary / Compare / Deep Research / tool-approval resume gates, BYOK exemption, new budget tests; not covered: live Fly secret list, live production boot, live DeepSeek
Findings
None.

Stories: no story set given
Pre-existing (not this change's findings): monthly spend uses binary float; the monthly gate is post-paid, so one turn can cross the cap before the next turn is refused
Checked, no finding: fly.toml publishes 5; Settings reads 5.0; production startup checks accept 5; every named paid path uses the same monthly gate; BYOK stays exempt; new tests fail when the fly.toml value is removed or the env value is ignored; local and CI defaults stay unlimited
Not applicable / Not checked: live Fly secrets, live production deploy
Candidates: 6 checked — 0 confirmed, 0 uncertain, 6 not substantiated
Checks run: production Settings simulation from fly.toml `[env]` → `usage_budget_usd == 5.0` and `assert_prod_safe()` passed; `uv run ruff check .` passed; `uv run mypy app` passed; `env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest` → 1741 passed with 3 temporary probes, equivalent to 1738 shipped tests; mutation of fly.toml and the five-dollar fixture failed the new tests as quoted above; paid-path probes at `$5` passed
Workspace: review worktree `/tmp/review-514` at `6c8eda1`; local `/agent/repos/agent` left on `main`
Pending gates: GitHub `web-e2e` and `web-coverage` were still running when this report was written. `api` succeeded. Owner: pull-request CI.

## Frontend review

Scope: Settings budget wording with the 5 USD cap on, live and glass; revision `6c8eda1`. The pull request does not change frontend files. The wording check was requested against the cap this pull request turns on.
Findings: no confirmed defects that block merge
Stories: none given
Pre-existing: `web/src/components/chat/settings-dialog.tsx:412` placeholder `No cap`, and `:444` `the platform cap is tighter than your setting`, become visible for the default production account once this cap ships. The same card already shows `$5.00 left this month` and `Enforced cap: $5.00`.
Test gaps / suggestions: no frontend test asserts the Settings helper when the platform cap is on and the user has no personal cap. Smallest copy fix is the two lines named in check 4. Both UIs use that one file.
Skipped / unavailable: signed-in free and Pro Settings screens. Guest Settings was opened. The budget editor does not branch on plan.
Checks: local fake-provider servers with `USAGE_BUDGET_USD=5`; Playwright opened Settings on `/` and `/?glass=1`; both showed the copy quoted above
Workspace: product files unchanged; pending checks: GitHub `web-e2e` and `web-coverage`

## Test gaps (not defects)

- The new tests cover fly.toml, bootstrap, and a saved-chat send at `$5`. They do not cover temporary chat, Compare, Deep Research, tool-approval resume, or BYOK at `$5`. Existing tests cover those gates at other cap values. Review probes covered them at `$5`.
- The fly.toml test reads the file. It does not boot the app. The five-dollar test sets the process environment. Together they catch a missing fly.toml value and an ignored setting. They do not prove a live Fly deploy.
