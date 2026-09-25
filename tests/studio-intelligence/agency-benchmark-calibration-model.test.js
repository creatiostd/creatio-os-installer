import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');
const registryRoot = join(intelligenceRoot, 'registry');

async function loadRegistry(name) {
  return yaml.load(await readFile(join(registryRoot, name), 'utf8'));
}

async function existsAsFile(relativePath) {
  return (await stat(join(intelligenceRoot, relativePath))).isFile();
}

test('every evaluation profile resolves one benchmark suite for the same service', async () => {
  const evaluations = await loadRegistry('agency-evaluation-registry.yaml');
  const benchmarks = await loadRegistry('agency-benchmark-registry.yaml');
  const suiteById = new Map(benchmarks.suites.map((suite) => [suite.suite_id, suite]));
  assert.equal(suiteById.size, benchmarks.suites.length);
  for (const profile of evaluations.profiles) {
    const suite = suiteById.get(profile.benchmark_suite.suite_ref);
    assert.ok(suite, profile.service_id);
    assert.equal(suite.service_id, profile.service_id);
    assert.equal(suite.status, profile.benchmark_suite.status);
    assert.deepEqual(suite.task_refs, profile.benchmark_suite.golden_task_refs);
  }
});

test('benchmark suites reference registered Golden Tasks from the same service', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const benchmarks = await loadRegistry('agency-benchmark-registry.yaml');
  const taskById = new Map(golden.tasks.map((task) => [task.task_id, task]));
  for (const suite of benchmarks.suites) {
    assert.ok(suite.task_refs.length > 0);
    for (const taskId of suite.task_refs) {
      assert.equal(taskById.get(taskId)?.service_id, suite.service_id, `${suite.suite_id}: ${taskId}`);
    }
  }
});

test('suites require repeated multi-layer evaluation and resolvable contracts/templates', async () => {
  const evaluations = await loadRegistry('agency-evaluation-registry.yaml');
  const benchmarks = await loadRegistry('agency-benchmark-registry.yaml');
  const allowedTypes = new Set(evaluations.grader_types);
  for (const suite of benchmarks.suites) {
    assert.ok(suite.minimum_runs_per_task >= 2);
    assert.deepEqual(new Set(suite.required_grader_types), allowedTypes);
    for (const ref of [suite.result_contract_ref, suite.result_template_ref, suite.calibration_contract_ref, suite.calibration_template_ref]) {
      assert.equal(await existsAsFile(ref), true, `${suite.suite_id}: ${ref}`);
    }
  }
});

test('approved calibration records resolve after governed Phase 3 suite promotion', async () => {
  const benchmarks = await loadRegistry('agency-benchmark-registry.yaml');
  const expected = new Map([
    ['brand-strategy', { status: 'calibrated', calibration: true }],
    ['recurring-content-operation', { status: 'calibrated', calibration: true }],
    ['campaign-development', { status: 'calibrated', calibration: true }],
    ['digital-experience', { status: 'calibrated', calibration: true }],
  ]);
  for (const suite of benchmarks.suites) {
    const state = expected.get(suite.service_id);
    assert.equal(suite.status, state.status);
    if (state.calibration) assert.equal(await existsAsFile(suite.calibration_record_ref), true);
    else assert.equal(suite.calibration_record_ref, null);
  }
  const resultsDir = join(intelligenceRoot, 'evaluation', 'results');
  const calibrationDir = join(intelligenceRoot, 'evaluation', 'calibration');
  const { readdir } = await import('node:fs/promises');
  assert.deepEqual((await readdir(resultsDir)).sort(), ['README.md', 'evaluation-result.template.yaml']);
  assert.deepEqual((await readdir(calibrationDir)).sort(), ['README.md', 'calibration-record.template.yaml', 'records']);
  assert.deepEqual((await readdir(join(calibrationDir, 'records'))).sort(), [
    'calibration-brand-strategy-001.yaml',
    'calibration-campaign-development-001.yaml',
    'calibration-competitive-intelligence-discrimination-001.yaml',
    'calibration-digital-experience-001.yaml',
    'calibration-performance-learning-discrimination-001.yaml',
    'calibration-recurring-content-001.yaml',
  ]);
});

test('result template preserves identity, evidence, findings, gates, and human boundary', async () => {
  const result = yaml.load(await readFile(join(intelligenceRoot, 'evaluation/results/evaluation-result.template.yaml'), 'utf8'));
  for (const field of ['result_id', 'run_id', 'task_id', 'service_id', 'profile_version', 'grader_id', 'grader_type', 'creator_identity_ref', 'grader_identity_ref', 'started_at', 'completed_at']) {
    assert.equal(result[field], 'REQUIRED', field);
  }
  assert.ok(Array.isArray(result.evaluated_artifact_refs));
  assert.ok(Array.isArray(result.dimension_results));
  assert.ok(Array.isArray(result.findings));
  assert.ok(Array.isArray(result.gate_results));
  assert.equal(result.verdict, 'NOT_EVALUATED');
  assert.ok(Array.isArray(result.human_decision_refs));
  assert.equal(Object.hasOwn(result, 'human_accepted'), false);
});

test('calibration template exposes disagreements and keeps the decision pending', async () => {
  const record = yaml.load(await readFile(join(intelligenceRoot, 'evaluation/calibration/calibration-record.template.yaml'), 'utf8'));
  const benchmarks = await loadRegistry('agency-benchmark-registry.yaml');
  assert.ok(Array.isArray(record.disagreements));
  assert.ok(Array.isArray(record.false_passes));
  assert.ok(Array.isArray(record.false_blocks));
  assert.ok(Array.isArray(record.unresolved_critical_false_passes));
  assert.equal(record.human_calibration_decision.status, 'PENDING');
  assert.equal(record.human_calibration_decision.owner_ref, null);
  assert.ok(benchmarks.disagreement_classes.length >= 5);
});

test('benchmark and calibration definitions remain provider- and client-neutral', async () => {
  const paths = [
    'registry/agency-benchmark-registry.yaml',
    'evaluation/results/evaluation-result.template.yaml',
    'evaluation/calibration/calibration-record.template.yaml',
  ];
  const source = (await Promise.all(paths.map((path) => readFile(join(intelligenceRoot, path), 'utf8')))).join('\n').toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'opensquad', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});

test('manifest exposes result, calibration, and benchmark authorities', async () => {
  const documents = [];
  yaml.loadAll(await readFile(join(intelligenceRoot, 'MANIFEST.yaml'), 'utf8'), (document) => {
    if (document) documents.push(document);
  });
  const [manifest] = documents;
  for (const ref of [
    'contracts/agency-evaluation-result.contract.md',
    'contracts/agency-evaluation-run.contract.md',
    'contracts/agency-grader-execution.contract.md',
    'contracts/agency-evaluation-coordinator.contract.md',
    'contracts/agency-benchmark-campaign.contract.md',
    'contracts/agency-calibration.contract.md',
    'registry/agency-benchmark-registry.yaml',
  ]) {
    assert.ok(manifest.required_references.includes(ref), ref);
  }
});
