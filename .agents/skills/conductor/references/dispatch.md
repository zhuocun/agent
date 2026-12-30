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

**Combined verdicts.** These rules apply when a review has more than one position on one artifact. Reconcile the verdict in each position (see **Orchestrator final gate** in `SKILL.md`).

- **Rejected `pass`.** When you reject a `pass`, dispatch a fresh independent reviewer on the same artifact and row to that position. Select it as **Position scope** directs, except for a Backend architecture design position that a family fills: select that one by steps 2 and 5–7 of **Selecting who runs a role** within the replaced reviewer's family, at that family's level on the row; if that family has no qualifying source, the position is unfilled. The replacement's reconciled verdict and issues are that position's.
- **Unfilled position.** When a position cannot be filled, at dispatch or on replacement, report it with the cannot-dispatch report of step 4 of **Selecting who runs a role**. The review has not passed.
- **Result.** Once every position holds a reconciled verdict, decide the review's result:
  - The review passes only when every verdict is a `pass` you accept or a `revise`/`redo` you reject.
  - For a review, verification or audit of existing work with no worker to send back, return the combined verdict and the issues of every position.
  - Otherwise, one or more accepted `revise` or `redo` verdicts make the whole review one failed review. If it is the subtask's second failed review, apply the two-failed-review stop in **Reviewer** in `SKILL.md` to that subtask. If not, handle the strongest accepted verdict, `redo` over `revise`, once as **Reviewer** directs, passing the issues of every position verbatim.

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

**Model ID.** Use the newest eligible version of the selected model line, read from the chosen source's own model list, never an ID remembered from earlier work or training. Use an alias that resolves to the latest version only when it cannot land on a forbidden tier; otherwise pin the full ID from the list. Never use a bare family alias such as `gpt`: it does not guarantee the required tier, effort or speed.

## Selecting who runs a role

Select each delegated role's families, source, version, effort and route by these steps in order. The model line is the family's top-tier line or, on A/B test runs, its lowest-tier line (see **Tiers.**). Make a new selection for each new dispatch, or one for each comparison on A/B test runs, and start it at step 1, except where these rules set its start: **Failure at run time** for a refill, **Rejected `pass`** under **Combined verdicts** for a fixed-family reviewer replacement, and **Advisor model** in `advisor.md` for an advisor, whose model line, assigned level and applicable steps it also sets. A worker's own session resumed for rework (see **Rework** in `cli-dispatch.md`) and a CLI retry after a rejected model ID (see **Model and effort** there) are not new selections and stay on their source.

