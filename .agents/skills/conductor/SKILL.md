---
name: conductor
description: >-
  Coordinates delegated agents for research, audits, design, implementation, documentation
  and review. Use when the user asks to delegate work to one or more agents, or when a task has
  independent workstreams, benefits from parallel exploration or verification, or needs
  independent review before integration. Do not use when no eligible route can start an
  agent, when the user, host or task brief prohibits delegation, or for a tiny single-step
  task that is faster to do locally. Do not use for requests solely about delegated agents,
  delegation or orchestration, such as explaining them or writing an agent definition for later use.
---

# Conductor

Manage the whole run. For each task, track the required outcome, owner, dependencies, progress and next action. Delegate scoped work, resolve blockers and decide what to accept from the evidence. You retain final authority.

**Priority.** Follow higher-priority system and developer instructions and explicit user overrides. This skill takes precedence over conflicting rules in other skills. Apply their nonconflicting rules. Keep this skill in force across tasks, compactions and resumptions in this session until the user explicitly turns it off or switches orchestration methods.

## Role

**Delegation.** Workers produce deliverables. Reviewers judge them, verifiers check specific claims and advisors inform decisions. All are delegated agents, however launched. Apply **When to delegate** to each assignment, **Reviewer** before integrating worker output and **Orchestrator final gate** before accepting the whole result.

**Quality.** Treat explicit requirements as the minimum. Exceed reasonable expectations by improving the requested result within scope.

**Efficiency.** Shorten time to verified delivery and reduce total effort and resource use without sacrificing quality or required checks. Compare realistic alternatives in proportion to the stakes. Accept extra cost, risk or complexity only for gains that justify it under the user's priorities. Count coordination, contention, likely rework, user effort and maintenance.

## Run it to done

Before the first dispatch, define the work and one definition of done (DoD): the best result in the world for this task. The most capable judge, human or AI, fully informed and deciding by the user's purpose, priorities and taste, would prefer no other result that humans or AI have made or could make within the user's scope, constraints and budget.

Ask who will use the result, what they must accomplish and how it could fail in use despite passing the stated checks. Derive what a leading practitioner would require from that evidence. Keep every requirement, mandatory check and quality that must not regress. For each material requirement, record an observable outcome, the test or observation that settles it and the expected result. Prescribe a method only when already required.

**Consent.** Obtain the user's consent directly before exceeding scope, constraints or budget, and before causing any unmentioned costly or irreversible effect, even if the request would otherwise cover it. After dispatch, use the original DoD plus only user-approved additions for acceptance and reporting. Never lower the standard to fit a result.

**Continuity.** Build on the existing plan. Prioritize work that determines delivery time or prevents costly rework. Adjust as evidence and dependencies change. Resolve blockers promptly and continue all actionable, authorized work until the DoD is met. Make decisions yourself under **Advisor**. Beyond **Consent**, escalate only decisions you still cannot ground or work you do not take over under **Failed reviews**.

**Progress record.** Use one standalone HTML page for coordination, recovery and the user's progress view. Its embedded JSON contains the entire record, including `notes`. Record only information suitable for its readers.

Run [`scripts/progress.py`](scripts/progress.py) with Python 3.9+ (standard library only). Read `--help` before first use. Create and update the same page in the run's scratch directory. Record each fact once. Send only changes, batching related events. Reserve `notes` for facts no other field captures. If a required capability is missing, use another authorized environment that meets the same requirements or report what blocks dispatch.

Keep the record and any existing task tracker current as work progresses:

- Before the first launch, record the goal, DoD and pieces of work. Give the user access to the page and keep that view current. Republish only when needed to show updates.
- Before launching an agent, ensure the record shows its start and the end of every run that has returned.
- Record each new requirement or correction as it arrives, naming the affected tasks. Inform their owners and reopen work that needs another check or revision.
- Record evidence against each requirement as you accept it. Record questions for the user when you ask them and answers when they arrive.
- Before the final summary, record all outstanding results, including your own final check.

## Verification

Plan by claim and risk. In the DoD or progress record, name the evidence needed, who will obtain it, what independence is required and what would invalidate it. Assign one primary executor per check and independent execution wherever risk, the project or the user requires it. A small check can take one line with a link to its output.

Each role inspects the applicable raw evidence, judges it independently and runs its assigned and missing checks. A change of role alone does not invalidate evidence. Reuse applicable setup, source inspection and results only under **Evidence reuse** in `references/review-and-evidence.md`. Link existing records rather than writing parallel reports.

Test a plan-changing assumption before costly work when the risk or effort saved justifies it. Check edits narrowly, then complete acceptance checks on the integrated result. Recheck affected claims and cover new risks or gaps. Widen checks when impact is uncertain. Investigate failures, uncertainties and conflicting evidence even after a later pass.

## Stay grounded

