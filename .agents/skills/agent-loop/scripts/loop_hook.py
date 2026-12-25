#!/usr/bin/env python3
"""Turn-end hook and read-only status command for the agent loop.

Usage:
  loop_hook.py [--host HOST] [--state PATH]
  loop_hook.py status [--state PATH] [--limit K]

Hook: HOST is claude (the default), codex, grok, antigravity, devin, droid or
amp. Reads one turn-end event as JSON on stdin and prints one JSON object on
stdout. It always exits 0. Only the owning main session may continue, within
the goal's budget. Request a turn for actionable work, a missing waiter or
a state problem that prevents normal continuation. A stop reason prohibits
work; done with items still in Queue permits only a correction of the record.
With --host devin or droid, a SessionStart event tells the session its ID
instead; a Droid session that has a calling session gets {}. After
successful argument parsing, Antigravity no-continuation output is
{"decision": "stop"}; other hosts use {}. Argument-parse failures before host
resolution use {}.

Status: prints a plain-text summary of the state file found from --state or by
walking up from the current directory: header values, counts, doing items, the
next K ready items whose dependencies are met, the parallel wave when
parallel is above 1, waiting and user items, and every problem found, each
list capped at K (default 5). It never writes a file. Exit 0 when the file
was read, 2 when no state file is found, it cannot be read or the arguments
are wrong, with the reason on stderr.

Python 3.8 or later, standard library only.
"""
import hashlib
import json
import os
import re
import sys
import tempfile

STATE_NAME = ".agent-loop.md"
SIDECAR_NAME = ".agent-loop.hook.json"
TAG = "[agent-loop]"
USER_MESSAGE = (
    "First record in it whatever the last message a human wrote contains that the file, Log "
    "included, does not yet hold: each new task as its own Queue item, and any answer, "
    "change or undecided item. Never queue a question, or a request only to tell the user "
    "something, unless finding the answer takes substantial work, and do not repeat an "
    "answer already given. If that message pauses or stops the loop and the user has not "
    "resumed it since, record that in `stop:` and end the turn."
)
BEFORE_WORK = (
    "Do only work covered by a `[doing]` item already saved in Queue. "
    "If no item covers required work, your first write must add it to Queue with a fresh ID "
    "and `done when:`. Never skip straight to Log. Before switching items, move verified "
    "work from Queue to the end of Log without changing earlier entries."
)
DEFAULT_BUDGET = 50
DEFAULT_PARALLEL = 1
DEFAULT_LIMIT = 5
TRIES_LIMIT = 3
STATUSES = ("ready", "doing", "waiting", "user")
OPEN_WORK = ("doing", "ready")
ITEM = re.compile(r"^[-*]\s+\[([^\]]*)\]\s+(\S+)(.*)$")
LOG_LINE = re.compile(r"^[-*]\s+\S")
CLOSURE = re.compile(r"(?<!\S)(\S+)\s+closed\b")
EVIDENCE_DASH = re.compile(r"\s[—–-]\s")
FIELD_NAMES = ("after", "writes", "tries", "wake", "check", "ask")
FIELDS = {name: re.compile(r"(?:^|[\s;])%s:\s*([^;]*)" % name) for name in FIELD_NAMES}
WHOLE = re.compile(r"^\d+$")
WHOLE_CAP = 10 ** 9
GLOB_START = re.compile(r"[*?\[]")
USAGE = "loop_hook.py status [--state PATH] [--limit K]"


def parse_args(argv):
    """Return (host, --state path or None); raise on any other or repeated argument."""
    options = {}
    args = iter(argv)
    for arg in args:
        if arg not in ("--host", "--state") or arg in options:
            raise ValueError("unknown or repeated argument")
        options[arg] = next(args)
    host = options.get("--host", "claude")
    if host not in ADAPTERS:
        raise ValueError("unknown host")
    return host, options.get("--state")


def nonempty(value):
    """True for a non-empty string."""
    return isinstance(value, str) and bool(value)


def env_roots(*names):
    """The non-empty values of the named environment variables, in order."""
    return [os.environ[name] for name in names if os.environ.get(name)]


def string_list(value):
    """The non-empty strings of a list; [] for anything that is not a list."""
    return [item for item in value if nonempty(item)] if isinstance(value, list) else []


