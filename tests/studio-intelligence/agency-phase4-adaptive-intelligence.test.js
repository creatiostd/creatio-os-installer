import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

async function loadYaml(path) {
  return yaml.load(await readFile(path, 'utf8'));
}

function frontmatter(source) {
  const match = source.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(match, 'SKILL.md must have YAML frontmatter');
  return yaml.load(match[1]);
}

test('Phase 4 adaptive capabilities resolve exact executable Studio identities', async () => {
  const registry = await loadYaml(join(intelligenceRoot, 'registry/agency-capability-registry.yaml'));
  const expected = new Map([
    ['competitive-source-capture', ['competitive-source-capture']],
    ['competitive-analysis', ['competitive-analysis']],
    ['performance-analysis', ['performance-analysis']],
  ]);
  for (const [capabilityId, skillRefs] of expected) {
    const capability = registry.capabilities.find(({ id }) => id === capabilityId);
    assert.equal(capability?.maturity, 'realized', capabilityId);
    assert.deepEqual(capability.skill_refs, skillRefs);
    for (const skillRef of skillRefs) {
      const source = await readFile(join(root, 'studio/skills', skillRef, 'SKILL.md'), 'utf8');
      assert.equal(frontmatter(source).realizes_capability, capabilityId);
    }
  }
  assert.equal(registry.capabilities.some(({ id }) => id === 'market-intelligence'), false);
  assert.equal(registry.capabilities.some(({ id }) => id === 'performance-learning'), false);
});

test('Phase 4 roles are Agent-backed and invoke every required capability', async () => {
  const registry = await loadYaml(join(intelligenceRoot, 'registry/agency-role-registry.yaml'));
  for (const roleId of ['competitive-researcher', 'performance-analyst']) {
    const role = registry.roles.find(({ id }) => id === roleId);
    assert.equal(role?.maturity, 'agent-backed', roleId);
    const agent = (await loadYaml(join(root, role.agent_ref))).agent;
    assert.equal(agent.id, roleId);
    role.required_capabilities.forEach((capabilityId) => {
      assert.ok(agent.invokes_skills.includes(capabilityId), `${roleId}: ${capabilityId}`);
    });
  }
});

test('adaptive loops preserve evidence order, assurance separation, and human authority', async () => {
  const registry = await loadYaml(join(intelligenceRoot, 'registry/agency-adaptive-intelligence-registry.yaml'));
  assert.equal(registry.provider_neutral, true);
  assert.deepEqual(registry.loops.map(({ loop_id }) => loop_id), [
    'competitive-intelligence-loop-v1',
    'performance-learning-loop-v1',
  ]);
  for (const loop of registry.loops) {
    assert.equal(loop.status, 'structurally-ready');
    assert.ok(loop.stages.length >= 5);
    assert.ok(loop.assurance_role_refs.length > 0);
    assert.equal(loop.creator_role_refs.some((role) => loop.assurance_role_refs.includes(role)), false);
    assert.ok(loop.human_checkpoint_refs.includes('direction'));
    assert.ok(loop.human_checkpoint_refs.includes('canonical-promotion'));
    assert.ok(loop.binding_requirements.length > 0);
    assert.deepEqual(loop.calibration_requirements, ['golden-task', 'repeated-benchmark-runs', 'human-verdicts', 'approved-calibration']);
  }
});

test('adaptive intelligence contract forbids autonomous learning promotion', async () => {
  const source = (await readFile(join(intelligenceRoot, 'contracts/agency-adaptive-intelligence.contract.md'), 'utf8')).toLowerCase();
  for (const required of ['human-bounded question', 'independent assurance', 'correlation', 'causation', 'canonical promotion']) {
    assert.ok(source.includes(required), required);
  }
  assert.ok(source.includes('no agent may approve'));
});

test('Studio Intelligence manifest exposes adaptive loop authorities', async () => {
  const documents = [];
  yaml.loadAll(await readFile(join(intelligenceRoot, 'MANIFEST.yaml'), 'utf8'), (document) => {
    if (document) documents.push(document);
  });
  const [manifest] = documents;
  assert.ok(manifest.required_references.includes('contracts/agency-adaptive-intelligence.contract.md'));
  assert.ok(manifest.required_references.includes('registry/agency-adaptive-intelligence-registry.yaml'));
  assert.ok(manifest.required_references.includes('contracts/agency-adaptive-binding.contract.md'));
  assert.ok(manifest.required_references.includes('contracts/agency-adaptive-evaluation.contract.md'));
  assert.ok(manifest.required_references.includes('registry/agency-adaptive-evaluation-registry.yaml'));
  assert.ok(manifest.required_references.includes('registry/agency-adaptive-golden-task-registry.yaml'));
});

test('adaptive evaluation profiles and calibration-approved Golden Tasks resolve one-to-one', async () => {
  const loops = await loadYaml(join(intelligenceRoot, 'registry/agency-adaptive-intelligence-registry.yaml'));
  const evaluations = await loadYaml(join(intelligenceRoot, 'registry/agency-adaptive-evaluation-registry.yaml'));
  const golden = await loadYaml(join(intelligenceRoot, 'registry/agency-adaptive-golden-task-registry.yaml'));
  for (const loop of loops.loops) {
    const profile = evaluations.profiles.find(({ loop_id }) => loop_id === loop.loop_id);
    assert.equal(profile?.status, 'calibrated', loop.loop_id);
    assert.equal(profile.benchmark_suite.status, 'calibrated');
    assert.match(profile.benchmark_suite.calibration_record_ref, /^evaluation\/calibration\/records\/calibration-.+-discrimination-001\.yaml$/);
    assert.deepEqual(profile.benchmark_suite.golden_task_refs, loop.golden_task_refs);
    assert.equal(profile.benchmark_suite.minimum_runs_per_task, 3);
    assert.deepEqual(new Set(profile.graders.map(({ type }) => type)), new Set(evaluations.grader_types));
    for (const taskId of loop.golden_task_refs) {
      const task = golden.tasks.find(({ task_id }) => task_id === taskId);
      assert.equal(task?.loop_id, loop.loop_id);
      assert.equal(task.status, 'calibration-approved');
      const fixture = await loadYaml(join(intelligenceRoot, task.case_ref));
      assert.equal(fixture.task_id, taskId);
      assert.equal(fixture.loop_id, loop.loop_id);
      assert.equal(fixture.status, 'calibration-approved');
      assert.deepEqual(fixture.evaluation_dimensions, task.evaluation_dimensions);
      assert.ok(fixture.required_outputs.length > 0);
      assert.ok(fixture.expected_characteristics.length >= 5);
      assert.ok(fixture.known_failure_modes.length >= 5);
      assert.equal(fixture.human_review.reviewed, true);
      assert.match(fixture.human_review.review_record_ref, /decision\.yaml$/);
    }
  }
});
