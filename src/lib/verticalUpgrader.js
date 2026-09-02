// W17 — src/lib/verticalUpgrader.js
// ============================================================================
// Managed Vertical Package Upgrader.
//
// W17 introduces EXPLICIT, package-level managed upgrade semantics for
// the VERTICAL package type. The upgrader is a CLOSED FLOW with a
// stage-validate-apply-rollback contract. It is invoked ONLY by an
// explicit operator action. It is NOT wired into init, repair,
// resolver, runtime, or finalCheck.
//
// Install (W13) vs Upgrade (W17) — boundary:
//   - W13 `installManagedVertical` is the FIRST install of a package
//     into a Client Instance. It refuses to overwrite an existing
//     installed package whose version differs (`INSTALLED_VERSION_CONFLICT`)
//     or whose snapshot identity differs at the same version
//     (`SAME_VERSION_CONTENT_CONFLICT`).
//   - W17 `upgradeManagedVertical` is the EXPLICIT move from one
//     installed version (or content identity) to another. It enforces
//     the same closed set of error codes for the same conflict shapes;
//     success means: a new install record AND a new upgrade-history
//     record; the prior installed bytes are NOT auto-pruned by the
//     upgrader (operators may keep them via the upgrade history or
//     delete them via a separate workflow).
//
// W17 is the FOUNDATION. It implements ONE package type (vertical).
// The infrastructure is generic enough that future waves (W18+ and
// later) may add Core/Studio/Adapters on top without re-architecting
// this module, but W17 itself does NOT add those installers.
//
// What W17 does NOT do (per directive §35–§38):
//   - does NOT auto-upgrade on init / reinit / repair / resolver /
//     runtime / finalCheck;
//   - does NOT touch governance (no candidate, decision, approval,
//     promotion) — upgrade of a managed package is orthogonal to the
//     governance layer;
//   - does NOT touch evidence (records/evidence) — those are
//     governance artifacts and survive an upgrade untouched;
//   - does NOT touch client project data (no migration, no rewrite);
//   - does NOT auto-prune runtime/ — W12 build records are preserved
//     across upgrade; W11 will produce a new build_ref next time it
//     is invoked because the installed artifacts changed.
//
// Upgrade record (deterministic):
//   {
//     schemaVersion: 1,
//     record_id: 'sha256:...',                 // content-addressed
//     package: { id, domain: 'vertical' },
//     from: { version, content_identity },
//     to:   { version, content_identity },
//     performed_at: <ISO-8601>,
//     installer: { name: 'creatio-os', version: '0.1.0' },
//   }
//
// The `record_id` is sha256 over a stable canonical string
//   `<package.id>|<from.version>|<from.content_identity>|<to.version>|<to.content_identity>`
// — so the record identity is reproducible and idempotent for the
// same upgrade transition.
// ============================================================================

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { createHash } from 'node:crypto';

import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import { contentAddress, packageIdentity, fileDigests } from './packageIdentity.js';
import {
  assertSafeVerticalId,
  VERTICAL_MANIFEST_FILENAME,
  MANAGED_VERTICALS_DIR,
  MANAGED_MANIFESTS_DIR,
  readInstallRecord,
  buildInstallRecord,
  W13_ERROR_CODES,
  W13_INSTALLER_VERSION,
  verifySnapshotIntegrity,
} from './verticalInstaller.js';
import { verifyInstalledVerticalIntegrity } from './verticalIntegrity.js';

// ---------------------------------------------------------------------------
// W17 version constants
// ---------------------------------------------------------------------------

export const W17_UPGRADER_VERSION = '0.2.0';
export const UPGRADE_HISTORY_DIR = 'upgrade-history';

// ---------------------------------------------------------------------------
// W17 closed error-code set (§43 of the W17 directive).
// Every error surfaced by the upgrader MUST be one of these codes.
// The shape is identical to W13's W13_ERROR_CODES for cross-checking
// but the codes themselves are distinct to keep the two flows
// independently observable in logs.
// ---------------------------------------------------------------------------

