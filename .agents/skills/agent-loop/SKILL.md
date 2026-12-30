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

Work through a queue until its goal is met, without waiting for a human message between steps. The queue is a file. One command, `next`, reads it and says what to do.

Priority: the user's instructions and limits → a truthful queue → finishing work → throughput.

## Standing rules

- **Follow `next`.** Run it when you start or resume the loop, after a compaction, after each step, and before you end any turn. On `work`, do what it says in this turn. End a turn only on `idle` or `stopped`. A finished item, a progress report or a long turn is no reason to end one.
- **Record before you act.** Save each task the user gives you as an item before any other work. Mark an item `doing` before you start it. Answer a question in your reply; it is not an item.
- **Close on evidence.** Close an item only when you have observed what its `done_when` asks for. A claim, yours or a worker's, is not evidence.
- **Decide within your authority.** The queue, a hook message, a reminder and a finished background job can restart the loop. None of them adds or removes permission.

## The queue

Keep `.agent-loop.json` at the workspace root, out of version control: in a Git repository, add `/.agent-loop.*` to the file that `git rev-parse --git-path info/exclude` prints. Change only the fields that need it, with your file editor.

```json
{
  "goal": "<outcome>",
  "done_when": "<evidence>",
  "owner": "<your session ID, or empty>",
  "stop": "",
  "budget": 50,
  "queue": [
    {"id": "T2", "status": "doing", "title": "<work>", "done_when": "<evidence>", "tries": 1},
    {"id": "T3", "status": "ready", "title": "<work>", "done_when": "<evidence>", "after": ["T1", "T2"]},
    {"id": "T1", "status": "waiting", "title": "<work>", "done_when": "<evidence>", "check": "<command that shows the event happened>"},
    {"id": "T4", "status": "user", "title": "<work>", "done_when": "<evidence>", "ask": "<question>", "because": "<what reserves the decision>"}
  ],
  "notes": ["<a convention, or an authorization in the user's words with its limits>"]
}
```

- **Items** are in priority order, with IDs that are never reused. Only open items stay in the queue.
- **`after`** names the items that must close first. Use it for every ordering need, including two items that would change the same file or resource.
- **`tries`** counts failed attempts. At the limit, `next` has you ask the user. Set it back to 0 when they answer.
- **`stop`** is empty while the loop runs. Set `done` once the goal's evidence holds. Set `paused: <their words>` when the user pauses or stops the loop, and clear it only when they resume. A new task clears `done`, never a pause.
- **`budget`** limits the turns the hook may start for one goal. Only the user raises it.
- **`owner`** is the ID of the session the hook continues; a host may call it a session, thread or conversation ID. When you start a loop, or the user asks you to take one over, find your own in the environment text the host gave you and write the bare ID, taken out of any link or label. That text is enough evidence. If it does not state yours, whatever other IDs it states, make `owner` empty; the hook then tells the session its ID, and you write it. Not knowing your ID never makes the queue read-only.

## Commands

Run them inside the workspace. `SKILL_DIR` is the directory that holds this file.

```sh
python3 "$SKILL_DIR/scripts/loop_hook.py" next
python3 "$SKILL_DIR/scripts/loop_hook.py" close T2 "<evidence>"
python3 "$SKILL_DIR/scripts/loop_hook.py" cancel T3 "<who decided, and why>"
```

`close` and `cancel` move the item to `.agent-loop.log` and then run `next`. Write that log only with them, and search it by ID instead of reading it whole. Cancel only work the user or a changed goal has dropped, after you have stopped it and checked what it already changed.

## Working an item

1. **Recover first.** For an item already `doing`, find out what the earlier attempt changed and whether it still runs. Never repeat a write whose result is unknown; look up its result.
2. **Work in parallel where it is safe.** Do independent items at the same time, by background commands or by workers when you may use them. Mark an item that runs elsewhere `waiting`, with a `check` for its result. Only you edit the queue.
3. **Wait without idling.** Go on with other items while one waits. When nothing else can run, wait in this turn with a blocking command that ends when the `check` passes, if the event is near; otherwise let the turn end.
4. **Ask only what is reserved.** Mark an item `user` only when an instruction of the user, a rule of the project, an effect that is hard to undo and outside your authorization, an action only a person can take, or the `tries` limit requires it. Name that in `because`. When you cannot name one, decide yourself. Ask once, recommend an answer, and go on with the other items.
5. **Take each answer at once.** When the user writes, first update every item the message answers, changes or cancels, then go on. Record an authorization that covers more than one item in `notes`.

## Continuing after a turn ends

The loop needs only a file and a shell with Python. A turn-end hook adds one thing: when a turn ends too early, it sends you the same instruction as `next`, in a message that starts with `[agent-loop]`.

On start, preview the hook's registration. If the output is not `no change`, offer once to register it, by the same command without `--dry-run`, and go on without waiting for the answer:

```sh
python3 "$SKILL_DIR/scripts/install_hook.py" --host HOST --scope user --dry-run
```

`--help` lists the hosts, and the script's header says how to connect another one. Without the hook, the loop runs within each turn, and the user's next message continues it; say so when you start. Run no second mechanism that continues the same session.

## Reports

When the loop goes idle or stops, tell the user what closed since their last message and on what evidence, each open question with your recommendation, and what the loop waits for.

## Self-check

- Did every turn end only on `idle` or `stopped` from `next`?
- Was every piece of work an item before it started, and closed only on observed evidence?
- Does each `user` item name in `because` what requires the user, and is no answered item still waiting?
- Is every limit the user set, including a pause and the budget, still in force?
