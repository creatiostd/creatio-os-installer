import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  installManagedResources,
  listManagedResourceRootPaths,
  listManagedResourceRequiredPaths,
  listManagedResourceForbiddenPaths,
  readCreatioCoreVersion,
} from '../../src/lib/managedResources.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const resourcesDir = join(__dirname, '..', '..', 'resources');

async function walkFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkFiles(full)));
    else out.push(full);
  }
  return out;
}

test('listManagedResourceRootPaths names the installed kernel and squad roots', () => {
  assert.deepEqual(listManagedResourceRootPaths(), ['_creatio-core', join('squads', 'monthly-content-planning')]);
});

test('installManagedResources copies the vendored Core kernel and squad source into a fresh directory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  await installManagedResources(dir, resourcesDir);

  for (const requiredPath of listManagedResourceRequiredPaths()) {
    await stat(join(dir, requiredPath));
  }
});

test('installManagedResources never installs runtime artifacts (instance.yaml, _build)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  await installManagedResources(dir, resourcesDir);

  for (const forbiddenPath of listManagedResourceForbiddenPaths()) {
    await assert.rejects(stat(join(dir, forbiddenPath)));
  }
});

test('installManagedResources installs no __pycache__, .pyc, or .bak files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  await installManagedResources(dir, resourcesDir);

  const files = await walkFiles(join(dir, '_creatio-core'));
  for (const f of files) {
    assert.doesNotMatch(f, /__pycache__/);
    assert.doesNotMatch(f, /\.pyc$/);
    assert.doesNotMatch(f, /\.bak$/);
  }
});

test('installManagedResources is idempotent: re-running against identical bytes does not throw', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  await installManagedResources(dir, resourcesDir);
  await installManagedResources(dir, resourcesDir); // resume-style re-run
  await stat(join(dir, '_creatio-core', 'MANIFEST.yaml'));
});

test('installManagedResources refuses to silently overwrite a managed file that has drifted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  await mkdir(join(dir, '_creatio-core'), { recursive: true });
  await writeFile(join(dir, '_creatio-core', 'MANIFEST.yaml'), 'edited by hand\n', 'utf-8');

  await assert.rejects(
    () => installManagedResources(dir, resourcesDir),
    (err) => {
      assert.equal(err.code, 'CREATIO_OS_MANAGED_RESOURCE_DRIFT');
      return true;
    }
  );
});

test('readCreatioCoreVersion reads the bundle version from the installed MANIFEST.yaml', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  await installManagedResources(dir, resourcesDir);

  const version = await readCreatioCoreVersion(dir);
  assert.equal(version, '0.1.0-experimental');
});

test('readCreatioCoreVersion returns an empty string when the kernel is not installed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-managed-'));
  const version = await readCreatioCoreVersion(dir);
  assert.equal(version, '');
});

const FIXTURE_STRINGS = [
  'Test Client E2E',
  'human-e2e-test',
  '91b9fb47-695b-40ba-b731-605338db10d6',
  'objective-qualified-organic-demos',
  'pillar-source-of-truth',
  'pillar-rastreabilidade',
  'pillar-versionamento',
  'tema-1-quando-duas-referencias-concorrem',
  'asset::period::2026-09::channel-instagram-feed::01::duas-referencias::01',
];

test('zero fixture-identity leakage across the vendored Core kernel and squad source', async () => {
  const files = [
    ...(await walkFiles(join(resourcesDir, 'creatio-core'))),
    ...(await walkFiles(join(resourcesDir, 'squads', 'monthly-content-planning'))),
  ];
  assert.ok(files.length > 0, 'sanity: managed resources must actually be vendored in this repo');

  for (const file of files) {
    const content = await readFile(file, 'utf-8');
    for (const fixture of FIXTURE_STRINGS) {
      assert.ok(!content.includes(fixture), `${file} must not contain fixture string "${fixture}"`);
    }
  }
});
