import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  installManagedTree,
  assertNoManagedProductOnDisk,
  assertNoLegacyCreatioCoreOnDisk,
  assertNoManagedProductSubdir,
  assertNoManagedInstanceJsonOnDisk,
  listManagedRequiredPaths,
  listManagedForbiddenPaths,
  listManagedSemanticSubdirs,
  listManagedTransitionalBundlePath,
  TRANSITIONAL_BUNDLE_REQUIRED_FILES,
  TRANSITIONAL_BUNDLE_FORBIDDEN_PATHS,
} from '../../src/lib/managedTree.js';
import {
  MANAGED_SUBDIRS,
  TRANSITIONAL_BUNDLE_ID,
  TRANSITIONAL_BUNDLE_RECORD_FILENAME,
} from '../../src/lib/instanceMetadata.js';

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

test('assertNoManagedProductSubdir hard-guarantees no managed/product/ is ever declared', () => {
  // The check is structural: if MANAGED_SUBDIRS ever contains 'product',
  // this throws. Today it doesn't, so the function is a no-op.
  assertNoManagedProductSubdir();
});

test('installManagedTree creates exactly the W2 declared semantic subdirs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  for (const sub of MANAGED_SUBDIRS) {
    const marker = join(dir, 'managed', sub, '.creatio-managed');
    const st = await stat(marker);
    assert.ok(st.isFile(), `marker must exist at ${marker}`);
    const parsed = JSON.parse(await readFile(marker, 'utf-8'));
    assert.equal(parsed.domain, sub);
    assert.equal(parsed.schemaVersion, 1);
  }
});

test('installManagedTree stages the transitional bundle under managed/creatio-bundle/ (not managed/core/)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  const report = await installManagedTree(dir, resourcesDir);

  // Bundle is at managed/creatio-bundle/, NOT managed/core/.
  await stat(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml'));
  await stat(join(dir, 'managed', 'creatio-bundle', 'resolver', 'resolve.py'));

  // managed/core/ is empty of vendored content (only the marker).
  const coreEntries = await readdir(join(dir, 'managed', 'core'));
  assert.deepEqual(coreEntries, ['.creatio-managed']);

  // Report structure.
  assert.equal(report.managedDir, 'managed');
  assert.deepEqual(report.subdirsDeclared, MANAGED_SUBDIRS);
  assert.equal(report.transitionalBundle.targetPath, join('managed', 'creatio-bundle'));
  assert.equal(report.transitionalBundle.packageId, 'creatio-core-legacy-mixed-bundle');
});

test('installManagedTree never creates _creatio-core/ on a fresh install', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  await assertNoLegacyCreatioCoreOnDisk(dir);
  await assert.rejects(stat(join(dir, '_creatio-core')));
});

test('installManagedTree never creates managed/product/', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  await assertNoManagedProductOnDisk(dir);
  await assert.rejects(stat(join(dir, 'managed', 'product')));
});

test('installManagedTree is idempotent: re-running produces identical bytes (except updatedAt on install record)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);
  const first = await walkFiles(join(dir, 'managed'));
  const firstSnapshot = {};
  for (const f of first) {
    firstSnapshot[f] = await readFile(f);
  }

  await installManagedTree(dir, resourcesDir);
  const second = await walkFiles(join(dir, 'managed'));
  const secondSnapshot = {};
  for (const f of second) {
    secondSnapshot[f] = await readFile(f);
  }

  assert.deepEqual(Object.keys(firstSnapshot).sort(), Object.keys(secondSnapshot).sort());
  for (const f of Object.keys(firstSnapshot)) {
    // W2 CORRECTIVE: the install record (managed/manifests/<id>.json)
    // re-stamps updatedAt on idempotent reruns, so its bytes will
    // differ. The semantic content (installedAt, integrity, package,
    // classification) is preserved — see [H] for that check. Every
    // other vendored byte is identical byte-for-byte.
    if (f.endsWith(TRANSITIONAL_BUNDLE_RECORD_FILENAME)) continue;
    assert.ok(firstSnapshot[f].equals(secondSnapshot[f]), `${f} bytes must be identical after re-run`);
  }
});

test('installManagedTree refuses to silently overwrite a drifted transitional bundle file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);
  await writeFile(join(dir, 'managed', 'creatio-bundle', 'MANIFEST.yaml'), 'edited by hand\n', 'utf-8');

  await assert.rejects(
    () => installManagedTree(dir, resourcesDir),
    (err) => {
      assert.equal(err.code, 'CREATIO_OS_MANAGED_RESOURCE_DRIFT');
      return true;
    }
  );
});

test('installManagedTree refuses to silently overwrite a drifted managed marker', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);
  await writeFile(join(dir, 'managed', 'core', '.creatio-managed'), '{"schemaVersion":99,"domain":"core"}\n', 'utf-8');

  await assert.rejects(
    () => installManagedTree(dir, resourcesDir),
    (err) => {
      assert.equal(err.code, 'CREATIO_OS_MANAGED_RESOURCE_DRIFT');
      return true;
    }
  );
});