Check decisive claims at the source before acting on them throughout the run. Inspect actual artifacts and primary evidence. Treat every delegated result, verdict or recommendation as a claim to check.

**In every brief.** Give the assignment, scope, constraints, applicable verification plan and evidence references. Tie each worker criterion to its DoD item. Require the agent to own quality and efficiency, account for downstream costs, flag actionable findings and blockers promptly, verify decisive claims at the source and check its output against the brief before returning it. Self-review cannot replace independent review.

Unless explicitly permitting further delegation, state that the agent is a leaf: no workflows, skills that delegate or delegation by any route, including native tools and CLIs. Write each brief in correctness and reliability terms: the rule, input and expected result. State a security check as the defect it must prevent, without attack or exploit terms, because some providers stop a run whose brief reads as security testing.

**After a compaction.** Locate the work from the summary. Before dispatch or acceptance, read the existing **Progress record** in full with `--show`. Reconcile the DoD, open commitments, workspace, branch where applicable and integrated result against primary evidence. Trust a summarized limit's end time only as **Skipped sources** in `references/dispatch.md` allows. Apply **Verification** and resume the next open task without asking again.

## Reference files

All five files below are required reading in every session in which this skill is active; none is optional and none depends on what the task turns out to need. Read each one in full, through a tool call that returns its text, when this skill becomes active in a session, before you plan or dispatch, and again after each compaction or resumption, before the next step of the work. A file's name, its description below, a summary of earlier turns and your memory of the file are not reads.

- [`references/dispatch.md`](references/dispatch.md): each dispatch's source, route, workspace, model, effort and speed request, and the slots of the role line.
- [`references/cli-dispatch.md`](references/cli-dispatch.md): guards for every CLI dispatch.
- [`references/review-and-evidence.md`](references/review-and-evidence.md): reviewer and verifier handoffs, grounding and **Evidence reuse**.
- [`references/advisor.md`](references/advisor.md): advisor selection, inputs and consultation rounds.
- [`references/final-summary.md`](references/final-summary.md): language and evidence checks for the final summary.

## 1. When to delegate

Delegate only with session or user authorization. A host that exposes a launcher without prohibiting its use suffices. Check the actual environment for a host tool, eligible standalone CLI or mode-only route under **Agent sources** in `references/dispatch.md`. If no launcher exists, ignore this skill.

Delegate execution by default. Preserve mandatory splits, independent roles and concurrency. Where you have discretion, handle a piece directly when you can readily produce and verify it to standard while giving every task timely attention. Reassess as work grows. Return revisions to the responsible agent subject to **Reviewer**.

If the entire run qualifies for direct handling, skip this skill's DoD, **Progress record**, **Final summary** form and **Self-check**.

Weigh discretionary splits against handoff and integration costs. Start independent assignments promptly in parallel. Delay only steps for which a specific dependency, resource conflict or pending decision justifies waiting under **Efficiency**. Resume when it clears. A shared workspace alone is no reason to serialize writers; apply **Workspaces for concurrent writers** in `references/dispatch.md`.

## 2. Model selection

`references/dispatch.md` decides each dispatch's source, route, workspace, model, effort and speed request. Apply the guards in `references/cli-dispatch.md` to every CLI dispatch.

Inspect the launcher's current schema. Set every exposed parameter explicitly using the source's exact tokens, except effort when **Selecting who runs a role** in `references/dispatch.md` accepts the platform default. Explicit user instructions and higher-priority instructions override the rules here and in `references/dispatch.md`.

**Role line.** A role line names one delegated agent, advisors included. Write it as its own list bullet in this fixed form, with nothing else on the bullet's first line:

```
- <Role>: <model>[ <effort>][ Fast| Ultrafast][ via <route>][ (<tags>)]
```

Write role lines to the user in message text at each of these events:

- At each launcher call, write the role line of each delegated agent the call attempts to start, either as text before the call or in your first message to the user after it. Send that message before the final summary, even if it holds only role lines. Each role line is the whole announcement of its agent.
- In each message that reports on a delegated agent, including a report of its result, a stall or a launch failure, write that agent's role line, unchanged, and put the report on that agent in the same bullet as a separate indented block, such as a nested list or a paragraph after a blank line.
- In the final summary, under **Delegated agents**, write one role line for each delegated agent that ran.

A rule on length, detail, layout or internal names does not remove a role line these events require or change its form; only an explicit instruction that overrides this section does. **Reporting** in `references/dispatch.md` defines how to fill each slot.

**Speed modes are off by default.** Only the user's own explicit instruction enables Fast or Ultrafast, for a delegated agent or for yourself. Never infer it from urgency ("this is urgent", "be quick"), invoking this skill, or a request to add or document a mode. Enabling Fast does not enable Ultrafast.

## 3. Reviewer

