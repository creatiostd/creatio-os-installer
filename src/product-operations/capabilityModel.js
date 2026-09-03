// PO3 — src/product-operations/capabilityModel.js
// ============================================================================
// Capability contract (Product Operations V1 / PO3).
//
// A Capability answers: "What Studio-level competence is required,
// available, or claimed by a Vertical for this Work?" (PO0 §12.1).
//
// PO3 freezes a CLOSED, MINIMAL, GENERIC Capability model. It is a
// STUDIO-OWNED coordination surface — it is not Foundation authority.
//
// Closed surface (frozen at V1):
//   - 4 kinds of declaration surface: WORK | CAPABILITY | VERTICAL | CALLER
//     (PO0 §12.3 — "a Capability may be named by a Vertical, a Skill,
//     a Work, or a Caller").
//   - 2 availability semantics: declared (a Vertical, a Studio
//     registry, or a Work says it exists) and realized (a Vertical
//     surfaces a binding to a Skill that performs it).
//   - Deterministic identity: sha256(canonical string), no timestamps,
//     no random UUIDs (matches Foundation §6 and the same discipline
//     as PO2 `requirementModel.js`).
//
// PO3 does NOT:
//   - import from platform-core/internal/**
//   - mutate Work, Context, Evidence, Governance, Managed, Runtime,
//     Project, or Campaign
//   - import a Vertical's runtime / state-machine / squad semantics
//   - import Studio skills directly (the Studio layer is a closed
//     filesystem tree; PO3 reads it through a stable file-shape
//     contract and the Studio's own MANIFEST.yaml — never through
//     `studio/skills/<id>/SKILL.md` parsing).
//   - interpret the existing `capabilities` field on a Vertical
//     manifest as automatic realization (see `capabilityRegistry.js`
//     for the read-only joining).
//
// PO3 Capability is COORDINATION, not authority (PO0 §25). The
// registry is a Studio-owned, read-only surface that records which
// Capabilities are NAMED where. A Vertical's claim to "realize" a
// Capability is a claim, not a fact. PO3 surfaces the claim
// truthfully and never collapses it to a hidden semantic inference.
// ============================================================================

import { createHash } from 'node:crypto';

// ---------------------------------------------------------------------------
// Closed enum sets. Object.freeze'd so a test or consumer cannot mutate
// the contract at runtime.
// ---------------------------------------------------------------------------

export const CAPABILITY_SCHEMA_VERSION = 1;

// PO0 §12.3 — "a Capability may be named by a Vertical, a Skill, a
// Work, or a Caller". PO3 freezes these as a closed set of 4
// declaration sources. Provenance only — never authority.
export const CAPABILITY_KINDS = Object.freeze([
  'WORK',
  'CAPABILITY',
  'VERTICAL',
  'CALLER',
]);

// PO3 §22: availability semantics for a Capability in a Studio
// context. PO3 freezes these as a closed 3-value set.
export const CAPABILITY_AVAILABILITY = Object.freeze([
  'DECLARED',   // a Studio registry OR a Vertical claims the Capability exists
  'REALIZED',   // a Vertical surfaces a binding (Agent + Skill) that performs it
  'UNAVAILABLE' // neither declared nor realized at this evaluation
]);

// Closed 3-value freshness set for the vertical-realization side of
// an Operational Binding (PO3 §30). CURRENT / STALE / INVALID.
export const CAPABILITY_FRESHNESS = Object.freeze([
  'CURRENT',
  'STALE',
  'INVALID',
]);

// Closed error code set. PO3 does not invent codes outside this set.
export const CAPABILITY_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_CAPABILITY_INVALID',
  UNSUPPORTED_KIND: 'CREATIO_OS_UNSUPPORTED_CAPABILITY_KIND',
  UNSUPPORTED_SCHEMA: 'CREATIO_OS_UNSUPPORTED_CAPABILITY_SCHEMA',
  CORRUPT_SOURCE: 'CREATIO_OS_CAPABILITY_CORRUPT_SOURCE',
});

// ---------------------------------------------------------------------------
// Capability ID format (closed).
//
// A capabilityId is a lowercase-kebab string that names a Studio-level
// competence. It is opaque to Foundation: the contract does not
// enumerate which capability ids exist or what they mean.
//
// Allowed: lowercase alnum + `-` + `/` (for the future namespaced
// family/name shape, e.g. "research/qualitative"). No uppercase, no
// underscores, no spaces, no leading/trailing separator, no `..`.
// No leading `_stage_` / `_prev_` (W18 gate, layered).
// ---------------------------------------------------------------------------

const SAFE_CAPABILITY_ID_REGEX = /^[a-z0-9](?:[a-z0-9_/-]{0,126}[a-z0-9])?$/;

function isString(v) { return typeof v === 'string' && v.length > 0; }

