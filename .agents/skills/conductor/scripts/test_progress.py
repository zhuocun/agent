import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

SCRIPT = Path(__file__).with_name('progress.py')
PLAN = {'goal': 'Add an export', 'requirements': ['Totals match', 'Guide exists'], 'work': ['Export API', 'Final check']}
WORKER = {'work': 'Export API', 'kind': 'work', 'agent': 'Worker: A', 'minutes': 10}


class ProgressTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.page = Path(folder.name) / 'run' / 'progress.html'

    def call(self, events, *args):
        body = events if isinstance(events, str) else json.dumps(events)
        return subprocess.run([sys.executable, SCRIPT, self.page, *args], input=body, capture_output=True, text=True)

    def record(self, *batches):
        for events in batches:
            done = self.call(events)
            self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(self.call('', '--show').stdout)

    def refuse(self, events, reason):
        before = self.page.read_bytes() if self.page.exists() else None
        done = self.call(events)
        self.assertEqual(done.returncode, 1)
        self.assertIn(reason, done.stderr)
        self.assertEqual(self.page.read_bytes() if self.page.exists() else None, before)

    def test_records_a_run_from_plan_to_evidence(self):
        self.record(PLAN, {'start': [WORKER]})
        out = self.call({'end': [{'work': 'export api', 'result': 'done', 'note': 'Streams'}],
                         'start': [{**WORKER, 'kind': 'review', 'agent': 'Reviewer: B'}]}).stdout
        self.assertIn('Running: Export API (Reviewer: B)', out)
        self.assertIn('Not started: Final check', out)
        got = self.record({'end': [{'work': 'Export API', 'result': 'pass', 'note': 'Matches'}], 'met': {'1': '31 tests pass'}})
        self.assertEqual([(r['kind'], r['result'], r['note']) for r in got['work'][0]['runs']],
                         [('work', 'done', 'Streams'), ('review', 'pass', 'Matches')])
        self.assertEqual(got['requirements'], [{'text': 'Totals match', 'met': '31 tests pass'}, {'text': 'Guide exists'}])
        for run in got['work'][0]['runs']:
            for key in ('start', 'end'):
                self.assertLess(abs(datetime.now().astimezone() - datetime.fromisoformat(run[key])), timedelta(minutes=1))
        self.assertNotIn('met', self.record({'met': {'1': None}})['requirements'][0])

    def test_a_late_event_keeps_its_own_time(self):
        got = self.record(PLAN, {'start': [{**WORKER, 'at': '2026-01-02T03:04:05Z'}]})
        self.assertEqual(datetime.fromisoformat(got['work'][0]['runs'][0]['start']), datetime.fromisoformat('2026-01-02T03:04:05+00:00'))
        end = {'work': 'Export API', 'result': 'done', 'note': 'x'}
        for at in ('soon', 20260102, '9999-12-31T23:59:59-12:00'):
            self.refuse({'end': [{**end, 'at': at}]}, 'ISO 8601')
        self.refuse({'end': [{**end, 'at': '2026-01-02T03:04:04Z'}]}, 'before the start')
        got = self.record({'end': [{**end, 'at': '2026-01-02T04:04:05+01:00'}]})
        self.assertEqual(datetime.fromisoformat(got['work'][0]['runs'][0]['end']), datetime.fromisoformat('2026-01-02T03:04:05+00:00'))

    def test_a_review_pair_ends_by_role(self):
        pair = [{**WORKER, 'kind': 'review', 'agent': a} for a in ('Visual reviewer: A', 'Correctness reviewer: B')]
        self.record(PLAN, {'start': pair})
        self.refuse({'end': [{'work': 'Export API', 'result': 'pass', 'note': 'x'}]}, 'Correctness reviewer: B')
        self.refuse({'end': [{'work': 'Export API', 'agent': 'Reviewer', 'result': 'pass', 'note': 'x'}]}, 'open: Visual reviewer: A; Correctness reviewer: B')
        runs = self.record({'end': [{'work': 'Export API', 'agent': 'Correctness reviewer', 'result': 'revise', 'note': 'x'}]})['work'][0]['runs']
        self.assertEqual([r.get('result') for r in runs], [None, 'revise'])

    def test_identical_open_runs_end_in_order(self):
        reviewer = {**WORKER, 'kind': 'review', 'agent': 'Reviewer: B'}
        self.record(PLAN, {'start': [reviewer]}, {'start': [reviewer]})
        end = {'end': [{'work': 'Export API', 'result': 'pass', 'note': 'x'}]}
        self.assertEqual([r.get('result') for r in self.record(end)['work'][0]['runs']], ['pass', None])
        self.assertEqual([r.get('result') for r in self.record(end)['work'][0]['runs']], ['pass', 'pass'])

    def test_own_work_starts_and_ends_in_one_call(self):
        own = {'work': 'Final check', 'agent': 'Orchestrator: C High'}
        self.record(PLAN)
        for agent in ('Orchestrator', own['agent']):
            got = self.record({'end': [{**own, 'agent': agent, 'result': 'pass', 'note': 'x'}], 'start': [{**own, 'kind': 'review', 'minutes': 2}]})
        self.assertEqual([(r['agent'], r.get('result')) for r in got['work'][1]['runs']], [(own['agent'], 'pass')] * 2)

    def test_a_start_names_the_model(self):
        self.record(PLAN)
        for agent in ('Orchestrator', 'Orchestrator:', ': A High', 'A High', 'Worker: via B CLI', 'Worker: (tag)'):
            with self.subTest(agent=agent):
                self.refuse({'start': [{**WORKER, 'agent': agent}]}, 'Orchestrator: <model> <effort>')
        self.record({'start': [{**WORKER, 'agent': 'Orchestrator: model unknown'}]})

    def test_needs_no_system_encoding_and_no_locks(self):
        without_locks = 'import runpy, sys; sys.modules["fcntl"] = None; sys.argv = sys.argv[1:]; runpy.run_path(sys.argv[0], run_name="__main__")'
        body = json.dumps({**PLAN, 'goal': '导出'}, ensure_ascii=False).encode('utf-8')
        env = {**os.environ, 'PYTHONIOENCODING': 'ascii', 'PYTHONUTF8': '0', 'LC_ALL': 'C'}
        for args in ([], ['--show']):
            done = subprocess.run([sys.executable, '-c', without_locks, SCRIPT, self.page, *args], input=body, capture_output=True, env=env)
            self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(json.loads(done.stdout.decode('utf-8'))['goal'], '导出')

    def test_a_page_the_browser_cannot_open_is_refused(self):
        self.page = self.page.with_suffix('.md')
        self.refuse(PLAN, 'progress.html')

    def test_decisions(self):
        out = self.record(PLAN, {'ask': [{'ask': 'Include voided?', 'why': 'No', 'options': ['No', 'Yes'], 'blocks': ['final check']}]})
        self.assertEqual(out['decisions'][0]['blocks'], ['Final check'])
        self.assertIn('Waiting for the user: 1. Include voided?', self.call({'notes': {'plan': 'p'}}).stdout)
        self.assertEqual(self.record({'answer': {'1': 'No'}})['decisions'][0]['answer'], 'No')

    def test_text_cannot_leave_the_data_block(self):
        nasty = '\n</script><script>alert("1")</script><!-- \\1 导出'
        got = self.record({**PLAN, 'goal': nasty}, {'start': [{**WORKER, 'agent': 'Worker: ' + nasty}]})
        self.assertEqual((got['goal'], got['work'][0]['runs'][0]['agent']), (nasty.strip(), 'Worker: ' + nasty))
        written = self.page.read_text(encoding='utf-8')
        self.assertNotIn('<', written[written.index('id="data">') + 10:written.index('\n</script>\n<!-- END OF DATA -->')])
        template = (SCRIPT.parent.parent / 'assets' / 'progress.html').read_text(encoding='utf-8')
        outside = lambda html: re.sub(r'(id="data">\n).*?(\n</script>)', r'\1\2', html, count=1, flags=re.S)
        self.assertEqual(outside(self.page.read_text(encoding='utf-8')), outside(template))

    def test_a_page_with_an_older_design_gets_the_current_one(self):
        self.record(PLAN)
        current = self.page.read_text(encoding='utf-8')
        self.page.write_text(re.sub(r'(<style[^>]*>).*?</style>', r'\1</style>', current, flags=re.S), encoding='utf-8')
        self.assertNotEqual(self.page.read_text(encoding='utf-8'), current)
        self.call({'notes': {}})
        self.assertEqual(self.page.read_text(encoding='utf-8'), current)

    def test_refuses_the_whole_call_and_says_why(self):
        self.refuse('{"goal": ', 'not valid JSON')
        self.record(PLAN)
        for events, reason in [
            ({}, 'at least one'),
            ({'started': []}, 'unknown event'),
            ({'work': ['export API']}, 'already lists'),
            ({'goal': 'Changed', 'start': [{**WORKER, 'work': 'Export'}]}, 'known: Export API, Final check'),
            ({'start': [{**WORKER, 'kind': 'check'}]}, 'kind is'),
            ({'start': [{**WORKER, 'kind': ['work']}]}, 'kind is'),
            ({'start': [{**WORKER, 'minutes': '9'}]}, 'above 0'),
            ('{"start": [{"work": "Export API", "kind": "work", "agent": "A", "minutes": 1e309}]}', 'above 0'),
            ({'end': [{'work': 'Export API', 'result': 'done', 'note': 'x'}]}, 'no open run'),
            ({'start': [WORKER], 'met': {'3': 'x'}}, 'use 1 to 2'),
            ({'met': {'1': ''}}, 'non-empty'),
            ({'answer': {'1': 'x'}}, 'nothing is recorded'),
            ('{"notes": {"n": NaN}}', 'not finite'),
            ('{"goal": "\\ud800"}', 'surrogates'),
        ]:
            with self.subTest(events=events):
                self.refuse(events, reason)
        self.record({'start': [WORKER]})
        self.refuse({'end': [{'work': 'Export API', 'result': 'pass', 'note': 'x'}]}, 'done, failed')

    def test_a_damaged_page_is_reported(self):
        self.record(PLAN)
        self.page.write_text(self.page.read_text(encoding='utf-8').replace('"goal": "', '"goal": '), encoding='utf-8')
        self.refuse({'notes': {}}, 'repair it by hand')
        self.page.write_text('<script type="application/json" id="data">\n{"work": []}\n</script>', encoding='utf-8')
        self.refuse({'notes': {}}, 'repair it by hand')
        self.page.unlink()
        self.page.mkdir()
        self.assertIn('Nothing recorded', self.call(PLAN).stderr)

    def test_calls_made_at_the_same_time_all_count(self):
        names = [f'W{i}' for i in range(12)]
        self.record({'work': names})
        calls = [subprocess.Popen([sys.executable, SCRIPT, self.page], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, text=True) for _ in names]
        for name, call in zip(names, calls):
            call.stdin.write(json.dumps({'start': [{**WORKER, 'work': name}]}))
            call.stdin.close()
        self.assertEqual([call.wait() for call in calls], [0] * 12)
        self.assertEqual([len(w['runs']) for w in self.record({'notes': {}})['work']], [1] * 12)


if __name__ == '__main__':
    unittest.main()
