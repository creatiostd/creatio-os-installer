// PO3 — src/product-operations/operationalBinding.js
// ============================================================================
// Operational Binding surface (Product Operations V1 / PO3).
//
// PO3 freezes a closed, generic, NO-AUTOMATIC-EXECUTION binding
// between a Work and either (a) a closed set of Studio Capabilities
// or (b) one installed Vertical. Selection is EXPLICIT — by the
// caller — or STRUCTURALLY EVALUATED — against the registry's
// closed availability vocabulary. PO3 never infers semantics from
// a Work's title/Need/Objectives.
//
// Mode vocabulary (PO3 §25, mutually exclusive in V1):
//   - DIRECT_CAPABILITIES — the Work binds to a closed set of
//     capability ids. The Work goes through Studio capability
//     competence. No Vertical is bound.
//   - VERTICAL — the Work binds to a single installed Vertical.
//     The Vertical's closed declared/realized capabilities are the
//     competence surface for the Work. No direct Studio
//     capabilities are bound in this mode.
//   - UNBOUND — the Work has no operational binding. This is a
//     valid, non-error state: the caller has not yet chosen, and
//     PO3 surfaces that truthfully.
//
// Hybrid mode (DIRECT_CAPABILITIES + VERTICAL simultaneously) is
// DEFERRED to V2; V1 modes are mutually exclusive.
//
// Hard invariants (PO3 §29, §38, §46):
//   - Work != Capability (PO0 §29.6)
//   - Capability != Skill (PO0 §29.7)
//   - Capability != Vertical (PO0 §29.6)
//   - Binding != Runtime (PO3 §33)
//   - Binding != build_ref (PO3 §33)
//   - Binding != Runtime Session (PO3 §33)
//   - Binding != Governance (PO3 §33)
//   - Binding != Readiness (PO3 §33)
//   - Candidate != selection (PO3 §28)
//   - Recommendation != authority (PO3 §28)
//   - Installed Vertical != Product Source Vertical (PO3 §28)
//   - Studio Capability != Foundation Vertical manifest
//     capability token (PO3 §28)
//
// Identity (PO3 §27):
//   - One active binding per Work. No event-sourcing in V1.
//   - bindingId is content-addressed sha256 over the closed
//     binding subset.
//
// Freshness (PO3 §30):
//   - CURRENT   — the binding's references to Registry /
//                 Installed-state entries still resolve and
//                 content-identities match.
//   - STALE     — the binding's references still resolve but a
//                 content-identity has changed (the binding is
//                 still valid; the caller is notified of drift).
//   - INVALID   — the binding's references no longer resolve
//                 (a referenced Vertical was uninstalled; a
//                 referenced Capability id was removed).
//
// Persistence (PO3 §26):
//   - V1 binds to a single Work. The binding is held in-memory
//     per process invocation and persisted via the
//     `domain/bindings/<workId>.json` file. PO3 never writes to
//     `domain/works/<workId>.json`; that is the PO1 authority.
// ============================================================================

import { createHash } from 'node:crypto';

import {
  CAPABILITY_AVAILABILITY,
  CAPABILITY_EXECUTABLE_AVAILABILITY,
  CAPABILITY_ERROR_CODES,
  CAPABILITY_KINDS,
  CAPABILITY_SCHEMA_VERSION,
  isExecutableCapabilityAvailability,
} from './capabilityModel.js';
import {
  CAPABILITY_REGISTRY_SCHEMA_VERSION,
  getCapabilityEntry,
} from './capabilityRegistry.js';

// ---------------------------------------------------------------------------
// Closed mode set (PO3 §25). Mutually exclusive in V1.
// ---------------------------------------------------------------------------

export const OPERATIONAL_BINDING_SCHEMA_VERSION = CAPABILITY_SCHEMA_VERSION;

export const OPERATIONAL_BINDING_MODES = Object.freeze([
  'DIRECT_CAPABILITIES',
  'VERTICAL',
  'UNBOUND',
]);

