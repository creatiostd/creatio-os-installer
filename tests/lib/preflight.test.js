// W3 — Preflight tests
// ============================================================================
// W3 changes listIntendedPaths' source-of-truth from the legacy
// 17-row spec to the W3 spec (6 generic roots + 8 domain subroots + 15
// canonical-context files). The collision engine itself is unchanged.
// Note: client-identity.json is NOT in the preflight scan — it is
// drift-checked at write time by writeClientIdentity.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  CREATIO_INSTANCE_SPEC,
  CANONICAL_CONTEXT_GROUPS,
} from '../../src/lib/instanceSpec.js';
import { listIntendedPaths, listAvailableSkillIds, findCollisions } from '../../src/lib/preflight.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillsSourceDir = join(__dirname, '..', '..', 'resources', 'skills');

const noSkills = { claude: [], opensquad: [] };

const operationalWorkspaceDirs = [
  'brand',
  'strategy',
  'creative-direction',
  'brand-system',
  'design-system',
  'marketing',
  'communication',
  'social-media',
  'channels',
  'campaigns',
  'projects',
  'web',
  'editorial',
  'presentations',
  'references',
  'moodboards',
  'assets',
  'deliverables',
  'analytics',
  'memory',
  'knowledge',
  'standards',
  'workflows',
  'templates',
];

const physicalOperationalWorkspaceDirs = new Set([
  'channels',
  'campaigns',
  'projects',
  'references',
  'moodboards',
  'assets',
]);

test('listIntendedPaths protects the operational workspace scaffold from collisions', () => {
  const paths = listIntendedPaths(noSkills);
  const byPath = new Map(paths.map((p) => [p.path, p.kind]));

  assert.equal(byPath.get('workspace'), 'workspace-root');
  assert.equal(byPath.get(join('workspace', 'README.md')), 'file');
  for (const dir of operationalWorkspaceDirs) {
    assert.equal(
      byPath.get(join('workspace', dir)),
      physicalOperationalWorkspaceDirs.has(dir) ? 'workspace-link' : 'workspace-projection',
      `workspace/${dir}/ should be intended`,
    );
  }
  assert.equal(byPath.has('agency-status'), false, 'Agency Status remains a view, not a directory');
  assert.equal(byPath.has(join('workspace', 'agency-status')), false, 'Agency Status remains virtual');
});

test('findCollisions rejects a pre-existing operational workspace root even when it is a directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await mkdir(join(dir, 'workspace', 'strategy'), { recursive: true });
  await writeFile(join(dir, 'workspace', 'strategy', 'foreign.md'), 'uncontrolled\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(collisions.includes('workspace'));
});

test('findCollisions rejects a dangling workspace symlink as a pre-existing root', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await symlink('missing-workspace-target', join(dir, 'workspace'));

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(collisions.includes('workspace'));
});

test('listIntendedPaths covers every root, subdir and canonical-context file in the W3 spec', () => {
  const paths = listIntendedPaths(noSkills);
  const byPath = new Map(paths.map((p) => [p.path, p.kind]));

  for (const entry of CREATIO_INSTANCE_SPEC) {
    if (entry.kind === 'canonical-context') {
      // canonical-context is only covered by preflight as its dir + the
      // 15 templated files; the spec itself is the source-of-truth.
      assert.equal(byPath.get(entry.dir), 'dir', `${entry.dir} should be an intended dir`);
      for (const { group, files } of CANONICAL_CONTEXT_GROUPS) {
        for (const file of files) {
          const p = join(entry.dir, group, file);
          assert.equal(byPath.get(p), 'file', `${p} should be an intended file`);
        }
      }
      continue;
    }
    if (entry.kind === 'managed') {
      // managed/ is registered as a vendored-tree root (skill-root kind)
      // by preflight, since the W2 managed install installs a whole
      // vendored tree. Its subdirs are also skill-root entries.
      assert.equal(byPath.get(entry.dir), 'skill-root', `${entry.dir} should be a managed vendored root`);
      for (const sub of entry.subdirs ?? []) {
        const subPath = join(entry.dir, sub);
        // subdirs are either skill-root (when vendored) or file (when
        // a single managed file like the install record).
        assert.ok(
          byPath.has(subPath),
          `${subPath} should be present as either skill-root or file`
        );
      }
      continue;
    }
    // 'empty' / 'domain' rows: simple dir + listed subdirs.
    assert.equal(byPath.get(entry.dir), 'dir', `${entry.dir} should be an intended dir`);
    for (const sub of entry.subdirs ?? []) {
      assert.equal(byPath.get(join(entry.dir, sub)), 'dir');
    }
  }

  // W3 has 6 generic structural roots. Five of them (domain, records,
  // intake, derived, runtime) are 'dir' kind; managed/ is a vendored
  // root and is 'skill-root' kind. Both count as "covered."
  const canonicalTopLevelRoots = ['managed', 'domain', 'records', 'intake', 'derived', 'runtime'];
  const topLevelCovered = paths.filter(
    (p) => canonicalTopLevelRoots.includes(p.path) && (p.kind === 'dir' || p.kind === 'skill-root')
  );
  assert.equal(topLevelCovered.length, 6, 'all 6 generic structural roots are covered');
});

test('listIntendedPaths does NOT include client-identity.json (drift-checked at write time)', () => {
  const paths = listIntendedPaths(noSkills);
  const byPath = new Map(paths.map((p) => [p.path, p.kind]));
  assert.equal(byPath.get('client-identity.json'), undefined,
    'client-identity.json is drift-checked at write time, not gated by preflight');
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

test('findCollisions reports a pre-existing canonical-context file that would be overwritten', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await mkdir(join(dir, 'domain', 'canonical-context', 'brand'), { recursive: true });
  await writeFile(
    join(dir, 'domain', 'canonical-context', 'brand', 'context.md'),
    'conteudo do cliente\n',
    'utf-8'
  );

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(
    collisions.includes(join('domain', 'canonical-context', 'brand', 'context.md')),
    `expected collision on domain/canonical-context/brand/context.md; got: ${collisions.join(', ')}`
  );
});

test('findCollisions does NOT report a pre-existing client-identity.json (drift-checked at write time)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await writeFile(join(dir, 'client-identity.json'), '{ "schemaVersion": 1 }\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(
    !collisions.includes('client-identity.json'),
    `client-identity.json should not be a preflight collision (drift-checked at write time); got: ${collisions.join(', ')}`
  );
});

test('findCollisions ignores a pre-existing directory and unrelated content inside it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await mkdir(join(dir, 'domain'), { recursive: true });
  await writeFile(join(dir, 'domain', 'notes.txt'), 'anotacoes\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.deepEqual(collisions, [], 'an existing dir with unrelated content must not block install');
});

test('findCollisions reports a file sitting where a directory is needed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-preflight-'));
  await writeFile(join(dir, 'domain'), 'sou um arquivo, nao uma pasta\n', 'utf-8');

  const collisions = await findCollisions(dir, listIntendedPaths(noSkills));
  assert.ok(collisions.includes('domain'));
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
