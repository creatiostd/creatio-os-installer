// W12 — src/runtime/materializer.js
// ============================================================================
// Client Runtime Materializer. W12 active entry point.
//
// PURPOSE
//   W11 produces a deterministic, valid resolution result. W12 turns
//   that result into durable, derived runtime state under the
//   Client Instance's `runtime/` root.
//
//   Runtime is DERIVED. It is NOT canonical. It is reconstructable
//   from the W11 resolution + the W10 promotion record + the
//   selected installed artifacts. W12 never replaces `domain/`,
//   `records/`, or `managed/`.
//
// LAYERS
//   - src/resolution/coordinator.js  : W11 Resolver (consumes; pure)
//   - src/runtime/materializer.js    : W12 Materializer (this module; I/O)
//   - adapters/opensquad/            : engine translation (boundary)
//
// W12 OWNS
//   - reading a W11 ResolverResult and verifying it is materializable
//   - verifying that the governed context bytes selected by the W11
//     resolution still match their W10 content_identity at
//     materialization time
//   - writing a build record, a manifest, and a materialized tree
//   - opening ephemeral sessions that reference the build
//   - recording operational failure provenance
//
// W12 DOES NOT OWN
//   - W11 resolution semantics (no re-resolution, no build_ref recompute)
//   - W10 governance mutation
//   - managed/ canonical state mutation
//   - canonical context mutation
//   - second vertical, distribution, install, upgrade
//   - generic knowledge of the OpenSquad engine format
// ============================================================================

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { createHash } from 'node:crypto';

import { validateResolverResult } from '../../platform-core/public/contracts/resolver/resolver-contract.contract.js';
import {
  findLatestPromotionForTarget,
} from '../governance/canonicalContextPromotion.js';
import { ephemeralId, LABEL } from '../../platform-core/public/types/identity.js';

// ---------------------------------------------------------------------------
// Version + roots
// ---------------------------------------------------------------------------
export const W12_MATERIALIZER_VERSION = '0.1.0';

export const RUNTIME_ROOTS = Object.freeze({
  BUILDS: 'runtime/builds',
  MANIFESTS: 'runtime/manifests',
  MATERIALIZED: 'runtime/materialized',
  WORKSPACES: 'runtime/workspaces',
  SESSIONS: 'runtime/sessions',
  FAILED: 'runtime/failed',
});

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
export class MaterializerError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'MaterializerError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}

// ---------------------------------------------------------------------------
// Filesystem key derivation
// ---------------------------------------------------------------------------
// Logical build identity is `sha256:<64hex>` (the W11 build_ref). For
// filesystem paths we strip the `sha256:` prefix and use the 64 hex
// characters verbatim. The mapping is:
//   sha256:abcdef...      ->    abcdef...
//   sha256:1234...        ->    1234...
// It is deterministic, collision-safe (same content => same key), and
// reversible given the original build_ref. The full build_ref is
// preserved in every record body and on the materialized tree manifest.
// ---------------------------------------------------------------------------
export function runtimeKeyFromBuildRef(buildRef) {
  if (typeof buildRef !== 'string' || buildRef.length === 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_BUILD_REF',
      'runtimeKeyFromBuildRef: buildRef must be a non-empty string',
    );
  }
  if (buildRef.includes('/') || buildRef.includes(sep)) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_BUILD_REF',
      'runtimeKeyFromBuildRef: buildRef must not contain path separators',
    );
  }
  if (buildRef.startsWith('sha256:')) {
    return buildRef.slice('sha256:'.length);
  }
  return buildRef;
}

// ---------------------------------------------------------------------------
// Pre-flight rejection
// ---------------------------------------------------------------------------
function rejectIfNotMaterializable(resolution) {
  if (!resolution || typeof resolution !== 'object') {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_RESOLUTION',
      'materializeResolution: resolution must be an object',
    );
  }
  if (resolution.status !== 'ok') {
    throw new MaterializerError(
      'CREATIO_RUNTIME_RESOLUTION_NOT_OK',
      `materializeResolution: refused to materialize non-ok resolution (status=${resolution.status}, failure_code=${resolution.failure_code ?? 'n/a'})`,
    );
  }
  if (resolution.build_ref === null || resolution.build_ref === undefined) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_NULL_BUILD_REF',
      'materializeResolution: refused to materialize resolution with null build_ref',
    );
  }
  if (typeof resolution.build_ref !== 'string' || resolution.build_ref.length === 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_BUILD_REF',
      'materializeResolution: resolution.build_ref must be a non-empty string when status=ok',
    );
  }
}