test('installManagedTree never installs runtime artifacts inside the transitional bundle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  for (const forbidden of TRANSITIONAL_BUNDLE_FORBIDDEN_PATHS) {
    await assert.rejects(stat(join(dir, 'managed', 'creatio-bundle', forbidden)));
  }
});

test('installManagedTree never copies __pycache__, .pyc, or .bak files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  const files = await walkFiles(join(dir, 'managed', 'creatio-bundle'));
  for (const f of files) {
    assert.doesNotMatch(f, /__pycache__/);
    assert.doesNotMatch(f, /\.pyc$/);
    assert.doesNotMatch(f, /\.bak$/);
  }
});

test('installManagedTree does not create symlinks anywhere under managed/', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  // Walk and ensure no entry is a symlink. withFileTypes returns isSymbolicLink()
  // separately from isDirectory()/isFile().
  async function assertNoSymlinksUnder(p) {
    for (const entry of await readdir(p, { withFileTypes: true })) {
      assert.equal(entry.isSymbolicLink(), false, `${join(p, entry.name)} must not be a symlink`);
      if (entry.isDirectory()) {
        await assertNoSymlinksUnder(join(p, entry.name));
      }
    }
  }
  await assertNoSymlinksUnder(join(dir, 'managed'));
});

test('listManagedRequiredPaths covers all semantic subdir markers + transitional bundle required files', () => {
  const paths = listManagedRequiredPaths();
  for (const sub of MANAGED_SUBDIRS) {
    assert.ok(paths.includes(join('managed', sub, '.creatio-managed')), `must include marker for ${sub}`);
  }
  for (const f of TRANSITIONAL_BUNDLE_REQUIRED_FILES) {
    assert.ok(paths.includes(join('managed', 'creatio-bundle', f)), `must include required bundle file ${f}`);
  }
});

test('listManagedForbiddenPaths covers transitional bundle forbidden artifacts', () => {
  const paths = listManagedForbiddenPaths();
  for (const f of TRANSITIONAL_BUNDLE_FORBIDDEN_PATHS) {
    assert.ok(paths.includes(join('managed', 'creatio-bundle', f)), `must forbid ${f}`);
  }
});

test('listManagedSemanticSubdirs returns the closed list of W2 declared subdirs', () => {
  assert.deepEqual(listManagedSemanticSubdirs(), [
    'managed/core',
    'managed/studio',
    'managed/verticals',
    'managed/adapters',
    'managed/manifests',
  ]);
});

test('listManagedTransitionalBundlePath returns managed/creatio-bundle', () => {
  assert.equal(listManagedTransitionalBundlePath(), 'managed/creatio-bundle');
});

test('assertNoLegacyCreatioCoreOnDisk is a no-op when _creatio-core/ does not exist', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);
  // Should not throw.
  await assertNoLegacyCreatioCoreOnDisk(dir);
});

test('assertNoLegacyCreatioCoreOnDisk hard-fails if _creatio-core/ ever appears on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await mkdir(join(dir, '_creatio-core'), { recursive: true });
  await assert.rejects(
    () => assertNoLegacyCreatioCoreOnDisk(dir),
    /INVARIANT VIOLATION/
  );
});

test('assertNoManagedProductOnDisk hard-fails if managed/product/ ever appears on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await mkdir(join(dir, 'managed', 'product'), { recursive: true });
  await assert.rejects(
    () => assertNoManagedProductOnDisk(dir),
    /INVARIANT VIOLATION/
  );
});

// =============================================================================
// W2 CORRECTIVE — Real Install Record (managed/manifests/) and path invariants
// =============================================================================

// A) The real install record exists at managed/manifests/<id>.json after a
//    fresh install. Empty manifests/ is no longer acceptable.
test('[A] installManagedTree writes the real transitional install record to managed/manifests/', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  const report = await installManagedTree(dir, resourcesDir);

  const recordPath = join(dir, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME);
  const st = await stat(recordPath);
  assert.ok(st.isFile(), `install record must exist at ${recordPath}`);

  const parsed = JSON.parse(await readFile(recordPath, 'utf-8'));
  assert.equal(parsed.package, TRANSITIONAL_BUNDLE_ID);
  // W2 FINAL: domain is "mixed" (pre-split material), NOT "core"
  // (final Platform Core ownership).
  assert.equal(parsed.domain, 'mixed');
  assert.notEqual(parsed.domain, 'core');
  assert.equal(parsed.classification, 'transitional-legacy-mixed');
  assert.notEqual(parsed.classification, 'platform-core');
  assert.equal(parsed.source, 'creatio-core');
  assert.equal(parsed.installedPath, join('managed', 'creatio-bundle'));

  // Report includes the install record summary.
  assert.ok(report.installRecord, 'install report must include installRecord');
  assert.equal(report.installRecord.package, TRANSITIONAL_BUNDLE_ID);
});

