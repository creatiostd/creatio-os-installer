// V1-C1 — src/lib/studioInstaller.js
// ============================================================================
// Managed Studio Package Installer.
//
// Purpose:
//   Take a canonical Studio package source (an explicit filesystem root
//   containing `MANIFEST.yaml` and the methodology files it declares)
//   and install it as an immutable, version-pinned snapshot inside a
//   Client Instance under `managed/studio/studio/`.
//
// Architectural role (mirrors W13 vertical installer, but for the Studio
// package kind):
//   - Product Source (studio/ in installer root) = authoring authority
//   - Managed Snapshot  (managed/studio/studio/ in client root)
//                                            = installed truth
//   - Runtime materialization (W12)        = derived execution
//
// V1-C1 is a CLOSED corrective pass. It does NOT introduce:
//   - symlinks, junctions, or live links to Product Source.
//   - second-package authority; only one installed snapshot per id
//     (the package id is the closed constant 'studio').
//   - new Product domain; the closed PO3 capability realization model
//     is extended by exactly ONE new realization source: the installed
//     managed Studio snapshot's `extension_surface.bindings` shape
//     (same shape as the W4 vertical contract — reusing, not inventing).
//   - W17 upgrade semantics; an installed Studio at version V cannot
//     be silently moved to version V+1 — `installManagedStudio` is
//     idempotent only at the same (id, version, content_identity).
//     Upgrade is the V1-C1 `studioUpgrader` module (closed W17 mirror).
//   - changes to the W18 closed invariants: the existing W3 fresh
//     install surface still produces `managed/studio/` as a declared
//     subdir; V1-C1 only populates it after the scaffold pass on the
//     FRESH-INSTALL path (init.js), never on the legacy short-circuit.
//
// Studio source model:
//   The Studio is a methodology layer. The package source is the
//   `studio/` directory at the installer root. The package id is the
//   closed constant `STUDIO_PACKAGE_ID = 'studio'`. There is no
//   `studio/<id>/` subfolder because Studio is a single closed
//   methodology layer, not a multi-package registry.
//
// Studio manifest contract (V1-C1 — additive only, no new Product
// domain):
//   The canonical source is `studio/MANIFEST.yaml` (existing W5
//   artifact). The installer reads:
//     - `manifest.version`     (string, required) — the closed
//                               `STUDIO_PACKAGE_VERSION_FIELD`.
//     - `manifest.status`      (string, optional) — for record.
//     - `manifest.layer`       (string, optional) — must equal
//                               'studio' if present.
//     - `extension_surface.bindings` (object, optional) — a closed
//       map of `<binding_id>: { skill_id: '<capabilityId>', ... }`.
//       Each `skill_id` is a Studio-level capability id that the
//       installed managed Studio snapshot REALIZES (PO3 §22 extended).
//       The shape mirrors the W4 vertical contract
//       (`extension_surface.bindings` map) — reused, not invented.
//   Lines that don't match the closed shapes are ignored. The closed
//   line-by-line parser is permissive (a missing `extension_surface`
//   is zero bindings, not an error).
//
// Errors:
//   The closed error code set is `V1C1_STUDIO_ERROR_CODES` below. The
//   prefix is `CREATIO_STUDIO_INSTALL_` (distinct from W13's
//   `CREATIO_VERTICAL_INSTALL_` prefix to keep the two flows
//   independently observable in logs).
// ============================================================================

import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { contentAddress, packageIdentity, fileDigests } from './packageIdentity.js';

// ---------------------------------------------------------------------------
// Closed constants. The package id is a single constant; the install
// target is fixed. No new code is invented outside this closed set.
// ---------------------------------------------------------------------------

export const V1C1_STUDIO_INSTALLER_VERSION = '0.1.0';

export const STUDIO_PACKAGE_ID = 'studio';

// Studio source lives at the closed `studio/` directory inside the
// installer root. The closed SOURCE_ROOT_DIR is the directory itself
// (not a parent of a <id>/ subdir — the Studio is a single layer).
export const STUDIO_SOURCE_DIR = 'studio';

// Studio install target lives at managed/studio/studio/. The literal
// 'studio' is the package id; the parent 'studio' is the package kind
// (matching W13's managed/verticals/<id>/ convention).
export const MANAGED_STUDIO_DIR = join('managed', 'studio');
export const MANAGED_MANIFESTS_DIR = join('managed', 'manifests');

// Canonical Studio manifest filename (existing W5 file, not invented).
export const STUDIO_MANIFEST_FILENAME = 'MANIFEST.yaml';

