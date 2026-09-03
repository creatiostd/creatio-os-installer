// PO3 — src/product-operations/verticalCandidate.js
// ============================================================================
// Vertical Candidate surface (Product Operations V1 / PO3).
//
// A Vertical Candidate is a CLOSED, READ-ONLY projection of the W11
// installed-state: it answers "which installed Verticals exist and
// what closed surface do they expose to PO3?", nothing more.
//
// PO3 candidate surface DOES NOT:
//   - mutate any state
//   - import a Vertical's runtime / state-machine / squad semantics
//   - infer candidate selection
//   - score, rank, or recommend
//   - bind to a Work
//   - import from platform-core/internal/**
//
// The candidate is a thin wrapper over the W4 closed manifest
// contract. PO3 reads only the closed subset it knows about:
//   - `vertical_id` (string)
//   - `vertical_version` (string, optional)
//   - `schema_version` (string, optional)
//   - `capabilities` (array of opaque strings)
//   - `extension_surface.bindings[*].skill_id` (for capability
//      realization cross-check)
//
// Source independence (PO3 §57):
//   The candidate surface accepts a Vertical manifest as INPUT. PO3
//   does NOT walk `managed/verticals/`. Discovery is the W11/W13
//   surface; the candidate module is a pure mapper from the W11
//   installed-state entry to a closed PO3 candidate record.
//
// ProductSource vs. candidate (PO3 §28):
//   The "product source" is the upstream package author (Studio for
//   Studio skills, a Vertical for its own claimed capabilities). The
//   "candidate" is the W11 installed-state record for a Vertical
//   package. The candidate surface never confuses the two: a
//   candidate is a *claim of realization*, not a proof.
//
// Genericity (PO3 §38 / §47):
//   No service-specific token, no client name, no platform
//   assumption. A candidate for a different vertical domain
//   (e.g. "design-system-audit" or "engineering-review") is built
//   the same way as one for "monthly-content-planning".
// ============================================================================

import { createHash } from 'node:crypto';

import {
  CAPABILITY_ERROR_CODES,
  CAPABILITY_SCHEMA_VERSION,
} from './capabilityModel.js';

// ---------------------------------------------------------------------------
// Closed error code alias — the candidate surface is a thin mapper;
// its errors re-use the model error set.
// ---------------------------------------------------------------------------

export const VERTICAL_CANDIDATE_SCHEMA_VERSION = CAPABILITY_SCHEMA_VERSION;

export const VERTICAL_CANDIDATE_ERROR_CODES = Object.freeze({
  ...CAPABILITY_ERROR_CODES,
  NOT_INSTALLED: 'CREATIO_OS_VERTICAL_CANDIDATE_NOT_INSTALLED',
  MANIFEST_INVALID: 'CREATIO_OS_VERTICAL_CANDIDATE_MANIFEST_INVALID',
});

// ---------------------------------------------------------------------------
// Closed candidate record shape. All fields are frozen.
//
//   {
//     verticalId:         string        // vertical_id from the W4 manifest
//     verticalVersion:    string|null   // vertical_version if present
//     schemaVersion:      string|null   // schema_version if present
//     schemaRef:          string|null   // first schema_refs[0] if present
//     declaredCapabilities: string[]    // closed subset of `capabilities`
//     realizedCapabilities:  string[]    // closed subset of bindings[].skill_id
//     source:             'installed'   // closed 1-value set; no other source
//     manifestContentIdentity: string|null  // sha256:<64hex> of the manifest
//                                          //   (caller supplies this OR null)
//     candidateId:        sha256:<64hex> // content-addressed id over closed
//                                          //   subset
//   }
//
// The candidateId identity uses the CLOSED subset of the manifest,
// NOT the full manifest body. This is the source-independence
// discipline: a candidate identity is reproducible from the same
// closed inputs.
// ---------------------------------------------------------------------------

const SOURCE_INSTALLED = 'installed';

function safeString(v) {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function safeStringArray(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v) {
    if (typeof x === 'string' && x.length > 0) out.push(x);
  }
  return out;
}

function safeRealizedSkills(extensionSurface) {
  if (!extensionSurface || typeof extensionSurface !== 'object' || Array.isArray(extensionSurface)) {
    return [];
  }
  const bindings = extensionSurface.bindings;
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) {
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const k of Object.keys(bindings)) {
    const b = bindings[k];
    if (b && typeof b === 'object' && typeof b.skill_id === 'string' && b.skill_id.length > 0) {
      if (!seen.has(b.skill_id)) {
        seen.add(b.skill_id);
        out.push(b.skill_id);
      }
    }
  }
  return out;
}

