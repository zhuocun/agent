---
name: skill-optimize
description: >-
  Creates, reviews and optimizes agent skills for reliable routing and execution.
  Use when authoring a SKILL.md, auditing skill instructions, or improving a
  skill's clarity, structure, scope or behavior. Do not use for ordinary prose
  editing, application code review, or runtime configuration unrelated to skill
  instructions.
---

# Skill Optimize

Create and revise skills that an agent can select correctly and execute reliably. Follow applicable instructions and the user's authorized scope; preserve intended behavior unless the task calls for a change. Optimize useful, reliable guidance per word, with this priority: correct behavior → clear routing and execution → independent composition → concise expression.

## Reference files

Read each file in full when its condition first holds, before applying its rules, and again after a compaction while the condition holds.

- [Repository workflow](references/repository-workflow.md) (distribution, validation, commit and merge procedures): in a checkout of the `agent-skills`, `agent` or `pulse` repository, you are about to edit a skill, run skill validation, sync or verify a distributed copy, commit or publish a skill change, or monitor the checks of a skill pull request, or you started that work in this task and part of it is unfinished.
- [Reference files](references/reference-files.md) (placement of pointers, wording of read conditions, division of content, read tests): you are about to add, edit or assess a pointer to a reference file, a file under `references/`, or a body summary of a rule that such a file holds, or to move text between `SKILL.md` and such a file, or you started that work in this task and part of it is unfinished.
- [Behavior testing](references/behavior-testing.md) (cases, readers, judges, reporting): you are about to build the cases for a comparison of a revised skill with its previous version, or you started that comparison in this task and it is unfinished.

## 1. Establish the contract

Read the target skill, relevant source requirements and applicable project conventions. Identify the intended outcome, triggering requests, exclusions, required decisions and observable completion conditions. For an existing skill, distinguish behavior to preserve from behavior the user wants changed. Classify each proposed edit as creation, clarification, reorganization, behavior-neutral shortening or intentional behavior change; make changes in the final category deliberately and within scope.

Keep portable instructions in the core and environment-specific procedures in a scoped reference. [Repository workflow](references/repository-workflow.md) holds the procedures for the `agent-skills`, `agent` and `pulse` repositories.

## 2. Shape the routing and structure

Give the skill a short, descriptive name of 1–64 lowercase ASCII letters, digits and single hyphens, not starting or ending with a hyphen. Use one directory per skill, with `SKILL.md` and, when the skill needs them, `references/`, `scripts/`, `assets/` or `agents/` directories. Match the directory name to the frontmatter `name`.

Write YAML frontmatter with non-empty string values for `name` and `description`; other keys may be present, and an optional `compatibility` value has 1–500 characters. Keep the description at most 1024 characters with no `<` or `>`, which some hosts display as HTML entities, and limit it to what the skill does and when to use it. Open it with the key use case and its trigger words, because a host may shorten or drop descriptions when many skills are installed; then include the other triggers, keywords and exclusions that route requests, with a “Use when…” clause and, where over-application is likely, a “Do not use for…” clause describing excluded domains. Put operating rules, output requirements and rationale in the body. Use a folded `>-` scalar when punctuation could make a bare description unsafe to parse.

Open the body with an H1 and one paragraph defining the skill's role, and state the priority order where objectives compete. Put the rules that must hold for the whole task directly after the role statement and priority order, worded as standing rules rather than one-time steps, because a host may re-attach only the start of a long skill after compaction. Organize the remaining execution as numbered passes or failure modes, and end with `## Self-check`.

Keep `SKILL.md` at most 500 lines and its body under 5,000 tokens, because a host may re-attach only the first 5,000 tokens of a skill after compaction, and a longer body then loses its end, including the Self-check. Move material the agent needs only in some cases into reference files. Keep in `SKILL.md` every output form the agent must produce, any precedence each form takes over other loaded instructions and standing preferences, and every limit that holds even against a user request, because an agent may not open a reference file. Point to every reference file directly from `SKILL.md`, by a relative link or by its `references/` path in inline code, not only from another reference file. Word each pointer as a standing rule that says when to read the file in full, or the sections it names, and to read it again after a compaction. [Reference files](references/reference-files.md) holds the detailed rules for pointer placement, read conditions and body summaries. Make every relative link in the skill's files resolve to an existing file. Start a reference file longer than 100 lines with a table of contents: a list, before its first `## ` heading, that links to the anchor of each of its `## ` headings.

Make each bundled script run unattended: state its interpreter and dependencies, and take input from arguments, environment variables, files or stdin, never from an interactive prompt. On failure, report in the form the script's caller reads: when an agent runs it, a message that says what went wrong, what was expected and what to try; when a host runs it under a fixed protocol, the output that protocol defines. Ship tests with the script.

