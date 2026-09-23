import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');
const registryRoot = join(intelligenceRoot, 'registry');

async function load(name) {
  return yaml.load(await readFile(join(registryRoot, name), 'utf8'));
}

async function model() {
  const capabilities = await load('agency-capability-registry.yaml');
  const roles = await load('agency-role-registry.yaml');
  const compositions = await load('agency-service-composition.yaml');
  const evaluations = await load('agency-evaluation-registry.yaml');
  return { capabilities, roles, compositions, evaluations };
}

test('every operational service has exactly one evaluation profile', async () => {
  const { compositions, evaluations } = await model();
  const operational = compositions.compositions
    .filter(({ status }) => status === 'operational')
    .map(({ service_id }) => service_id)
    .sort();
  const profiled = evaluations.profiles.map(({ service_id }) => service_id).sort();
  assert.deepEqual(profiled, operational);
  assert.equal(new Set(profiled).size, profiled.length);
});

test('profiles cover their service composition evaluation dimensions', async () => {
  const { compositions, evaluations } = await model();
  const compositionByService = new Map(compositions.compositions.map((entry) => [entry.service_id, entry]));
  for (const profile of evaluations.profiles) {
    const dimensions = new Set(profile.dimensions.map(({ id }) => id));
    for (const required of compositionByService.get(profile.service_id).evaluation_dimensions) {
      assert.ok(dimensions.has(required), `${profile.service_id}: missing ${required}`);
    }
  }
});

test('dimensions have valid methods and concrete evidence requirements', async () => {
  const { evaluations } = await model();
  const graderTypes = new Set(evaluations.grader_types);
  for (const profile of evaluations.profiles) {
    assert.ok(profile.dimensions.length > 0);
    for (const dimension of profile.dimensions) {
      assert.ok(graderTypes.has(dimension.method), `${profile.service_id}: ${dimension.method}`);
      assert.ok(dimension.required_evidence.length > 0, `${profile.service_id}: ${dimension.id}`);
    }
  }
});

test('each profile composes deterministic, evidence, specialist, and human evaluation', async () => {
  const { evaluations } = await model();
  for (const profile of evaluations.profiles) {
    const types = new Set(profile.graders.map(({ type }) => type));
    for (const required of evaluations.grader_types) {
      assert.ok(types.has(required), `${profile.service_id}: missing ${required}`);
    }
  }
});

test('non-human graders reference assurance roles and never creator roles', async () => {
  const { roles, compositions, evaluations } = await model();
  const roleById = new Map(roles.roles.map((role) => [role.id, role]));
  const compositionByService = new Map(compositions.compositions.map((entry) => [entry.service_id, entry]));
  for (const profile of evaluations.profiles) {
    const composition = compositionByService.get(profile.service_id);
    for (const grader of profile.graders) {
      if (grader.type === 'human') {
        assert.equal(grader.role_id, null);
        continue;
      }
      assert.equal(roleById.get(grader.role_id)?.class, 'assurance');
      assert.equal(composition.creator_roles.includes(grader.role_id), false);
    }
  }
});

test('human acceptance matches service decisions and remains non-automatable', async () => {
  const { capabilities, roles, evaluations } = await model();
  const serviceById = new Map(capabilities.services.map((service) => [service.id, service]));
  const decisionById = new Map(roles.human_decisions.map((decision) => [decision.id, decision]));
  assert.equal(evaluations.authority_rules.aggregate_score_may_auto_accept, false);
  assert.equal(evaluations.authority_rules.passing_evaluation_may_replace_human_decision, false);
  for (const profile of evaluations.profiles) {
    assert.deepEqual(profile.human_acceptance, serviceById.get(profile.service_id).human_decisions);
    for (const decisionId of profile.human_acceptance) {
      assert.equal(decisionById.get(decisionId)?.authority, 'human');
    }
  }
});

test('profiles and suites distinguish calibrated services from Phase 3 drafts', async () => {
  const { evaluations } = await model();
  const expected = new Map([
    ['brand-strategy', { profile: 'calibrated', suite: 'calibrated', calibration: true }],
    ['recurring-content-operation', { profile: 'calibrated', suite: 'calibrated', calibration: true }],
    ['campaign-development', { profile: 'uncalibrated', suite: 'drafted', calibration: false }],
    ['digital-experience', { profile: 'uncalibrated', suite: 'drafted', calibration: false }],
  ]);
  for (const profile of evaluations.profiles) {
    const state = expected.get(profile.service_id);
    assert.ok(state, profile.service_id);
    assert.equal(profile.status, state.profile);
    assert.equal(profile.benchmark_suite.status, state.suite);
    assert.ok(profile.benchmark_suite.golden_task_refs.length > 0);
    if (state.calibration) {
      assert.ok(profile.benchmark_suite.calibration_record_ref.startsWith('evaluation/calibration/records/'));
    } else {
      assert.equal(profile.benchmark_suite.calibration_record_ref, null);
    }
  }
});

test('evaluation registry is provider-, adapter-, and client-neutral', async () => {
  const source = (await readFile(join(registryRoot, 'agency-evaluation-registry.yaml'), 'utf8')).toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'opensquad', 'adapter:', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});

test('manifest exposes the evaluation contract and registry', async () => {
  const documents = [];
  yaml.loadAll(await readFile(join(intelligenceRoot, 'MANIFEST.yaml'), 'utf8'), (document) => {
    if (document) documents.push(document);
  });
  assert.equal(documents.length, 1);
  const [manifest] = documents;
  assert.ok(manifest.required_references.includes('contracts/agency-evaluation.contract.md'));
  assert.ok(manifest.required_references.includes('registry/agency-evaluation-registry.yaml'));
  assert.ok(manifest.required_references.includes('contracts/agency-golden-task.contract.md'));
  assert.ok(manifest.required_references.includes('registry/agency-golden-task-registry.yaml'));
});