def turn_end(session, hook_turn, roots, waiters, failed=False):
    """Step 1 result: owner key, automatic-turn flag, search roots and waiter signal.

    hook_turn None means the sidecar's pending key decides it; waiters None
    means the host gives no signal about running background work. failed
    means the turn ended in an error: it never continues, but an owned stop
    still clears a matching pending.
    """
    return {"session": session, "hook_turn": hook_turn, "roots": roots,
            "waiters": waiters, "failed": failed}


def stop_hook_event(event, agent_key_rejects):
    """A main-session Stop event with a typed stop_hook_active (Claude Code format)."""
    if event.get("hook_event_name") != "Stop":
        return False
    if agent_key_rejects("agent_id"):
        return False
    return nonempty(event.get("session_id")) and isinstance(event.get("stop_hook_active"), bool)


def claude_event(event):
    """Claude Code: cwd, then CLAUDE_PROJECT_DIR; waiters from background_tasks."""
    if not stop_hook_event(event, lambda key: event.get(key) is not None):
        return None
    roots = [event["cwd"]] if nonempty(event.get("cwd")) else []
    tasks = event.get("background_tasks")
    waiters = bool(tasks) if isinstance(tasks, list) else None
    return turn_end(event["session_id"], event["stop_hook_active"],
                    roots + env_roots("CLAUDE_PROJECT_DIR"), waiters)


def codex_event(event):
    """Codex and Droid: a root Stop event carries no agent_id key; roots from cwd only."""
    if not stop_hook_event(event, lambda key: key in event):
        return None
    roots = [event["cwd"]] if nonempty(event.get("cwd")) else []
    return turn_end(event["session_id"], event["stop_hook_active"], roots, None)


def grok_event(event):
    """Grok Build: end_turn Stop; cwd, workspaceRoot, GROK_WORKSPACE_ROOT; backgroundTasks."""
    if (event.get("reason") != "end_turn"
            or not stop_hook_event(event, lambda key: event.get(key) is not None)
            or event.get("subagentType") is not None):
        return None
    roots = ([event[key] for key in ("cwd", "workspaceRoot") if nonempty(event.get(key))]
             + env_roots("GROK_WORKSPACE_ROOT"))
    tasks = event.get("backgroundTasks")
    waiters = bool(tasks) if isinstance(tasks, list) else None
    return turn_end(event["session_id"], event["stop_hook_active"], roots, waiters)


def antigravity_event(event):
    """Antigravity: a Stop; one with an error is failed. fullyIdle is the waiter signal."""
    if not nonempty(event.get("conversationId")):
        return None
    for key in ("hook_event_name", "hookEventName"):
        if key in event and event[key] != "Stop":
            return None
    idle = event.get("fullyIdle")
    waiters = (not idle) if isinstance(idle, bool) else None
    return turn_end(event["conversationId"], None,
                    string_list(event.get("workspacePaths")), waiters,
                    failed="error" in event and event["error"] != "")


def devin_event(event):
    """Devin: Stop carries no cwd, so search the project variables, then the process cwd."""
    if not stop_hook_event(event, lambda key: key in event):
        return None
    roots = env_roots("DEVIN_PROJECT_DIR", "CLAUDE_PROJECT_DIR") + [os.getcwd()]
    return turn_end(event["session_id"], event["stop_hook_active"], roots, None)


def amp_event(event):
    """Amp agent.end supplies a thread ID but no automatic-turn or waiter signal."""
    thread = event.get("thread")
    if event.get("status") != "done" or not isinstance(thread, dict):
        return None
    session = thread.get("id")
    if not nonempty(session) or not session.startswith("T-") or len(session) == 2:
        return None
    roots = [event["cwd"]] if nonempty(event.get("cwd")) else []
    return turn_end(session, False, roots, None)


ADAPTERS = {
    "claude": claude_event,
    "codex": codex_event,
    "grok": grok_event,
    "antigravity": antigravity_event,
    "devin": devin_event,
    "droid": codex_event,
    "amp": amp_event,
}


def find_state(roots, *, parents=True):
    """Search each root, optionally walking up to the repository top."""
    for root in roots:
        directory = os.path.abspath(root)
        while True:
            candidate = os.path.join(directory, STATE_NAME)
            if os.path.isfile(candidate):
                return candidate
            if not parents:
                break
            parent = os.path.dirname(directory)
            if parent == directory or os.path.exists(os.path.join(directory, ".git")):
                break
            directory = parent
    return None


