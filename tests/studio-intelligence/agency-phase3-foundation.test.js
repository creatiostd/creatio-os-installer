import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');

const foundations = [
  { capability: 'evidence-research', agents: ['engagement-lead'] },
  { capability: 'insight-development', agents: ['insight-strategist', 'campaign-concept-creator'] },
  { capability: 'campaign-concept-development', agents: ['campaign-concept-creator'] },
  { capability: 'digital-experience-design', agents: ['digital-experience-designer'] },
];

function frontmatter(source) {
  const match = source.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(match, 'SKILL.md must have YAML frontmatter');
  return yaml.load(match[1]);
}

test('Phase 3 skills bind directory identity, capability, agents, standards, and source', async () => {
  for (const foundation of foundations) {
    const source = await readFile(join(root, 'studio', 'skills', foundation.capability, 'SKILL.md'), 'utf8');
    const metadata = frontmatter(source);
    assert.equal(metadata.id, foundation.capability);
    assert.equal(metadata.realizes_capability, foundation.capability);
    foundation.agents.forEach((agentId) => assert.ok(metadata.applies_to_agents.includes(agentId), `${foundation.capability}: ${agentId}`));
    assert.deepEqual(metadata.enforced_by_standards, ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always']);
    assert.equal(metadata.source, `studio:skills/${foundation.capability}`);
    assert.ok(source.includes('## Limites'));
  }
});

test('Phase 3 role agents invoke every capability assigned to them', async () => {
  const roles = yaml.load(await readFile(join(root, 'studio/studio-intelligence/registry/agency-role-registry.yaml'), 'utf8'));
  const phase3RoleIds = new Set([
    'engagement-lead',
    'insight-strategist',
    'campaign-concept-creator',
    'strategic-critic',
    'creative-critic',
    'digital-experience-designer',
  ]);
  for (const role of roles.roles.filter(({ id }) => phase3RoleIds.has(id))) {
    assert.equal(role.maturity, 'agent-backed');
    const definition = yaml.load(await readFile(join(root, role.agent_ref), 'utf8')).agent;
    assert.equal(definition.id, role.id);
    role.required_capabilities.forEach((capability) => {
      assert.ok(definition.invokes_skills.includes(capability), `${role.id}: missing ${capability}`);
    });
    assert.deepEqual(definition.satisfies_standards, ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always']);
  }
});

test('Phase 3 Golden Task decisions and promotions preserve request fingerprints', async () => {
  for (const service of ['campaign-development', 'digital-experience']) {
    const recordRoot = join(root, 'studio/studio-intelligence/evaluation/human-review/records', `review-${service}-001`);
    const request = yaml.load(await readFile(join(recordRoot, 'request.yaml'), 'utf8'));
    const decision = yaml.load(await readFile(join(recordRoot, 'decision.yaml'), 'utf8'));
    const promotion = yaml.load(await readFile(join(recordRoot, 'promotion.yaml'), 'utf8'));
    assert.equal(request.task_fingerprint, decision.task_fingerprint);
    assert.equal(request.task_fingerprint, promotion.pre_promotion_fingerprint);
    assert.equal(request.status, 'APPROVED');
    assert.equal(request.task_status_at_request, 'drafted');
    assert.equal(decision.verdict, 'APPROVE');
    assert.ok(decision.criteria.every(({ verdict }) => verdict === 'PASS'));
  }
});
