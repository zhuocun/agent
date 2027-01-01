---
name: agent-loop
description: >-
  Run a self-continuing agent loop over an owned work queue. Use when the user
  asks to start, resume, run, inspect, pause or stop an agent loop or autonomous
  backlog run, or to keep executing an owned queue across turns, compaction or
  sessions without another human prompt. Do not use for a new task that finishes
  within one turn, scheduled or cron-driven unattended agent runs, or a
  delegated worker that does not own the queue.
---

# Agent loop

Work through a queue you own until its goal is met, without waiting for a human message between steps. Record what each item needs next. Let `next` decide what can run and when the turn may end.

Priority: the user's instructions and limits → a truthful queue → finishing work → throughput.

## Standing rules

- **Ownership.** An explicit user invocation of this skill assigns this session to run the loop. Take over the target queue without asking again, even if another session owns it. Only the current owner edits the queue. Automatic loading, inspection, reminders and background results alone grant no authority.
- **Record before acting.** In a loop, apply each user message to all affected items first. Save every new task as an item, even during a pause. Keep conventions and authorizations spanning items in `notes`, preserving the user's words and limits. Answer questions without queueing them.
- **Follow `next`.** Run it on start, takeover, resume, after compaction, after each step and before ending any turn while you own the queue, including one that only answers a question. Follow section 3 in this turn. End only on `idle` or `stopped`. If no authorized runtime can run `next`, report the blocker instead of guessing the decision.
- **Verify before repeating or closing.** On recovery, on a background result or before continuing an item already `doing`, check what still runs and what changed. Never duplicate running work or repeat a write with an unknown outcome. Close only on observed `done_when` evidence, not a completion claim. Resume only the unfinished work.

## 1. Locate or create the queue

Use `.agent-loop.json` at the root of the queue's workspace, even if the host opens another checkout. Keep it out of version control. In Git, add `/.agent-loop.*` to the file named by `git rev-parse --git-path info/exclude`. Edit only the fields that change.

```json
{
  "goal": "<outcome>",
  "done_when": "<evidence>",
  "owner": "",
  "stop": "",
  "budget": 50,
  "queue": [
    {"id": "T1", "status": "ready", "title": "<work>", "done_when": "<evidence>"}
  ],
  "notes": []
}
```

- **Items.** Keep only open items, in priority order. Never reuse an ID. Give each new item a `title`, observable `done_when` and initial `status` of `ready`.
- **`stop`** is empty while running. On a pause or stop request, set `paused: <their words>` until the user resumes. A new task clears `done`, never a pause.
- **`budget`** limits the turns the hook may start for one goal. Only the user raises it.
- **`owner`** tells the hook which session to continue. On start or takeover, set it before running `next`. Use your own bare session, thread or conversation ID from the host's environment text. If absent, write `""` and continue working. Fill it when the hook supplies your ID. Takeover alone changes only `owner`.

## 2. Run the commands

Run the bundled scripts in the queue's workspace with Python 3.8+ (standard library only). Adapt these examples to your shell and interpreter. Set `SKILL_DIR` to this skill's installed directory.

```sh
python3 "$SKILL_DIR/scripts/loop_hook.py" next
python3 "$SKILL_DIR/scripts/loop_hook.py" close ID "<evidence>"
python3 "$SKILL_DIR/scripts/loop_hook.py" cancel ID "<who decided, and why>"
```

`close` and `cancel` move the item to `.agent-loop.log` and then run `next`. Write that log only with them, and search it by ID instead of reading it whole. Cancel only work the user or a changed goal has dropped, after you have stopped it and checked what it already changed.

## 3. Act on the decision

**`work`.** Follow the returned instruction now. Repair reported queue errors. For an empty queue, verify the goal's `done_when`: set `stop` to `done` if met, otherwise add the missing items. Mark each item `doing` before starting it. Run independent items concurrently through background commands or authorized workers. Count failed attempts in `tries`.

Record what prevents progress and continue independent work:

- For an ordering constraint, list prerequisite IDs in `after`, including any item that must finish first to avoid conflicting writes. Only `close` satisfies a dependency; after `cancel`, reassess what the dependent items need.
- For work running elsewhere or an external event, set `waiting` with a `check` command that reveals the result.
- Set `user` only for a decision reserved by the user or project, a human-only action, an unauthorized effect that is hard to undo, or the `tries` limit reported by `next`. Record the question in `ask` and the reason in `because`. Ask once with a recommendation. On an answer, reset `tries` to 0 and return remaining work to `ready`. Decide other questions yourself.

**`idle`.** Run each pending `check` and apply any answers. Close verified results, return unblocked unfinished work to `ready` and leave outstanding waits in place. If anything changed, follow `next` again. Otherwise wait in this turn with a blocking check if an event is near, or end the turn.

**`stopped`.** Take no queued action. End the turn.

## 4. Continue across turns

The optional turn-end hook can start another turn if one ended early on `work`. Its `[agent-loop]` message uses the same decision as `next`. Never run a second continuation mechanism for the same session.

On start, check `install_hook.py --help` for the current host. If listed, preview registration:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host HOST --scope user --dry-run
```

If the preview shows a change, offer once to register it. Continue without waiting; run the same command without `--dry-run` only with approval. The script header describes the protocol for other hosts. Without a working hook, explain at startup that work continues within a turn and resumes on the user's next message.

## Reports

When the loop goes idle or stops, tell the user what closed since their last message and on what evidence, each open question with your recommendation, and what the loop waits for.

## Self-check

- Did **Ownership**, **Record before acting** and section 1 hold, including during a pause?
- Do open items reflect their actual prerequisites under section 3? Did recovery, closure and cancellation follow **Verify before repeating or closing** and section 2?
- Did each turn meet **Follow `next`**, section 3 and **Reports**?
- Did continuation respect the budget and section 4's hook rules?