1. Take the families of the role's row in the order of its choice columns, each with its own effort level. Only these families can qualify.
2. Find the source through which the family qualifies:
   - **Sources before families.** Take the family's sources in its **Source order** (see **Agent sources**), leaving out each source that **Skipped sources** skips. The family qualifies through the first remaining source with an eligible route that can run an eligible version of the line and set effort. When no remaining source has such a route, it qualifies through the first remaining source with an eligible route that can run an eligible version of the line, accepting the platform default for effort alone. When no remaining source has that either, the family does not qualify; only then does the position it was tried for go to another family, where the selection permits one. Never substitute a tier **Tiers.** forbids for the role.
   - **Skipped sources.** Check each source under **Availability** for this dispatch when the selection reaches it. Skip the source when that check leaves it unavailable or unverified, or when a check or attempt made for this dispatch shows that it cannot run an eligible version of the model line under its effective credentials and configuration, whatever the cause, such as an account without access to the model or exhausted quota or credits for the line. A limit whose end the source states skips the source only as **Stated end** directs. A successfully retrieved, applicable catalog that lacks the line rules out only its own source, for this dispatch; a later dispatch that checks that source for the line retrieves the source's catalog again. A conclusion reached at an earlier dispatch skips a source only in the two cases below, for the source, account and model line that the source's report covers; check every other one again, such as a timeout, a transport error or a rate limit with no stated end. **Failure at run time** sets the exclusions within a refill, and **Advisor model** in `advisor.md` those within a consultation.
     - **Stated end.** The source reports a limit on the line and states when the limit ends, at this dispatch or an earlier one. Skip the source on that basis only when that time falls after the dispatch must run; otherwise check the source again at or after that time before you fall back on that basis. From a summary of earlier turns, use only a time that the summary records as the source's own report.
     - **No access.** The source reports, during your current session, that the account has no access to the line. Skip the source for that account and line for the rest of that session while the source's report is in your context; when you know the denial only through a summary of earlier turns, check the source again. A catalog that lacks the line is not such a report.
   - **Eligible route.** Check **Availability** and the route's ability to carry the assignment. Evaluate effort as this step directs and speed at step 7. Consider **Native delegation** only on the current host's own source.
   - **Failure at run time.** When the dispatch of a role other than an advisor fails at run time because its source cannot run the model line, such as quota or credits exhausted mid-run, keep the other positions and refill the failed position. Throughout the refill, exclude the failed source, and each source that fails this way during the refill, for its failed line. Refill by repeating the position's original selection from step 2 under its original constraints: its own family first, then each other family that selection permits, in row order, leaving out a family that step 3 counts for a kept position of the same row. When no family can refill it, apply step 4 to the failed position as if no family on the row qualified, wherever its original selection includes step 4. **Model and effort** in `cli-dispatch.md` governs a CLI that rejects a model ID, and **Advisor model** in `advisor.md` governs a failed advisor dispatch.
3. A single-family row fills one position, with its first qualifying family. A two-family row fills one position for each of its first two qualifying distinct families, or one position when only one family qualifies. Dispatch one agent per filled position, a requested discussion included, except that **Task types** sets the agent count for A/B test runs (rule 1) and when Brainstorming and discussion fills two positions (rule 4). Run the agents of a two-family row concurrently, or one after the other when a concurrency limit allows only one.
4. A mode-only route (see **Mode-only routes**) qualifies no family. If no family on the row qualifies, fill one position on the row through an eligible mode-only route; when a review has positions on several rows, each row is filled separately. Set the mode as **Mapping to dispatch fields** directs; the mode decides every parameter the route cannot carry. A mode-only dispatch establishes no family diversity. If no eligible mode-only route exists, report that the role cannot be dispatched. Either outcome ends the selection.
5. Under **Model ID**, choose the newest eligible version that the selected source can run on an eligible route meeting step 2's effort requirement: a route that can set effort, unless step 2 accepted the platform default.
6. If step 2 accepted the platform default for effort, leave effort unset. Otherwise set the assigned level, which is the selected family's level on the row or the level **Advisor model** assigns an advisor, with these limits:
   - When the source cannot set the assigned level for the chosen version, stay on that source at its highest supported level below the assignment. A level gap is not a fallback and never changes the source.
   - When the platform forbids concurrent agents on the same model and effort level, never change the model or its source. The first agent keeps its level; each later concurrent agent takes the highest level the platform allows below the previous agent's. An agent with no such level left waits until a running agent on that model finishes, then takes the level that agent freed.
7. Determine the speed request under **Speed modes**. Among the source's eligible routes that can carry the chosen version, any effort step 6 sets and the speed request, choose by **Route order**. When none can establish an accelerated request, choose again for the Standard request that **Matching and availability** directs; when none can establish Standard, apply **Carrying the request**. Set the dispatch fields as **Mapping to dispatch fields** directs.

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
| TRAE CLI | `trae-cli exec` |
| Amp | `amp -x` |
| Factory Droid | `droid exec` |

**Source order.** Each family checks its sources in this order (see **Selecting who runs a role**):

- **Claude-family models**: Claude Code → Grok Build → Devin → Antigravity → Amp → Factory Droid.
- **GPT-family models**: Codex → Devin → TRAE CLI → Amp → Factory Droid.
- **Gemini-family models**: Antigravity → Grok Build → Devin → Amp → Factory Droid.

