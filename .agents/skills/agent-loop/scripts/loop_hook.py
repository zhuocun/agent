#!/usr/bin/env python3
"""Decide what an agent loop does next, for the agent and for its turn-end hook.

Usage, from the workspace that holds .agent-loop.json:
  loop_hook.py next                 print the next step: work, idle or stopped
  loop_hook.py close ID EVIDENCE    move a finished item to the log, then `next`
  loop_hook.py cancel ID REASON     move a cancelled item to the log, then `next`
  loop_hook.py hook                 answer one turn-end event (JSON on stdin)

The hook asks for another turn only when `next` prints work, only in the
session that owns the loop, and only within the budget. It always exits 0 and
prints one JSON object: {} lets the turn end; {"decision": ..., "reason": ...}
starts another turn with the reason as its message. The agent commands exit 2
on an error, with the reason on stderr.

A host can report a folder other than the one that holds the session's queue,
such as another checkout. So the agent commands record where each owner's queue
is, in ~/.local/state/agent-loop ($XDG_STATE_HOME/agent-loop when set), and the
hook looks there when the session owns no queue in the reported folders.

Python 3.8 or later, standard library only.
"""
import hashlib
import json
import os
import shutil
import sys
import tempfile
import time

STATE, LOG, COUNT = ".agent-loop.json", ".agent-loop.log", ".agent-loop.hook.json"
STATUSES = ("doing", "ready", "waiting", "user")
ROOT_VARIABLES = ("DEVIN_PROJECT_DIR", "CLAUDE_PROJECT_DIR", "GROK_WORKSPACE_ROOT")
BUDGET, TRIES, SHOWN = 50, 3, 5
LOGGED = "%s is already %s in the log: remove it from the queue, or give new work a new ID"
SAME_TURN = 1  # Seconds in which a second hook call belongs to the same turn end.


class Failure(Exception):
    """A command the agent must correct: what is wrong and what to try."""


def find(folder):
    """The state file in folder or a parent, up to the repository top."""
    folder = os.path.abspath(folder)
    while True:
        path = os.path.join(folder, STATE)
        if os.path.isfile(path):
            return os.path.realpath(path)
        parent = os.path.dirname(folder)
        if parent == folder or os.path.exists(os.path.join(folder, ".git")):
            return None
        folder = parent


def beside(path, name):
    return os.path.join(os.path.dirname(path), name)


def load(path):
    """The JSON object in a file, {} when the file does not exist."""
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as handle:
        try:
            data = json.load(handle)
        except ValueError as error:
            raise ValueError("it is not valid JSON: %s" % error)
    if not isinstance(data, dict):
        raise ValueError("it is not a JSON object")
    return data