export const OPERATIONAL_BINDING_FRESHNESS = Object.freeze([
  'CURRENT',
  'STALE',
  'INVALID',
]);

export const OPERATIONAL_BINDING_ERROR_CODES = Object.freeze({
  ...CAPABILITY_ERROR_CODES,
  INVALID_MODE: 'CREATIO_OS_OPERATIONAL_BINDING_INVALID_MODE',
  INVALID_CANDIDATE: 'CREATIO_OS_OPERATIONAL_BINDING_INVALID_CANDIDATE',
  INVALID_CAPABILITY_REFERENCE: 'CREATIO_OS_OPERATIONAL_BINDING_INVALID_CAPABILITY_REFERENCE',
  HYBRID_NOT_SUPPORTED: 'CREATIO_OS_OPERATIONAL_BINDING_HYBRID_NOT_SUPPORTED',
  EMPTY_DIRECT_CAPABILITIES: 'CREATIO_OS_OPERATIONAL_BINDING_EMPTY_DIRECT_CAPABILITIES',
  NO_INSTALLED_VERTICAL: 'CREATIO_OS_OPERATIONAL_BINDING_NO_INSTALLED_VERTICAL',
  UNKNOWN_VERTICAL: 'CREATIO_OS_OPERATIONAL_BINDING_UNKNOWN_VERTICAL',
});

// ---------------------------------------------------------------------------
// Identity derivation. Content-addressed sha256 over the closed
// binding subset. The same closed inputs ALWAYS produce the same
// bindingId (PO3 §58).
// ---------------------------------------------------------------------------

function bindingCanonical({ workId, mode, capabilityIds, verticalId, sourceScope, createdAt }) {
  // `createdAt` is INCLUDED in the canonical form so that two
  // distinct binding operations on the same work (e.g. explicit
  // rebind) are distinguishable. This is consistent with
  // Foundation §6 (sha256 content-addressed) — content includes
  // creation timestamp by convention.
  return [
    String(OPERATIONAL_BINDING_SCHEMA_VERSION),
    String(workId),
    String(mode),
    'caps=' + capabilityIds.slice().sort().join(','),
    'vertical=' + (verticalId || ''),
    'scope=' + sourceScope,
    'createdAt=' + String(createdAt),
  ].join('\t');
}

export function deriveBindingId({ workId, mode, capabilityIds = [], verticalId = null, sourceScope = 'default', createdAt = '1970-01-01T00:00:00.000Z' }) {
  if (typeof workId !== 'string' || workId.length === 0) {
    const err = new Error('deriveBindingId: workId is required');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID;
    err.detail = { reason: 'workId_required' };
    throw err;
  }
  if (!OPERATIONAL_BINDING_MODES.includes(mode)) {
    const err = new Error(`deriveBindingId: unsupported mode: ${mode}`);
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID_MODE;
    err.detail = { reason: 'unsupported_mode', mode };
    throw err;
  }
  if (!Array.isArray(capabilityIds)) {
    const err = new Error('deriveBindingId: capabilityIds must be an array');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID;
    err.detail = { reason: 'capabilityIds_must_be_array' };
    throw err;
  }
  if (verticalId != null && typeof verticalId !== 'string') {
    const err = new Error('deriveBindingId: verticalId must be a string when present');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID;
    err.detail = { reason: 'verticalId_must_be_string' };
    throw err;
  }
  if (typeof sourceScope !== 'string' || sourceScope.length === 0) {
    const err = new Error('deriveBindingId: sourceScope is required');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID;
    err.detail = { reason: 'sourceScope_required' };
    throw err;
  }
  const canonical = bindingCanonical({
    workId,
    mode,
    capabilityIds,
    verticalId,
    sourceScope,
    createdAt,
  });
  return `sha256:${createHash('sha256').update(canonical, 'utf-8').digest('hex')}`;
}

