import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const registryRoot = join(root, 'studio', 'studio-intelligence', 'registry');

async function load(name) {
  return yaml.load(await readFile(join(registryRoot, name), 'utf8'));
}

async function model() {
  const capabilities = await load('agency-capability-registry.yaml');
  const roles = await load('agency-role-registry.yaml');
  const compositions = await load('agency-service-composition.yaml');
  return { capabilities, roles, compositions };
}

function readinessFor(composition, service, roleById, capabilityById, humanDecisionIds, requiredKinds) {
  const requiredRoles = [
    ...composition.leadership_roles,
    ...composition.creator_roles,
    ...composition.assurance_roles,
  ];
  const serviceCapabilitiesRealized = service.required_capabilities
    .every((id) => capabilityById.get(id)?.maturity === 'realized');
  const rolesBacked = requiredRoles.every((id) => roleById.get(id)?.maturity === 'agent-backed');
  const roleCapabilitiesRealized = requiredRoles.every((id) =>
    roleById.get(id)?.required_capabilities.every((capabilityId) => capabilityById.get(capabilityId)?.maturity === 'realized'));
  const independentAssurance = composition.creator_roles.length > 0
    && composition.assurance_roles.length > 0
    && composition.creator_roles.every((id) => !composition.assurance_roles.includes(id));
  const evaluationsPresent = composition.evaluation_dimensions.length > 0;
  const checkpointsValid = composition.human_checkpoints.every((id) => humanDecisionIds.has(id));
  const presentKinds = new Set(composition.delivery_stages.map((stage) => stage.kind));
  const stagesComplete = requiredKinds.every((kind) => presentKinds.has(kind));
  return serviceCapabilitiesRealized && rolesBacked && roleCapabilitiesRealized
    && independentAssurance && evaluationsPresent && checkpointsValid && stagesComplete;
}

test('every service has exactly one composition', async () => {
  const { capabilities, compositions } = await model();
  const serviceIds = capabilities.services.map((service) => service.id).sort();
  const composedIds = compositions.compositions.map((composition) => composition.service_id).sort();
  assert.deepEqual(composedIds, serviceIds);
  assert.equal(new Set(composedIds).size, composedIds.length);
});

test('compositions reference known roles and human decisions', async () => {
  const { roles, compositions } = await model();
  const roleIds = new Set(roles.roles.map((role) => role.id));
  const decisionIds = new Set(roles.human_decisions.map((decision) => decision.id));
  for (const composition of compositions.compositions) {
    for (const roleId of [...composition.leadership_roles, ...composition.creator_roles, ...composition.assurance_roles, ...composition.optional_roles]) {
      assert.ok(roleIds.has(roleId), `${composition.service_id}: unknown role ${roleId}`);
    }
    composition.human_checkpoints.forEach((id) => assert.ok(decisionIds.has(id)));
  }
});

test('all compositions preserve independent Creator and Assurance sets', async () => {
  const { compositions } = await model();
  for (const composition of compositions.compositions) {
    assert.ok(composition.creator_roles.length > 0);
    assert.ok(composition.assurance_roles.length > 0);
    for (const creator of composition.creator_roles) {
      assert.equal(composition.assurance_roles.includes(creator), false, `${composition.service_id}: ${creator}`);
    }
  }
});

test('every composition covers the required agency delivery stage kinds', async () => {
  const { compositions } = await model();
  for (const composition of compositions.compositions) {
    const kinds = new Set(composition.delivery_stages.map((stage) => stage.kind));
    for (const required of compositions.required_stage_kinds) {
      assert.ok(kinds.has(required), `${composition.service_id}: missing ${required}`);
    }
  }
});

test('declared operational status is derived from capabilities, roles, assurance, evaluation, and checkpoints', async () => {
  const { capabilities, roles, compositions } = await model();
  const serviceById = new Map(capabilities.services.map((service) => [service.id, service]));
  const capabilityById = new Map(capabilities.capabilities.map((capability) => [capability.id, capability]));
  const roleById = new Map(roles.roles.map((role) => [role.id, role]));
  const decisionIds = new Set(roles.human_decisions.map((decision) => decision.id));

  for (const composition of compositions.compositions) {
    const ready = readinessFor(
      composition,
      serviceById.get(composition.service_id),
      roleById,
      capabilityById,
      decisionIds,
      compositions.required_stage_kinds,
    );
    assert.equal(composition.status, ready ? 'operational' : 'candidate', composition.service_id);
  }
});

test('all four structurally complete agency services are operational', async () => {
  const { compositions } = await model();
  const operational = compositions.compositions
    .filter((composition) => composition.status === 'operational')
    .map((composition) => composition.service_id)
    .sort();
  assert.deepEqual(operational, ['brand-strategy', 'campaign-development', 'digital-experience', 'recurring-content-operation']);
});

test('composition registry contains no provider, adapter, or client coupling', async () => {
  const source = (await readFile(join(registryRoot, 'agency-service-composition.yaml'), 'utf8')).toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'opensquad', 'adapter:', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});
