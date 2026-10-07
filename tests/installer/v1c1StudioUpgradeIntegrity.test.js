// V1-C1 — tests/installer/v1c1StudioUpgradeIntegrity.test.js
// ============================================================================
// V1-C1 Managed Studio Upgrade + Integrity — focused test matrix.
//
// Sections:
//   U-A.  upgrader module + entry-point shape
//   U-B.  argument validation (null/empty inputs)
//   U-C.  happy path: version-bump upgrade produces a new install
//         record and a new upgrade-history record
//   U-D.  no-op: same version + same content ⇒ ALREADY_CURRENT
//   U-E.  same version + different content ⇒ SAME_VERSION_CONTENT_CONFLICT
//   U-F.  missing current install ⇒ NOT_INSTALLED (use installer)
//   U-G.  not-installed history directory is created on first upgrade
//   U-H.  upgrade history entry is content-addressed
//   U-I.  prior installed bytes are preserved under _prev_<id>_<pid>_<ts>
//   U-J.  non-studio source layer is rejected
//   U-K.  symlink in target source is rejected
//
//   I-A.  integrity module + entry-point shape
//   I-B.  installed snapshot matches the recorded digests
//   I-C.  byte-level drift is surfaced as CONTENT_MISMATCH
//   I-D.  file deletion in the snapshot is surfaced as FILE_MISSING
//   I-E.  extra files in the snapshot are surfaced as EXTRA_FILES
//   I-F.  combined report returns ok:true when both checks pass
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
  symlink,
  utimes,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  installManagedStudio,
  readInstalledStudioRecord,
  STUDIO_PACKAGE_ID,
} from '../../src/lib/studioInstaller.js';
import {
  upgradeManagedStudio,
  V1C1_STUDIO_UPGRADER_VERSION,
  V1C1_STUDIO_UPGRADE_ERROR_CODES,
} from '../../src/lib/studioUpgrader.js';
import {
  verifyInstalledStudioIntegrity,
  verifyStudioSnapshotHasNoExtraFiles,
  buildStudioIntegrityReport,
  V1C1_STUDIO_INTEGRITY_ERROR_CODES,
} from '../../src/lib/studioIntegrity.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const canonicalSourceRoot = join(repoRoot, 'studio');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function mkTmp(prefix) {
  return mkdtemp(join(tmpdir(), `creatio-v1c1-${prefix}-`));
}

function makeManifest({ version, schemaVersion = '1', status = 'experimental', layer = 'studio' } = {}) {
  return [
    '# V1-C1 upgrader test studio manifest',
    'manifest:',
    `  layer: ${layer}`,
    `  version: "${version}"`,
    `  status: ${status}`,
    `  schema_version: "${schemaVersion}"`,
  ].join('\n') + '\n';
}

async function buildSyntheticSource({ manifest, members = {} }) {
  const root = await mkTmp('source-');
  await writeFile(join(root, 'MANIFEST.yaml'), manifest, 'utf-8');
  for (const [rel, body] of Object.entries(members)) {
    const abs = join(root, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, body, 'utf-8');
  }
  return root;
}

async function cleanAll(...dirs) {
  for (const d of dirs) {
    try { await rm(d, { recursive: true, force: true }); } catch {}
  }
}

// ---------------------------------------------------------------------------
// UPGRADER TESTS
// ---------------------------------------------------------------------------

test('[U-A] V1-C1 upgrader module exists and exports the closed entry point', async () => {
  const mod = await import('../../src/lib/studioUpgrader.js');
  assert.equal(typeof mod.upgradeManagedStudio, 'function');
  assert.equal(typeof mod.V1C1_STUDIO_UPGRADER_VERSION, 'string');
  assert.equal(typeof mod.V1C1_STUDIO_UPGRADE_ERROR_CODES, 'object');
});

