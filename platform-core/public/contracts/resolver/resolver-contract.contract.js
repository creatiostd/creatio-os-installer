// W11 — Platform Core / Public / Contracts / Resolver
// ============================================================================
// Generic Resolver contract. Core defines the SHAPE of the resolution
// request/result and the SHAPE of build_ref. Core does NOT know about
// any specific vertical, blueprint, channel, format, agent, or adapter.
//
// What Core knows here:
//   - a request has a list of opaque artifact targets
//   - a request has a list of opaque context requirements
//   - a result reports one of three overall states (ok, blocked, missing)
//   - a result carries a list of resolved artifacts
//   - a result carries a list of unmet requirements (with reason)
//   - a result carries a build_ref (a content identity over the result)
//   - failures fall into a closed, finite code set
//   - the resolver is PURE: same request bytes => same result
//
// What Core does NOT know:
//   - what any specific artifact target means
//   - what any specific context_ref means
//   - what "approved", "current", "stale" mean in any vertical
//   - any blueprint, squad, workflow, or agent name
//   - any channel, format, or content_type
//   - any concrete adapter, filesystem, or runner
//
// W11 invariant: this contract has NO domain terms. A vertical-aware
// implementation lives in product code; Core stays generic.
// ============================================================================

// ---------------------------------------------------------------------------
// Status — closed set of overall resolution outcomes.
// ---------------------------------------------------------------------------
export const RESOLVER_STATUS = Object.freeze([
  'ok',
  'blocked',
  'missing',
]);

export function isResolverStatus(value) {
  return typeof value === 'string' && RESOLVER_STATUS.includes(value);
}

// ---------------------------------------------------------------------------
// Failure codes — closed set of generic failure reasons.
// ---------------------------------------------------------------------------
// W11 deliberately restricts the failure surface to four generic codes.
// All domain-specific diagnosis (which artifact is missing, why a
// context is not approved) is reported through `unmet_requirements`,
// `unresolved_artifacts`, and `conflicts` with `reason` strings. Core
// only reports the SHAPE of failure, not the substance.
export const RESOLVER_FAILURE_CODES = Object.freeze([
  'MISSING',         // a required artifact target has no installed version
  'UNGOVERNED',      // a required context has no approved version yet
  'DRIFTED',         // inputs that contributed to a prior build have changed
  'CONFLICT',        // the installed state is self-inconsistent for a kind
                     // (multiple distinct content_identities for the same
                     // kind+version), the request is ambiguous, or two
                     // installed versions cannot be silently disambiguated
  'INVALID_REQUEST', // the request itself is malformed (shape violation)
]);

export function isResolverFailureCode(value) {
  return typeof value === 'string' && RESOLVER_FAILURE_CODES.includes(value);
}