def problem(state, line, reason, fix, fatal=False):
    """Record a problem; with a fatal one, the hook asks for a repair before any item."""
    state["problems"].append({"line": line, "reason": reason, "fix": fix, "fatal": fatal})


def field(rest, name):
    """The text of an item's first `name:` field, or None when the item has none."""
    match = FIELDS[name].search(rest)
    return match.group(1).strip() if match else None


def fields(rest, name):
    """The texts of every `name:` field of an item, in order."""
    return [value.strip() for value in FIELDS[name].findall(rest)]


def whole(text):
    """A whole number from its digits, capped so huge values never fail to convert."""
    digits = text.lstrip("0") or "0"
    return int(digits) if len(digits) <= 9 else WHOLE_CAP


def id_list(values):
    """IDs separated by commas or whitespace across every after: field."""
    return [part for value in values for part in re.split(r"[\s,]+", value) if part]


def scope_list(values):
    """Path or glob scopes separated by commas across every writes: field; None when absent."""
    if not values:
        return None
    return [part.strip() for value in values for part in value.split(",") if part.strip()]


def parse_item(state, number, line, match):
    """Append one queue item with its fields and the problems of its line."""
    status, rest = match.group(1).strip().lower(), match.group(3)
    if status not in STATUSES:
        problem(state, number, "unknown status [%s]" % status,
                "keep the item's ID when correcting its status to ready, doing, waiting or "
                "user, or move a finished item to Log as a closure line", fatal=True)
    tries = field(rest, "tries")
    item = {"id": match.group(2), "status": status, "line": number, "text": line,
            "after": id_list(fields(rest, "after")), "writes": scope_list(fields(rest, "writes")),
            "tries": whole(tries) if tries is not None and WHOLE.match(tries) else 0}
    for name in ("wake", "check", "ask"):
        item[name] = bool(field(rest, name))
    state["items"].append(item)


def parse_header(state, number, line):
    """Record one `key: value` header line; a repeated key is fatal."""
    key, sep, value = line.partition(":")
    key = key.strip().lower()
    if not (sep and key):
        return
    if key in state["header"]:
        state["repeated"].add(key)
        problem(state, number, "duplicate header key `%s`" % key,
                "keep one verified value without relaxing a limit; ask if unclear", fatal=True)
        if key == "budget":
            # A repair must fit every stated budget, whatever the line order.
            first, other = state["header"][key], value.strip()
            if WHOLE.match(first) and (not WHOLE.match(other) or whole(other) < whole(first)):
                state["header"][key] = other
                state["header_lines"][key] = number
        return
    state["header"][key] = value.strip()
    state["header_lines"][key] = number


def parse_log(state, number, line):
    """Record the ID a Log closure line names.

    Only the text before the first dash that opens the evidence can name the
    closed ID, so evidence that mentions another closure names nothing.
    """
    if not LOG_LINE.match(line):
        return
    match = CLOSURE.search(EVIDENCE_DASH.split(line.lstrip()[1:], 1)[0])
    if match:
        ident = match.group(1)
        if ident in state["closed"]:
            problem(state, number, "duplicate closure for %s" % ident,
                    "preserve the evidence; mark a repeated report as a note or reconcile "
                    "distinct IDs and their dependencies", fatal=True)
        state["closed"].add(ident)


def whole_header(state, key, default, minimum):
    """The header value as a whole number >= minimum; default when absent; None when bad."""
    value = state["header"].get(key)
    if value is None:
        return default
    if WHOLE.match(value) and whole(value) >= minimum:
        return whole(value)
    problem(state, state["header_lines"][key], "bad %s `%s`" % (key, value),
            "set `%s:` to the intended whole number of at least %d, or remove the line only "
            "when nobody set a value" % (key, minimum),
            fatal=True)
    return None