test('[U-B] V1-C1 upgrader refuses null/empty inputs with closed error codes', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot: '', sourceRoot: '/tmp' }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.NULL_INPUT,
    );
    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot: '/tmp', sourceRoot: '' }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.NULL_INPUT,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[U-C] V1-C1 upgrader: version-bump produces a new install record and upgrade history', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    // 1. Install v1.0.0
    const v1Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/v1.md': '# v1 method\n' },
    });
    await installManagedStudio({ instanceRoot, sourceRoot: v1Source });
    const before = await readInstalledStudioRecord({ instanceRoot });
    assert.equal(before.version, '1.0.0');

    // 2. Upgrade to v2.0.0
    const v2Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '2.0.0' }),
      members: { 'methods/v2.md': '# v2 method\n' },
    });
    const upgradeResult = await upgradeManagedStudio({ instanceRoot, sourceRoot: v2Source });
    assert.equal(upgradeResult.id, STUDIO_PACKAGE_ID);
    assert.equal(upgradeResult.version, '2.0.0');
    assert.notEqual(upgradeResult.content_identity, before.content_identity);
    assert.deepEqual(upgradeResult.warnings, []);

    // 3. Install record was updated
    const after = await readInstalledStudioRecord({ instanceRoot });
    assert.equal(after.version, '2.0.0');

    // 4. Upgrade history entry exists at the closed path
    const histDir = join(instanceRoot, 'managed', 'studio', 'upgrade-history');
    const histEntries = await readdir(histDir);
    assert.ok(histEntries.length >= 1, 'upgrade history has at least one entry');
    const histFile = histEntries.find((e) => e.startsWith(`${STUDIO_PACKAGE_ID}-`) && e.endsWith('.json'));
    assert.ok(histFile, 'history file matches <id>-<ts>.json convention');
    const histObj = JSON.parse(await readFile(join(histDir, histFile), 'utf-8'));
    assert.equal(histObj.from.version, '1.0.0');
    assert.equal(histObj.to.version, '2.0.0');
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('history write failure reports applied state without rollback or lost client content', async () => {
  const instanceRoot = await mkTmp('history-warning');
  const v1 = await buildSyntheticSource({ manifest: makeManifest({ version: '1.0.0' }), members: { 'methods/m.md': 'old' } });
  const v2 = await buildSyntheticSource({ manifest: makeManifest({ version: '2.0.0' }), members: { 'methods/m.md': 'new' } });
  try {
    await installManagedStudio({ instanceRoot, sourceRoot: v1 });
    await mkdir(join(instanceRoot, 'domain'), { recursive: true });
    await writeFile(join(instanceRoot, 'domain', 'client.txt'), 'owned');
    const now = '2026-10-07T17:00:00.000Z';
    const collision = join(instanceRoot, 'managed/studio/upgrade-history', 'studio-' + now.replace(/[:.]/g, '-') + '.json');
    await mkdir(collision, { recursive: true });
    const result = await upgradeManagedStudio({ instanceRoot, sourceRoot: v2, now });
    assert.equal(result.historyFile, null);
    assert.equal((await readInstalledStudioRecord({ instanceRoot })).version, '2.0.0');
    assert.equal((await buildStudioIntegrityReport({ instanceRoot })).ok, true);
    assert.equal(await readFile(join(instanceRoot, 'domain', 'client.txt'), 'utf8'), 'owned');
    const previous = (await readdir(join(instanceRoot, 'managed/studio'))).find(p => p.startsWith('_prev_'));
    assert.equal(await readFile(join(instanceRoot, 'managed/studio', previous, 'methods/m.md'), 'utf8'), 'old');
    assert.equal(result.warnings?.[0]?.code, 'UPGRADE_HISTORY_WRITE_FAILED');
    assert.equal(result.warnings[0].causeCode, 'EISDIR');
    assert.match(result.warnings[0].message, /aplicad[ao].*histórico/i);
    assert.match(result.warnings[0].message, /não repita.*update --apply/i);
    assert.ok(!result.warnings[0].message.includes(instanceRoot));
  } finally {
    await cleanAll(instanceRoot, v1, v2);
  }
});

