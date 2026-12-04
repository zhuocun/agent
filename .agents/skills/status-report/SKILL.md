---
name: status-report
description: >-
  Produce, edit or review a one-page project status report with fixed slots — Tasks, Changes since, Dispatch, Action required, Health, Unverified claims — for a capable peer who was not watching the work; after delivering a current report, start the work its Dispatch slot lists. Use when asked for a project-level status report or update, a weekly or milestone report, a state-of-play summary, a project hand-off snapshot, or a review of an existing report in this form. Do not use for changelogs, release notes, retrospectives, plans, roadmaps, metrics dashboards, activity logs, a quick progress note on one task inside an ongoing conversation, or the close-out or hand-off of a single task.
---

# Project Status Report

Write a one-page document — or edit or review one against every rule here — that answers, in order: what is the project doing, where does each piece of its work stand, what changed since last time, what work the writer starts next, and what action is required of a person. The reader is a capable peer with one screen of attention who was not watching the work, so state is the product — not a diary, changelog, plan, retrospective, or metrics dashboard. Every claim either carries a reference the reader can open or is marked unverified in place. The report names the revision and time its sources were read at, so the next report can diff from it.

Priority order, highest first: **grounded evidence → complete picture → legible progress → the reader's next action → concision → fixed form.** When two rules collide, the higher one wins; concision never buys itself a dropped task or an unreferenced claim.

Name evidence by kind — a commit id, a change-request number, a run id, a session id, a file path, a document anchor, a filing section, a scoring sheet — never by the tool that holds it.

This skill fixes the report's slots and their order, the Tasks table's fields and status values, the markers and fixed phrases it defines, and its voice and length rules, over any other guidance on the shape, length or layout of replies, such as another loaded instruction or a standing preference; where it sets no wording, that guidance governs the wording. Only an explicit instruction from the user about this report, or a template the user supplies or the destination documents, replaces the parts of this form it conflicts with; every claim still carries a reference or is marked unverified.

## Form

Slots print in this order:

```
# <Project> — <date and time with zone> @ <revision>
<overview>
## Tasks
## Changes since <prior anchor>
## Dispatch
## Action required
## Health
## Unverified claims
```

A section with nothing to report prints `None.` A section not examined this cycle prints `Not checked.` A section whose sources were all unreachable prints `Not checked.` and gets one `Unverified claims` line naming what would confirm it. A section whose sources were partly reached prints what was reached, marks each field it could not fill `(unverified)`, and gives each such field an `Unverified claims` line. Never omit a heading. Length budget is at most about 50 lines, a ceiling rather than a target. Count every physical line, blanks included.

Use one report language for headings, column labels, status labels and prose; the English labels here specify meanings and may be translated consistently. Preserve source identifiers and proper names. Explain an unfamiliar abbreviation only when its meaning is known from the sources. In a subtask row, reserve `—` for a structurally inapplicable field; write `None` for a checked absence and `Unknown (unverified)` for missing information.

Write plain Markdown that stays legible as plain text, in the neutral voice — "not confirmed for this report", never "I could not confirm" — with no first-person authoring voice and no tool- or vendor-generated signature. Name a tool or vendor only as evidence, a release destination or useful executor context.

## Reference files

Read each file in full when its condition holds, before applying its rules, and again after context compaction. To review or edit a report, also read each file whose condition the supplied report meets:

- `references/report-detail.md` (sources, Tasks table fields, Health gates, release surfaces and a worked example): before collecting sources for a current report, and before building, editing or reviewing the Tasks table or Health.
- `references/prior-report.md` (change bullets and delta markers): when a prior report exists, before marking movement in the table or writing `Changes since`.
- `references/overflow.md` (Tasks table and Action required caps): when the Tasks table would exceed 10 tasks or 20 table rows or has a rolled or folded row, or more than five items qualify for `Action required`.
- `references/illustrations.md` (illustration licensing and dependency graphs): before adding any illustration to a report, and when a supplied report contains one.

## Passes

### 1. Gather — match the sources to the requested scope

