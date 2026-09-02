// W13 — tests/installer/w13VerticalInstaller.test.js
// ============================================================================
// W13 Managed Vertical Snapshot Installer — full test matrix.
//
// Sections A–Z cover the core installer behavior; AA–AL cover
// the integrity + installed-state adapter. Every test exercises
// REAL filesystem I/O in a tempdir, never mocks, and is written
// against the W6 canonical monthly-content-planning source. A
// handful of tests build synthetic source packages to exercise
// the generic mechanism (sections 35, 36, 37 — "no hardcoding
// of monthly-content-planning").
//
// Each test name carries the section tag for traceability with
// the W13 directive. If the directive renumbers a test in a
// future wave, the name is the only thing that needs to move.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

import {
  installManagedVertical,
  readInstallRecord,
  listInstalledVerticals,
  assertSafeVerticalId,
  W13_INSTALLER_VERSION,
  VERTICAL_MANIFEST_FILENAME,
  W13_ERROR_CODES,
  buildInstallRecord,
} from '../../src/lib/verticalInstaller.js';
import {
  contentAddress,
  packageIdentity,
  fileDigests,
} from '../../src/lib/packageIdentity.js';
import {
  verifyInstalledVerticalIntegrity,
  verifySnapshotHasNoExtraFiles,
  buildIntegrityReport,
} from '../../src/lib/verticalIntegrity.js';
import {
  buildInstalledVerticalRegistry,
} from '../../src/resolution/installedVerticalRegistry.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const canonicalSourceRoot = join(repoRoot, 'verticals');
const canonicalVerticalId = 'monthly-content-planning';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function mkTmp(prefix) {
  return mkdtemp(join(tmpdir(), `creatio-w13-${prefix}-`));
}

async function buildEmptyInstanceRoot() {
  // W3 fresh-instance shape, minimal: the installer only needs
  // the parent directory to exist; it creates managed/verticals/
  // and managed/manifests/ on demand.
  const root = await mkTmp('instance-');
  return root;
}

async function buildSyntheticSourcePackage({ id, version, extraMembers = {}, extraSurface = {} }) {
  // Build a fully synthetic source package that satisfies the W4
  // contract but does NOT mention monthly-content-planning. The
  // generic installer must be able to install this as-is.
  const root = await mkTmp('source-');
  const pkgDir = join(root, id);
  await mkdir(join(pkgDir, 'blueprint'), { recursive: true });
  await mkdir(join(pkgDir, 'state-machine'), { recursive: true });
  await mkdir(join(pkgDir, 'workflow'), { recursive: true });
  await mkdir(join(pkgDir, 'contracts'), { recursive: true });
  await mkdir(join(pkgDir, 'registries'), { recursive: true });
  await mkdir(join(pkgDir, 'bindings'), { recursive: true });

  const manifest = {
    vertical_id: id,
    vertical_version: version,
    schema_version: '0.1.0-experimental',
    capabilities: ['synthetic-capability'],
    compatibility: ['platform-core:0.1.0-experimental'],
    extension_surface: {
      blueprint: {
        path: `verticals/${id}/blueprint/${id}.blueprint.yaml`,
        id,
        version,
      },
      state_machine: {
        path: `verticals/${id}/state-machine/${id}.state-machine.yaml`,
        id,
        version,
      },
      workflow: {
        path: `verticals/${id}/workflow/synthetic.workflow.yaml`,
        id: 'synthetic-workflow',
        version,
      },
      contracts: [
        {
          id: 'synthetic.contract',
          version,
          path: `verticals/${id}/contracts/synthetic.contract.md`,
        },
      ],
      registries: [
        {
          id: 'synthetic-registry',
          version,
          path: `verticals/${id}/registries/synthetic-registry.yaml`,
          count: 1,
          vendor_agnostic: true,
        },
      ],
      bindings: {},
      ...extraSurface,
    },
  };
  await writeFile(join(pkgDir, 'manifest.creatio-vertical.json'), JSON.stringify(manifest, null, 2));
  await writeFile(join(pkgDir, 'blueprint', `${id}.blueprint.yaml`), `# synthetic blueprint for ${id} v${version}\n`);
  await writeFile(join(pkgDir, 'state-machine', `${id}.state-machine.yaml`), `# synthetic state machine for ${id} v${version}\n`);
  await writeFile(join(pkgDir, 'workflow', 'synthetic.workflow.yaml'), `# synthetic workflow for ${id} v${version}\n`);
  await writeFile(join(pkgDir, 'contracts', 'synthetic.contract.md'), `# synthetic contract for ${id} v${version}\n`);
  await writeFile(join(pkgDir, 'registries', 'synthetic-registry.yaml'), `synthetic: ${id}\n`);
  // Optional extra member files for negative tests.
  for (const [rel, body] of Object.entries(extraMembers)) {
    const abs = join(pkgDir, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, body);
  }
  return { root, pkgDir, manifest };
}