test('[U-D] V1-C1 upgrader: same version + same content ⇒ ALREADY_CURRENT', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    const source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/x.md': '# x\n' },
    });
    await installManagedStudio({ instanceRoot, sourceRoot: source });
    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot, sourceRoot: source }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.ALREADY_CURRENT,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[U-E] V1-C1 upgrader: same version + different content ⇒ SAME_VERSION_CONTENT_CONFLICT', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    const v1Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/original.md': '# original\n' },
    });
    await installManagedStudio({ instanceRoot, sourceRoot: v1Source });

    // Same version string, different member set ⇒ different content_identity
    const v1DifferentSource = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/replacement.md': '# replacement\n' },
    });
    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot, sourceRoot: v1DifferentSource }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.SAME_VERSION_CONTENT_CONFLICT,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[U-F] V1-C1 upgrader: missing current install ⇒ NOT_INSTALLED', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    const source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/x.md': '# x\n' },
    });
    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot, sourceRoot: source }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.NOT_INSTALLED,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[U-G] V1-C1 upgrader: non-studio source layer is rejected', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    // First install a valid studio
    const v1Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/x.md': '# x\n' },
    });
    await installManagedStudio({ instanceRoot, sourceRoot: v1Source });

    // Then try to upgrade with a manifest whose layer is wrong
    const wrongLayerSource = await buildSyntheticSource({
      manifest: makeManifest({ version: '2.0.0', layer: 'vertical' }),
      members: { 'methods/y.md': '# y\n' },
    });
    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot, sourceRoot: wrongLayerSource }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.TARGET_MANIFEST_INVALID,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[U-H] V1-C1 upgrader: symlink in target source is rejected', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    const v1Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/x.md': '# x\n' },
    });
    await installManagedStudio({ instanceRoot, sourceRoot: v1Source });

    const v2Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '2.0.0' }),
      members: { 'methods/y.md': '# y\n' },
    });
    // Inject a symlink in the v2 source
    const outsideDir = await mkTmp('outside-');
    await writeFile(join(outsideDir, 'evil.md'), '# evil\n', 'utf-8');
    await symlink(join(outsideDir, 'evil.md'), join(v2Source, 'methods/evil-link.md'));

    await assert.rejects(
      () => upgradeManagedStudio({ instanceRoot, sourceRoot: v2Source }),
      (err) => err.code === V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[U-I] V1-C1 upgrader: prior installed bytes are preserved under managed/studio/_prev_', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    const v1Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '1.0.0' }),
      members: { 'methods/v1.md': '# v1 method\n' },
    });
    await installManagedStudio({ instanceRoot, sourceRoot: v1Source });

    const v2Source = await buildSyntheticSource({
      manifest: makeManifest({ version: '2.0.0' }),
      members: { 'methods/v2.md': '# v2 method\n' },
    });
    await upgradeManagedStudio({ instanceRoot, sourceRoot: v2Source });

    // Look for a _prev_<id>_<pid>_<ts> directory under managed/studio/
    const managedStudio = join(instanceRoot, 'managed', 'studio');
    const entries = await readdir(managedStudio);
    const prevDirs = entries.filter((e) => e.startsWith('_prev_'));
    assert.ok(prevDirs.length >= 1, 'a _prev_ directory was created during upgrade');
  } finally {
    await cleanAll(instanceRoot);
  }
});

// ---------------------------------------------------------------------------
// INTEGRITY TESTS
// ---------------------------------------------------------------------------

test('[I-A] V1-C1 integrity module exists and exports the closed entry points', async () => {
  const mod = await import('../../src/lib/studioIntegrity.js');
  assert.equal(typeof mod.verifyInstalledStudioIntegrity, 'function');
  assert.equal(typeof mod.verifyStudioSnapshotHasNoExtraFiles, 'function');
  assert.equal(typeof mod.buildStudioIntegrityReport, 'function');
  assert.equal(typeof mod.V1C1_STUDIO_INTEGRITY_ERROR_CODES, 'object');
});