def read_state(text, limit=DEFAULT_LIMIT):
    """Tolerant parse: header, items, closed IDs and the problems found.

    limit caps the IDs listed inside one problem.
    """
    state = {"header": {}, "header_lines": {}, "repeated": set(), "items": [],
             "closed": set(), "problems": [], "limit": limit}
    section, has_queue = None, False
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if line.startswith("## "):
            section = line[3:].strip().lower()
            has_queue = has_queue or section == "queue"
        elif section is None:
            if line and not line.startswith("#"):
                parse_header(state, number, line)
        elif section == "queue":
            match = ITEM.match(line)
            if match:
                parse_item(state, number, line, match)
            elif line.startswith(("-", "*")):
                problem(state, number, "queue line is not an item",
                        "write it as `- [status] ID title — done when: ...` or move it out "
                        "of ## Queue")
        elif section == "log":
            parse_log(state, number, line)
    if not has_queue:
        problem(state, 0, "no ## Queue section",
                "add a `## Queue` heading above the items", fatal=True)
    state["budget"] = whole_header(state, "budget", DEFAULT_BUDGET, 0)
    state["parallel"] = whole_header(state, "parallel", DEFAULT_PARALLEL, 1)
    check_dependencies(state)
    check_items(state)
    check_cycles(state)
    check_stop(state)
    if state["items"] and all(item["blocked"] for item in state["items"]):
        problem(state, state["items"][0]["line"], "every open item is blocked by a dependency",
                "close or reconcile a dependency, or correct the after: fields")
    state["problems"].sort(key=lambda entry: entry["line"])
    return state


def check_dependencies(state):
    """Mark each item blocked by unmet or unknown dependencies; report unknown IDs.

    A dependency is met when its ID has a closure line in Log and is not open
    in Queue, unmet when it is open, and unknown otherwise.
    """
    open_ids = {item["id"] for item in state["items"]}
    for item in state["items"]:
        item["unmet"] = [dep for dep in item["after"] if dep in open_ids]
        item["unknown"] = [dep for dep in item["after"]
                           if dep not in open_ids and dep not in state["closed"]]
        item["blocked"] = bool(item["unmet"] or item["unknown"])
        if item["unknown"]:
            problem(state, item["line"],
                    "%s after: %s: neither an open item nor closed in Log"
                    % (item["id"], capped(item["unknown"], state["limit"])),
                    "correct the IDs, add the missing items, or record their closures in Log")


def check_items(state):
    """Report duplicate IDs, open-and-closed IDs, missing fields and exhausted tries."""
    seen = set()
    for item in state["items"]:
        ident, number, status = item["id"], item["line"], item["status"]
        if ident in seen:
            problem(state, number, "duplicate item ID %s" % ident,
                    "merge duplicate records or give distinct work its own ID", fatal=True)
        seen.add(ident)
        if ident in state["closed"]:
            problem(state, number, "%s is open in Queue and closed in Log" % ident,
                    "remove the queue line if the closure holds, or give new work a new ID",
                    fatal=True)
        if status == "waiting" and not (item["wake"] and item["check"]):
            problem(state, number, "waiting item %s lacks wake: or check:" % ident,
                    "add the event it waits for as wake: and the command that shows it as check:")
        if status == "user" and not item["ask"]:
            problem(state, number, "user item %s lacks ask:" % ident,
                    "record the question for the user as ask:")
        if status != "user" and item["tries"] >= TRIES_LIMIT:
            problem(state, number, "%s has tries: %d" % (ident, item["tries"]),
                    "mark it user with an ask: and continue with other items")


def check_stop(state):
    """Report `stop: done` over open items, and an empty queue without a stop reason."""
    stop = state["header"].get("stop", "")
    if done_too_early(state):
        problem(state, state["header_lines"]["stop"],
                "`stop: done` with %d item(s) still in Queue" % len(state["items"]),
                "correct the record only; verify existing results without performing work",
                fatal=True)
    elif not (stop or state["items"] or state["problems"]):
        problem(state, 0, "the queue is empty and `stop:` has no reason",
                "confirm the goal's `done when` with read-only checks. If met, set `stop: done`. "
                "%s After verifying the work, record `<ID> closed` in Log with evidence"
                % BEFORE_WORK)


def done_too_early(state):
    """True when the file says `stop: done` while Queue still holds items."""
    return state["header"].get("stop", "").lower() == "done" and bool(state["items"])


def check_cycles(state):
    """Report each dependency cycle among open items, at its first item's line."""
    graph, lines = {}, {}
    for item in state["items"]:
        graph.setdefault(item["id"], set()).update(item["unmet"])
        lines.setdefault(item["id"], item["line"])
    for component in strongly_connected(graph):
        if len(component) > 1 or component[0] in graph[component[0]]:
            members = sorted(component, key=lambda ident: lines[ident])
            problem(state, lines[members[0]],
                    "dependency cycle among %s" % capped(members, state["limit"]),
                    "remove one after: field in the cycle or split the work")