async function readSnapshotFiles({ instanceRoot, verticalId }) {
  const root = join(instanceRoot, 'managed', 'verticals', verticalId);
  const out = {};
  async function walk(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory()) {
        await walk(join(dir, e.name), prefix ? `${prefix}/${e.name}` : e.name);
        continue;
      }
      if (!e.isFile()) continue;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      out[rel] = await readFile(join(dir, e.name));
    }
  }
  await walk(root, '');
  return out;
}

async function cleanAll(...dirs) {
  for (const d of dirs) {
    try { await rm(d, { recursive: true, force: true }); } catch {}
  }
}

// ---------------------------------------------------------------------------
// A. installer module + entry-point shape
// ---------------------------------------------------------------------------

test('[A] W13 installer module exists and exports the install entry point', async () => {
  const mod = await import('../../src/lib/verticalInstaller.js');
  assert.equal(typeof mod.installManagedVertical, 'function');
  assert.equal(typeof mod.readInstallRecord, 'function');
  assert.equal(typeof mod.listInstalledVerticals, 'function');
  assert.equal(typeof mod.assertSafeVerticalId, 'function');
  assert.equal(typeof mod.W13_INSTALLER_VERSION, 'string');
  assert.equal(typeof mod.W13_ERROR_CODES, 'object');
});

test('[B] W13 installer refuses null/empty inputs with a closed error code', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    // Both instanceRoot and sourceRoot present but no source: this
    // surfaces MANIFEST_NOT_FOUND, which is a closed code.
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot: '/tmp/no-such-source-for-w13-test', verticalId: 'x' }),
      (err) => err.code === W13_ERROR_CODES.SOURCE_NOT_FOUND || err.code === W13_ERROR_CODES.MANIFEST_NOT_FOUND,
    );
    await assert.rejects(
      () => installManagedVertical({ instanceRoot: '', sourceRoot: '/tmp', verticalId: 'x' }),
      (err) => err.code === W13_ERROR_CODES.NULL_INPUT,
    );
    await assert.rejects(
      () => installManagedVertical({ instanceRoot: '/tmp', sourceRoot: '', verticalId: 'x' }),
      (err) => err.code === W13_ERROR_CODES.NULL_INPUT,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[C] W13 installer rejects unsafe vertical ids with closed error code', () => {
  const cases = ['', 'a/b', 'a\\b', '..', 'a/../b', '/abs', 'C:\\x', 'a\nb', 'a\rb', 'a\0b'];
  for (const id of cases) {
    assert.throws(
      () => assertSafeVerticalId(id),
      (err) => err.code === W13_ERROR_CODES.VERTICAL_ID_INVALID,
      `expected to reject ${JSON.stringify(id)}`,
    );
  }
  // Sanity: a valid id passes.
  assert.equal(assertSafeVerticalId('monthly-content-planning'), 'monthly-content-planning');
});