// B) managed/instance.json is NEVER created on disk. instance.json belongs
//    to the client instance root.
test('[B] installManagedTree never creates managed/instance.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  await assertNoManagedInstanceJsonOnDisk(dir);
  await assert.rejects(
    stat(join(dir, 'managed', 'instance.json')),
    (err) => {
      assert.equal(err.code, 'ENOENT');
      return true;
    }
  );
});

// E + F) The install record's package + classification correctly identify
//        the bundle as TRANSITIONAL / LEGACY / MIXED — never platform-core.
test('[E,F] install record identifies the bundle as transitional-legacy-mixed, not platform-core', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  const recordPath = join(dir, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME);
  const parsed = JSON.parse(await readFile(recordPath, 'utf-8'));

  // Must explicitly communicate LEGACY / MIXED / TRANSITIONAL.
  assert.equal(parsed.classification, 'transitional-legacy-mixed');
  assert.match(parsed.classification, /legacy/i);
  assert.match(parsed.classification, /mixed/i);
  assert.match(parsed.classification, /transitional/i);

  // Must NOT claim platform-core.
  assert.notEqual(parsed.classification, 'platform-core');
  assert.ok(
    !String(parsed.classification).toLowerCase().includes('platform-core'),
    'classification must not include "platform-core"'
  );
  assert.equal(parsed.package, TRANSITIONAL_BUNDLE_ID);

  // W2 FINAL: domain must be "mixed" (pre-split material) and must
  // NOT be "core" (final Platform Core ownership). The transitional
  // bundle explicitly contains mixed material that will later be
  // split among Platform Core / Studio / Vertical / Adapter.
  assert.equal(parsed.domain, 'mixed');
  assert.notEqual(parsed.domain, 'core');
});

// G) The integrity fingerprint is deterministic and computed over the
//    real vendored content (sorted relative paths, sizes, hashes).
test('[G] install record has a deterministic content fingerprint', async () => {
  const dir1 = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  const dir2 = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));

  await installManagedTree(dir1, resourcesDir);
  await installManagedTree(dir2, resourcesDir);

  const r1 = JSON.parse(await readFile(join(dir1, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME), 'utf-8'));
  const r2 = JSON.parse(await readFile(join(dir2, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME), 'utf-8'));

  assert.equal(r1.integrity.algorithm, 'sha256');
  assert.equal(r1.integrity.fingerprint, r2.integrity.fingerprint, 'fingerprint must be deterministic across runs');
  assert.ok(r1.integrity.entryCount > 0, 'fingerprint must have walked at least one entry');
  assert.ok(r1.integrity.totalBytes > 0, 'fingerprint must have observed at least one byte');
});

// H) Idempotent re-run: identical bytes from source must NOT cause
//    artificial drift. updatedAt may change; installedAt must be preserved.
test('[H] install record identical rerun is idempotent (preserves installedAt)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  const first = JSON.parse(await readFile(join(dir, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME), 'utf-8'));

  // Wait a millisecond to make any updatedAt rewrite visible.
  await new Promise((r) => setTimeout(r, 5));

  await installManagedTree(dir, resourcesDir);
  const second = JSON.parse(await readFile(join(dir, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME), 'utf-8'));

  // All semantic fields must be preserved.
  assert.equal(first.installedAt, second.installedAt, 'installedAt must be preserved on idempotent rerun');
  assert.equal(first.integrity.fingerprint, second.integrity.fingerprint);
  assert.equal(first.package, second.package);
  assert.equal(first.classification, second.classification);
  // W2 FINAL: domain must also be preserved across reruns.
  assert.equal(first.domain, second.domain);
  assert.equal(second.domain, 'mixed');
});

// I) Drift on the install record must fail loud with the W2 drift code.
test('[I] install record drift fails loud with CREATIO_OS_MANAGED_RESOURCE_DRIFT', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  // Hand-edit the install record with a divergent package id.
  const recordPath = join(dir, 'managed', 'manifests', TRANSITIONAL_BUNDLE_RECORD_FILENAME);
  const parsed = JSON.parse(await readFile(recordPath, 'utf-8'));
  parsed.package = 'creatio-core-fabricated-vertical';
  await writeFile(recordPath, JSON.stringify(parsed, null, 2) + '\n', 'utf-8');

  await assert.rejects(
    () => installManagedTree(dir, resourcesDir),
    (err) => {
      assert.equal(err.code, 'CREATIO_OS_MANAGED_RESOURCE_DRIFT');
      return true;
    }
  );
});

// N) Fresh install must NOT create managed/product/ on disk.
test('[N] installManagedTree never creates managed/product/', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  await assertNoManagedProductOnDisk(dir);
  await assert.rejects(stat(join(dir, 'managed', 'product')));
});

// O) Fresh install must NOT create managed/instance.json on disk.
test('[O] installManagedTree never creates managed/instance.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-tree-'));
  await installManagedTree(dir, resourcesDir);

  await assertNoManagedInstanceJsonOnDisk(dir);
  await assert.rejects(stat(join(dir, 'managed', 'instance.json')));
});
