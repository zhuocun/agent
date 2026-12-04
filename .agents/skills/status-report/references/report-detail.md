# Report detail

Apply this file before collecting sources for a current report, and before building, editing or reviewing the Tasks table or Health.

## Sources

For a current report, collect the project's applicable sources: the request, plan or tracker that states what the project delivers; history since the last anchor; open change requests and review state; automated checks on the current revision; tracking documents, specs and plans; confirmed model assignments and task-linked live runs or sessions; recorded hold decisions and planned start times; test and coverage output with its date; release or deployment state and what reached users; and the prior report's anchor and counts.

## Work

In split columns, repeat the task name on subtask rows; a task row leaves Subtask empty. A task with exactly one subtask still lists it unless the cap folds it, because the subtask row carries the state. Model each stage the project has as its own subtask — for example `Development`, `Review`, `Release` — rather than as a status. Keep long explanations in a source note linked from the relevant cell; the note must contain the specific locator and counts toward the length budget.

## Status

`Running` evidence carries an as-of time and ties the model to this subtask: a run or session of that model, linked to the subtask and live at the header time. Task-linked liveness can establish `Running` with zero completed deliverables. A generic live process establishes only liveness; it establishes neither task identity nor outcome progress. A run or session that has ended, is idle or is waiting for input establishes no `Running`.

Boundary cases for the pass 2 questions:

- **Dropped** and **On hold** describe the present: work that was reopened is not `Dropped`, and a hold that was lifted, or whose stated end has passed, no longer applies.
- **On hold** needs a recorded decision by someone with authority over the work; silence or inactivity is not a decision. Begun work that someone agreed to resume later is `On hold`, not `Scheduled`.
- **Blocked** covers every wait that only a person, a team or an external event can end, with or without a known date, including work a person must perform, a choice between options that a person must make, and required work that the project's committed work does not include. It names only what stops this subtask directly: a person or event that holds another subtask does not make the subtasks that wait for it `Blocked`. A start time or milestone that the project's own plan sets is a schedule, not an external event. Whether to do the work at all is not a blocker: such work has no row under **Committed work only**.
- **Waiting** names an unfinished subtask of the project's committed work, in the same task or another one, whoever its completion depends on and whether or not the cap folds its row. When that subtask is `Done`, the wait is over and the later questions decide the status. When it is `Dropped`, the waiting subtask is `Blocked` only if a person must decide how it proceeds.
- **Scheduled** needs a start time or milestone recorded in a plan; an intention with no source is not a schedule. A milestone that is a subtask in the table makes the subtask `Waiting`. Once the time or milestone passes, the schedule no longer applies.
- A requested review is decided by the same questions as any other subtask.
- The boundary cases never reorder the questions: when a subtask meets the conditions of two, the earlier question decides, and Dependency takes that status's form.

Code deployed but switched off for everyone is not released: its release subtask stays short of `Done`, and its Progress carries exposure, for example `5/9 handlers exposed`. When a source reports a status and only its corroboration is missing, write that status qualified `(unverified)`. When the sources leave open a question whose answer could change the status, write `Unknown (unverified)` and name in `Unverified claims` what would answer it. Missing evidence alone establishes no status.

## Executor

Write the model's name with its version as the sources give it. A role may follow the name in parentheses as context. Read execution state from Status, not from this cell: an assigned model on a `Stalled` subtask is not executing it. A verified `Running` subtask always names its model.

## Dependency

Do not infer a dependency from row order, stage names or an authorization. Keep intent and proposed sequencing out of this field; a time appears only as the recorded end of a hold or the recorded start of a `Scheduled` subtask.

## Evidence

A closed task row cites its closure evidence. A specific file and section may support an inspected result; a glob or directory is only a place to search. Authorization proves scope, an assignment proves assignment, and task-linked liveness proves execution; none alone proves completion. An `On hold` row cites the decision, and a `Scheduled` row cites the plan. A `Stalled` or `Not started` row cites the check that found no model executing the subtask.

