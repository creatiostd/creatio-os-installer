import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readFile, readlink, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const expectedIds = [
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

async function createPhysicalCanonicalBackings(dir, surfaces) {
  for (const entry of surfaces) {
    if (entry.materialization === 'physical') {
      await mkdir(join(dir, entry.canonicalBackings[0]), { recursive: true });
    }
  }
}

test('operational workspace spec declares the approved surfaces without creating authority', async () => {
  let mod;
  await assert.doesNotReject(async () => {
    mod = await import('../../src/lib/operationalWorkspaceSpec.js');
  });

  assert.equal(mod.OPERATIONAL_WORKSPACE_ROOT, 'workspace');
  assert.deepEqual(mod.OPERATIONAL_WORKSPACE_SURFACES.map((entry) => entry.id), expectedIds);
  assert.deepEqual(mod.OPERATIONAL_WORKSPACE_MATERIALIZATION_TYPES, [
    'physical',
    'index',
    'generated',
    'virtual',
  ]);

  for (const entry of mod.OPERATIONAL_WORKSPACE_SURFACES) {
    assert.ok(mod.OPERATIONAL_WORKSPACE_MATERIALIZATION_TYPES.includes(entry.materialization));
    assert.ok(Array.isArray(entry.canonicalBackings) && entry.canonicalBackings.length > 0);
    assert.equal(entry.authoritative, false, `${entry.id} must remain non-authoritative`);
    assert.ok(!entry.canonicalBackings.some((path) => path.startsWith('workspace/')));
    assert.ok(!entry.canonicalBackings.some((path) => path.startsWith('runtime/')));
  }

  assert.equal(mod.AGENCY_STATUS_SURFACE.materialization, 'virtual');
  assert.equal(mod.AGENCY_STATUS_SURFACE.directory, null);
  assert.equal(mod.AGENCY_STATUS_SURFACE.authoritative, false);
});

test('workspace distinctions preserve the approved operational architecture', async () => {
  const { OPERATIONAL_WORKSPACE_SURFACES } = await import('../../src/lib/operationalWorkspaceSpec.js');
  const byId = new Map(OPERATIONAL_WORKSPACE_SURFACES.map((entry) => [entry.id, entry]));

  assert.notDeepEqual(byId.get('brand-system').canonicalBackings, byId.get('design-system').canonicalBackings);
  assert.notDeepEqual(byId.get('references').canonicalBackings, byId.get('moodboards').canonicalBackings);
  assert.ok(byId.get('campaigns').canonicalBackings.includes('domain/campaigns'));
  assert.ok(byId.get('projects').canonicalBackings.includes('domain/projects'));
  assert.ok(byId.get('campaigns').canonicalBackings.includes('domain/works'));
  assert.ok(byId.get('projects').canonicalBackings.includes('domain/works'));
  assert.ok(byId.get('analytics').canonicalBackings.includes('derived'));
  assert.ok(byId.get('memory').canonicalBackings.includes('domain/memory'));
  assert.ok(!byId.get('knowledge').canonicalBackings.includes('domain/memory'));
});

test('scaffoldOperationalWorkspace materializes all approved folders plus a non-authoritative index', async () => {
  const {
    OPERATIONAL_WORKSPACE_SURFACES,
    scaffoldOperationalWorkspace,
  } = await import('../../src/lib/operationalWorkspaceSpec.js');
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-workspace-'));

  assert.equal(typeof scaffoldOperationalWorkspace, 'function');
  await createPhysicalCanonicalBackings(dir, OPERATIONAL_WORKSPACE_SURFACES);
  await scaffoldOperationalWorkspace(dir);

  assert.ok((await stat(join(dir, 'workspace'))).isDirectory());
  for (const entry of OPERATIONAL_WORKSPACE_SURFACES) {
    const surfacePath = join(dir, entry.directory);
    if (entry.materialization === 'physical') {
      assert.ok((await lstat(surfacePath)).isSymbolicLink(), `${entry.directory} must be a canonical write-through link`);
      assert.equal(await readlink(surfacePath), join('..', entry.canonicalBackings[0]));
    } else {
      assert.ok((await stat(surfacePath)).isDirectory(), `${entry.directory}/ must exist`);
      const surfaceIndex = await readFile(join(surfacePath, 'README.md'), 'utf-8');
      assert.match(surfaceIndex, /non-authoritative/i);
      for (const backing of entry.canonicalBackings) assert.match(surfaceIndex, new RegExp(backing.replaceAll('/', '\\/')));
    }
  }

  const index = await readFile(join(dir, 'workspace', 'README.md'), 'utf-8');
  assert.match(index, /one writable authority/i);
  assert.match(index, /Agency Status/i);
  assert.match(index, /domain\/canonical-context\/brand/);
  assert.match(index, /records\/deliverables/);
  assert.match(index, /Comece aqui/);
  assert.match(index, /creatio-os doctor/);
  assert.match(index, /domain\/canonical-context\/brand\/context\.md/);
});

test('workspace index is idempotent and fails closed on drift', async () => {
  const { OPERATIONAL_WORKSPACE_SURFACES, scaffoldOperationalWorkspace } = await import('../../src/lib/operationalWorkspaceSpec.js');
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-workspace-'));

  await createPhysicalCanonicalBackings(dir, OPERATIONAL_WORKSPACE_SURFACES);
  await scaffoldOperationalWorkspace(dir);
  await scaffoldOperationalWorkspace(dir);

  await writeFile(join(dir, 'workspace', 'README.md'), 'tampered\n', 'utf-8');
  await assert.rejects(
    scaffoldOperationalWorkspace(dir),
    (error) => error?.code === 'CREATIO_OS_WORKSPACE_INDEX_DRIFT'
  );
});

test('workspace projections fail closed when independent content appears', async () => {
  const { OPERATIONAL_WORKSPACE_SURFACES, scaffoldOperationalWorkspace } = await import('../../src/lib/operationalWorkspaceSpec.js');
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-workspace-'));

  await createPhysicalCanonicalBackings(dir, OPERATIONAL_WORKSPACE_SURFACES);
  await scaffoldOperationalWorkspace(dir);
  await writeFile(join(dir, 'workspace', 'strategy', 'independent-truth.md'), 'should not live here\n', 'utf-8');

  await assert.rejects(
    scaffoldOperationalWorkspace(dir),
    (error) => error?.code === 'CREATIO_OS_WORKSPACE_PROJECTION_DRIFT'
  );
});

test('workspace physical surfaces fail closed when their canonical link target drifts', async () => {
  const { OPERATIONAL_WORKSPACE_SURFACES, scaffoldOperationalWorkspace } = await import('../../src/lib/operationalWorkspaceSpec.js');
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-workspace-'));

  await createPhysicalCanonicalBackings(dir, OPERATIONAL_WORKSPACE_SURFACES);
  await scaffoldOperationalWorkspace(dir);
  await rm(join(dir, 'workspace', 'channels'), { recursive: true, force: true });
  await symlink('../domain/assets', join(dir, 'workspace', 'channels'));

  await assert.rejects(
    scaffoldOperationalWorkspace(dir),
    (error) => error?.code === 'CREATIO_OS_WORKSPACE_PROJECTION_DRIFT'
  );
});

test('workspace projections fail closed with the governed drift code when a surface has the wrong type', async () => {
  const { OPERATIONAL_WORKSPACE_SURFACES, scaffoldOperationalWorkspace } = await import('../../src/lib/operationalWorkspaceSpec.js');
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-workspace-'));
  await createPhysicalCanonicalBackings(dir, OPERATIONAL_WORKSPACE_SURFACES);
  await mkdir(join(dir, 'workspace'), { recursive: true });
  await writeFile(join(dir, 'workspace', 'strategy'), 'not a directory\n', 'utf-8');

  await assert.rejects(
    scaffoldOperationalWorkspace(dir),
    (error) => error?.code === 'CREATIO_OS_WORKSPACE_PROJECTION_DRIFT'
  );
});