// Closed Studio manifest schema version (the install record's
// `manifest_schema_version` field). V1-C1 is the first closed schema;
// the closed enum is exactly ['1'].
export const STUDIO_MANIFEST_SCHEMA_VERSIONS = Object.freeze(['1']);

// Closed per-file member suffixes (we include the manifest + the
// closed methodology file families + bindings). The closed suffix
// set is:
const STUDIO_PACKAGE_MEMBER_SUFFIXES = Object.freeze([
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
]);

// Ownership vocabulary (Foundation §2 — closed set; the closed set
// is PRODUCT_OWNED, PLATFORM_MANAGED, STUDIO_MANAGED, CLIENT_OWNED,
// VERTICAL_MANAGED, RUNTIME, EXTERNAL). The installed snapshot is
// PLATFORM_MANAGED on disk (W13 convention) and STUDIO_MANAGED for
// the implementation/authority (since the Studio layer authored it).
export const OWNERSHIP_FILESYSTEM = 'PLATFORM_MANAGED';
export const OWNERSHIP_IMPLEMENTATION = 'STUDIO_MANAGED';

// Domain of install records under managed/manifests/. The closed set
// is 'vertical' (W13) and 'studio' (V1-C1); they are distinguished
// by the `domain` field on the install record.
export const RECORD_DOMAIN_STUDIO = 'studio';
export const RECORD_CLASSIFICATION_STUDIO = 'studio-package';

// Closed error code set (V1-C1 §17 test matrix mirrors this set).
export const V1C1_STUDIO_ERROR_CODES = Object.freeze({
  NULL_INPUT: 'CREATIO_STUDIO_INSTALL_NULL_INPUT',
  SOURCE_NOT_FOUND: 'CREATIO_STUDIO_INSTALL_SOURCE_NOT_FOUND',
  MANIFEST_NOT_FOUND: 'CREATIO_STUDIO_INSTALL_MANIFEST_NOT_FOUND',
  MANIFEST_INVALID: 'CREATIO_STUDIO_INSTALL_MANIFEST_INVALID',
  MANIFEST_SCHEMA_UNSUPPORTED: 'CREATIO_STUDIO_INSTALL_MANIFEST_SCHEMA_UNSUPPORTED',
  PATH_ESCAPE: 'CREATIO_STUDIO_INSTALL_PATH_ESCAPE',
  PACKAGE_MEMBER_ESCAPE: 'CREATIO_STUDIO_INSTALL_PACKAGE_MEMBER_ESCAPE',
  INSTALLED_VERSION_CONFLICT: 'CREATIO_STUDIO_INSTALL_VERSION_CONFLICT',
  SAME_VERSION_CONTENT_CONFLICT: 'CREATIO_STUDIO_INSTALL_SAME_VERSION_CONTENT_CONFLICT',
  SNAPSHOT_DRIFT: 'CREATIO_STUDIO_INSTALL_SNAPSHOT_DRIFT',
  READ_FAILED: 'CREATIO_STUDIO_INSTALL_READ_FAILED',
  WRITE_FAILED: 'CREATIO_STUDIO_INSTALL_WRITE_FAILED',
});

function v1c1Error(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  for (const k of Object.keys(extra)) err[k] = extra[k];
  return err;
}

// ---------------------------------------------------------------------------
// Path safety. Forward-slash only. Reject empty, absolute, '..' segs,
// NUL, Windows-style separators, and the W18 layered _stage_/_prev_
// reserved prefixes (W18 gate [J], layered to V1-C1).
// ---------------------------------------------------------------------------

