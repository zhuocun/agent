---
name: ensemble
description: >-
  Load the maintained member skills when the user explicitly invokes ensemble or
  asks to load its member set, invoking every member again on each invocation even
  if it was invoked earlier. A skill-loading shortcut equivalent to explicitly
  invoking each member, not model voting or work coordination. Do not select it
  automatically from the task's subject.
---

# Ensemble

Load every member below as if the user had explicitly invoked each one, and keep the members in force for the rest of the session. In this skill, to invoke, load or restore a member is to read its installed instructions and its required reference files with tool calls, as **Loaded means read** defines; triggering or activating a skill without those reads loads nothing. Use the members' actual installed instructions, not copies of their rules in this skill. Each member remains independently usable.

Priority order: **existing instruction hierarchy and user overrides → faithful member behavior → convenience.** The list sets loading order, not authority between members.

## Standing rules

- **Loaded means read.** A member is loaded only when both of these hold. First, a tool call you made returned the full text of its installed `SKILL.md`, through the host's skill-loading tool or a file read, and you read that text to its end. Second, you made every read of its reference files that **Read member references** requires at that moment, each through a tool call that returned the file's text, or you disclosed a file you could not read as **Respect host limits** directs. None of these is a read: the invocation of this skill or of a member, a skill-loading call that returns a confirmation, a name or a file path without the instructions, a host's report that a skill is active, an entry in a list of available skills, a description, a summary of earlier turns, and your memory of a member or of a reference file.
- **Load on every invocation.** On each explicit invocation of this skill, including a repeat in the same session, load every member the user did not exclude in that message, as **Load the members** directs, before any other work on the request. Load a member again even if it was loaded earlier, because its installed files can change during a session.
- **Restore after a compaction or resumption.** When your context begins with a summary of earlier turns, or a session resumes, do this before the next step of the work. For each member in force, check whether its complete, untruncated `SKILL.md` appears in your context after the summary; load each member for which it does not, or for which you cannot tell. Then follow **Read member references** for every member in force, including a member whose `SKILL.md` you did not load again.
- **In force.** A member is in force from the invocation that loaded it until the user disables it or its own lifecycle ends, across every later task of the session. Do not re-enable a member the user disabled until the next explicit invocation of this skill; that invocation re-enables it, and you say so, unless the user excludes it in the same message.

## Members

- communicate
- raise-ambition
- conductor
- agent-loop

## Procedure

1. **Load the members.** Take the members in list order and resolve only the listed names against installed skills. Load each with the host's explicit skill-loading tool when that tool returns the member's instructions and keeps the skills loaded earlier. Otherwise read the member's `SKILL.md` in full with a file read: look first for `<name>/SKILL.md` beside this skill's directory, then in the host's other skill directories. When a call returns a file path, a confirmation or anything else short of the member's full instructions, read the member's `SKILL.md` in full with a file read. Apply each member's instructions as soon as you have read them, then follow **Read member references** for that member before you load the next one.

2. **Read member references.** Read each of the member's reference files whose read condition, as the member states it, holds at that moment, and follow the member's stated timing for each later read, including a reread of a file already read. Read each such file in full unless the member states a narrower extent. Where a read condition counts from a session, such as a first use in a session, start the count at the latest explicit invocation of this skill, compaction or resumption.

3. **Respect host limits.** Consider all members together, whichever way each was loaded. A file read does not create native activation, metadata or permissions. Disclose any host limit that prevents equivalent use. If a member is missing or unreadable, name it and do not claim complete activation. If you cannot read a reference file that **Read member references** requires, name it and disclose the resulting limit on applying the member. Do not substitute remembered text for a required load or read.

4. **Apply as directly invoked.** Do not re-filter this explicit request through automatic selection triggers. Honor each member's substantive prerequisites, exclusions and permissions. Preserve the user's task scope and overrides, and each member's own authority, lifecycle and conditions for stopping. Loading a member again restores its instructions; its own rules decide what the current request needs, so reuse an existing binding brief and completed work under those rules rather than creating a second brief or repeating finished steps. Resolve conflicts through the existing instruction hierarchy and the members' own priorities; ask the user about genuinely unresolved material conflicts.

## Self-check

- [ ] **Loaded means read**, **Load on every invocation** and **Restore after a compaction or resumption**: for each member in force, you can name the tool call that returned its `SKILL.md` for each load these rules require.
- [ ] **Read member references**: for each member in force, you can name the tool call that returned each reference file the rule required you to read, or you disclosed the file as **Respect host limits** directs.
- [ ] **In force**: no member the user disabled was applied or re-enabled outside the rule's conditions.
- [ ] **Load the members** and **Respect host limits** were followed whenever each rule applied, under its stated conditions and fallbacks.
- [ ] **Apply as directly invoked**: applicable member instructions are considered together as explicit invocations, without inventing native capabilities, authority or list-order precedence.
