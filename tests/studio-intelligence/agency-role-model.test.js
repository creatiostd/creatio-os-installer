import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const roleRegistryPath = join(root, 'studio', 'studio-intelligence', 'registry', 'agency-role-registry.yaml');
const capabilityRegistryPath = join(root, 'studio', 'studio-intelligence', 'registry', 'agency-capability-registry.yaml');

async function load(path) {
  return yaml.load(await readFile(path, 'utf8'));
}

test('agency role registry is provider-neutral and has unique role identities', async () => {
  const registry = await load(roleRegistryPath);
  assert.equal(registry.schema_version, 1);
  assert.equal(registry.provider_neutral, true);
  const ids = registry.roles.map((role) => role.id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/));
});

test('roles reference known capabilities and closed role classes', async () => {
  const roles = await load(roleRegistryPath);
  const capabilities = await load(capabilityRegistryPath);
  const knownCapabilities = new Set(capabilities.capabilities.map((capability) => capability.id));
  for (const role of roles.roles) {
    assert.ok(roles.role_classes.includes(role.class));
    assert.ok(role.required_capabilities.length > 0);
    role.required_capabilities.forEach((id) => assert.ok(knownCapabilities.has(id), `${role.id}: ${id}`));
  }
});

test('agent-backed roles reference physical Agent definitions', async () => {
  const registry = await load(roleRegistryPath);
  for (const role of registry.roles) {
    if (role.maturity === 'agent-backed') {
      assert.equal(typeof role.agent_ref, 'string');
      await assert.doesNotReject(() => access(join(root, role.agent_ref)));
    } else {
      assert.equal(role.maturity, 'declared');
      assert.equal(role.agent_ref, null);
    }
  }
});

test('agent backing does not falsely imply capability realization', async () => {
  const roles = await load(roleRegistryPath);
  const capabilities = await load(capabilityRegistryPath);
  const maturity = new Map(capabilities.capabilities.map((capability) => [capability.id, capability.maturity]));
  const backedButNotOperational = roles.roles
    .filter((role) => role.maturity === 'agent-backed')
    .filter((role) => role.required_capabilities.some((id) => maturity.get(id) !== 'realized'))
    .map((role) => role.id);
  assert.deepEqual(backedButNotOperational, ['research-evidence-specialist']);
});

test('all human decision records preserve human authority and minimum evidence', async () => {
  const registry = await load(roleRegistryPath);
  const ids = registry.human_decisions.map((decision) => decision.id);
  assert.deepEqual(ids, ['direction', 'commitment', 'taste', 'risk', 'canonical-promotion', 'publication']);
  for (const decision of registry.human_decisions) {
    assert.equal(decision.authority, 'human');
    assert.ok(decision.minimum_evidence.length > 0);
    assert.ok(decision.blocks.length > 0);
  }
});

test('roles may recommend decisions but never receive human decision authority', async () => {
  const registry = await load(roleRegistryPath);
  const humanDecisionIds = new Set(registry.human_decisions.map((decision) => decision.id));
  for (const role of registry.roles) {
    role.may_recommend.forEach((id) => assert.ok(humanDecisionIds.has(id)));
    role.must_not_decide.forEach((id) => assert.ok(humanDecisionIds.has(id)));
    assert.equal('may_decide' in role, false);
    assert.equal('decision_authority' in role, false);
  }
});

test('assurance roles are distinct from creator roles', async () => {
  const registry = await load(roleRegistryPath);
  const assuranceIds = registry.roles.filter((role) => role.class === 'assurance').map((role) => role.id);
  assert.deepEqual(assuranceIds, ['strategic-critic', 'creative-critic', 'quality-reviewer']);
  for (const role of registry.roles.filter((item) => item.class === 'assurance')) {
    assert.ok(role.expected_outputs.some((output) => /review|finding|revision|qa/.test(output)));
  }
});

test('role registry contains no provider or client identity coupling', async () => {
  const source = (await readFile(roleRegistryPath, 'utf8')).toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});

