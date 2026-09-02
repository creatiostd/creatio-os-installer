// W11 — Platform Core / Internal / Resolver / Generic Resolver
// ============================================================================
// Pure, generic resolver. Lives in platform-core/internal/. Reachable
// from product code ONLY through the public facade at
// `platform-core/public/interfaces/resolver.js`.
//
// INVARIANTS (binding):
//   1. The resolver is PURE. No filesystem access, no network, no
//      process spawning, no `Date.now()`, no `Math.random()`,
//      no globalThis state. Same request + same installed-state =>
//      same result.
//   2. The resolver does NOT know any specific artifact, blueprint,
//      vertical, channel, format, agent, skill, or context_ref path.
//      It treats `kind` and `context_ref` as opaque strings.
//   3. The resolver does NOT import from `src/`, `bin/`, `adapters/`,
//      `studio/`, `verticals/`, `client/`, or `resources/`. It does
//      not call any node:fs / node:net / node:child_process API.
//   4. The resolver's failure surface is the closed set defined in
//      resolver-contract.contract.js. No additional codes.
//   5. The resolver detects CONFLICTS explicitly: when the installed
//      state carries multiple distinct content_identities for the
//      same kind+version (or when an unpinned target has multiple
//      versions that disagree), the resolver reports a CONFLICT
//      instead of silently picking one.
//   6. The resolver is order-independent. Two requests with identical
//      (artifact_targets, context_requirements, instance_parameters)
//      bytes in any order produce the same result.
//   7. build_ref is a content identity over the EFFECTIVE resolution
//      identity (request + selected artifacts + effective governed
//      context). For status='ok', it is a non-empty sha256 string.
//      For status='blocked' or 'missing', it is null. The resolver
//      does NOT compute build_ref over the raw installed state, over
//      the result, over the timestamp, over runtime fields, or over
//      the prior build_ref.
// ============================================================================

import { contentAddress } from '../../public/types/identity.js';
import {
  validateResolverRequest,
  validateResolverResult,
  isResolverFailureCode,
  RESOLVER_STATUS,
} from '../../public/contracts/resolver/resolver-contract.contract.js';

// ---------------------------------------------------------------------------
// canonicalize — produce a canonical JSON-string form for hashing.
// Sort object keys recursively, sort array entries where the order
// is logically irrelevant. The hashing input is the canonical JSON
// string. We sort the inputs that are "logical bags" (object) and we
// sort the entries within a request when their order is not part of
// the request semantics (artifact_targets / context_requirements —
// per W11 §6-9, the request is order-independent).
// ---------------------------------------------------------------------------
function canonicalize(value) {
  return JSON.stringify(value, replacerStable);
}

function sortObjectKeys(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = obj[k];
  return out;
}

function replacerStable(_key, value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return sortObjectKeys(value);
  }
  return value;
}