// ---------------------------------------------------------------------------
// Sort + canonical-JSON helpers (deterministic record emission)
// ---------------------------------------------------------------------------
function sortBy(arr, keyFn) {
  return [...arr].sort((a, b) => {
    const ka = String(keyFn(a) || '');
    const kb = String(keyFn(b) || '');
    if (ka < kb) return -1;
    if (ka > kb) return 1;
    return 0;
  });
}

// ---------------------------------------------------------------------------
// Effective context identification
// ---------------------------------------------------------------------------
// W11's ResolverResult does not expose an `effective_context` field; the
// effective set is encoded only in build_ref (and the inverse of
// `unmet_requirements`). W12 takes the original request alongside the
// resolution so it can compute the effective governed context set:
//   effective = request.context_requirements.map(cr => cr.context_ref)
//              − resolution.unmet_requirements.map(ur => ur.context_ref)
//   (unmet_requirements carries the context_ref field; we use that.)
// ---------------------------------------------------------------------------
function computeEffectiveContextRefs({ request, resolution }) {
  if (!request || !Array.isArray(request.context_requirements)) return [];
  const unmet = new Set(
    (resolution.unmet_requirements || [])
      .map((u) => (u && typeof u.context_ref === 'string' ? u.context_ref : null))
      .filter(Boolean),
  );
  const out = [];
  for (const cr of request.context_requirements) {
    if (!cr || typeof cr.context_ref !== 'string') continue;
    if (unmet.has(cr.context_ref)) continue;
    out.push(cr.context_ref);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Selected-context drift verification
// ---------------------------------------------------------------------------
// W12 verifies ONLY the governed context inputs selected by the W11
// resolution being materialized. An unrelated governed target whose
// bytes have changed does NOT block a build that does not depend on
// it (per §2 and §27: effective resolution, not global state).
//
// For each selected context_ref, the live file under
// domain/canonical-context/<ref> is hashed with SHA-256 and compared
// against the latest W10 promotion record's content_identity. A
// mismatch rejects materialization.
// ---------------------------------------------------------------------------
async function verifyEffectiveContextDrift({ instanceRoot, effectiveContextRefs }) {
  const drift = [];
  for (const ref of effectiveContextRefs) {
    const latest = await findLatestPromotionForTarget(ref, { instanceRoot });
    if (!latest || !latest.content_identity) {
      // No promotion record yet, or malformed: a context_ref that
      // contributed to a status=ok resolution must have a
      // content_identity in W10 history. If the record is missing,
      // the resolution is unsound. We fail closed.
      drift.push({ target: ref, reason: 'no-promotion-record' });
      continue;
    }
    const m = /^sha256:([0-9a-f]{64})$/.exec(latest.content_identity);
    if (!m) {
      // Not a canonical sha256 reference. We cannot verify; fail
      // closed rather than silently passing.
      drift.push({ target: ref, reason: 'non-canonical-content-identity' });
      continue;
    }
    const livePath = join(instanceRoot, 'domain', 'canonical-context', ref);
    let liveBytes;
    try {
      liveBytes = await readFile(livePath, 'utf-8');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        drift.push({ target: ref, reason: 'file-missing' });
        continue;
      }
      throw err;
    }
    const actual = `sha256:${createHash('sha256').update(liveBytes, 'utf-8').digest('hex')}`;
    if (actual !== latest.content_identity) {
      drift.push({ target: ref, expected: latest.content_identity, actual });
    }
  }
  return drift;
}

// ---------------------------------------------------------------------------
// Selected installed-artifact verification
// ---------------------------------------------------------------------------
// W11's transitional installed-state representation provides
// (kind, version, content_identity) for each selected artifact. The
// content_identity is metadata supplied by the W7 vertical registry /
// managed/manifests records; we do NOT have guaranteed byte access to
// the source of truth for transitional artifacts (the canonical
// installed state for byte-level identity is a future migration
// concern). W12 reports the limitation explicitly: it verifies
// metadata shape only, not bytes. We refuse to read Product Source
// (resources/, verticals/, studios/) as a substitute installed
// authority.
// ---------------------------------------------------------------------------
function verifySelectedArtifactProvenance({ resolution }) {
  const issues = [];
  const selected = resolution.resolved_artifacts || [];
  for (const a of selected) {
    if (!a || typeof a !== 'object') {
      issues.push({ kind: a && a.kind, reason: 'not-an-object' });
      continue;
    }
    if (typeof a.kind !== 'string' || a.kind.length === 0) {
      issues.push({ kind: a.kind, reason: 'missing-kind' });
      continue;
    }
    if (typeof a.content_identity !== 'string' || a.content_identity.length === 0) {
      // content_identity metadata is required for any selected artifact;
      // without it the provenance cannot be bound to build_ref.
      issues.push({ kind: a.kind, reason: 'missing-content-identity-metadata' });
      continue;
    }
    if (!/^sha256:[0-9a-f]{64}$/.test(a.content_identity)) {
      // Non-canonical. We can still build — the value is what the
      // installed-state reader produced — but we flag it.
      issues.push({ kind: a.kind, reason: 'non-canonical-content-identity' });
    }
  }
  return { selected_count: selected.length, issues };
}

// ---------------------------------------------------------------------------
// Build record (immutable provenance per build_ref)
// ---------------------------------------------------------------------------
// Each build_ref has exactly one build record at runtime/builds/<key>.json.
// On a re-materialize of the same build_ref, the existing record's
// provenance is compared to the current request. If it matches, we
// return the existing record (idempotent). If it differs, we throw
// CREATIO_RUNTIME_BUILD_INTEGRITY_CONFLICT.
// ---------------------------------------------------------------------------
function buildRecordPath({ instanceRoot, fsKey }) {
  return join(instanceRoot, RUNTIME_ROOTS.BUILDS, `${fsKey}.json`);
}

function buildRecordProvenance({ resolution }) {
  return {
    resolution_status: resolution.status,
    resolution_build_ref: resolution.build_ref,
    resolution_diagnostics: resolution.diagnostics || {},
    selected_artifact_count: (resolution.resolved_artifacts || []).length,
    selected_artifact_kinds: sortBy(
      (resolution.resolved_artifacts || []).map((a) => a.kind),
      (k) => k,
    ),
    selected_artifact_identities: sortBy(
      (resolution.resolved_artifacts || []).map((a) => ({
        kind: a.kind,
        version: a.version,
        content_identity: a.content_identity,
      })),
      (a) => `${a.kind}|${a.version || ''}|${a.content_identity || ''}`,
    ),
  };
}

async function readExistingBuildRecord({ instanceRoot, fsKey }) {
  const path = buildRecordPath({ instanceRoot, fsKey });
  try {
    const raw = await readFile(path, 'utf-8');
    return { path, record: JSON.parse(raw) };
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeBuildRecord({
  instanceRoot, fsKey, buildRef, resolution, now, materializerVersion, existing,
}) {
  const dir = join(instanceRoot, RUNTIME_ROOTS.BUILDS);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${fsKey}.json`);
  const provenance = buildRecordProvenance({ resolution });

  if (existing) {
    if (existing.materializer_version !== materializerVersion
        || existing.build_ref !== buildRef
        || JSON.stringify(existing.provenance) !== JSON.stringify(provenance)) {
      throw new MaterializerError(
        'CREATIO_RUNTIME_BUILD_INTEGRITY_CONFLICT',
        `materializeResolution: existing build record for ${fsKey} has divergent provenance`,
        {
          existing: {
            build_ref: existing.build_ref,
            materializer_version: existing.materializer_version,
            provenance: existing.provenance,
          },
          incoming: {
            build_ref: buildRef,
            materializer_version: materializerVersion,
            provenance,
          },
        },
      );
    }
    return { path, record: existing, status: 'already-materialized' };
  }

  const record = {
    schema: 'creatio.runtime.build-record/v1',
    build_ref: buildRef,
    fs_key: fsKey,
    materializer_version: materializerVersion,
    materializer: 'src/runtime/materializer.js',
    created_at: now,
    provenance,
  };
  await writeFile(path, `${JSON.stringify(record, null, 2)}\n`, 'utf-8');
  return { path, record, status: 'created' };
}

// ---------------------------------------------------------------------------
// Manifest (deterministic re-derivation of the W11 result)
// ---------------------------------------------------------------------------
function manifestPath({ instanceRoot, fsKey }) {
  return join(instanceRoot, RUNTIME_ROOTS.MANIFESTS, `${fsKey}.json`);
}

async function writeManifest({
  instanceRoot, fsKey, buildRef, resolution, now, materializerVersion, effectiveContextRefs,
}) {
  const dir = join(instanceRoot, RUNTIME_ROOTS.MANIFESTS);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${fsKey}.json`);
  const manifest = {
    schema: 'creatio.runtime.manifest/v1',
    build_ref: buildRef,
    fs_key: fsKey,
    materializer_version: materializerVersion,
    generated_at: now,
    resolution_status: resolution.status,
    resolution_failure_code: resolution.failure_code ?? null,
    resolution_unmet_requirements: resolution.unmet_requirements || [],
    resolution_unresolved_artifacts: resolution.unresolved_artifacts || [],
    resolution_conflicts: resolution.conflicts || [],
    effective_context_refs: sortBy(effectiveContextRefs, (r) => r),
    selected_artifacts: sortBy(
      (resolution.resolved_artifacts || []).map((a) => ({
        kind: a.kind,
        version: a.version,
        content_identity: a.content_identity,
      })),
      (a) => a.kind,
    ),
    build_record_ref: join(RUNTIME_ROOTS.BUILDS, `${fsKey}.json`),
  };
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8');
  return { path, manifest };
}

// ---------------------------------------------------------------------------
// Materialized tree
// ---------------------------------------------------------------------------
// runtime/materialized/<fsKey>/ — the generated, derived output root.
// Contains:
//   context/<ref>    — copy of the live canonical-context file for
//                      each selected governed context
//   manifest.json    — the materialized-tree manifest (operational;
//                      not authority)
// No opensquad/ tree is produced by generic W12. Engine
// representation is the OpenSquad adapter's job and is invoked
// through adapters/opensquad/translateEngineRepresentation(), which
// is wired only when the W11 selection explicitly opts-in via the
// resolution's selected_artifacts metadata (see §5: conditional
// integration). For W12 we classify opensquad output as
// LEGACY_COMPATIBILITY_DERIVED_OUTPUT and emit it only when the
// W11 selection declares an opensquad adapter binding.
// ---------------------------------------------------------------------------
function treeRootPath({ instanceRoot, fsKey }) {
  return join(instanceRoot, RUNTIME_ROOTS.MATERIALIZED, fsKey);
}

function dirnameSafe(p) {
  const i = p.lastIndexOf('/');
  return i === -1 ? '' : p.slice(0, i);
}
function basenameSafe(p) {
  const i = p.lastIndexOf('/');
  return i === -1 ? p : p.slice(i + 1);
}

// Detect whether the W11 resolution opts the build into OpenSquad
// engine translation. The W11 ResolverResult does not carry an
// explicit binding; we conservatively require an artifact whose
// kind is a vertical-type (matches any kind starting with
// `vertical.`). If no such artifact is selected, we do NOT emit
// OpenSquad output. W12 will be revisited in a later week if
// vertical-binding becomes a Core-level concept.
function resolutionBindsOpenSquad(resolution) {
  const sel = resolution.resolved_artifacts || [];
  return sel.some((a) => {
    if (!a || typeof a.kind !== 'string') return false;
    // No hardcoded product names. The kind is opaque to generic
    // Runtime; we only check the structural prefix that verticals
    // advertise in W7 manifests.
    return a.kind.startsWith('vertical.');
  });
}

async function writeMaterializedTree({
  instanceRoot, fsKey, buildRef, resolution, now, materializerVersion,
  effectiveContextRefs, drift, selectedArtifactProvenance,
}) {
  const root = treeRootPath({ instanceRoot, fsKey });
  await mkdir(root, { recursive: true });
  const tree = {
    schema: 'creatio.runtime.materialized-tree/v1',
    build_ref: buildRef,
    fs_key: fsKey,
    materializer_version: materializerVersion,
    generated_at: now,
    drift_at_materialization: drift,
    selected_artifact_provenance: selectedArtifactProvenance,
    files: [],
  };

  for (const ref of sortBy(effectiveContextRefs, (r) => r)) {
    const source = join(instanceRoot, 'domain', 'canonical-context', ref);
    const targetDir = join(root, 'context', dirnameSafe(ref));
    await mkdir(targetDir, { recursive: true });
    const targetFile = join(targetDir, basenameSafe(ref));
    const liveBytes = await readFile(source, 'utf-8');
    await writeFile(targetFile, liveBytes, 'utf-8');
    const latest = await findLatestPromotionForTarget(ref, { instanceRoot });
    tree.files.push({
      path: `context/${ref}`,
      source: `domain/canonical-context/${ref}`,
      content_identity: latest ? latest.content_identity : null,
      bytes: Buffer.byteLength(liveBytes, 'utf-8'),
    });
  }

  // Conditional OpenSquad engine translation. Classified as
  // LEGACY_COMPATIBILITY_DERIVED_OUTPUT. See module header.
  if (resolutionBindsOpenSquad(resolution)) {
    const osDir = join(root, 'opensquad');
    await mkdir(osDir, { recursive: true });
    const compat = {
      classification: 'LEGACY_COMPATIBILITY_DERIVED_OUTPUT',
      build_ref: buildRef,
      generated_at: now,
      materializer_version: materializerVersion,
      note: 'OpenSquad engine representation is produced by adapters/opensquad/. W12 only emits this compatibility marker when the W11 selection includes a vertical-type artifact.',
    };
    const compatPath = join(osDir, 'compatibility.json');
    const compatJson = `${JSON.stringify(compat, null, 2)}\n`;
    await writeFile(compatPath, compatJson, 'utf-8');
    const compatIdentity = `sha256:${createHash('sha256').update(compatJson, 'utf-8').digest('hex')}`;
    tree.files.push({
      path: 'opensquad/compatibility.json',
      source: 'derived',
      content_identity: compatIdentity,
      bytes: Buffer.byteLength(compatJson, 'utf-8'),
    });
  }

  const treeManifestPath = join(root, 'manifest.json');
  const treeJson = `${JSON.stringify(tree, null, 2)}\n`;
  await writeFile(treeManifestPath, treeJson, 'utf-8');
  tree.files.push({
    path: 'manifest.json',
    source: 'derived',
    content_identity: `sha256:${createHash('sha256').update(treeJson, 'utf-8').digest('hex')}`,
    bytes: Buffer.byteLength(treeJson, 'utf-8'),
  });
  return { root, tree };
}

// ---------------------------------------------------------------------------
// Active entry point
// ---------------------------------------------------------------------------
// Inputs:
//   instanceRoot: string — the Client Instance directory
//   resolution:   ResolverResult — a W11 result (validated by Core
//                 contract). MUST be status=ok and have a non-null
//                 build_ref.
//   options:
//     request: ResolverRequest — the original W11 request, required
//              to determine the effective selected context set.
//     now:     ISO-8601 timestamp (test seam)
//     session: if true, also opens an ephemeral session
//
// Output:
//   { ok: true,
//     status: 'created' | 'already-materialized',
//     build_ref,
//     fs_key,
//     materializer_version,
//     build_record, manifest, materialized_root,
//     drift,
//     selected_artifact_provenance,
//     session? }
//
// Errors (MaterializerError):
//   - CREATIO_RUNTIME_INVALID_INSTANCE_ROOT
//   - CREATIO_RUNTIME_RESOLUTION_RESULT_INVALID
//   - CREATIO_RUNTIME_INVALID_RESOLUTION
//   - CREATIO_RUNTIME_RESOLUTION_NOT_OK
//   - CREATIO_RUNTIME_NULL_BUILD_REF
//   - CREATIO_RUNTIME_INVALID_BUILD_REF
//   - CREATIO_RUNTIME_CONTEXT_DRIFT
//   - CREATIO_RUNTIME_BUILD_INTEGRITY_CONFLICT
// ---------------------------------------------------------------------------
export async function materializeResolution(instanceRoot, resolution, options = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_INSTANCE_ROOT',
      'materializeResolution: instanceRoot is required',
    );
  }

  // Boundary check: Core contract MUST accept the resolution.
  const v = validateResolverResult(resolution);
  if (!v.ok) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_RESOLUTION_RESULT_INVALID',
      `materializeResolution: resolution failed Core contract: ${v.reason}`,
    );
  }
  rejectIfNotMaterializable(resolution);

  const buildRef = resolution.build_ref;
  const fsKey = runtimeKeyFromBuildRef(buildRef);
  const now = options.now || new Date().toISOString();
  const materializerVersion = W12_MATERIALIZER_VERSION;

  // 1. Identify the effective context set (selected by W11).
  const effectiveContextRefs = computeEffectiveContextRefs({
    request: options.request,
    resolution,
  });

  // 2. Drift check on the EFFECTIVE selection only.
  const drift = await verifyEffectiveContextDrift({
    instanceRoot,
    effectiveContextRefs,
  });
  if (drift.length > 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_CONTEXT_DRIFT',
      `materializeResolution: ${drift.length} selected context target(s) drifted after resolution`,
      { drift },
    );
  }

  // 3. Selected-artifact metadata check.
  const selectedArtifactProvenance = verifySelectedArtifactProvenance({ resolution });

  // 4. Build record (idempotent + integrity-protected).
  const existingRecordResult = await readExistingBuildRecord({ instanceRoot, fsKey });
  const existing = existingRecordResult ? existingRecordResult.record : null;
  const { path: buildPath, record, status } = await writeBuildRecord({
    instanceRoot, fsKey, buildRef, resolution, now, materializerVersion, existing,
  });

  // 5. Manifest.
  const manifestResult = await writeManifest({
    instanceRoot, fsKey, buildRef, resolution, now, materializerVersion, effectiveContextRefs,
  });
  const manifestPath = manifestResult.path;
  const manifest = manifestResult.manifest;

  // 6. Materialized tree.
  const { root: materializedRoot, tree } = await writeMaterializedTree({
    instanceRoot, fsKey, buildRef, resolution, now, materializerVersion,
    effectiveContextRefs, drift, selectedArtifactProvenance,
  });

  const out = {
    ok: true,
    status,
    build_ref: buildRef,
    fs_key: fsKey,
    materializer_version: materializerVersion,
    build_record: { path: buildPath, record },
    manifest: { path: manifestPath, manifest },
    materialized_root: materializedRoot,
    materialized_files: tree.files,
    drift,
    selected_artifact_provenance: selectedArtifactProvenance,
  };

  if (options.session) {
    const session = await openSession({ instanceRoot, buildRef, fsKey, now, materializerVersion });
    out.session = session;
  }
  return out;
}

