import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { appendEvaluationResult, loadEvaluationDefinition, startEvaluationDryRun } from '../../src/product-operations/agencyEvaluationHarness.js';
import {
  EVALUATION_RUN_ERROR_CODES,
  finalizeEvaluationRun,
  getEvaluationRun,
  openEvaluationRun,
  submitEvaluationResult,
} from '../../src/product-operations/agencyEvaluationRun.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

const gates = () => [
  { gate_id: 'contract-completeness', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
  { gate_id: 'unsupported-claim', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
  { gate_id: 'professional-quality', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
];

function resultFor(type, overrides = {}) {
  const variants = {
    deterministic: {
      grader_id: 'brand-contract-check',
      dimension_results: ['decision-clarity', 'provenance'].map((dimension_id) => ({ dimension_id, verdict: 'PASS', rationale: 'Present.', evidence_refs: ['artifact://candidate'] })),
    },
    evidence: {
      grader_id: 'brand-evidence-review',
      dimension_results: [{ dimension_id: 'evidence-quality', verdict: 'PASS', rationale: 'Grounded.', evidence_refs: ['artifact://candidate#sources'] }],
    },
    'specialist-critic': {
      grader_id: 'brand-professional-review',
      dimension_results: ['diagnostic-depth', 'strategic-coherence', 'distinctiveness'].map((dimension_id) => ({ dimension_id, verdict: 'PASS', rationale: 'Professionally coherent.', evidence_refs: ['artifact://candidate'] })),
    },
    human: {
      grader_id: 'brand-human-decision',
      dimension_results: [],
    },
  };
  const variant = variants[type];
  return {
    result_id: `result-${type.replaceAll('-', '')}-001`,
    run_id: 'run-lifecycle-001',
    task_id: 'gt-brand-strategy-001',
    subject_type: 'service',
    service_id: 'brand-strategy',
    loop_id: null,
    profile_version: 'schema-1',
    grader_id: variant.grader_id,
    grader_type: type,
    creator_identity_ref: 'creator-execution-001',
    grader_identity_ref: `grader-${type}-001`,
    evaluated_artifact_refs: ['artifact://candidate'],
    started_at: '2026-09-22T10:00:00.000Z',
    completed_at: '2026-09-22T10:01:00.000Z',
    dimension_results: variant.dimension_results,
    findings: [],
    gate_results: gates(),
    verdict: 'PASS',
    limitations: [],
    human_decision_refs: [],
    human_review_attestation: type === 'human'
      ? { reviewer_ref: 'human-reviewer-001', reviewed_at: '2026-09-22T10:01:00.000Z', rationale: 'Explicit review recorded for test.' }
      : null,
    supersedes_result_id: null,
    ...overrides,
  };
}

async function prepareRun(instanceRoot) {
  await startEvaluationDryRun({
    instanceRoot,
    intelligenceRoot,
    taskId: 'gt-brand-strategy-001',
    runId: 'run-lifecycle-001',
    creatorIdentityRef: 'creator-execution-001',
    now: () => '2026-09-22T09:59:00.000Z',
  });
  return openEvaluationRun({ instanceRoot, intelligenceRoot, runId: 'run-lifecycle-001', now: () => '2026-09-22T10:00:00.000Z' });
}

test('opening a structural run creates the exact expected grader assignments', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-'));
  try {
    const run = await prepareRun(instanceRoot);
    assert.equal(run.status, 'COLLECTING');
    assert.deepEqual(run.expectedGraders.map(({ graderType }) => graderType), ['deterministic', 'evidence', 'specialist-critic', 'human']);
    assert.ok(run.expectedGraders.every(({ status, resultId }) => status === 'PENDING' && resultId === null));
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('result submission is controlled by the run assignment and only one result per grader', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-'));
  try {
    await prepareRun(instanceRoot);
    const result = resultFor('deterministic');
    const submission = await submitEvaluationResult({ instanceRoot, intelligenceRoot, result, now: () => '2026-09-22T10:02:00.000Z' });
    assert.equal(submission.manifest.resultCount, 1);
    assert.equal(submission.manifest.expectedGraders[0].status, 'SUBMITTED');
    await assert.rejects(
      submitEvaluationResult({ instanceRoot, intelligenceRoot, result: { ...result, result_id: 'result-deterministic-002' } }),
      (error) => error.code === EVALUATION_RUN_ERROR_CODES.DUPLICATE_GRADER,
    );
    await assert.rejects(
      submitEvaluationResult({ instanceRoot, intelligenceRoot, result: { ...resultFor('evidence'), grader_id: 'unknown-grader' } }),
      (error) => error.code === EVALUATION_RUN_ERROR_CODES.UNEXPECTED_GRADER,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('result submission reconciles durable evidence left before manifest update', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-reconcile-result-'));
  try {
    await prepareRun(instanceRoot);
    const result = resultFor('deterministic');
    const definition = await loadEvaluationDefinition(intelligenceRoot, result.task_id);
    await appendEvaluationResult(instanceRoot, result, definition);
    const submission = await submitEvaluationResult({ instanceRoot, intelligenceRoot, result, now: () => '2026-09-22T10:02:00.000Z' });
    assert.equal(submission.reconciled, true);
    assert.equal(submission.manifest.resultCount, 1);
    assert.equal(submission.manifest.expectedGraders[0].resultId, result.result_id);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('incomplete runs fail closed and expose the missing grader assignments', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-'));
  try {
    await prepareRun(instanceRoot);
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('deterministic') });
    await assert.rejects(
      finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001' }),
      (error) => error.code === EVALUATION_RUN_ERROR_CODES.INCOMPLETE
        && error.detail.includes('brand-evidence-review')
        && error.detail.includes('brand-human-decision'),
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('complete run aggregates conservatively without granting human acceptance', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-'));
  try {
    await prepareRun(instanceRoot);
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('deterministic') });
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('evidence') });
    await submitEvaluationResult({
      instanceRoot,
      intelligenceRoot,
      result: resultFor('specialist-critic', {
        verdict: 'REVISE',
        findings: [{
          finding_id: 'finding-distinctiveness-001',
          severity: 'major',
          description: 'The proposed territory is insufficiently distinct.',
          evidence_refs: ['artifact://candidate#positioning'],
          revision_guidance: 'Contrast the territory against the dominant category conventions.',
        }],
      }),
    });
    await submitEvaluationResult({
      instanceRoot,
      intelligenceRoot,
      result: resultFor('human', { human_decision_refs: ['direction'] }),
    });
    const aggregation = await finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001', now: () => '2026-09-22T10:10:00.000Z' });
    assert.equal(aggregation.aggregateVerdict, 'REVISE');
    assert.equal(aggregation.humanAcceptanceGranted, false);
    assert.deepEqual(aggregation.humanDecisionRefs, ['direction']);
    assert.equal(aggregation.resultRefs.length, 4);
    assert.equal((await getEvaluationRun(instanceRoot, 'run-lifecycle-001')).status, 'COMPLETE');
    assert.deepEqual(await finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001' }), aggregation);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('finalization reconciles aggregation left before COMPLETE manifest update', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-reconcile-aggregation-'));
  try {
    await prepareRun(instanceRoot);
    for (const type of ['deterministic', 'evidence', 'specialist-critic', 'human']) {
      await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor(type) });
    }
    const manifestPath = join(instanceRoot, 'records/evaluations/runs/run-lifecycle-001/run.json');
    const collecting = JSON.parse(await readFile(manifestPath, 'utf8'));
    const aggregation = await finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001', now: () => '2026-09-22T10:10:00.000Z' });
    await writeFile(manifestPath, `${JSON.stringify(collecting, null, 2)}\n`, 'utf8');
    assert.equal((await getEvaluationRun(instanceRoot, 'run-lifecycle-001')).status, 'COLLECTING');
    assert.deepEqual(await finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001' }), aggregation);
    assert.equal((await getEvaluationRun(instanceRoot, 'run-lifecycle-001')).status, 'COMPLETE');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('verdict aggregation preserves BLOCK over every other verdict', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-'));
  try {
    await prepareRun(instanceRoot);
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('deterministic', { verdict: 'NOT_EVALUATED' }) });
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('evidence', { verdict: 'BLOCK' }) });
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('specialist-critic', { verdict: 'REVISE' }) });
    await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor('human') });
    assert.equal((await finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001' })).aggregateVerdict, 'BLOCK');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('completed run refuses further submissions', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-run-'));
  try {
    await prepareRun(instanceRoot);
    for (const type of ['deterministic', 'evidence', 'specialist-critic', 'human']) {
      await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: resultFor(type) });
    }
    await finalizeEvaluationRun({ instanceRoot, runId: 'run-lifecycle-001' });
    await assert.rejects(
      submitEvaluationResult({ instanceRoot, intelligenceRoot, result: { ...resultFor('human'), result_id: 'result-human-002' } }),
      (error) => error.code === EVALUATION_RUN_ERROR_CODES.INVALID_STATE,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