## Progress

- An open task row leaves Progress empty unless **Tasks table cap** in `overflow.md` folds its subtasks into it.
- A subtask row counts its own real units. An unbegun subtask writes `—`; there are no units yet to count.
- Never write a denominator of one (`0/1`, `1/1`): it adds nothing the Status has not said, while reading as a measured ratio.
- Health's coverage field is a percentage by definition; pass 3's percentage rule governs Progress only.
- Two axes on one subtask — built and exposed — are written as both, separated by a semicolon.

## Gates

Write the gates on one line: `Checks <state, as of <date>, or "none configured">` · `Tests <pass/total, how and when run>` · `Coverage <n%, gate n%, as of <date>, or "not measured">` · `Released <what reached users, where, when, or "not released">`.

## Surfaces

Multi-surface projects get one line per released surface, capped at five; beyond five, one aggregate line plus one line for every surface that is not green.

## Worked example

A first report with every status, shown down to `Action required`; `Health` and `Unverified claims` follow as usual. `Model A` and `Model B` stand for model names.

```
# Payments — 2026-10-15 08:30 UTC @ 4ab7de1
Payments is delivering cross-border multi-currency payments for v4.0, planned for 2026-12-01: the currency service, payout reconciliation, the refund flow, ledger export, fraud dashboards and the pre-launch load test (release plan §1).
## Tasks
```

| Work | Status | Progress | Executor | Dependency | Evidence |
| --- | --- | --- | --- | --- | --- |
| **Fraud rules** | Done | | | | CR-127 closed checklist |
| **Currency service** | | | | | |
| Currency service / Implementation | Running | 8/9 handlers implemented | Model A | None | CR-120 handler checklist; run 9913 of session S-42, live at 08:30 UTC |
| Currency service / Rollout | Blocked | 5/9 handlers exposed | Model A | Blocked by compliance team approval | CR-120 rollout record; compliance ticket C-77 |
| **Ledger export** | | | | | |
| Ledger export / Development | Stalled | 3/5 formats implemented | Model B | None | CR-135 assignment; commit e91f0c2; run check at 08:30 UTC: session S-48 ended 2026-10-13, none live |
| **Refund flow** | | | | | |
| Refund flow / Development | Done | 4/4 endpoints implemented | Model A | None | CR-131; commit 7c21e0a |
| Refund flow / Review | Not started | — | Unassigned | None | CR-131 review queue and run check at 08:30 UTC: unbegun, no model assigned, none live |
| **Fraud dashboards** | | | | | |
| Fraud dashboards / Design | On hold | 2/6 screens drafted | Unassigned | On hold by team lead until Q1 | CR-140 comment of 2026-10-08 |
| **Launch readiness** | | | | | |
| Launch readiness / Load test | Scheduled | — | Unassigned | Starts 2026-11-17 | release plan §3 |
| **Payout rails** | | | | | |
| Payout rails / Reconciliation | Waiting | 2/7 rails reconciled | Model B | After Currency service / Rollout | CR-118 reconciliation record |
| Payout rails / Review | Waiting | — | Unassigned | After Payout rails / Reconciliation | CR-118 review sequence |
| **Legacy CSV import** | Dropped | | | | CR-109 closing comment of 2026-10-12 |

```
## Changes since — first report
First report; the Tasks table above is the baseline the next report diffs from.
## Dispatch
- Ledger export / Development — Stalled — Model B
- Refund flow / Review — Not started — Model A
## Action required
- **Blocked** — approve the cross-border currency list — unblocks when approval is given, owner compliance team — rollout stays at 5/9 handlers and Payout rails cannot continue — compliance ticket C-77
```

`Blocked` is the only status here that needs a person, so it has the only `Action required` item. The two `Waiting` rows need none: the subtask they wait for carries its own state. `On hold` and `Scheduled` need none: the decision and the plan explain them. The writer starts the `Stalled` and `Not started` subtasks after delivering the report.