// ---------------------------------------------------------------------------
// openSession — ephemeral UUID session, independent of build_ref
// ---------------------------------------------------------------------------
// Same build may have many sessions. Session creation does not
// mutate the deterministic build record / manifest / materialized
// tree; it only adds entries under runtime/sessions/ and
// runtime/workspaces/.
// ---------------------------------------------------------------------------
export async function openSession({ instanceRoot, buildRef, fsKey, now, materializerVersion }) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_INSTANCE_ROOT',
      'openSession: instanceRoot is required',
    );
  }
  if (typeof buildRef !== 'string' || buildRef.length === 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_BUILD_REF',
      'openSession: buildRef must be a non-empty string',
    );
  }
  const effectiveFsKey = fsKey || runtimeKeyFromBuildRef(buildRef);
  const sessionId = ephemeralId();
  const sessionRecord = {
    schema: 'creatio.runtime.session/v1',
    session_id: sessionId,
    label: LABEL.SESSION,
    build_ref: buildRef,
    fs_key: effectiveFsKey,
    materializer_version: materializerVersion || W12_MATERIALIZER_VERSION,
    created_at: now || new Date().toISOString(),
    status: 'open',
  };
  const sessionsDir = join(instanceRoot, RUNTIME_ROOTS.SESSIONS);
  await mkdir(sessionsDir, { recursive: true });
  const sessionPath = join(sessionsDir, `${sessionId}.json`);
  await writeFile(sessionPath, `${JSON.stringify(sessionRecord, null, 2)}\n`, 'utf-8');
  const workspaceDir = join(instanceRoot, RUNTIME_ROOTS.WORKSPACES, sessionId);
  await mkdir(workspaceDir, { recursive: true });
  return { session_id: sessionId, record: sessionRecord, workspace_dir: workspaceDir, session_path: sessionPath };
}

// ---------------------------------------------------------------------------
// recordFailure — write a W12-owned failure record under
// runtime/failed/<session_id>.json. Operational provenance only;
// never authoritative for build state.
// ---------------------------------------------------------------------------
export async function recordFailure({
  instanceRoot, sessionId, buildRef, failureCode, stage, now, detail,
}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw new MaterializerError(
      'CREATIO_RUNTIME_INVALID_INSTANCE_ROOT',
      'recordFailure: instanceRoot is required',
    );
  }
  const id = sessionId || ephemeralId();
  const record = {
    schema: 'creatio.runtime.failure/v1',
    session_id: id,
    label: LABEL.SESSION,
    build_ref: buildRef || null,
    failure_code: failureCode || 'CREATIO_RUNTIME_FAILURE',
    stage: stage || 'materialize',
    detail: detail || null,
    recorded_at: now || new Date().toISOString(),
  };
  const dir = join(instanceRoot, RUNTIME_ROOTS.FAILED);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${id}.json`);
  await writeFile(path, `${JSON.stringify(record, null, 2)}\n`, 'utf-8');
  return { session_id: id, path, record };
}

// Re-export the roots under the historical alias.
export { RUNTIME_ROOTS as RUNTIME_PATHS };