// ---------------------------------------------------------------------------
// Shape validation. Returns a frozen, normalized binding record.
//
//   createOperationalBinding({ workId, mode, capabilityIds, verticalId,
//                              sourceScope, createdAt, registry,
//                              candidateList, options })
//
// Required:
//   - workId:     string
//   - mode:       'DIRECT_CAPABILITIES' | 'VERTICAL' | 'UNBOUND'
//
// Conditional:
//   - mode == 'DIRECT_CAPABILITIES' ⇒ capabilityIds (array, >=1)
//   - mode == 'VERTICAL'            ⇒ verticalId (string)
//
// Optional:
//   - sourceScope:  string (default 'default')
//   - createdAt:    string (default current ISO timestamp)
//   - registry:     optional capability registry for cross-check
//   - candidateList: optional candidate list for cross-check
//   - options.strict: boolean (default true) — when true, references
//     that do not resolve are an INVALID_MODE error; when false,
//     PO3 still creates the binding but flags freshness=INVALID
//     (semantic gap; never auto-selects).
// ---------------------------------------------------------------------------

function isNonEmptyStringArray(arr) {
  if (!Array.isArray(arr)) return false;
  if (arr.length === 0) return false;
  for (const x of arr) {
    if (typeof x !== 'string' || x.length === 0) return false;
  }
  return true;
}

function lookupRegistryEntry(registry, capabilityName) {
  if (!registry || registry.ok !== true) return null;
  return getCapabilityEntry(registry, capabilityName);
}

function lookupCandidate(candidateList, verticalId) {
  if (!candidateList || !Array.isArray(candidateList.candidates)) return null;
  for (const c of candidateList.candidates) {
    if (c && c.verticalId === verticalId) return c;
  }
  return null;
}