function safeSchemaRef(schemaRefs) {
  if (!Array.isArray(schemaRefs)) return null;
  for (const r of schemaRefs) {
    if (typeof r === 'string' && r.length > 0) return r;
  }
  return null;
}

function safeContentIdentity(v) {
  if (typeof v !== 'string') return null;
  if (v.length === 0) return null;
  return v;
}

function buildCandidateId({ verticalId, verticalVersion, schemaVersion, declaredCapabilities, realizedCapabilities }) {
  // Content-addressed sha256 over the closed subset. Same
  // closed-subset inputs ALWAYS produce the same id (PO3 §58).
  const canonical = [
    String(VERTICAL_CANDIDATE_SCHEMA_VERSION),
    String(verticalId),
    String(verticalVersion || ''),
    String(schemaVersion || ''),
    'declared=' + declaredCapabilities.slice().sort().join(','),
    'realized=' + realizedCapabilities.slice().sort().join(','),
  ].join('\t');
  return `sha256:${createHash('sha256').update(canonical, 'utf-8').digest('hex')}`;
}

// ---------------------------------------------------------------------------
// Public mapper: build a single closed candidate record from one
// W11 installed-state entry.
//
//   buildVerticalCandidate({
//     installedState: { ... },        // entry from readInstalledState
//                                       //   OR a closed object with
//                                       //   { vertical_id, ... } shape
//     manifest: { ... } | null,        // optional: parsed W4 manifest
//                                       //   (the closed subset is read)
//     options: { contentIdentity?: string }
//   })
//
// The candidate surface accepts a `manifest` as INPUT and uses
// only the closed fields. It does NOT walk the filesystem. It
// does NOT import the W4 contract runtime validator (the candidate
// is a STUDIO-side reader; authority is W11).
//
// Throws ONLY for argument errors; surfaces manifest shape issues
// as a frozen `ok: false` record with a closed error code.
// ---------------------------------------------------------------------------

export function buildVerticalCandidate({
  installedState = null,
  manifest = null,
  options = {},
} = {}) {
  if (installedState == null && manifest == null) {
    const err = new Error('buildVerticalCandidate: either installedState or manifest is required');
    err.code = VERTICAL_CANDIDATE_ERROR_CODES.INVALID;
    err.detail = { reason: 'installedState_or_manifest_required' };
    throw err;
  }

  // The closed manifest subset. PO3 never reads fields outside
  // the closed surface.
  const m = manifest || installedState;
  if (!m || typeof m !== 'object' || Array.isArray(m)) {
    return Object.freeze({
      ok: false,
      code: VERTICAL_CANDIDATE_ERROR_CODES.MANIFEST_INVALID,
      reason: 'manifest must be a non-array object',
    });
  }
  const verticalId = safeString(m.vertical_id);
  if (!verticalId) {
    return Object.freeze({
      ok: false,
      code: VERTICAL_CANDIDATE_ERROR_CODES.MANIFEST_INVALID,
      reason: 'vertical_id missing or non-string',
    });
  }

  const verticalVersion = safeString(m.vertical_version);
  const schemaVersion = safeString(m.schema_version);
  const schemaRef = safeSchemaRef(m.schema_refs);
  const declaredCapabilities = safeStringArray(m.capabilities);
  const realizedCapabilities = safeRealizedSkills(m.extension_surface);
  const contentIdentity = safeContentIdentity(options.contentIdentity);

  let candidateId;
  try {
    candidateId = buildCandidateId({
      verticalId,
      verticalVersion,
      schemaVersion,
      declaredCapabilities,
      realizedCapabilities,
    });
  } catch (err) {
    const e = new Error(`buildVerticalCandidate: identity derivation failed: ${err && err.message ? err.message : 'unknown'}`);
    e.code = VERTICAL_CANDIDATE_ERROR_CODES.INVALID;
    e.detail = { reason: 'identity_derivation_failed' };
    throw e;
  }

  return Object.freeze({
    ok: true,
    schemaVersion: VERTICAL_CANDIDATE_SCHEMA_VERSION,
    verticalId: Object.freeze(verticalId),
    verticalVersion: verticalVersion === null ? null : Object.freeze(verticalVersion),
    schemaVersionRaw: schemaVersion === null ? null : Object.freeze(schemaVersion),
    schemaRef: schemaRef === null ? null : Object.freeze(schemaRef),
    declaredCapabilities: Object.freeze(declaredCapabilities.slice()),
    realizedCapabilities: Object.freeze(realizedCapabilities.slice()),
    source: Object.freeze(SOURCE_INSTALLED),
    manifestContentIdentity: contentIdentity === null ? null : Object.freeze(contentIdentity),
    candidateId: Object.freeze(candidateId),
  });
}