// canonicalizeRequest — canonicalize a request. artifact_targets and
// context_requirements are sorted by their identifying field (kind and
// context_ref respectively) so that the same logical request in any
// byte order produces the same canonical form. This is the W11
// order-independence rule for the build_ref (per §6-9 / §8.B).
function canonicalizeRequest(request) {
  const out = {};
  if (Array.isArray(request.artifact_targets)) {
    const arr = request.artifact_targets
      .map((t) => {
        if (!t || typeof t !== 'object') return t;
        return {
          kind: t.kind,
          ...(t.version !== undefined ? { version: t.version } : {}),
        };
      })
      .sort((a, b) => {
        const ka = String((a && a.kind) || '');
        const kb = String((b && b.kind) || '');
        if (ka !== kb) return ka < kb ? -1 : 1;
        const va = String((a && a.version) || '');
        const vb = String((b && b.version) || '');
        return va < vb ? -1 : va > vb ? 1 : 0;
      });
    out.artifact_targets = arr;
  } else {
    out.artifact_targets = request.artifact_targets;
  }
  if (Array.isArray(request.context_requirements)) {
    const arr = request.context_requirements
      .map((r) => {
        if (!r || typeof r !== 'object') return r;
        return {
          context_ref: r.context_ref,
          ...(r.required_state !== undefined ? { required_state: r.required_state } : {}),
          blocking: r.blocking,
        };
      })
      .sort((a, b) => {
        const ka = String((a && a.context_ref) || '');
        const kb = String((b && b.context_ref) || '');
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
    out.context_requirements = arr;
  } else {
    out.context_requirements = request.context_requirements;
  }
  if (request.instance_parameters !== undefined) {
    out.instance_parameters = sortObjectKeys(request.instance_parameters);
  }
  return out;
}

// ---------------------------------------------------------------------------
// computeBuildRef — pure content identity over the REQUEST bytes alone.
//
// Useful as a reproducer (same broken request => same id, even when
// status is blocked/missing) and as a stable cache key. The
// ResolverResult-level build_ref (over the effective resolution) is
// computed separately in resolve() and is null for non-ok statuses.
// ---------------------------------------------------------------------------
export function computeBuildRef(request) {
  const canonical = canonicalize(canonicalizeRequest(request));
  return contentAddress(canonical);
}

// ---------------------------------------------------------------------------
// computeEffectiveBuildRef — pure content identity over the EFFECTIVE
// resolution: the request + the selected (resolved) artifacts + the
// effective (matched) governed context. The installed state does not
// appear here at all; only the *selections* do. Adding an unrelated
// installed artifact or governed context that is NOT selected by this
// resolution does NOT change the build_ref.
//
// Per W11 §6-9 / §8:
//   - Same request + same selections => same build_ref (A)
//   - Reordered input bytes => same build_ref (B)
//   - Different installed version of the SELECTED artifact => different build_ref (E)
//   - Different content_identity of the SELECTED artifact => different build_ref (F)
//   - Different content_identity of the SELECTED governed context => different build_ref (G)
//   - Unrelated installed artifact added but not selected => same build_ref (H)
//   - Unrelated governed context added but not required => same build_ref (I)
//   - Effective requirement/selection changes => different build_ref (J)
// ---------------------------------------------------------------------------
function computeEffectiveBuildRef(request, resolvedArtifacts, effectiveContext) {
  const payload = {
    request: canonicalizeRequest(request),
    resolved_artifacts: [...resolvedArtifacts]
      .map((a) => ({
        kind: a.kind,
        version: a.version,
        content_identity: a.content_identity,
      }))
      .sort((a, b) => {
        const ka = String(a.kind || '');
        const kb = String(b.kind || '');
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      }),
    effective_context: [...effectiveContext]
      .map((c) => ({
        context_ref: c.context_ref,
        content_identity: c.content_identity,
      }))
      .sort((a, b) => {
        const ka = String(a.context_ref || '');
        const kb = String(b.context_ref || '');
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      }),
  };
  return contentAddress(canonicalize(payload));
}

// ---------------------------------------------------------------------------
// resolve — pure function. Takes a request and a normalized
// installed-state, returns a result. The installed-state is the
// product coordinator's normalized view of:
//
//   {
//     installed_artifacts: Array<{ kind, version, content_identity, refs?: ... }>,
//     context_records:     Map<context_ref, { content_identity, state }>,
//   }
//
// The resolver itself does not interpret `state`; it only reports
// whether the resolved state matches the required state. This keeps
// the substance of "approved" / "current" / "stale" in product code
// (and ultimately in W10 history + the W7 vertical manifest).
//
// Closed behaviour:
//   1. If validateResolverRequest fails => status=missing,
//      failure_code=INVALID_REQUEST, build_ref=null.
//   2. For each artifact target: lookup by kind (and version if pinned).
//      - not found                          => unresolved_artifact
//      - multiple distinct content_identity for the same kind+version
//                                            => conflict (status=blocked
//                                               / failure_code=CONFLICT)
//      - found                              => resolved_artifact
//   3. For each context requirement: lookup by context_ref.
//      - not found                          => unmet_requirement reason=UNGOVERNED
//      - found, state mismatch              => unmet_requirement reason=DRIFTED
//      - found, state matches OR no required_state => satisfied
//   4. Status:
//      - any blocking unresolved_artifact / CONFLICT / unmet_requirement
//        => status=blocked OR status=missing, with one failure_code
//        (priority: CONFLICT > MISSING > UNGOVERNED > DRIFTED > INVALID_REQUEST)
//      - otherwise => status=ok, build_ref over the effective resolution
//   5. build_ref is computed ONLY for status=ok, over the effective
//      resolution identity (request + resolved_artifacts +
//      effective_governed_context). For non-ok statuses, build_ref
//      is null.
// ---------------------------------------------------------------------------
export function resolve(request, installedState) {
  // ------------------------------------------------------------------
  // 1. Shape validation.
  // ------------------------------------------------------------------
  const v = validateResolverRequest(request);
  if (!v.ok) {
    return {
      status: 'missing',
      build_ref: null,
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [
        {
          kind: '<request>',
          reason: `INVALID_REQUEST: ${v.reason}`,
        },
      ],
      conflicts: [],
      failure_code: 'INVALID_REQUEST',
      diagnostics: { reason: v.reason },
    };
  }

  // ------------------------------------------------------------------
  // 2. Normalize installed state.
  // ------------------------------------------------------------------
  const installed = normalizeInstalledState(installedState);

  // ------------------------------------------------------------------
  // 3. Resolve artifacts (with explicit CONFLICT detection).
  // ------------------------------------------------------------------
  const resolvedArtifacts = [];
  const unresolvedArtifacts = [];
  const conflicts = [];

  for (const target of request.artifact_targets) {
    const candidates = installed.installedArtifacts.filter(
      (a) => a.kind === target.kind,
    );
    // No installed version at all.
    if (candidates.length === 0) {
      unresolvedArtifacts.push({
        kind: target.kind,
        ...(target.version !== undefined ? { version: target.version } : {}),
        reason: 'MISSING: no installed version for this kind',
      });
      continue;
    }
    // Pinned version: look for it.
    if (target.version !== undefined) {
      const matched = candidates.filter((c) => c.version === target.version);
      if (matched.length === 0) {
        unresolvedArtifacts.push({
          kind: target.kind,
          version: target.version,
          reason: 'MISSING: requested version is not installed',
        });
        continue;
      }
      // CONFLICT: multiple distinct content_identities for the same
      // kind+version. The installed state is self-inconsistent; we
      // cannot silently pick one. We report a CONFLICT and do NOT
      // resolve.
      const identities = new Set(
        matched.map((c) => String(c.content_identity || '')).filter(Boolean),
      );
      if (matched.length > 1 && identities.size > 1) {
        conflicts.push({
          kind: target.kind,
          version: target.version,
          reason: `CONFLICT: multiple distinct content_identities for ${target.kind}@${target.version}`,
        });
        continue;
      }
      const chosen = matched[0];
      if (!chosen.content_identity) {
        unresolvedArtifacts.push({
          kind: target.kind,
          version: chosen.version,
          reason: 'MISSING: installed version has no content_identity',
        });
        continue;
      }
      resolvedArtifacts.push({
        kind: target.kind,
        version: chosen.version,
        content_identity: chosen.content_identity,
      });
      continue;
    }
    // Unpinned: gather all versions for this kind. If they disagree
    // on content_identity, the installed state is ambiguous. If they
    // agree, the resolver picks the lexicographically first version
    // (deterministic) and the content_identity is the agreed one.
    const allIdentities = new Set(
      candidates.map((c) => String(c.content_identity || '')).filter(Boolean),
    );
    if (allIdentities.size > 1) {
      conflicts.push({
        kind: target.kind,
        reason: `CONFLICT: multiple distinct content_identities across installed versions of ${target.kind}`,
      });
      continue;
    }
    const sorted = [...candidates].sort((a, b) => cmp(a.version, b.version));
    const chosen = sorted[0];
    if (!chosen.content_identity) {
      unresolvedArtifacts.push({
        kind: target.kind,
        version: chosen.version,
        reason: 'MISSING: installed version has no content_identity',
      });
      continue;
    }
    resolvedArtifacts.push({
      kind: target.kind,
      version: chosen.version,
      content_identity: chosen.content_identity,
    });
  }

  // ------------------------------------------------------------------
  // 4. Resolve context requirements.
  // ------------------------------------------------------------------
  const unmetRequirements = [];
  const effectiveContext = [];
  for (const req of request.context_requirements) {
    const record = installed.contextRecords.get(req.context_ref);
    if (!record) {
      unmetRequirements.push({
        context_ref: req.context_ref,
        reason: 'UNGOVERNED: no approved version exists for this context_ref',
      });
      continue;
    }
    if (req.required_state !== undefined && record.state !== req.required_state) {
      unmetRequirements.push({
        context_ref: req.context_ref,
        reason: `DRIFTED: required_state=${req.required_state} but installed state=${record.state}`,
      });
      continue;
    }
    // Satisfied. This requirement IS part of the effective resolution.
    if (record.content_identity) {
      effectiveContext.push({
        context_ref: req.context_ref,
        content_identity: record.content_identity,
      });
    }
  }

  // ------------------------------------------------------------------
  // 5. Compute status and failure_code.
  // ------------------------------------------------------------------
  // Blocking filter: a requirement is blocking unless explicitly
  // marked blocking=false. Unresolved artifacts are always blocking
  // (W11 §17: minimal failure model treats them as blocking).
  const blockingArtifacts = unresolvedArtifacts; // all unresolved are blocking
  const blockingRequirements = unmetRequirements.filter((r) => {
    const req = request.context_requirements.find((x) => x.context_ref === r.context_ref);
    return req ? req.blocking : true;
  });

  const hasConflict = conflicts.length > 0;
  const hasMissing = blockingArtifacts.length > 0;
  const hasUngoverned = blockingRequirements.some((r) => r.reason.startsWith('UNGOVERNED'));
  const hasDrifted = blockingRequirements.some((r) => r.reason.startsWith('DRIFTED'));

  let status;
  let failure_code;
  if (hasConflict) {
    // CONFLICT is a distinct outcome. We report status=blocked because
    // the resolution is not actionable as-is, and failure_code=CONFLICT
    // so the caller can disambiguate from MISSING/UNGOVERNED/DRIFTED.
    status = 'blocked';
    failure_code = 'CONFLICT';
  } else if (hasMissing) {
    status = 'missing';
    failure_code = 'MISSING';
  } else if (hasUngoverned) {
    status = 'blocked';
    failure_code = 'UNGOVERNED';
  } else if (hasDrifted) {
    status = 'blocked';
    failure_code = 'DRIFTED';
  } else {
    status = 'ok';
    failure_code = undefined;
  }

  // ------------------------------------------------------------------
  // 6. build_ref.
  // ------------------------------------------------------------------
  // Per W11 §6-9: build_ref is null for non-ok statuses. The
  // effective-resolution build_ref is computed only when status=ok.
  const buildRef = status === 'ok'
    ? computeEffectiveBuildRef(request, resolvedArtifacts, effectiveContext)
    : null;

  const result = {
    status,
    build_ref: buildRef,
    resolved_artifacts: resolvedArtifacts,
    unmet_requirements: unmetRequirements,
    unresolved_artifacts: unresolvedArtifacts,
    conflicts,
    ...(failure_code ? { failure_code } : {}),
  };

  // Self-check: the result we are about to return must itself be a
  // valid ResolverResult. This catches contract drift in W11 itself.
  const selfCheck = validateResolverResult(result);
  if (!selfCheck.ok) {
    throw new Error(`W11 internal: resolver produced invalid result: ${selfCheck.reason}`);
  }
  return result;
}

// ---------------------------------------------------------------------------
// normalizeInstalledState — accepts the installed-state in several
// accepted shapes. The product coordinator is expected to pass a
// normalized form, but the Core internal implementation is permissive
// to support a variety of call sites (e.g. unit tests).
// ---------------------------------------------------------------------------
function normalizeInstalledState(input) {
  if (!input || typeof input !== 'object') {
    return { installedArtifacts: [], contextRecords: new Map() };
  }
  const installedArtifacts = Array.isArray(input.installed_artifacts)
    ? input.installed_artifacts
    : Array.isArray(input.installedArtifacts)
    ? input.installedArtifacts
    : [];
  const contextInput = input.context_records || input.contextRecords;
  const contextRecords = new Map();
  if (contextInput instanceof Map) {
    for (const [k, v] of contextInput) {
      contextRecords.set(k, v);
    }
  } else if (Array.isArray(contextInput)) {
    for (const r of contextInput) {
      if (r && typeof r === 'object' && typeof r.context_ref === 'string') {
        contextRecords.set(r.context_ref, {
          content_identity: r.content_identity,
          state: r.state,
        });
      }
    }
  }
  return { installedArtifacts, contextRecords };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function cmp(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

// Re-export the contract surface for callers that want a single import.
export {
  RESOLVER_STATUS,
  isResolverFailureCode,
} from '../../public/contracts/resolver/resolver-contract.contract.js';
