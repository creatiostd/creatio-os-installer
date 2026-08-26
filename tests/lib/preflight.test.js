import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from '../../src/lib/creativeMarketingOsSpec.js';
import { listIntendedPaths, listAvailableSkillIds, findCollisions } from '../../src/lib/preflight.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillsSourceDir = join(__dirname, '..', '..', 'resources', 'skills');

const noSkills = { claude: [], opensquad: [] };

test('listIntendedPaths covers every top-level dir, subdir and file in the spec', () => {
  const paths = listIntendedPaths(noSkills);
  const byPath = new Map(paths.map((p) => [p.path, p.kind]));

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    assert.equal(byPath.get(entry.dir), 'dir', `${entry.dir} should be an intended dir`);
    for (const sub of entry.subdirs ?? []) {
      assert.equal(byPath.get(join(entry.dir, sub)), 'dir');
    }
    for (const file of entry.files ?? []) {
      const name = typeof file === 'string' ? file : file.name;
      assert.equal(byPath.get(join(entry.dir, name)), 'file');
    }
  }

  const topLevelDirs = paths.filter((p) => p.kind === 'dir' && !p.path.includes('/'));
  assert.equal(topLevelDirs.length, 17, 'all 17 top-level folders are covered');
});

test('listIntendedPaths adds a skill-root entry for each skill id passed in', () => {
  const paths = listIntendedPaths({ claude: ['creatio-studio'], opensquad: ['squad-a'] });
  const byPath = new Map(paths.map((p) => [p.path, p.kind]));

  assert.equal(byPath.get(join('.claude', 'skills', 'creatio-studio')), 'skill-root');
  assert.equal(byPath.get(join('skills', 'squad-a')), 'skill-root');
});

test('listAvailableSkillIds reads real skill ids from the installer resources tree', async () => {
  const ids = await listAvailableSkillIds(skillsSourceDir);
  assert.ok(ids.claude.includes('creatio-studio'));
  assert.ok(Array.isArray(ids.opensquad));
});

test('listAvailableSkillIds returns empty groups when the source dir does not exist', async () => {
  const ids = await listAvailableSkillIds(join(tmpdir(), 'creatio-os-nonexistent-skills-source'));
  assert.deepEqual(ids, { claude: [], opensquad: [] });
});

test('findCollisions returns [] for an empty target directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.deepEqual(collisions, []);
});

test('findCollisions reports a pre-existing file that would be overwritten', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await mkdir(join(dir, 'brand'), { recursive: true });
  await writeFile(join(dir, 'brand', 'context.md'), 'conteudo do cliente\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(collisions.includes(join('brand', 'context.md')));
});

test('findCollisions ignores a pre-existing directory and unrelated content inside it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await mkdir(join(dir, 'brand'), { recursive: true });
  await writeFile(join(dir, 'brand', 'notes.txt'), 'anotacoes\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.deepEqual(collisions, [], 'an existing dir with unrelated content must not block install');
});

test('findCollisions reports a file sitting where a directory is needed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await writeFile(join(dir, 'brand'), 'sou um arquivo, nao uma pasta\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(collisions.includes('brand'));
});

test('findCollisions reports any pre-existing skill root, even a directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });

  const collisions = await findCollisions(dir, listIntendedPaths({ claude: ['creatio-studio'], opensquad: [] }));
  assert.ok(collisions.includes(join('.claude', 'skills', 'creatio-studio')));
});

test('findCollisions never reports unrelated pre-existing top-level content', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await writeFile(join(dir, 'README-mine.txt'), 'meu arquivo\n', 'utf-8');
  await mkdir(join(dir, 'minha-pasta'), { recursive: true });
  await writeFile(join(dir, 'minha-pasta', 'algo.md'), 'algo\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths({ claude: ['creatio-studio'], opensquad: [] }));
  assert.deepEqual(collisions, []);
});
