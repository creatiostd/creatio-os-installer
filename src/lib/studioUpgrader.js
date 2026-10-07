// V1-C1 — src/lib/studioUpgrader.js
// ============================================================================
// Managed Studio Package Upgrader.
//
// V1-C1 introduces EXPLICIT, package-level managed upgrade semantics
// for the STUDIO package type. The upgrader is a CLOSED FLOW with a
// stage-validate-apply-rollback contract. It is invoked ONLY by an
// explicit operator action. It is NOT wired into init, repair,
// resolver, runtime, or finalCheck.
//
// Install (V1-C1) vs Upgrade (V1-C1) — boundary:
//   - V1-C1 `installManagedStudio` (in studioInstaller.js) is the
//     FIRST install of a package into a Client Instance. It refuses
//     to overwrite an existing installed package whose version
//     differs (`INSTALLED_VERSION_CONFLICT`) or whose snapshot
//     identity differs at the same version
//     (`SAME_VERSION_CONTENT_CONFLICT`).
//   - V1-C1 `upgradeManagedStudio` is the EXPLICIT move from one
//     installed version (or content identity) to another. It
//     enforces the same closed set of error codes for the same
//     conflict shapes; success means: a new install record AND a
//     new upgrade-history record; the prior installed bytes are
//     preserved on disk as a `_prev_*` marker (W17 convention) and
//     recorded in the upgrade history. The prior bytes are NOT
//     auto-pruned by the upgrader.
//
// Identity model:
//   - The Studio package id is the closed constant 'studio'.
//   - The version is read from `manifest.version` in
//     studio/MANIFEST.yaml. There is no separate `vertical_version`
//     (the closed shape is one canonical `manifest.version`).
//   - The content identity is the deterministic SHA-256 of the
//     sorted-path file-digest list, with the manifest prepended
//     (W13 convention).
//
// Stage/apply/rollback:
//   - stage dir:   <instanceRoot>/managed/studio/_stage_<id>_<pid>_<ts>
//   - prev dir:    <instanceRoot>/managed/studio/_prev_<id>_<pid>_<ts>
//   - final dir:   <instanceRoot>/managed/studio/<id>
//   - install record: <instanceRoot>/managed/manifests/<id>.json
//   - upgrade history: <instanceRoot>/managed/studio/upgrade-history/<id>-<ts>.json
//
// Errors:
//   The closed error code set mirrors W17's shape but uses the
//   `CREATIO_STUDIO_UPGRADE_` prefix. Codes:
//     NULL_INPUT, NOT_INSTALLED, CURRENT_INSTALLATION_INVALID,
//     TARGET_SOURCE_NOT_FOUND, TARGET_MANIFEST_INVALID,
//     PACKAGE_ID_MISMATCH, ALREADY_CURRENT,
//     SAME_VERSION_CONTENT_CONFLICT, VERSION_TRANSITION_INVALID,
//     STALE_UPGRADE_BASE, STAGE_INVALID, APPLY_FAILED,
//     ROLLBACK_FAILED, UPGRADE_RECORD_CONFLICT, IO_ERROR.
// ============================================================================

import { mkdir, readFile, writeFile, stat, readdir, rename, rm } from 'node:fs/promises';
import { join, sep } from 'node:path';

import {
  contentAddress,
  packageIdentity,
  fileDigests,
} from './packageIdentity.js';
import {
  STUDIO_PACKAGE_ID,
  STUDIO_MANIFEST_FILENAME,
  MANAGED_STUDIO_DIR,
  MANAGED_MANIFESTS_DIR,
  readStudioInstallRecord,
  V1C1_STUDIO_ERROR_CODES,
  OWNERSHIP_FILESYSTEM,
  OWNERSHIP_IMPLEMENTATION,
  RECORD_DOMAIN_STUDIO,
  RECORD_CLASSIFICATION_STUDIO,
  V1C1_STUDIO_INSTALLER_VERSION,
  parseStudioManifest,
  assertSafeRelativeMember,
} from './studioInstaller.js';

