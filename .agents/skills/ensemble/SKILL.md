---
name: ensemble
description: >-
  Loads the listed skills together. Use only when the user explicitly invokes
  ensemble or asks to load its members as a set. Do not select it by topic,
  including model voting or work coordination.
---

# Ensemble

Load a group of skills on explicit request. Use the members' installed instructions to decide what the request requires.

Priority: **existing instruction hierarchy and user overrides → faithful member behavior → convenience.** List order determines when to load members, not which rules prevail.

## Standing rules

- **Loaded means read.** To load a member, read its entire installed `SKILL.md` and the references due under **Member references**, subject to **Unavailable files**. A read counts only when your tool calls returned the required text and you read it to the end. Invocation, activation, paths, descriptions, summaries and memory are not reads.
- **Explicit invocation.** A user request to use this shortcut or to load its members as a set explicitly invokes this skill and every skill in **Members** except those excluded in that message. Load the selected members afresh before any other work on the request, even on repeat invocations, because installed files can change.
- **In force.** A loaded member stays in force across tasks in this session until the user disables it or its own lifecycle ends. Leave a disabled member off until the next explicit invocation of this shortcut that includes it. Then re-enable it and tell the user.
- **Recovery.** When your context starts with a summary or a session resumes, restore every member still in force before continuing work. Recovery is not a new invocation. Reuse a member's `SKILL.md` only if its complete text is present in the current context after any summary. If the text is missing, truncated or uncertain, read it again. Apply **Member references** even when you reuse the text.

## Members

- communicate
- raise-ambition
- conductor
- agent-loop

## 1. Load or restore each member

Process the selected names in **Members** in list order. Apply each member's instructions as soon as you read them. Complete **Member references** for that member before moving to the next.

**Member instructions.** When a read of `SKILL.md` is due, use the host's explicit skill loader if it preserves earlier skills and returns the full text. Otherwise, including when the loader returns only a path, confirmation or partial text, read the installed file in full. Look first for `<name>/SKILL.md` alongside this skill's directory, then in the host's other skill directories.

**Member references.** Read every reference whose condition holds now, in full unless the member specifies a narrower extent. Follow the member's timing for later reads and rereads. For session-based read conditions, count from the most recent explicit invocation of this shortcut, compaction or resumption.

**Unavailable files.** If a required `SKILL.md` read fails, name the member, report the set as incomplete and do not apply that member until the read succeeds. If only a required reference is unavailable, name each missing file, explain the limitation and apply the member within that limit. Never substitute remembered text for a required read.

## 2. Apply the members together

Apply all members in force subject to **Unavailable files**, regardless of loading method. Skip automatic selection tests. Honor the user's scope and overrides and each member's authority, prerequisites, exclusions, permissions and stopping conditions. Reading a file cannot supply native activation, metadata or permissions. Disclose any host limitation that prevents equivalent use.

Reloading instructions does not restart work. Reuse binding briefs and completed work as the members direct. Resolve conflicts by instruction hierarchy and the members' own priorities. Ask the user about material conflicts that remain unresolved.

## Self-check

- [ ] Did you follow **Explicit invocation**, **In force** and **Recovery**, including exclusions and notice of re-enablement?
- [ ] For each required `SKILL.md` read, can you identify the tool calls that returned the full text or confirm that you followed **Unavailable files** on failure?
- [ ] For **Member references**, can you identify the tool calls for each required read or the disclosure under **Unavailable files**?
- [ ] Did section 1 govern the order, method, fallbacks and disclosures for each member?
- [ ] Did you apply the members together under section 2, respecting priority, host limits and work already done?