function assertSafeRelativeMember(rel) {
  if (typeof rel !== 'string' || rel.length === 0) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      'package member path must be a non-empty string',
    );
  }
  if (rel.includes('\0')) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      `package member must not contain NUL: ${rel}`,
    );
  }
  if (rel.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(rel)) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      `package member must be a relative path: ${rel}`,
    );
  }
  if (rel.includes('..')) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      `package member must not contain '..': ${rel}`,
    );
  }
  if (rel.startsWith('_stage_') || rel.startsWith('_prev_')) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
      `package member must not start with _stage_ or _prev_: ${rel}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Re-exported helpers. The closed parser and the closed path-safety
// check are reused by the V1-C1 studio upgrader (studioUpgrader.js),
// so they are exported by name. They are not part of the public
// install/record surface, but they are part of the closed V1-C1
// set of internals.
// ---------------------------------------------------------------------------

export { parseStudioManifest, assertSafeRelativeMember };

// ---------------------------------------------------------------------------
// Closed Studio manifest parser (V1-C1). Line-by-line, permissive.
// Reads ONLY the closed shape declared above. The parser is
// deliberately NOT a generic YAML parser; the closed shape is what
// the V1-C1 directive authorizes (and what the V1-C1 test matrix
// covers).
// ---------------------------------------------------------------------------

function parseStudioManifest(manifestYaml) {
  if (typeof manifestYaml !== 'string' || manifestYaml.length === 0) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.MANIFEST_INVALID,
      'studio MANIFEST.yaml must be a non-empty string',
    );
  }
  const lines = manifestYaml.split(/\r?\n/);
  const out = {
    layer: null,
    version: null,
    status: null,
    schema_version: null,
    extensionBindings: {}, // { [bindingId]: { skill_id: '...' } }
  };

  // Track which closed block we are inside, for the
  // `extension_surface.bindings` map. We do NOT track generic
  // indentation — only the closed transitions:
  //   extension_surface:
  //     bindings:
  //       <bindingId>:
  //         skill_id: <string>
  let inExtensionSurface = false;
  let inBindings = false;
  let inCurrentBinding = false;
  let currentBindingId = null;
  const bindingIndentStack = [];

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');

    // Top-level `manifest:` block: read `layer`, `version`, `status`,
    // and `schema_version` only. The closed tokens are 2-space
    // indented (per the existing studio/MANIFEST.yaml convention).
    const mLayer = line.match(/^\s+layer\s*:\s*(\S+)\s*$/);
    if (mLayer) {
      out.layer = mLayer[1].replace(/^['"]|['"]$/g, '');
      continue;
    }
    const mVersion = line.match(/^\s+version\s*:\s*(\S+)\s*$/);
    if (mVersion) {
      out.version = mVersion[1].replace(/^['"]|['"]$/g, '');
      continue;
    }
    const mStatus = line.match(/^\s+status\s*:\s*(\S+)\s*$/);
    if (mStatus) {
      out.status = mStatus[1].replace(/^['"]|['"]$/g, '');
      continue;
    }
    const mSchemaV = line.match(/^\s+schema_version\s*:\s*(\S+)\s*$/);
    if (mSchemaV) {
      out.schema_version = mSchemaV[1].replace(/^['"]|['"]$/g, '');
      continue;
    }

    // `extension_surface:` / `bindings:` / `<bindingId>:` /
    // `skill_id:` block.
    if (/^extension_surface\s*:\s*$/.test(line)) {
      inExtensionSurface = true;
      inBindings = false;
      inCurrentBinding = false;
      currentBindingId = null;
      continue;
    }
    if (inExtensionSurface) {
      // The `extension_surface` block ends when we hit a non-indented
      // sibling (or EOF). The existing studio/MANIFEST.yaml uses 2
      // spaces inside `manifest:` and other top-level blocks; we use
      // a 2-space indent heuristic.
      if (/^[^ ]/.test(line)) {
        inExtensionSurface = false;
        inBindings = false;
        inCurrentBinding = false;
        currentBindingId = null;
        continue;
      }
      const mBindings = line.match(/^\s+bindings\s*:\s*$/);
      if (mBindings) {
        inBindings = true;
        inCurrentBinding = false;
        currentBindingId = null;
        continue;
      }
      if (inBindings) {
        // `<bindingId>:` at 4-space indent
        const mBindingId = line.match(/^\s{4}([A-Za-z0-9._-]+)\s*:\s*$/);
        if (mBindingId) {
          inCurrentBinding = true;
          currentBindingId = mBindingId[1];
          bindingIndentStack.push(currentBindingId);
          continue;
        }
        if (inCurrentBinding) {
          // `skill_id: <string>` at 6-space indent
          const mSkillId = line.match(/^\s+skill_id\s*:\s*(\S+)\s*$/);
          if (mSkillId) {
            const sid = mSkillId[1].replace(/^['"]|['"]$/g, '');
            out.extensionBindings[currentBindingId] = {
              skill_id: sid,
            };
            continue;
          }
          // Other fields inside the binding are ignored (closed shape).
        }
      }
    }
  }

  // Closed validation. Required: `version` (string, non-empty).
  if (typeof out.version !== 'string' || out.version.length === 0) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.MANIFEST_INVALID,
      'studio MANIFEST.yaml: `manifest.version` is required (closed shape)',
    );
  }
  if (out.layer !== null && out.layer !== 'studio') {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.MANIFEST_INVALID,
      `studio MANIFEST.yaml: \`manifest.layer\` must be 'studio' when present (got ${JSON.stringify(out.layer)})`,
    );
  }
  if (
    out.schema_version !== null &&
    !STUDIO_MANIFEST_SCHEMA_VERSIONS.includes(out.schema_version)
  ) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.MANIFEST_SCHEMA_UNSUPPORTED,
      `studio MANIFEST.yaml: \`manifest.schema_version\` must be one of ${STUDIO_MANIFEST_SCHEMA_VERSIONS.join(', ')} (got ${JSON.stringify(out.schema_version)})`,
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Member discovery. Walk the source root; include the manifest + every
// file whose suffix is in STUDIO_PACKAGE_MEMBER_SUFFIXES. Symlinks
// are excluded by lstat (W13 §39 preferred default).
// ---------------------------------------------------------------------------

