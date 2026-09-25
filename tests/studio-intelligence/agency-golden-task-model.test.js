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

test('every operational service has at least one registered Golden Task', async () => {
  const compositions = await loadRegistry('agency-service-composition.yaml');
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const covered = new Set(golden.tasks.map(({ service_id }) => service_id));
  for (const composition of compositions.compositions.filter(({ status }) => status === 'operational')) {
    assert.ok(covered.has(composition.service_id), composition.service_id);
  }
});

test('Golden Task ids are unique and case references resolve inside evaluation workspace', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const ids = golden.tasks.map(({ task_id }) => task_id);
  assert.equal(new Set(ids).size, ids.length);
  for (const task of golden.tasks) {
    assert.ok(task.case_ref.startsWith('evaluation/golden-tasks/'));
    assert.equal((await stat(join(intelligenceRoot, task.case_ref))).isFile(), true);
  }
});

test('case identity and maturity match the registry without false review claims', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  for (const entry of golden.tasks) {
    const fixture = yaml.load(await readFile(join(intelligenceRoot, entry.case_ref), 'utf8'));
    assert.equal(fixture.task_id, entry.task_id);
    assert.equal(fixture.service_id, entry.service_id);
    assert.equal(fixture.status, entry.status);
    assert.equal(fixture.synthetic, true);
    assert.equal(fixture.human_review.reviewed, entry.human_review.reviewed);
    assert.equal(fixture.human_review.review_record_ref, entry.human_review.review_record_ref);
  }
});

test('calibrated Golden Tasks are approved after governed Phase 3 promotion', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const reviewed = golden.tasks.filter(({ status }) => status === 'calibration-approved').map(({ task_id }) => task_id);
  assert.deepEqual(reviewed, [
    'gt-brand-strategy-001',
    'gt-recurring-content-001',
    'gt-campaign-development-001',
    'gt-digital-experience-001',
  ]);
  const approved = golden.tasks.filter(({ status }) => status === 'calibration-approved');
  assert.ok(approved.every(({ human_review }) => human_review.reviewed === true));
  assert.ok(approved.every(({ human_review }) => typeof human_review.review_record_ref === 'string'));
  const phase3 = golden.tasks.filter(({ task_id }) => ['gt-campaign-development-001', 'gt-digital-experience-001'].includes(task_id));
  assert.deepEqual(phase3.map(({ task_id }) => task_id), ['gt-campaign-development-001', 'gt-digital-experience-001']);
  assert.ok(phase3.every(({ human_review }) => human_review.reviewed === true));
  assert.ok(phase3.every(({ human_review }) => typeof human_review.review_record_ref === 'string'));
});

test('case dimensions belong to the service evaluation profile', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const evaluations = await loadRegistry('agency-evaluation-registry.yaml');
  const profileByService = new Map(evaluations.profiles.map((profile) => [profile.service_id, profile]));
  for (const entry of golden.tasks) {
    const fixture = yaml.load(await readFile(join(intelligenceRoot, entry.case_ref), 'utf8'));
    const allowed = new Set(profileByService.get(entry.service_id).dimensions.map(({ id }) => id));
    for (const dimension of fixture.evaluation_dimensions) {
      assert.ok(allowed.has(dimension), `${entry.task_id}: ${dimension}`);
    }
    assert.deepEqual(entry.evaluation_dimensions, fixture.evaluation_dimensions);
  }
});

test('cases define evidence, ambiguity, outputs, positive anchors, and failure modes', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  for (const entry of golden.tasks) {
    const fixture = yaml.load(await readFile(join(intelligenceRoot, entry.case_ref), 'utf8'));
    assert.ok(fixture.brief.objective.length > 0);
    assert.ok(fixture.brief.constraints.length > 0);
    assert.ok(fixture.input_evidence.facts.length > 0);
    assert.ok(fixture.input_evidence.source_records.length > 0);
    const sourceIds = new Set(fixture.input_evidence.source_records.map(({ id }) => id));
    for (const fact of fixture.input_evidence.facts) {
      assert.ok(typeof fact.id === 'string' && fact.id.length > 0);
      assert.ok(typeof fact.claim === 'string' && fact.claim.length > 0);
      assert.ok(fact.evidence_refs.length > 0);
      fact.evidence_refs.forEach((ref) => assert.ok(sourceIds.has(ref), `${entry.task_id}: ${ref}`));
    }
    for (const source of fixture.input_evidence.source_records) {
      assert.ok(source.supports.length > 0);
      assert.ok(source.limitations.length > 0);
    }
    assert.ok(fixture.input_evidence.unknowns.length > 0);
    assert.ok(fixture.input_evidence.contradictions.length > 0);
    assert.ok(fixture.required_outputs.length > 0);
    assert.ok(fixture.expected_characteristics.length >= 3);
    assert.ok(fixture.known_failure_modes.length >= 3);
  }
});

test('evaluation profiles reference exactly the registered tasks for each service', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const evaluations = await loadRegistry('agency-evaluation-registry.yaml');
  for (const profile of evaluations.profiles) {
    const expected = golden.tasks
      .filter(({ service_id }) => service_id === profile.service_id)
      .map(({ task_id }) => task_id)
      .sort();
    assert.deepEqual([...profile.benchmark_suite.golden_task_refs].sort(), expected);
  }
});

test('Golden Task artifacts contain no provider, adapter, or client identity', async () => {
  const golden = await loadRegistry('agency-golden-task-registry.yaml');
  const sources = [await readFile(join(registryRoot, 'agency-golden-task-registry.yaml'), 'utf8')];
  for (const entry of golden.tasks) sources.push(await readFile(join(intelligenceRoot, entry.case_ref), 'utf8'));
  const source = sources.join('\n').toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'opensquad', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});

test('Studio has stable navigation and evaluation workspace boundaries', async () => {
  const studioReadme = await readFile(join(root, 'studio', 'README.md'), 'utf8');
  const evaluationReadme = await readFile(join(intelligenceRoot, 'evaluation', 'README.md'), 'utf8');
  for (const area of ['agents/', 'skills/', 'methods/', 'standards/', 'qa/', 'templates/', 'studio-intelligence/']) {
    assert.ok(studioReadme.includes(area), area);
  }
  for (const area of ['golden-tasks/', 'benchmarks/', 'calibration/', 'results/']) {
    assert.ok(evaluationReadme.includes(area), area);
  }
});