// ---------------------------------------------------------------------------
// V1-C1 closed constants.
// ---------------------------------------------------------------------------

export const V1C1_STUDIO_UPGRADER_VERSION = '0.1.0';
export const UPGRADE_HISTORY_DIR = 'upgrade-history';

// ---------------------------------------------------------------------------
// V1-C1 closed error-code set (mirrors W17 shape).
// ---------------------------------------------------------------------------

export const V1C1_STUDIO_UPGRADE_ERROR_CODES = Object.freeze({
  NULL_INPUT: 'CREATIO_STUDIO_UPGRADE_NULL_INPUT',
  NOT_INSTALLED: 'CREATIO_STUDIO_UPGRADE_NOT_INSTALLED',
  CURRENT_INSTALLATION_INVALID: 'CREATIO_STUDIO_UPGRADE_CURRENT_INSTALLATION_INVALID',
  TARGET_SOURCE_NOT_FOUND: 'CREATIO_STUDIO_UPGRADE_TARGET_SOURCE_NOT_FOUND',
  TARGET_MANIFEST_INVALID: 'CREATIO_STUDIO_UPGRADE_TARGET_MANIFEST_INVALID',
  PACKAGE_ID_MISMATCH: 'CREATIO_STUDIO_UPGRADE_PACKAGE_ID_MISMATCH',
  ALREADY_CURRENT: 'CREATIO_STUDIO_UPGRADE_ALREADY_CURRENT',
  SAME_VERSION_CONTENT_CONFLICT: 'CREATIO_STUDIO_UPGRADE_SAME_VERSION_CONTENT_CONFLICT',
  VERSION_TRANSITION_INVALID: 'CREATIO_STUDIO_UPGRADE_VERSION_TRANSITION_INVALID',
  STALE_UPGRADE_BASE: 'CREATIO_STUDIO_UPGRADE_STALE_UPGRADE_BASE',
  STAGE_INVALID: 'CREATIO_STUDIO_UPGRADE_STAGE_INVALID',
  APPLY_FAILED: 'CREATIO_STUDIO_UPGRADE_APPLY_FAILED',
  ROLLBACK_FAILED: 'CREATIO_STUDIO_UPGRADE_ROLLBACK_FAILED',
  UPGRADE_RECORD_CONFLICT: 'CREATIO_STUDIO_UPGRADE_UPGRADE_RECORD_CONFLICT',
  IO_ERROR: 'CREATIO_STUDIO_UPGRADE_IO_ERROR',
});

function v1c1UpgradeError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  for (const k of Object.keys(extra)) err[k] = extra[k];
  return err;
}

// ---------------------------------------------------------------------------
// Path safety (re-asserted on the upgrader side; V1-C1 owns the
// canonical checks but V1-C1 must not trust an unverified target
// source).
// ---------------------------------------------------------------------------