test('[D] W13 installer refuses when source root does not exist', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  const missing = join(instanceRoot, 'does-not-exist');
  try {
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot: missing, verticalId: 'foo' }),
      (err) => err.code === W13_ERROR_CODES.SOURCE_NOT_FOUND || err.code === W13_ERROR_CODES.MANIFEST_NOT_FOUND,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[E] W13 installer refuses when the canonical manifest is missing', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  const sourceRoot = await mkTmp('empty-source-');
  const pkgDir = join(sourceRoot, 'no-manifest');
  await mkdir(pkgDir, { recursive: true });
  try {
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'no-manifest' }),
      (err) => err.code === W13_ERROR_CODES.MANIFEST_NOT_FOUND,
    );
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[F] W13 installer refuses manifests that fail the W4 contract', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  const sourceRoot = await mkTmp('bad-manifest-source-');
  const pkgDir = join(sourceRoot, 'bad');
  await mkdir(pkgDir, { recursive: true });
  // Missing vertical_id, vertical_version, capabilities, compatibility
  await writeFile(join(pkgDir, 'manifest.creatio-vertical.json'), JSON.stringify({ vertical_id: 'bad' }));
  try {
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'bad' }),
      (err) => err.code === W13_ERROR_CODES.MANIFEST_INVALID,
    );
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[G] W13 installer refuses when the manifest id does not match the requested id', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  // The synthetic package has id "actual-id" inside the source
  // directory, but the caller requests "different-id". The
  // installer reads <sourceRoot>/<verticalId>/manifest... so the
  // source dir "different-id" doesn't exist; we exercise the
  // id-mismatch check by passing a valid source dir + a wrong id
  // via the install path: install a package then ask to install
  // it under a different id. The simplest path: pass a source
  // whose package dir matches verticalId, but the manifest has a
  // different vertical_id.
  const sourceRoot = await mkTmp('mismatch-source-');
  const pkgDir = join(sourceRoot, 'label-x');
  await mkdir(pkgDir, { recursive: true });
  const m = {
    vertical_id: 'label-y',
    vertical_version: '0.1.0',
    schema_version: '0.1.0',
    capabilities: ['x'],
    compatibility: ['platform-core:0.1.0'],
    extension_surface: {},
  };
  await writeFile(join(pkgDir, 'manifest.creatio-vertical.json'), JSON.stringify(m));
  try {
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'label-x' }),
      (err) => err.code === W13_ERROR_CODES.MANIFEST_INVALID,
    );
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[H] W13 installer copies ONLY manifest-declared members (not blind directory walk)', async () => {
  // Build a synthetic source with a noise file that is NOT in the
  // manifest. After install, the snapshot must NOT contain the
  // noise file.
  const { root: sourceRoot, pkgDir } = await buildSyntheticSourcePackage({ id: 'noise-test', version: '0.1.0' });
  await writeFile(join(pkgDir, 'noise.txt'), 'this file is not in the manifest');
  await mkdir(join(pkgDir, 'tmp'), { recursive: true });
  await writeFile(join(pkgDir, 'tmp', 'junk.md'), 'junk'); // nested noise
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({
      instanceRoot, sourceRoot, verticalId: 'noise-test',
    });
    const files = await readSnapshotFiles({ instanceRoot, verticalId: 'noise-test' });
    assert.ok(!('noise.txt' in files), 'noise.txt must not be installed');
    assert.ok(!('tmp/junk.md' in files), 'tmp/junk.md must not be installed');
    // The manifest + declared members must be present.
    assert.ok('manifest.creatio-vertical.json' in files);
    assert.ok(files['blueprint/noise-test.blueprint.yaml']);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[I] W13 installer copies the manifest and all extension_surface paths', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'membership-test', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({
      instanceRoot, sourceRoot, verticalId: 'membership-test',
    });
    const files = await readSnapshotFiles({ instanceRoot, verticalId: 'membership-test' });
    const rels = Object.keys(files).sort();
    // Declared: manifest + blueprint + state-machine + workflow + 1 contract + 1 registry.
    // Note: bindings/ is empty for this synthetic; only declared members show.
    const expected = [
      'blueprint/membership-test.blueprint.yaml',
      'contracts/synthetic.contract.md',
      'manifest.creatio-vertical.json',
      'registries/synthetic-registry.yaml',
      'state-machine/membership-test.state-machine.yaml',
      'workflow/synthetic.workflow.yaml',
    ];
    assert.deepEqual(rels, expected);
    // The install record's package_files mirrors the on-disk set.
    const declaredPaths = rec.package_files.map((f) => f.path).sort();
    assert.deepEqual(declaredPaths, expected);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[J] W13 installer pins vertical_id, vertical_version, content_identity in the install record', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'pin-test', version: '1.2.3' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({
      instanceRoot, sourceRoot, verticalId: 'pin-test',
    });
    assert.equal(rec.id, 'pin-test');
    assert.equal(rec.version, '1.2.3');
    assert.equal(rec.package, 'pin-test');
    assert.match(rec.content_identity, /^sha256:[0-9a-f]{64}$/);
    assert.equal(rec.manifest_schema_version, '0.1.0-experimental');
    assert.equal(rec.installer_version, W13_INSTALLER_VERSION);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[K] W13 install record includes per-file digests covering every installed file', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'digests-test', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({
      instanceRoot, sourceRoot, verticalId: 'digests-test',
    });
    const files = await readSnapshotFiles({ instanceRoot, verticalId: 'digests-test' });
    const onDiskDigests = fileDigests(files);
    const recorded = rec.package_files;
    assert.equal(recorded.length, onDiskDigests.length);
    for (const a of onDiskDigests) {
      const match = recorded.find((r) => r.path === a.path);
      assert.ok(match, `recorded set is missing ${a.path}`);
      assert.equal(match.sha256, a.sha256, `sha mismatch for ${a.path}`);
    }
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[L] W13 content identity is identical for identical bytes, different for different bytes', async () => {
  const a = { 'a.txt': Buffer.from('hello') };
  const b = { 'a.txt': Buffer.from('hello') };
  const c = { 'a.txt': Buffer.from('hello!') };
  const d = { 'a.txt': Buffer.from('hello'), 'b.txt': Buffer.from('extra') };
  assert.equal(packageIdentity(a), packageIdentity(b));
  assert.notEqual(packageIdentity(a), packageIdentity(c));
  assert.notEqual(packageIdentity(a), packageIdentity(d));
});