// ---------------------------------------------------------------------------
// Public mapper: build the closed candidate list from a W11
// installed-state object.
//
//   buildVerticalCandidateList({ installedState, verticalManifests })
//
//   - `installedState` (object) — the W11 readInstalledState result.
//   - `verticalManifests` (object) — map of `verticalId -> parsed
//     manifest object`. PO3 does NOT walk `managed/verticals/`; the
//     caller supplies already-loaded manifests.
//
// Returns a frozen list. The closed source is "installed"; no other
// source is accepted. A W11 entry that lacks a manifest is reported
// as `ok: false` on its own slot, NOT silently dropped — the caller
// gets a complete view of every W11-discovered vertical.
// ---------------------------------------------------------------------------

export function buildVerticalCandidateList({
  installedState = null,
  verticalManifests = {},
} = {}) {
  if (installedState == null || typeof installedState !== 'object' || Array.isArray(installedState)) {
    const err = new Error('buildVerticalCandidateList: installedState is required');
    err.code = VERTICAL_CANDIDATE_ERROR_CODES.INVALID;
    err.detail = { reason: 'installedState_required' };
    throw err;
  }
  if (verticalManifests == null || typeof verticalManifests !== 'object' || Array.isArray(verticalManifests)) {
    const err = new Error('buildVerticalCandidateList: verticalManifests must be an object when present');
    err.code = VERTICAL_CANDIDATE_ERROR_CODES.INVALID;
    err.detail = { reason: 'verticalManifests_must_be_object' };
    throw err;
  }

  // W11 reports `installed_artifacts` with `kind` strings. The
  // closed set of vertical kinds is `package:<id>`. PO3 accepts
  // ONLY artifacts whose kind starts with `package:`. Studio
  // packages (kind: 'studio') and managed-core packages
  // (kind: 'core') are out of PO3's surface — PO3 is vertical-only.
  const artifacts = Array.isArray(installedState.installed_artifacts)
    ? installedState.installed_artifacts
    : [];
  const verticalArtifactKinds = [];
  const seen = new Set();
  for (const a of artifacts) {
    if (!a || typeof a !== 'object') continue;
    if (typeof a.kind !== 'string') continue;
    if (!a.kind.startsWith('package:')) continue;
    const id = a.kind.slice('package:'.length);
    if (typeof id !== 'string' || id.length === 0) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    verticalArtifactKinds.push({ id, artifact: a });
  }
  // Sort by id for stable output.
  verticalArtifactKinds.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const out = [];
  for (const { id, artifact } of verticalArtifactKinds) {
    const manifest = Object.prototype.hasOwnProperty.call(verticalManifests, id)
      ? verticalManifests[id]
      : null;
    if (manifest == null) {
      // Surface the gap truthfully. A W11 install record without a
      // resolved manifest is a documented discipline gap (operator
      // must resolve), NOT a registry/candidate failure.
      out.push(Object.freeze({
        ok: false,
        verticalId: Object.freeze(id),
        code: VERTICAL_CANDIDATE_ERROR_CODES.MANIFEST_INVALID,
        reason: 'manifest not supplied for installed vertical',
        source: Object.freeze(SOURCE_INSTALLED),
        contentIdentity: typeof artifact.content_identity === 'string'
          ? Object.freeze(artifact.content_identity)
          : null,
      }));
      continue;
    }
    const cand = buildVerticalCandidate({
      installedState,
      manifest,
      options: {
        contentIdentity: typeof artifact.content_identity === 'string'
          ? artifact.content_identity
          : null,
      },
    });
    out.push(Object.freeze(cand));
  }

  return Object.freeze({
    schemaVersion: VERTICAL_CANDIDATE_SCHEMA_VERSION,
    source: Object.freeze(SOURCE_INSTALLED),
    candidates: Object.freeze(out),
  });
}

// Re-export the model enums for downstream consumers.
export { CAPABILITY_ERROR_CODES, CAPABILITY_SCHEMA_VERSION };