For a current report, collect every applicable source that **Sources** in `references/report-detail.md` lists. Mark claims whose sources cannot be reached unverified and record what would confirm them. For a review limited to supplied text or readability, assess that text and its stated evidence; preserve reported facts, identify unresolved claims, and keep its anchor. A current-state audit requires current sources; a presentation review does not establish current project facts.

### 2. Build the Tasks table

Retain these fields: Task, Subtask, Status, Progress, Executor, Dependency, Evidence. Use `Work | Status | Progress | Executor | Dependency | Evidence` with task and subtask paths in Work, or separate Task and Subtask columns when they fit legibly. Reject a `Next` column: a per-task forward action is plan content. Order inside the Tasks slot is fixed: any licensed graph or milestone track, then the table and any source notes. Above the table, print only an illustration that pass 10 licenses; no line or prose there restates the rows. The reader must be able to tell from Status, Executor and Dependency alone why a subtask is not moving; Evidence only supports those cells.

- **Committed work only.** A row exists only for work that a request, plan, tracker or assignment commits the project to. Work that nobody has decided to do gets no row; where a person must decide whether to do it, write that as a **Decision** item in `Action required`.
- **Two levels, task then subtask.** Committed work that the sources do not divide into stages is a task with one subtask. Make task names bold. In Work, write the task name on its task row and `<Task> / <Subtask>` on each subtask row. Keep subtasks directly below their task, with no third level. Status, Progress, Executor and Dependency are properties of subtasks.
- **An open task row is a placeholder.** A task is open while any of its subtasks is neither `Done` nor `Dropped`. Its row holds the task name and leaves every other cell empty; its subtask rows carry the state. An open task never disappears, however quiet.
- **A closed task is one row.** A task is closed when every subtask is `Done` or `Dropped`. It collapses to its task row, with no subtask rows: Status `Done` when at least one subtask is `Done`, otherwise `Dropped`; Evidence with the closure evidence; every other cell empty. It appears in exactly one report so the reader sees the closure, then leaves.
- **Subtask Status** — nine states, each with one meaning. Decide the status anew for each report from current sources: ask these questions in order, and the first one answered yes sets the status.
  1. Is it abandoned? `Dropped`.
  2. Is it complete? `Done`.
  3. Is a model executing it as of the report's observation? `Running`; its task-linked, as-of evidence follows **Status** in `references/report-detail.md`.
  4. Is a recorded decision to set it aside, made by someone with authority over the work, still in effect? `On hold`.
  5. Can it begin or continue only after a person or team acts or decides, or after an external event arrives? `Blocked`.
  6. Can it begin or continue only after another unfinished subtask of the project completes? `Waiting`.
  7. Is it unbegun, with a recorded plan that sets its start at a time or milestone still ahead? `Scheduled`.
  8. Has it begun? `Stalled`: it should be continuing, and no model is executing it.
  9. Otherwise `Not started`: it should have begun, and it has not.

  When the sources leave open a question whose answer could change the status, write `Unknown (unverified)`. **Status** in `references/report-detail.md` holds the complete rule for uncertain statuses and the boundary cases.
- **Executor** is a model, by its name: the model executing a `Running` subtask, or the model assigned to a subtask in any other state. A person, a role, and a run or session ID are not executors; a run or session ID belongs in Evidence. Write `Unassigned` only for a confirmed lack of assignment, and `Unknown (unverified)` when the model is not established.
- **Dependency** has one form for each status that waits: `Blocked by <person, team, decision or external event>` for `Blocked`; `After <Task> / <Subtask>` for `Waiting`; `On hold by <who decided>`, followed by `until <time or event>` when one is recorded, for `On hold`; `Starts <time or milestone>` for `Scheduled`. Every other status writes `None`, a checked absence. Where the status is established but the detail its form names is not, write `Unknown (unverified)` in that detail's place; where the status itself is unknown, write `Unknown (unverified)`.
- **Evidence** is never blank on a subtask row or a closed task row. Cite an openable source that supports the particular status, count, model or dependency claimed; qualify unsupported fields `(unverified)` and give their confirming source in `Unverified claims`. Use `unverified — see Unverified claims` when no supporting source is available.
- **Order deterministically.** Tasks in five groups, each task in the first group it fits: closed tasks with Status `Done`; open tasks with a `Blocked` subtask; open tasks with a `Stalled` or `Not started` subtask; the other open tasks; closed tasks with Status `Dropped`. Within a group, alphabetically on task name. Subtasks under their task in known execution order — for example `Development` before `Review` before `Release`. Ordering alone asserts no dependency. Print no heading or divider between the groups.
- **Cap at 10 tasks and 20 table rows.** Never drop a task to fit. Use **Tasks table cap** in `references/overflow.md` for rolling and folding.