def strongly_connected(graph):
    """Tarjan's strongly connected components, iterative, in graph order."""
    index, low, stack, on_stack, components = {}, {}, [], set(), []
    for root in graph:
        if root in index:
            continue
        work = [(root, iter(sorted(graph[root])))]
        index[root] = low[root] = len(index)
        stack.append(root)
        on_stack.add(root)
        while work:
            node, children = work[-1]
            child = next(children, None)
            if child is not None:
                if child not in index:
                    index[child] = low[child] = len(index)
                    stack.append(child)
                    on_stack.add(child)
                    work.append((child, iter(sorted(graph[child]))))
                elif child in on_stack:
                    low[node] = min(low[node], index[child])
                continue
            work.pop()
            if work:
                parent = work[-1][0]
                low[parent] = min(low[parent], low[node])
            if low[node] == index[node]:
                component = []
                while True:
                    member = stack.pop()
                    on_stack.discard(member)
                    component.append(member)
                    if member == node:
                        break
                components.append(component)
    return components


def capped(values, limit):
    """Join at most limit values with commas, ending with `+N more` when capped."""
    shown = ", ".join(values[:limit])
    extra = len(values) - limit
    return shown + (", +%d more" % extra if extra > 0 else "")


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def counter(value):
    if type(value) is not int or value < 0:
        raise ValueError("bad counter")
    return value


def fresh_sidecar(goal, pending):
    """Zero counters for a goal; pending is included only when the host tracks it.

    seen is the digest of the state file at the last grant.
    """
    side = {"goal": goal, "turns": 0, "seen": None}
    if pending:
        side["pending"] = None
    return side


def load_sidecar(path, pending):
    """Step 6: a missing file is zero; anything unreadable or malformed raises.

    With pending true, also read the optional pending session (a string or null).
    """
    if not os.path.exists(path):
        return fresh_sidecar(None, pending)
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("sidecar is not an object")
    side = {"goal": data.get("goal"), "turns": counter(data.get("turns")),
            "seen": data.get("seen")}
    if pending:
        side["pending"] = data.get("pending")
        if side["pending"] is not None and not isinstance(side["pending"], str):
            raise ValueError("bad pending")
    return side


def write_sidecar(path, data):
    """Atomic write: a temporary file in the same directory, then os.replace."""
    fd, tmp = tempfile.mkstemp(prefix=".agent-loop.", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=1, sort_keys=True)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def clear_pending(path, session):
    """Let an owned turn end: clear this session's pending; never create the sidecar."""
    if os.path.exists(path):
        side = load_sidecar(path, True)
        if side["pending"] == session:
            side["pending"] = None
            write_sidecar(path, side)
    return None