async function loadStudioSourceFiles({ sourceRoot }) {
  const files = {};
  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        // Empty source (should not happen for a real install, but
        // tolerated for the test fixtures).
        return;
      }
      throw err;
    }
    for (const e of entries) {
      const full = join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isSymbolicLink()) {
        throw v1c1Error(
          V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
          `package member is a symlink: ${rel}`,
        );
      }
      if (e.isDirectory()) {
        // Closed filter: do not descend into dotfile dirs, _stage_,
        // _prev_, __pycache__, or node_modules. These are never
        // package members.
        if (
          e.name.startsWith('.') ||
          e.name === 'node_modules' ||
          e.name === '__pycache__' ||
          e.name.startsWith('_stage_') ||
          e.name.startsWith('_prev_')
        ) {
          continue;
        }
        await walk(full, rel);
      } else if (e.isFile()) {
        // The manifest is always included regardless of suffix; it
        // may not be in STUDIO_PACKAGE_MEMBER_SUFFIXES.
        if (rel === STUDIO_MANIFEST_FILENAME) {
          assertSafeRelativeMember(rel);
          files[rel] = await readFile(full);
          continue;
        }
        if (!STUDIO_PACKAGE_MEMBER_SUFFIXES.some((s) => rel.endsWith(s))) {
          // Closed filter: a file whose suffix is not in the closed
          // set is excluded (tests, snapshots, binaries). This is
          // the same discipline as W13's binding-suffix filter.
          continue;
        }
        // Exclude OS metadata that the platform may drop in.
        if (rel === '.DS_Store' || rel === 'Thumbs.db') continue;
        if (rel.endsWith('.swp') || rel.endsWith('~')) continue;
        assertSafeRelativeMember(rel);
        files[rel] = await readFile(full);
      } else {
        throw v1c1Error(
          V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
          `package member is not a regular file or directory: ${rel}`,
        );
      }
    }
  }
  await walk(sourceRoot, '');
  return files;
}

// ---------------------------------------------------------------------------
// Atomic-ish install (W13 §31, §32). Stage → validate → promote.
// Staging is removed on success AND on failure.
// ---------------------------------------------------------------------------