function validateCapabilityIdShape(id) {
  if (!isString(id)) {
    return { ok: false, reason: 'capabilityId must be a non-empty string' };
  }
  if (id.length > 128) {
    return { ok: false, reason: 'capabilityId must be <=128 chars' };
  }
  if (!SAFE_CAPABILITY_ID_REGEX.test(id)) {
    return {
      ok: false,
      reason:
        'capabilityId must be lowercase alnum with /, -, _ (no traversal, no spaces, no uppercase)',
    };
  }
  if (id.includes('..')) {
    return { ok: false, reason: 'capabilityId may not contain ".."' };
  }
  if (id.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(id)) {
    return { ok: false, reason: 'capabilityId may not be an absolute path' };
  }
  // W18 layered gate.
  if (id.startsWith('_stage_') || id.startsWith('_prev_')) {
    return { ok: false, reason: 'capabilityId may not start with _stage_ or _prev_' };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Identity derivation.
//
// Same discipline as PO2 `deriveRequirementId`: content-addressed
// sha256, no random, no timestamp. Canonical string:
//   schemaVersion \t kind \t target \t scope
// where:
//   - `kind` ∈ CAPABILITY_KINDS (provenance of the declaration)
//   - `target` ∈ {the capabilityId being named, or a Vertical id, or
//     a Skill id — depending on the kind}
//   - `scope` ∈ {the source identity that produced the claim: a
//     vertical_id, a work_id, a skill_id, or the literal 'caller'}
//
// Two declarations that mean "this Vertical claims this Capability"
// produce the SAME capabilityId deterministically; two declarations
// that mean different things produce different ids. This is the
// content-addressed identity the directive requires (§10).
// ---------------------------------------------------------------------------

function scopeForKind(kind, params) {
  switch (kind) {
    case 'WORK':
      return isString(params.workId) ? params.workId : 'work:unknown';
    case 'CAPABILITY':
      // Studio-level declaration: the source identity is the
      // capabilityId itself (self-declaration, idempotent).
      return isString(params.capabilityId) ? params.capabilityId : 'capability:unknown';
    case 'VERTICAL':
      return isString(params.verticalId) ? params.verticalId : 'vertical:unknown';
    case 'CALLER':
      return 'caller';
    default:
      return 'unknown';
  }
}

export function deriveCapabilityId({
  kind,
  capabilityId,
  verticalId,
  workId,
  sourceScope = 'default',
} = {}) {
  if (!CAPABILITY_KINDS.includes(kind)) {
    const err = new Error(`deriveCapabilityId: unsupported kind: ${kind}`);
    err.code = CAPABILITY_ERROR_CODES.UNSUPPORTED_KIND;
    err.detail = { reason: 'unsupported_kind', kind };
    throw err;
  }
  if (kind !== 'CALLER' && !isString(capabilityId)) {
    const err = new Error('deriveCapabilityId: capabilityId is required');
    err.code = CAPABILITY_ERROR_CODES.INVALID;
    err.detail = { reason: 'capabilityId_required' };
    throw err;
  }
  // Validate the capabilityId shape when present.
  if (isString(capabilityId)) {
    const c = validateCapabilityIdShape(capabilityId);
    if (!c.ok) {
      const err = new Error(`deriveCapabilityId: ${c.reason}`);
      err.code = CAPABILITY_ERROR_CODES.INVALID;
      err.detail = { reason: c.reason };
      throw err;
    }
  }
  if (!isString(sourceScope) || sourceScope.length === 0) {
    const err = new Error('deriveCapabilityId: sourceScope must be a non-empty string');
    err.code = CAPABILITY_ERROR_CODES.INVALID;
    err.detail = { reason: 'sourceScope_required' };
    throw err;
  }
  if (sourceScope.length > 128) {
    const err = new Error('deriveCapabilityId: sourceScope must be <=128 chars');
    err.code = CAPABILITY_ERROR_CODES.INVALID;
    err.detail = { reason: 'sourceScope_too_long' };
    throw err;
  }
  const target = isString(capabilityId) ? capabilityId : 'caller';
  const scope = scopeForKind(kind, { capabilityId, verticalId, workId });
  const canonical = [
    String(CAPABILITY_SCHEMA_VERSION),
    String(kind),
    String(target),
    String(scope),
    String(sourceScope),
  ].join('\t');
  return `sha256:${createHash('sha256').update(canonical, 'utf-8').digest('hex')}`;
}

// ---------------------------------------------------------------------------
// Shape validation. Returns { ok: true } or { ok: false, reason }.
// Used by validateCapability() and by the identity function. NEVER
// throws for shape errors; throws for missing arg.
// ---------------------------------------------------------------------------

function validateCapabilityShape(cap) {
  if (!cap || typeof cap !== 'object' || Array.isArray(cap)) {
    return { ok: false, reason: 'capability must be an object' };
  }
  if (!isString(cap.capabilityId)) {
    return { ok: false, reason: 'capabilityId must be a non-empty string' };
  }
  const cid = validateCapabilityIdShape(cap.capabilityId);
  if (!cid.ok) return cid;
  if (!isString(cap.kind) || !CAPABILITY_KINDS.includes(cap.kind)) {
    return { ok: false, reason: `kind must be one of ${CAPABILITY_KINDS.join(', ')}` };
  }
  // For VERTICAL declarations, the verticalId must be present and
  // well-formed (lowercase, safe).
  if (cap.kind === 'VERTICAL' && !isString(cap.verticalId)) {
    return { ok: false, reason: 'verticalId is required for kind=VERTICAL' };
  }
  if (cap.kind === 'VERTICAL' && isString(cap.verticalId)) {
    const v = validateCapabilityIdShape(cap.verticalId);
    if (!v.ok) return { ok: false, reason: `verticalId: ${v.reason}` };
  }
  if (cap.kind === 'WORK' && cap.workId != null && !isString(cap.workId)) {
    return { ok: false, reason: 'workId must be a non-empty string when present' };
  }
  if (cap.availability != null && !CAPABILITY_AVAILABILITY.includes(cap.availability)) {
    return {
      ok: false,
      reason: `availability must be one of ${CAPABILITY_AVAILABILITY.join(', ')} when present`,
    };
  }
  if (cap.sourceScope != null) {
    if (!isString(cap.sourceScope) || cap.sourceScope.length === 0) {
      return { ok: false, reason: 'sourceScope must be a non-empty string when present' };
    }
    if (cap.sourceScope.length > 128) {
      return { ok: false, reason: 'sourceScope must be <=128 chars when present' };
    }
  }
  if (cap.description != null) {
    if (!isString(cap.description)) {
      return { ok: false, reason: 'description must be a string when present' };
    }
    if (cap.description.length > 1024) {
      return { ok: false, reason: 'description must be <=1024 chars when present' };
    }
  }
  return { ok: true };
}

// Public validator. Throws on invalid; returns a frozen normal form.
export function validateCapability(cap) {
  if (!cap || typeof cap !== 'object' || Array.isArray(cap)) {
    const err = new Error('validateCapability: capability must be an object');
    err.code = CAPABILITY_ERROR_CODES.INVALID;
    err.detail = { reason: 'capability must be an object' };
    throw err;
  }
  const chk = validateCapabilityShape(cap);
  if (!chk.ok) {
    const err = new Error(`validateCapability: ${chk.reason}`);
    err.code = CAPABILITY_ERROR_CODES.INVALID;
    err.detail = { reason: chk.reason };
    throw err;
  }
  const normalized = Object.freeze({
    capabilityId: deriveCapabilityId({
      kind: cap.kind,
      capabilityId: cap.capabilityId,
      verticalId: cap.verticalId,
      workId: cap.workId,
      sourceScope: cap.sourceScope || 'default',
    }),
    kind: cap.kind,
    targetCapability: cap.capabilityId,
    sourceVertical: cap.kind === 'VERTICAL' ? cap.verticalId : null,
    sourceWork: cap.kind === 'WORK' && isString(cap.workId) ? cap.workId : null,
    availability: cap.availability || null,
    sourceScope: cap.sourceScope || 'default',
    ...(cap.description ? { description: cap.description } : {}),
  });
  return normalized;
}

// Public batch validator. Throws on the first invalid Capability.
export function validateCapabilitySet(capabilities) {
  if (!Array.isArray(capabilities)) {
    const err = new Error('validateCapabilitySet: capabilities must be an array');
    err.code = CAPABILITY_ERROR_CODES.INVALID;
    err.detail = { reason: 'capabilities must be an array' };
    throw err;
  }
  const out = new Array(capabilities.length);
  for (let i = 0; i < capabilities.length; i++) {
    out[i] = validateCapability(capabilities[i]);
  }
  // Sort by capabilityId for determinism in evaluation.
  out.sort((a, b) =>
    a.capabilityId < b.capabilityId ? -1 : a.capabilityId > b.capabilityId ? 1 : 0
  );
  return out;
}

// ---------------------------------------------------------------------------
// Reserved keys.
//
// PO3 reads ONLY the Studio `MANIFEST.yaml` `capability_families.skills`
// block to learn which Capability ids are NAMED at the Studio layer.
// The string shape of that block is the closed contract; PO3 does
// NOT parse the file's full YAML, only the stable skill-id list.
// ---------------------------------------------------------------------------

export const STUDIO_CAPABILITY_FAMILY = 'skills';
export const STUDIO_MANIFEST_PATH = 'studio/MANIFEST.yaml';
export const STUDIO_SKILL_DIR = 'studio/skills';
