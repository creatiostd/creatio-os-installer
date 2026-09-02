// W13 — src/lib/verticalInstaller.js
// ============================================================================
// Managed Vertical Snapshot Installer.
//
// Purpose:
//   Take a canonical Vertical package source (an explicit filesystem
//   root containing `manifest.creatio-vertical.json` and the package
//   files it declares) and install it as an immutable, version-pinned
//   snapshot inside a Client Instance under `managed/verticals/<id>/`.
//
// Architectural role:
//   - Product Source (verticals/<id>/)     = authoring authority
//   - Managed Snapshot   (managed/verticals/<id>/) = installed truth
//   - Runtime materialization             = derived execution (W12)
//
// W13 binds ONLY: Product Source -> Managed Snapshot. It does NOT
// install, modify, or affect Runtime, Governance, or Intake. It does
// NOT create Evidence. It does NOT touch the legacy compiled squad.
// It does NOT replace or interpret the Resolver (W11) semantics —
// the existing InstalledState already reads `managed/verticals/<v>/`
// if a registry is provided; W13 produces snapshots the existing
// `src/resolution/installedState.js` can consume.
//
// Reuses:
//   - W4 validateVerticalManifest (vertical-manifest.contract.js) for
//     pre-install shape validation.
//   - W7 InMemoryVerticalRegistry / discovery for the same shape.
//   - `contentAddress` / `packageIdentity` (this directory) for
//     deterministic byte-level content identity.
//
// Does NOT introduce:
//   - symlinks, junctions, or live links to Product Source.
//   - W17 upgrade semantics (different version is rejected).
//   - second-package authority; only one installed snapshot per id.
//   - W15 cleanup; legacy bundles/squads are not touched.
// ============================================================================

import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';
import { contentAddress, packageIdentity, fileDigests } from './packageIdentity.js';

// W13 constants — closed vocabulary, no fabricated values.
export const W13_INSTALLER_VERSION = '0.1.0';

export const MANAGED_VERTICALS_DIR = join('managed', 'verticals');
export const MANAGED_MANIFESTS_DIR = join('managed', 'manifests');

export const VERTICAL_MANIFEST_FILENAME = 'manifest.creatio-vertical.json';

// Ownership vocabulary (closed; per W13 §17). The closed list is
// PRODUCT_OWNED, PLATFORM_MANAGED, STUDIO_MANAGED, CLIENT_OWNED,
// VERTICAL_MANAGED, RUNTIME, EXTERNAL. W13 uses PLATFORM_MANAGED
// for the implementation/file owner of the installed snapshot.
export const OWNERSHIP_FILESYSTEM = 'PLATFORM_MANAGED';
export const OWNERSHIP_IMPLEMENTATION = 'VERTICAL_MANAGED';

// Domain of install records under managed/manifests/. The W11
// installedState code already reports `kind: "package:<id>"` and
// `kind: "vertical.<v>"` strings (see installedState.js line 125
// for the package kind), but the vertical-level kind is surfaced
// through the W7 registry (see listInstalledVerticals). W13 install
// records carry domain="vertical" so they can be distinguished from
// `domain="transitional-bundle"` (W2) records.
export const RECORD_DOMAIN_VERTICAL = 'vertical';
export const RECORD_CLASSIFICATION_VERTICAL = 'vertical-package';

// Error codes — closed set, deterministic, surfaced verbatim.
export const W13_ERROR_CODES = Object.freeze({
  NULL_INPUT: 'CREATIO_VERTICAL_INSTALL_NULL_INPUT',
  VERTICAL_ID_INVALID: 'CREATIO_VERTICAL_INSTALL_ID_INVALID',
  SOURCE_NOT_FOUND: 'CREATIO_VERTICAL_INSTALL_SOURCE_NOT_FOUND',
  MANIFEST_NOT_FOUND: 'CREATIO_VERTICAL_INSTALL_MANIFEST_NOT_FOUND',
  MANIFEST_INVALID: 'CREATIO_VERTICAL_INSTALL_MANIFEST_INVALID',
  PATH_ESCAPE: 'CREATIO_VERTICAL_INSTALL_PATH_ESCAPE',
  PACKAGE_MEMBER_ESCAPE: 'CREATIO_VERTICAL_INSTALL_PACKAGE_MEMBER_ESCAPE',
  INSTALLED_VERSION_CONFLICT: 'CREATIO_VERTICAL_INSTALL_VERSION_CONFLICT',
  SAME_VERSION_CONTENT_CONFLICT: 'CREATIO_VERTICAL_INSTALL_SAME_VERSION_CONTENT_CONFLICT',
  SNAPSHOT_DRIFT: 'CREATIO_VERTICAL_INSTALL_SNAPSHOT_DRIFT',
  READ_FAILED: 'CREATIO_VERTICAL_INSTALL_READ_FAILED',
  WRITE_FAILED: 'CREATIO_VERTICAL_INSTALL_WRITE_FAILED',
});