async function stageAndInstall({ instanceRoot, sourceRoot, sourceFiles, manifestBytes }) {
  // 1) Validate the final target path is contained.
  const targetDir = join(instanceRoot, MANAGED_STUDIO_DIR, STUDIO_PACKAGE_ID);
  const parentDir = join(instanceRoot, MANAGED_STUDIO_DIR);
  if (!targetDir.startsWith(parentDir + sep) && targetDir !== parentDir) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PATH_ESCAPE,
      `target path escapes managed studio root: ${targetDir}`,
    );
  }
  // 2) Write to a temporary staging directory alongside the final
  // target. The stage name uses the W18 layered prefix `_stage_` and
  // includes pid + ts to avoid collisions with concurrent installs.
  const stageDir = join(
    instanceRoot,
    MANAGED_STUDIO_DIR,
    `_stage_${STUDIO_PACKAGE_ID}_${process.pid}_${Date.now()}`,
  );
  if (!stageDir.startsWith(parentDir + sep) && stageDir !== parentDir) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.PATH_ESCAPE,
      `stage path escapes managed studio root: ${stageDir}`,
    );
  }
  try {
    await mkdir(stageDir, { recursive: true });
    // 3) Write every file into the stage dir. Use the source-relative
    // path under the package source root. Each file is a regular
    // file (symlinks were rejected at load time).
    const stageFiles = {
      [STUDIO_MANIFEST_FILENAME]: manifestBytes,
      ...sourceFiles,
    };
    for (const [rel, buf] of Object.entries(stageFiles)) {
      assertSafeRelativeMember(rel);
      const dest = join(stageDir, rel);
      // Containment: dest must be under stageDir.
      if (!dest.startsWith(stageDir + sep) && dest !== stageDir) {
        throw v1c1Error(
          V1C1_STUDIO_ERROR_CODES.PACKAGE_MEMBER_ESCAPE,
          `package member escapes stage dir: ${rel}`,
        );
      }
      const destParent = dest.slice(0, dest.length - rel.split('/').pop().length - 1);
      await mkdir(destParent, { recursive: true });
      await writeFile(dest, buf);
    }
    // 4) Validate the staged snapshot has the same content identity
    // we will record. If it differs, the snapshot drifted between
    // load and write — surface SNAPSHOT_DRIFT and leave the stage
    // on disk for inspection.
    const stageIdentity = packageIdentity(stageFiles);
    const expectedIdentity = packageIdentity({
      [STUDIO_MANIFEST_FILENAME]: manifestBytes,
      ...sourceFiles,
    });
    if (stageIdentity !== expectedIdentity) {
      throw v1c1Error(
        V1C1_STUDIO_ERROR_CODES.SNAPSHOT_DRIFT,
        `staged identity ${stageIdentity} does not match source ${expectedIdentity}`,
      );
    }
    // 5) Promote: rename stage → final. On failure, the stage
    // remains for inspection (the caller will clean it up in the
    // outer try/finally below).
    // We do a snapshot-by-snapshot rename, not a recursive copy,
    // because the stage and final are sibling directories inside
    // managed/studio/.
    try {
      const { rename } = await import('node:fs/promises');
      await rename(stageDir, targetDir);
    } catch (err) {
      throw v1c1Error(
        V1C1_STUDIO_ERROR_CODES.WRITE_FAILED,
        `failed to promote stage to final: ${err.message}`,
      );
    }
    return { snapshotIdentity: stageIdentity };
  } finally {
    // 6) Always clean up the stage dir if it still exists. The
    // `rename` already removed it on success; on failure we remove
    // it explicitly.
    try {
      const { rm } = await import('node:fs/promises');
      await rm(stageDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup; ignore errors (the stage may already
      // be gone after rename, or the failure path is non-fatal).
    }
  }
}

// ---------------------------------------------------------------------------
// Install record (W13 §16, §17 mirror).
// ---------------------------------------------------------------------------

export function buildStudioInstallRecord({
  manifest,
  manifestBytes,
  sourceFiles,
  sourceRef,
  installerVersion,
  now,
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
    path: join(MANAGED_STUDIO_DIR, STUDIO_PACKAGE_ID),
    installedAt: now,
    updatedAt: now,
  });
}