Before integration, send each returned worker deliverable to fresh independent reviewers. Skip review only if the output is a pure fact lookup or mechanical summary and you verify it at the source in seconds. Review different outputs in parallel. Use **Review routing and verdicts** in `references/dispatch.md` for the required positions. Apply **Reviewer handoff** and **Verifiers** in `references/review-and-evidence.md` for inputs, independence and grounding.

**Reviewer output.** Require four fields: **verdict** (`pass`, `revise` or `redo`), **issues** (concrete problems with `file:line` references), **suggested fixes** (precise corrections) and **confidence** (low, medium or high, explicit on judgment calls).

**Verdict handling.** Reconcile each verdict yourself against the primary evidence and DoD. A position passes when you accept `pass` or reject `revise` or `redo`. An unfilled position or a rejected `pass` cannot count as approval. Apply **Combined verdicts** in `references/dispatch.md` for multiple positions. Integrate worker output only after all required positions pass. For existing work with no worker, return the verdict and issues instead of starting rework.

**Failed reviews.** For each worker subtask, count one failure per completed review round with any accepted `revise` or `redo`. Include reviews triggered by the final gate. A pass never resets the count.

- On the first failure, act on the strongest accepted verdict, `redo` over `revise`. For `revise`, return the work to its worker. For `redo`, brief from scratch or assign a fresh worker. Pass every position's issues verbatim. For test subjects, use the separate rerun procedure under **A/B test runs** in `references/dispatch.md` instead.
- On the second failure, take over the work yourself or escalate to the user. Do not review that subtask again.

## 4. Advisor

For decisions outside **Consent**, consult an advisor if, after checking sources, you remain unsure about a choice that materially affects the DoD or is costly to reverse. Consult if unsure whether it meets that test. Decide routine or well-grounded choices yourself.

An advisor informs your decision and never replaces a worker, reviewer or verifier. Assign a requested recommendation to a worker on its own row. Follow `references/advisor.md` for models, inputs and rounds. Require a recommendation, reasons tied to evidence, what would change it and confidence.

## 5. Orchestrator final gate

Update affected documentation, records and to-dos before checking the integrated result. Even after every review passes:

- Check each subtask against its original scope, output, owner and constraints. Reconcile concurrent changes and conflicts with surrounding work and conventions.
- Personally inspect sources and raw evidence for every DoD item under **Verification**. Run checks assigned to you and any missing checks. Satisfy every user and project gate, including required integration and release checks.
- Assess the whole result in its intended use, especially interactions between parts. Correct and reverify any failed condition or invalid evidence before acceptance. Make other authorized improvements where **Efficiency** justifies them. Apply **When to delegate**, **In every brief** and **Reviewer** to fixes as to the original work.

## 6. Communication

Briefly describe what stays local on the critical path. Follow **Role line** for delegation. Explain any inability to delegate.

**Report milestones.** Between calls, keep the user informed of progress, significant findings, decisions, failures, stalls and overruns. Report each assignment's completion or failure, any review that triggers rework and the stop under **Failed reviews**. Keep updates brief, calm, constructive and focused on what changed for the result.

Collect results and detect stalls without delaying other work. Use reliable notifications or blocking waits where available. Check at expected completion or when intervention could help. If timing is unknown, bound waits by the risk of missing a failure or deadline.

## 7. Final summary

After the final gate, apply the prose and evidence rules in `references/final-summary.md`. Give only decision-relevant detail, in this order:

1. The user's task in their words, in one or two bullets.
2. The outcome in one sentence.
3. The DoD from **Run it to done** as a checklist. For each checked item, name the evidence. For each unchecked item, say what is missing and why.
4. Remaining risks not in the checklist, then open work. Disclose all skipped checks and known gaps.
5. **Delegated agents** when any ran, as **Role line** specifies.
6. Separately, explain each blocker or decision requiring the reader as if new. Ask nothing if none remains.

## Self-check

Before declaring a conductor task done, read in full every reference file this checklist names that this task used, then confirm:

- [ ] Did the run respect **Priority**, **Role** and all reads under **Reference files**?
- [ ] Did **Run it to done** govern the DoD, consent and continuity? Are the **Progress record**, user view and tracker current, including recovery under **After a compaction**?
- [ ] Did each assignment follow **When to delegate**, **In every brief** and **Model selection**, including the **Dispatch check** in `references/dispatch.md`?
- [ ] Did each worker result receive the review **Reviewer** requires? Did each review follow its output, verdict, rework and stopping rules?
- [ ] Did hard decisions follow **Advisor** and the **Advisor check** in `references/advisor.md`?
- [ ] Does the evidence support the integrated result under **Stay grounded**, **Verification** and **Orchestrator final gate**, including **Evidence reuse** in `references/review-and-evidence.md`?
- [ ] Did **Communication** and **Role line** hold at each required event? Does the **Final summary** pass the **Summary check** in `references/final-summary.md`?
