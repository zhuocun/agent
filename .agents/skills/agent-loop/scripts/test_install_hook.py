#!/usr/bin/env python3
"""Tests for install_hook.py, run as a subprocess with a temporary home."""
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = os.path.dirname(os.path.abspath(__file__))
INSTALLER = os.path.join(SCRIPTS, "install_hook.py")
FILES = {
    ("claude", "user"): ".claude/settings.json",
    ("claude", "project"): ".claude/settings.local.json",
    ("codex", "user"): ".codex/hooks.json",
    ("codex", "project"): ".codex/hooks.json",
    ("grok", "user"): ".grok/hooks/agent-loop.json",
    ("grok", "project"): ".grok/hooks/agent-loop.json",
    ("antigravity", "user"): ".gemini/config/hooks.json",
    ("antigravity", "project"): ".agents/hooks.json",
    ("devin", "user"): ".config/devin/config.json",
    ("devin", "project"): ".devin/hooks.v1.json",
    ("droid", "user"): ".factory/settings.local.json",
    ("droid", "project"): ".factory/settings.local.json",
}
OTHER = {"type": "command", "command": "echo other"}


COMMAND = "python3 %s hook" % shlex.quote(os.path.join(os.path.realpath(SCRIPTS), "loop_hook.py"))
OURS = {"type": "command", "command": COMMAND, "timeout": 30}


def shape(host, scope, *handlers):
    """The host's configuration with one group for each handler at the end of a turn."""
    if host == "antigravity":
        return {"agent-loop": {"Stop": list(handlers)}}
    matcher = {"matcher": ""} if host in ("devin", "droid") else {}
    events = {"Stop": [dict(matcher, hooks=[handler]) for handler in handlers]}
    return events if (host, scope) == ("devin", "project") else {"hooks": events}


class Base(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        self.home, self.work = os.path.join(self.root, "home"), os.path.join(self.root, "it's work")
        os.makedirs(self.home)
        os.makedirs(self.work)

    def path(self, host, scope):
        return os.path.join(self.home if scope == "user" else self.work, FILES[host, scope])

    def put(self, path, text):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)

    def get(self, path):
        with open(path, encoding="utf-8") as handle:
            return handle.read()

    def install(self, host, scope, *args, installer=INSTALLER, expect=0, env=()):
        env = dict({"HOME": self.home, "PATH": os.environ["PATH"]}, **dict(env))
        result = subprocess.run(
            [sys.executable, "-B", installer, "--host", host, "--scope", scope, "--workspace",
             self.work] + list(args), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            universal_newlines=True, encoding="utf-8")
        self.assertEqual(result.returncode, expect, result.stderr)
        return result.stdout + result.stderr


