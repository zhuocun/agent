# Advisor

**Reference files** in `SKILL.md` sets the read times. **Advisor** there sets the consultation trigger and required output.

**Advisor model.** Select up to two advisors from distinct families. Your own model is eligible. Use **Tiers** and **Selecting who runs a role** in `dispatch.md` as follows:

1. Try the too-expensive edge in provider order Anthropic, OpenAI, Google, then the top tier in order Google, Anthropic, OpenAI. Stop at two advisors or the end of the list. Skip families already selected. Require an eligible version in a retrieved catalog and a qualifying source under selection step 2, subject to step 5 below. At the top tier use the family's top-tier line. Above it, take the strongest eligible model by provider ranking. Break ties by higher cost, then earliest source in family order with an eligible route regardless of effort control, then that source's catalog order.
2. For each chosen model, use it as the model line in selection steps 2 and 5–7. Assign `high` for Anthropic and Google, `xhigh` for OpenAI.
3. Only if no model-based advisor was selected or retained, try one eligible mode-only route under **Agent sources** in `dispatch.md`.
4. For that route apply step 1 of **Mapping to dispatch fields** in `dispatch.md`. Choose the remaining mode the product rates most capable, breaking a tie by higher cost.
5. Correct CLI setup errors under **Rework** in `cli-dispatch.md` first. On runtime failure, exclude the failed model and source pair or failed mode-only route for the rest of this consultation. Repeat steps 1–4 for that vacancy, retaining any other advisor.
6. Use one advisor if only one can run. With none, decide from the evidence or escalate if it cannot support a decision.

On a CLI route, apply `cli-dispatch.md` with the advisor's model in place of the top-tier model it names, pin that model's full ID, and set aside the reference's bans on too-expensive-edge models.

**First round.** Give both advisors the same question independently. Run them concurrently unless a concurrency limit forces sequential runs. Neither sees the other's answer in this round.

**Advisor input** — the decision, the options, the evidence with its sources (workers' final artifacts and reviewers' verdicts included), the DoD and the constraints. In every round, withhold the intermediate reasoning behind any result, yours or a delegated agent's, and withhold your own leaning so it cannot anchor the advice. The advisor may read the sources itself but writes nothing to the deliverable.

**Follow-up.** While uncertain, ask a new question about a remaining gap, a condition that could change the advice, new evidence or a disagreement. To explore a disagreement, put each recommendation and its reasons to the other advisor. Stop when you can ground the decision or a round no longer changes your decision or confidence. Check the advice at the source and decide yourself regardless of agreement. Escalate an ungrounded decision under **Run it to done** in `SKILL.md`.

**Advisor check.** At the **Self-check** in `SKILL.md`, did each consultation follow **Advisor model**, **First round**, **Advisor input** and **Follow-up**?
