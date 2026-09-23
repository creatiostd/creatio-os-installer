import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  appendEvaluationResult,
  DRY_RUN_STATUS,
  EVALUATION_ERROR_CODES,
  EVALUATION_RUN_STORAGE_DIR,
  listEvaluationResults,
  loadEvaluationDefinition,
  startEvaluationDryRun,
  validateEvaluationResult,
} from '../../src/product-operations/agencyEvaluationHarness.js';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = join(here, '..', '..');
const intelligenceRoot = join(repositoryRoot, 'studio', 'studio-intelligence');

async function freshInstance() {
  return mkdtemp(join(tmpdir(), 'creatio-agency-eval-'));
}

function deterministicResult(overrides = {}) {
  return {
    result_id: 'result-brand-contract-001',
    run_id: 'run-brand-001',
    task_id: 'gt-brand-strategy-001',
    service_id: 'brand-strategy',
    profile_version: 'schema-1',
    grader_id: 'brand-contract-check',
    grader_type: 'deterministic',
    creator_identity_ref: 'creator-execution-001',
    grader_identity_ref: 'grader-execution-001',
    evaluated_artifact_refs: ['artifact://brand-strategy/candidate-001'],
    started_at: '2026-09-22T10:00:00.000Z',
    completed_at: '2026-09-22T10:01:00.000Z',
    dimension_results: [
      { dimension_id: 'decision-clarity', verdict: 'PASS', rationale: 'Decision package is explicit.', evidence_refs: ['artifact://brand-strategy/candidate-001#decisions'] },
      { dimension_id: 'provenance', verdict: 'PASS', rationale: 'Source lineage is present.', evidence_refs: ['artifact://brand-strategy/candidate-001#sources'] },
    ],
    findings: [],
    gate_results: [
      { gate_id: 'contract-completeness', verdict: 'PASS', evidence_refs: ['artifact://brand-strategy/candidate-001'] },
      { gate_id: 'unsupported-claim', verdict: 'PASS', evidence_refs: ['artifact://brand-strategy/candidate-001#claims'] },
      { gate_id: 'professional-quality', verdict: 'NOT_EVALUATED', evidence_refs: ['artifact://brand-strategy/candidate-001'] },
    ],
    verdict: 'PASS',
    limitations: ['Professional quality is evaluated by another grader.'],
    human_decision_refs: [],
    supersedes_result_id: null,
    ...overrides,
  };
}

test('loads a coherent evaluation definition from Studio authorities', async () => {
  const definition = await loadEvaluationDefinition(intelligenceRoot, 'gt-brand-strategy-001');
  assert.equal(definition.task.task_id, 'gt-brand-strategy-001');
  assert.equal(definition.profile.service_id, 'brand-strategy');
  assert.equal(definition.suite.suite_id, 'benchmark-brand-strategy-v1');
});

test('missing Golden Task fails closed with a stable code', async () => {
  await assert.rejects(
    loadEvaluationDefinition(intelligenceRoot, 'gt-missing-001'),
    (error) => error.code === EVALUATION_ERROR_CODES.NOT_FOUND,
  );
});

test('validates a result against task, service, grader, dimensions, gates, and decisions', async () => {
  const definition = await loadEvaluationDefinition(intelligenceRoot, 'gt-brand-strategy-001');
  assert.deepEqual(validateEvaluationResult(deterministicResult(), definition), { valid: true, errors: [] });
  const invalid = validateEvaluationResult(deterministicResult({
    service_id: 'recurring-content-operation',
    grader_id: 'missing-grader',
    human_decision_refs: ['publication'],
  }), definition);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.includes('service_id does not match definition'));
  assert.ok(invalid.errors.includes('grader does not match evaluation profile'));
  assert.ok(invalid.errors.includes('unknown human decision: publication'));
});

test('specialist critic cannot reuse Creator execution identity', async () => {
  const definition = await loadEvaluationDefinition(intelligenceRoot, 'gt-brand-strategy-001');
  const invalid = validateEvaluationResult(deterministicResult({
    grader_id: 'brand-professional-review',
    grader_type: 'specialist-critic',
    grader_identity_ref: 'creator-execution-001',
  }), definition);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.includes('specialist critic identity must differ from creator identity'));
});

test('append-only storage writes once and rejects overwrite', async () => {
  const instanceRoot = await freshInstance();
  try {
    const definition = await loadEvaluationDefinition(intelligenceRoot, 'gt-brand-strategy-001');
    const result = deterministicResult();
    const path = await appendEvaluationResult(instanceRoot, result, definition);
    const stored = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(stored.schemaVersion, 1);
    assert.equal(stored.result_id, result.result_id);
    await assert.rejects(
      appendEvaluationResult(instanceRoot, result, definition),
      (error) => error.code === EVALUATION_ERROR_CODES.ALREADY_EXISTS,
    );
    assert.deepEqual((await listEvaluationResults(instanceRoot, result.run_id)).map(({ result_id }) => result_id), [result.result_id]);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('structural dry run persists no invented professional evaluation', async () => {
  const instanceRoot = await freshInstance();
  try {
    const { manifest, manifestPath } = await startEvaluationDryRun({
      instanceRoot,
      intelligenceRoot,
      taskId: 'gt-recurring-content-001',
      runId: 'run-content-dry-001',
      creatorIdentityRef: 'creator-dry-001',
      now: () => '2026-09-22T12:00:00.000Z',
    });
    assert.equal(manifest.status, DRY_RUN_STATUS);
    assert.equal(manifest.professionalEvaluationPerformed, false);
    assert.equal(manifest.humanDecisionPerformed, false);
    assert.equal(manifest.resultCount, 0);
    assert.deepEqual(await listEvaluationResults(instanceRoot, manifest.runId), []);
    assert.equal(manifestPath, join(instanceRoot, EVALUATION_RUN_STORAGE_DIR, manifest.runId, 'run.json'));
    await assert.rejects(
      startEvaluationDryRun({ instanceRoot, intelligenceRoot, taskId: manifest.taskId, runId: manifest.runId, creatorIdentityRef: 'creator-dry-001' }),
      (error) => error.code === EVALUATION_ERROR_CODES.ALREADY_EXISTS,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('unsafe run identities are rejected before filesystem access', async () => {
  const instanceRoot = await freshInstance();
  try {
    await assert.rejects(
      startEvaluationDryRun({ instanceRoot, intelligenceRoot, taskId: 'gt-brand-strategy-001', runId: '../escape', creatorIdentityRef: 'creator-001' }),
      (error) => error.code === EVALUATION_ERROR_CODES.INVALID,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('corrupt stored result fails closed', async () => {
  const instanceRoot = await freshInstance();
  try {
    const resultsDir = join(instanceRoot, EVALUATION_RUN_STORAGE_DIR, 'run-corrupt-001', 'results');
    await mkdir(resultsDir, { recursive: true });
    await writeFile(join(resultsDir, 'bad.json'), '{not-json', 'utf8');
    await assert.rejects(
      listEvaluationResults(instanceRoot, 'run-corrupt-001'),
      (error) => error.code === EVALUATION_ERROR_CODES.CORRUPT_RECORD,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