test('[M] W13 package identity is robust to source-tree reorder (sorted membership)', async () => {
  const a = { 'b.txt': Buffer.from('B'), 'a.txt': Buffer.from('A') };
  const b = { 'a.txt': Buffer.from('A'), 'b.txt': Buffer.from('B') };
  assert.equal(packageIdentity(a), packageIdentity(b));
});

test('[N] W13 installer is idempotent for same version + same snapshot identity', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'idem', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const r1 = await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'idem' });
    const r2 = await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'idem' });
    assert.equal(r1.content_identity, r2.content_identity);
    assert.equal(r2.idempotent, true);
    assert.equal(r1.idempotent, false);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[O] W13 installer rejects same-version content conflict with closed error code', async () => {
  // Build a source, install, then mutate one file in the source
  // (keeping vertical_version the same) and re-install: must
  // throw SAME_VERSION_CONTENT_CONFLICT.
  const { root: sourceRoot, pkgDir } = await buildSyntheticSourcePackage({ id: 'samever', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'samever' });
    await writeFile(join(pkgDir, 'blueprint', 'samever.blueprint.yaml'), '# CHANGED\n');
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'samever' }),
      (err) => err.code === W13_ERROR_CODES.SAME_VERSION_CONTENT_CONFLICT,
    );
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[P] W13 installer rejects different-version installs with closed error code (no W17 upgrade in W13)', async () => {
  const { root: sourceRoot, pkgDir } = await buildSyntheticSourcePackage({ id: 'nover', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'nover' });
    // Bump the manifest version only — same bytes. W13 must NOT
    // silently upgrade; it must refuse.
    const m = JSON.parse(await readFile(join(pkgDir, 'manifest.creatio-vertical.json'), 'utf-8'));
    m.vertical_version = '0.2.0';
    await writeFile(join(pkgDir, 'manifest.creatio-vertical.json'), JSON.stringify(m));
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'nover' }),
      (err) => err.code === W13_ERROR_CODES.INSTALLED_VERSION_CONFLICT,
    );
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[Q] W13 install record is written to managed/manifests/<id>.json with W13 schema shape', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'rec', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'rec' });
    const recordPath = join(instanceRoot, 'managed', 'manifests', 'rec.json');
    const raw = await readFile(recordPath, 'utf-8');
    const rec = JSON.parse(raw);
    assert.equal(rec.schemaVersion, 1);
    assert.equal(rec.domain, 'vertical');
    assert.equal(rec.classification, 'vertical-package');
    assert.equal(rec.id, 'rec');
    assert.equal(rec.ownership.implementation, 'VERTICAL_MANAGED');
    assert.equal(rec.ownership.filesystem, 'PLATFORM_MANAGED');
    assert.equal(rec.path, 'managed/verticals/rec');
    assert.equal(typeof rec.installedAt, 'string');
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[R] W13 installed snapshot is byte-identical to the source (deterministic copy)', async () => {
  const { root: sourceRoot, pkgDir } = await buildSyntheticSourcePackage({ id: 'bytes', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'bytes' });
    for (const f of rec.package_files) {
      const srcBuf = await readFile(join(pkgDir, f.path));
      const dstBuf = await readFile(join(instanceRoot, 'managed', 'verticals', 'bytes', f.path));
      assert.equal(contentAddress(srcBuf), f.sha256);
      assert.equal(contentAddress(dstBuf), f.sha256);
      assert.equal(srcBuf.equals(dstBuf), true);
    }
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[S] W13 installer surfaces a closed set of error codes (no fabricated codes)', () => {
  // The W13 directive §47 requires the set of emitted error codes
  // to be closed. We assert the exact set.
  const expected = [
    'CREATIO_VERTICAL_INSTALL_NULL_INPUT',
    'CREATIO_VERTICAL_INSTALL_ID_INVALID',
    'CREATIO_VERTICAL_INSTALL_SOURCE_NOT_FOUND',
    'CREATIO_VERTICAL_INSTALL_MANIFEST_NOT_FOUND',
    'CREATIO_VERTICAL_INSTALL_MANIFEST_INVALID',
    'CREATIO_VERTICAL_INSTALL_PATH_ESCAPE',
    'CREATIO_VERTICAL_INSTALL_PACKAGE_MEMBER_ESCAPE',
    'CREATIO_VERTICAL_INSTALL_VERSION_CONFLICT',
    'CREATIO_VERTICAL_INSTALL_SAME_VERSION_CONTENT_CONFLICT',
    'CREATIO_VERTICAL_INSTALL_SNAPSHOT_DRIFT',
    'CREATIO_VERTICAL_INSTALL_READ_FAILED',
    'CREATIO_VERTICAL_INSTALL_WRITE_FAILED',
  ];
  const actual = Object.values(W13_ERROR_CODES).sort();
  assert.deepEqual(actual, expected.slice().sort());
});