def decide(event, state_arg, host="claude"):
    """Return the continuation message, or None to let the turn end."""
    end = ADAPTERS[host](event)
    if end is None:
        return None
    path = state_arg or find_state(end["roots"], parents=host != "amp")
    if not path or not os.path.isfile(path):
        return None
    if host == "amp" and os.path.islink(path):
        return None
    path = os.path.abspath(path)
    with open(path, encoding="utf-8") as handle:
        text = handle.read()
    state = read_state(text)
    header, items = state["header"], state["items"]

    session = end["session"]
    if header.get("owner") != session:
        return None
    sidecar_path = os.path.join(os.path.dirname(path), SIDECAR_NAME)
    tracks_pending = end["hook_turn"] is None
    budget = state["budget"]
    record_only = done_too_early(state)
    if (end["failed"] or state["repeated"] & {"owner", "stop", "goal"} or budget is None
            or (header.get("stop") and not record_only)):
        return clear_pending(sidecar_path, session) if tracks_pending else None

    fatal = any(entry["fatal"] for entry in state["problems"])
    actionable = [] if fatal else [
        item for item in items
        if item["status"] in OPEN_WORK and not item["blocked"]
    ]
    if actionable and state["parallel"] > 1 and any(
            item["status"] == "waiting" and item["writes"] is not None for item in items):
        open_wave = wave(state)[0]
        actionable = [item for item in actionable
                      if item["status"] == "doing" or item["id"] in open_wave]
    waiting = sum(1 for item in items if item["status"] == "waiting")
    user = sum(1 for item in items if item["status"] == "user")
    side = load_sidecar(sidecar_path, True) if tracks_pending else None
    hook_turn = side["pending"] == session if tracks_pending else end["hook_turn"]
    no_waiter = False
    repair = not actionable and bool(state["problems"])
    if not actionable and not repair:
        if waiting and end["waiters"] is False and not hook_turn:
            no_waiter = True
        else:
            return clear_pending(sidecar_path, session) if tracks_pending else None

    if side is None:
        side = load_sidecar(sidecar_path, False)
    goal = digest(header.get("goal", ""))
    if side["goal"] != goal:
        side = fresh_sidecar(goal, tracks_pending)
    if side["turns"] >= budget:
        return clear_pending(sidecar_path, session) if tracks_pending else None

    seen = digest(text)
    # Amp forwards only successful ends. Compare snapshots without inferring a pending turn.
    unchanged = (hook_turn or host == "amp") and side["seen"] == seen
    side["seen"] = seen
    side["turns"] += 1
    if tracks_pending:
        side["pending"] = session
    write_sidecar(sidecar_path, side)
    turn = side["turns"]

    if record_only:
        message = (
            "%s `stop: done` with items still in Queue (turn %d/%d). The loop is stopped. "
            "Only update the record in %s. Re-read it. %s Leave missing outputs missing. "
            "Do not run generators, even with informational flags. Inspect each existing "
            "result and run required checks only after confirming they are read-only. "
            "Use the stated criteria without adding requirements. For each `done when` "
            "already satisfied, remove the item from Queue and record "
            "`<ID> closed` in Log with evidence. This correction requires no resume. "
            "Keep `done` if the goal holds and Queue is now empty. Only if work remains, "
            "leave it open, set `stop: blocked: <what remains>` and ask the user to resume."
            % (TAG, turn, budget, path, USER_MESSAGE)
        )
    elif repair:
        found = "; ".join(line.strip() for line in problem_lines(state, DEFAULT_LIMIT)[1:])
        message = (
            "%s State file needs repair: %s (turn %d/%d). Re-read the whole file. %s "
            "Check the current evidence and save all repairs before acting: %s. "
            "Keep one Log with one closure per finished ID. If you cannot repair the file, record "
            "`stop: blocked: <reason>` and tell the user. Continue only with `stop:` empty."
            % (TAG, path, turn, budget, USER_MESSAGE, found)
        )
    elif no_waiter:
        message = (
            "%s Loop idle in %s (turn %d/%d): %d waiting item(s) but no background "
            "task is running. Re-read the state. %s Then run each waiting item's check. "
            "If its event has not happened, follow pass 5's Waiter rule for this "
            "host and mode: complete required blocking collection, use a supported "
            "wake route within its lifetime, or record collection for the next "
            "user message or explicit resume. Reconcile an item that needs no "
            "external event. Complete required coverage before ending your turn. "
            "Do not start an unsupported waiter or scheduled queue execution."
            % (TAG, path, turn, budget, waiting, USER_MESSAGE)
        )
    else:
        pick = next((item for item in actionable if item["status"] == "doing"), actionable[0])
        message = (
            "%s Loop active in %s: turn %d/%d, %d actionable, %d waiting, %d need "
            "the user. Run the next iteration: read the state. %s Then take the next "
            "actionable item (now %s). Check existing results instead of redoing them. "
            "%s Handle any gate first. Save the task as `[doing]` in a separate step "
            "before acting. In a serial run it must be the only `[doing]` item. Verify "
            "the result, update the file, then continue, fix or stop. "
            "Include the loop facts in your final message under pass 7's applicable "
            "form rule. For a state file too long to read whole, "
            "python3 \"%s\" status --state \"%s\" lists the "
            "next items and any problems."
            % (TAG, path, turn, budget, len(actionable), waiting, user, USER_MESSAGE,
               pick["id"], BEFORE_WORK, os.path.abspath(__file__), path)
        )
    if unchanged:
        message += " The file matches the previous continuation's snapshot."
    if unchanged and actionable:
        message += (
            " Save any missing results. Record what blocks the item itself: `user` with an `ask:`, "
            "`waiting` with `wake:` and `check:`, or `after:` for an open prerequisite."
        )
    if turn == budget:
        message += (
            " This is the last automatic turn the budget allows. Checkpoint and report "
            "without starting more work. Set `stop: budget` only if `stop:` is empty."
        )
    return message