def save(path, data):
    """Write the JSON file atomically, keeping its permission bits."""
    fd, temporary = tempfile.mkstemp(prefix=".agent-loop.", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
        if os.path.exists(path):
            shutil.copymode(path, temporary)
        os.replace(temporary, path)
    except BaseException:
        os.unlink(temporary)
        raise


def record(session):
    """The file that says where the session's queue is."""
    base = os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state")
    if not isinstance(session, str) or not os.path.isabs(base):
        raise ValueError("no place for a record")
    name = hashlib.sha256(session.encode()).hexdigest() + ".json"
    return os.path.join(base, "agent-loop", name)


def remember(session, path):
    """Record where the session's queue is; without the record, the reported folder still works."""
    try:
        os.makedirs(os.path.dirname(record(session)), exist_ok=True)
        save(record(session), {"queue": path})
    except (OSError, ValueError):
        pass


def owns(session, path):
    """Whether the session owns the queue, by the hook's last count if the file is broken."""
    for source in (path, beside(path, COUNT)):
        try:
            return load(source).get("owner") == session
        except ValueError:
            pass
    return False


def recorded(session):
    """The recorded queue of the session, None when it is gone or has another owner."""
    try:
        path = load(record(session)).get("queue")
        return path if isinstance(path, str) and owns(session, path) else None
    except (OSError, ValueError):
        return None


def results(path):
    """The result that the log gives each ID; a cancelled item meets no dependency."""
    found = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as handle:
            for number, line in enumerate(handle, 1):
                try:
                    if line.strip():
                        entry = json.loads(line)
                        found[entry["id"]] = entry["result"]
                except (KeyError, TypeError, ValueError):
                    raise ValueError("line %d of the log must be a JSON object with an `id` and a "
                                     "`result`" % number)
    return found


def is_count(value):
    return type(value) is int and value >= 0


def closed_in(logged):
    return {ident for ident, result in logged.items() if result == "closed"}


def check(state, logged):
    """The problems that keep the queue from being followed, in the agent's words."""
    problems, queue = [], state.get("queue")
    closed = closed_in(logged)
    if not is_count(state.get("budget", BUDGET)):
        problems.append("`budget` must be a whole number")
    if not isinstance(state.get("stop", ""), str):
        problems.append("`stop` must be a string; keep a pause that the user set")
    if not isinstance(queue, list) or not all(isinstance(item, dict) for item in queue):
        return problems + ["`queue` must be a list of objects"]
    ids = [item.get("id") for item in queue]
    for number, item in enumerate(queue, 1):
        ident, after = item.get("id"), item.get("after", [])
        if not isinstance(ident, str) or not ident:
            problems.append("item %d needs an `id` string" % number)
        elif ident in logged:
            problems.append(LOGGED % (ident, logged[ident]))
        elif ids.count(ident) > 1:
            problems.append("%s names more than one item: merge or rename them" % ident)
        if item.get("status") not in STATUSES:
            problems.append("%s: `status` must be %s; use `close` for a finished item"
                            % (ident, ", ".join(STATUSES)))
        if not isinstance(after, list) or not all(isinstance(entry, str) for entry in after):
            problems.append("%s: `after` must be a list of IDs" % ident)
            continue
        for dependency in after:
            if dependency not in ids and dependency not in closed:
                problems.append("%s: `after` names %s, which is neither open nor closed: correct "
                                "it, or settle what %s still needs" % (ident, dependency, ident))
        if not is_count(item.get("tries", 0)):
            problems.append("%s: `tries` must be a whole number" % ident)
        elif item.get("tries", 0) >= TRIES and item.get("status") != "user":
            problems.append("%s failed %d times: set it to `user` with an `ask`, or `tries` to 0 if "
                            "the user has answered" % (ident, item["tries"]))
    if state.get("stop") == "done" and queue:
        problems.append("`stop` is `done` but items are open: clear it, or close the items whose "
                        "evidence holds")
    return problems


def listed(items):
    return "".join("\n  " + json.dumps(item, ensure_ascii=False) for item in items)


def correct(path, problem):
    return "Do not end the turn. Correct %s, then run `next` again: %s" % (path, problem)


def decide(path, state):
    """What the loop does next, as (word, instruction)."""
    stop, log = state.get("stop", ""), beside(path, LOG)
    if stop and isinstance(stop, str) and not (stop == "done" and state.get("queue")):
        return "stopped", ("`stop` is `%s`. End the turn, and take no queued action until the user "
                           "%s." % (stop, "adds a task" if stop == "done" else "resumes the loop"))
    try:
        logged = results(log)
    except ValueError as error:
        return "work", correct(log, error)
    problems = check(state, logged)
    if problems:
        return "work", correct(path, "\n  ".join([""] + problems[:SHOWN]).rstrip())
    queue, closed = state["queue"], closed_in(logged)
    if not queue:
        return "work", ("Do not end the turn. The queue is empty: check the goal against its "
                        "evidence. If it is met, set `stop` to `done`; if not, add the missing "
                        "items. Goal: %s Done when: %s"
                        % (state.get("goal", ""), state.get("done_when", "")))
    groups = {status: [item for item in queue if item["status"] == status] for status in STATUSES}
    free = [item for item in groups["doing"] + groups["ready"]
            if closed.issuperset(item.get("after", []))]
    held = groups["waiting"] + groups["user"]
    counts = "%d can run, %d waiting, %d for the user" % (
        len(free), len(groups["waiting"]), len(groups["user"]))
    if free:
        return "work", ("%s. Do not end the turn. Do the first item now, with any others listed "
                        "that are independent of it:%s\nIf an item cannot go on, do not leave it as "
                        "it is. Record why: `waiting` with a `check`, `user` with an `ask` and a "
                        "`because`, or `after` with the ID it needs. If the user paused or stopped "
                        "the loop, set `stop`. Then run `next` again."
                        % (counts, listed(free[:SHOWN])))
    if held:
        return "idle", ("%s. Run each `check`, and set any item the user has already answered to "
                        "`ready`, with `tries` 0. If that changed the queue, run `next` again. If "
                        "not, end the turn and tell the user what the loop waits for:%s"
                        % (counts, listed(held)))
    return "work", ("Do not end the turn. The `after` lists form a cycle: correct one of:%s"
                    % listed(queue[:SHOWN]))


def settle(path, ident, result, evidence):
    """Append the item with its result to the log, then remove it from the queue."""
    state, log = load(path), beside(path, LOG)
    logged, queue = results(log), state.get("queue")
    if ident in logged:
        raise Failure(LOGGED % (ident, logged[ident]))
    if not isinstance(queue, list):
        raise Failure("`queue` in %s must be a list of objects" % path)
    found = [item for item in queue if isinstance(item, dict) and item.get("id") == ident]
    if len(found) != 1:
        raise Failure("%s has %d items with the ID %s; expected one. Run `next` to see what is "
                      "open." % (path, len(found), ident))
    if not evidence.strip():
        raise Failure("give the evidence or the reason as the last argument")
    entry = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "id": ident,
             "result": result, "evidence": evidence, "item": found[0]}
    with open(log, "a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, ensure_ascii=False) + "\n")
    queue.remove(found[0])
    save(path, state)


def turn_end(event):
    """The event's (session, state file, continue word), or None when no loop can continue."""
    session, word = event.get("session_id"), "block"
    if not session:
        session, word = event.get("conversationId"), "continue"
    if (not session or (event.get("hook_event_name") or "Stop") != "Stop" or event.get("error")
            or (event.get("reason") or "end_turn") != "end_turn"
            or event.get("agent_id") or event.get("subagentType")):
        return None
    folders = [event.get("cwd"), event.get("workspaceRoot")] + list(event.get("workspacePaths") or [])
    folders = [folder for folder in folders if folder] or [os.getcwd()]
    folders += [os.environ[name] for name in ROOT_VARIABLES if os.environ.get(name)]
    here = [path for path in map(find, folders) if path]
    path = (next((path for path in here if owns(session, path)), None) or recorded(session)
            or (here[0] if here else None))
    return (session, path, word) if path else None


def hook(event):
    """The host's reply to one turn-end event."""
    end = turn_end(event)
    if end is None:
        return {}
    session, path, word = end
    side = beside(path, COUNT)
    try:
        saved = load(side)
    except ValueError:  # A damaged count starts again.
        saved = {}
    try:
        state = load(path)
        step, text = decide(path, state)
    except ValueError as error:  # Unreadable: trust the owner and the budget last seen.
        state = {key: saved.get(key) for key in ("goal", "owner", "budget")}
        step, text = "work", correct(path, error)
        if not state["owner"]:
            return {}
    owner, budget = state.get("owner") or "", state.get("budget", BUDGET)
    if owner not in ("", session) or not is_count(budget):
        return {}
    count = saved if saved.get("goal") == state.get("goal") else {}
    turns, at = count.get("turns", 0), count.get("at", 0)
    asked = [] if owner else count.get("asked", [])
    if step != "work" or turns >= budget or session in asked:
        text = ""
    elif owner:
        # Two hosts' configurations can register this hook for one session.
        if abs(time.time() - at) >= SAME_TURN:
            turns, at = turns + 1, time.time()
        text = "%s, automatic turn %d of %d. %s" % (path, turns, budget, text)
        if turns == budget:
            text += "\nThis is the last automatic turn: before it ends, tell the user so."
    else:
        asked = asked + [session]
        text = ("%s has no owner. If the user asked this session to run that loop, set `owner` to "
                "`%s` there and run `next`. Otherwise, or if you are a delegated worker, end the "
                "turn and change nothing." % (path, session))
    if text or owner:
        save(side, {"goal": state.get("goal"), "owner": owner, "budget": budget, "turns": turns,
                    "asked": asked, "at": at})
    return {"decision": word, "reason": "[agent-loop] " + text} if text else {}


def run(args):
    """Run one agent command and print the next step."""
    path = find(os.getcwd())
    if path is None:
        raise Failure("no %s from %s up to the repository top; run this inside the workspace"
                      % (STATE, os.getcwd()))
    if args[0] in ("close", "cancel") and len(args) == 3:
        settle(path, args[1], {"close": "closed", "cancel": "cancelled"}[args[0]], args[2])
    elif args != ["next"]:
        raise Failure("expected: next | close ID EVIDENCE | cancel ID REASON")
    try:
        state = load(path)
    except ValueError as error:
        print("work: " + correct(path, error))
        return
    if state.get("owner"):
        remember(state["owner"], path)
    print("%s: %s" % decide(path, state))


def main(args):
    if args and args[0] != "hook" and not args[0].startswith("-"):
        try:
            run(args)
        except (Failure, OSError, ValueError) as error:
            sys.stderr.write("agent-loop: %s\n" % error)
            return 2
        return 0
    try:
        reply = hook(json.load(sys.stdin))
    except Exception:  # A broken loop must never break the host's turn.
        reply = {}
    print(json.dumps(reply))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