test('[T] W13 installer does NOT modify the canonical Product Source (read-only on source)', async () => {
  const { root: sourceRoot, pkgDir } = await buildSyntheticSourcePackage({ id: 'readonly', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    // Snapshot pre-state of the source: file digests + mtimes.
    const sourceFiles = {};
    async function walk(dir, prefix) {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isFile()) {
          const rel = prefix ? `${prefix}/${e.name}` : e.name;
          const buf = await readFile(full);
          const st = await stat(full);
          sourceFiles[rel] = { sha: contentAddress(buf), mtime: st.mtimeMs };
        }
      }
    }
    await walk(pkgDir, '');
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'readonly' });
    // Re-walk source and compare every file.
    for (const [rel, before] of Object.entries(sourceFiles)) {
      const buf = await readFile(join(pkgDir, rel));
      assert.equal(contentAddress(buf), before.sha, `source file ${rel} was modified`);
    }
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[U] W13 installer creates a clean directory layout: managed/verticals/<id>/ + managed/manifests/<id>.json', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'layout', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'layout' });
    const entries = await readdir(join(instanceRoot, 'managed'));
    assert.deepEqual(entries.sort(), ['manifests', 'verticals']);
    const m = await readdir(join(instanceRoot, 'managed', 'manifests'));
    assert.deepEqual(m, ['layout.json']);
    const v = await readdir(join(instanceRoot, 'managed', 'verticals'));
    assert.deepEqual(v, ['layout']);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[V] W13 installer never produces symlinks, junctions, or live links', async () => {
  const { root: sourceRoot, pkgDir } = await buildSyntheticSourcePackage({ id: 'nosym', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'nosym' });
    async function assertNoSymlinks(dir) {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const full = join(dir, e.name);
        assert.equal(e.isSymbolicLink(), false, `unexpected symlink at ${full}`);
        if (e.isDirectory()) await assertNoSymlinks(full);
      }
    }
    await assertNoSymlinks(join(instanceRoot, 'managed', 'verticals', 'nosym'));
    await assertNoSymlinks(join(instanceRoot, 'managed', 'manifests'));
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[W] W13 installer accepts a re-run with the same source (no extra directories leaked)', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'noleak', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'noleak' });
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'noleak' });
    const v = await readdir(join(instanceRoot, 'managed', 'verticals'));
    assert.deepEqual(v, ['noleak']);
    const m = await readdir(join(instanceRoot, 'managed', 'manifests'));
    assert.deepEqual(m, ['noleak.json']);
    // No _stage_ leftovers.
    assert.equal(v.find((x) => x.startsWith('_stage_')), undefined);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[X] W13 installer rejects manifest paths that escape the package root', async () => {
  // We forge a manifest that declares an extension_surface path
  // with `..` in it. W13 must refuse with PACKAGE_MEMBER_ESCAPE
  // BEFORE writing any file.
  const root = await mkTmp('escape-source-');
  const pkgDir = join(root, 'esc');
  await mkdir(pkgDir, { recursive: true });
  const m = {
    vertical_id: 'esc',
    vertical_version: '0.1.0',
    schema_version: '0.1.0',
    capabilities: ['x'],
    compatibility: ['platform-core:0.1.0'],
    extension_surface: {
      blueprint: {
        path: 'verticals/esc/../etc/passwd',
        id: 'esc',
        version: '0.1.0',
      },
    },
  };
  await writeFile(join(pkgDir, 'manifest.creatio-vertical.json'), JSON.stringify(m));
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await assert.rejects(
      () => installManagedVertical({ instanceRoot, sourceRoot: root, verticalId: 'esc' }),
      (err) => err.code === W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
    );
  } finally {
    await cleanAll(instanceRoot, root);
  }
});

