// Rebuild descriptive comparison from recorded evidence; never execute an install.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { analyzeTrials } from '../../../src/agent-operations/evaluation.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = path => readFile(join(root, path));
const json = async path => JSON.parse(await read(path));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const save = (path, value) => writeFile(join(root, path), JSON.stringify(value, null, 2) + '\n');
const protocol = await json('protocol.json');
if (hash(await read('protocol.json')) !== (await read('protocol.sha256')).toString().trim()) {
  throw new Error('Frozen protocol drift');
}
const selection = await json('analysis-selection.json');
const baseline = await json('review/artifact-a-review.json');
const candidate = await json(selection.review);
const authoring = await json('candidate/authoring.json');
const revision = selection.revision_metrics ? await json(selection.revision_metrics) : null;
for (const [grade, path] of [[baseline, 'baseline/README.md'], [candidate, selection.artifact]]) {
  if (grade.reviewed_artifact.sha256 !== hash(await read(path))) throw new Error(`Stale review: ${path}`);
  if (grade.dimensions.length !== protocol.rubric.length ||
      grade.total !== grade.dimensions.reduce((sum, d) => sum + d.score, 0)) throw new Error('Invalid grade total');
  if (grade.technical_accepted !== (grade.total >= 10 && grade.hard_failures.length === 0)) throw new Error('Invalid acceptance');
}
const trial = (variant, grade, review, artifact, conditions) => ({
  id: `${protocol.work_id}-${variant}`, case_id: protocol.case_id,
  case_version: protocol.case_version, rubric_version: protocol.rubric_version,
  variant, environment: 'controlled', conditions_ref: conditions,
  accepted: grade.technical_accepted, acceptance_evidence_ref: review,
  evidence_refs: [review, artifact, 'protocol.json'],
  duration_ms: variant === 'baseline' ? null : authoring.duration_ms + (revision?.duration_ms ?? 0),
  tokens: null, cost: null, rework_count: variant === 'baseline' ? null : selection.rework_count,
});
const dataset = {
  dataset_id: protocol.work_id,
  acceptance_semantics: 'Independent technical rubric acceptance only; human acceptance remains pending.',
  duration_semantics: 'Candidate authoring plus measured revision, excluding coordination and review; baseline unknown.',
  trials: [
    trial('baseline', baseline, 'review/artifact-a-review.json', 'baseline/README.md', protocol.design.baseline_conditions),
    trial('candidate', candidate, selection.review, selection.artifact, protocol.design.candidate_conditions),
  ],
};
await save('trials.json', dataset);
await save('evaluation.json', analyzeTrials(dataset));
await save('quality-comparison.json', {
  type: 'retrospective-documentary-comparison',
  dimensions: protocol.rubric.map(d => ({id: d.id, name: d.name,
    baseline: baseline.dimensions.find(x => x.id === d.id).score,
    candidate: candidate.dimensions.find(x => x.id === d.id).score})),
  baseline: {score: baseline.total, maximum: baseline.max_score, technical_accepted: baseline.technical_accepted},
  candidate: {score: candidate.total, maximum: candidate.max_score, technical_accepted: candidate.technical_accepted},
  causal_or_efficiency_claim: false, human_acceptance: 'pending',
  limitations: protocol.design.confounders,
});
console.log(JSON.stringify({comparison: analyzeTrials(dataset).comparison.status,
  baseline_score: baseline.total, candidate_score: candidate.total,
  candidate_authoring_ms: dataset.trials[1].duration_ms, rework_count: selection.rework_count}));