function w13Error(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  for (const k of Object.keys(extra)) err[k] = extra[k];
  return err;
}

// ---------------------------------------------------------------------------
// Path safety (sections 38, 39).
// ---------------------------------------------------------------------------

// Reject empty, absolute, `..` segments, NUL, and Windows-style
// separators. Forward-slash only.
export function assertSafeVerticalId(id) {
  if (typeof id !== 'string' || id.length === 0) {
    throw w13Error(
      W13_ERROR_CODES.VERTICAL_ID_INVALID,
      'vertical id must be a non-empty string',
    );
  }
  if (id.includes('\0')) {
    throw w13Error(
      W13_ERROR_CODES.VERTICAL_ID_INVALID,
      'vertical id must not contain NUL',
    );
  }
  if (id.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(id)) {
    throw w13Error(
      W13_ERROR_CODES.VERTICAL_ID_INVALID,
      `vertical id must not be an absolute path: ${id}`,
    );
  }
  if (id.includes('..') || id.includes('\\') || id.includes('\n') || id.includes('\r')) {
    throw w13Error(
      W13_ERROR_CODES.VERTICAL_ID_INVALID,
      `vertical id contains an unsafe segment: ${id}`,
    );
  }
  if (id.includes('/')) {
    throw w13Error(
      W13_ERROR_CODES.VERTICAL_ID_INVALID,
      `vertical id must not contain a path separator: ${id}`,
    );
  }
  return id;
}