class JsonHostTest(Base):
    def test_install_repeat_and_uninstall_keep_other_settings(self):
        for host, scope in FILES:
            with self.subTest(host=host, scope=scope):
                path = self.path(host, scope)
                original = dict(shape(host, scope, OTHER), other={"名": [1]})
                self.put(path, json.dumps(original))
                os.chmod(path, 0o600)
                self.install(host, scope)
                self.assertEqual(json.loads(self.get(path)),
                                 dict(shape(host, scope, OTHER, OURS), other={"名": [1]}))
                self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)
                self.assertIn("no change", self.install(host, scope))
                self.install(host, scope, "--uninstall")
                self.assertEqual(json.loads(self.get(path)), original)

    def test_a_new_file_holds_only_the_hook_and_uninstall_empties_it(self):
        for host, scope in FILES:
            with self.subTest(host=host, scope=scope):
                path = self.path(host, scope)
                self.assertIn("no change", self.install(host, scope, "--uninstall"))
                self.assertFalse(os.path.exists(path))
                self.install(host, scope)
                self.assertEqual(json.loads(self.get(path)), shape(host, scope, OURS))
                self.install(host, scope, "--uninstall")
                self.assertEqual(json.loads(self.get(path)), {})

    def test_uninstall_leaves_a_file_without_the_hook_alone(self):
        path = self.path("claude", "user")
        for text in ('{"hooks": {}}', '{"hooks":{"Stop":[]},"model":"m"}'):
            with self.subTest(text):
                self.put(path, text)
                self.assertIn("no change", self.install("claude", "user", "--uninstall"))
                self.assertEqual(self.get(path), text)

    def test_a_host_variable_moves_the_user_file(self):
        for host, variable, name in (("claude", "CLAUDE_CONFIG_DIR", "settings.json"),
                                     ("codex", "CODEX_HOME", "hooks.json"),
                                     ("grok", "GROK_HOME", "hooks/agent-loop.json")):
            with self.subTest(host):
                folder = os.path.join(self.root, host)
                self.install(host, "user", env={variable: folder})
                self.assertIn(COMMAND, self.get(os.path.join(folder, name)))

    def test_install_replaces_every_earlier_registration(self):
        path = self.path("droid", "user")
        old = {"type": "command", "command": "python3 /old/loop_hook.py --host droid"}
        self.put(path, json.dumps({"hooks": {
            "Stop": [{"matcher": "", "hooks": [old, OTHER]}],
            "SessionStart": [{"matcher": "", "hooks": [old]}]}}))
        self.install("droid", "user")
        self.assertNotIn("/old/", self.get(path))
        self.assertEqual(self.get(path).count("loop_hook.py"), 1)
        self.assertNotIn("SessionStart", self.get(path))

    def test_refuses_what_it_cannot_merge(self):
        path = self.path("claude", "user")
        for text in ("{ // comment\n}", "[]", '{"a": NaN}', '{"hooks": []}', '{"hooks": {"Stop": {}}}'):
            with self.subTest(text):
                self.put(path, text)
                self.assertIn("Refused: " + path, self.install("claude", "user", expect=1))
                self.assertEqual(self.get(path), text)

    def test_dry_run_shows_the_command_but_no_setting_and_writes_nothing(self):
        path = self.path("claude", "user")
        for text in ('{"model": "m",  "apiKey": "secret"}', '{\n  "apiKey": "secret"\n}\n'):
            with self.subTest(text):
                self.put(path, text)
                output = self.install("claude", "user", "--dry-run")
                self.assertIn(COMMAND, output)
                self.assertNotIn("secret", output)
                self.assertEqual(self.get(path), text)

    def test_a_linked_configuration_stays_a_link(self):
        real, path = os.path.join(self.root, "dotfiles.json"), self.path("claude", "user")
        self.put(real, "{}")
        os.makedirs(os.path.dirname(path))
        os.symlink(real, path)
        self.install("claude", "user")
        self.assertTrue(os.path.islink(path))
        self.assertIn("loop_hook.py hook", self.get(real))
        self.install("claude", "user", "--uninstall")
        self.assertEqual(json.loads(self.get(path)), {})

    def test_the_registered_command_runs_from_a_path_that_needs_quoting(self):
        copy = os.path.join(self.root, "a skill's copy")
        shutil.copytree(SCRIPTS, copy)
        self.install("claude", "user", installer=os.path.join(copy, "install_hook.py"))
        settings = json.loads(self.get(self.path("claude", "user")))
        command = settings["hooks"]["Stop"][0]["hooks"][0]["command"]
        self.put(os.path.join(self.work, ".agent-loop.json"), json.dumps(
            {"goal": "g", "owner": "s1", "queue": [{"id": "T1", "status": "ready"}]}))
        event = json.dumps({"session_id": "s1", "cwd": self.work})
        reply = subprocess.run(command, shell=True, input=event, stdout=subprocess.PIPE,
                               universal_newlines=True)
        self.assertEqual(json.loads(reply.stdout)["decision"], "block")


class PluginTest(Base):
    def test_install_update_and_uninstall(self):
        for base, scope in ((os.path.join(self.home, ".config"), "user"),
                            (os.path.join(self.work, ".amp"), "project")):
            with self.subTest(scope):
                path = os.path.join(base, "amp/plugins" if scope == "user" else "plugins",
                                    "agent-loop.js")
                self.install("amp", scope)
                current = self.get(path)
                self.assertIn(json.dumps(os.path.join(SCRIPTS, "loop_hook.py")), current)
                self.put(path, current + "// earlier version\n")
                self.install("amp", scope)
                self.assertEqual(self.get(path), current)
                self.install("amp", scope, "--uninstall")
                self.assertFalse(os.path.exists(path))

    def test_refuses_another_plugin_with_the_same_name(self):
        path = os.path.join(self.home, ".config/amp/plugins/agent-loop.js")
        self.put(path, "export default () => {}\n")
        for args in ((), ("--uninstall",)):
            self.assertIn("another plugin", self.install("amp", "user", *args, expect=1))
            self.assertEqual(self.get(path), "export default () => {}\n")


if __name__ == "__main__":
    unittest.main()
