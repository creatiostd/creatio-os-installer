// V1-C1 — src/lib/studioIntegrity.js
// ============================================================================
// Managed Studio Snapshot Integrity.
//
// Single responsibility: compare an installed Studio snapshot
// (the bytes currently on disk under managed/studio/studio/) against
// the recorded digests in the install record, and surface the result
// as a structured report. This is the V1-C1 read-only verification
// layer.
//
// V1-C1 does NOT auto-repair drift. It surfaces a verdict and a
// mismatch list. The repair path is reserved for a future wave;
// silently rewriting managed bytes would hide provenance failures.
//
// The Studio package id is the closed constant 'studio'. There is no
// multi-package variant of this integrity check (the closed model
// is one canonical Studio at version V, no others).
// ============================================================================

import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { contentAddress } from './packageIdentity.js';
import {
  STUDIO_PACKAGE_ID,
  MANAGED_STUDIO_DIR,
  STUDIO_MANIFEST_FILENAME,
  readStudioInstallRecord,
} from './studioInstaller.js';

// Codes emitted by the integrity layer. Surface them verbatim so
// downstream tests can pin behavior.
export const V1C1_STUDIO_INTEGRITY_ERROR_CODES = Object.freeze({
  RECORD_NOT_FOUND: 'CREATIO_STUDIO_INTEGRITY_RECORD_NOT_FOUND',
  READ_FAILED: 'CREATIO_STUDIO_INTEGRITY_READ_FAILED',
  PATH_ESCAPE: 'CREATIO_STUDIO_INTEGRITY_PATH_ESCAPE',
  FILE_MISSING: 'CREATIO_STUDIO_INTEGRITY_FILE_MISSING',
  CONTENT_MISMATCH: 'CREATIO_STUDIO_INTEGRITY_CONTENT_MISMATCH',
});

function integrityError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  for (const k of Object.keys(extra)) err[k] = extra[k];
  return err;
}

// ---------------------------------------------------------------------------
// Single-record integrity check.
// ---------------------------------------------------------------------------

/**
 * Verify that the on-disk snapshot under
 * <instanceRoot>/<record.path>/ exactly matches the recorded
 * `package_files` digests.
 *
 * Returns:
 *   { ok: true,  id, version }
 *   { ok: false, id, version, mismatches: [{ path, expected, actual, reason }] }
 *
 * Throws only on infrastructure failure (record unreadable, target
 * path escapes the instance root, etc.). A missing or modified file
 * is NOT an exception — it is part of the mismatches list, so the
 * caller can render all findings at once.
 */
export async function verifyInstalledStudioIntegrity({ instanceRoot, studioId = STUDIO_PACKAGE_ID } = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.READ_FAILED,
      'verifyInstalledStudioIntegrity: instanceRoot is required',
    );
  }
  if (typeof studioId !== 'string' || studioId.length === 0) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.READ_FAILED,
      'verifyInstalledStudioIntegrity: studioId is required',
    );
  }
  if (studioId !== STUDIO_PACKAGE_ID) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.READ_FAILED,
      `verifyInstalledStudioIntegrity: studioId must be ${STUDIO_PACKAGE_ID} (closed constant)`,
    );
  }
  const record = await readStudioInstallRecord({ instanceRoot });
  if (!record) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.RECORD_NOT_FOUND,
      `no install record for ${studioId}`,
    );
  }
  const installedRoot = join(instanceRoot, record.path);
  // Containment check — the recorded path must stay under
  // <instanceRoot>/managed/studio/.
  if (!installedRoot.startsWith(join(instanceRoot, MANAGED_STUDIO_DIR))) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
      `recorded path escapes managed studio root: ${record.path}`,
    );
  }
  const mismatches = [];
  for (const f of record.package_files) {
    const abs = join(installedRoot, f.path);
    let actual;
    try {
      const buf = await readFile(abs);
      actual = contentAddress(buf);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        mismatches.push({ path: f.path, expected: f.sha256, actual: null, reason: 'missing' });
        continue;
      }
      throw err;
    }
    if (actual !== f.sha256) {
      mismatches.push({ path: f.path, expected: f.sha256, actual, reason: 'content-mismatch' });
    }
  }
  if (mismatches.length > 0) {
    return { ok: false, id: record.id, version: record.version, mismatches };
  }
  return { ok: true, id: record.id, version: record.version };
}

