import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSkillVersion, copySkillGroup, installSkills } from '../../src/lib/skills.js';

test('parseSkillVersion reads the version field from front-matter', () => {
  const content = '---\nname: foo\nversion: 2.3.4\n---\n\n# Foo\n';
  assert.equal(parseSkillVersion(content), '2.3.4');
});

test('parseSkillVersion returns null when there is no version field', () => {
  const content = '---\nname: foo\n---\n\n# Foo\n';
  assert.equal(parseSkillVersion(content), null);
});

test('copySkillGroup returns {} for a source directory that does not exist', async () => {
  const dest = await mkdtemp(join(tmpdir(), 'creatio-os-dest-'));
  const result = await copySkillGroup(join(dest, 'does-not-exist'), dest);
  assert.deepEqual(result, {});
});

test('installSkills copies claude skills to .claude/skills and opensquad skills to skills/', async () => {
  const src = await mkdtemp(join(tmpdir(), 'creatio-os-src-'));
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-target-'));

  await mkdir(join(src, 'claude', 'fake-skill'), { recursive: true });
  await writeFile(join(src, 'claude', 'fake-skill', 'SKILL.md'), '---\nname: fake-skill\nversion: 2.3.4\n---\n\n# Fake\n');
  await mkdir(join(src, 'opensquad'), { recursive: true });

  const result = await installSkills(target, src);

  assert.deepEqual(result, { claude: { 'fake-skill': '2.3.4' }, opensquad: {} });
  const copied = await readFile(join(target, '.claude', 'skills', 'fake-skill', 'SKILL.md'), 'utf-8');
  assert.match(copied, /version: 2\.3\.4/);
  await assert.rejects(access(join(target, 'skills')));
});
