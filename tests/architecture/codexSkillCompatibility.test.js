import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import yaml from 'js-yaml';

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

const expectedSkills = [
  'dispatching-parallel-agents',
  'executing-plans',
  'find-skills',
  'finishing-a-development-branch',
  'grill-me',
  'handoff',
  'receiving-code-review',
  'requesting-code-review',
  'subagent-driven-development',
  'systematic-debugging',
  'tdd',
  'using-git-worktrees',
  'verification-before-completion',
  'web-design-guidelines',
  'writing-plans',
].sort();

test('Codex skill compatibility preserves repository authority and avoids global activation', async () => {
  const manifest = yaml.load(await read('docs/architecture/creatio-codex-skill-compatibility-v1.yaml'));

  assert.equal(manifest.compatibility_id, 'creatio-codex-skill-compatibility-v1');
  assert.equal(manifest.scope.applies_to_repository_only, true);
  assert.equal(manifest.scope.global_activation_allowed, false);
  assert.equal(manifest.authority.skills_are_authority, false);
  assert.deepEqual(Object.keys(manifest.skill_policies).sort(), expectedSkills);
  assert.equal(manifest.skill_policies.handoff.adapter.destination, 'docs/architecture/handoffs/');
  assert.equal(manifest.skill_policies.handoff.adapter['temporary-os-directory_allowed'], false);
});

test('broken skill dependencies resolve explicitly without conflating the two TDD skills', async () => {
  const manifest = yaml.load(await read('docs/architecture/creatio-codex-skill-compatibility-v1.yaml'));
  const exact = manifest.dependency_resolution.exact;
  const deps = manifest.dependency_resolution.dependencies;

  assert.equal(manifest.dependency_resolution.silent_aliasing_allowed, false);
  assert.equal(exact['superpowers:test-driven-development'], 'test-driven-development');
  assert.notEqual(exact['superpowers:test-driven-development'], 'tdd');
  assert.equal(exact['superpowers:using-superpowers'], 'using-superpowers');
  assert.equal(deps['test-driven-development'].kind, 'canonical-superpowers');
  assert.equal(deps['using-superpowers'].kind, 'canonical-superpowers');
  assert.equal(deps['codebase-design'].kind, 'creatio-compatibility-shim');
  assert.equal(deps['code-review'].kind, 'creatio-compatibility-shim');
  assert.equal(deps.grilling.kind, 'creatio-compatibility-shim');
});

test('compatibility shims expose the exact missing dependency names', async () => {
  const [design, review, grilling] = await Promise.all([
    read('resources/codex-skill-compatibility/codebase-design/SKILL.md'),
    read('resources/codex-skill-compatibility/code-review/SKILL.md'),
    read('resources/codex-skill-compatibility/grilling/SKILL.md'),
  ]);

  assert.match(design, /^---\n[\s\S]*?^name:\s*codebase-design$/m);
  assert.match(review, /^---\n[\s\S]*?^name:\s*code-review$/m);
  assert.match(grilling, /^---\n[\s\S]*?^name:\s*grilling$/m);
});

test('AGENTS adapter requires the compatibility manifest before skill invocation', async () => {
  const agents = await read('AGENTS.md');

  assert.match(agents, /creatio-codex-skill-compatibility-v1\.yaml/);
  assert.match(agents, /superpowers:test-driven-development/);
  assert.match(agents, /must never be silently replaced by\s+the separate `tdd` skill/);
});
