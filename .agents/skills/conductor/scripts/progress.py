#!/usr/bin/env python3
"""Record the events of a run on its progress page. Python 3.9+, standard library only.

  python3 progress.py progress.html <<'JSON'   record events; the first call creates the page
  {...}
  JSON
  python3 progress.py progress.html --show     print the whole record, such as after a compaction

One call takes every event that has happened since the last call:

  goal          "what the user asked for, in one line"
  requirements  ["a DoD item", ...]                  adds them, numbered from 1
  work          ["piece of work", ...]               adds them in order, your final check last
  end           [{"work": "...", "result": "...", "note": "the finding, in one line"}]
  start         [{"work": "...", "kind": "work", "agent": "Worker: <model> <effort>", "minutes": 15}]
  met           {"1": "the evidence that proves requirement 1"}      null withdraws it
  ask           [{"ask": "the question", "why": "your recommendation and its reason",
                  "options": ["recommended", "other"], "blocks": ["work that waits for it"]}]
  answer        {"1": "what the user chose for decision 1"}
  notes         {"any key": "anything else to keep: verification plan, workspace, session ID"}

kind      "review" for a reviewer, a verifier or your own check, otherwise "work"
agent     the role line without its bullet; for your own work, "Orchestrator: <model> <effort>"
          with the model and effort you run on, or "Orchestrator: model unknown" if nothing
          tells you
minutes   how long you expect the run to take
result    "done" for work; the verdict you accept for a review: "pass", "revise" or "redo";
          "failed" for a run that died or stalled
end       closes the open run of that work; when runs of different agents are open, add "agent",
          of which the role is enough

A call applies its ends before its starts, so that a returned worker and its reviewer fit in one
call. Ends with agent "Orchestrator" come last, so that your own check can start and end in one.
A refused call records nothing and exits 1: correct it before you launch the agent.
The script stamps the time. To a start or end that you record late, add "at" with its ISO 8601
time, such as "2026-01-31T09:30:00+08:00".
Write goal, questions, notes and evidence for the user, in plain words.

Example, a worker that returned and the reviewer about to be launched:

  {"end": [{"work": "Export API", "result": "done", "note": "Streams the file"}],
   "start": [{"work": "Export API", "kind": "review", "agent": "Reviewer: <model> <effort>", "minutes": 8}]}
"""
import json
import os
import re
import sys
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None

TEMPLATE = Path(__file__).resolve().parent.parent / 'assets' / 'progress.html'
DATA = re.compile(r'(<script type="application/json" id="data">\n)(.*?)(\n</script>)', re.S)
KEYS = ('goal', 'requirements', 'work', 'end', 'start', 'met', 'ask', 'answer', 'notes')
RESULTS = {'work': ('done', 'failed'), 'review': ('pass', 'revise', 'redo', 'failed')}


class Refused(Exception):
    """An event the record cannot take. Nothing is written."""


def text(value, what):
    if not isinstance(value, str) or not value.strip():
        raise Refused(f'{what} must be non-empty text')
    return value.strip()


def items(value, what, kind):
    if not isinstance(value, list) or not all(isinstance(v, kind) for v in value):
        raise Refused(f'{what} must be a list of {"objects" if kind is dict else "strings"}')
    return value


def moment(event):
    if 'at' not in event:
        return datetime.now().astimezone().isoformat(timespec='seconds')
    try:
        return datetime.fromisoformat(event['at'].replace('Z', '+00:00')).astimezone().isoformat(timespec='seconds')
    except (AttributeError, OverflowError, ValueError):
        raise Refused(f'"at" must be an ISO 8601 time, not {event["at"]!r}') from None


def piece(record, event):
    name = text(event.get('work'), 'work')
    for w in record['work']:
        if w['name'].lower() == name.lower():
            return w
    known = ', '.join(w['name'] for w in record['work']) or 'none yet'
    raise Refused(f'no piece of work is named {name!r} (known: {known}); add a new one with "work"')