## 3. Make execution unambiguous and independent

Write imperative, concrete, self-contained instructions for the executing agent. Give each sentence one reading; use one term for each concept throughout the skill, prefer standard professional terms to coined jargon, and include reasons only when they help the agent apply a rule. Express source requirements as operating rules; keep maintainer notes, provenance and attribution outside the skill body.

Make an ordinary skill work with no other skill loaded and compose without conflicting responsibilities. Do not name another skill, rely on its terminology or output, or add rules for its cases; describe exclusions by domain. A skill-loading shortcut may name its declared members on explicit request only when applicable project instructions authorize that exception. Keep skills whose subject is not software-specific usable outside software. Review agent instructions against their execution contract rather than applying a prose-editing procedure that excludes them.

## 4. Consolidate and revise whole rules

State each rule once, with its exceptions attached. When a rule depends on another rule, list or table that can change, refer to it by its section title or bold label and word the dependency so it holds whatever that part comes to contain; do not repeat its current content or base the rule, its reasons or its examples on that content. For example, write “a source's place in the source order ranks all of its routes,” not “the host's own tools rank after the Claude Code CLI because Claude Code is listed first.” Make each Self-check line check its rule exactly, no stricter and no looser, without restating the rule as a second instruction. Refer to a section title, bold label or stable pass number instead of a relative position such as “the last rule.”

When changing a rule, rewrite the complete rule so it reads as a coherent instruction. Remove wording that answers an earlier version, such as “no longer” or “not X but Y.” When relaxing a rule, admit only the intended new cases and retain limiting terms such as “only.”

For example, to extend “Use tables only to compare structured attributes” to timelines, write “Use tables only to compare structured attributes or present timelines.”

Treat a cut as behavior-neutral only if removing the text changes no routing, decision, constraint, exception or completion condition. Retain words that carry those distinctions. Handle any resulting behavior change under the classification in pass 1.

## 5. Make rules sufficient before adding examples

State the method and decision criteria before illustrating them. Delete the examples mentally: the instructions alone must still produce the intended result. Use a small number of examples to resolve likely misreadings rather than substitute for a method.

Give each register- or genre-conditional exception a positive example in the permitted register or genre, showing the standard that still applies. For example: “Use neutral wording; in promotional copy, a brief imperative call to action is allowed if it makes no unsupported claim. ✓ Promotional copy: ‘Explore the collection.’”

## 6. Verify facts and claimed effects

Check every tool or product fact against current documentation or observed behavior. Choose a model, tool or product mode by a stable property, such as its position in the provider's current lineup, and define a fallback when nothing qualifies. Do not embed a temporary product ranking as a permanent instruction.

Validate applicable schema and repository constraints, then review whether the instructions preserve the contract from pass 1. Claim improved routing or behavior only from a comparison of the revised and previous versions, each in a fresh context, on held-out cases the editor has not seen. For routing, give evaluators only the descriptions and requests, including near-miss requests that must not route to the skill; for execution, give fresh readers only the relevant skill and scenarios. Run each case more than once, on each model the skill is expected to run with, because results vary between runs and models. Keep conditions comparable and evaluate against the same expected outcomes. Build and run the comparison as [Behavior testing](references/behavior-testing.md) directs. Equal results show only no regression on those cases. Without such evidence, describe the edits and completed checks without claiming behavioral improvement; a new skill has no previous version to outperform.

## Self-check

- **Reference files:** Did you follow the read rule in **Reference files** for each file whose condition held?
- **Contract:** Does each change match pass 1's intended behavior, classification and authorized scope, with local procedures scoped to their reference?
- **Routing and structure:** Does the artifact satisfy pass 2's naming, layout, metadata, description, body order, line and token limits, content kept in `SKILL.md`, reference pointers, link resolution, tables of contents, and script requirements?
- **Execution and composition:** Can an agent apply pass 3's instructions unambiguously and independently in the intended domains?
- **Rule integrity:** Are pass 4's rules stated once, exceptions attached, Self-check lines checking their rules exactly without restating them, references stable, each dependency on a rule, list or table that can change made by its label and worded to hold whatever that part comes to contain, without repeating its current content or basing the rule, its reasons or its examples on that content, and whole-rule revisions complete? Do cuts claimed behavior-neutral leave routing, decisions, constraints, exceptions and completion conditions unchanged, and are behavior-changing removals deliberate, classified under pass 1 and within authorized scope?
- **Examples:** Does the method remain sufficient without examples, and does each conditional exception covered by pass 5 have its positive example?
- **Evidence:** Are pass 6's facts current, applicable checks complete, any behavior comparison run as [Behavior testing](references/behavior-testing.md) directs, and effect claims limited to what the evidence establishes?