**Route order.** A source's place in **Source order** ranks all its routes. Use only the CLI for Factory Droid. For other sources, use **Native delegation** if it can carry the assignment; otherwise use that source's eligible CLI. A host tool never promotes its source.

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

**Leaf delegates.** Apply these controls only when the assignment requires a leaf under **In every brief** in `SKILL.md`. For a CLI, enforce the source's leaf controls in `cli-dispatch.md`. For native delegation, disable delegation and workflow tools on Claude Code and, where supported, Antigravity. On Grok Build, TRAE CLI and Amp, verify that the agent has neither direct nor indirect access to those native tools, including through deferred tools on Amp. Otherwise use another eligible route.

## Mapping to dispatch fields

- Map each assignment to the model and effort fields that the chosen route exposes, or to a model ID that encodes the effort level: on a CLI route as the source's section in `cli-dispatch.md` directs, and for native delegation as the host's current definitions and documentation describe.
- On a mode-only route (see **Agent sources**), choose the product mode by these two steps, judging each mode by the product's own description. When they leave no mode for the role, the route is not eligible.
  1. Leave out each mode described as accelerated or as mainly for speed, however capable it is, unless the user's explicit speed instruction authorizes its tier with a scope covering every model or naming that mode (see **Speed modes**).
  2. Among the remaining modes, map a delegated role by the tier edges: use the standard full-capability mode, never a light or cheap mode (too-cheap edge), a premium mode above it (too-expensive edge) or a mode whose place stays unclear. A/B test runs use the cheapest general-purpose mode instead. **Advisor model** in `advisor.md` sets an advisor's mode.

## Workspaces for concurrent writers

Give every CLI reviewer or verifier that runs code the disposable workspace **Reviewers running code** in `cli-dispatch.md` requires. When other concurrent writers would conflict in the shared tree or a shared build or environment lock limits parallel work, and a worktree costs less to set up than the parallelism it buys, give each of those writing strands its own `git worktree` and record where each one is. A worktree holds tracked content only, so dependencies and other ignored files do not come across. Every other strand works in the shared tree, where writers run concurrently when their files do not overlap.

## Reporting

Fill the slots when you first write an agent's role line under **Role line** in `SKILL.md`, with what the dispatch carried or, before the call, with what the prepared call carries. Report confirmed differences in model, variant, effort or serving tier separately from the role line.

- **Role**: a short label for what the agent does, `Advisor` for an advisor.
- **Model**: the model's name with its version, not its ID or an alias. For a dispatch that carried a mode instead of a model, the product name and the mode, "<product> <mode>", with no separate speed slot when the mode carried the speed request.
- **Effort**: the level the dispatch carries, an explicit override included, written Low, Medium, High, xHigh, Max or Ultra. If a known cap lowers that level when you first write the role line, show the effective level. Left out when the dispatch carries no effort.
- **Fast or Ultrafast**: the mode the dispatch requested for that agent; left out for Standard or an unestablished request.
- **Route**: left out when the call goes through the host's own native delegation, whatever the host calls it; otherwise, for a headless command line, "<source> CLI", or "<source>" alone when the source's name already ends in "CLI", such as "TRAE CLI"; for any other interface, the product name plus the kind of interface; never a command, flag or internal tool identifier.
- **Tags**: comma-separated, only those that apply:
  - "fallback model": the agent's family is outside the row's original choices, and at least one original choice had a source present but did not qualify under step 2 of **Selecting who runs a role** for that dispatch. The original choices are the first choice on a single-family row and the first two choices on a two-family row.
  - "Fast unavailable" or "Ultrafast unavailable": the selected mode could not be requested for that agent on the source carrying it.

For example: "Reviewer: <model> xHigh via <source> CLI", "Reviewer: <model> High (fallback model)", "Designer: <model> High", "Researcher: <product> <mode> via <product> child session".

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