export function createOperationalBinding({
  workId,
  mode,
  capabilityIds = null,
  verticalId = null,
  sourceScope = 'default',
  createdAt = new Date().toISOString(),
  registry = null,
  candidateList = null,
  options = {},
} = {}) {
  if (typeof workId !== 'string' || workId.length === 0) {
    const err = new Error('createOperationalBinding: workId is required');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID;
    err.detail = { reason: 'workId_required' };
    throw err;
  }
  if (!OPERATIONAL_BINDING_MODES.includes(mode)) {
    const err = new Error(`createOperationalBinding: unsupported mode: ${mode}`);
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID_MODE;
    err.detail = { reason: 'unsupported_mode', mode };
    throw err;
  }
  const strict = options.strict !== false;

  // Mutually-exclusive invariant (PO3 §25): reject hybrid calls in V1.
  const hasCaps = isNonEmptyStringArray(capabilityIds);
  const hasVertical = typeof verticalId === 'string' && verticalId.length > 0;
  if (hasCaps && hasVertical) {
    const err = new Error('createOperationalBinding: hybrid binding (DIRECT_CAPABILITIES + VERTICAL) is not supported in V1');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.HYBRID_NOT_SUPPORTED;
    err.detail = { reason: 'hybrid_not_supported_v1' };
    throw err;
  }

  // Mode-conditional shape.
  let resolvedCaps = [];
  let resolvedVertical = null;
  if (mode === 'DIRECT_CAPABILITIES') {
    if (!hasCaps) {
      const err = new Error('createOperationalBinding: DIRECT_CAPABILITIES requires non-empty capabilityIds');
      err.code = OPERATIONAL_BINDING_ERROR_CODES.EMPTY_DIRECT_CAPABILITIES;
      err.detail = { reason: 'direct_capabilities_must_be_non_empty' };
      throw err;
    }
    resolvedCaps = capabilityIds.slice();
  } else if (mode === 'VERTICAL') {
    if (!hasVertical) {
      const err = new Error('createOperationalBinding: VERTICAL mode requires verticalId');
      err.code = OPERATIONAL_BINDING_ERROR_CODES.NO_INSTALLED_VERTICAL;
      err.detail = { reason: 'vertical_mode_requires_verticalId' };
      throw err;
    }
    resolvedVertical = verticalId;
  } else {
    // UNBOUND — no required conditional fields.
    resolvedCaps = [];
    resolvedVertical = null;
  }

  // Build the binding record (closed subset, no external state).
  const bindingId = deriveBindingId({
    workId,
    mode,
    capabilityIds: resolvedCaps,
    verticalId: resolvedVertical,
    sourceScope,
    createdAt,
  });

  // Closed set of references for downstream cross-check.
  const references = [];
  if (mode === 'DIRECT_CAPABILITIES') {
    for (const c of resolvedCaps) {
      const entry = lookupRegistryEntry(registry, c);
      references.push({
        kind: 'CAPABILITY',
        target: c,
        registryEntry: entry,
      });
    }
  } else if (mode === 'VERTICAL') {
    const cand = lookupCandidate(candidateList, resolvedVertical);
    references.push({
      kind: 'VERTICAL',
      target: resolvedVertical,
      candidate: cand,
    });
  }

  // Compute closed freshness.
  let freshness = 'CURRENT';
  let invalidReasons = [];
  if (mode === 'DIRECT_CAPABILITIES') {
    let anyUnresolved = false;
    let anyStale = false;
    for (const ref of references) {
      if (ref.kind !== 'CAPABILITY') continue;
      if (ref.registryEntry == null) {
        anyUnresolved = true;
        invalidReasons.push({
          kind: 'CAPABILITY',
          target: ref.target,
          reason: 'capability_id_not_in_registry',
        });
      } else if (ref.registryEntry.availability === 'UNAVAILABLE') {
        anyUnresolved = true;
        invalidReasons.push({
          kind: 'CAPABILITY',
          target: ref.target,
          reason: 'capability_unavailable_in_registry',
          availability: ref.registryEntry.availability,
        });
      } else if (
        // V1-C1: closed executability gate. PO3 §22 closes
        // CAPABILITY_EXECUTABLE_AVAILABILITY = ['REALIZED']. A
        // DIRECT_CAPABILITIES binding MUST only bind executable
        // capabilities. DECLARED is non-executable (it is the
        // surface a Vertical/Skilled package would realize, but
        // it is NOT executable on its own). The closed gate is
        // `isExecutableCapabilityAvailability(availability)`
        // (capabilityModel.js:400-412) returning `{ ok: true }`
        // only for REALIZED. Anything else ⇒ INVALID.
        !isExecutableCapabilityAvailability(ref.registryEntry.availability).ok
      ) {
        anyUnresolved = true;
        invalidReasons.push({
          kind: 'CAPABILITY',
          target: ref.target,
          reason: 'capability_not_executable_for_direct_binding',
          availability: ref.registryEntry.availability,
          executableAvailability: CAPABILITY_EXECUTABLE_AVAILABILITY.slice(),
        });
      }
      // Drift detection: if the registry is supplied but no
      // content_identity is recorded, we cannot detect STALE.
      // STALE in V1 is reserved for cross-check vs the
      // `manifestContentIdentity` (see evaluateBindingFreshness).
    }
    if (anyUnresolved) freshness = 'INVALID';
    else if (anyStale) freshness = 'STALE';
  } else if (mode === 'VERTICAL') {
    const ref = references[0];
    if (ref == null || ref.candidate == null) {
      freshness = 'INVALID';
      invalidReasons.push({
        kind: 'VERTICAL',
        target: resolvedVertical,
        reason: 'vertical_not_in_candidate_list',
      });
    } else if (ref.candidate.ok === false) {
      freshness = 'INVALID';
      invalidReasons.push({
        kind: 'VERTICAL',
        target: resolvedVertical,
        reason: 'vertical_candidate_invalid',
        detail: ref.candidate.reason || 'unknown',
      });
    }
  } else {
    // UNBOUND — always CURRENT (no references to drift).
    freshness = 'CURRENT';
  }

  // Strict mode: an INVALID reference is a creation error.
  if (strict && freshness === 'INVALID') {
    const err = new Error(
      `createOperationalBinding: reference resolution failed in strict mode: ${invalidReasons.map(r => r.reason).join('; ')}`
    );
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE;
    err.detail = { reasons: invalidReasons };
    throw err;
  }

  return Object.freeze({
    ok: true,
    schemaVersion: OPERATIONAL_BINDING_SCHEMA_VERSION,
    bindingId: Object.freeze(bindingId),
    workId: Object.freeze(workId),
    mode: Object.freeze(mode),
    capabilityIds: Object.freeze(resolvedCaps.slice()),
    verticalId: resolvedVertical === null ? null : Object.freeze(resolvedVertical),
    sourceScope: Object.freeze(sourceScope),
    createdAt: Object.freeze(createdAt),
    freshness: Object.freeze(freshness),
    references: Object.freeze(references.map((r) => Object.freeze({
      kind: Object.freeze(r.kind),
      target: Object.freeze(r.target),
      registryEntry: r.registryEntry || null,
      candidate: r.candidate || null,
    }))),
    invalidReasons: Object.freeze(invalidReasons.map((r) => Object.freeze({ ...r }))),
  });
}