// ---------------------------------------------------------------------------
// Artifact target — opaque pointer to an artifact identity dimension.
// ---------------------------------------------------------------------------
// An artifact is identified by an opaque `kind` (e.g. blueprint, agent,
// skill, standard, workflow — but Core does NOT enumerate these). Each
// artifact target may optionally request a specific version; the resolver
// returns the resolved version (or the requested version if pinned).
//
// `build_ref` is a content identity over the manifest that produced
// the build; it is computed and returned by the resolver, not provided
// by the caller.
export function isArtifactTarget(value) {
  if (!value || typeof value !== 'object') return false;
  if (typeof value.kind !== 'string' || value.kind.length === 0) return false;
  if (value.version !== undefined && typeof value.version !== 'string') {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Context requirement — generic gate against a context_ref state.
// ---------------------------------------------------------------------------
// Core does not interpret `required_state`; the resolver implementation
// (W11 product coordinator) maps opaque states to its installed-state
// model. The default state if omitted is implementation-defined.
export function isContextRequirement(value) {
  if (!value || typeof value !== 'object') return false;
  if (typeof value.context_ref !== 'string' || value.context_ref.length === 0) {
    return false;
  }
  if (value.required_state !== undefined && typeof value.required_state !== 'string') {
    return false;
  }
  if (typeof value.blocking !== 'boolean') return false;
  return true;
}

// ---------------------------------------------------------------------------
// Resolver request — closed shape.
// ---------------------------------------------------------------------------
export const RESOLVER_REQUEST_FIELDS = Object.freeze([
  'artifact_targets',
  'context_requirements',
  'instance_parameters',
]);

export function validateResolverRequest(request) {
  if (!request || typeof request !== 'object') {
    return { ok: false, reason: 'request must be an object' };
  }
  for (const f of Object.keys(request)) {
    if (!RESOLVER_REQUEST_FIELDS.includes(f)) {
      return { ok: false, reason: `unknown field: ${f}` };
    }
  }
  if (!Array.isArray(request.artifact_targets)) {
    return { ok: false, reason: 'artifact_targets must be an array' };
  }
  for (const t of request.artifact_targets) {
    if (!isArtifactTarget(t)) {
      return { ok: false, reason: 'each artifact_target must have a non-empty kind' };
    }
  }
  if (!Array.isArray(request.context_requirements)) {
    return { ok: false, reason: 'context_requirements must be an array' };
  }
  for (const r of request.context_requirements) {
    if (!isContextRequirement(r)) {
      return { ok: false, reason: 'each context_requirement must be a well-formed object' };
    }
  }
  if (request.instance_parameters !== undefined) {
    if (
      typeof request.instance_parameters !== 'object' ||
      request.instance_parameters === null
    ) {
      return { ok: false, reason: 'instance_parameters must be an object when present' };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Resolved artifact — what the resolver returns for a single target.
// ---------------------------------------------------------------------------
export function validateResolvedArtifact(a) {
  if (!a || typeof a !== 'object') return { ok: false, reason: 'artifact must be an object' };
  if (typeof a.kind !== 'string' || a.kind.length === 0) {
    return { ok: false, reason: 'kind must be a non-empty string' };
  }
  if (typeof a.version !== 'string' || a.version.length === 0) {
    return { ok: false, reason: 'version must be a non-empty string' };
  }
  if (typeof a.content_identity !== 'string' || a.content_identity.length === 0) {
    return { ok: false, reason: 'content_identity must be a non-empty string' };
  }
  // content_identity is opaque to Core; we do not enforce sha256 shape
  // because the resolver's outputs may carry product-side identifiers.
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Resolver result — closed shape.
// ---------------------------------------------------------------------------
export const RESOLVER_RESULT_FIELDS = Object.freeze([
  'status',
  'build_ref',
  'resolved_artifacts',
  'unmet_requirements',
  'unresolved_artifacts',
  'conflicts',
  'failure_code',
  'diagnostics',
]);

export function validateResolverResult(result) {
  if (!result || typeof result !== 'object') {
    return { ok: false, reason: 'result must be an object' };
  }
  for (const f of Object.keys(result)) {
    if (!RESOLVER_RESULT_FIELDS.includes(f)) {
      return { ok: false, reason: `unknown field: ${f}` };
    }
  }
  if (!isResolverStatus(result.status)) {
    return { ok: false, reason: `status must be one of: ${RESOLVER_STATUS.join(', ')}` };
  }
  // build_ref is required for status='ok' (the effective resolution
  // identity), and is null for status='blocked' / 'missing' (no valid
  // effective resolution exists to identify).
  if (result.status === 'ok') {
    if (typeof result.build_ref !== 'string' || result.build_ref.length === 0) {
      return { ok: false, reason: 'build_ref must be a non-empty string when status is ok' };
    }
  } else {
    if (result.build_ref !== null && result.build_ref !== undefined) {
      return { ok: false, reason: 'build_ref must be null or undefined when status is not ok' };
    }
  }
  if (!Array.isArray(result.resolved_artifacts)) {
    return { ok: false, reason: 'resolved_artifacts must be an array' };
  }
  for (const a of result.resolved_artifacts) {
    const v = validateResolvedArtifact(a);
    if (!v.ok) return v;
  }
  if (!Array.isArray(result.unmet_requirements)) {
    return { ok: false, reason: 'unmet_requirements must be an array' };
  }
  for (const r of result.unmet_requirements) {
    if (!r || typeof r !== 'object') {
      return { ok: false, reason: 'each unmet_requirement must be an object' };
    }
    if (typeof r.context_ref !== 'string' || r.context_ref.length === 0) {
      return { ok: false, reason: 'unmet_requirement.context_ref must be a non-empty string' };
    }
    if (typeof r.reason !== 'string' || r.reason.length === 0) {
      return { ok: false, reason: 'unmet_requirement.reason must be a non-empty string' };
    }
  }
  if (!Array.isArray(result.unresolved_artifacts)) {
    return { ok: false, reason: 'unresolved_artifacts must be an array' };
  }
  for (const u of result.unresolved_artifacts) {
    if (!u || typeof u !== 'object') {
      return { ok: false, reason: 'each unresolved_artifact must be an object' };
    }
    if (typeof u.kind !== 'string' || u.kind.length === 0) {
      return { ok: false, reason: 'unresolved_artifact.kind must be a non-empty string' };
    }
    if (typeof u.reason !== 'string' || u.reason.length === 0) {
      return { ok: false, reason: 'unresolved_artifact.reason must be a non-empty string' };
    }
  }
  if (!Array.isArray(result.conflicts)) {
    return { ok: false, reason: 'conflicts must be an array' };
  }
  for (const c of result.conflicts) {
    if (!c || typeof c !== 'object') {
      return { ok: false, reason: 'each conflict must be an object' };
    }
    if (typeof c.kind !== 'string' || c.kind.length === 0) {
      return { ok: false, reason: 'conflict.kind must be a non-empty string' };
    }
    if (typeof c.reason !== 'string' || c.reason.length === 0) {
      return { ok: false, reason: 'conflict.reason must be a non-empty string' };
    }
  }
  if (result.failure_code !== undefined && !isResolverFailureCode(result.failure_code)) {
    return { ok: false, reason: 'failure_code must be one of the closed set' };
  }
  if (result.diagnostics !== undefined) {
    if (typeof result.diagnostics !== 'object' || result.diagnostics === null) {
      return { ok: false, reason: 'diagnostics must be an object when present' };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// build_ref contract — content identity over the EFFECTIVE resolution.
// ---------------------------------------------------------------------------
// W11 rule (W11 §6-9): build_ref is a content identity over the
// effective resolution, NOT over the raw request and NOT over the raw
// installed state. For status='ok', it is a content identity over:
//
//   { request, resolved_artifacts, effective_governed_context }
//
// where `effective_governed_context` is the subset of
// context_requirements that matched a governed record (with the
// resolved content_identity, not the file body).
//
// For status='blocked' or 'missing', build_ref is null. The resolver
// does NOT synthesize an identity for a non-valid resolution.
//
// It MUST NOT depend on:
//   - the resolver invocation timestamp
//   - ephemeral identifiers
//   - any runtime field (e.g. run_id, build_dir)
//   - the prior build_ref
//   - the path of the request, the workspace, or the temporary directory
//   - logs
//   - raw installed state (only the SELECTED effective subset)
//
// The hash algorithm is decided by the resolver implementation. Core
// requires only that the same logical inputs produce the same
// build_ref.
export function isBuildRef(value) {
  // Per the result validator, build_ref is a non-empty string when
  // status='ok', and null/undefined otherwise. isBuildRef matches
  // the non-empty string form (the only "valid" build_ref).
  return typeof value === 'string' && value.length > 0;
}
