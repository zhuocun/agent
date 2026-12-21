# Advisor

**Reference files** in `SKILL.md` says when to read this file in full. **Advisor** in `SKILL.md` says when to consult one.

**Advisor model.** Consult at most two advisors, never three; two advisors are both model-based and from different families. Choose them by these steps in order, whatever model you run on and with your own model eligible:

1. Walk these six slots in order, skipping a slot whose family already has an advisor, until two advisors are taken or the list ends. A slot considers only models with an eligible version in a successfully retrieved catalog for which step 2 of **Selecting who runs a role** in `dispatch.md`, with the model as the model line, can select a source, subject to the exclusions in step 5. A too-expensive-edge slot takes the strongest such model of its family as the provider ranks them, breaking a provider-ranking tie by the costlier model, then by the earliest available source in the family's order that can run an eligible version of a candidate on an eligible route (see step 2 of **Selecting who runs a role** in `dispatch.md`), whatever that route's effort controls, then by that source's catalog order; a top-tier slot takes its family's top-tier model. Skip a slot with no eligible model.
   - Too-expensive edge (see **Tiers.** in `dispatch.md`): (1) Anthropic's, Fable today; (2) OpenAI's, Astra today; (3) Google's, Gemini Carbon today.
   - Top tier: (4) Google's, Gemini Neon today; (5) Anthropic's, Opus today; (6) OpenAI's, Sol today.

   For example, when all three providers have a runnable too-expensive-edge model, consult the model that Anthropic's slot takes (Fable today) and Astra, not Gemini Carbon; when Gemini Carbon is the only runnable too-expensive-edge model and Anthropic and OpenAI have runnable top-tier models, consult Gemini Carbon and Opus; when no too-expensive-edge model can run, consult Gemini Neon and Opus when both can run.
2. Select each taken model's source, version, effort and route by steps 2, 5, 6 and 7 of **Selecting who runs a role** in `dispatch.md`, with the taken model as the model line. Assign Anthropic's too-expensive-edge slot `high`, Anthropic's top-tier slot `xhigh`, both Google slots `high`, and both OpenAI slots `xhigh`.
3. When the six slots leave no selected or retained advisor for the consultation, consult one advisor through an eligible mode-only route (see **Agent sources** in `dispatch.md`), if one exists.
4. On a mode-only route, carry the advisor in the mode that the product's own description of its modes places highest in capability, such as Ultra on Devin, or in the costlier of two modes that description places level at the top.
5. Handle CLI setup errors under **Rework** in `cli-dispatch.md` before counting a dispatch as failed. When a dispatch fails at run time, exclude that failed model–source pair (or failed mode-only route) for the rest of the consultation and apply steps 1–4 again to fill that advisor's place, keeping any other advisor already chosen and skipping its family; clear those exclusions for the next consultation.
6. When only one advisor can run, consult it alone; when no route can run one, decide on your own grounding, or escalate when you cannot ground it.

On a CLI route, apply `cli-dispatch.md` with the advisor's model in place of the top-tier model it names, pin that model's full ID, and set aside the reference's bans on too-expensive-edge models.

In the first round, run the advisors concurrently on the same question, neither seeing the other's answer, or one after the other when a concurrency limit allows only one.

**Advisor input** — the decision, the options, the evidence with its sources (workers' final artifacts and reviewers' verdicts included), the DoD and the constraints. In every round, withhold the intermediate reasoning behind any result, yours or a delegated agent's, and withhold your own leaning so it cannot anchor the advice. The advisor may read the sources itself but writes nothing to the deliverable.

**Advisor output** — a recommendation, the reasons tied to the evidence, what would change it, and its confidence.

Keep consulting while the decision stays uncertain. Each follow-up round asks what the last left open: a condition the advice said would change it, a gap it left unaddressed, evidence that arrived since, or, when the advisors disagree, each one's recommendation and reasons put to the other; re-sending the same question for a different answer is not a round. Stop once you can decide on grounded reasons or a round no longer moves your decision or confidence. Then check the advice at the source and decide yourself, whether or not the advisors agree; take a decision you still cannot ground to the user (see **Run it to done** in `SKILL.md`).

**Advisor check.** At the **Self-check** in `SKILL.md`, confirm for every consultation: it followed **Advisor model**; each round asked something new, the advisors were briefed without your leaning or the intermediate reasoning behind any result, and you checked their advice at the source before deciding.
