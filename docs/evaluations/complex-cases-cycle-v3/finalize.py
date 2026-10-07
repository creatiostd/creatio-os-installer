"""Rebuild measured report inputs after review; does not rerun fixtures or authors."""
import json
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parent
def read(path):
    return json.loads((ROOT / path).read_text())
def save(path, value):
    (ROOT / path).write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n')
def ms(value):
    return int(datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp() * 1000)

c = read('comparison.json')
u = read('usage.json')
a = read('actors.json')
r = read('review/initial.json')
b, s = c['arms']['baseline'], c['arms']['candidate']
initial_b = r['arms'][b['arm']]
initial_s = r['arms'][s['arm']]
signals = []
for normal, specialist in zip(initial_b['cases'], initial_s['cases']):
    assert normal['case_id'] == specialist['case_id']
    signals.append({
        'case_id': normal['case_id'],
        'normal_initial': normal['score'],
        'specialist_initial': specialist['score'],
        'quality_gain': specialist['score'] - normal['score'],
        'hard_failure_prevented': bool(normal['hard_failures']) and not specialist['hard_failures'],
        'new_specialist_hard_failure': bool(specialist['hard_failures'])
    })
quality = any(x['quality_gain'] >= 2 or x['hard_failure_prevented'] for x in signals) and not any(x['new_specialist_hard_failure'] for x in signals)
rework = b['accepted'] and s['accepted'] and b['score'] == s['score'] and s['rework_count'] < b['rework_count']
efficiency = b['accepted'] and s['accepted'] and b['score'] == s['score'] and b['rework_count'] == s['rework_count'] and s['authoring_ms'] < b['authoring_ms'] and s['native_usage']['total_tokens'] < b['native_usage']['total_tokens']
save('routing-decision.json', {
    'status': 'draft-awaiting-human-review',
    'per_case': signals,
    'demonstrated_quality_benefit': quality,
    'demonstrated_rework_benefit': rework,
    'observed_time_and_tokens_benefit': efficiency,
    'default_recommendation': 'targeted-specialist-followup' if quality or rework or efficiency else 'lean-normal-flow-for-tested-diagnostics',
    'scope': 'Three controlled diagnostic cases, one pair; no actual recovery delivery or production execution measured',
    'production_policy_changed': False,
    'financial_savings_proven': False
})
actors = u['actors']
start = actors['coordinator']['started_at']
end = actors['coordinator']['counter_checkpoint_at']
author_start = min(x['dispatched_at'] for x in a['authors'].values())
author_end = max(actors[x]['completed_at'] for x in a['authors'])
review_start = a['reviewer']['dispatched_at']
review_end = actors['reviewer']['completed_at']
points = [start, author_start, author_end, review_start, review_end, end]
names = ['preparation', 'parallel-authorship', 'coordination-before-review', 'independent-review', 'analysis-and-delivery-preparation']
stages = [{'stage': name, 'started_at': x, 'finished_at': y, 'duration_ms': ms(y)-ms(x)} for name,x,y in zip(names,points,points[1:])]
assert all(x['duration_ms'] >= 0 for x in stages)
save('timeline.json', {
    'work_id': 'complex-cases-cycle-v3', 'started_at': start, 'measurement_closed_at': end,
    'total_wall_ms': ms(end)-ms(start), 'stages': stages,
    'scope': 'Whole coordinator turn through pinned native counter, including preparation, compaction, waits, independent review and consolidation. Final serialization/check command/chat and human acceptance excluded.',
    'parallelism': 'Authors overlap; their durations are not summed into wall time.',
    'author_timings': [b['stages'],s['stages']], 'review_timing': 'review/timing.json',
    'coordinator_revisions': 'coordinator-revisions.json'
})
keys = ('input_tokens','cached_input_tokens','cache_write_input_tokens','output_tokens','reasoning_output_tokens','total_tokens')
totals = {k: sum(v['usage'][k] for v in actors.values()) for k in keys}
assert totals['input_tokens'] + totals['output_tokens'] == totals['total_tokens']
totals['uncached_input_tokens'] = totals['input_tokens'] - totals['cached_input_tokens']
save('consumption-total.json', {
    'actors': {k:v['usage'] for k,v in actors.items()}, 'totals': totals,
    'cost': None, 'all_author_and_review_turns_included': True,
    'coordinator_checkpoint_at': end,
    'semantics': 'Cached input is part of input; reasoning output is part of output. Native repeated context counters are not billing or unique text size.'
})
print(json.dumps({'routing':read('routing-decision.json'), 'wall_ms': ms(end)-ms(start), 'total_tokens':totals['total_tokens']}))
