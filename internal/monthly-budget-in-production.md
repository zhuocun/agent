---
cursor:
  subagentId: "bc-58bc5c54-48b3-516c-89d3-a0e45ace8c1e"
---

# Monthly budget in production

Production check on 27 Dec 2026, about 7:42 PM SGT, after PR 514 and PR 508 merged. No Fly secret was changed. Secret values were not printed. The earlier read-only check at 3:16 PM SGT found no monthly dollar limit. This file now records the live 5 USD cap.

## Answer

Production now applies a **5 USD** monthly platform-key cap. The running API process has `USAGE_BUDGET_USD=5`. A fresh guest and a fresh free account both reported `monthlyQuotaUsd` `5.0` and `effectiveQuotaUsd` `5.0`. An ordinary saved-chat message still completed. A test account with a lowered personal budget was refused in both a saved chat and a temporary chat with `429` `PLATFORM_BUDGET_EXCEEDED`. **0** existing accounts are at or over 5 USD this UTC month.

## Deploy that is running

PR 514 squash-merged at 7:15 PM SGT as `2431cd1`. PR 508 squash-merged 11 seconds later as `ccef58d`, which is the current `main` head. `api/fly.toml` on `ccef58d` still sets `USAGE_BUDGET_USD = "5"`.

Main CI for `ccef58d` finished with 14 checks successful, including `deploy-api`. Fly then released `v408` and `v409`. The running app is `v409`. One machine is started and one is stopped, both on version 409.

`flyctl secrets list -a olune-agent-server` shows no secret named `USAGE_BUDGET_USD`. A Fly secret with that name would override the fly.toml value. On the running machine, `printenv USAGE_BUDGET_USD` returned `5`.

## Live quota

Bootstrap was read through `https://olune-agent.vercel.app/api/bootstrap`.

| Caller | `monthlyQuotaUsd` | `effectiveQuotaUsd` | `monthlySpendUsd` | `platformRemainingUsd` | `userBudgetUsd` |
| --- | --- | --- | --- | --- | --- |
| Fresh guest | `5.0` | `5.0` | `0.0` | `5.0` | `null` |
| Fresh free account | `5.0` | `5.0` | `0.0` | `5.0` | `null` |

Both callers were on the platform key (`isByok` `false`) and plan `Free`. A Pro bootstrap was not checked. Creating a Pro account needs a paid checkout. The code path does not give Pro a different monthly quota.

## Ordinary message

The fresh free account created a saved chat and sent `Reply with the single word pong.` on the `fast` tier with search off. The send returned HTTP 200 and streamed `submitted`, `answer_delta`, and `terminal`. The recorded turn cost was `$0.000068`. After that turn, bootstrap showed `monthlySpendUsd` `6.8e-05` and `platformRemainingUsd` `4.999932`.

## Refusal on a lowered personal budget

The same free test account then set `monthlyBudgetUsd` to `0.000001`. Bootstrap then showed `effectiveQuotaUsd` `1e-06`, `userBudgetUsd` `1e-06`, and `platformRemainingUsd` `0.0`, because recorded spend was already above that personal cap.

The next saved-chat send returned HTTP 429 with code `PLATFORM_BUDGET_EXCEEDED` and body `You've reached your usage budget for this period.`

A new temporary chat on the same account also returned HTTP 429 with the same code and body.

This check used a personal cap so the refusal could be seen without spending 5 USD. It did not spend an existing user's account up to the operator cap.

## Accounts already at or over 5 USD this month

A count-only query ran on the API machine against the production database. It selected `usage_rollup` rows whose `period_start` is the current UTC month start and whose `cost_usd` is at least 5. The query printed no user id, name, or email.

- Accounts at or over 5 USD: **0**
- Rollup rows in that month: 7
- Highest `cost_usd` in that month: `0.01076`

`cost_usd` is platform-key spend. BYOK turns do not add to it.

## How the cap is worked out

The operator cap is `USAGE_BUDGET_USD`. The user cap is `monthlyBudgetUsd`. The enforced cap is the lower of the positive values. A stored `0` is treated as no user cap. BYOK turns skip the send gate. See `api/app/db/repositories/usage.py` and the saved-chat and temporary-chat gates in `api/app/routes/conversations.py`.

The gate checks spend already recorded, so the turn that crosses the cap can finish, and concurrent turns can overshoot.
