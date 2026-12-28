#!/usr/bin/env python3
"""Register or remove the agent-loop turn-end hook in one host's configuration.

Usage: install_hook.py --host HOST --scope user|project [--workspace DIR]
                       [--dry-run] [--uninstall]

Everything that differs between hosts is in HOSTS below. Install replaces this
hook's earlier entries and keeps every other entry; uninstall removes only
this hook's entries. --dry-run prints what it would register and writes
nothing. A configuration that is not a plain JSON object, or a plugin file that is not
ours, is refused and left untouched.

A host that is not listed can still run the hook: at the end of a turn, send
{"session_id": ..., "cwd": ...} to `python3 loop_hook.py hook` on stdin, and
when the output has a "reason", start another turn with that text.

Exit codes: 0 success, 1 refused or failed, 2 usage. Python 3.8 or later,
standard library only.
"""
import argparse
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile

SCRIPTS = os.path.dirname(os.path.realpath(__file__))
HOOK = os.path.join(SCRIPTS, "loop_hook.py")
PLUGIN_MARK = "Continue an active agent-loop queue in its owning Amp thread."

# host: (home variable, default home, user file, project file, activation steps)
HOSTS = {
    "claude": ("CLAUDE_CONFIG_DIR", ".claude", "settings.json", ".claude/settings.local.json",
               "New sessions load the hook; check it with /hooks. Grok Build and Devin also read "
               "this file unless their Claude import is off."),
    "codex": ("CODEX_HOME", ".codex", "hooks.json", ".codex/hooks.json",
              "Approve the hook with /hooks: select it and press t. A project hook also needs a "
              "trusted project."),
    "grok": ("GROK_HOME", ".grok", "hooks/agent-loop.json", ".grok/hooks/agent-loop.json",
             "Trust the folder with /hooks-trust or --trust, then check the hook with /hooks."),
    "antigravity": (None, ".gemini/config", "hooks.json", ".agents/hooks.json",
                    "If the host asks whether to trust the folder, accept."),
    "devin": (None, ".config/devin", "config.json", ".devin/hooks.v1.json",
              "The folder must be trusted."),
    "droid": (None, ".factory", "settings.local.json", ".factory/settings.local.json",
              "The folder must be trusted; check the hook with /hooks."),
    "amp": ("XDG_CONFIG_HOME", ".config", "amp/plugins/agent-loop.js", ".amp/plugins/agent-loop.js",
            "Reload the thread's configuration or restart the host, then check that the plugin "
            "is listed."),
}


class Refused(Exception):
    """The target cannot be changed safely."""


def workspace_root():
    """The current directory's repository top, else the current directory."""
    try:
        top = subprocess.run(["git", "rev-parse", "--show-toplevel"], stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, universal_newlines=True, timeout=20)
        return top.stdout.strip() or os.getcwd()
    except (OSError, subprocess.SubprocessError):
        return os.getcwd()


def target(host, scope, workspace):
    """The configuration file, with links resolved so that a write keeps them."""
    variable, home, user_file, project_file, _ = HOSTS[host]
    if scope == "project":
        path = os.path.join(workspace or workspace_root(), project_file)
    else:
        base = os.environ.get(variable) if variable else None
        path = os.path.join(base or os.path.join(os.path.expanduser("~"), home), user_file)
    return os.path.realpath(path)


def reject(token):
    raise ValueError("%s is not JSON" % token)


def container(parent, key, kind):
    """parent[key], created empty when absent; Refused when it has another type."""
    value = parent.setdefault(key, kind())
    if not isinstance(value, kind):
        raise Refused("`%s` is not a JSON %s" % (key, "list" if kind is list else "object"))
    return value


def without_ours(handlers):
    """The handlers that do not run this hook."""
    return [entry for entry in handlers
            if not (isinstance(entry, dict) and "loop_hook.py" in str(entry.get("command")))]


