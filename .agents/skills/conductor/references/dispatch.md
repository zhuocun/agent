# Dispatch

**Reference files** in `SKILL.md` says when to read this file in full. **Model selection** in `SKILL.md` says what each dispatch must carry. This file decides which source, route and workspace carry each dispatch, which model, effort and speed request it carries, and how to fill each slot of a role line (see **Role line** in `SKILL.md`).

- [Task types](#task-types)
- [Review routing and verdicts](#review-routing-and-verdicts)
- [Tiers and model IDs](#tiers-and-model-ids)
- [Selecting who runs a role](#selecting-who-runs-a-role)
- [Speed modes](#speed-modes)
- [Agent sources](#agent-sources)
- [Mapping to dispatch fields](#mapping-to-dispatch-fields)
- [Workspaces for concurrent writers](#workspaces-for-concurrent-writers)
- [Reporting](#reporting)
- [Dispatch check](#dispatch-check)

## Task types

Each delegated role runs the family and effort level of its row, neither lower nor higher, unless **Selecting who runs a role** directs otherwise.

- The choice columns rank the row's families in priority order, each with its effort; **Selecting who runs a role** decides which run. Includes lists the work whose worker runs on the row; **Review routing and verdicts** routes every reviewer, verifier, review, verification and audit.
- "Claude", "GPT" and "Gemini" mean each provider's top-tier line or, on A/B test runs, its lowest-tier line (see **Tiers.**).
- Backend architecture design and Brainstorming and discussion are two-family rows (rule 4); the other rows are single-family.

| Task type | First choice | Second choice | Third choice | Includes |
|---|---|---|---|---|
| Coding | Claude `medium` | Gemini `high` | GPT `xhigh` | the work of any size that rule 1 assigns to Coding, such as backend code (rules 1 and 3) |
| Frontend coding | Claude `medium` | Gemini `medium` | GPT `high` | frontend code of any size, with or without new UI (rules 1 and 3) |
| Review | Gemini `high` | GPT `xhigh` | Claude `high` | no worker; the reviews, verifications and audits that **Review routing and verdicts** places here, security review and test runs included |
| Structure and wording review | Claude `medium` | Gemini `medium` | GPT `high` | no worker; the reviewer position that **Structure and wording** under **Review routing and verdicts** adds |
| Backend architecture design | Claude `high` | GPT `xhigh` | Gemini `high` | server-side and full-stack system design: service boundaries, data models and schemas, API contracts, storage and integration choices |
| Visual design | Claude `high` | Gemini `high` | GPT `xhigh` | visual and interaction design of a product UI, and the visualizations and design prototypes that rule 1 assigns to this row |
| Documentation | Claude `high` | Gemini `high` | GPT `xhigh` | authoring or revising prose in any language for any reader, such as specifications, implementation plans, proposals, briefs, technical guides, agent operating instructions, and UI strings and translations delivered as copy for later incorporation into an interface |
| Brainstorming and discussion | Claude `high` | Gemini `high` | GPT `xhigh` | brainstorming (generating ideas, options, names, hypotheses, test-case ideas) and multi-agent discussion, where agents read and respond to each other (debate, critique panel, deliberation) |
| Other simple work | GPT `high` | Gemini `medium` | Claude `medium` | a single-step fact lookup, or any other task that is single-step, mechanical and verifiable in seconds (rule 2) |
| A/B test runs | Claude `low` | GPT `low` | Gemini `low` | being the test subject of a comparison: carrying out the same cases under conditions that differ only in what is compared, so that the agents' own performance shows its effect (rule 1) |
| Research and other work | Gemini `high` | GPT `xhigh` | Claude `high` | exploration, sidecar explorers, data analysis, debugging or root-causing that reports a cause, reproducing a user-reported problem before any work exists, client-only architecture decisions (frontend state, data fetching, a CLI's module structure), a small task that turns on judgment, and anything no other row covers (rule 2) |

1. Classify each delegated role by the substance of its deliverable, independent of its recipient, filename, tools or intermediate steps, such as the worker's own investigation before a fix.
   - **Frontend code** is implementation intended to ship as part of a product interface or a shared UI package, for a graphical interface, such as a web page, a browser extension or a desktop or mobile app, or for a terminal interface. All frontend code is Frontend coding. These rules set its boundary:
     - Frontend code includes the logic, state, data fetching, validation and routing that implement the interface, including page loaders that execute on the server, and the tests delivered to check frontend behavior, end-to-end tests of user flows through the interface included.
     - API routes and backend services are Coding, including those dedicated to one interface. So are CI, infrastructure, repo-wide configuration, repository maintenance and automation scripts, and changes confined to source comments or docstrings in any file.
     - Build and lint settings outside CI and repo-wide configuration are frontend code when their scope is limited to the frontend, including its assets and tests.
   - **New-UI frontend code** is a deliverable of frontend code that implements new UI: a new page, screen, view, dialog, panel, component or layout, a visual redesign, a new visible section or control, or a new chart or other visualization component, together with the supporting changes delivered with it, such as the logic, state, store, API client and wiring that the new UI requires. All other frontend code, such as a deliverable of tests alone or an implemented copy, attribute or typo fix in existing UI, including edits to text resources loaded by the interface, is frontend code with no new UI. This distinction decides the review gate (**Review routing and verdicts**) and what may be split off (rule 3).
   - **Testing**, automated or by hand, routes by its deliverable. Test code to be kept, whether new, changed or repaired, takes the row this rule gives that code, and the author's runs of it and the defects they reveal are part of that deliverable. Findings on whether existing behavior works are a verification (**Review routing and verdicts**), scoped for new-UI frontend code to the correctness position unless the request asks for a judgment of visual or interaction quality. A reproduction or root-cause request that the Research and other work row lists stays on that row.
   - **A/B test runs** covers only the agents under test, whatever is compared and whatever a case asks for, a review included. An agent that operates or measures something else under test, such as a program, is not a test subject. A comparison is one position and one deliverable, and these rules take precedence for it, over **Reviewer** in `SKILL.md` and **Rework** in `cli-dispatch.md` too:
     - Select once, and give every run a fresh agent with that selection, changing only a part of it that is itself compared. Wait for a running agent to finish instead of lowering the effort. A refill replaces the selection for the whole comparison and restarts it.
     - One reviewer scores all the runs together. After a setup error, or a `revise` or `redo` you accept, correct the test setup and rerun the affected cases under every condition with fresh agents that do not see the reviewer's issues.
   - Every code deliverable that this rule assigns to no other row is Coding.
   - A visualization intended to ship as part of a product interface is frontend code. A standalone presentation visualization outside product implementation, such as a diagram, chart or slide deck, is Visual design, with its markup and any embedding in a document, and so is a design prototype not meant to ship. A script or chart made only to get findings is Research and other work, or part of the verification it serves.
   - Code samples embedded in prose follow the prose's row. An architecture or design decision keeps its own row, whatever its document's title or format.
2. Other simple work takes only a task that is single-step, mechanical and verifiable in seconds and that neither rule 1 nor the work another row names already covers; a single-step fact lookup is Other simple work, but a sidecar explorer never is.
3. Split a subtask by deliverable when it spans rows or mixes documents that take different reviewer positions (**Review routing and verdicts**). These rules govern every split, whether its parts route to different rows or to the same row:
   - A design runs on the row rule 1 gives it. Its implementation then runs against the accepted design, on the row rule 1 gives that code.
   - Split off from new-UI frontend code only independently deliverable work, such as backend code or separate non-UI engineering work, and route it by its own deliverable.
   - A document's prose runs on the row its substance calls for under rule 1: Documentation, or the row for its architecture or design work. Each visualization in it runs as Visual design, drawing what the prose sets out. A slide deck is one visualization.
4. On a two-family row, give every agent the same brief; when Brainstorming and discussion fills two positions, run at least one agent for each, even when the request names a single agent. The orchestrator compares and synthesizes the results, after each backend design has passed its own review (**Review routing and verdicts**).
   - A backend or full-stack design stays on Backend architecture design when agents discuss it.
   - Brainstorming and discussion keeps only a deliverable of ideas, options, hypotheses or a recommendation from discussion. Reviewers who each review without seeing the others route under **Review routing and verdicts**, and the work that follows a brainstorm, such as writing the tests, the doc or the code, routes by its own deliverable.

## Review routing and verdicts

Route each reviewer and verifier (see **Reviewer** in `SKILL.md`), and each subtask whose deliverable is a review, verification or audit of existing work, security review included, by these rules. The agent that carries out a review, verification or audit is a reviewer or verifier, not a worker. Find each reviewed deliverable in this table by the row it was routed to or, for existing work, the row it would route to. A check of a single claim or part takes the line of the whole work. Each position is one agent that makes every requested check in its scope, test runs included:

| Reviewed work | Reviewer positions |
|---|---|
| Backend architecture design | on that row, one for each position that **Selecting who runs a role** fills, each judging the same artifact independently |
| Visual design, a visualization in a document included | one on Visual design |
| Documentation | one on Review, for **correctness**: factual accuracy, source grounding, the accuracy of technical, code, contract and constraint content, completeness, internal consistency, and whether the document's claims and steps hold |
| New-UI frontend code | two: **visual and interaction quality** (layout, visual hierarchy, styling, responsiveness, interaction states and usability) on Visual design, and **correctness** (runtime safety, state and hook behavior, data handling, security, and the soundness of accessibility, contracts and tests) on Review |
| Everything else | one on Review |

**Structure and wording.** This position checks organization, reader flow, clarity, phrasing, style, register and tone. Add one on the Structure and wording review row, beside the positions the table gives the work, only when one of these holds:

- **Shared document.** The user states that a document for human readers will go to other people, such as to be shared, reviewed or used, whether within a team or outside it. This covers prose on any row, such as a specification, plan, proposal, backend architecture design or research report. The statement adds nothing for an agent-read document, whoever receives it; only **User request** does.
- **User request.** The user asks for a check of structure or wording, on any document, an agent-read one included.
- **Interface copy.** The deliverable is UI strings or translations delivered as copy for later incorporation into an interface.

Take the first two from the user's own words, in the request or in an instruction still in force. A document's type, its formal style, a public repository or a pull request that carries it is not such a statement; when the user has not said, do not add the position. When the user says so only after the document was reviewed, dispatch the position then on the current version; the verdicts already reconciled on that same version stand.

**Agent-read documents.** A document is agent-read when its text, the request or its configured use shows that it was written to direct an agent's actions, such as a skill, a prompt, an agent definition, agent operating instructions, or a brief for an agent, even when it also directs people. Every other document is for human readers, including a specification or implementation plan written for maintainers that an agent later uses as a source of requirements.

**Position scope.** When a review has several positions, each is an independent reviewer on the same artifact and judges only its own scope. On a document, a position whose scope the table does not name covers everything except structure and wording.

- The required review of a worker's deliverable gets every position that the table and **Structure and wording** give it, and a reviewer or verifier of one position never satisfies another. Only an explicit applicable instruction leaves a position out, and a fresh reviewer then still runs on each remaining position's row.
- Any other review, verification or audit, such as a separately scoped verifier of a document's factual, technical or code claims, gets only the positions whose scope its requested checks fall within, whether or not the request names that scope. When the request leaves the scope open, it gets every position that the table and **Structure and wording** give the work.
- Fill each position by **Selecting who runs a role**; positions on different rows may use the same family. Run the positions concurrently, or one after the other when a concurrency limit requires it, and combine their verdicts under **Combined verdicts**.

**Combined verdicts.** For multiple positions on one artifact, apply **Verdict handling** in `SKILL.md` separately to each position before combining results.

- **Rejected `pass`.** Replace that reviewer with a fresh independent reviewer on the same artifact and row under **Position scope**. Only for a family-specific Backend architecture design position, retain its family and assigned effort and apply steps 2 and 5–7 of **Selecting who runs a role**; without a qualifying source that position is unfilled. Use the replacement's reconciled verdict and issues for that position.
- **Unfilled position.** Report any position you cannot fill or replace as step 4 of **Selecting who runs a role** directs. Do not combine partial results into a pass.
- **Result.** Once every position has a reconciled verdict, combine all issues. Use the strongest accepted request for rework, if any, under **Failed reviews** in `SKILL.md`. For existing work with no worker, return the combined verdict and all issues under **Verdict handling** there.

## Tiers and model IDs

**Tiers.** Delegated work runs on the top tier: each provider's standard full-capability line, including its newer versions and any successor the provider presents as replacing it at the same place in its lineup. The rule covers sidecar explorers too: read-only scouts probing in parallel, off the integration path. Place every model a provider offers, whatever its brand, against that line by the provider's own model list and description. Delegated work may not use:

- **Too-cheap edge**: every model below the line, a smaller, lighter or cheaper variant of it included.
- **Too-expensive edge**: every tier above the line, whose cost outruns its marginal value for delegated work. A delegated role may be as strong as the orchestrator but is capped at the top tier, so this edge stays forbidden even when the orchestrator runs on it.
- **Unclear or superseded**: any model whose place stays unclear, or that the provider presents as superseded.

Two roles are exceptions:

- **Advisor**: **Advisor model** in `advisor.md` sets its model, and the top-tier cap does not apply.
- **A/B test runs**: they use the provider's lowest-tier line, the cheapest general-purpose line of its current model generation. The too-cheap edge does not apply to that line.

**Example lineup.** This table illustrates how the definitions place some model lines. The definitions decide: when a provider's current model list or description places a line differently, replaces it or adds one, follow the provider.

| Provider | Too-expensive edge | Top tier | Too-cheap edge, lowest tier last |
|---|---|---|---|
| Anthropic | Claude Fable | Claude Opus | Claude Sonnet, Claude Haiku |
| OpenAI | GPT Astra | GPT Sol | GPT Terra, GPT Luna |
| Google | Gemini Carbon | Gemini Neon | Gemini Helium, Gemini Hydrogen |

**Model ID.** Read the ID from the selected source's current catalog. Pin the full ID unless the route permits an alias verified to resolve to the selected latest version without reaching a forbidden tier. Never use a bare family alias such as `gpt`.

## Selecting who runs a role

Select afresh for each dispatch, once per comparison for **A/B test runs**. Use **Tiers** for the model line. Start at step 1 unless **Failure at run time**, **Rejected `pass`** or **Advisor model** in `advisor.md` specifies other steps. Resuming a worker or retrying a rejected CLI model ID keeps the source; follow **Rework** or **Model and effort** in `cli-dispatch.md` respectively.

1. **Family.** Use only the role's row in **Task types**. Try families in column order, each with its assigned effort.
2. **Sources before families.** For each family, follow **Source order** and **Skipped sources**. Select the first source with an eligible route that can run an eligible version of the line and set effort. If none can set effort, select the first otherwise eligible source and accept its default effort. Only if neither exists does the family fail to qualify for this position. **Route order** defines the routes each source can use. Evaluate speed at step 7.
3. **Positions.** Take the first qualifying family on a single-family row. On a two-family row take the first two distinct qualifying families, or the only one available. For each filled position complete steps 5–7 before launch. Run one agent per position, subject to the counts in **Task types** rules 1 and 4. Run both families concurrently unless a concurrency limit requires sequential runs.
4. **No qualifying family.** Only in this case, fill one position through an eligible route under **Mode-only routes**. Apply **Mapping to dispatch fields**; the mode determines parameters the route cannot carry. It establishes no family diversity. If no route qualifies, report that the role cannot be dispatched. Either outcome ends selection for this row, independently of other rows in the review.
5. **Version.** On the chosen source take the newest eligible version with a route meeting step 2's effort requirement. Apply **Model ID**.
6. **Effort.** Leave effort unset if step 2 accepted the default. Otherwise set the level assigned on the row or by **Advisor model** in `advisor.md`, with these limits:
   - When the source cannot set the assigned level for the chosen version, stay on that source at its highest supported level below the assignment. A level gap is not a fallback and never changes the source.
   - When the platform forbids concurrent agents on the same model and effort level, never change the model or its source. The first agent keeps its level; each later concurrent agent takes the highest level the platform allows below the previous agent's. An agent with no such level left waits until a running agent on that model finishes, then takes the level that agent freed.
7. **Route.** Apply **Speed modes**. Use **Route order** among eligible routes on that source that can carry the selected version, effort and speed request. If none can establish the requested acceleration, follow **Matching and availability** and retry route selection for Standard. If none can establish Standard, apply **Carrying the request**. Set fields under **Mapping to dispatch fields**.

**Skipped sources.** At step 2, check **Availability** and the assignment's requirements as you reach each source. Skip unavailable or unverified sources and those shown unable to run the line with the effective credentials and settings. A missing line in a successfully retrieved applicable catalog rules out only that source for this dispatch. Retrieve a fresh catalog on the next dispatch that checks it. Recheck prior timeouts, transport errors and limits without a stated end. Only these two reports carry across dispatches, limited to the reported source, account and model line:

- **Stated end.** For a current or prior limit with a source-reported reset time, skip only if the dispatch must run before that time. Otherwise recheck at or after reset before falling back on that basis. Accept a summarized time only if attributed to the source's own report.
- **No access.** If the source explicitly denies the account access to the line this session, skip the source for that account and line for the rest of the session while the original report remains in context. Recheck a denial known only from a summary. Catalog absence is not a denial.

**Failure at run time.** When the source cannot run the model line, keep other positions and refill only the failed one. For the duration of this refill, exclude each failed source for its failed line. Restart at step 2 under the original constraints: try the same family first, then other permitted families in row order, excluding families retained on that row. If none qualifies, use step 4 for the vacancy only if the original selection permits it. For advisors use **Advisor model** in `advisor.md` instead. Handle CLI setup and ID errors under **Rework** and **Model and effort** in `cli-dispatch.md` before treating the line as unavailable.

## Speed modes

Standard, Fast and Ultrafast are serving-speed tiers of the same model, in increasing order of speed and cost where the source offers them. Sources name these tiers differently: Ultra Fast and Plaid, for example, are other names for Ultrafast. Treat equivalent names as the same tier everywhere, a user's instruction included, and place a name you do not recognize by what the source currently documents it to request. Fast and Ultrafast use a variant ID, a service tier or a settings switch, and depend on the model, source, host and account for availability. These modes change serving speed only, never the required model, family, source, effort, review independence or evidence obligations. The `ultra` reasoning effort is separate from Ultrafast serving. Fast and Ultrafast require explicit user opt-in as **Speed modes are off by default** in `SKILL.md` directs; once any speed instruction is active, or where a host might inherit an accelerated tier, these rules govern every role, including roles assigned Standard.

- **Scope.** An instruction enabling either mode names the mode and a scope: one model ("use Ultrafast for <model> for this task"), a set of models ("use Fast for all GPT models", or for one family or provider), every model where a source offers it ("use Ultrafast for all models as long as it's available"), or one product mode on a mode-only route (see **Mapping to dispatch fields**). A request with none of these scopes, such as "use Ultrafast for this task", changes no speed instruction: ask the user once which scope they mean, giving those forms as examples.
- **Persistence and precedence.** Each speed instruction, one that turns a mode off included, stays in force for its scope across later tasks in the session until its own bound, such as "for this task", ends. For overlapping scopes, the most recent applicable instruction still in force selects the mode, whatever its scope's breadth; an instruction that turns a mode off selects Standard.
- **Matching and availability.** A model with no applicable speed instruction runs at Standard. Request exactly the selected mode where the chosen source supports it. Before requesting an accelerated mode, establish its control and that the source serves the mode for the selected model through the effective account, provider and settings. A live record that lists the model's modes, such as a catalog, API or model selector, settles what the source serves, and a mode it omits is unavailable. Only where no such record exists, accept current documentation that covers the model, account type and provider, or the user's statement that the source serves the mode for that model; if the two conflict, the mode is unavailable. A request for the mode, a model list in tool help or an accepted control is not evidence of support, because a list can be out of date and a control can request a slower mode without a warning. If the mode is unavailable, or its control or support cannot be established, request Standard and report the unavailable mode; use another accelerated mode only when the user explicitly authorizes that alternative for the same scope. Never automatically upgrade Fast to Ultrafast, infer a Fast fallback from Ultrafast, or switch model, family or source to obtain a speed tier.
- **Carrying the request.** Before each launch or resume, establish the requested tier, Standard included, through an explicit control, a documented request contract or verified inheritance. Neither a catalog entry nor the model and effort alone establish the request. When no route on the selected source can establish Standard, get the user's consent before any launch or resume that evidence shows would inherit an accelerated tier. Without such evidence, proceed, check the tier in the run's records, and report it as unverified when they do not settle it. For CLI controls, follow **Speed** and the source's section in `cli-dispatch.md`.

## Agent sources

The source supplies the model. The route determines how you dispatch the agent. `cli-dispatch.md` gives the invocation and verification rules for each headless CLI.

| Source | Headless CLI |
|---|---|
| Claude Code | `claude -p` |
| Codex | `codex exec` |
| Grok Build | `grok -p` |
| Devin | `devin -p` |
| Antigravity | `agy -p` |
| TRAE | `trae-cli exec` |
| Amp | `amp -x` |
| Factory Droid | `droid exec` |

**Source order.** Each family checks its sources in this order (see **Selecting who runs a role**):

- **Claude-family models**: Factory Droid → Devin → Amp → Grok Build → Antigravity → Claude Code.
- **GPT-family models**: Factory Droid → Devin → Amp → Grok Build → Codex → TRAE.
- **Gemini-family models**: Factory Droid → Devin → Amp → Grok Build → Antigravity.

**Route order.** Rank sources by **Source order** before comparing routes. Being the current host gives a source no priority. Within the current host's own source, use **Native delegation** if it supports the selected version, effort and speed request and the assignment's restrictions; otherwise use that source's eligible CLI. For every other source, use only its eligible CLI.

**Mode-only routes.** A mode-only route lets the caller pick a product mode that bundles model, effort and speed, but not a model or an effort; Devin child sessions are one. It is never a source's native delegation. For an advisor, **Advisor model** in `advisor.md` says when one runs; for any other role, step 4 of **Selecting who runs a role** does.

**Availability.** Apply these rules to every source and route:

- Check authorization under **When to delegate** in `SKILL.md`, host permissions, concurrency and fork limits. Verify that the route supports the required settings and restrictions, including **Leaf delegates** where applicable.
- Require separate authorization to create or change persistent user or project definitions. Permission to delegate or use a workflow does not authorize those writes.
- Verify access to the brief and required files; do not assume shared storage, tools, credentials or network access. Preserve each role's independence and handoff boundaries.
- For a CLI, require shell access, resolve the executable and any wrapper in the actual runtime, and verify the syntax against installed help.
- Check a supported credential route with that invocation's provider, configuration and transport. Saved-login status alone does not establish availability. Do not assume installed CLIs, credentials, internet access or a proxy from another machine.
- Use only already authorized setup and network routes: availability checks do not authorize installation, login or changes to provider, permission or proxy configuration. Diagnose credential and transport failures separately, and retry a failed catalog request through an already authorized network or proxy route where available.

**Native delegation.** Follow the current host's tool definitions and documentation. Before launch or resume, verify the selected model version, any assigned effort and the speed request. Count an inherited setting only when both inheritance and the matching value are established. Require a way to collect terminal status and the deliverable.

After the run, check both and inspect available run evidence for the serving model and variant, effective effort and serving tier. Mark any value the evidence cannot establish as unverified. Report confirmed differences under **Reporting**. A confirmed serving-model mismatch fails the dispatch: apply **Failure at run time** or, for advisors, **Advisor model** in `advisor.md`. Confirm a previous writer has stopped before retrying.

Keep these restrictions when assessing eligibility:

- Claude Code's `Workflow` requires separate opt-in, even for one agent. The user opts in for the session by invoking or naming this skill, requesting delegated agents or a workflow, or enabling ultracode. Automatic skill loading does not count. Use `claude -p` for Fast or for Standard under a Fast parent.
- Exclude any Devin launcher that inherits the parent's model without independent speed control. For Amp reviewers and verifiers running code, require the isolation in **Reviewers running code** in `cli-dispatch.md`.

**Leaf delegates.** Apply these controls only when the assignment requires a leaf under **In every brief** in `SKILL.md`. For a CLI, enforce the source's leaf controls in `cli-dispatch.md`. For native delegation, disable delegation and workflow tools on Claude Code and, where supported, Antigravity. On Grok Build, TRAE, Amp and Factory Droid, verify that the agent has neither direct nor indirect access to those native tools, including through deferred tools on Amp and `Script` on Factory Droid. Otherwise use another eligible route.

## Mapping to dispatch fields

- Map each assignment to the model and effort fields that the chosen route exposes, or to a model ID that encodes the effort level: on a CLI route as the source's section in `cli-dispatch.md` directs, and for native delegation as the host's current definitions and documentation describe.
- On a mode-only route (see **Agent sources**), choose the product mode by these two steps, judging each mode by the product's own description. When they leave no mode for the role, the route is not eligible.
  1. Leave out each mode described as accelerated or as mainly for speed, however capable it is, unless the user's explicit speed instruction authorizes its tier with a scope covering every model or naming that mode (see **Speed modes**).
  2. Among the remaining modes, map a delegated role by the tier edges: use the standard full-capability mode, never a light or cheap mode (too-cheap edge), a premium mode above it (too-expensive edge) or a mode whose place stays unclear. A/B test runs use the cheapest general-purpose mode instead. **Advisor model** in `advisor.md` sets an advisor's mode.

## Workspaces for concurrent writers

Give CLI reviewers and verifiers running code the disposable workspace required by **Reviewers running code** in `cli-dispatch.md`. For other writers, share the workspace for independent changes. If writes conflict or a build or environment lock limits parallel work, isolate those assignments when the time saved justifies setup. In Git, use a separate `git worktree` per such assignment. Elsewhere use equivalent isolated copies. Record their locations and verify required inputs, including uncommitted changes and dependencies absent from a fresh checkout. If isolation cannot resolve the conflict or costs more than it saves, stagger only the conflicting steps under **When to delegate** in `SKILL.md`.

## Reporting

Fill the slots when you first write an agent's role line under **Role line** in `SKILL.md`, with what the dispatch carried or, before the call, with what the prepared call carries. Report confirmed differences in model, variant, effort or serving tier separately from the role line.

- **Role**: a short label for what the agent does, `Advisor` for an advisor.
- **Model**: the model's name with its version, not its ID or an alias. For a dispatch that carried a mode instead of a model, the product name and the mode, "<product> <mode>", with no separate speed slot when the mode carried the speed request.
- **Effort**: the level the dispatch carries, an explicit override included, written Low, Medium, High, xHigh, Max or Ultra. If a known cap lowers that level when you first write the role line, show the effective level. Left out when the dispatch carries no effort.
- **Fast or Ultrafast**: the mode the dispatch requested for that agent; left out for Standard or an unestablished request.
- **Route**: omit it for the host's own native delegation, whatever the host calls it. For a headless command line, use only the source name from **Agent sources**. For any other interface, use the product name plus the kind of interface. Never use a command, flag or internal tool identifier.
- **Tags**: comma-separated, only those that apply:
  - "fallback model": the agent's family is outside the row's original choices, and at least one original choice had a source present but did not qualify under step 2 of **Selecting who runs a role** for that dispatch. The original choices are the first choice on a single-family row and the first two choices on a two-family row.
  - "Fast unavailable" or "Ultrafast unavailable": the selected mode could not be requested for that agent on the source carrying it.

For example: "Reviewer: <model> xHigh via <source>", "Reviewer: <model> High (fallback model)", "Designer: <model> High", "Researcher: <product> <mode> via <product> child session".

## Dispatch check

At the **Self-check** in `SKILL.md`, apply each item to every applicable role and dispatch of the task, including a required role that could not launch. Honor any override that **Model selection** in `SKILL.md` authorizes for the rule an item checks.

- [ ] Every role other than an advisor, a reviewer, a verifier, a review or an audit followed **Task types**.
- [ ] Every reviewer, verifier, review and audit followed **Review routing and verdicts**.
- [ ] For each applicable role other than an advisor, you selected the dispatch, or reported that the role cannot be dispatched, under **Selecting who runs a role**.
- [ ] No role used a tier **Tiers.** forbids for it.
- [ ] Every dispatch set its parameters as **Model selection** in `SKILL.md` directs.
- [ ] Every assignment and mode was mapped as **Mapping to dispatch fields** directs.
- [ ] Every CLI model selection and retry followed **Model and effort** in **Rules for every CLI** in `cli-dispatch.md`.
- [ ] Every role followed **Speed modes**, including when no speed request could be established, and no dispatch accepted an unauthorized inherited tier.
- [ ] Role lines and reports of confirmed differences followed **Reporting**.