def continue_output(host, message):
    """Wrap the continuation message in the host's own output shape."""
    if host == "antigravity":
        return {"decision": "continue", "reason": message}
    if host == "amp":
        return {"action": "continue", "userMessage": message}
    return {"decision": "block", "reason": message}


def session_start_output(event):
    """Devin and Droid SessionStart: tell the new session its ID so it can set owner:."""
    if not nonempty(event.get("session_id")):
        return {}
    context = ("%s This session's ID is %s. Use it as the owner: value when you create "
               "or take over an agent-loop state file." % (TAG, event["session_id"]))
    return {"hookSpecificOutput": {"hookEventName": "SessionStart",
                                   "additionalContext": context}}


def respond(event, host, state_arg):
    """Return the JSON object to print for one event."""
    if host in ("devin", "droid") and event.get("hook_event_name") == "SessionStart":
        if host == "droid" and nonempty(event.get("calling_session_id")):
            return {}  # Droid runs no Stop hook in a session that has a caller.
        return session_start_output(event)
    message = decide(event, state_arg, host)
    return continue_output(host, message) if message else {}


class StatusError(Exception):
    """A status failure: what went wrong, what was expected and what to try."""


def status_args(argv):
    """Return (--state path or None, limit) for the status command."""
    options = {}
    args = iter(argv)
    for arg in args:
        if arg not in ("--state", "--limit") or arg in options:
            raise StatusError("unknown or repeated argument `%s`. Expected: %s. Try the "
                              "command without it." % (arg, USAGE))
        value = next(args, None)
        if value is None:
            raise StatusError("%s needs a value. Expected: %s." % (arg, USAGE))
        options[arg] = value
    limit = options.get("--limit", str(DEFAULT_LIMIT))
    if not WHOLE.match(limit) or whole(limit) < 1:
        raise StatusError("bad --limit `%s`. Expected a whole number of at least 1. "
                          "Try --limit %d." % (limit, DEFAULT_LIMIT))
    return options.get("--state"), whole(limit)


def status_path(state_arg):
    """The state file from --state, else found by walking up from the current directory."""
    if state_arg is not None:
        if not os.path.isfile(state_arg):
            raise StatusError("no state file at %s. Expected an existing %s file. Try the "
                              "path of the loop's state file, or omit --state to search "
                              "from the current directory." % (state_arg, STATE_NAME))
        return os.path.abspath(state_arg)
    path = find_state([os.getcwd()])
    if path is None:
        raise StatusError("no %s found from %s up to the repository top. Expected a state "
                          "file at the workspace root. Try running from inside the "
                          "workspace, or pass --state PATH." % (STATE_NAME, os.getcwd()))
    return os.path.abspath(path)


def read_text(path):
    """The state file's text; StatusError when it cannot be read as UTF-8."""
    try:
        with open(path, encoding="utf-8") as handle:
            return handle.read()
    except (OSError, UnicodeDecodeError) as error:
        raise StatusError("cannot read %s (%s). Expected a readable UTF-8 text file. Try "
                          "checking its permissions and encoding." % (path, error))


def static_prefix(scope):
    """The text of a scope before its first glob character, without a leading ./."""
    prefix = GLOB_START.split(scope, 1)[0]
    while prefix.startswith("./"):
        prefix = prefix[2:]
    return prefix


def overlap(first, second):
    """Two scopes overlap when one static prefix is a prefix of the other."""
    a, b = static_prefix(first), static_prefix(second)
    return a.startswith(b) or b.startswith(a)


def wave(state):
    """The ready, unblocked items with disjoint writes: scopes that fit the free slots."""
    held = [item for item in state["items"]
            if item["status"] in ("doing", "waiting") and item["writes"] is not None]
    slots = state["parallel"] - len(held)
    scopes = [scope for item in held for scope in item["writes"]]
    taken = []
    for item in state["items"]:
        if len(taken) >= slots:
            break
        if item["status"] != "ready" or item["blocked"] or not item["writes"]:
            continue
        if any(overlap(mine, other) for mine in item["writes"] for other in scopes):
            continue
        taken.append(item["id"])
        scopes.extend(item["writes"])
    return taken, max(slots, 0)


def describe(item, limit):
    """An item's full line, with the reason when a dependency blocks it."""
    reasons = ["%s open" % dep for dep in item["unmet"]]
    reasons += ["%s unknown" % dep for dep in item["unknown"]]
    if not reasons:
        return item["text"]
    return "%s  (blocked: %s)" % (item["text"], capped(reasons, limit))