def numbered(entries, changes, what):
    if not isinstance(changes, dict):
        raise Refused(f'{what} must be an object keyed by number, such as {{"1": "..."}}')
    if changes and not entries:
        raise Refused(f'{what}: nothing is recorded to number yet; add it first')
    for key, value in changes.items():
        if not str(key).isdecimal() or not 1 <= int(key) <= len(entries):
            raise Refused(f'{what}: there is no number {key!r}; use 1 to {len(entries)}')
        yield entries[int(key) - 1], value


def end(record, event):
    """Close the open run the event names; of identical runs, the earliest."""
    work = piece(record, event)
    runs = [r for r in work['runs'] if 'end' not in r]
    if not runs:
        raise Refused(f'{work["name"]!r} has no open run to end; record its "start" first')
    agents = '; '.join(dict.fromkeys(r['agent'] for r in runs))
    if event.get('agent'):
        runs = [r for r in runs if r['agent'].lower().startswith(str(event['agent']).lower())]
        if not runs:
            raise Refused(f'{work["name"]!r} has no open run of {event["agent"]!r}; open: {agents}')
    if len({r['agent'] for r in runs}) > 1:
        raise Refused(f'{work["name"]!r} has several open runs; add "agent", one of: {agents}')
    run, result = runs[0], event.get('result')
    if result not in RESULTS[run['kind']]:
        raise Refused(f'the result of a {run["kind"]} run is one of {", ".join(RESULTS[run["kind"]])}, not {result!r}')
    ended = moment(event)
    if datetime.fromisoformat(ended) < datetime.fromisoformat(moment({'at': run['start']})):
        raise Refused(f'the end {ended} is before the start {run["start"]}')
    run.update(end=ended, result=result, note=text(event.get('note'), 'note'))


def start(record, event):
    work, kind, minutes = piece(record, event), event.get('kind'), event.get('minutes')
    if kind not in ('work', 'review'):
        raise Refused(f'kind is "work" or "review", not {kind!r}')
    if isinstance(minutes, bool) or not isinstance(minutes, (int, float)) or not 0 < minutes <= 525600:
        raise Refused('minutes must be a number above 0 and at most 525600')
    agent = text(event.get('agent'), 'agent')
    if not re.match(r'[^:]*[^:\s][^:]*:\s*(?!via\b|\()\S', agent):
        raise Refused(f'agent names the role and the model, such as "Orchestrator: <model> <effort>", not {agent!r}')
    work['runs'].append({'kind': kind, 'agent': agent, 'start': moment(event), 'minutes': minutes})


def own(event):
    return str(event.get('agent', '')).lower().startswith('orchestrator')


def apply(record, events):
    if not isinstance(events, dict) or not events:
        raise Refused('expected one JSON object with at least one event')
    unknown = [k for k in events if k not in KEYS]
    if unknown:
        raise Refused(f'unknown event {unknown[0]!r}; use {", ".join(KEYS)}')
    if 'goal' in events:
        record['goal'] = text(events['goal'], 'goal')
    for item in items(events.get('requirements', []), 'requirements', str):
        record['requirements'].append({'text': text(item, 'a requirement')})
    for name in items(events.get('work', []), 'work', str):
        if any(w['name'].lower() == name.strip().lower() for w in record['work']):
            raise Refused(f'work already lists {name!r}')
        record['work'].append({'name': text(name, 'a piece of work'), 'runs': []})
    ends = items(events.get('end', []), 'end', dict)
    starts = items(events.get('start', []), 'start', dict)
    for step, batch in (end, [e for e in ends if not own(e)]), (start, starts), (end, [e for e in ends if own(e)]):
        for event in batch:
            step(record, event)
    for requirement, evidence in numbered(record['requirements'], events.get('met', {}), 'met'):
        requirement.pop('met', None)
        if evidence is not None:
            requirement['met'] = text(evidence, 'the evidence')
    for event in items(events.get('ask', []), 'ask', dict):
        record['decisions'].append({
            'ask': text(event.get('ask'), 'ask'), 'why': text(event.get('why'), 'why'),
            'options': [text(o, 'an option') for o in items(event.get('options', []), 'options', str)],
            'blocks': [piece(record, {'work': b})['name'] for b in items(event.get('blocks', []), 'blocks', str)]})
    for decision, answer in numbered(record['decisions'], events.get('answer', {}), 'answer'):
        decision['answer'] = text(answer, 'the answer')
    if not isinstance(events.get('notes', {}), dict):
        raise Refused('notes must be an object')
    record.setdefault('notes', {}).update(events.get('notes', {}))


