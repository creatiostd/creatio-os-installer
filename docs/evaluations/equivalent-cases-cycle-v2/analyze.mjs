// Recompute bundle comparisons from preserved artifacts and native usage metadata.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { analyzeTrials } from '../../../src/agent-operations/evaluation.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const bytes = path => readFile(join(root, path));
const json = async path => JSON.parse(await bytes(path));
const hash = data => createHash('sha256').update(data).digest('hex');
const save = (path, value) => writeFile(join(root, path), JSON.stringify(value, null, 2) + '\n');
const protocol = await json('protocol.json');
if (hash(await bytes('protocol.json')) !== (await bytes('protocol.sha256')).toString().trim()) throw new Error('Protocol drift');
for (const input of (await json('input-manifest.json')).files) {
  if (hash(await bytes(input.path)) !== input.sha256) throw new Error(`Input drift: ${input.path}`);
}
const mapping = (await json('assignment.json')).mapping;
const actors = await json('actors.json');
const usage = await json('usage.json');
const review = await json('review/initial.json');
const revisions = await json('revisions.json');
const finalReview = revisions.final_review ? await json(revisions.final_review) : review;
const arms = {};
for (const arm of ['arm-x', 'arm-y']) {
  const finalRevision = revisions.arms[arm].final_revision;
  const artifact = `${arm}/answers-v${finalRevision}.json`;
  const grade = finalReview.arms[arm];
  if (hash(await bytes(artifact)) !== grade.artifact_sha256) throw new Error(`Stale grade ${arm}`);
  let authoring = 0;
  const stages = [];
  for (let revision = 1; revision <= finalRevision; revision++) {
    const timing = await json(`${arm}/timing-v${revision}.json`);
    if (timing.finish - timing.start !== timing.duration_ms || timing.duration_ms < 0) throw new Error('Invalid duration');
    authoring += timing.duration_ms;
    stages.push({revision, ...timing});
  }
  if (grade.cases.length !== 3) throw new Error('Missing case');
  for (const item of grade.cases) {
    if (item.score !== Object.values(item.dimensions).reduce((n, v) => n + v, 0)) throw new Error('Grade total mismatch');
    if (item.technical_accepted !== (item.score >= 7 && item.hard_failures.length === 0)) throw new Error('Acceptance mismatch');
  }
  if (grade.total_score !== grade.cases.reduce((n, c) => n + c.score, 0)) throw new Error('Bundle score mismatch');
  arms[mapping[arm]] = {arm, artifact, score:grade.total_score, maximum:24,
    accepted:grade.cases.every(c => c.technical_accepted), cases:grade.cases,
    authoring_ms:authoring, stages, revisions:revisions.arms[arm].events,
    rework_count:revisions.arms[arm].events.length,
    dispatch_to_actor_complete_ms:Date.parse(usage.actors[arm].completed_at)-Date.parse(actors.authors[arm].dispatched_at),
    native_usage:usage.actors[arm].usage, model_contexts:usage.actors[arm].model_contexts,
  };
}
const configs = value => [...new Set(value.model_contexts.map(c => `${c.model}/${c.effort}`))].sort();
const modelMatch = JSON.stringify(configs(arms.baseline)) === JSON.stringify(configs(arms.candidate));
const reviewPath = revisions.final_review ?? 'review/initial.json';
const trials = Object.entries(arms).map(([variant, arm]) => ({
  id:`${protocol.id}-${variant}`,case_id:'matched-three-case-bundle',case_version:protocol.case_version,
  rubric_version:protocol.rubric_version,conditions_ref:`shared-inputs-native-${modelMatch ? configs(arm).join(',') : variant}`,
  variant,environment:'controlled',accepted:arm.accepted,acceptance_evidence_ref:reviewPath,
  evidence_refs:[reviewPath,arm.artifact,'input-manifest.json','usage.json','revisions.json'],
  duration_ms:arm.authoring_ms,tokens:arm.native_usage?.total_tokens ?? null,cost:null,rework_count:arm.rework_count,
}));
const dataset={dataset_id:protocol.id,unit:'one three-case bundle per arm',
  duration_scope:'Authoring and all author correction stages, not full workflow. End-to-end timeline recorded separately.',
  acceptance_scope:'Independent technical rubric, not human acceptance',trials};
await save('trials.json',dataset);
await save('evaluation.json',analyzeTrials(dataset));
await save('comparison.json',{arms,model_effort_match:modelMatch,
  delta:{authoring_ms:arms.candidate.authoring_ms-arms.baseline.authoring_ms,
    authoring_percent:100*(arms.candidate.authoring_ms/arms.baseline.authoring_ms-1),
    native_tokens:arms.candidate.native_usage.total_tokens-arms.baseline.native_usage.total_tokens,
    native_tokens_percent:100*(arms.candidate.native_usage.total_tokens/arms.baseline.native_usage.total_tokens-1)},
  shared_usage:{coordinator:usage.actors.coordinator,reviewer:usage.actors.reviewer},
  financial_improvement_proven:false,field_effectiveness_proven:false,human_acceptance:'pending'});
console.log(JSON.stringify({scores:Object.fromEntries(Object.entries(arms).map(([k,v])=>[k,v.score])),
  model_effort_match:modelMatch,comparison:analyzeTrials(dataset).comparison.status}));