def listing(title, values, limit):
    """A titled, capped list of lines; `title none` when empty."""
    if not values:
        return ["%s none" % title]
    lines = [title] + ["  " + value for value in values[:limit]]
    if len(values) > limit:
        lines.append("  +%d more" % (len(values) - limit))
    return lines


def header_lines(path, state):
    """Section 1: the path and the header values the loop runs on."""
    header = state["header"]
    lines = ["state: %s" % path]
    keys = ("goal", "owner", "stop") + (("async gates",) if "async gates" in header else ())
    for key in keys:
        lines.append("%s: %s" % (key, header.get(key) or "(none)"))
    for key, default in (("budget", DEFAULT_BUDGET), ("parallel", DEFAULT_PARALLEL)):
        value = header.get(key)
        lines.append("%s: %s" % (key, "%d (default)" % default if value is None else value))
    return lines


def matching(state, status, blocked=None):
    """The items with a status, optionally only the blocked or only the unblocked ones."""
    return [item for item in state["items"] if item["status"] == status
            and (blocked is None or item["blocked"] == blocked)]


def count_line(state):
    """Section 2: counts by status, with ready split by its dependencies."""
    counts = [len(matching(state, "doing")), len(matching(state, "ready", False)),
              len(matching(state, "ready", True)), len(matching(state, "waiting")),
              len(matching(state, "user")), len(state["closed"])]
    return ("counts: %d doing, %d ready, %d ready but blocked, %d waiting, %d need you, "
            "%d closed" % tuple(counts))


def problem_lines(state, limit):
    """Section 7: every problem with its line number, reason and fix."""
    values = ["%s: %s; %s" % ("line %d" % entry["line"] if entry["line"] else "file",
                              entry["reason"], entry["fix"])
              for entry in state["problems"]]
    return listing("problems:", values, limit)


def status_report(path, text, limit):
    """The plain-text status of one state file; its size does not grow with the queue."""
    state = read_state(text, limit)

    def lines_of(status, blocked=None):
        return [describe(item, limit) for item in matching(state, status, blocked)]

    lines = header_lines(path, state) + [count_line(state)]
    lines += listing("doing:", lines_of("doing"), limit)
    lines += listing("next:", lines_of("ready", False), limit)
    if state["parallel"] is not None and state["parallel"] > 1:
        taken, slots = wave(state)
        lines.append("wave: %s (%d free slot%s)" % (
            capped(taken, limit) if taken else "none", slots, "" if slots == 1 else "s"))
    lines += listing("waiting:", lines_of("waiting"), limit)
    lines += listing("need you:", lines_of("user"), limit)
    lines += problem_lines(state, limit)
    return "\n".join(lines) + "\n"


def status_main(argv):
    """Run the read-only status command; return its exit code."""
    try:
        state_arg, limit = status_args(argv)
        path = status_path(state_arg)
        report = status_report(path, read_text(path), limit)
    except StatusError as error:
        sys.stderr.write("loop_hook.py status: %s\n" % error)
        return 2
    try:
        sys.stdout.buffer.write(report.encode("utf-8", "surrogateescape"))
        sys.stdout.buffer.flush()
    except (OSError, AttributeError, ValueError) as error:
        silence_stdout()
        try:
            sys.stderr.write("loop_hook.py status: cannot write the report (%s). Expected a "
                             "writable standard output. Try running it without a closed "
                             "pipe or a full disk.\n" % error)
        except OSError:
            pass
        return 2
    return 0


def silence_stdout():
    """Point standard output at the null device so the exit flush cannot fail again."""
    try:
        null = os.open(os.devnull, os.O_WRONLY)
        os.dup2(null, sys.stdout.fileno())
        os.close(null)
    except (OSError, ValueError, AttributeError):
        pass


def main():
    if sys.argv[1:2] == ["status"]:
        return status_main(sys.argv[2:])
    output = {}
    host = "claude"
    try:
        host, state_arg = parse_args(sys.argv[1:])
        event = json.loads(sys.stdin.read() or "null")
        if isinstance(event, dict):
            output = respond(event, host, state_arg)
    except Exception:
        output = {}
    if host == "antigravity" and not output:
        output = {"decision": "stop"}
    try:
        sys.stdout.write(json.dumps(output) + "\n")
        sys.stdout.flush()
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