def standing(record):
    runs = [f'{w["name"]} ({r["agent"]})' for w in record['work'] for r in w['runs'] if 'end' not in r]
    unmet = [str(i) for i, r in enumerate(record['requirements'], 1) if 'met' not in r]
    idle = [w['name'] for w in record['work'] if not w['runs']]
    asks = [f'{i}. {d["ask"]}' for i, d in enumerate(record['decisions'], 1) if 'answer' not in d]
    lines = ['Running: ' + ('; '.join(runs) or 'nothing')]
    lines += ['Not started: ' + ', '.join(idle)] if idle else []
    lines += ['Requirements without evidence: ' + ', '.join(unmet)] if unmet else []
    lines += ['Waiting for the user: ' + ' '.join(asks)] if asks else []
    return '\n'.join(lines)


def load(page):
    """The record in the page's data block, or the template's empty one before there is a page."""
    html = (page if page.exists() else TEMPLATE).read_text(encoding='utf-8')
    found = DATA.search(html)
    if not found:
        raise Refused(f'{page} is not a progress page: it has no data block')
    try:
        record = json.loads(found[2])
        for name in ('requirements', 'decisions', 'work'):
            if not isinstance(record[name], list):
                raise TypeError(f'{name!r} is not a list')
        for w in record['work']:
            if not isinstance(w['name'], str) or not isinstance(w['runs'], list):
                raise TypeError('a piece of work has no name or no list of runs')
    except (KeyError, TypeError, ValueError) as error:
        raise Refused(f'the data block of {page} is damaged ({error}); repair it by hand') from None
    return record


@contextmanager
def turn(folder):
    """Make calls that run at the same time take turns, on systems that have fcntl."""
    if not fcntl:
        yield
        return
    handle = os.open(folder, os.O_RDONLY)
    try:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield
    finally:
        os.close(handle)


def save(page, events):
    """Record the events and write the record into the current template, so that a page begun with an older one keeps up."""
    page.parent.mkdir(parents=True, exist_ok=True)
    with turn(page.parent):
        record = load(page)
        apply(record, events)
        try:
            data = json.dumps(record, indent=2, ensure_ascii=False, allow_nan=False).replace('<', '\\u003c')
        except ValueError:
            raise Refused('a number is not finite') from None
        content = DATA.sub(lambda block: block[1] + data + block[3], TEMPLATE.read_text(encoding='utf-8'), count=1).encode('utf-8')
        draft = page.with_name(page.name + '.tmp')
        draft.write_bytes(content)
        os.replace(draft, page)
    return record


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8')
    if {'-h', '--help'} & set(argv):
        print(__doc__.strip())
        return 0
    if not argv or len(argv) > 2 or argv[1:] not in ([], ['--show']):
        print('usage: python3 progress.py PAGE < events.json, or python3 progress.py PAGE --show; see --help', file=sys.stderr)
        return 2
    page = Path(argv[0])
    try:
        if page.suffix != '.html':
            raise Refused(f'{page} would not open in a browser; name the page with .html, such as {page.with_suffix(".html")}')
        if argv[1:]:
            if not page.exists():
                raise Refused(f'{page} does not exist')
            print(json.dumps(load(page), indent=2, ensure_ascii=False))
            return 0
        try:
            events = json.loads(sys.stdin.buffer.read())
        except ValueError as error:
            raise Refused(f'the events are not valid JSON ({error})') from None
        record = save(page, events)
    except (Refused, OSError, UnicodeError) as error:
        print(f'Nothing recorded: {error}.', file=sys.stderr)
        return 1
    print(f'Recorded on {page}\n{standing(record)}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