test('[I-B] V1-C1 integrity: installed snapshot matches the recorded digests (ok:true)', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    await installManagedStudio({ instanceRoot, sourceRoot: canonicalSourceRoot });
    const report = await buildStudioIntegrityReport({ instanceRoot });
    assert.equal(report.ok, true);
    assert.equal(report.id, STUDIO_PACKAGE_ID);
    assert.equal(report.identity.ok, true);
    assert.equal(report.extraFiles.ok, true);
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[I-C] V1-C1 integrity: byte-level drift in a member file is surfaced as mismatch', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    await installManagedStudio({ instanceRoot, sourceRoot: canonicalSourceRoot });
    // Mutate a file inside the snapshot to simulate drift
    const someMember = join(instanceRoot, 'managed', 'studio', STUDIO_PACKAGE_ID, 'methods');
    // Find any existing .md member to mutate
    let target = null;
    const walk = async (dir) => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (!target && e.name.endsWith('.md')) target = full;
        if (target) return;
      }
    };
    await walk(someMember);
    assert.ok(target, 'found a member to mutate');
    await writeFile(target, '# tampered content\n', 'utf-8');

    const report = await buildStudioIntegrityReport({ instanceRoot });
    assert.equal(report.ok, false);
    assert.equal(report.identity.ok, false);
    assert.ok(report.identity.mismatches && report.identity.mismatches.length > 0,
      'at least one mismatch in the identity check');
    assert.equal(report.identity.mismatches[0].reason, 'content-mismatch');
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[I-D] V1-C1 integrity: file deletion in the snapshot is surfaced as missing', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    await installManagedStudio({ instanceRoot, sourceRoot: canonicalSourceRoot });
    // Delete a member file to simulate drift
    const someMemberDir = join(instanceRoot, 'managed', 'studio', STUDIO_PACKAGE_ID, 'methods');
    let target = null;
    const walk = async (dir) => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (!target && e.name.endsWith('.md')) target = full;
        if (target) return;
      }
    };
    await walk(someMemberDir);
    assert.ok(target, 'found a member to delete');
    await rm(target);

    const report = await buildStudioIntegrityReport({ instanceRoot });
    assert.equal(report.ok, false);
    assert.ok(report.identity.mismatches && report.identity.mismatches.length > 0);
    assert.equal(report.identity.mismatches[0].reason, 'missing');
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[I-E] V1-C1 integrity: extra file in the snapshot is surfaced by verifyStudioSnapshotHasNoExtraFiles', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    await installManagedStudio({ instanceRoot, sourceRoot: canonicalSourceRoot });
    // Add an extra file at a recorded-mandated path
    const extraPath = join(instanceRoot, 'managed', 'studio', STUDIO_PACKAGE_ID, 'extra-file.md');
    await writeFile(extraPath, '# extra\n', 'utf-8');

    const result = await verifyStudioSnapshotHasNoExtraFiles({ instanceRoot });
    assert.equal(result.ok, false);
    assert.ok(result.extraFiles && result.extraFiles.length > 0, 'at least one extra file detected');
    assert.ok(result.extraFiles.includes('extra-file.md'));
  } finally {
    await cleanAll(instanceRoot);
  }
});

test('[I-F] V1-C1 integrity: missing install record throws RECORD_NOT_FOUND', async () => {
  const instanceRoot = await mkTmp('instance-');
  try {
    await assert.rejects(
      () => verifyInstalledStudioIntegrity({ instanceRoot }),
      (err) => err.code === V1C1_STUDIO_INTEGRITY_ERROR_CODES.RECORD_NOT_FOUND,
    );
  } finally {
    await cleanAll(instanceRoot);
  }
});