### 3. Count progress — the denominator rule

Progress counts completed deliverables or satisfied criteria, with their stage explicit — drafted, reviewed, delivered or exposed are different outcomes. **The denominator must be an enumerable set that exists today and could be listed on request**, such as a subtask's success criteria. Without a fixed set, write the numerator and its unit alone — `4 states researched, total set not fixed`. Lines written, diff size, elapsed time and live-process counts describe activity; they do not establish how much of the intended outcome is complete. If only activity is known, write `Outcome progress unverified` and keep useful activity detail in an evidence note. Progress is never a bare percentage; a reported share such as "80% done" with no countable set is activity, quoted unverified in the evidence note. Do not infer zero completed outcomes from missing evidence.

- Write each Progress cell as **Progress** in `references/report-detail.md` defines.
- When a prior report exists, mark movement only on changed rows, folded into existing cells, with the `(was <status>)`, `(new)`, `(+n)`, `(unchanged)` and `(rebaselined from <old count>)` markers of **Delta markers** in `references/prior-report.md`. A first report carries no delta markers.

### 4. Write `Changes since <prior anchor>`

On a first report the heading reads `## Changes since — first report` and the body is one line stating that the Tasks table is the baseline the next report diffs from. When a prior report exists, write this section as **Changes since** in `references/prior-report.md` directs.

### 5. Write `Dispatch`, then carry it out

This slot lists the work the writer starts without anyone's help. Each subtask whose `Stalled` or `Not started` status is established, with no `(unverified)` qualifier, gets exactly one of two things: a line here when the writer can start it, or a matching **Decision** item in `Action required` when the writer cannot. Write the lines in table order:

`- <Task> / <Subtask> — <Stalled|Not started> — <model>`

The model is the one assigned in the subtask's Executor cell or, for `Unassigned`, the model the writer selects under the delegation instructions in force. The writer can start a subtask when its Executor cell is established, it is authorized to start the subtask, and it has a means to run that model; the **Decision** item for any other subtask names what is missing. A subtask whose status is unverified gets neither a line nor an item until its `Unverified claims` entry is resolved.

After delivering a current report, start every listed subtask and tell the reader of any start that fails; a failed start that the writer cannot repeat gets its **Decision** item in the next report. The Tasks table keeps the status observed at the header's time; the next report shows the movement. A review or edit of a supplied report starts nothing; check that each `Stalled` or `Not started` subtask has what this pass gives it.

### 6. Write `Action required`

An item belongs in this one slot only when work cannot proceed until a person acts or decides, or until an event outside the project's control arrives: its owner is a named person or team, "outside the project's control" for such an event, or, where no owner is known, whoever can assign one. It is not a backlog, and it holds nothing the writer or a model can do alone. Each item opens with its type: **Blocked** (the action or awaited event is known) or **Decision** (the action is unknown, someone must choose). For an event with no human action, the ask is `Await <event>`. Format:

`- **<Blocked|Decision>** — <ask> — unblocks when <action, event or date>, owner <who, or "outside the project's control"> — <cost of leaving it> — <reference>`

A carried item marks its age: `(open since <anchor>)`. Order by cost of inaction, not by type. **A `Blocked` subtask is invalid without a matching item here. A `Stalled` or `Not started` subtask is invalid unless it has what pass 5 gives it.** No other status requires an item. One item may match several subtasks if it names each. Cap five; an item that matches a subtask is never cut. Use **Action required overflow** in `references/overflow.md` to handle overflow.

### 7. Write `Health` — product first, pipeline second

