// PO2 — src/product-operations/requirementModel.js
// ============================================================================
// Requirement contract (Product Operations V1 / PO2).
//
// A Requirement answers: "What must be known, available, decided, installed,
// or supplied for this Work to proceed?" (PO0 §15.1).
//
// PO2 freezes a CLOSED, MINIMAL Requirement model. It is generic across all
// Work archetypes. It is not authority — it is coordination (PO0 §25).
//
// Closed surface (frozen at V1):
//   - 4 kinds: CONTEXT | EVIDENCE | INPUT | INSTALLED_PACKAGE
//   - 2 requiredness values: REQUIRED | RECOMMENDED
//   - 4 sources of declaration: WORK | CAPABILITY | VERTICAL | CALLER
//     (provenance only — not authority; PO0 §15.3)
//   - Deterministic identity: sha256(canonical string), no timestamps,
//     no random UUIDs (matches the Foundation identity convention in
//     CREATIO_OS_FOUNDATION_V1.md §6).
//
// PO2 does NOT:
//   - import from platform-core/internal/**
//   - persist anything (Requirements are evaluated in-memory; results
//     are not stored — see readiness.js)
//   - mutate Work, Context, Evidence, Governance, Managed, Runtime,
//     Project, or Campaign.
// ============================================================================

import { createHash } from 'node:crypto';

// ---------------------------------------------------------------------------
// Closed enum sets. Object.freeze'd so a test or consumer cannot mutate
// the contract at runtime.
// ---------------------------------------------------------------------------

export const REQUIREMENT_SCHEMA_VERSION = 1;

export const REQUIREMENT_KINDS = Object.freeze([
  'CONTEXT',
  'EVIDENCE',
  'INPUT',
  'INSTALLED_PACKAGE',
]);

export const REQUIREMENT_REQUIREDNESS = Object.freeze([
  'REQUIRED',
  'RECOMMENDED',
]);

export const REQUIREMENT_SOURCES = Object.freeze([
  'WORK',
  'CAPABILITY',
  'VERTICAL',
  'CALLER',
]);

export const REQUIREMENT_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_REQUIREMENT_INVALID',
  UNSUPPORTED_KIND: 'CREATIO_OS_UNSUPPORTED_REQUIREMENT_KIND',
  UNSUPPORTED_SCHEMA: 'CREATIO_OS_UNSUPPORTED_SCHEMA',
});

// ---------------------------------------------------------------------------
// Deterministic identity.
//
// `deriveRequirementId` is the ONLY way to produce a requirementId. It
// is content-addressed: same semantic declaration ⇒ same id, every time.
//
// Canonical string format (tab-separated, deterministic order):
//   schemaVersion \t kind \t requiredness \t target \t source \t sourceScope
//
// `sourceScope` is a caller-supplied string that lets a Requirement
// declared by Work X be distinguished from one declared by Work Y with
// the same kind/target/requiredness. Default: 'default'.
// ---------------------------------------------------------------------------

export function deriveRequirementId({
  kind,
  requiredness,
  target,
  source,
  sourceScope = 'default',
} = {}) {
  const check = validateRequirementShape({
    kind,
    requiredness,
    target,
    source,
    sourceScope,
  });
  if (!check.ok) {
    const err = new Error(`deriveRequirementId: ${check.reason}`);
    err.code = REQUIREMENT_ERROR_CODES.INVALID;
    err.detail = { reason: check.reason };
    throw err;
  }
  const canonical = [
    String(REQUIREMENT_SCHEMA_VERSION),
    String(kind),
    String(requiredness),
    String(target),
    String(source),
    String(sourceScope),
  ].join('\t');
  return `sha256:${createHash('sha256').update(canonical, 'utf-8').digest('hex')}`;
}

// ---------------------------------------------------------------------------
// Shape validation. Returns { ok: true } or { ok: false, reason }.
// Used by validateRequirement() (public) and by the identity function
// (internal). NEVER throws for shape errors; throws for missing arg.
// ---------------------------------------------------------------------------

// Allowed: lowercase alnum, with `/`, `.`, `_`, `-`, `:` separators
// (the colon is needed for sha256:hex content-identities used by
// EVIDENCE requirements). No spaces, no `..` (checked separately),
// no uppercase, no leading or trailing separator.
const SAFE_TARGET_REGEX = /^[a-z0-9](?:[a-z0-9_.:/-]{0,254}[a-z0-9])?$/;

function isString(v) { return typeof v === 'string' && v.length > 0; }