test('[Y] W13 installer installs the W6 canonical monthly-content-planning source as-is', async () => {
  // This is the headline integration test: prove the generic
  // installer can install the W6 canonical source end-to-end.
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({
      instanceRoot,
      sourceRoot: canonicalSourceRoot,
      verticalId: canonicalVerticalId,
    });
    assert.equal(rec.id, canonicalVerticalId);
    assert.equal(rec.version, '0.1.0-experimental');
    // The canonical source has 11 files: manifest + blueprint +
    // state-machine + workflow + 1 contract + 2 registries +
    // 4 bindings.
    assert.equal(rec.package_files.length, 11);
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[Z] W13 installer does not modify any file OUTSIDE managed/ on a fresh install', async () => {
  // We check that running the installer on a fresh instance root
  // produces ONLY managed/* output and nothing else.
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'boundary', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'boundary' });
    const top = (await readdir(instanceRoot)).sort();
    assert.deepEqual(top, ['managed']);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

// ---------------------------------------------------------------------------
// AA..AL — integrity + W11 installed-state adapter
// ---------------------------------------------------------------------------

test('[AA] W13 integrity: verifyInstalledVerticalIntegrity returns ok=true for a clean install', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'integ', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'integ' });
    const r = await verifyInstalledVerticalIntegrity({ instanceRoot, verticalId: 'integ' });
    assert.equal(r.ok, true);
    assert.equal(r.id, 'integ');
    assert.equal(r.version, '0.1.0');
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AB] W13 integrity: tampering with a managed file surfaces a content mismatch', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'tamper', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'tamper' });
    // Tamper with one file.
    const tampered = join(instanceRoot, 'managed', 'verticals', 'tamper', 'blueprint', 'tamper.blueprint.yaml');
    await writeFile(tampered, '# TAMPERED\n');
    const r = await verifyInstalledVerticalIntegrity({ instanceRoot, verticalId: 'tamper' });
    assert.equal(r.ok, false);
    assert.equal(r.mismatches.length, 1);
    assert.equal(r.mismatches[0].reason, 'content-mismatch');
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AC] W13 integrity: deleting a managed file surfaces a "missing" mismatch', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'delete', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'delete' });
    await rm(join(instanceRoot, 'managed', 'verticals', 'delete', 'blueprint', 'delete.blueprint.yaml'));
    const r = await verifyInstalledVerticalIntegrity({ instanceRoot, verticalId: 'delete' });
    assert.equal(r.ok, false);
    assert.equal(r.mismatches[0].reason, 'missing');
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AD] W13 integrity: extra unrecorded files are surfaced as a violation', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'extra', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'extra' });
    // Drop an unrecorded file under the snapshot.
    await writeFile(join(instanceRoot, 'managed', 'verticals', 'extra', 'sneaky.txt'), 'hello');
    const r = await verifySnapshotHasNoExtraFiles({ instanceRoot, verticalId: 'extra' });
    assert.equal(r.ok, false);
    assert.deepEqual(r.extraFiles, ['sneaky.txt']);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AE] W13 integrity: OS metadata (.DS_Store) does NOT count as an extra file', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'osx', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'osx' });
    await writeFile(join(instanceRoot, 'managed', 'verticals', 'osx', '.DS_Store'), 'junk');
    const r = await verifySnapshotHasNoExtraFiles({ instanceRoot, verticalId: 'osx' });
    assert.equal(r.ok, true);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AF] W13 integrity: combined report is ok only when both checks pass', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'combined', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'combined' });
    const r1 = await buildIntegrityReport({ instanceRoot, verticalId: 'combined' });
    assert.equal(r1.ok, true);
    // Tamper.
    await writeFile(join(instanceRoot, 'managed', 'verticals', 'combined', 'blueprint', 'combined.blueprint.yaml'), 'X');
    const r2 = await buildIntegrityReport({ instanceRoot, verticalId: 'combined' });
    assert.equal(r2.ok, false);
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AG] W13 installed-state adapter: buildInstalledVerticalRegistry returns a W7-compatible registry', async () => {
  const { root: sourceRoot } = await buildSyntheticSourcePackage({ id: 'reg', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot, verticalId: 'reg' });
    const { registry, ids, manifests } = await buildInstalledVerticalRegistry({ instanceRoot });
    assert.deepEqual(ids, ['reg']);
    // W7 surface.
    assert.equal(typeof registry.lookup, 'function');
    assert.equal(typeof registry.compatibility, 'function');
    assert.equal(typeof registry.resolveCapability, 'function');
    // W11 surface (the missing piece).
    assert.equal(typeof registry.getManifest, 'function');
    const m = registry.getManifest('reg');
    assert.equal(m.vertical_id, 'reg');
    assert.equal(m.vertical_version, '0.1.0');
  } finally {
    await cleanAll(instanceRoot, sourceRoot);
  }
});