def remove(events):
    """Drop this hook's handlers, and each group and list that this leaves empty."""
    for event in list(events):
        groups = events[event]
        if not isinstance(groups, list):
            continue
        kept = []
        for group in without_ours(groups):
            handlers = group.get("hooks") if isinstance(group, dict) else None
            if isinstance(handlers, list) and without_ours(handlers) != handlers:
                group["hooks"] = without_ours(handlers)
                if not group["hooks"]:
                    continue
            kept.append(group)
        if groups and not kept:
            del events[event]
        else:
            events[event] = kept


def registration(host):
    """The entry for this hook in the host's list of turn-end hooks."""
    entry = {"type": "command", "command": "python3 %s hook" % shlex.quote(HOOK), "timeout": 30}
    if host == "antigravity":
        return entry
    matcher = {"matcher": ""} if host in ("devin", "droid") else {}
    return dict(matcher, hooks=[entry])


def edited(text, host, scope, uninstall):
    """The configuration text after the change, or the same text when nothing changes."""
    try:
        old, data = (json.loads(text or "{}", parse_constant=reject) for _ in range(2))
    except ValueError as error:
        raise Refused("it is not plain JSON (%s)" % error)
    if not isinstance(data, dict):
        raise Refused("it is not a JSON object")
    # Antigravity has named groups of flat event lists; Devin's project file is the hooks object.
    name = "agent-loop" if host == "antigravity" else "hooks"
    nested = (host, scope) != ("devin", "project")
    events = container(data, name, dict) if nested else data
    remove(events)
    if not uninstall:
        container(events, "Stop", list).append(registration(host))
    if nested and not events and old.get(name) != {}:
        del data[name]
    return text if data == old else json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def plugin(text, uninstall):
    """The plugin text after the change; refuse a file that is not ours."""
    if text and PLUGIN_MARK not in text:
        raise Refused("it is another plugin")
    if uninstall:
        return ""
    with open(os.path.join(SCRIPTS, "amp_plugin.js"), encoding="utf-8") as handle:
        return handle.read().replace("__HOOK_PATH__", json.dumps(HOOK))


def write(path, text):
    """Replace the file atomically, keeping its permission bits; delete it when text is ""."""
    if not text:
        os.unlink(path)
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".agent-loop.", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
        if os.path.exists(path):
            shutil.copymode(path, temporary)
        os.replace(temporary, path)
    except BaseException:
        os.unlink(temporary)
        raise


def run(options):
    path = target(options.host, options.scope, options.workspace)
    try:
        old = ""
        if os.path.lexists(path):
            with open(path, encoding="utf-8") as handle:
                old = handle.read()
        new = (plugin(old, options.uninstall) if options.host == "amp"
               else edited(old, options.host, options.scope, options.uninstall))
    except (Refused, OSError, ValueError) as error:
        sys.stderr.write("Refused: %s: %s. Nothing was changed; correct the file or its "
                         "permissions and retry with --dry-run.\n" % (path, error))
        return 1
    print("path: %s" % path)
    if new == old:
        print("no change")
    elif options.dry_run:
        if options.uninstall:
            print("would remove this hook and keep everything else")
        else:
            print("would register this turn-end hook, replace its earlier entries, and keep "
                  "everything else:")
            print(new if options.host == "amp" else json.dumps(registration(options.host), indent=2))
    else:
        write(path, new)
        print("removed" if options.uninstall else "registered. %s" % HOSTS[options.host][-1])
    return 0


def main():
    parser = argparse.ArgumentParser(
        prog="install_hook.py", description="Register or remove the agent-loop turn-end hook.")
    parser.add_argument("--host", required=True, choices=sorted(HOSTS))
    parser.add_argument("--scope", required=True, choices=("user", "project"))
    parser.add_argument("--workspace", help="project directory; default: the repository top")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--uninstall", action="store_true")
    options = parser.parse_args()
    if options.workspace and not os.path.isdir(options.workspace):
        parser.error("--workspace %s is not a directory" % options.workspace)
    try:
        return run(options)
    except OSError as error:
        sys.stderr.write("Failed: %s. Inspect the file before retrying.\n" % error)
        return 1


if __name__ == "__main__":
    sys.exit(main())