export const W17_ERROR_CODES = Object.freeze({
  NULL_INPUT: 'CREATIO_VERTICAL_UPGRADE_NULL_INPUT',
  NOT_INSTALLED: 'CREATIO_VERTICAL_UPGRADE_NOT_INSTALLED',
  CURRENT_INSTALLATION_INVALID: 'CREATIO_VERTICAL_UPGRADE_CURRENT_INSTALLATION_INVALID',
  TARGET_SOURCE_NOT_FOUND: 'CREATIO_VERTICAL_UPGRADE_TARGET_SOURCE_NOT_FOUND',
  TARGET_MANIFEST_INVALID: 'CREATIO_VERTICAL_UPGRADE_TARGET_MANIFEST_INVALID',
  PACKAGE_ID_MISMATCH: 'CREATIO_VERTICAL_UPGRADE_PACKAGE_ID_MISMATCH',
  ALREADY_CURRENT: 'CREATIO_VERTICAL_UPGRADE_ALREADY_CURRENT',
  SAME_VERSION_CONTENT_CONFLICT: 'CREATIO_VERTICAL_UPGRADE_SAME_VERSION_CONTENT_CONFLICT',
  VERSION_TRANSITION_INVALID: 'CREATIO_VERTICAL_UPGRADE_VERSION_TRANSITION_INVALID',
  STALE_UPGRADE_BASE: 'CREATIO_VERTICAL_UPGRADE_STALE_UPGRADE_BASE',
  STAGE_INVALID: 'CREATIO_VERTICAL_UPGRADE_STAGE_INVALID',
  APPLY_FAILED: 'CREATIO_VERTICAL_UPGRADE_APPLY_FAILED',
  ROLLBACK_FAILED: 'CREATIO_VERTICAL_UPGRADE_ROLLBACK_FAILED',
  UPGRADE_RECORD_CONFLICT: 'CREATIO_VERTICAL_UPGRADE_RECORD_CONFLICT',
  IO_ERROR: 'CREATIO_VERTICAL_UPGRADE_IO_ERROR',
});

function w17Error(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  err.detail = extra;
  return err;
}

// ---------------------------------------------------------------------------
// Path safety (re-asserted on the upgrader side; W13 owns the canonical
// checks but W17 must not trust an unverified target source).
// ---------------------------------------------------------------------------

