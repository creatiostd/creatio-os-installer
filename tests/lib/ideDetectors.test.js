import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectInstalledIdes, isRequiredIdePresent } from '../../src/lib/ideDetectors.js';

async function writeClaudeCodeSkill(dir, frontMatterName = 'opensquad') {
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(
    join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'),
    `---\nname: ${frontMatterName}\ndescription: teste\n---\n\n# Opensquad\n`,
    'utf-8'
  );
}

async function writeAntigravityRules(dir) {
  await mkdir(join(dir, '.agent', 'rules'), { recursive: true });
  await writeFile(join(dir, '.agent', 'rules', 'opensquad.md'), '# rules\n', 'utf-8');
}

async function writeAntigravityWorkflows(dir) {
  await mkdir(join(dir, '.agent', 'workflows'), { recursive: true });
  await writeFile(join(dir, '.agent', 'workflows', 'opensquad.md'), '# workflows\n', 'utf-8');
}

test('detectInstalledIdes returns nothing for a directory with no IDE artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));

  assert.deepEqual(await detectInstalledIdes(dir), []);
  assert.equal(isRequiredIdePresent([]), false);
});

test('detectInstalledIdes detects claude-code from the opensquad SKILL.md front-matter', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeClaudeCodeSkill(dir);

  const detected = await detectInstalledIdes(dir);
  assert.deepEqual(detected, ['claude-code']);
  assert.equal(isRequiredIdePresent(detected), true);
});

test('detectInstalledIdes ignores a SKILL.md whose front-matter name is not opensquad', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeClaudeCodeSkill(dir, 'something-else');

  const detected = await detectInstalledIdes(dir);
  assert.deepEqual(detected, []);
  assert.equal(isRequiredIdePresent(detected), false);
});

test('detectInstalledIdes detects claude-code from a SKILL.md written with CRLF line endings', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await mkdir(join(dir, '.claude', 'skills', 'opensquad'), { recursive: true });
  await writeFile(
    join(dir, '.claude', 'skills', 'opensquad', 'SKILL.md'),
    '---\r\nname: opensquad\r\ndescription: teste\r\n---\r\n\r\n# Opensquad\r\n',
    'utf-8'
  );

  const detected = await detectInstalledIdes(dir);
  assert.deepEqual(detected, ['claude-code']);
  assert.equal(isRequiredIdePresent(detected), true);
});

test('detectInstalledIdes detects antigravity when both rules and workflows exist', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeAntigravityRules(dir);
  await writeAntigravityWorkflows(dir);

  const detected = await detectInstalledIdes(dir);
  assert.deepEqual(detected, ['antigravity']);
  assert.equal(isRequiredIdePresent(detected), false, 'claude-code is still missing');
});

test('detectInstalledIdes does not detect antigravity from the rules file alone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeAntigravityRules(dir);

  assert.deepEqual(await detectInstalledIdes(dir), []);
});

test('detectInstalledIdes returns claude-code before antigravity when both are present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-ides-'));
  await writeAntigravityRules(dir);
  await writeAntigravityWorkflows(dir);
  await writeClaudeCodeSkill(dir);

  const detected = await detectInstalledIdes(dir);
  assert.deepEqual(detected, ['claude-code', 'antigravity']);
  assert.equal(isRequiredIdePresent(detected), true);
});