test('[AH] W13 installed-state adapter: empty instance root returns empty registry with no error', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const { registry, ids, skipped } = await buildInstalledVerticalRegistry({ instanceRoot });
    assert.deepEqual(ids, []);
    assert.equal(typeof registry.getManifest, 'function');
    assert.equal(registry.getManifest('nope'), null);
    assert.deepEqual(skipped, []);
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[AI] W13 installed-state adapter: skips a half-installed vertical (manifest missing) and reports it', async () => {
  // Build a managed/verticals/<id>/ directory WITHOUT a manifest.
  // The adapter must skip it, not throw, and surface it via skipped.
  const instanceRoot = await buildEmptyInstanceRoot();
  await mkdir(join(instanceRoot, 'managed', 'verticals', 'half'), { recursive: true });
  await writeFile(join(instanceRoot, 'managed', 'verticals', 'half', 'README.md'), 'no manifest here');
  try {
    const { registry, ids, skipped } = await buildInstalledVerticalRegistry({ instanceRoot });
    assert.deepEqual(ids, []);
    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].id, 'half');
    assert.equal(skipped[0].reason, 'manifest-missing');
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[AJ] W13 installed-state adapter: installs the W6 canonical vertical and exposes it via W7 methods', async () => {
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    const rec = await installManagedVertical({
      instanceRoot,
      sourceRoot: canonicalSourceRoot,
      verticalId: canonicalVerticalId,
    });
    const { registry, ids } = await buildInstalledVerticalRegistry({ instanceRoot });
    assert.deepEqual(ids, [canonicalVerticalId]);
    // W7 surface roundtrip.
    const m = registry.lookup(canonicalVerticalId);
    assert.equal(m.vertical_id, canonicalVerticalId);
    assert.equal(m.vertical_version, rec.version);
    // Compatibility is the W7 surface.
    const c = registry.compatibility(canonicalVerticalId, 'platform-core:0.1.0-experimental');
    assert.equal(c.satisfied, true);
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[AK] W13 listInstalledVerticals returns the installed set deterministically (sorted ids)', async () => {
  const { root: aSrc } = await buildSyntheticSourcePackage({ id: 'aaa', version: '0.1.0' });
  const { root: bSrc } = await buildSyntheticSourcePackage({ id: 'bbb', version: '0.1.0' });
  const { root: cSrc } = await buildSyntheticSourcePackage({ id: 'ccc', version: '0.1.0' });
  const instanceRoot = await buildEmptyInstanceRoot();
  try {
    await installManagedVertical({ instanceRoot, sourceRoot: bSrc, verticalId: 'bbb' });
    await installManagedVertical({ instanceRoot, sourceRoot: cSrc, verticalId: 'ccc' });
    await installManagedVertical({ instanceRoot, sourceRoot: aSrc, verticalId: 'aaa' });
    const list = await listInstalledVerticals({ instanceRoot });
    assert.deepEqual(list.map((x) => x.id), ['aaa', 'bbb', 'ccc']);
  } finally {
    await cleanAll(instanceRoot, aSrc, bSrc, cSrc);
  }
});

test('[AL] W13 architecture: verticalInstaller and verticalIntegrity do not import from opensquad, adapter, or vertical sources', async () => {
  // W13 directive §53 — generic mechanism must not import from a
  // domain-specific surface. We assert by import-graph inspection.
  const installerSrc = await readFile(join(repoRoot, 'src/lib/verticalInstaller.js'), 'utf-8');
  const integritySrc = await readFile(join(repoRoot, 'src/lib/verticalIntegrity.js'), 'utf-8');
  const packageIdentitySrc = await readFile(join(repoRoot, 'src/lib/packageIdentity.js'), 'utf-8');
  const adapterSrc = await readFile(join(repoRoot, 'src/resolution/installedVerticalRegistry.js'), 'utf-8');
  for (const [name, src] of [
    ['verticalInstaller', installerSrc],
    ['verticalIntegrity', integritySrc],
    ['packageIdentity', packageIdentitySrc],
    ['installedVerticalRegistry', adapterSrc],
  ]) {
    assert.equal(/opensquad/i.test(src), false, `${name} imports/mentions opensquad`);
    assert.equal(/instagram|facebook|linkedin|brand|monthly-content-planning/i.test(src), false, `${name} mentions a domain term`);
  }
});
