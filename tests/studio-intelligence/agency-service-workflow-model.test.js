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

test('service workflow registry has a stable provider-neutral identity', async () => {
  const registry = await load('agency-service-workflow-registry.yaml');
  assert.equal(registry.schema_version, 1);
  assert.equal(registry.registry_id, 'creatio-agency-service-workflows');
  assert.equal(registry.provider_neutral, true);
  assert.equal(registry.client_agnostic, true);
  assert.equal(registry.vertical_agnostic, true);
  const ids = registry.workflows.map(({ workflow_id }) => workflow_id);
  assert.equal(new Set(ids).size, ids.length);
  ids.forEach((id) => assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/));
});

test('every service composition has exactly one workflow with matching status', async () => {
  const workflows = await load('agency-service-workflow-registry.yaml');
  const compositions = await load('agency-service-composition.yaml');
  const byService = new Map();
  for (const workflow of workflows.workflows) {
    assert.equal(byService.has(workflow.service_id), false, workflow.service_id);
    byService.set(workflow.service_id, workflow);
  }
  for (const composition of compositions.compositions) {
    const workflow = byService.get(composition.service_id);
    assert.ok(workflow, composition.service_id);
    assert.equal(workflow.status, composition.status, composition.service_id);
  }
  assert.equal(byService.size, compositions.compositions.length);
});

test('workflow stage references are an exact ordered projection of the composition', async () => {
  const workflows = await load('agency-service-workflow-registry.yaml');
  const compositions = await load('agency-service-composition.yaml');
  const compositionByService = new Map(compositions.compositions.map((entry) => [entry.service_id, entry]));
  for (const workflow of workflows.workflows) {
    const composition = compositionByService.get(workflow.service_id);
    assert.deepEqual(
      workflow.stage_refs,
      composition.delivery_stages.map(({ id }) => id),
      workflow.service_id,
    );
  }
});

test('operational workflows resolve one evaluation profile; candidates do not claim one', async () => {
  const workflows = await load('agency-service-workflow-registry.yaml');
  const evaluations = await load('agency-evaluation-registry.yaml');
  const profileByService = new Map(evaluations.profiles.map((profile) => [profile.service_id, profile]));
  for (const workflow of workflows.workflows) {
    if (workflow.status === 'operational') {
      assert.equal(typeof workflow.evaluation_profile_ref, 'string');
      assert.ok(profileByService.has(workflow.service_id), workflow.service_id);
    } else {
      assert.equal(workflow.evaluation_profile_ref, null, workflow.service_id);
    }
  }
});

test('workflow checkpoints and policy preserve human gates and Creator/Assurance separation', async () => {
  const workflows = await load('agency-service-workflow-registry.yaml');
  const compositions = await load('agency-service-composition.yaml');
  const roles = await load('agency-role-registry.yaml');
  const compositionByService = new Map(compositions.compositions.map((entry) => [entry.service_id, entry]));
  const decisions = new Set(roles.human_decisions.map(({ id }) => id));
  for (const workflow of workflows.workflows) {
    const composition = compositionByService.get(workflow.service_id);
    assert.deepEqual(workflow.human_checkpoint_refs, composition.human_checkpoints, workflow.service_id);
    workflow.human_checkpoint_refs.forEach((id) => assert.ok(decisions.has(id), `${workflow.service_id}: ${id}`));
    assert.equal(workflow.policy.creator_assurance_separation, 'required');
    assert.equal(workflow.policy.human_checkpoints_block_progression, true);
    if (workflow.policy.external_delivery_requires_publication) {
      assert.ok(workflow.human_checkpoint_refs.includes('publication'));
    }
  }
});

test('workflow registry and contract contain no provider or client coupling', async () => {
  const source = [
    await readFile(join(registryRoot, 'agency-service-workflow-registry.yaml'), 'utf8'),
    await readFile(join(intelligenceRoot, 'contracts', 'agency-service-workflow.contract.md'), 'utf8'),
  ].join('\n').toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'opensquad', 'client_id', 'client_slug']) {
    assert.equal(source.includes(forbidden), false, `forbidden coupling: ${forbidden}`);
  }
});

test('manifest exposes the workflow contract and registry', async () => {
  const documents = [];
  yaml.loadAll(await readFile(join(intelligenceRoot, 'MANIFEST.yaml'), 'utf8'), (document) => {
    if (document) documents.push(document);
  });
  assert.equal(documents.length, 1);
  assert.ok(documents[0].required_references.includes('contracts/agency-service-workflow.contract.md'));
  assert.ok(documents[0].required_references.includes('registry/agency-service-workflow-registry.yaml'));
});