// ---------------------------------------------------------------------------
// Freshness re-evaluation (PO3 §30).
//
//   evaluateBindingFreshness({ binding, registry, candidateList })
//
// Re-checks each reference against the current registry /
// candidate list. Used to:
//   - detect drift (a previously CURRENT binding becomes STALE
//     when a referenced content_identity has changed);
//   - detect invalidation (a previously CURRENT binding becomes
//     INVALID when the reference no longer resolves).
//
// Returns a frozen, normalized freshness report. The binding
// identity is NOT regenerated — drift on a binding does not
// change its bindingId. The binding surface is read-only with
// respect to the binding record; only the freshness field is
// updated.
// ---------------------------------------------------------------------------

export function evaluateBindingFreshness({ binding, registry, candidateList }) {
  if (!binding || typeof binding !== 'object' || binding.ok !== true) {
    const err = new Error('evaluateBindingFreshness: a valid binding is required');
    err.code = OPERATIONAL_BINDING_ERROR_CODES.INVALID;
    err.detail = { reason: 'binding_required' };
    throw err;
  }

  // UNBOUND bindings have no references — always CURRENT.
  if (binding.mode === 'UNBOUND') {
    return Object.freeze({
      bindingId: binding.bindingId,
      workId: binding.workId,
      mode: binding.mode,
      freshness: 'CURRENT',
      drift: Object.freeze([]),
      invalidReasons: Object.freeze([]),
    });
  }

  const drift = [];
  const invalidReasons = [];
  let anyInvalid = false;
  let anyStale = false;

  if (binding.mode === 'DIRECT_CAPABILITIES') {
    for (const capId of binding.capabilityIds) {
      const entry = lookupRegistryEntry(registry, capId);
      if (entry == null) {
        anyInvalid = true;
        invalidReasons.push({
          kind: 'CAPABILITY',
          target: capId,
          reason: 'capability_id_not_in_registry',
        });
        continue;
      }
      if (entry.availability === 'UNAVAILABLE') {
        anyInvalid = true;
        invalidReasons.push({
          kind: 'CAPABILITY',
          target: capId,
          reason: 'capability_unavailable_in_registry',
          availability: entry.availability,
        });
        continue;
      }
      // V1-C1: closed executability gate. A DIRECT_CAPABILITIES
      // binding can only be CURRENT if every bound capability is
      // executable (PO3 §22 — CAPABILITY_EXECUTABLE_AVAILABILITY =
      // ['REALIZED']). DECLARED is non-executable: the closed
      // gate `isExecutableCapabilityAvailability(availability)`
      // returns false for it, and the binding is INVALID.
      // Re-evaluation applies the same gate on re-check (a
      // previously-CURRENT binding that loses its realization
      // becomes INVALID, not STALE — executability is a hard
      // condition, not drift).
      if (!isExecutableCapabilityAvailability(entry.availability).ok) {
        anyInvalid = true;
        invalidReasons.push({
          kind: 'CAPABILITY',
          target: capId,
          reason: 'capability_not_executable_for_direct_binding',
          availability: entry.availability,
          executableAvailability: CAPABILITY_EXECUTABLE_AVAILABILITY.slice(),
        });
        continue;
      }
      // STALE detection: if the registry entry lists a different
      // set of verticals than the binding observed at creation
      // time, that is a documented drift. The binding itself
      // does not embed the previous set; we compare against the
      // closed subset that the binding carries (capabilityIds).
      // In V1, STALE means: the registry still resolves the id
      // but the Studio skill directory is missing (declaredByStudio
      // was true at creation time and is now false). This is a
      // documented discipline gap. PO3 surfaces it as STALE — not
      // INVALID — because the capability is still declared.
      //
      // V1-C1.1: this STALE branch is the legacy (W5) drift
      // contract — it fired whenever a non-UNAVAILABLE capability
      // lost its `studio/skills/<id>/` directory. Under V1-C1,
      // a DIRECT capability that is REALIZED via the closed
      // installed managed Studio record (`managed/studio/studio/`)
      // does NOT need a legacy `studio/skills/<id>/` to be
      // executable: the closed authority is the install record,
      // not the legacy surface. So a REALIZED capability is never
      // STALE under this check — it is the closed authority. Only
      // a DECLARED (declared-only) capability, which has no
      // installed backing, can drift when the legacy directory
      // goes away.
      if (
        entry.availability === 'DECLARED' &&
        entry.declaredByStudio === false
      ) {
        anyStale = true;
        drift.push({
          kind: 'CAPABILITY',
          target: capId,
          reason: 'studio_skill_directory_missing',
        });
      }
    }
  } else if (binding.mode === 'VERTICAL') {
    const cand = lookupCandidate(candidateList, binding.verticalId);
    if (cand == null) {
      anyInvalid = true;
      invalidReasons.push({
        kind: 'VERTICAL',
        target: binding.verticalId,
        reason: 'vertical_not_in_candidate_list',
      });
    } else if (cand.ok === false) {
      anyInvalid = true;
      invalidReasons.push({
        kind: 'VERTICAL',
        target: binding.verticalId,
        reason: 'vertical_candidate_invalid',
        detail: cand.reason || 'unknown',
      });
    } else {
      // STALE detection: the candidate's content_identity
      // differs from the binding's recorded identity. The binding
      // surface does NOT persist the previous identity (PO3 §26:
      // binding is per-Work, no event-sourcing). The caller can
      // pass a `priorContentIdentities` map via options to
      // surface drift. In V1 default mode, drift detection on a
      // VERTICAL binding is therefore NOT performed unless the
      // caller supplies the prior identity.
      // (PO3 §30 reserves this surface for V2 enrichment.)
    }
  }

  let freshness;
  if (anyInvalid) freshness = 'INVALID';
  else if (anyStale) freshness = 'STALE';
  else freshness = 'CURRENT';

  return Object.freeze({
    bindingId: binding.bindingId,
    workId: binding.workId,
    mode: binding.mode,
    freshness: Object.freeze(freshness),
    drift: Object.freeze(drift.map((d) => Object.freeze({ ...d }))),
    invalidReasons: Object.freeze(invalidReasons.map((r) => Object.freeze({ ...r }))),
  });
}

// Re-export the upstream enums for downstream consumers.
export {
  CAPABILITY_AVAILABILITY,
  CAPABILITY_ERROR_CODES,
  CAPABILITY_KINDS,
  CAPABILITY_REGISTRY_SCHEMA_VERSION,
};
