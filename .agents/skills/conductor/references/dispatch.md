# Dispatch

**Reference files** in `SKILL.md` says when to read this file in full. **Model selection** in `SKILL.md` says what each dispatch must carry. This file decides which source, route and workspace carry each dispatch, which model, effort and speed request it carries, and how to fill each slot of a role line (see **Role line** in `SKILL.md`).

- [Task types](#task-types)
- [Review routing and verdicts](#review-routing-and-verdicts)
- [Tiers and model IDs](#tiers-and-model-ids)
- [Selecting who runs a role](#selecting-who-runs-a-role)
- [Speed modes](#speed-modes)
- [Subagent sources](#subagent-sources)
  - [Claude Code routes](#claude-code-routes)
  - [Codex routes](#codex-routes)
  - [Grok Build routes](#grok-build-routes)
  - [Antigravity routes](#antigravity-routes)
  - [TRAE CLI routes](#trae-cli-routes)
- [Mapping to dispatch fields](#mapping-to-dispatch-fields)
- [Workspaces for concurrent writers](#workspaces-for-concurrent-writers)
- [Reporting](#reporting)
- [Dispatch check](#dispatch-check)

## Task types

Each delegated role runs the family and effort level of its row, neither lower nor higher, unless **Selecting who runs a role** directs otherwise.

- The choice columns rank the row's families in priority order, each with its effort; **Selecting who runs a role** decides which run. Includes lists what routes to the row.
- "Claude", "GPT" and "Gemini" mean each provider's top-tier line (see **Tiers.**).
- Backend architecture design and Brainstorming and discussion are two-family rows (rules 4 and 5); the other rows are single-family.

| Task type | First choice | Second choice | Third choice | Includes |
|---|---|---|---|---|
| Coding | Gemini `high` | Claude `high` | GPT `xhigh` | the work of any size that rule 1 assigns to Coding, such as backend code (rules 1 and 3) |
| Frontend coding | Claude `medium` | Gemini `medium` | GPT `high` | frontend code of any size, with or without new UI (rules 1 and 3) |
| Coding documentation | Claude `high` | Gemini `high` | GPT `xhigh` | authoring or revising coding-related specifications, implementation plans, proposals and briefs, and developer-facing technical documentation (such as setup, API usage, testing and maintenance guides) (rule 1); and the reviews, verifications and audits that **Review routing and verdicts** assigns to this row |
| Review | GPT `xhigh` | Gemini `high` | Claude `high` | reviewers, verifiers, and reviews or audits of existing work, security review included, and the correctness dimension of a two-dimension review (**Review routing and verdicts**) |
| Backend architecture design | Gemini `high` | Claude `high` | GPT `xhigh` | server-side and full-stack system design: service boundaries, data models and schemas, API contracts, storage and integration choices, and the review, verification or audit of that work (rule 4 and **Review routing and verdicts**) |
| Visual design | Claude `high` | Gemini `high` | GPT `xhigh` | visual and interaction design of a product UI; the visualizations and design prototypes that rule 1 assigns to this row; the review, verification or audit of that work; and the visual and interaction dimension of a review of new-UI frontend code (**Review routing and verdicts**) |
| Documentation | Claude `high` | Gemini `high` | GPT `xhigh` | other prose documents, general agent operating instructions, UI strings and translations delivered as copy for later incorporation into an interface, in any language (rule 1); and the reviews, verifications and audits that **Review routing and verdicts** assigns to this row |
| Research | Gemini `high` | GPT `xhigh` | Claude `high` | sidecar explorers, exploration, data analysis, debugging or root-causing that reports a cause, reproducing a user-reported problem before any work exists |
| Brainstorming and discussion | Claude `high` | Gemini `high` | GPT `xhigh` | brainstorming (generating ideas, options, names, hypotheses, test-case ideas) and multi-agent discussion, where agents read and respond to each other (debate, critique panel, deliberation) (rule 5) |
| Other simple work | GPT `high` | Gemini `medium` | Claude `medium` | a single-step fact lookup, or any other task that is single-step, mechanical and verifiable in seconds (rule 2) |
| Other complex work | Gemini `high` | GPT `xhigh` | Claude `high` | client-only architecture decisions (frontend state, data fetching, a CLI's module structure), a small task that turns on judgment, anything no other row covers (rule 2) |

1. Classify each delegated role by the substance of its deliverable, independent of its recipient, filename, tools or intermediate steps, such as the worker's own investigation before a fix.
   - **Frontend code** is implementation intended to ship as part of a product interface or a shared UI package, for a graphical interface, such as a web page, a browser extension or a desktop or mobile app, or for a terminal interface. All frontend code is Frontend coding. These rules set its boundary:
     - Frontend code includes the logic, state, data fetching, validation and routing that implement the interface, including page loaders that execute on the server, and the tests delivered to check frontend behavior, end-to-end tests of user flows through the interface included.
     - API routes and backend services are Coding, including those dedicated to one interface. So are CI, infrastructure, repo-wide configuration, repository maintenance and automation scripts, and changes confined to source comments or docstrings in any file.
     - Build and lint settings outside CI and repo-wide configuration are frontend code when their scope is limited to the frontend, including its assets and tests.
   - **New-UI frontend code** is a deliverable of frontend code that implements new UI: a new page, screen, view, dialog, panel, component or layout, a visual redesign, a new visible section or control, or a new chart or other visualization component, together with the supporting changes delivered with it, such as the logic, state, store, API client and wiring that the new UI requires. All other frontend code, such as a deliverable of tests alone or an implemented copy, attribute or typo fix in existing UI, including edits to text resources loaded by the interface, is frontend code with no new UI. This distinction decides the review gate (**Review routing and verdicts**) and what may be split off (rule 3).
   - Every code deliverable that this rule assigns to no other row is Coding.
   - A visualization intended to ship as part of a product interface is frontend code. A standalone presentation visualization outside product implementation, such as a diagram, chart or slide deck, is Visual design, with its markup and any embedding in a document, and so is a design prototype not meant to ship. A script or chart made only to get findings is Research.
   - Authoring or revising prose that specifies or records code implementation or serves as developer-facing technical documentation is Coding documentation. Embedded code samples follow the prose's row.
   - Architecture and design decisions use their own rows, regardless of document title or format. A standalone client-only architecture decision is Other complex work.
2. Use Other simple work or Other complex work only when no other row matches. Other simple work needs all three of single-step, mechanical and verifiable in seconds; a single-step fact lookup is Other simple work, not Research; a sidecar explorer is Research whatever it looks up. Any other work that no other row matches is Other complex work.
3. Split a subtask that spans rows by deliverable. These rules govern every split, whether its parts route to different rows or to the same row:
   - A design runs on the row rule 1 gives it. Its implementation then runs against the accepted design, on the row rule 1 gives that code.
   - Split off from new-UI frontend code only independently deliverable work, such as backend code or separate non-UI engineering work, and route it by its own deliverable.
   - A document's prose runs on the row its substance calls for under rule 1: Coding documentation, Documentation, or the row for its architecture or design work. Each visualization in it runs as Visual design, drawing what the prose sets out. A slide deck is one visualization.
4. For a Backend architecture design, dispatch one worker for each position that **Selecting who runs a role** fills, all on the same brief. Each design passes its own review (see **One-row review**); with two designs, the orchestrator then compares and synthesizes them. A backend or full-stack design stays on this row when agents discuss it.
5. When **Selecting who runs a role** fills two positions, Brainstorming and discussion runs at least one agent of each position's family on the same brief, even when the request names a single agent. The orchestrator synthesizes the result. The row keeps only a deliverable of ideas, options, hypotheses or a recommendation from discussion: reviewers who each review without seeing the others route under **Review routing and verdicts**, and the work that follows a brainstorm, such as writing the tests, the doc or the code, routes by its own deliverable.

## Review routing and verdicts

Route each reviewer and verifier (see **Reviewer** in `SKILL.md`), and each subtask whose deliverable is a review or audit of existing work, security review included, by these rules. The reviewed work's row is the row the work was routed to or, for existing work, the row it would route to. A review, verification or audit that **One-row review**, **Agent-read documents** and **Dimension scope** do not route runs on Review.

**One-row review.** A review, verification or audit of Backend architecture design or Visual design work runs wholly on the reviewed work's row. This includes a visualization in a document (rule 3). On Backend architecture design, dispatch one reviewer for each position that **Selecting who runs a role** fills for the row, each judging the same artifact independently.

**Agent-read documents.** Work on the Coding documentation or Documentation row is agent-read when its text, the request or its configured use shows that it was written to direct an agent's actions, such as a skill, a prompt, an agent definition, agent operating instructions, or a brief for an agent; it stays agent-read when it was written to direct both people and agents. All other work on those rows is written for human readers, including a specification or implementation plan written for maintainers that an agent later uses as a source of requirements. Each review, verification or audit of an agent-read document is one agent on Review, scoped to the document correctness that the table under **Two-dimension review** defines: a verifier for a separately scoped verification (see **Verifiers** in `review-and-evidence.md`), otherwise a reviewer.

**Two-dimension review.** The work this table lists is judged in two dimensions, each on the row the table names for it:

| Reviewed work | First dimension | First dimension's row | Correctness dimension on Review |
|---|---|---|---|
| Work written for human readers on the Coding documentation or Documentation row | structure and wording: organization, reader flow, clarity, phrasing, style, register and tone | the reviewed work's row | correctness: factual accuracy, source grounding, the accuracy of technical, code, contract and constraint content, completeness, internal consistency, and whether the document's claims and steps hold |
| New-UI frontend code | visual and interaction quality: layout, visual hierarchy, styling, responsiveness, interaction states and usability | Visual design | code correctness: runtime safety, state and hook behavior, data handling, security, and the soundness of accessibility, contracts and tests |

**Dimension scope.** These rules apply to the work **Two-dimension review** lists.

- Unless an explicit applicable instruction narrows the gate, the required review of a worker's two-dimension deliverable is two independent reviewers on the same artifact, one per dimension; a one-dimension reviewer or verifier never satisfies this gate without such an instruction, and when such an instruction narrows it, a fresh reviewer still runs on the remaining dimension's row.
- A separately scoped reviewer, verifier, review or audit whose requested checks all fall within one dimension, such as a verifier of a document's factual, technical or code claims, runs only on that dimension's row. The requested checks decide this, whether or not the request names the dimension.
- Any other review, verification or audit of two-dimension work, whose requested checks span both dimensions or leave the scope open, runs as the same pair, regardless of whether the work is existing or a current worker's output.
- A two-dimension pair has two independent reviewer positions, one per dimension. Fill each by **Selecting who runs a role**, treating its dimension's row as a single-family row; both may use the same family. Run the two concurrently, or one after the other when a concurrency limit allows only one, and combine their verdicts under **Pair verdicts**.

**Pair verdicts.** A pair is two reviewer positions on one artifact: one per dimension under **Dimension scope**, or one per position when a Backend architecture design review under **One-row review** has two. Reconcile the verdict in each position (see **Orchestrator final gate** in `SKILL.md`).

- **Rejected `pass`.** When you reject a `pass`, dispatch a fresh independent reviewer on the same artifact and row to that position. Select a dimension's reviewer as **Dimension scope** directs. On Backend architecture design, select it by steps 2 and 5–7 of **Selecting who runs a role** within the replaced reviewer's family, at that family's level on the row; if that family has no qualifying source, the position is unfilled. The replacement's reconciled verdict and issues are that position's.
- **Unfilled position.** When a position cannot be filled, at dispatch or on replacement, report it with the cannot-dispatch report of step 4 of **Selecting who runs a role**. The pair has not passed.
- **Result.** Once both positions hold reconciled verdicts, decide the pair's result:
  - The pair passes only when both verdicts are a `pass` you accept or a `revise`/`redo` you reject.
  - For a review, verification or audit of existing work with no worker to send back, return the combined verdict and the issues of both positions.
  - Otherwise, an accepted `revise` or `redo` in either position makes the pair one failed review. If it is the subtask's second failed review, apply the two-failed-review stop in **Reviewer** in `SKILL.md` to that subtask. If not, handle the strongest accepted verdict, `redo` over `revise`, once as **Reviewer** directs, passing the issues of both positions verbatim.

## Tiers and model IDs

**Tiers.** Delegated work runs on the top tier: each provider's standard full-capability line, including its newer versions and any successor the provider presents as replacing it at the same place in its lineup. Today that line is Opus on Anthropic, Sol on OpenAI and Gemini Neon on Google. The rule covers sidecar explorers too: read-only scouts probing in parallel, off the integration path. Place every model a provider offers, whatever its brand, against that line by the provider's own model list and description. Delegated work may not use:

- **Too-cheap edge**: every model below the line, such as `*-mini`, `*-haiku`-class, Sonnet-class, GPT Luna, Gemini Hydrogen and Gemini Flash today.
- **Too-expensive edge**: every tier above the line, whose cost outruns its marginal value for delegated work, such as Fable on Anthropic, Astra on OpenAI and Gemini Carbon on Google today. A delegated role may be as strong as the orchestrator but is capped at the top tier, so this edge stays forbidden even when the orchestrator runs on it.
- **Unclear or superseded**: any model whose place stays unclear, or that the provider presents as superseded.
- **Gemini Argon**: Google's efficient frontier model beside Gemini Neon, outside the Gemini line selected for delegated work.

An advisor is the exception: **Advisor model** in `advisor.md` sets its model, and the top-tier cap does not apply.

**Model ID.** Use the newest eligible version of the selected model line, read from the chosen source's own model list, never an ID remembered from earlier work or training. Use an alias that resolves to the latest version only when it cannot land on a forbidden tier; otherwise pin the full ID from the list. Never use a bare family alias such as `gpt`: it does not guarantee the required tier, effort or speed.

## Selecting who runs a role

Select each delegated role's families, source, version, effort and route by these steps in order. The model line is the family's top-tier line (see **Tiers.**). Make a new selection for each new dispatch and start it at step 1, except where these rules set its start: **Failure at run time** for a refill, **Rejected `pass`** under **Pair verdicts** for a fixed-family reviewer replacement, and **Advisor model** in `advisor.md` for an advisor, whose model line, assigned level and applicable steps it also sets. A worker's own session resumed for rework (see **Rework** in `cli-dispatch.md`) and a CLI retry after a rejected model ID (see **Model and effort** there) are not new selections and stay on their source.

1. Take the families of the role's row in the order of its choice columns, each with its own effort level. Only these families can qualify.
2. Find the source through which the family qualifies:
   - **Sources before families.** Take the family's sources in its **Source order** (see **Subagent sources**), leaving out each source that **Skipped sources** skips. The family qualifies through the first remaining source with an eligible route that can run an eligible version of the line and set effort. When no remaining source has such a route, it qualifies through the first remaining source with an eligible route that can run an eligible version of the line, accepting the platform default for effort alone. When no remaining source has that either, the family does not qualify; only then does the position it was tried for go to another family, where the selection permits one. Never substitute a tier **Tiers.** forbids for the role.
   - **Skipped sources.** Check each source under **Availability** for this dispatch when the selection reaches it. Skip the source when that check leaves it unavailable or unverified, or when a check or attempt made for this dispatch shows that it cannot run an eligible version of the model line under its effective credentials and configuration, whatever the cause, such as an account without access to the model or exhausted quota or credits for the line. A limit whose end the source states skips the source only as **Stated end** directs. A successfully retrieved, applicable catalog that lacks the line rules out only its own source, for this dispatch; a later dispatch that checks that source for the line retrieves the source's catalog again. A conclusion reached at an earlier dispatch skips a source only in the two cases below, for the source, account and model line that the source's report covers; check every other one again, such as a timeout, a transport error or a rate limit with no stated end. **Failure at run time** sets the exclusions within a refill, and **Advisor model** in `advisor.md` those within a consultation.
     - **Stated end.** The source reports a limit on the line and states when the limit ends, at this dispatch or an earlier one. Skip the source on that basis only when that time falls after the dispatch must run; otherwise check the source again at or after that time before you fall back on that basis. From a summary of earlier turns, use only a time that the summary records as the source's own report.
     - **No access.** The source reports, during your current session, that the account has no access to the line. Skip the source for that account and line for the rest of that session while the source's report is in your context; when you know the denial only through a summary of earlier turns, check the source again. A catalog that lacks the line is not such a report.
   - **Eligible route.** An eligible route is permitted by **Availability** and by its source's routes under **Subagent sources**, and can carry every required dispatch parameter except effort, which this step evaluates, and the speed request, which step 7 handles. Consider in-product routes only on the source you are running in.
   - **Failure at run time.** When the dispatch of a role other than an advisor fails at run time because its source cannot run the model line, such as quota or credits exhausted mid-run, keep the other positions and refill the failed position. Throughout the refill, exclude the failed source, and each source that fails this way during the refill, for its failed line. Refill by repeating the position's original selection from step 2 under its original constraints: its own family first, then each other family that selection permits, in row order, leaving out a family that step 3 counts for a kept position of the same row. When no family can refill it, apply step 4 to the failed position as if no family on the row qualified, wherever its original selection includes step 4. **Model and effort** in `cli-dispatch.md` governs a CLI that rejects a model ID, and **Advisor model** in `advisor.md` governs a failed advisor dispatch.
3. A single-family row fills one position, with its first qualifying family. A two-family row fills one position for each of its first two qualifying distinct families, or one position when only one family qualifies. Dispatch one agent per filled position, a requested discussion included, except that rule 5 of **Task types** sets the agent count when Brainstorming and discussion fills two positions. Run the agents of a two-family row concurrently, or one after the other when a concurrency limit allows only one.
4. A mode-only route (see **Mode-only routes**) qualifies no family. If no family on the row qualifies, fill one position on the row through an eligible mode-only route; each dimension's row of a two-dimension pair is a separate row with its own position. Set the mode as **Mapping to dispatch fields** directs; the mode decides every parameter the route cannot carry. A mode-only dispatch establishes no family diversity. If no eligible mode-only route exists, report that the role cannot be dispatched. Either outcome ends the selection.
5. Under **Model ID**, choose the newest eligible version that the selected source can run on an eligible route meeting step 2's effort requirement: a route that can set effort, unless step 2 accepted the platform default.
6. If step 2 accepted the platform default for effort, leave effort unset. Otherwise set the assigned level, which is the selected family's level on the row or the level **Advisor model** assigns an advisor, with these limits:
   - When the source cannot set the assigned level for the chosen version, stay on that source at its highest supported level below the assignment. A level gap is not a fallback and never changes the source.
   - When the platform forbids concurrent agents on the same model and effort level, never change the model or its source. The first agent keeps its level; each later concurrent agent takes the highest level the platform allows below the previous agent's. An agent with no such level left waits until a running agent on that model finishes, then takes the level that agent freed.
7. Determine the speed request under **Speed modes**. Among the source's eligible routes that can carry the chosen version, any effort step 6 sets and the speed request, choose by **Route order**, taking the in-product routes in the order the source's routes under **Subagent sources**, such as **Claude Code routes**, direct. If no route can establish an authorized speed request, apply **Carrying the request**. Set the dispatch fields as **Mapping to dispatch fields** directs.

## Speed modes

Standard, Fast and Ultrafast are serving-speed tiers of the same model, in increasing order of speed and cost where the source offers them. Fast and Ultrafast use a variant ID, a service tier or a settings switch, and depend on the model, source, host and account for availability. These modes change serving speed only, never the required model, family, source, effort, review independence or evidence obligations. The `ultra` reasoning effort is separate from Ultrafast serving. Fast and Ultrafast require explicit user opt-in as **Speed modes are off by default** in `SKILL.md` directs; once any speed instruction is active, or where a host might inherit an accelerated tier, these rules govern every role, including roles assigned Standard.

- **Scope.** An instruction enabling either mode names the mode and a scope: one model ("use Ultrafast for <model> for this task"), a set of models ("use Fast for all GPT models", or for one family or provider), every model where a source offers it ("use Ultrafast for all models as long as it's available"), or one product mode on a mode-only route (see **Mapping to dispatch fields**). A request with none of these scopes, such as "use Ultrafast for this task", changes no speed instruction: ask the user once which scope they mean, giving those forms as examples.
- **Persistence and precedence.** Each speed instruction, one that turns a mode off included, stays in force for its scope across later tasks in the session until its own bound, such as "for this task", ends. For overlapping scopes, the most recent applicable instruction still in force selects the mode, whatever its scope's breadth; an instruction that turns a mode off selects Standard.
- **Matching and availability.** A model with no applicable speed instruction runs at Standard. Request exactly the selected mode where the chosen source supports it. If that mode is unavailable, request Standard and report the unavailable mode; use another accelerated mode only when the user explicitly authorizes that alternative for the same scope. Never automatically upgrade Fast to Ultrafast, infer a Fast fallback from Ultrafast, or switch model, family or source to obtain a speed tier.
- **Carrying the request.** Choose a route on the selected source that carries each role's speed request, Standard included. Verify supported controls and effective inheritance; a catalog advertising a tier does not establish that a dispatch requested it. If no route can establish an authorized speed request, report the limitation instead of silently accepting an unauthorized inherited tier. Each source carries the request as follows:
  - **Claude Code**: `Workflow` options, custom-subagent frontmatter and `--agents` JSON have no per-agent fast setting. The documentation does not say whether `Agent` and `Workflow` children copy the session's fast flag, so assume they do and run fast when their model supports it. Use `claude -p` with Fast on for a role assigned Fast, whether or not `Workflow` opt-in holds, and, when the parent session is fast, with Fast forced off for a role assigned Standard. These Fast controls do not select Ultrafast; request Ultrafast only through a separately verified control.
  - **Codex**: use native dispatch only when an explicit request setting, the host's request contract or verified inheritance that matches the assignment establishes the role's tier; otherwise use `codex exec` with the supported tier set explicitly. Model and effort parameters alone do not establish the tier. Inspect fork restrictions, and verify how the current host inherits or overrides the tier instead of assuming it. Give a role assigned Standard its own Standard request when native dispatch would select Fast or Ultrafast.
  - **Grok Build and Devin**: select each role's verified speed variant or setting explicitly. A Fast control or an invented `-ultrafast` suffix does not establish Ultrafast support.
    - **Grok Build**: a model's default speed can be Fast, so request Standard as explicitly as Fast. In the Agents Window, set the speed in the frontmatter `model` as **Grok Build routes** directs. On the terminal product's subagents, verify on the installed build that the route carries the assigned speed before it qualifies under step 7 of **Selecting who runs a role**. For a `grok -p` dispatch, set the speed as **Grok Build: `grok -p`** in `cli-dispatch.md` directs.
    - **Devin**: never use `subagent_general`, which inherits the parent model and does not independently establish the role's speed. For an in-product dispatch, give each role a custom definition naming its exact variant: custom-subagent `model` takes the same UID as `--model`, and a skill that runs in a subagent can set `model:` in its frontmatter to override the profile's model. Devin documents no Fast form for custom-subagent `model`, so inspect run evidence to confirm the role ran its intended variant. For a `devin -p` dispatch, pass the exact variant as **Devin: `devin -p`** in `cli-dispatch.md` directs.
  - **Antigravity**: neither the in-product mechanisms nor `agy -p` exposes a Fast or Ultrafast serving control. Treat both as unavailable there and run Standard per **Matching and availability**.
  - **TRAE CLI**: on native and `trae-cli exec` routes alike, verify the speed control and its effective inheritance on new and resumed runs; acceptance of a service-tier setting does not establish a tier. For `trae-cli exec`, gather that evidence as **Speed selection** in **TRAE CLI: `trae-cli exec`** in `cli-dispatch.md` directs. Where no verified accelerated control exists, treat Fast and Ultrafast as unavailable and run Standard per **Matching and availability**; when no route can establish Standard either, report the limitation as **Carrying the request** directs.

## Subagent sources

Six sources can run a subagent when the host provides a supported in-product mechanism or headless CLI.

| Source | In-product mechanism | Headless CLI |
|---|---|---|
| Claude Code | the `Workflow` tool (`agent(prompt, {model, effort})` where the installed workflow API exposes those options), or a custom subagent whose frontmatter sets `model` and `effort`, dispatched through the `Agent` tool's `subagent_type`; a bare `Agent` call sets `model`, and `effort` only on builds that expose it | `claude -p` |
| Codex | native subagents with exposed `model` and `reasoning_effort`, or TOML custom agents with `model` and `model_reasoning_effort` | `codex exec` |
| Grok Build | the desktop app's Agents Window `Task`-tool subagents (frontmatter `model`, with effort and speed as bracket parameters where the installed Agents Window supports them for that model), or the terminal product's `spawn_subagent` tool (its `model` argument where exposed; effort through a persona's `reasoning_effort` where the installed build applies that persona) under **Grok Build routes** | `grok -p` |
| Devin | Devin's subagents (custom-subagent frontmatter `model`; effort is encoded in the model ID) | `devin -p` |
| Antigravity | `swarm` (`add` with a `model` from `models`, where the model entry encodes effort), or `invoke_subagent` / `run_workflow` (`agent()`) under the `inherit` rule in **Antigravity routes** | `agy -p` |
| TRAE CLI | native subagents defined as Markdown agents in `$TRAE_HOME/agents/` or `.trae/agents/`, or as `[agents.<name>]` TOML declarations in `.trae/traecli.toml`, carrying model and effort only through fields the installed schema exposes, under **TRAE CLI routes** | `trae-cli exec` |

**Source order.** Each family checks its sources in this order (see **Selecting who runs a role**):

- **Claude-family models**: Claude Code → Grok Build → Devin → Antigravity.
- **GPT-family models**: Codex → Devin → TRAE CLI.
- **Gemini-family models**: Antigravity → Grok Build → Devin.

**Route order.** A source's place in a family's **Source order** ranks all of that source's routes, in-product and CLI alike. Within one source, its in-product routes rank above its headless CLI: dispatch through an in-product route whenever one can carry the assignment, and use the source's CLI only when none can (step 7). The in-product mechanism of the host you are running in is a route of the host's source and nothing more, so it ranks wherever that source ranks: after every route of a source placed before it, and before every route of a source placed after it. For example, when a family's order puts the host's own source first, its roles run through the host's native subagent or workflow tools rather than the host's CLI; when the order puts another source first, its roles run through that source's CLI even though the host's native tools could run the model.

**Mode-only routes.** A mode-only route lets the caller pick a product mode that bundles model, effort and speed, but not a model or an effort; Devin child sessions are one. It is never a source's in-product mechanism. For an advisor, **Advisor model** in `advisor.md` says when one runs; for any other role, step 4 of **Selecting who runs a role** does.

**Availability.** Apply these rules to every source and route:

- Resolve routes from the current host's exposed tools, permissions and installed CLI help. Tool names, arguments and commands in this skill describe supported routes, not capabilities every host provides. Check that the host exposes a selected tool and its fields before using them.
- Honor concurrency and fork limits. A host without shell execution cannot use a CLI route; one without writable configuration cannot create file-based custom definitions.
- Carry the brief and required files through the chosen route, and verify the child can access them instead of assuming a shared filesystem or inherited tools, credentials and network.
- Resolve the executable in the invocation's actual environment, including any configured wrapper, and verify its supported syntax.
- Check a supported credential route with that invocation's provider, configuration and transport. Saved-login status alone does not establish availability. Do not assume installed CLIs, credentials, internet access or a proxy from another machine.
- Use only already authorized setup and network routes: availability checks do not authorize installation, login or changes to provider, permission or proxy configuration. Diagnose credential and transport failures separately, and retry a failed catalog request through an already authorized network or proxy route where available.

**Custom definitions.** On Claude Code, Codex, Grok Build, Antigravity and TRAE CLI, create or alter a project definition only when that repository change is already authorized; otherwise use another available route. Each source's routes name its user scope for generated definitions.

**Leaf delegates.** In a leaf's brief, prohibit every delegation route, including native subagent and workflow tools, `swarm` and CLIs. On Claude Code, Grok Build, Antigravity and TRAE CLI, also disable the native delegation tools as their routes describe.

### Claude Code routes

- Use a bare `Agent` call when it can carry the assignment under step 7 of **Selecting who runs a role**. Otherwise use `Workflow`, where **`Workflow` opt-in** holds, or a custom subagent dispatched through `Agent`'s `subagent_type`, and `claude -p` when neither can carry the assignment. Check that `CLAUDE_CODE_SUBAGENT_MODEL_FORCE`, and any workflow-specific model override that the installed build documents, does not make the selected tool ignore the per-agent model.
- **`Workflow` opt-in. This skill requires explicit opt-in for `Workflow`, separately from the host's availability and permission checks.** Opt-in starts when the user invokes or names this skill (for example `/conductor`), asks for subagents or a workflow, or enables Claude Code's ultracode mode. It stays in force for later tasks in the session and covers a workflow of any size, a single agent included. Loading this skill yourself does not establish opt-in.
- Write each generated definition to `agents/<name>.md` under the active user configuration directory, one file per model and effort pair. `CLAUDE_CONFIG_DIR` can relocate that directory; `~/.claude/agents/<name>.md` is the conventional default, not a fixed destination. Verify that the directory is writable and loaded by the session. You may select an existing project `.claude/agents/` definition. Verify scope and name precedence so the intended definition wins.
- Put the required `name` and `description`, the `model`, and any `effort` that **Selecting who runs a role** sets in the frontmatter, and pass the brief as the `Agent` prompt. For a leaf, deny the available native delegation tools through the supported tool restrictions (`disallowedTools: Agent, Workflow` on hosts with those tools).
- Before dispatch, check that the updated definition is discoverable. Claude Code watches existing user-scope and project agent directories and uses edits on the next delegation; restart when the directory did not exist at session start. Directories added by `--add-dir` or `/add-dir` are not watched, and `--disable-slash-commands` disables these watchers. Verify reload support for the running version; if a restart is unavailable, use another available route.

### Codex routes

- Inspect the current host's launcher schema and configuration format. Carry the model and any effort that **Selecting who runs a role** sets through the exposed launcher fields, such as `model` and `reasoning_effort`, or through the fields `model` and `model_reasoning_effort` of a supported TOML custom agent.
- Resolve custom-agent discovery against the active user configuration root and project scope, and include that version's required fields. Keep generated definitions in a writable user scope that the session loads. Hosts supporting the current standalone custom-agent discovery format require `name`, `description` and `developer_instructions` in each file; do not impose that manifest on a host using a different TOML role-config format.
- Fork controls vary by host. Use `fork_turns: "none"` or a positive history count only when the schema exposes those forms and requires them for overrides. A host requires them only where it specifies that full-history forks inherit the parent's settings and reject overrides. Do not translate them into an unsupported argument on another host.

### Grok Build routes

- Grok Build has two in-product routes: `Task`-tool subagents in the desktop app's Agents Window, and the terminal product's `spawn_subagent` tool. When a host exposes both, take the Agents Window first, because its frontmatter can carry effort and speed.
- In the Agents Window, keep generated definitions in the user scope `~/.grok/agents/`. Project definitions live in `.grok/agents/`. The Agents Window loads both only while its setting that includes third-party configs is on: the route qualifies only with that setting on, and after writing a definition, confirm that the window lists it before dispatching. Set the frontmatter `model` to the selected ID followed by one bracket expression that holds every parameter the dispatch sets, such as `<model-id>[effort=high,fast=false]`, never leaving it at its default, `inherit`. Check the installed Agents Window for the effort and speed parameters the selected model supports: include the effort parameter only when **Selecting who runs a role** sets effort, and the verified Standard or Fast form for the speed request.
- On the terminal route, pass the selected ID in the `model` argument of `spawn_subagent`; the tool hides that argument under some settings, so check that it is exposed. Otherwise use a verified model override, such as a persona's or role's `model`. `spawn_subagent` takes no persona argument: a persona reaches a child through subagent resolution and roles, so set effort through a persona's `reasoning_effort` only after verifying on the installed build that the resolution applies that persona to the spawn. When a persona applies, a spawn-time override, then a role default, then the persona default, then the parent session decide the model and effort. A route that cannot establish an effort that step 6 of **Selecting who runs a role** sets, or the speed request, does not qualify under steps 5 and 7 of that procedure. Keep generated definitions in the user scopes `$GROK_HOME/agents/` and `$GROK_HOME/personas/`, where `GROK_HOME` defaults to `~/.grok`. Project definitions live in `.grok/agents/`, `.grok/personas/` and `.grok/roles/`.
- **Leaf.** For a `grok -p` leaf, pass `--no-subagents` and set `GROK_WORKFLOWS=0` in the child's environment, which remove the tools that start subagents and workflows. Apply both only when the assignment requires a leaf. The child can still load installed skills, so the brief's prohibition on every delegation route stays required. For a native leaf, verify that the installed host disables both subagent launch and workflow launch for the child, which are separate controls, and use another eligible route when either stays available.
- **Serving model.** Check once which model served each role: in the Agents Window from its task card, on the terminal route from the child's transcript or other run evidence, after verifying what the model it displays represents, and on `grok -p` from the run output as **Grok Build: `grok -p`** in `cli-dispatch.md` directs. The Agents Window can run a compatible model instead of the configured one when an administrator blocks that model, the account's plan does not offer it, or legacy Max Mode is off. Treat a different serving model as established only when that evidence identifies it; where it cannot establish the serving model, treat the model as unverified. A verified mismatch is a failed dispatch of the requested model under **Failure at run time**, or for an advisor under step 5 of **Advisor model** in `advisor.md`, and the substitute never fills the role. Report a verified mismatch between the requested and the serving model separately from the role line.

### Antigravity routes

- When `swarm` is exposed and authorized, call it with `action: "models"` to inspect the available picker models and `action: "add"` with an explicit `model` entry, which encodes the model's effort level.
- `invoke_subagent` (`Model`), custom-agent files (`model`) and `run_workflow` (`agent(..., model=...)`) accept only coarse tier strings (such as `inherit`, `flash_lite`, `flash`, `pro`), not concrete model IDs or effort tokens; `define_subagent` exposes no model parameter. Use `inherit` only when the parent session already runs the role's exact assigned model, effort and speed, and never use a coarse tier token to approximate an assigned model.
- When no in-product route can carry the assignment, use `agy -p`.
- For a leaf, disable delegation tools where supported: `EnableSubagentTools: false` on `define_subagent`, or an explicit verified `tools` allowlist omitting delegation tools on custom agents.
- Keep generated custom-agent definitions in the writable user scope `~/.gemini/config/agents/`. Project definitions live in `.agents/agents/`.

### TRAE CLI routes

- Inspect the installed host's native subagent launcher, its agent discovery, and its Markdown frontmatter and TOML agent schema. Judge the native route's eligibility and its ability to set effort under step 2 of **Selecting who runs a role**, and resolve the effort level at step 6. At step 7, take the native route first when it can carry the chosen version, any effort step 6 sets and the speed request, and otherwise `trae-cli exec` when it can carry them; when neither route can establish the authorized speed request, apply **Carrying the request**.
- Keep generated definitions in the writable user scope `$TRAE_HOME/agents/<name>.md`, where `TRAE_HOME` defaults to `~/.trae`, and verify that the session loads that directory. Project definitions live in `.trae/agents/<name>.md` or as `[agents.<name>]` in `.trae/traecli.toml`, which loads only when the project directory is trusted. Verify scope, discovery and name precedence so the intended definition wins.
- **Leaf.** Apply this rule only when the assignment requires a leaf. Observed builds ignore the frontmatter keys `tools` and `disallowed_tools`/`disallowedTools` and print a warning. Treat the removal of a native child's delegation tools as unverified until the installed host establishes it, and use another eligible route when native delegation stays available. For a `trae-cli exec` leaf, pass the `<leaf-flags>` that **Permissions** under **TRAE CLI: `trae-cli exec`** in `cli-dispatch.md` defines. On either route, the brief's prohibition covers every delegation route, including native subagent tools, workflows, schedule tools, skills and external CLIs.

## Mapping to dispatch fields

- Map each assignment to the platform's fields: `model`, `subagent_type`, `effort`, `reasoning_effort`, or an effort level encoded in the model ID.
- On a mode-only route (see **Subagent sources**), map a delegated role to the product mode by applying the tier edges to the product's own description of its modes: use the standard full-capability mode, never a light or cheap mode (too-cheap edge), a premium mode above it (too-expensive edge) or a mode whose place stays unclear. **Advisor model** in `advisor.md` sets an advisor's mode.
- Never use a mode that exists mainly for speed unless the user's explicit speed instruction authorizes its serving tier, with a scope covering every model or naming that mode (see **Speed modes**).

## Workspaces for concurrent writers

Give every CLI reviewer or verifier that runs code the disposable workspace **Reviewers running code** in `cli-dispatch.md` requires. When other concurrent writers would conflict in the shared tree or a shared build or environment lock limits parallel work, and a worktree costs less to set up than the parallelism it buys, give each of those writing strands its own `git worktree` and record where each one is. A worktree holds tracked content only, so dependencies and other ignored files do not come across. Every other strand works in the shared tree, where writers run concurrently when their files do not overlap.

## Reporting

Fill the slots when you first write a subagent's role line under **Role line** in `SKILL.md`, with what the dispatch carried or, before the call, with what the prepared call carries. Report a difference between the requested and the actual serving tier, or between the effort the role line shows and the effective effort, separately from the role line, and only when evidence establishes it.

- **Role**: a short label for what the subagent does, `Advisor` for an advisor.
- **Model**: the model's name with its version, not its ID or an alias. For a dispatch that carried a mode instead of a model, the product name and the mode, such as "Devin Normal", with no separate speed slot when the mode carried the speed request.
- **Effort**: the level the dispatch carries, an explicit override included, written Low, Medium, High, xHigh, Max or Ultra. If a known cap lowers that level when you first write the role line, show the effective level. Left out when the dispatch carries no effort.
- **Fast or Ultrafast**: the mode the dispatch requested for that subagent; left out for Standard or an unestablished request.
- **Route**: left out when the call goes through the host's own in-product subagent mechanism, whatever the host calls it; otherwise, for a headless command line, "<source> CLI", or "<source>" alone when the source's name already ends in "CLI", such as "TRAE CLI"; for any other interface, the product name plus the kind of interface; never a command, flag or internal tool identifier.
- **Tags**: comma-separated, only those that apply:
  - "fallback model": the subagent's family is outside the row's original choices, and at least one original choice had a source present but did not qualify under step 2 of **Selecting who runs a role** for that dispatch. The original choices are the first choice on a single-family row and the first two choices on a two-family row.
  - "Fast unavailable" or "Ultrafast unavailable": the selected mode could not be requested for that subagent on the source carrying it.

For example: "Reviewer: <model> xHigh via <source> CLI", "Reviewer: <model> High (fallback model)", "Designer: <model> High", "Researcher: Devin Normal via Devin child session".

## Dispatch check

At the **Self-check** in `SKILL.md`, apply each item to every applicable role and dispatch of the task, including a required role that could not launch. Honor any override that **Model selection** in `SKILL.md` authorizes for the rule an item checks.

- [ ] Every role other than an advisor, a reviewer, a verifier, a review or an audit followed **Task types**.
- [ ] Every reviewer, verifier, review and audit followed **Review routing and verdicts**.
- [ ] For each applicable role other than an advisor, you selected the dispatch, or reported that the role cannot be dispatched, under **Selecting who runs a role**.
- [ ] No role other than an advisor used a tier **Tiers.** forbids.
- [ ] Every subagent call set its parameters as **Model selection** in `SKILL.md` directs.
- [ ] Every assignment and mode was mapped as **Mapping to dispatch fields** directs.
- [ ] Every CLI model selection and retry followed **Model and effort** in **Rules for every CLI** in `cli-dispatch.md`.
- [ ] Every role followed **Speed modes**, including when no speed request could be established, and no dispatch accepted an unauthorized inherited tier.
- [ ] Role lines and reports of serving or effort differences followed **Reporting**.
