// W13 — src/lib/verticalIntegrity.js
// ============================================================================
// Managed Vertical Snapshot Integrity.
//
// Single responsibility: compare an installed snapshot (the bytes
// currently on disk under managed/verticals/<id>/) against the
// recorded digests in the install record, and surface the result as
// a structured report. This is the W13 read-only verification layer.
//
// W13 does NOT auto-repair drift. It surfaces a verdict and a
// mismatch list. The repair path is reserved for a future wave;
// silently rewriting managed bytes would hide provenance failures.
// ============================================================================

import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { contentAddress } from './packageIdentity.js';
import {
  MANAGED_VERTICALS_DIR,
  VERTICAL_MANIFEST_FILENAME,
  readInstallRecord,
} from './verticalInstaller.js';

// Codes emitted by the integrity layer. Surface them verbatim so
// downstream tests can pin behavior.
export const W13_INTEGRITY_ERROR_CODES = Object.freeze({
  RECORD_NOT_FOUND: 'CREATIO_VERTICAL_INTEGRITY_RECORD_NOT_FOUND',
  READ_FAILED: 'CREATIO_VERTICAL_INTEGRITY_READ_FAILED',
  PATH_ESCAPE: 'CREATIO_VERTICAL_INTEGRITY_PATH_ESCAPE',
  FILE_MISSING: 'CREATIO_VERTICAL_INTEGRITY_FILE_MISSING',
  CONTENT_MISMATCH: 'CREATIO_VERTICAL_INTEGRITY_CONTENT_MISMATCH',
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
export async function verifyInstalledVerticalIntegrity({ instanceRoot, verticalId }) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw integrityError(W13_INTEGRITY_ERROR_CODES.READ_FAILED, 'verifyInstalledVerticalIntegrity: instanceRoot is required');
  }
  if (typeof verticalId !== 'string' || verticalId.length === 0) {
    throw integrityError(W13_INTEGRITY_ERROR_CODES.READ_FAILED, 'verifyInstalledVerticalIntegrity: verticalId is required');
  }
  const record = await readInstallRecord({ instanceRoot, verticalId });
  if (!record) {
    throw integrityError(
      W13_INTEGRITY_ERROR_CODES.RECORD_NOT_FOUND,
      `no install record for ${verticalId}`,
    );
  }
  const installedRoot = join(instanceRoot, record.path);
  // Containment check — the recorded path must stay under
  // <instanceRoot>/managed/verticals/.
  if (!installedRoot.startsWith(join(instanceRoot, MANAGED_VERTICALS_DIR))) {
    throw integrityError(
      W13_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
      `recorded path escapes managed verticals root: ${record.path}`,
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
 * "no manual edits" check — the W13 install record is the only
 * source of truth for what should live under
 * <instanceRoot>/managed/verticals/<id>/. Any other file is, by
 * definition, an unauthorized change.
 *
 * Returns:
 *   { ok: true,  id, version }                       — record matches disk
 *   { ok: false, id, version, extraFiles: [path...] } — disk has unrecorded files
 *
 * The check does NOT recurse into dotfiles / OS metadata
 * (.DS_Store, Thumbs.db, etc.) — those are filtered.
 */
export async function verifySnapshotHasNoExtraFiles({ instanceRoot, verticalId }) {
  const record = await readInstallRecord({ instanceRoot, verticalId });
  if (!record) {
    throw integrityError(
      W13_INTEGRITY_ERROR_CODES.RECORD_NOT_FOUND,
      `no install record for ${verticalId}`,
    );
  }
  const installedRoot = join(instanceRoot, record.path);
  if (!installedRoot.startsWith(join(instanceRoot, MANAGED_VERTICALS_DIR))) {
    throw integrityError(
      W13_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
      `recorded path escapes managed verticals root: ${record.path}`,
    );
  }
  const expected = new Set(record.package_files.map((f) => f.path));
  const found = [];
  async function walk(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      // Filter OS metadata that the platform may drop into the
      // tree. These are not package members and not part of the
      // recorded file set; their presence is a noise / hygiene
      // issue, not an integrity violation.
      if (e.isDirectory()) {
        await walk(full, rel);
      } else if (e.isFile()) {
        if (rel === '.DS_Store' || rel === 'Thumbs.db') continue;
        if (rel.endsWith('.swp') || rel.endsWith('~')) continue;
        found.push(rel);
      } else {
        // Symlink or other: definitely not allowed.
        found.push(rel);
      }
    }
  }
  // The snapshot directory must exist; otherwise the recorded
  // digests will already have produced a "missing" mismatch, so
  // here we treat it as a separate error.
  try {
    const s = await stat(installedRoot);
    if (!s.isDirectory()) {
      throw integrityError(
        W13_INTEGRITY_ERROR_CODES.PATH_ESCAPE,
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
// Combined report: identity + extra-files for a single vertical.
// ---------------------------------------------------------------------------

/**
 * Run both checks and return a single verdict. Used by the
 * finalCheck integration so the operator sees a unified result.
 */
export async function buildIntegrityReport({ instanceRoot, verticalId }) {
  const identity = await verifyInstalledVerticalIntegrity({ instanceRoot, verticalId });
  const extra = await verifySnapshotHasNoExtraFiles({ instanceRoot, verticalId });
  const ok = identity.ok && extra.ok;
  return {
    ok,
    id: verticalId,
    version: identity.version,
    identity,
    extraFiles: extra,
  };
}
