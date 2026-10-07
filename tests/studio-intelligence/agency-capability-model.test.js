import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const registryPath = join(root, 'studio', 'studio-intelligence', 'registry', 'agency-capability-registry.yaml');

async function loadRegistry() {
  return yaml.load(await readFile(registryPath, 'utf8'));
}

test('agency capability registry has a provider-neutral V1 identity', async () => {
  const registry = await loadRegistry();
  assert.equal(registry.schema_version, 1);
  assert.equal(registry.registry_id, 'creatio-agency-capabilities');
  assert.equal(registry.provider_neutral, true);
});

test('capability ids are unique and families belong to the closed set', async () => {
  const registry = await loadRegistry();
  const ids = registry.capabilities.map((capability) => capability.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const capability of registry.capabilities) {
    assert.match(capability.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(registry.families.includes(capability.family));
    assert.ok(['declared', 'realized'].includes(capability.maturity));
  }
});

test('realized capabilities point to existing executable Studio skills', async () => {
  const registry = await loadRegistry();
  const realized = registry.capabilities.filter((capability) => capability.maturity === 'realized');
  assert.ok(realized.length > 0);
  for (const capability of realized) {
    assert.ok(capability.skill_refs.length > 0, `${capability.id} must have a skill`);
    assert.ok(capability.evaluation_dimensions.length > 0, `${capability.id} must be evaluable`);
    for (const skillRef of capability.skill_refs) {
      await assert.doesNotReject(() => access(join(root, 'studio', 'skills', skillRef, 'SKILL.md')));
    }
  }
});

test('declared capabilities do not falsely claim executable skills', async () => {
  const registry = await loadRegistry();
  for (const capability of registry.capabilities.filter((item) => item.maturity === 'declared')) {
    assert.deepEqual(capability.skill_refs, []);
  }
});

test('all capability human decisions use the closed human-authority set', async () => {
  const registry = await loadRegistry();
  for (const capability of registry.capabilities) {
    for (const decision of capability.human_decisions) {
      assert.ok(registry.human_decision_classes.includes(decision));
    }
  }
});

test('services reference known capabilities and declare human checkpoints', async () => {
  const registry = await loadRegistry();
  const capabilityIds = new Set(registry.capabilities.map((capability) => capability.id));
  for (const service of registry.services) {
    assert.ok(service.required_capabilities.length > 0);
    assert.ok(service.human_decisions.length > 0);
    for (const capabilityId of [...service.required_capabilities, ...service.optional_capabilities]) {
      assert.ok(capabilityIds.has(capabilityId), `${service.id} references unknown ${capabilityId}`);
    }
    for (const decision of service.human_decisions) {
      assert.ok(registry.human_decision_classes.includes(decision));
    }
  }
});

test('all four agency services now have their required capabilities realized', async () => {
  const registry = await loadRegistry();
  const maturity = new Map(registry.capabilities.map((capability) => [capability.id, capability.maturity]));
  const executable = registry.services
    .filter((service) => service.required_capabilities.every((id) => maturity.get(id) === 'realized'))
    .map((service) => service.id)
    .sort();
  assert.deepEqual(executable, ['brand-strategy', 'campaign-development', 'digital-experience', 'recurring-content-operation']);
});

test('registry contains no provider or client coupling', async () => {
  const source = (await readFile(registryPath, 'utf8')).toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});
