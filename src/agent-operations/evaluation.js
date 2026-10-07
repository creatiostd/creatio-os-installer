import { deepFreeze, finiteNumber, requireText, stringList, uniqueBy } from './shared.js';

function aggregate(trials) {
  const knownCost=trials.filter(t=>t.cost != null);
  const currencies=[...new Set(knownCost.map(t=>t.cost.currency))];
  const accepted=trials.filter(t=>t.accepted === true).length;
  const unknown=trials.filter(t=>t.accepted == null).length;
  const duration=trials.every(t=>t.duration_ms != null) ? trials.reduce((n,t)=>n+t.duration_ms,0)/trials.length : null;
  const totalCost=knownCost.length === trials.length && currencies.length === 1 ? knownCost.reduce((n,t)=>n+t.cost.amount,0) : null;
  return {trials:trials.length,accepted,unknown_acceptance:unknown,
    accepted_rate:unknown ? null : accepted/trials.length,mean_duration_ms:duration,
    total_tokens:trials.every(t=>t.tokens != null) ? trials.reduce((n,t)=>n+t.tokens,0) : null,
    total_rework:trials.every(t=>t.rework_count != null) ? trials.reduce((n,t)=>n+t.rework_count,0) : null,
    total_cost:totalCost,currency:currencies.length === 1 ? currencies[0] : null,
    cost_coverage:knownCost.length/trials.length,
    cost_per_accepted_delivery:!unknown && totalCost != null && accepted > 0 ? totalCost/accepted : null};
}

export function analyzeTrials({dataset_id,trials} = {}) {
  requireText(dataset_id,'dataset_id');
  if (!Array.isArray(trials) || !trials.length) throw new Error('non-empty trials required');
  uniqueBy(trials,'id','trial');
  for (const trial of trials) {
    requireText(trial.case_id,'case_id');
    for (const key of ['case_version','rubric_version','conditions_ref']) requireText(trial[key],key);
    if (!['baseline','candidate'].includes(trial.variant)) throw new Error('variant must be baseline or candidate');
    if (!['controlled','field'].includes(trial.environment)) throw new Error('environment must be controlled or field');
    if (trial.accepted != null && typeof trial.accepted !== 'boolean') throw new Error('accepted must be boolean or null');
    stringList(trial.evidence_refs,'evidence_refs');
    if (trial.accepted != null && (!trial.acceptance_evidence_ref || !trial.evidence_refs.includes(trial.acceptance_evidence_ref))) throw new Error('acceptance requires evidence');
    for (const key of ['duration_ms','tokens','rework_count']) if (trial[key] != null) finiteNumber(trial[key],key,{integer:key !== 'duration_ms'});
    if (trial.cost != null) {
      finiteNumber(trial.cost.amount,'cost amount');
      requireText(trial.cost.currency,'currency');
      requireText(trial.cost.pricing_ref,'pricing evidence');
    }
  }
  const grouped=Object.fromEntries(['baseline','candidate'].map(v=>[v,trials.filter(t=>t.variant === v)]));
  const groups=Object.fromEntries(Object.entries(grouped).filter(([,ts])=>ts.length).map(([v,ts])=>[v,aggregate(ts)]));
  let status='inconclusive';
  const a=groups.baseline,b=groups.candidate;
  const signatures=ts=>JSON.stringify(ts.map(t=>JSON.stringify([
    t.case_id,t.case_version,t.rubric_version,t.conditions_ref,t.environment,
  ])).sort());
  if (a && b) {
    if (signatures(grouped.baseline) !== signatures(grouped.candidate) || (a.currency && b.currency && a.currency !== b.currency)) status='not-comparable';
    else if (a.unknown_acceptance || b.unknown_acceptance) status='inconclusive';
    else if (b.accepted_rate < a.accepted_rate) status='quality-regression';
    else if ([a.total_cost,b.total_cost,a.mean_duration_ms,b.mean_duration_ms].some(x=>x == null)) status='inconclusive';
    else if (b.total_cost <= a.total_cost && b.mean_duration_ms <= a.mean_duration_ms &&
      (b.accepted_rate > a.accepted_rate || b.total_cost < a.total_cost || b.mean_duration_ms < a.mean_duration_ms)) status='observed-improvement';
    else status='no-dominant-improvement';
  }
  return deepFreeze({schema_version:1,dataset_id,groups,comparison:{status},
    evidence_basis:'operator-supplied trial records; acceptance references are not independently authenticated',
    field_effectiveness_proven:false,
    limitations:['Descriptive comparison, not statistical or causal proof.','Controlled trials do not establish field effectiveness.'],
    execution_authorized:false});
}