function validateRequirementShape(req) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) {
    return { ok: false, reason: 'requirement must be an object' };
  }
  if (!isString(req.kind)) {
    return { ok: false, reason: 'kind must be a non-empty string' };
  }
  if (!REQUIREMENT_KINDS.includes(req.kind)) {
    return { ok: false, reason: `unsupported kind: ${req.kind}` };
  }
  if (!isString(req.requiredness)) {
    return { ok: false, reason: 'requiredness must be a non-empty string' };
  }
  if (!REQUIREMENT_REQUIREDNESS.includes(req.requiredness)) {
    return { ok: false, reason: `invalid requiredness: ${req.requiredness}` };
  }
  if (!isString(req.target)) {
    return { ok: false, reason: 'target must be a non-empty string' };
  }
  if (!SAFE_TARGET_REGEX.test(req.target)) {
    return {
      ok: false,
      reason:
        'target must be lowercase alnum with /, ., _, - (no traversal, no spaces)',
    };
  }
  if (req.target.includes('..')) {
    return { ok: false, reason: 'target may not contain ".."' };
  }
  if (req.target.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(req.target)) {
    return { ok: false, reason: 'target may not be an absolute path' };
  }
  if (req.source !== undefined && req.source !== null) {
    if (!isString(req.source)) {
      return { ok: false, reason: 'source must be a non-empty string when present' };
    }
    if (!REQUIREMENT_SOURCES.includes(req.source)) {
      return { ok: false, reason: `invalid source: ${req.source}` };
    }
  }
  if (req.sourceScope !== undefined && req.sourceScope !== null) {
    if (!isString(req.sourceScope) || req.sourceScope.length === 0) {
      return { ok: false, reason: 'sourceScope must be a non-empty string when present' };
    }
    if (req.sourceScope.length > 128) {
      return { ok: false, reason: 'sourceScope must be <=128 chars' };
    }
  }
  if (req.description !== undefined && req.description !== null) {
    if (!isString(req.description)) {
      return { ok: false, reason: 'description must be a string when present' };
    }
    if (req.description.length > 1024) {
      return { ok: false, reason: 'description must be <=1024 chars' };
    }
  }
  return { ok: true };
}

// Public validator. Throws on invalid (the calling API treats this as
// `INVALID` for the aggregator). Returns a frozen normal form on success.
export function validateRequirement(req) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) {
    const err = new Error('validateRequirement: requirement must be an object');
    err.code = REQUIREMENT_ERROR_CODES.INVALID;
    err.detail = { reason: 'requirement must be an object' };
    throw err;
  }
  const chk = validateRequirementShape(req);
  if (!chk.ok) {
    const err = new Error(`validateRequirement: ${chk.reason}`);
    err.code = REQUIREMENT_ERROR_CODES.INVALID;
    err.detail = { reason: chk.reason };
    throw err;
  }
  // Normalize: drop unknown fields, keep the closed shape.
  const normalized = Object.freeze({
    requirementId: deriveRequirementId({
      kind: req.kind,
      requiredness: req.requiredness,
      target: req.target,
      source: req.source || 'CALLER',
      sourceScope: req.sourceScope || 'default',
    }),
    kind: req.kind,
    requiredness: req.requiredness,
    target: req.target,
    source: req.source || 'CALLER',
    sourceScope: req.sourceScope || 'default',
    ...(req.description ? { description: req.description } : {}),
  });
  return normalized;
}

// Public batch validator. Same throw semantics per-item. Throws on
// the first invalid Requirement; the caller is expected to surface
// per-Requirement INVALID via evaluateReadiness (this function is
// the "outer" shape check, not the evaluator).
export function validateRequirementSet(requirements) {
  if (!Array.isArray(requirements)) {
    const err = new Error('validateRequirementSet: requirements must be an array');
    err.code = REQUIREMENT_ERROR_CODES.INVALID;
    err.detail = { reason: 'requirements must be an array' };
    throw err;
  }
  const out = new Array(requirements.length);
  for (let i = 0; i < requirements.length; i++) {
    out[i] = validateRequirement(requirements[i]);
  }
  // Sort by requirementId for determinism in evaluation.
  out.sort((a, b) => (a.requirementId < b.requirementId ? -1 : a.requirementId > b.requirementId ? 1 : 0));
  return out;
}

// Reserved key on a vertical manifest's extension_surface that a
// Vertical may use to declare a Requirement Set. Core does not
// interpret extension_surface keys (per W4 contract); this is the
// single, generic, source-proven key PO2 reads.
export const VERTICAL_REQUIREMENTS_EXTENSION_KEY = 'product_operations_requirements';

// Normalize the optional verticalAdapter input. Returns either
// { ok: true, requirements: [] } or { ok: false, reason }. NEVER throws
// for shape issues (those are caller errors); throws only for missing arg.
export function extractRequirementsFromVerticalAdapter(adapter) {
  if (adapter == null) return { ok: true, requirements: [] };
  if (typeof adapter !== 'object' || Array.isArray(adapter)) {
    return { ok: false, reason: 'verticalAdapter must be an object when present' };
  }
  // The adapter is a parsed vertical manifest. PO2 reads only the
  // single reserved key on extension_surface.
  const surface = adapter.extension_surface;
  if (surface == null) return { ok: true, requirements: [] };
  if (typeof surface !== 'object' || Array.isArray(surface)) {
    return { ok: false, reason: 'extension_surface must be an object' };
  }
  const declared = surface[VERTICAL_REQUIREMENTS_EXTENSION_KEY];
  if (declared == null) return { ok: true, requirements: [] };
  if (!Array.isArray(declared)) {
    return { ok: false, reason: `${VERTICAL_REQUIREMENTS_EXTENSION_KEY} must be an array` };
  }
  return { ok: true, requirements: declared };
}