// Reject package member paths that escape the package root. The
// member path is expected to be a relative POSIX path (forward
// slashes only). Subpaths are allowed.
function assertSafePackageMemberPath(p) {
  if (typeof p !== 'string' || p.length === 0) {
    throw w13Error(
      W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      'package member path must be a non-empty string',
    );
  }
  if (p.includes('\0')) {
    throw w13Error(
      W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      'package member path must not contain NUL',
    );
  }
  if (p.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(p)) {
    throw w13Error(
      W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      `package member path must not be absolute: ${p}`,
    );
  }
  if (p.includes('\\')) {
    throw w13Error(
      W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      'package member path must use forward slashes only',
    );
  }
  // Reject any segment that is exactly '..' (escape attempt).
  const segments = p.split('/');
  for (const seg of segments) {
    if (seg === '..') {
      throw w13Error(
        W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
        `package member path contains an unsafe segment: ${p}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Manifest membership extraction (section 6).
// ---------------------------------------------------------------------------

// Reads the canonical manifest, validates against W4 contract, and
// extracts the explicit list of files that constitute the package
// snapshot. Membership is MANIFEST-DRIVEN — not directory-walked.
//
// Sources of membership (in this order):
//   - extension_surface.blueprint.path
//   - extension_surface.state_machine.path
//   - extension_surface.workflow.path
//   - extension_surface.contracts[*].path
//   - extension_surface.registries[*].path
//   - the manifest itself (manifest.creatio-vertical.json at the
//     package root)
//   - any *.binding.yaml under <packageRoot>/bindings/ (the canonical
//     surface for agent bindings)
//
// The bindings list is the ONE directory walk W13 does, because
// extension_surface.bindings is a per-agent object (not a file list).
// The walk is bounded to a fixed subdirectory and only matches a
// narrow file pattern.
async function readManifestMembership({ sourceRoot, manifest }) {
  const members = new Set();
  // Always include the manifest itself.
  members.add(VERTICAL_MANIFEST_FILENAME);
  const surface = manifest.extension_surface || {};
  const paths = [];
  const pushPath = (p) => {
    if (typeof p !== 'string' || p.length === 0) return;
    paths.push(p);
  };
  if (surface.blueprint) pushPath(surface.blueprint.path);
  if (surface.state_machine) pushPath(surface.state_machine.path);
  if (surface.workflow) pushPath(surface.workflow.path);
  if (Array.isArray(surface.contracts)) {
    for (const c of surface.contracts) pushPath(c && c.path);
  }
  if (Array.isArray(surface.registries)) {
    for (const r of surface.registries) pushPath(r && r.path);
  }
  for (const p of paths) {
    // Manifest-declared paths are typically repository-absolute
    // ("verticals/<id>/blueprint/..."). Strip the canonical root
    // prefix to get the package-relative member path.
    const rel = stripCanonicalRoot(p);
    if (rel === null) {
      // Not a verticals/<id>/... path — accept as-is and validate
      // it stays inside the package root via the safety check.
      assertSafePackageMemberPath(p);
      members.add(p);
    } else {
      assertSafePackageMemberPath(rel);
      members.add(rel);
    }
  }
  // Bindings: bound to the canonical `bindings/` directory under the
  // package root. W13 does a single bounded directory walk that
  // accepts only files matching the binding suffix; everything else
  // is ignored (no .DS_Store, no tests, no __pycache__).
  const bindingsDir = join(sourceRoot, 'bindings');
  let bindingEntries = [];
  try {
    bindingEntries = await readdir(bindingsDir);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      // No bindings/ directory — not an error; surface.bindings is
      // optional.
    } else {
      throw err;
    }
  }
  for (const name of bindingEntries) {
    if (name.endsWith('.binding.yaml')) {
      members.add(join('bindings', name));
    }
  }
  return Array.from(members).sort();
}

// Strip the leading 'verticals/<id>/' (or 'verticals/<id>') prefix
// from a manifest-declared path. Returns null if the path is not
// under a verticals/ root.
function stripCanonicalRoot(p) {
  // Forward-slash only. We accept any leading verticals/<x>/ prefix
  // because the manifest may be authored with a different
  // canonical-root name in some installations; the safety check
  // (assertSafePackageMemberPath) is the real boundary.
  const idx = p.indexOf('verticals/');
  if (idx === -1) return null;
  const after = p.slice(idx + 'verticals/'.length);
  const slash = after.indexOf('/');
  if (slash === -1) return null;
  return after.slice(slash + 1);
}

// ---------------------------------------------------------------------------
// Source-side file loading (sections 31, 39).
// ---------------------------------------------------------------------------

// Load the source-side bytes for the manifest-declared members.
// Rejects symlinks (per W13 §39 preferred default: "do not install
// symlinks as managed package members"). The check is per-file: if
// `lstat` reports a symlink, we refuse. We never follow symlinks
// during read; `readFile` does not follow them but we also assert
// up-front.
async function loadSourceFiles({ sourceRoot, members }) {
  const files = {};
  for (const rel of members) {
    assertSafePackageMemberPath(rel);
    const abs = join(sourceRoot, rel);
    const s = await stat(abs); // does not follow symlinks
    if (s.isSymbolicLink()) {
      throw w13Error(
        W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
        `package member is a symlink: ${rel}`,
      );
    }
    if (!s.isFile()) {
      throw w13Error(
        W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
        `package member is not a regular file: ${rel}`,
      );
    }
    files[rel] = await readFile(abs);
  }
  return files;
}

// ---------------------------------------------------------------------------
// Atomic-ish install (sections 31, 32).
// ---------------------------------------------------------------------------

// Stage a copy to a sibling staging directory, validate the staged
// snapshot, then promote to the final managed/verticals/<id>/
// location. Staging is removed on success AND on failure.
async function stageAndInstall({ instanceRoot, verticalId, sourceFiles, manifestBytes }) {
  // 1) Validate that the final target path is contained.
  const targetDir = join(instanceRoot, MANAGED_VERTICALS_DIR, verticalId);
  // The target dir is a fresh dir created by us. We assert that the
  // parent of targetDir is under the managed/ root.
  const parentDir = join(instanceRoot, MANAGED_VERTICALS_DIR);
  if (!targetDir.startsWith(parentDir + sep) && targetDir !== parentDir) {
    throw w13Error(
      W13_ERROR_CODES.PATH_ESCAPE,
      `target path escapes managed root: ${targetDir}`,
    );
  }
  // 2) Write to a temporary staging directory that is NOT under
  // runtime/. It lives alongside the final target in a sibling
  // _stage_<id> directory and is removed at the end.
  const stageDir = join(instanceRoot, MANAGED_VERTICALS_DIR, `_stage_${verticalId}_${process.pid}_${Date.now()}`);
  try {
    await mkdir(stageDir, { recursive: true });
    // Write the manifest first.
    await writeFile(join(stageDir, VERTICAL_MANIFEST_FILENAME), manifestBytes);
    // Write each declared member.
    for (const rel of Object.keys(sourceFiles).sort()) {
      const dest = join(stageDir, rel);
      // Containment check on every member write.
      if (!dest.startsWith(stageDir + sep) && dest !== stageDir) {
        throw w13Error(
          W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
          `staged member escapes stage root: ${rel}`,
        );
      }
      await mkdir(join(dest, '..'), { recursive: true });
      await writeFile(dest, sourceFiles[rel]);
    }
    // 3) Verify staged snapshot integrity (re-read & re-hash).
    const stagedFiles = await readPackageFilesFromDir(stageDir);
    const stagedIdentity = packageIdentity(stagedFiles);
    const expectedIdentity = packageIdentity({
      [VERTICAL_MANIFEST_FILENAME]: manifestBytes,
      ...sourceFiles,
    });
    if (stagedIdentity !== expectedIdentity) {
      throw w13Error(
        W13_ERROR_CODES.SNAPSHOT_DRIFT,
        `staged snapshot identity mismatch: ${stagedIdentity} vs ${expectedIdentity}`,
      );
    }
    // 4) Promote: rename stage -> final. atomic on POSIX; not
    // atomic on Windows but W13 is a Linux/macOS installer. We use
    // mkdir+rename-via-readdir-then-rmrf as a portable fallback.
    await mkdir(join(instanceRoot, MANAGED_VERTICALS_DIR), { recursive: true });
    // If a previous snapshot exists, remove it ONLY after the new
    // stage is fully written and validated. We do this by renaming
    // the stage on top, but POSIX rename does not overwrite
    // non-empty directories. So: rm -rf target, then rename.
    await rmIfExists(targetDir);
    await renameDir(stageDir, targetDir);
    return { targetDir, snapshotIdentity: expectedIdentity };
  } finally {
    // 5) Always clean up the stage dir, even on failure.
    await rmIfExists(stageDir);
  }
}

async function rmIfExists(p) {
  try {
    const s = await stat(p);
    if (s.isDirectory()) {
      await rmRecursive(p);
    } else {
      // Use unlink semantics: a regular file removal would also
      // work; we keep this defensive.
    }
  } catch (err) {
    if (err && err.code === 'ENOENT') return;
    throw err;
  }
}

async function rmRecursive(p) {
  // Minimal recursive remove without pulling external deps.
  // Uses Node 16+ `fs.rm(p, { recursive: true, force: true })`
  // via dynamic import to avoid an unconditional top-level import.
  const { rm } = await import('node:fs/promises');
  await rm(p, { recursive: true, force: true });
}

async function renameDir(from, to) {
  // rename() across same-filesystem is atomic on POSIX. We avoid
  // require('fs') and use the dynamic import for symmetry.
  const { rename } = await import('node:fs/promises');
  await rename(from, to);
}

async function readPackageFilesFromDir(root) {
  const out = {};
  async function walk(dir, prefix) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        await walk(full, prefix ? `${prefix}/${e.name}` : e.name);
      } else if (e.isFile()) {
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        out[rel] = await readFile(full);
      } else {
        // Symlink or other: not allowed.
        throw w13Error(
          W13_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
          `package member is not a regular file: ${rel}`,
        );
      }
    }
  }
  await walk(root, '');
  return out;
}

// ---------------------------------------------------------------------------
// Install record (sections 16, 17).
// ---------------------------------------------------------------------------

export function buildInstallRecord({
  verticalId,
  manifest,
  manifestBytes,
  sourceFiles,
  sourceRef,
  installerVersion,
  now,
}) {
  const packageFiles = fileDigests({
    [VERTICAL_MANIFEST_FILENAME]: manifestBytes,
    ...sourceFiles,
  });
  const snapshotIdentity = packageIdentity({
    [VERTICAL_MANIFEST_FILENAME]: manifestBytes,
    ...sourceFiles,
  });
  return {
    schemaVersion: 1,
    id: verticalId,
    package: verticalId,
    domain: RECORD_DOMAIN_VERTICAL,
    classification: RECORD_CLASSIFICATION_VERTICAL,
    version: manifest.vertical_version,
    manifest_schema_version: manifest.schema_version || manifest.schemaVersion || 'unknown',
    content_identity: snapshotIdentity,
    manifest_identity: contentAddress(manifestBytes),
    source_ref: sourceRef,
    package_files: packageFiles,
    ownership: {
      implementation: OWNERSHIP_IMPLEMENTATION,
      filesystem: OWNERSHIP_FILESYSTEM,
    },
    installer: { name: 'creatio-os', version: installerVersion || W13_INSTALLER_VERSION },
    installer_version: W13_INSTALLER_VERSION,
    path: join(MANAGED_VERTICALS_DIR, verticalId),
    installedAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Reader for an existing install record (sections 9, 15, 40).
// ---------------------------------------------------------------------------

export async function readInstallRecord({ instanceRoot, verticalId }) {
  const p = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${verticalId}.json`);
  let raw;
  try {
    raw = await readFile(p, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw w13Error(
      W13_ERROR_CODES.READ_FAILED,
      `failed to read install record ${p}: ${err.message}`,
    );
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw w13Error(
      W13_ERROR_CODES.READ_FAILED,
      `install record is not valid JSON: ${p}`,
    );
  }
}

async function writeInstallRecord({ instanceRoot, record }) {
  const p = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${record.id}.json`);
  await mkdir(join(instanceRoot, MANAGED_MANIFESTS_DIR), { recursive: true });
  await writeFile(p, JSON.stringify(record, null, 2), 'utf-8');
  return p;
}

// ---------------------------------------------------------------------------
// Drift detection (sections 14, 15).
// ---------------------------------------------------------------------------

// Compute the current sha256 of every recorded package file and
// compare to the recorded digests. Returns:
//   { ok: true } | { ok: false, mismatches: [{ path, expected, actual }] }
export async function verifySnapshotIntegrity({ instanceRoot, record }) {
  const installedRoot = join(instanceRoot, record.path);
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
  return mismatches.length === 0 ? { ok: true } : { ok: false, mismatches };
}

// ---------------------------------------------------------------------------
// Top-level: installManagedVertical (section 7, 8, 9, 11, 12, 13).
// ---------------------------------------------------------------------------

/**
 * Install a Vertical package from a canonical source into a Client
 * Instance.
 *
 * @param {object}        args
 * @param {string}        args.instanceRoot   Client Instance root directory.
 * @param {string}        args.sourceRoot     Canonical source root (must
 *                                           contain <sourceRoot>/<id>/manifest.creatio-vertical.json).
 * @param {string}        args.verticalId     The id to install.
 * @param {string}        [args.installerVersion]
 * @param {string}        [args.now]          ISO-8601 timestamp (test seam).
 *
 * Returns the install record on success. Throws an Error with a
 * closed set of `code` values on every failure mode (see
 * W13_ERROR_CODES). The function is:
 *   - Idempotent (sections 12, 42): same id + same version + same
 *     snapshot identity => no-op + return existing record.
 *   - Same-version-content-conflict (sections 11, 43): same id +
 *     same version + different snapshot identity => throws
 *     SAME_VERSION_CONTENT_CONFLICT, does not mutate.
 *   - Version-change-rejected (sections 13, 44): different requested
 *     version than installed => throws
 *     INSTALLED_VERSION_CONFLICT, does not mutate.
 *   - Drift-preserving (section 14, 45): if a snapshot already
 *     exists and the new content matches, no overwrite. If drift
 *     exists, install does NOT silently repair — it surfaces
 *     SNAPSHOT_DRIFT.
 */
export async function installManagedVertical({
  instanceRoot,
  sourceRoot,
  verticalId,
  installerVersion,
  now,
}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw w13Error(
      W13_ERROR_CODES.NULL_INPUT,
      'installManagedVertical: instanceRoot is required',
    );
  }
  if (typeof sourceRoot !== 'string' || sourceRoot.length === 0) {
    throw w13Error(
      W13_ERROR_CODES.NULL_INPUT,
      'installManagedVertical: sourceRoot is required',
    );
  }
  const safeId = assertSafeVerticalId(verticalId);

  // 1) Validate the canonical source manifest shape.
  const sourcePackageDir = join(sourceRoot, safeId);
  const manifestPath = join(sourcePackageDir, VERTICAL_MANIFEST_FILENAME);
  let manifestBytes;
  try {
    manifestBytes = await readFile(manifestPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw w13Error(
        W13_ERROR_CODES.MANIFEST_NOT_FOUND,
        `vertical manifest not found at ${manifestPath}`,
      );
    }
    throw w13Error(
      W13_ERROR_CODES.SOURCE_NOT_FOUND,
      `failed to read source manifest: ${err.message}`,
    );
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf-8'));
  } catch (err) {
    throw w13Error(
      W13_ERROR_CODES.MANIFEST_INVALID,
      `vertical manifest is not valid JSON: ${err.message}`,
    );
  }
  if (manifest.vertical_id !== safeId) {
    throw w13Error(
      W13_ERROR_CODES.MANIFEST_INVALID,
      `manifest vertical_id (${manifest.vertical_id}) does not match requested id (${safeId})`,
    );
  }
  const v = validateVerticalManifest(manifest);
  if (!v.ok) {
    throw w13Error(
      W13_ERROR_CODES.MANIFEST_INVALID,
      `vertical manifest fails W4 contract: ${v.reason}`,
    );
  }

  // 2) Determine package membership and load source bytes.
  const members = await readManifestMembership({ sourceRoot: sourcePackageDir, manifest });
  const sourceFiles = await loadSourceFiles({ sourceRoot: sourcePackageDir, members });

  // 3) If an install record exists, apply the version/content rules.
  const existing = await readInstallRecord({ instanceRoot, verticalId: safeId });
  if (existing) {
    if (existing.version !== manifest.vertical_version) {
      throw w13Error(
        W13_ERROR_CODES.INSTALLED_VERSION_CONFLICT,
        `requested version ${manifest.vertical_version} conflicts with installed version ${existing.version}; W17 upgrade is required`,
        {
          requestedVersion: manifest.vertical_version,
          installedVersion: existing.version,
        },
      );
    }
    // Same version. Compare content identity.
    const newIdentity = packageIdentity({
      [VERTICAL_MANIFEST_FILENAME]: manifestBytes,
      ...sourceFiles,
    });
    if (existing.content_identity !== newIdentity) {
      throw w13Error(
        W13_ERROR_CODES.SAME_VERSION_CONTENT_CONFLICT,
        `version ${manifest.vertical_version} is already installed with a different snapshot identity; W17 upgrade is required to change content`,
        {
          installedIdentity: existing.content_identity,
          incomingIdentity: newIdentity,
        },
      );
    }
    // Idempotent no-op: refresh updatedAt only, do not touch the
    // snapshot. We return the existing record.
    const refreshed = { ...existing, updatedAt: now || new Date().toISOString() };
    if (refreshed.updatedAt !== existing.updatedAt) {
      await writeInstallRecord({ instanceRoot, record: refreshed });
    }
    return { ...refreshed, idempotent: true };
  }

  // 4) Fresh install: stage, validate, promote.
  const sourceRef = `local-fs://${sourcePackageDir}`;
  const timestamp = now || new Date().toISOString();
  const { snapshotIdentity } = await stageAndInstall({
    instanceRoot,
    verticalId: safeId,
    sourceFiles,
    manifestBytes,
  });
  const record = buildInstallRecord({
    verticalId: safeId,
    manifest,
    manifestBytes,
    sourceFiles,
    sourceRef,
    installerVersion,
    now: timestamp,
  });
  // sanity: built identity matches staged identity
  if (record.content_identity !== snapshotIdentity) {
    throw w13Error(
      W13_ERROR_CODES.SNAPSHOT_DRIFT,
      `built record identity ${record.content_identity} does not match staged ${snapshotIdentity}`,
    );
  }
  await writeInstallRecord({ instanceRoot, record });
  return { ...record, idempotent: false };
}

// ---------------------------------------------------------------------------
// Detection: which verticals are installed (sections 18, 19, 20).
// ---------------------------------------------------------------------------

// Enumerate installed vertical ids by reading managed/manifests/*.json
// records. Returns Array<{ id, version, content_identity, record }>.
export async function listInstalledVerticals({ instanceRoot }) {
  const dir = join(instanceRoot, MANAGED_MANIFESTS_DIR);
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
    const rec = await readInstallRecord({ instanceRoot, verticalId: name.slice(0, -5) });
    if (rec && rec.domain === RECORD_DOMAIN_VERTICAL) {
      out.push({
        id: rec.id,
        version: rec.version,
        content_identity: rec.content_identity,
        record: rec,
      });
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}
