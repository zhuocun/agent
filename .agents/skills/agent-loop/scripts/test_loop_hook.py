#!/usr/bin/env python3
"""Tests for loop_hook.py, run as the agent and the hosts run it: as a subprocess."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "loop_hook.py")
ROOTS = ("DEVIN_PROJECT_DIR", "CLAUDE_PROJECT_DIR", "GROK_WORKSPACE_ROOT")


def item(ident, status="ready", **fields):
    return dict({"id": ident, "status": status, "title": "work", "done_when": "seen"}, **fields)


class Base(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        self.work = os.path.join(self.root, "work")
        self.elsewhere = os.path.join(self.root, "elsewhere")
        for folder in (os.path.join(self.work, ".git"), os.path.join(self.work, "sub"),
                       os.path.join(self.elsewhere, ".git")):
            os.makedirs(folder)
        self.path = os.path.join(self.work, ".agent-loop.json")

    def write(self, *queue, **header):
        state = {"goal": "g", "done_when": "d", "owner": "s1", "stop": "", "budget": 50}
        with open(self.path, "w", encoding="utf-8") as handle:
            json.dump(dict(state, queue=list(queue), **header), handle)

    def read(self):
        with open(self.path, encoding="utf-8") as handle:
            return json.load(handle)

    def run_script(self, *args, stdin="", cwd=None, env=()):
        environment = {key: value for key, value in os.environ.items() if key not in ROOTS}
        environment["XDG_STATE_HOME"] = os.path.join(self.root, "state")
        environment.update(env)
        return subprocess.run([sys.executable, "-B", SCRIPT] + list(args), input=stdin,
                              cwd=cwd or self.work, env=environment, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, universal_newlines=True, encoding="utf-8")

    def next(self):
        result = self.run_script("next")
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def end_turn(self, session="s1", args=("hook",), cwd=None, env=(), **event):
        event = dict({"hook_event_name": "Stop", "session_id": session, "cwd": self.work}, **event)
        result = self.run_script(*args, stdin=json.dumps(event), cwd=cwd or self.elsewhere, env=env)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def later(self):
        """Age the last grant, as a real turn would."""
        side = os.path.join(self.work, ".agent-loop.hook.json")
        with open(side, encoding="utf-8") as handle:
            count = json.load(handle)
        count["at"] -= 10
        with open(side, "w", encoding="utf-8") as handle:
            json.dump(count, handle)


class NextTest(Base):
    def test_work_lists_what_can_run_with_doing_first(self):
        self.write(item("T1", after=["T2"]), item("T2"), item("T3", "doing"), item("T4", "waiting"))
        output = self.next()
        self.assertTrue(output.startswith("work: 2 can run, 1 waiting, 0 for the user."), output)
        self.assertLess(output.index('"T3"'), output.index('"T2"'))
        self.assertNotIn('"id": "T1"', output)

    def test_work_says_how_to_record_an_item_that_cannot_go_on_and_a_pause(self):
        self.write(item("T1", "doing"))
        for text in (self.next(), self.end_turn()["reason"]):
            for part in ("`waiting` with a `check`", "`user` with an `ask` and a `because`",
                         "`after`", "set `stop`", "run `next` again"):
                self.assertIn(part, text)

    def test_only_waiting_and_user_items_let_the_turn_end(self):
        self.write(item("T1", "waiting", check="test -f a; test -f b"),
                   item("T2", "user", ask="which?"), item("T3", after=["T2"]))
        output = self.next()
        self.assertTrue(output.startswith("idle: 0 can run, 1 waiting, 1 for the user."), output)
        self.assertIn("test -f a; test -f b", output)

    def test_empty_queue_is_work_until_the_goal_is_recorded_as_done(self):
        self.write()
        self.assertTrue(self.next().startswith("work: "))
        self.write(stop="done")
        self.assertTrue(self.next().startswith("stopped: "))

    def test_a_pause_outranks_work_and_problems(self):
        self.write(item("T1"), item("T1"), stop="paused: wait for me")
        self.assertTrue(self.next().startswith("stopped: `stop` is `paused: wait for me`"))

    def test_each_problem_is_work_and_names_its_item(self):
        cases = [
            ([item("T1", "done")], {}, "T1: `status` must be"),
            ([item("T1"), item("T1")], {}, "T1 names more than one item"),
            ([item("T1", after=["T9"])], {}, "T1: `after` names T9"),
            ([item("T1", after="T2")], {}, "T1: `after` must be a list"),
            ([item("T1", after=[{}])], {}, "T1: `after` must be a list"),
            ([item("T1", tries=3)], {}, "T1 failed 3 times"),
            ([item("T1", tries="3")], {}, "T1: `tries` must be"),
            ([item("")], {}, "item 1 needs an `id`"),
            ([item("T1")], {"stop": "done"}, "`stop` is `done` but items are open"),
            ([item("T1")], {"budget": "50"}, "`budget` must be"),
            (["T1"], {}, "`queue` must be a list of objects"),
            ([item("T1", after=["T2"]), item("T2", after=["T1"])], {}, "form a cycle"),
        ]
        for queue, header, expected in cases:
            with self.subTest(expected):
                self.write(*queue, **header)
                output = self.next()
                self.assertTrue(output.startswith("work: Do not end the turn."), output)
                self.assertIn(expected, output)

    def test_a_syntax_error_is_work_and_gives_its_position(self):
        with open(self.path, "w", encoding="utf-8") as handle:
            handle.write('{"goal": "g",\n "queue": [}')
        output = self.next()
        self.assertTrue(output.startswith("work: "), output)
        self.assertIn("line 2 column 12", output)

    def test_a_damaged_log_is_work_unless_the_loop_is_paused(self):
        for line in ('{"id": "T0", "resu', '{"id": "T0"}', "[]"):
            with self.subTest(line):
                with open(os.path.join(self.work, ".agent-loop.log"), "w", encoding="utf-8") as handle:
                    handle.write(line + "\n")
                self.write(item("T1"))
                self.assertIn(".agent-loop.log, then run `next` again: line 1", self.next())
                self.assertIn(".agent-loop.log", self.end_turn()["reason"])
                self.write(item("T1"), stop="paused: wait")
                self.assertTrue(self.next().startswith("stopped: "))
                self.assertEqual(self.end_turn(), {})

    def test_a_pause_ends_only_when_the_user_resumes(self):
        self.write(item("T1"), stop="paused: wait")
        self.assertNotIn("adds a task", self.next())
        self.write(stop="done")
        self.assertIn("adds a task", self.next())

    def test_found_from_a_subdirectory_but_not_past_the_repository_top(self):
        self.write(item("T1"))
        self.assertEqual(self.run_script("next", cwd=os.path.join(self.work, "sub")).returncode, 0)
        os.rename(self.path, os.path.join(self.root, ".agent-loop.json"))
        result = self.run_script("next")
        self.assertEqual((result.returncode, result.stdout), (2, ""))
        self.assertIn("no .agent-loop.json", result.stderr)


class SettleTest(Base):
    def test_close_logs_the_item_and_frees_its_dependants(self):
        self.write(item("T1", "doing", title="修复"), item("T2", after=["T1"]))
        os.chmod(self.path, 0o640)
        output = self.run_script("close", "T1", "12 tests\npass — “ok”").stdout
        self.assertIn('"id": "T2"', output)
        self.assertEqual([entry["id"] for entry in self.read()["queue"]], ["T2"])
        self.assertEqual(os.stat(self.path).st_mode & 0o777, 0o640)
        with open(os.path.join(self.work, ".agent-loop.log"), encoding="utf-8") as handle:
            entry = json.loads(handle.read())
        self.assertEqual((entry["id"], entry["result"], entry["evidence"], entry["item"]["title"]),
                         ("T1", "closed", "12 tests\npass — “ok”", "修复"))

    def test_a_cancelled_item_meets_no_dependency(self):
        self.write(item("T1"), item("T2", after=["T1"]))
        self.assertIn("T2: `after` names T1", self.run_script("cancel", "T1", "user dropped it").stdout)

    def test_a_logged_item_left_in_the_queue_is_neither_run_nor_logged_again(self):
        for command, word in (("close", "closed"), ("cancel", "cancelled")):
            with self.subTest(command):
                ident = "T-" + command
                self.write(item(ident))
                self.run_script(command, ident, "why")
                self.write(item(ident))  # As after an interruption between the two writes.
                self.assertIn("%s is already %s" % (ident, word), self.next())
                self.assertEqual(self.run_script(command, ident, "why").returncode, 2)
        with open(os.path.join(self.work, ".agent-loop.log"), encoding="utf-8") as handle:
            self.assertEqual(len(handle.readlines()), 2)

    def test_a_malformed_queue_is_a_readable_error(self):
        self.write("T1")
        result = self.run_script("close", "T1", "seen")
        self.assertEqual(result.returncode, 2)
        self.assertIn("agent-loop: ", result.stderr)

    def test_a_wrong_command_changes_nothing(self):
        self.write(item("T1"))
        before = self.read()
        for args in (("close", "T9", "x"), ("close", "T1", " "), ("close", "T1"), ("done", "T1"),
                     ("next", "T1")):
            with self.subTest(args):
                result = self.run_script(*args)
                self.assertEqual(result.returncode, 2)
                self.assertIn("agent-loop: ", result.stderr)
                self.assertEqual(self.read(), before)
        self.assertFalse(os.path.exists(os.path.join(self.work, ".agent-loop.log")))


class HookTest(Base):
    def test_the_owner_gets_the_same_instruction_as_next(self):
        self.write(item("T1"))
        reply = self.end_turn()
        self.assertEqual(reply["decision"], "block")
        self.assertIn("automatic turn 1 of 50. " + self.next()[len("work: "):].strip(), reply["reason"])

    def test_no_turn_for_idle_stopped_or_another_session(self):
        self.write(item("T1"))
        self.assertEqual(self.end_turn("s2"), {})
        self.write(item("T1"), stop="paused: later")
        self.assertEqual(self.end_turn(), {})
        self.write(item("T1", "user", ask="which?"))
        self.assertEqual(self.end_turn(), {})

    def test_no_turn_for_events_that_do_not_end_a_main_turn(self):
        self.write(item("T1"))
        for event in ({"hook_event_name": "SessionStart"}, {"agent_id": "a"}, {"error": "failed"},
                      {"subagentType": "explore"}, {"reason": "shutdown"}, {"session_id": ""}):
            with self.subTest(event):
                self.assertEqual(self.end_turn(**event), {})

    def test_the_budget_ends_the_loop_and_a_new_goal_restores_it(self):
        self.write(item("T1"), budget=2)
        self.assertNotIn("last automatic turn", self.end_turn()["reason"])
        self.later()
        self.assertIn("last automatic turn", self.end_turn()["reason"])
        self.later()
        self.assertEqual(self.end_turn(), {})
        self.write(item("T1"), budget=2, goal="another")
        self.assertIn("turn 1 of 2", self.end_turn()["reason"])

    def test_the_budget_holds_for_instant_turns_and_unowned_loops(self):
        self.write(item("T1"), budget=1)
        self.assertIn("last automatic turn", self.end_turn()["reason"])
        self.assertEqual(self.end_turn(), {})
        self.write(item("T1"), budget=0, owner="")
        self.assertEqual(self.end_turn(), {})

    def test_a_damaged_count_starts_again(self):
        self.write(item("T1"))
        with open(os.path.join(self.work, ".agent-loop.hook.json"), "w", encoding="utf-8") as handle:
            handle.write("{")
        self.assertIn("turn 1 of 50", self.end_turn()["reason"])

    def test_a_second_registration_does_not_spend_the_budget(self):
        self.write(item("T1"))
        self.assertEqual(self.end_turn(), self.end_turn())
        self.later()
        self.assertIn("turn 2 of 50", self.end_turn()["reason"])

    def test_an_unowned_loop_tells_each_session_its_id_once(self):
        self.write(item("T1"), owner="")
        for session in ("s1", "s2"):
            self.assertIn("set `owner` to `%s`" % session, self.end_turn(session)["reason"])
            self.assertEqual(self.end_turn(session), {})
        self.write(item("T1", "user", ask="which?"))
        self.assertEqual(self.end_turn(), {})  # Owned and idle: the next handover starts afresh.
        self.write(item("T1"), owner="")
        self.assertIn("set `owner` to `s2`", self.end_turn("s2")["reason"])

    def test_a_broken_file_goes_back_to_the_last_owner_only(self):
        self.write(item("T1"), budget=2)
        self.end_turn()
        self.later()
        with open(self.path, "w", encoding="utf-8") as handle:
            handle.write("{")
        self.assertEqual(self.end_turn("s2"), {})
        reason = self.end_turn()["reason"]
        self.assertIn("turn 2 of 2", reason)
        self.assertIn("not valid JSON", reason)

    def test_empty_optional_fields_do_not_stop_the_loop(self):
        self.write(item("T1"))
        self.assertIn("reason", self.end_turn(reason=None, agent_id=None, subagentType="", error=None))

    def test_the_workspace_comes_from_whatever_the_host_supplies(self):
        self.write(item("T1"))
        sources = [{"workspaceRoot": self.work}, {"env": {"DEVIN_PROJECT_DIR": self.work}},
                   {"cwd": self.work}]
        for source in sources:
            with self.subTest(source):
                event = json.dumps({"session_id": "s1", "workspaceRoot": source.get("workspaceRoot")})
                result = self.run_script("hook", stdin=event, env=source.get("env", {}),
                                         cwd=source.get("cwd", self.elsewhere))
                self.assertIn("reason", json.loads(result.stdout))

    def test_a_conversation_event_is_answered_with_continue(self):
        self.write(item("T1"))
        event = json.dumps({"conversationId": "s1", "workspacePaths": [self.work], "error": ""})
        result = self.run_script("hook", stdin=event, cwd=self.elsewhere)
        self.assertEqual(json.loads(result.stdout)["decision"], "continue")

    def test_an_earlier_registration_still_works(self):
        self.write(item("T1"))
        self.assertIn("reason", self.end_turn(args=("--host", "codex")))

    def test_bad_input_never_breaks_the_turn(self):
        for stdin in ("", "[]", "{", "null"):
            with self.subTest(stdin):
                result = self.run_script("hook", stdin=stdin)
                self.assertEqual((result.returncode, result.stdout), (0, "{}\n"))


class OtherCheckoutTest(Base):
    """The host reports one checkout; the session keeps its queue in another."""

    def queue(self, folder, *queue, **header):
        self.path = os.path.join(folder, ".agent-loop.json")
        self.write(*queue, **header)
        self.assertEqual(self.run_script("next", cwd=folder).returncode, 0)
        return self.path

    def records(self):
        folder = os.path.join(self.root, "state", "agent-loop")
        return [os.path.join(folder, name) for name in os.listdir(folder)]

    def end_in(self, folder, session, env=()):
        event = json.dumps({"session_id": session, "cwd": folder})
        result = self.run_script("hook", stdin=event, cwd=self.root, env=env)
        self.assertEqual((result.returncode, result.stderr), (0, ""))
        return json.loads(result.stdout).get("reason", "")

    def test_each_owner_continues_its_own_queue_whichever_checkout_is_reported(self):
        first = self.queue(self.elsewhere, item("T1"), owner="s1")
        for owner in ("s2", "../../s/2", "é" * 300):
            second = self.queue(self.work, item("T1"), owner=owner)
            for folder in (self.elsewhere, self.work, self.root):
                with self.subTest(folder=folder, owner=owner):
                    self.assertIn(first, self.end_in(folder, "s1"))
                    self.assertIn(second, self.end_in(folder, owner))
                    self.assertEqual(self.end_in(folder, "s3"), "")
        self.assertEqual(sorted(os.listdir(self.root)), ["elsewhere", "state", "work"])
        self.assertEqual(len(self.records()), 4)

    def test_the_reported_folder_wins_over_the_record_and_an_unowned_queue_does_not(self):
        reported = self.queue(self.elsewhere, item("T1"), owner="s1")
        other = self.queue(self.work, item("T1"), owner="s1")
        self.assertIn(reported, self.end_in(self.elsewhere, "s1"))
        self.queue(self.elsewhere, item("T1"), owner="")
        self.assertIn(other, self.end_in(self.elsewhere, "s1"))
        self.assertIn("has no owner", self.end_in(self.elsewhere, "s2"))

    def test_an_owned_queue_in_any_reported_folder_wins_over_an_unowned_one(self):
        self.queue(self.elsewhere, item("T1"), owner="")
        self.path = os.path.join(self.work, ".agent-loop.json")
        self.write(item("T1"))
        self.assertIn("automatic turn",
                      self.end_in(self.elsewhere, "s1", env={"CLAUDE_PROJECT_DIR": self.work}))

    def test_a_record_ends_with_the_ownership_the_queue_or_the_loop(self):
        self.queue(self.work, item("T1"), owner="s1")
        self.assertIn("automatic turn", self.end_in(self.elsewhere, "s1"))
        self.write(item("T1"), owner="s1", stop="paused: wait")
        self.assertEqual(self.end_in(self.elsewhere, "s1"), "")
        for owner in ("s2", ""):
            self.write(item("T1"), owner=owner)
            self.assertEqual(self.end_in(self.elsewhere, "s1"), "")
        os.remove(self.path)
        self.queue(self.elsewhere, item("T1"), owner="")
        self.assertIn("has no owner", self.end_in(self.elsewhere, "s1"))

    def test_a_queue_broken_in_another_checkout_goes_back_to_its_last_owner(self):
        self.queue(self.work, item("T1"), owner="s1")
        self.end_in(self.elsewhere, "s1")
        with open(self.path, "w", encoding="utf-8") as handle:
            handle.write("{")
        self.assertIn("not valid JSON", self.end_in(self.elsewhere, "s1"))
        self.assertEqual(self.end_in(self.elsewhere, "s2"), "")

    def test_a_damaged_record_leaves_the_reported_folder_in_charge(self):
        for content in ("", "{", "[]", '{"queue": 1}', '{"queue": ["x"]}',
                        json.dumps({"queue": self.root})):
            with self.subTest(content):
                self.queue(self.work, item("T1"), owner="s1")
                for record in self.records():
                    with open(record, "w", encoding="utf-8") as handle:
                        handle.write(content)
                self.assertIn("automatic turn", self.end_in(self.work, "s1"))
                self.queue(self.elsewhere, item("T1"), owner="", goal=content)
                self.assertIn("has no owner", self.end_in(self.elsewhere, "s1"))

    def test_the_commands_and_the_hook_work_where_nothing_can_be_recorded(self):
        blocked = os.path.join(self.root, "a file")
        with open(blocked, "w"):
            pass
        for number, env in enumerate(({"XDG_STATE_HOME": blocked}, {"XDG_STATE_HOME": "here"},
                                      {"XDG_STATE_HOME": "", "HOME": "there"})):
            with self.subTest(env):
                self.write(item("A%d" % number), item("B%d" % number), item("T3"))
                for args in (("next",), ("close", self.read()["queue"][0]["id"], "seen"),
                             ("cancel", self.read()["queue"][1]["id"], "dropped")):
                    self.assertEqual(self.run_script(*args, env=env).returncode, 0)
                self.assertIn("automatic turn", self.end_in(self.work, "s1", env=env))
                self.assertFalse({"here", "there"} & set(os.listdir(self.work)))
        self.write(item("T3"), owner="")
        self.assertEqual(self.run_script("next").returncode, 0)
        self.assertFalse(os.path.exists(os.path.join(self.root, "state")))
        self.write(item("T3"), owner=5)
        self.assertEqual(self.run_script("next").returncode, 0)
        self.assertFalse(os.path.exists(os.path.join(self.root, "state")))


if __name__ == "__main__":
    unittest.main()