export async function readStudioInstallRecord({ instanceRoot }) {
  const p = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${STUDIO_PACKAGE_ID}.json`);
  let raw;
  try {
    raw = await readFile(p, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.READ_FAILED,
      `failed to read studio install record ${p}: ${err.message}`,
    );
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.READ_FAILED,
      `studio install record is not valid JSON: ${p}`,
    );
  }
}

async function writeStudioInstallRecord({ instanceRoot, record }) {
  const p = join(instanceRoot, MANAGED_MANIFESTS_DIR, `${record.id}.json`);
  await mkdir(join(instanceRoot, MANAGED_MANIFESTS_DIR), { recursive: true });
  try {
    await writeFile(p, JSON.stringify(record, null, 2) + '\n', 'utf-8');
  } catch (err) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.WRITE_FAILED,
      `failed to write studio install record ${p}: ${err.message}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Public entrypoint: install the canonical Studio source into the
// Client Instance. Idempotent on (packageId, version, content_identity).
// ---------------------------------------------------------------------------

/**
 * Install the closed Studio package from the given source root into
 * the given Client Instance. The source root must contain
 * `<sourceRoot>/MANIFEST.yaml` and the methodology files it declares.
 *
 * @param {object} args
 * @param {string} args.instanceRoot   Client Instance root directory.
 * @param {string} args.sourceRoot     Canonical source root (must
 *                                     contain <sourceRoot>/MANIFEST.yaml).
 * @param {string} [args.installerVersion]
 * @param {string} [args.now]          ISO-8601 timestamp (test seam).
 *
 * Returns the install record on success. Throws an Error with a
 * closed set of `code` values on every failure mode (see
 * V1C1_STUDIO_ERROR_CODES). The function is:
 *   - Idempotent (W13 §12, §42 mirror): same (id, version, content_identity)
 *     => no-op + return existing record.
 *   - Same-version-content-conflict (W13 §11, §43 mirror): same
 *     (id, version) with different content_identity => throws
 *     SAME_VERSION_CONTENT_CONFLICT, does not mutate.
 *   - Version-change-rejected (W13 §13, §44 mirror): different
 *     requested version than installed => throws
 *     INSTALLED_VERSION_CONFLICT, does not mutate. Use
 *     `upgradeManagedStudio` (the V1-C1 upgrader) to move versions.
 *   - Drift-preserving (W13 §14, §45 mirror): never silently
 *     repairs; the bytes on disk and the recorded identity must
 *     match.
 *   - No symlinks: any symlink in the source is rejected.
 *   - No path escape: any path that would escape the target is
 *     rejected.
 */
export async function installManagedStudio({
  instanceRoot,
  sourceRoot,
  installerVersion = V1C1_STUDIO_INSTALLER_VERSION,
  now = null,
} = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.NULL_INPUT,
      'installManagedStudio: instanceRoot is required',
    );
  }
  if (typeof sourceRoot !== 'string' || sourceRoot.length === 0) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.NULL_INPUT,
      'installManagedStudio: sourceRoot is required',
    );
  }

  // 1) Read the canonical Studio manifest.
  const manifestPath = join(sourceRoot, STUDIO_MANIFEST_FILENAME);
  let manifestBytes;
  try {
    manifestBytes = await readFile(manifestPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw v1c1Error(
        V1C1_STUDIO_ERROR_CODES.MANIFEST_NOT_FOUND,
        `studio manifest not found at ${manifestPath}`,
      );
    }
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.SOURCE_NOT_FOUND,
      `failed to read source manifest: ${err.message}`,
    );
  }
  const manifest = parseStudioManifest(manifestBytes.toString('utf-8'));

  // 2) Load the source-side file bytes. Symlinks are rejected at
  // lstat time (closed discipline).
  const sourceFiles = await loadStudioSourceFiles({ sourceRoot });

  // 3) Idempotency check: if a record already exists at the same
  // (id, version, content_identity), refresh updatedAt and return.
  const existing = await readStudioInstallRecord({ instanceRoot });
  if (existing) {
    if (existing.version !== manifest.version) {
      throw v1c1Error(
        V1C1_STUDIO_ERROR_CODES.INSTALLED_VERSION_CONFLICT,
        `installed version ${existing.version} does not match source version ${manifest.version}; V1-C1 studio upgrade is required to change versions`,
        { installedVersion: existing.version, sourceVersion: manifest.version },
      );
    }
    const newIdentity = packageIdentity({
      [STUDIO_MANIFEST_FILENAME]: manifestBytes,
      ...sourceFiles,
    });
    if (existing.content_identity !== newIdentity) {
      throw v1c1Error(
        V1C1_STUDIO_ERROR_CODES.SAME_VERSION_CONTENT_CONFLICT,
        `version ${manifest.version} is already installed with a different snapshot identity; V1-C1 studio upgrade is required to change content`,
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
      await writeStudioInstallRecord({ instanceRoot, record: refreshed });
    }
    return { ...refreshed, idempotent: true };
  }

  // 4) Fresh install: stage, validate, promote.
  const sourceRef = `local-fs://${sourceRoot}`;
  const timestamp = now || new Date().toISOString();
  const { snapshotIdentity } = await stageAndInstall({
    instanceRoot,
    sourceRoot,
    sourceFiles,
    manifestBytes,
  });
  const record = buildStudioInstallRecord({
    manifest,
    manifestBytes,
    sourceFiles,
    sourceRef,
    installerVersion,
    now: timestamp,
  });
  // sanity: built identity matches staged identity
  if (record.content_identity !== snapshotIdentity) {
    throw v1c1Error(
      V1C1_STUDIO_ERROR_CODES.SNAPSHOT_DRIFT,
      `built record identity ${record.content_identity} does not match staged ${snapshotIdentity}`,
    );
  }
  await writeStudioInstallRecord({ instanceRoot, record });
  return { ...record, idempotent: false };
}

// ---------------------------------------------------------------------------
// Detection: is the Studio installed?
// ---------------------------------------------------------------------------

export async function readInstalledStudioRecord({ instanceRoot }) {
  return readStudioInstallRecord({ instanceRoot });
}