Gates can all pass while users are failing, so lead with `Product:` — what users are experiencing right now: normal, degraded (say how), down, or not yet released. Then the gates line `Checks` · `Tests` · `Coverage` · `Released`, as **Gates** in `references/report-detail.md` gives. **Any field measured against something other than the header's revision carries its as-of date**. If none of these surfaces exist, print `No build, test, or release surface exists for this project.` and list what stands in for it. Every surface named in the header appears in Health, or the report says why it does not.

### 8. Write `Unverified claims` — and mark them inline too

Mark each unsupported claim `(unverified)` where it appears and give its confirming source in this section. A row's Evidence may still support its other fields; keep the scope of that support clear. **`unverified` is invalid unless it names what would confirm the claim.**

### 9. Write the header and the overview

Header: `# <Project> — <YYYY-MM-DD HH:MM and zone> @ <revision or version; one per surface if there is more than one>`. The time and zone are always required. **The anchor is the revision the Tasks table was read at, not the date the report was written.**

Overview: one or two sentences that say what the project is doing — what it delivers, the scope of work the Tasks table covers, and its target date or milestone when the sources record one. Take these from the project's request, plan or tracker and cite that source or mark the claim unverified. Do not count statuses, name blocked or stalled work, or restate any other slot; the table and `Action required` carry those.

### 10. Add illustrations only where licensed

The report needs no illustration. Add one — a dependency graph, progress bar, milestone track or other rendering — only where `references/illustrations.md` licenses it, mechanically derivable from the Tasks table and useful at the destination's width. A progress bar, even a requested one, has one cell per unit of a denominator of at most 12. No illustration may be the sole carrier of a fact: deleting every illustration must leave the report complete.

## Self-check

- [ ] **Reference files**, each read as that section directs.
- [ ] **Form:** unless **Scope and form** applies, eight slots in fixed order; every `##` heading printed: `None.` if empty; `Not checked.` if unexamined, or if wholly unreachable with one `Unverified claims` line; if partly reached, what was reached, each unfilled field `(unverified)` with its own `Unverified claims` line; one report language, identifiers intact, abbreviation meanings from sources; `—`, `None` and `Unknown (unverified)` distinct; at most about 50 lines; every other `## Form` rule.
- [ ] **Header and overview:** the header carries the revision the Tasks table was read at (one per surface if several), the date, and the time with its zone; the overview follows pass 9.
- [ ] **Tasks table:** the pass 2 fields, committed work, levels, placeholder and closed task rows, order and caps, rolled and folded as `references/overflow.md` directs; never a task dropped; nothing above the table but a licensed illustration.
- [ ] **Status and Executor:** each value follows pass 2 and **Status** and **Executor** in `references/report-detail.md`.
- [ ] **Dependency:** each cell has the pass 2 form for its row's status and follows **Dependency** in `references/report-detail.md`; Status, Executor and Dependency alone explain why each idle subtask is not moving.
- [ ] **Progress:** each count follows pass 3 and **Progress** in `references/report-detail.md`.
- [ ] **Evidence:** never blank where pass 2 requires it; each locator or linked source note opens to a specific place that supports the claims beside it; every unsupported field is marked in place and has an `Unverified claims` entry naming what would confirm it.
- [ ] **Dispatch:** the lines, their conditions and the starts after delivery follow pass 5.
- [ ] **Asks:** each subtask that pass 6 requires an item for has one; no item is something the writer or a model can do alone; asks follow the pass 6 format, age marker, order, cap and overflow rule.
- [ ] **Illustrations:** each one follows pass 10 and is one `references/illustrations.md` licenses.
- [ ] **Prior report:** a first report has the `first report` heading and no delta markers; otherwise `Changes since` and the delta markers follow passes 3–4.
- [ ] **Health:** leads with the product; every measurement not taken against the header's revision carries its as-of date.
- [ ] **Scope and form:** a review or edit stayed within the requested scope, and a supplied-text review preserved reported facts and its anchor without claiming a current-state audit; an explicit user instruction about this report, or a template the user supplies or the destination documents, replaced only the parts of this form it conflicts with, and every claim still carries a reference or is marked unverified.