// ---------------------------------------------------------------------------
// Cross-check: is there any unexpected file under the snapshot?
// ---------------------------------------------------------------------------

/**
 * Walk the installed snapshot directory and report any file that is
 * NOT listed in the record's package_files. This is a positive
 * "no manual edits" check — the V1-C1 install record is the only
 * source of truth for what should live under
 * <instanceRoot>/managed/studio/<id>/. Any other file is, by
 * definition, an unauthorized change.
 *
 * Returns:
 *   { ok: true,  id, version }                       — record matches disk
 *   { ok: false, id, version, extraFiles: [path...] } — disk has unrecorded files
 *
 * The check does NOT recurse into dotfiles / OS metadata
 * (.DS_Store, Thumbs.db, etc.) — those are filtered.
 */
export async function verifyStudioSnapshotHasNoExtraFiles({ instanceRoot, studioId = STUDIO_PACKAGE_ID } = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.READ_FAILED,
      'verifyStudioSnapshotHasNoExtraFiles: instanceRoot is required',
    );
  }
  if (studioId !== STUDIO_PACKAGE_ID) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.READ_FAILED,
      `verifyStudioSnapshotHasNoExtraFiles: studioId must be ${STUDIO_PACKAGE_ID} (closed constant)`,
    );
  }
  const record = await readStudioInstallRecord({ instanceRoot });
  if (!record) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.RECORD_NOT_FOUND,
      `no install record for ${studioId}`,
    );
  }
  const installedRoot = join(instanceRoot, record.path);
  if (!installedRoot.startsWith(join(instanceRoot, MANAGED_STUDIO_DIR))) {
    throw integrityError(
      V1C1_STUDIO_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
      `recorded path escapes managed studio root: ${record.path}`,
    );
  }
  const expected = new Set(record.package_files.map((f) => f.path));
  // Always treat the manifest as expected even if the record's
  // package_files list does not include it (defensive; the
  // V1-C1 installer always includes the manifest).
  expected.add(STUDIO_MANIFEST_FILENAME);

  const found = [];
  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        // Snapshot is missing entirely; surface as a separate
        // failure for the caller.
        throw integrityError(
          V1C1_STUDIO_INTEGRITY_ERROR_CODES.RECORD_NOT_FOUND,
          `snapshot directory missing: ${dir}`,
        );
      }
      throw err;
    }
    for (const e of entries) {
      if (e.name === '.DS_Store' || e.name === 'Thumbs.db') continue;
      if (e.name.startsWith('._')) continue;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      const full = join(dir, e.name);
      if (e.isSymbolicLink()) {
        throw integrityError(
          V1C1_STUDIO_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
          `snapshot contains a symlink: ${rel}`,
        );
      }
      if (e.isDirectory()) {
        await walk(full, rel);
      } else if (e.isFile()) {
        found.push(rel);
      } else {
        // here we treat it as a separate error.
        throw integrityError(
          V1C1_STUDIO_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
          `snapshot contains a non-regular entry: ${rel}`,
        );
      }
    }
  }
  try {
    const stats = await stat(installedRoot);
    if (!stats.isDirectory()) {
      throw integrityError(
        V1C1_STUDIO_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
        `recorded path is not a directory: ${record.path}`,
      );
    }
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { ok: false, id: record.id, version: record.version, extraFiles: ['<entire snapshot missing>'] };
    }
    throw err;
  }
  await walk(installedRoot, '');
  const extraFiles = found.filter((p) => !expected.has(p)).sort();
  if (extraFiles.length > 0) {
    return { ok: false, id: record.id, version: record.version, extraFiles };
  }
  return { ok: true, id: record.id, version: record.version };
}

// ---------------------------------------------------------------------------
// Combined report: identity + extra-files for the single Studio.
// ---------------------------------------------------------------------------

/**
 * Run both checks and return a single verdict. Used by the
 * finalCheck integration so the operator sees a unified result.
 */
export async function buildStudioIntegrityReport({ instanceRoot, studioId = STUDIO_PACKAGE_ID } = {}) {
  const identity = await verifyInstalledStudioIntegrity({ instanceRoot, studioId });
  const extra = await verifyStudioSnapshotHasNoExtraFiles({ instanceRoot, studioId });
  const ok = identity.ok && extra.ok;
  return {
    ok,
    id: STUDIO_PACKAGE_ID,
    version: identity.version,
    identity,
    extraFiles: extra,
  };
}
