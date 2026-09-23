import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startEvaluationDryRun } from '../../src/product-operations/agencyEvaluationHarness.js';
import { getEvaluationRun, openEvaluationRun } from '../../src/product-operations/agencyEvaluationRun.js';
import {
  continueWithHumanReview,
  coordinateAutomatedEvaluation,
  EVALUATION_COORDINATOR_ERROR_CODES,
} from '../../src/execution-control/evaluation/evaluation-coordinator.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

async function seed(instanceRoot, runId = 'run-coordinator-001') {
  await startEvaluationDryRun({
    instanceRoot,
    intelligenceRoot,
    taskId: 'gt-brand-strategy-001',
    runId,
    creatorIdentityRef: 'creator-coordinator-001',
    now: () => '2026-09-22T10:00:00.000Z',
  });
}

function passingExecutor(callLog) {
  return async (envelope) => {
    callLog.push(envelope.grader.id);
    return {
      dimension_results: envelope.assignedDimensions.map(({ id }) => ({
        dimension_id: id,
        verdict: 'PASS',
        rationale: `Dimension ${id} is supported by the inspected artifact.`,
        evidence_refs: ['artifact://candidate'],
      })),
      findings: [],
      gate_results: envelope.gates.map(({ id }) => ({ gate_id: id, verdict: 'PASS', evidence_refs: ['artifact://candidate'] })),
      verdict: 'PASS',
      limitations: [],
    };
  };
}

function bindings(callLog) {
  return {
    byType: {
      deterministic: passingExecutor(callLog),
      evidence: passingExecutor(callLog),
      'specialist-critic': passingExecutor(callLog),
    },
  };
}

function humanReview(overrides = {}) {
  return {
    resultId: 'result-human-coordinator-001',
    reviewerRef: 'human-reviewer-001',
    artifactRefs: ['artifact://candidate'],
    verdict: 'PASS',
    gateResults: [
      { gate_id: 'contract-completeness', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
      { gate_id: 'unsupported-claim', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
      { gate_id: 'professional-quality', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
    ],
    findings: [],
    limitations: [],
    humanDecisionRefs: ['direction'],
    rationale: 'The complete evidence package was reviewed explicitly.',
    reviewedAt: '2026-09-22T10:10:00.000Z',
    ...overrides,
  };
}

test('coordinator executes all pending non-human graders then pauses for human review', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-coordinator-'));
  try {
    await seed(instanceRoot);
    const calls = [];
    const outcome = await coordinateAutomatedEvaluation({
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'bounded artifact',
      executors: bindings(calls),
      resultIdFactory: (_, graderId) => `result-${graderId}-001`,
      graderIdentityFactory: (_, graderId) => `identity:${graderId}`,
      now: () => '2026-09-22T10:05:00.000Z',
    });
    assert.equal(outcome.outcome, 'AWAITING_HUMAN_REVIEW');
    assert.deepEqual(calls, ['brand-contract-check', 'brand-evidence-review', 'brand-professional-review']);
    assert.equal(outcome.executedGraders.length, 3);
    assert.deepEqual(outcome.pendingHumanGraders, [{ graderId: 'brand-human-decision', roleId: null }]);
    assert.equal(outcome.run.resultCount, 3);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('resume skips submitted graders and remains at the human pause', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-coordinator-'));
  try {
    await seed(instanceRoot);
    const calls = [];
    const options = {
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'bounded artifact',
      executors: bindings(calls),
      resultIdFactory: (_, graderId) => `result-${graderId}-001`,
      graderIdentityFactory: (_, graderId) => `identity:${graderId}`,
    };
    await coordinateAutomatedEvaluation(options);
    const resumed = await coordinateAutomatedEvaluation(options);
    assert.equal(resumed.outcome, 'AWAITING_HUMAN_REVIEW');
    assert.equal(resumed.executedGraders.length, 0);
    assert.equal(calls.length, 3);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('missing executor fails preflight without partial grader execution or silent fallback', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-coordinator-'));
  try {
    await seed(instanceRoot);
    const calls = [];
    const incompleteBindings = bindings(calls);
    delete incompleteBindings.byType['specialist-critic'];
    const outcome = await coordinateAutomatedEvaluation({
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'bounded artifact',
      executors: incompleteBindings,
    });
    assert.equal(outcome.outcome, 'NEEDS_EXECUTOR');
    assert.deepEqual(outcome.missingGraders, [{ graderId: 'brand-professional-review', graderType: 'specialist-critic' }]);
    assert.deepEqual(calls, []);
    assert.equal((await getEvaluationRun(instanceRoot, 'run-coordinator-001')).resultCount, 0);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('explicit human continuation submits attested review and deterministically completes', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-coordinator-'));
  try {
    await seed(instanceRoot);
    await coordinateAutomatedEvaluation({
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'bounded artifact',
      executors: bindings([]),
      resultIdFactory: (_, graderId) => `result-${graderId}-001`,
      graderIdentityFactory: (_, graderId) => `identity:${graderId}`,
    });
    const completed = await continueWithHumanReview({
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      review: humanReview(),
      now: () => '2026-09-22T10:11:00.000Z',
    });
    assert.equal(completed.outcome, 'COMPLETE');
    assert.equal(completed.run.status, 'COMPLETE');
    assert.equal(completed.aggregation.aggregateVerdict, 'PASS');
    assert.equal(completed.aggregation.humanAcceptanceGranted, false);
    assert.deepEqual(completed.aggregation.humanDecisionRefs, ['direction']);

    const idempotent = await continueWithHumanReview({
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      review: humanReview(),
    });
    assert.equal(idempotent.outcome, 'COMPLETE');
    assert.deepEqual(idempotent.aggregation, completed.aggregation);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('human continuation cannot bypass pending automated assignments', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-coordinator-'));
  try {
    await seed(instanceRoot);
    await openEvaluationRun({ instanceRoot, intelligenceRoot, runId: 'run-coordinator-001' });
    await assert.rejects(
      continueWithHumanReview({ instanceRoot, intelligenceRoot, runId: 'run-coordinator-001', review: humanReview() }),
      (error) => error.code === EVALUATION_COORDINATOR_ERROR_CODES.INVALID
        && error.detail.includes('brand-contract-check'),
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('grader failure is submitted as evidence and cannot disappear from final aggregation', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-eval-coordinator-'));
  try {
    await seed(instanceRoot);
    const configured = bindings([]);
    configured.byType.evidence = async () => { throw new Error('evidence grader unavailable'); };
    const automated = await coordinateAutomatedEvaluation({
      instanceRoot,
      intelligenceRoot,
      runId: 'run-coordinator-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'bounded artifact',
      executors: configured,
      resultIdFactory: (_, graderId) => `result-${graderId}-001`,
      graderIdentityFactory: (_, graderId) => `identity:${graderId}`,
    });
    assert.equal(automated.executedGraders.find(({ graderId }) => graderId === 'brand-evidence-review').executionStatus, 'FAILED');
    const completed = await continueWithHumanReview({ instanceRoot, intelligenceRoot, runId: 'run-coordinator-001', review: humanReview() });
    assert.equal(completed.aggregation.aggregateVerdict, 'NOT_EVALUATED');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
