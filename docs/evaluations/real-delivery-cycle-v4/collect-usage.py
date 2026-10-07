"""Read only metadata from explicitly assigned native sessions, never transcript text."""
import json
import hashlib
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
KEYS = ('input_tokens', 'cached_input_tokens', 'cache_write_input_tokens',
        'output_tokens', 'reasoning_output_tokens', 'total_tokens')


def summarize(rows, latest_turn=False):
    current = None
    before = None
    start = None
    complete = None
    contexts = []
    counters = []
    for row in rows:
        if row['type'] == 'task_started':
            if start is None or latest_turn:
                start, before = row['timestamp'], current
                complete, contexts, counters = None, [], []
        elif row['type'] == 'context':
            contexts.append(row['context'])
        elif row['type'] == 'token_count':
            current = row['usage']
            counters.append(row)
        elif row['type'] == 'task_complete':
            complete = row['timestamp']
    if not counters or start is None:
        return {'usage': None, 'reason': 'No complete scoped counter evidence'}
    baseline = before or {key: 0 for key in KEYS}
    previous = baseline
    for row in counters:
        if any(row['usage'].get(key, 0) < previous.get(key, 0) for key in KEYS):
            return {'usage': None, 'reason': 'Counter reset; attribution refused'}
        previous = row['usage']
    usage = {key: current.get(key, 0) - baseline.get(key, 0) for key in KEYS}
    return {'started_at': start, 'completed_at': complete,
            'counter_checkpoint_at': counters[-1]['timestamp'],
            'usage': usage, 'counter_before': baseline, 'counter_after': current,
            'model_contexts': contexts, 'counter_observations': len(counters),
            'scope': 'latest coordinator turn' if latest_turn else 'entire fresh assigned actor, all revision turns',
            'cost': None, 'billing_status': 'not available; native usage counters are not an invoice'}


def metadata(path):
    rows = []
    for number, line in enumerate(path.open(), 1):
        try:
            obj = json.loads(line)
        except ValueError:
            continue
        payload = obj.get('payload') or {}
        timestamp = obj.get('timestamp')
        if obj.get('type') == 'turn_context':
            rows.append({'line': number, 'timestamp': timestamp, 'type': 'context',
                         'context': {key: payload.get(key) for key in ('turn_id', 'model', 'effort')}})
        elif obj.get('type') == 'event_msg':
            kind = payload.get('type')
            if kind in ('task_started', 'task_complete'):
                rows.append({'line': number, 'timestamp': timestamp, 'type': kind})
            elif kind == 'token_count':
                usage = (payload.get('info') or {}).get('total_token_usage')
                if usage is not None:
                    rows.append({'line': number, 'timestamp': timestamp, 'type': kind,
                                 'usage': {key: usage.get(key, 0) for key in KEYS}})
    return rows


def main():
    actors = json.loads((ROOT / 'actors.json').read_text())
    selected = {'coordinator': actors['coordinator']}
    selected.update({label: actor['agent_id'] for label, actor in actors['authors'].items()})
    if actors.get('reviewer'):
        selected['reviewer'] = actors['reviewer']['agent_id']
    result = {'collected_at': datetime.now(timezone.utc).isoformat(), 'actors': {},
              'semantics': ['Cached input is included in input, not additional consumption.',
                            'Reasoning output is included in output, not added twice.',
                            'Native cumulative counters include repeated context and cache reuse.',
                            'Coordinator checkpoint excludes this collection completion and final reply.',
                            'Shared review and coordination usage is not allocated to individual arms.']}
    session_root = Path.home() / '.codex' / 'sessions'
    for label, identity in selected.items():
        matches = list(session_root.rglob(f'*{identity}.jsonl'))
        if len(matches) != 1:
            result['actors'][label] = {'id': identity, 'usage': None, 'reason': 'Session file missing or ambiguous'}
            continue
        rows = metadata(matches[0])
        if label == 'coordinator' and actors.get('coordinator_turn_id'):
            contexts = [i for i, row in enumerate(rows) if row['type'] == 'context'
                        and row['context']['turn_id'] == actors['coordinator_turn_id']]
            if not contexts:
                raise ValueError('Pinned coordinator turn is missing')
            begin = max(i for i in range(contexts[0]) if rows[i]['type'] == 'task_started')
            end = next((i for i in range(contexts[0] + 1, len(rows))
                        if rows[i]['type'] == 'task_started'), len(rows))
            if any(i >= end for i in contexts):
                raise ValueError('Pinned coordinator turn crosses task boundaries')
            prior = [row for row in rows[:begin] if row['type'] == 'token_count']
            rows = prior[-1:] + rows[begin:end]
            cutoff = actors.get('coordinator_counter_checkpoint_at')
            if cutoff:
                rows = [row for row in rows if row['timestamp'] <= cutoff]
        scoped = summarize(rows, latest_turn=label == 'coordinator')
        # Retain only this coordinator turn plus its preceding counter for audit.
        if label == 'coordinator':
            starts = [i for i, row in enumerate(rows) if row['type'] == 'task_started']
            if starts:
                previous = [row for row in rows[:starts[-1]] if row['type'] == 'token_count']
                rows = previous[-1:] + rows[starts[-1]:]
        serialized = json.dumps(rows, indent=2) + '\n'
        (ROOT / 'evidence' / f'{label}-usage-metadata.json').write_text(serialized)
        result['actors'][label] = {'id': identity, 'session_file': str(matches[0]), **scoped,
                                  'metadata_sha256': hashlib.sha256(serialized.encode()).hexdigest()}
    (ROOT / 'usage.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({label: {'usage': value.get('usage'), 'completed_at': value.get('completed_at')}
                      for label, value in result['actors'].items()}))


if __name__ == '__main__':
    main()