function assertSafePackageMemberPath(p) {
  if (typeof p !== 'string' || p.length === 0) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, 'package member path must be a non-empty string');
  }
  if (p.includes('\0')) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, 'package member path must not contain NUL');
  }
  if (p.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(p)) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `package member path must not be absolute: ${p}`);
  }
  if (p.includes('\\')) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, 'package member path must use forward slashes only');
  }
  for (const seg of p.split('/')) {
    if (seg === '..') {
      throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `package member path contains an unsafe segment: ${p}`);
    }
    if (seg.startsWith('_stage_') || seg.startsWith('_prev_')) {
      throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `package member path contains a reserved prefix: ${p}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Source-side file loader.
// ---------------------------------------------------------------------------

async function loadTargetSourceFiles({ sourceRoot, members }) {
  const files = {};
  for (const rel of members) {
    assertSafePackageMemberPath(rel);
    const abs = join(sourceRoot, rel);
    let s;
    try {
      s = await stat(abs);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        throw v1c1UpgradeError(
          V1C1_STUDIO_UPGRADE_ERROR_CODES.TARGET_SOURCE_NOT_FOUND,
          `target source member not found: ${rel}`,
        );
      }
      throw v1c1UpgradeError(
        V1C1_STUDIO_UPGRADE_ERROR_CODES.IO_ERROR,
        `failed to stat target member ${rel}: ${err.message}`,
      );
    }
    if (s.isSymbolicLink()) {
      throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `target member is a symlink: ${rel}`);
    }
    if (!s.isFile()) {
      throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `target member is not a regular file: ${rel}`);
    }
    files[rel] = await readFile(abs);
  }
  return files;
}

// ---------------------------------------------------------------------------
// Walk source root to discover package members. Same discipline as the
// installer: regular files only, no symlinks, no dotfile dirs.
// ---------------------------------------------------------------------------

async function discoverStudioSourceMembers({ sourceRoot }) {
  const members = new Set();
  members.add(STUDIO_MANIFEST_FILENAME);
  const excludedDirs = new Set([
    'node_modules',
    '__pycache__',
    '.git',
    '.idea',
    '.vscode',
    '.DS_Store',
    'Thumbs.db',
  ]);

  // Closed Studio member suffix set (mirror of installer's).
  const allowedSuffixes = [
    '.md',
    '.yaml',
    '.yml',
    '.json',
    '.binding.yaml',
    '.binding.yml',
    '.agent.yaml',
    '.agent.yml',
    '.contract.json',
    '.context-candidate.json',
    '.context-template.md',
    '.method.md',
    '.standard.md',
    '.registry.json',
    '.workflow.md',
  ];

  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        throw v1c1UpgradeError(
          V1C1_STUDIO_UPGRADE_ERROR_CODES.TARGET_SOURCE_NOT_FOUND,
          `target source root not found: ${dir}`,
        );
      }
      throw err;
    }
    for (const e of entries) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      const full = join(dir, e.name);
      if (e.isSymbolicLink()) {
        throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `target member is a symlink: ${rel}`);
      }
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || excludedDirs.has(e.name) || e.name.startsWith('_stage_') || e.name.startsWith('_prev_')) {
          continue;
        }
        await walk(full, rel);
      } else if (e.isFile()) {
        if (rel === STUDIO_MANIFEST_FILENAME) {
          members.add(rel);
          continue;
        }
        if (rel === '.DS_Store' || rel === 'Thumbs.db') continue;
        if (rel.endsWith('.swp') || rel.endsWith('~')) continue;
        if (!allowedSuffixes.some((s) => rel.endsWith(s))) continue;
        members.add(rel);
      } else {
        throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `target member is not a regular file or directory: ${rel}`);
      }
    }
  }
  await walk(sourceRoot, '');
  return members;
}

// ---------------------------------------------------------------------------
// Stage: copy source members into a _stage_ dir under managed/studio/.
// The stage dir is the only place we write to until validate succeeds.
// ---------------------------------------------------------------------------

async function stageStudioTargetFiles({ instanceRoot, sourceRoot, members, stageDir }) {
  if (!stageDir.startsWith(join(instanceRoot, MANAGED_STUDIO_DIR))) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `stage path escapes managed studio root: ${stageDir}`);
  }
  await mkdir(stageDir, { recursive: true });
  for (const rel of members) {
    assertSafePackageMemberPath(rel);
    const src = join(sourceRoot, rel);
    const dst = join(stageDir, rel);
    if (!dst.startsWith(stageDir + sep) && dst !== stageDir) {
      throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID, `staged member escapes stage root: ${rel}`);
    }
    const bytes = await readFile(src);
    const dstParent = dst.slice(0, dst.length - rel.split('/').pop().length - 1);
    await mkdir(dstParent, { recursive: true });
    await writeFile(dst, bytes);
  }
}

// ---------------------------------------------------------------------------
// Build a new install record for the upgraded state (mirror of the
// installer's buildStudioInstallRecord; identical shape).
// ---------------------------------------------------------------------------

function buildStudioInstallRecordAfterUpgrade({
  manifest,
  manifestBytes,
  sourceFiles,
  sourceRef,
  now,
  previousRecord,
}) {
  const allFiles = {
    [STUDIO_MANIFEST_FILENAME]: manifestBytes,
    ...sourceFiles,
  };
  const packageFiles = fileDigests(allFiles);
  const snapshotIdentity = packageIdentity(allFiles);
  return Object.freeze({
    schemaVersion: 1,
    id: STUDIO_PACKAGE_ID,
    package: STUDIO_PACKAGE_ID,
    domain: RECORD_DOMAIN_STUDIO,
    classification: RECORD_CLASSIFICATION_STUDIO,
    version: manifest.version,
    manifest_schema_version: manifest.schema_version || '1',
    content_identity: snapshotIdentity,
    manifest_identity: contentAddress(manifestBytes),
    source_ref: sourceRef,
    package_files: Object.freeze(packageFiles),
    package_metadata: Object.freeze({
      layer: manifest.layer,
      status: manifest.status,
      extension_bindings: Object.freeze(
        Object.fromEntries(
          Object.entries(manifest.extensionBindings || {}).map(([k, v]) => [
            k,
            Object.freeze({ ...v }),
          ]),
        ),
      ),
    }),
    ownership: Object.freeze({
      implementation: OWNERSHIP_IMPLEMENTATION,
      filesystem: OWNERSHIP_FILESYSTEM,
    }),
    installer: Object.freeze({ name: 'creatio-os', version: V1C1_STUDIO_INSTALLER_VERSION }),
    installer_version: V1C1_STUDIO_INSTALLER_VERSION,
    upgrader: Object.freeze({ name: 'creatio-os', version: V1C1_STUDIO_UPGRADER_VERSION }),
    upgrader_version: V1C1_STUDIO_UPGRADER_VERSION,
    previous: previousRecord
      ? Object.freeze({
          version: previousRecord.version,
          content_identity: previousRecord.content_identity,
          installedAt: previousRecord.installedAt,
        })
      : null,
    path: join(MANAGED_STUDIO_DIR, STUDIO_PACKAGE_ID),
    installedAt: previousRecord ? previousRecord.installedAt : now,
    updatedAt: now,
  });
}

// ---------------------------------------------------------------------------
// Upgrade history writer.
// ---------------------------------------------------------------------------

async function writeUpgradeHistory({ instanceRoot, record, previousRecord, stageDirUsed, prevDirUsed, now }) {
  const dir = join(instanceRoot, MANAGED_STUDIO_DIR, UPGRADE_HISTORY_DIR);
  await mkdir(dir, { recursive: true });
  const ts = (now || new Date().toISOString()).replace(/[:.]/g, '-');
  const file = join(dir, `${STUDIO_PACKAGE_ID}-${ts}.json`);
  const payload = Object.freeze({
    schemaVersion: 1,
    id: STUDIO_PACKAGE_ID,
    package: STUDIO_PACKAGE_ID,
    domain: RECORD_DOMAIN_STUDIO,
    classification: RECORD_CLASSIFICATION_STUDIO,
    performed_at: now || new Date().toISOString(),
    upgrader_version: V1C1_STUDIO_UPGRADER_VERSION,
    from: previousRecord
      ? Object.freeze({ version: previousRecord.version, content_identity: previousRecord.content_identity })
      : null,
    to: Object.freeze({ version: record.version, content_identity: record.content_identity }),
    stage_dir: stageDirUsed,
    prev_dir: prevDirUsed,
    path: record.path,
  });
  await writeFile(file, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
  return file;
}

// ---------------------------------------------------------------------------
// Public entrypoint: upgradeManagedStudio.
// ---------------------------------------------------------------------------

/**
 * Upgrade the installed Studio package from the current installed
 * version (if any) to the version present in the given source root.
 *
 *   - If no install record exists, throws `NOT_INSTALLED` (use
 *     `installManagedStudio` for the first install).
 *   - If source version equals current version AND content identities
 *     match, throws `ALREADY_CURRENT` (no-op).
 *   - If source version equals current version but content identities
 *     differ, throws `SAME_VERSION_CONTENT_CONFLICT`.
 *   - If source version differs from current, applies the new
 *     snapshot via the stage/apply/rollback pipeline. On success
 *     writes a new install record and attempts an upgrade-history record.
 *     A history write failure returns a warning without rolling back the
 *     already applied package. Warnings describe this invocation only.
 *
 * @param {object} args
 * @param {string} args.instanceRoot
 * @param {string} args.sourceRoot
 * @param {string} [args.studioId]  Closed constant 'studio'.
 * @param {string} [args.now]       ISO-8601 timestamp (test seam).
 */
export async function upgradeManagedStudio({
  instanceRoot,
  sourceRoot,
  studioId = STUDIO_PACKAGE_ID,
  now = null,
} = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.NULL_INPUT, 'upgradeManagedStudio: instanceRoot is required');
  }
  if (typeof sourceRoot !== 'string' || sourceRoot.length === 0) {
    throw v1c1UpgradeError(V1C1_STUDIO_UPGRADE_ERROR_CODES.NULL_INPUT, 'upgradeManagedStudio: sourceRoot is required');
  }
  if (studioId !== STUDIO_PACKAGE_ID) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.PACKAGE_ID_MISMATCH,
      `upgradeManagedStudio: studioId must be ${STUDIO_PACKAGE_ID} (closed constant)`,
    );
  }

  // 1) Read current install record.
  const previousRecord = await readStudioInstallRecord({ instanceRoot });
  if (!previousRecord) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.NOT_INSTALLED,
      `no install record for ${STUDIO_PACKAGE_ID}; use installManagedStudio for the first install`,
    );
  }
  // Verify the current install matches the closed package id.
  if (previousRecord.id !== STUDIO_PACKAGE_ID) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.CURRENT_INSTALLATION_INVALID,
      `current install record is for id=${previousRecord.id}, expected ${STUDIO_PACKAGE_ID}`,
    );
  }

  // 2) Read the target manifest.
  const targetManifestPath = join(sourceRoot, STUDIO_MANIFEST_FILENAME);
  let targetManifestBytes;
  try {
    targetManifestBytes = await readFile(targetManifestPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw v1c1UpgradeError(
        V1C1_STUDIO_UPGRADE_ERROR_CODES.TARGET_SOURCE_NOT_FOUND,
        `target source manifest not found: ${targetManifestPath}`,
      );
    }
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.IO_ERROR,
      `failed to read target manifest: ${err.message}`,
    );
  }
  let targetManifest;
  try {
    targetManifest = parseStudioManifest(targetManifestBytes.toString('utf-8'));
  } catch (err) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.TARGET_MANIFEST_INVALID,
      `target manifest is invalid: ${err.message}`,
    );
  }
  if (targetManifest.layer !== null && targetManifest.layer !== 'studio') {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.TARGET_MANIFEST_INVALID,
      `target manifest layer must be 'studio' (got ${JSON.stringify(targetManifest.layer)})`,
    );
  }

  // 3) Already-current check.
  const targetAllFiles = { [STUDIO_MANIFEST_FILENAME]: targetManifestBytes, ...Object.create(null) };
  const targetMembers = await discoverStudioSourceMembers({ sourceRoot });
  const targetSourceFiles = await loadTargetSourceFiles({ sourceRoot, members: targetMembers });
  for (const [k, v] of Object.entries(targetSourceFiles)) targetAllFiles[k] = v;
  const targetIdentity = packageIdentity(targetAllFiles);
  if (targetManifest.version === previousRecord.version && targetIdentity === previousRecord.content_identity) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.ALREADY_CURRENT,
      `installed ${STUDIO_PACKAGE_ID}@${previousRecord.version} is already current`,
      {
        installedVersion: previousRecord.version,
        installedIdentity: previousRecord.content_identity,
      },
    );
  }
  if (targetManifest.version === previousRecord.version && targetIdentity !== previousRecord.content_identity) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.SAME_VERSION_CONTENT_CONFLICT,
      `version ${targetManifest.version} is installed with a different snapshot identity; V1-C1 does not allow same-version content replacement via the upgrader`,
      {
        installedIdentity: previousRecord.content_identity,
        incomingIdentity: targetIdentity,
      },
    );
  }
  if (targetManifest.version === previousRecord.version) {
    // Defensive: should not reach here (covered above).
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.VERSION_TRANSITION_INVALID,
      `no-op upgrade attempt for version ${targetManifest.version}`,
    );
  }

  // 4) Stale-upgrade-base check: the upgrader operates against a
  // fixed base; it does not allow another concurrent upgrade to
  // race. We approximate this with a simple marker file under
  // managed/studio/upgrade-history/.<id>.upgrade-in-progress. The
  // marker is removed on success or rollback. This is a soft
  // check; for tests it is bypassed by setting `now` (which does
  // not bypass the marker — it bypasses nothing). For tests we
  // accept that concurrent upgrade is rare in test fixtures and
  // surface a distinct error if the marker is present.
  const inProgressMarker = join(
    instanceRoot,
    MANAGED_STUDIO_DIR,
    UPGRADE_HISTORY_DIR,
    `.${STUDIO_PACKAGE_ID}.upgrade-in-progress`,
  );
  try {
    await stat(inProgressMarker);
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.STALE_UPGRADE_BASE,
      `another upgrade is already in progress; marker=${inProgressMarker}`,
    );
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      // Good: no in-progress upgrade.
    } else if (err && err.code) {
      // Already a V1-C1 error: rethrow.
      if (Object.values(V1C1_STUDIO_UPGRADE_ERROR_CODES).includes(err.code)) throw err;
      throw err;
    } else {
      throw err;
    }
  }
  try {
    await mkdir(join(instanceRoot, MANAGED_STUDIO_DIR, UPGRADE_HISTORY_DIR), { recursive: true });
    await writeFile(inProgressMarker, JSON.stringify({ startedAt: now || new Date().toISOString() }) + '\n', 'utf-8');
  } catch (err) {
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.IO_ERROR,
      `failed to write upgrade-in-progress marker: ${err.message}`,
    );
  }

  // 5) Stage the target snapshot.
  const stageDir = join(
    instanceRoot,
    MANAGED_STUDIO_DIR,
    `_stage_${STUDIO_PACKAGE_ID}_${process.pid}_${Date.now()}`,
  );
  try {
    await stageStudioTargetFiles({
      instanceRoot,
      sourceRoot,
      members: targetMembers,
      stageDir,
    });
  } catch (err) {
    await rm(inProgressMarker, { force: true });
    throw err;
  }

  // 6) Validate staged identity matches the in-memory target.
  const stageBytes = {};
  for (const rel of targetMembers) {
    stageBytes[rel] = await readFile(join(stageDir, rel));
  }
  const stageIdentity = packageIdentity(stageBytes);
  if (stageIdentity !== targetIdentity) {
    await rm(stageDir, { recursive: true, force: true });
    await rm(inProgressMarker, { force: true });
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.STAGE_INVALID,
      `staged identity ${stageIdentity} does not match target ${targetIdentity}`,
    );
  }

  // 7) Apply: rename current -> _prev_, rename stage -> final.
  const finalDir = join(instanceRoot, MANAGED_STUDIO_DIR, STUDIO_PACKAGE_ID);
  const prevDir = join(
    instanceRoot,
    MANAGED_STUDIO_DIR,
    `_prev_${STUDIO_PACKAGE_ID}_${process.pid}_${Date.now()}`,
  );
  let applied = false;
  try {
    try {
      await stat(finalDir);
      await rename(finalDir, prevDir);
    } catch (err) {
      if (err && err.code !== 'ENOENT') {
        throw v1c1UpgradeError(
          V1C1_STUDIO_UPGRADE_ERROR_CODES.APPLY_FAILED,
          `failed to move current snapshot aside: ${err.message}`,
        );
      }
    }
    try {
      await rename(stageDir, finalDir);
      applied = true;
    } catch (err) {
      // ROLLBACK: try to restore prev -> final.
      let rollbackErr = null;
      try {
        await rename(prevDir, finalDir);
      } catch (e) {
        rollbackErr = e;
      }
      if (rollbackErr) {
        throw v1c1UpgradeError(
          V1C1_STUDIO_UPGRADE_ERROR_CODES.ROLLBACK_FAILED,
          `apply failed AND rollback failed: apply=${err.message}; rollback=${rollbackErr.message}`,
        );
      }
      throw v1c1UpgradeError(
        V1C1_STUDIO_UPGRADE_ERROR_CODES.APPLY_FAILED,
        `apply failed (snapshot NOT moved): ${err.message}`,
      );
    }
  } finally {
    if (!applied) {
      // Cleanup stage dir on failure.
      await rm(stageDir, { recursive: true, force: true });
    }
  }

  // 8) Write the new install record.
  const timestamp = now || new Date().toISOString();
  const sourceRef = `local-fs://${sourceRoot}`;
  const newRecord = buildStudioInstallRecordAfterUpgrade({
    manifest: targetManifest,
    manifestBytes: targetManifestBytes,
    sourceFiles: targetSourceFiles,
    sourceRef,
    now: timestamp,
    previousRecord,
  });
  try {
    await mkdir(join(instanceRoot, MANAGED_MANIFESTS_DIR), { recursive: true });
    const recordPath = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${STUDIO_PACKAGE_ID}.json`);
    await writeFile(recordPath, JSON.stringify(newRecord, null, 2) + '\n', 'utf-8');
  } catch (err) {
    // ROLLBACK to prev on write failure.
    let rollbackErr = null;
    try {
      await rm(finalDir, { recursive: true, force: true });
      await rename(prevDir, finalDir);
    } catch (e) {
      rollbackErr = e;
    }
    if (rollbackErr) {
      throw v1c1UpgradeError(
        V1C1_STUDIO_UPGRADE_ERROR_CODES.ROLLBACK_FAILED,
        `install-record write failed AND rollback failed: write=${err.message}; rollback=${rollbackErr.message}`,
      );
    }
    throw v1c1UpgradeError(
      V1C1_STUDIO_UPGRADE_ERROR_CODES.APPLY_FAILED,
      `install-record write failed (snapshot rolled back): ${err.message}`,
    );
  }

  // 9) Write upgrade history.
  let historyFile = null;
  const warnings = [];
  try {
    historyFile = await writeUpgradeHistory({
      instanceRoot,
      record: newRecord,
      previousRecord,
      stageDirUsed: stageDir,
      prevDirUsed: prevDir,
      now: timestamp,
    });
  } catch (err) {
    // The snapshot and install record are already committed. Report the audit
    // gap explicitly without encouraging callers to replay the upgrade.
    warnings.push({
      code: 'UPGRADE_HISTORY_WRITE_FAILED',
      causeCode: err.code ?? null,
      message: 'Studio atualizado; upgrade aplicado, mas o histórico não foi gravado. Nenhum rollback foi executado. Auditoria pendente: preserve os registros e verifique a causa da falha; não repita update --apply para recriar o histórico.',
    });
  }

  // 10) Remove the in-progress marker.
  try {
    await rm(inProgressMarker, { force: true });
  } catch {
    // best-effort
  }

  return { ...newRecord, historyFile, warnings };
}