function assertSafePackageMemberPath(p) {
  if (typeof p !== 'string' || p.length === 0) {
    throw w17Error(W17_ERROR_CODES.STAGE_INVALID, 'package member path must be a non-empty string');
  }
  if (p.includes('\0')) {
    throw w17Error(W17_ERROR_CODES.STAGE_INVALID, 'package member path must not contain NUL');
  }
  if (p.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(p)) {
    throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `package member path must not be absolute: ${p}`);
  }
  if (p.includes('\\')) {
    throw w17Error(W17_ERROR_CODES.STAGE_INVALID, 'package member path must use forward slashes only');
  }
  for (const seg of p.split('/')) {
    if (seg === '..') {
      throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `package member path contains an unsafe segment: ${p}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Source-side file loader (mirror of W13's; refuses symlinks per the
// W13 §39 preferred default).
// ---------------------------------------------------------------------------

async function loadTargetSourceFiles({ sourceRoot, members }) {
  const files = {};
  for (const rel of members) {
    assertSafePackageMemberPath(rel);
    const abs = join(sourceRoot, rel);
    const s = await stat(abs);
    if (s.isSymbolicLink()) {
      throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `target member is a symlink: ${rel}`);
    }
    if (!s.isFile()) {
      throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `target member is not a regular file: ${rel}`);
    }
    files[rel] = await readFile(abs);
  }
  return files;
}

// ---------------------------------------------------------------------------
// Membership extraction (mirror of W13's; the upgrader is a closed
// generic pipeline over a target manifest).
// ---------------------------------------------------------------------------

async function readTargetManifestMembership({ sourceRoot, manifest }) {
  const members = new Set();
  members.add(VERTICAL_MANIFEST_FILENAME);
  const surface = manifest.extension_surface || {};
  const pushPath = (p) => {
    if (typeof p !== 'string' || p.length === 0) return;
    members.add(stripCanonicalRoot(p) || p);
  };
  if (surface.blueprint) pushPath(surface.blueprint.path);
  if (surface.state_machine) pushPath(surface.state_machine.path);
  if (surface.workflow) pushPath(surface.workflow.path);
  if (Array.isArray(surface.contracts)) for (const c of surface.contracts) pushPath(c && c.path);
  if (Array.isArray(surface.registries)) for (const r of surface.registries) pushPath(r && r.path);
  for (const m of Array.from(members)) {
    if (m !== VERTICAL_MANIFEST_FILENAME) assertSafePackageMemberPath(m);
  }
  // Bindings: bounded walk of <sourceRoot>/bindings/*.binding.yaml.
  const bindingsDir = join(sourceRoot, 'bindings');
  let bindingEntries = [];
  try {
    bindingEntries = await (await import('node:fs/promises')).readdir(bindingsDir);
  } catch (err) {
    if (err && err.code !== 'ENOENT') throw err;
  }
  for (const name of bindingEntries) {
    if (name.endsWith('.binding.yaml')) {
      members.add(join('bindings', name));
    }
  }
  return Array.from(members).sort();
}

function stripCanonicalRoot(p) {
  const idx = p.indexOf('verticals/');
  if (idx === -1) return null;
  const after = p.slice(idx + 'verticals/'.length);
  const slash = after.indexOf('/');
  if (slash === -1) return null;
  return after.slice(slash + 1);
}

// ---------------------------------------------------------------------------
// Version transition rule (§12, §13, §14 of the W17 directive).
//   - Same version + same content identity   -> ALREADY_CURRENT (no-op).
//   - Same version + different content       -> SAME_VERSION_CONTENT_CONFLICT.
//   - Different version (lexical), no constraint on direction -> must be
//     a forward transition by lexical order; equal is no-op. The
//     upgrader accepts a strictly-greater lexical version OR an equal
//     version with a different content identity. A strictly-lesser
//     lexical version is rejected as VERSION_TRANSITION_INVALID
//     (downgrade is not supported in W17).
// ---------------------------------------------------------------------------

function compareVersions(a, b) {
  if (a === b) return 0;
  if (typeof a !== 'string' || typeof b !== 'string') {
    throw w17Error(W17_ERROR_CODES.VERSION_TRANSITION_INVALID,
      `version comparison requires string versions; got ${typeof a} vs ${typeof b}`);
  }
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// Upgrade record identity — deterministic, content-addressed, derived
// solely from (package id, from version, from content identity, to
// version, to content identity). Re-deriving the same upgrade must
// produce the same record id.
// ---------------------------------------------------------------------------

export function deriveUpgradeRecordIdentity({ packageId, from, to }) {
  const material = [
    packageId,
    from.version,
    from.content_identity,
    to.version,
    to.content_identity,
  ].join('|');
  return contentAddress(material);
}

function buildUpgradeRecord({ packageId, from, to, performedAt, installerVersion }) {
  const record_id = deriveUpgradeRecordIdentity({ packageId, from, to });
  return {
    schemaVersion: 1,
    record_id,
    package: { id: packageId, domain: 'vertical' },
    from: { version: from.version, content_identity: from.content_identity },
    to: { version: to.version, content_identity: to.content_identity },
    performed_at: performedAt,
    installer: { name: 'creatio-os', version: installerVersion || W17_UPGRADER_VERSION },
  };
}

// ---------------------------------------------------------------------------
// Stage + validate (mirror of W13 stageAndInstall but isolated as the
// upgrade-step so the apply step can be retried independently).
// ---------------------------------------------------------------------------

async function stageTarget({
  instanceRoot, verticalId, sourceFiles, manifestBytes,
}) {
  const targetDir = join(instanceRoot, MANAGED_VERTICALS_DIR, verticalId);
  const parentDir = join(instanceRoot, MANAGED_VERTICALS_DIR);
  if (!targetDir.startsWith(parentDir + sep) && targetDir !== parentDir) {
    throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `target path escapes managed root: ${targetDir}`);
  }
  const stageDir = join(
    instanceRoot,
    MANAGED_VERTICALS_DIR,
    `_stage_${verticalId}_${process.pid}_${Date.now()}_upgrade`,
  );
  await mkdir(stageDir, { recursive: true });
  try {
    await writeFile(join(stageDir, VERTICAL_MANIFEST_FILENAME), manifestBytes);
    for (const rel of Object.keys(sourceFiles).sort()) {
      const dest = join(stageDir, rel);
      if (!dest.startsWith(stageDir + sep) && dest !== stageDir) {
        throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `staged member escapes stage root: ${rel}`);
      }
      await mkdir(join(dest, '..'), { recursive: true });
      await writeFile(dest, sourceFiles[rel]);
    }
    const staged = await readStageTree(stageDir);
    const stagedIdentity = packageIdentity(staged);
    const expectedIdentity = packageIdentity({
      [VERTICAL_MANIFEST_FILENAME]: manifestBytes,
      ...sourceFiles,
    });
    if (stagedIdentity !== expectedIdentity) {
      throw w17Error(
        W17_ERROR_CODES.STAGE_INVALID,
        `staged snapshot identity mismatch: ${stagedIdentity} vs ${expectedIdentity}`,
      );
    }
    return { stageDir, targetDir, stagedIdentity: expectedIdentity };
  } catch (err) {
    // If staging itself fails, clean up the stage dir to avoid
    // leaving partial managed content behind.
    try { await (await import('node:fs/promises')).rm(stageDir, { recursive: true, force: true }); }
    catch {}
    throw err;
  }
}

async function readStageTree(root) {
  const { readdir, readFile: rf } = await import('node:fs/promises');
  const out = {};
  async function walk(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = join(dir, e.name);
      if (e.isDirectory()) await walk(full, prefix ? `${prefix}/${e.name}` : e.name);
      else if (e.isFile()) {
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        out[rel] = await rf(full);
      } else {
        throw w17Error(W17_ERROR_CODES.STAGE_INVALID, `staged entry is not a regular file: ${prefix}/${e.name}`);
      }
    }
  }
  await walk(root, '');
  return out;
}

// ---------------------------------------------------------------------------
// Apply: move stage over the previous snapshot. The previous snapshot
// is first copied to a sibling `_prev_<id>_<ts>` directory so that
// ROLLBACK can restore it on apply failure. The `_prev_*` is removed
// after a successful apply (it does not persist as a managed file).
// ---------------------------------------------------------------------------

async function snapshotCurrent({ instanceRoot, verticalId }) {
  const prev = join(
    instanceRoot,
    MANAGED_VERTICALS_DIR,
    `_prev_${verticalId}_${process.pid}_${Date.now()}`,
  );
  const target = join(instanceRoot, MANAGED_VERTICALS_DIR, verticalId);
  const { cp, rm } = await import('node:fs/promises');
  try {
    await cp(target, prev, { recursive: true });
    return prev;
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function removePrev(prev) {
  if (!prev) return;
  const { rm } = await import('node:fs/promises');
  try { await rm(prev, { recursive: true, force: true }); } catch {}
}

async function applyStageToFinal({ stageDir, targetDir, prevBackup }) {
  const { rm, rename } = await import('node:fs/promises');
  try {
    await rm(targetDir, { recursive: true, force: true });
    await rename(stageDir, targetDir);
  } catch (err) {
    // ROLLBACK: if the previous backup exists, restore it.
    if (prevBackup) {
      try {
        await rm(targetDir, { recursive: true, force: true });
        await rename(prevBackup, targetDir);
      } catch (rollbackErr) {
        const e = w17Error(
          W17_ERROR_CODES.ROLLBACK_FAILED,
          `apply failed AND rollback failed: apply=${err.message}; rollback=${rollbackErr.message}`,
        );
        throw e;
      }
    }
    throw w17Error(
      W17_ERROR_CODES.APPLY_FAILED,
      `apply failed (snapshot NOT moved): ${err.message}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Read/write helpers for the install record + upgrade history.
// ---------------------------------------------------------------------------

async function writeInstallRecordSafe({ instanceRoot, record }) {
  const p = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${record.id}.json`);
  await mkdir(join(instanceRoot, MANAGED_MANIFESTS_DIR), { recursive: true });
  await writeFile(p, JSON.stringify(record, null, 2), 'utf-8');
  return p;
}

async function writeUpgradeHistoryRecord({ instanceRoot, record }) {
  const dir = join(instanceRoot, MANAGED_MANIFESTS_DIR, UPGRADE_HISTORY_DIR);
  await mkdir(dir, { recursive: true });
  const safeId = record.package.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const file = `${safeId}-${record.record_id.replace(/[^a-zA-Z0-9_:-]/g, '_')}.json`;
  const p = join(dir, file);
  await writeFile(p, JSON.stringify(record, null, 2), 'utf-8');
  return p;
}

// ---------------------------------------------------------------------------
// Top-level: upgradeManagedVertical (§42 of the W17 directive).
// ---------------------------------------------------------------------------

/**
 * Explicitly upgrade a managed VERTICAL package from one installed
 * version (or content identity) to another.
 *
 * @param {object} args
 * @param {string} args.instanceRoot   Client Instance root.
 * @param {string} args.sourceRoot     Canonical source root (must
 *                                     contain <sourceRoot>/<id>/manifest.creatio-vertical.json).
 * @param {string} args.verticalId     The id to upgrade.
 * @param {string} [args.installerVersion]
 * @param {string} [args.now]          ISO-8601 timestamp (test seam).
 *
 * Returns the new install record (mirroring `installManagedVertical`).
 * On success also writes a deterministic upgrade-history record to
 * `managed/manifests/upgrade-history/<id>-<record_id>.json`.
 *
 * Throws an Error with one of the W17_ERROR_CODES values.
 */
export async function upgradeManagedVertical({
  instanceRoot,
  sourceRoot,
  verticalId,
  installerVersion,
  now,
}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw w17Error(W17_ERROR_CODES.NULL_INPUT, 'upgradeManagedVertical: instanceRoot is required');
  }
  if (typeof sourceRoot !== 'string' || sourceRoot.length === 0) {
    throw w17Error(W17_ERROR_CODES.NULL_INPUT, 'upgradeManagedVertical: sourceRoot is required');
  }
  const safeId = assertSafeVerticalId(verticalId);

  // -- 1) Read the current install record. --
  const current = await readInstallRecord({ instanceRoot, verticalId: safeId });
  if (!current) {
    throw w17Error(
      W17_ERROR_CODES.NOT_INSTALLED,
      `vertical ${safeId} is not installed; use installManagedVertical first`,
    );
  }

  // -- 2) Verify the current snapshot is intact BEFORE we touch
  //       anything. Drift on the current base means the upgrade
  //       would be operating on a non-trustworthy base. --
  const currentIntegrity = await verifyInstalledVerticalIntegrity({
    instanceRoot, verticalId: safeId,
  });
  if (!currentIntegrity.ok) {
    throw w17Error(
      W17_ERROR_CODES.CURRENT_INSTALLATION_INVALID,
      `current installation has ${currentIntegrity.mismatches.length} mismatch(es); repair first`,
      { mismatches: currentIntegrity.mismatches },
    );
  }

  // -- 3) Read + validate the target manifest. --
  const sourcePackageDir = join(sourceRoot, safeId);
  const manifestPath = join(sourcePackageDir, VERTICAL_MANIFEST_FILENAME);
  let manifestBytes;
  try {
    manifestBytes = await readFile(manifestPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw w17Error(
        W17_ERROR_CODES.TARGET_SOURCE_NOT_FOUND,
        `vertical manifest not found at ${manifestPath}`,
      );
    }
    throw w17Error(W17_ERROR_CODES.IO_ERROR, `failed to read target manifest: ${err.message}`);
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf-8'));
  } catch (err) {
    throw w17Error(
      W17_ERROR_CODES.TARGET_MANIFEST_INVALID,
      `target manifest is not valid JSON: ${err.message}`,
    );
  }
  if (manifest.vertical_id !== safeId) {
    throw w17Error(
      W17_ERROR_CODES.PACKAGE_ID_MISMATCH,
      `target manifest vertical_id (${manifest.vertical_id}) does not match requested id (${safeId})`,
    );
  }
  const v = validateVerticalManifest(manifest);
  if (!v.ok) {
    throw w17Error(
      W17_ERROR_CODES.TARGET_MANIFEST_INVALID,
      `target manifest fails W4 contract: ${v.reason}`,
    );
  }

  // -- 4) Compute the target content identity using W13 rules. --
  const members = await readTargetManifestMembership({
    sourceRoot: sourcePackageDir, manifest,
  });
  const targetSourceFiles = await loadTargetSourceFiles({
    sourceRoot: sourcePackageDir, members,
  });
  const targetContentIdentity = packageIdentity({
    [VERTICAL_MANIFEST_FILENAME]: manifestBytes,
    ...targetSourceFiles,
  });
  const targetVersion = manifest.vertical_version;

  // -- 5) Detect ALREADY_CURRENT + SAME_VERSION_CONTENT_CONFLICT. --
  if (current.version === targetVersion && current.content_identity === targetContentIdentity) {
    throw w17Error(
      W17_ERROR_CODES.ALREADY_CURRENT,
      `version ${targetVersion} with content ${targetContentIdentity} is already installed`,
    );
  }
  if (current.version === targetVersion && current.content_identity !== targetContentIdentity) {
    throw w17Error(
      W17_ERROR_CODES.SAME_VERSION_CONTENT_CONFLICT,
      `version ${targetVersion} is already installed with a different snapshot identity; W17 upgrade path cannot mutate content at the same version without a version transition`,
      {
        installedIdentity: current.content_identity,
        incomingIdentity: targetContentIdentity,
      },
    );
  }

  // -- 6) Validate version transition direction. --
  const cmp = compareVersions(targetVersion, current.version);
  if (cmp < 0) {
    throw w17Error(
      W17_ERROR_CODES.VERSION_TRANSITION_INVALID,
      `target version ${targetVersion} is less than installed version ${current.version}; downgrade is not supported in W17`,
      { from: current.version, to: targetVersion },
    );
  }

  // -- 7) Stage target bytes. --
  const { stageDir, targetDir } = await stageTarget({
    instanceRoot,
    verticalId: safeId,
    sourceFiles: targetSourceFiles,
    manifestBytes,
  });

  // -- 8) Take a backup of the current snapshot for rollback. --
  const prevBackup = await snapshotCurrent({ instanceRoot, verticalId: safeId });

  // -- 9) Revalidate the current base IMMEDIATELY before apply
  //       (operator may have mutated managed/ between integrity
  //       check in step 2 and now). If drift appeared, we must
  //       refuse and clean up the stage + prev backup. --
  const revalidate = await verifyInstalledVerticalIntegrity({
    instanceRoot, verticalId: safeId,
  });
  if (!revalidate.ok) {
    // Stage is no longer needed — clean up. Prev backup kept (it
    // matches the now-current on-disk state).
    try { await (await import('node:fs/promises')).rm(stageDir, { recursive: true, force: true }); }
    catch {}
    throw w17Error(
      W17_ERROR_CODES.STALE_UPGRADE_BASE,
      `current installation drifted between pre-check and apply; aborting upgrade`,
      { mismatches: revalidate.mismatches },
    );
  }

  // -- 10) Apply: move stage over previous snapshot. --
  try {
    await applyStageToFinal({ stageDir, targetDir, prevBackup });
  } catch (err) {
    // On APPLY_FAILED or ROLLBACK_FAILED, the rollback path has
    // already attempted to restore the previous snapshot inside
    // applyStageToFinal. We surface the error verbatim and DO NOT
    // write any history record.
    throw err;
  }

  // -- 11) Verify the freshly-installed snapshot. --
  const freshRecord = buildInstallRecord({
    verticalId: safeId,
    manifest,
    manifestBytes,
    sourceFiles: targetSourceFiles,
    sourceRef: `local-fs://${sourcePackageDir}`,
    installerVersion: installerVersion || W17_UPGRADER_VERSION,
    now: now || new Date().toISOString(),
  });
  const freshCheck = await verifySnapshotIntegrity({
    instanceRoot, record: freshRecord,
  });
  if (!freshCheck.ok) {
    // This should not happen — stage and post-apply bytes should
    // match the built record. But if it does, refuse to write a
    // success record.
    throw w17Error(
      W17_ERROR_CODES.STAGE_INVALID,
      `post-apply snapshot integrity check failed`,
      { mismatches: freshCheck.mismatches },
    );
  }

  // -- 12) Write the new install record. --
  await writeInstallRecordSafe({ instanceRoot, record: freshRecord });

  // -- 13) Write the upgrade history record. --
  const performedAt = now || new Date().toISOString();
  const historyRecord = buildUpgradeRecord({
    packageId: safeId,
    from: { version: current.version, content_identity: current.content_identity },
    to: { version: freshRecord.version, content_identity: freshRecord.content_identity },
    performedAt,
    installerVersion,
  });
  await writeUpgradeHistoryRecord({ instanceRoot, record: historyRecord });

  // -- 14) Apply succeeded. Remove the `_prev_*` snapshot — it has
  //     served its rollback purpose. Leaving it behind would
  //     pollute the managed tree and confuse W11 registry scans.
  await removePrev(prevBackup);

  return {
    ...freshRecord,
    upgrade: {
      record_id: historyRecord.record_id,
      from: historyRecord.from,
      to: historyRecord.to,
      performed_at: historyRecord.performed_at,
    },
  };
}

// ---------------------------------------------------------------------------
// Read the upgrade history for one package, sorted by performed_at
// ascending. Used by tests + future operator tooling.
// ---------------------------------------------------------------------------

export async function readUpgradeHistory({ instanceRoot, verticalId }) {
  const safeId = assertSafeVerticalId(verticalId);
  const dir = join(instanceRoot, MANAGED_MANIFESTS_DIR, UPGRADE_HISTORY_DIR);
  const { readdir, readFile: rf } = await import('node:fs/promises');
  let entries;
  try {
    entries = await readdir(dir);
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
  const out = [];
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    if (!name.startsWith(`${safeId}-`)) continue;
    try {
      const raw = await rf(join(dir, name), 'utf-8');
      const obj = JSON.parse(raw);
      if (obj && obj.package && obj.package.id === safeId) out.push(obj);
    } catch (err) {
      throw w17Error(W17_ERROR_CODES.IO_ERROR, `failed to read upgrade history ${name}: ${err.message}`);
    }
  }
  out.sort((a, b) => (a.performed_at < b.performed_at ? -1 : 1));
  return out;
}
