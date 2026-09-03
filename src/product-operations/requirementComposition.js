// PO3 — src/product-operations/requirementComposition.js
// ============================================================================
// Requirement Composition (Product Operations V1 / PO3).
//
// PO3 freezes a closed, NO-NEW-TYPE, READ-ONLY composition: an
// Operational Binding contributes ZERO or MORE closed Requirement
// entries to a PO2 Requirement Set. The composition is a
// PURE-LOGIC layer over PO2's `validateRequirementSet` — it does
// NOT invent `CapabilityRequirementV2`, `SkillRequirement`, or
// `VerticalRequirement2` (PO3 §34).
//
// What PO3 contributes to a PO2 Requirement Set:
//
//   - For every Capability id named in a DIRECT_CAPABILITIES
//     binding → ONE closed Requirement:
//       { kind: 'CAPABILITY', target: <capabilityId>,
//         requiredness: 'REQUIRED' (default) | 'RECOMMENDED',
//         source: 'CAPABILITY', sourceScope: <binding sourceScope> }
//     This Requirement is satisfied by a PO2 CAPABILITY evaluator
//     only if PO2 grows one in a future wave; until then, it is a
//     NOVEL kind in PO2's vocabulary and PO2 will surface it as
//     UNSUPPORTED_KIND in the readiness aggregator. That is the
//     intended behavior: PO3 surfaces the contribution truthfully
//     and lets PO2 flag it (PO3 §34: "Capability Requirement is a
//     CAPABILITY-kind Requirement; it is the closed shape PO2
//     must learn to evaluate in a future wave").
//
//   - For a VERTICAL binding → ONE closed Requirement:
//       { kind: 'INSTALLED_PACKAGE', target: <verticalId>,
//         requiredness: 'REQUIRED', source: 'VERTICAL',
//         sourceScope: <binding sourceScope> }
//     This Requirement is satisfied by PO2's existing
//     `INSTALLED_PACKAGE` evaluator. The composition is therefore
//     backwards-compatible with PO2 — a VERTICAL binding
//     contributes the same shape PO2 already understands.
//
// Hard invariants (PO3 §34, §35, §36, §37):
//   - PO3 does NOT modify PO2 states, PO2 aggregator, or PO2
//     persistence.
//   - PO3 does NOT persist readiness.
//   - PO3 does NOT introduce new Requirement kinds (CAPABILITY is
//     the closed 5th kind, OR the composition surfaces the
//     contribution via the existing INSTALLED_PACKAGE kind for
//     VERTICAL bindings). The composition chooses the closed
//     path.
//   - Dedup is by `requirementId` (content-addressed). The
//     composition never duplicates.
//   - Provenance is preserved (source, sourceScope, bindingId).
// ============================================================================

import { createHash } from 'node:crypto';

import {
  CAPABILITY_ERROR_CODES,
  CAPABILITY_KINDS,
  CAPABILITY_SCHEMA_VERSION,
} from './capabilityModel.js';
import {
  OPERATIONAL_BINDING_ERROR_CODES,
  OPERATIONAL_BINDING_SCHEMA_VERSION,
} from './operationalBinding.js';

// Closed composition shape. The composition is a frozen
// { binding, contributions } pair.

export const REQUIREMENT_COMPOSITION_SCHEMA_VERSION = CAPABILITY_SCHEMA_VERSION;

export const REQUIREMENT_COMPOSITION_ERROR_CODES = Object.freeze({
  ...CAPABILITY_ERROR_CODES,
  ...OPERATIONAL_BINDING_ERROR_CODES,
  INVALID_INPUT: 'CREATIO_OS_REQUIREMENT_COMPOSITION_INVALID_INPUT',
  BINDING_NOT_PROVIDED: 'CREATIO_OS_REQUIREMENT_COMPOSITION_BINDING_NOT_PROVIDED',
});

// PO2 closed vocabulary. The composition emits Requirements whose
// `kind` is in PO2's closed 4-kind set OR in PO3's
// `CAPABILITY` kind. PO2 does not currently evaluate CAPABILITY;
// that is a known forward-incompatibility, surfaced as
// `UNSUPPORTED_KIND` in the readiness aggregator.
const PO2_KINDS = Object.freeze(['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']);
const PO3_KINDS = Object.freeze(CAPABILITY_KINDS);

// ---------------------------------------------------------------------------
// Internal: derive a PO2-compatible `requirementId` for one
// composition contribution. Content-addressed sha256 over the
// closed subset. The composition is reproducible from the same
// inputs (PO3 §58).
// ---------------------------------------------------------------------------

function contributionCanonical({
  bindingId,
  workId,
  kind,
  target,
  requiredness,
  source,
  sourceScope,
}) {
  return [
    String(REQUIREMENT_COMPOSITION_SCHEMA_VERSION),
    String(bindingId),
    String(workId),
    String(kind),
    String(target),
    String(requiredness),
    String(source),
    String(sourceScope),
  ].join('\t');
}

function deriveContributionId(input) {
  const canonical = contributionCanonical(input);
  return `sha256:${createHash('sha256').update(canonical, 'utf-8').digest('hex')}`;
}

// ---------------------------------------------------------------------------
// Public: compose one Operational Binding into a closed list of
// PO2-shape Requirement records.
//
//   composeBindingToRequirements({ binding, requiredness, options })
//
//   - binding:    the closed binding record from
//                 createOperationalBinding
//   - requiredness: 'REQUIRED' (default) | 'RECOMMENDED'
//                   — applies to every contribution from this binding
//   - options.bindingIdPrefix: optional binding-identity prefix
//     for traceability
//   - options.now: optional override for the timestamp field
//
// Returns a frozen, sorted list of contribution records. Each
// contribution has a PO2-shaped `kind` and a content-addressed
// `requirementId`. Dedup is by `requirementId`.
//
// IMPORTANT: the composition is a PURE-LOGIC layer. The caller is
// expected to pass the result to PO2's `evaluateWorkReadiness`
// alongside any other Requirements. PO3 does NOT call PO2 itself.
// ---------------------------------------------------------------------------

export function composeBindingToRequirements({
  binding,
  requiredness = 'REQUIRED',
  options = {},
} = {}) {
  if (!binding || typeof binding !== 'object' || binding.ok !== true) {
    const err = new Error('composeBindingToRequirements: a valid binding is required');
    err.code = REQUIREMENT_COMPOSITION_ERROR_CODES.BINDING_NOT_PROVIDED;
    err.detail = { reason: 'binding_required' };
    throw err;
  }
  if (requiredness !== 'REQUIRED' && requiredness !== 'RECOMMENDED') {
    const err = new Error(
      `composeBindingToRequirements: requiredness must be 'REQUIRED' or 'RECOMMENDED', got ${requiredness}`
    );
    err.code = REQUIREMENT_COMPOSITION_ERROR_CODES.INVALID_INPUT;
    err.detail = { reason: 'invalid_requiredness', requiredness };
    throw err;
  }

  const sourceScope = typeof options.sourceScope === 'string' && options.sourceScope.length > 0
    ? options.sourceScope
    : binding.sourceScope;
  const now = typeof options.now === 'string' && options.now.length > 0
    ? options.now
    : null;

  // UNBOUND bindings contribute ZERO requirements. That is the
  // closed behavior: an unbound Work has no Contribution. The
  // composition surfaces the absence truthfully.
  if (binding.mode === 'UNBOUND') {
    return Object.freeze({
      schemaVersion: REQUIREMENT_COMPOSITION_SCHEMA_VERSION,
      bindingId: binding.bindingId,
      workId: binding.workId,
      contributions: Object.freeze([]),
    });
  }

  const contributions = [];

  if (binding.mode === 'DIRECT_CAPABILITIES') {
    for (const capId of binding.capabilityIds) {
      // Closed 5th kind (CAPABILITY). PO2 does not currently
      // evaluate this; PO3 surfaces the contribution truthfully
      // and lets PO2 flag it as UNSUPPORTED_KIND in the
      // aggregator. The composition is forward-compatible.
      const c = {
        requirementId: deriveContributionId({
          bindingId: binding.bindingId,
          workId: binding.workId,
          kind: 'CAPABILITY',
          target: capId,
          requiredness,
          source: 'CAPABILITY',
          sourceScope,
        }),
        kind: 'CAPABILITY',
        target: capId,
        requiredness,
        source: 'CAPABILITY',
        sourceScope,
        ...(now ? { createdAt: now } : {}),
        // Provenance — closed fields. Not part of PO2's
        // contract, but the composition emits them so the caller
        // can trace the contribution back to the binding.
        // PO2's `validateRequirement` drops unknown fields, so
        // this metadata does NOT leak into the PO2 aggregator.
        _provenance: Object.freeze({
          bindingId: binding.bindingId,
          workId: binding.workId,
          mode: binding.mode,
          originalSource: 'CAPABILITY',
        }),
      };
      contributions.push(c);
    }
  } else if (binding.mode === 'VERTICAL') {
    // Backwards-compatible shape: PO2 already understands
    // INSTALLED_PACKAGE. The composition surfaces the
    // contribution as a closed INSTALLED_PACKAGE requirement.
    const c = {
      requirementId: deriveContributionId({
        bindingId: binding.bindingId,
        workId: binding.workId,
        kind: 'INSTALLED_PACKAGE',
        target: binding.verticalId,
        requiredness,
        source: 'VERTICAL',
        sourceScope,
      }),
      kind: 'INSTALLED_PACKAGE',
      target: binding.verticalId,
      requiredness,
      source: 'VERTICAL',
      sourceScope,
      ...(now ? { createdAt: now } : {}),
      _provenance: Object.freeze({
        bindingId: binding.bindingId,
        workId: binding.workId,
        mode: binding.mode,
        originalSource: 'VERTICAL',
      }),
    };
    contributions.push(c);
  }

  // Sort by requirementId for stable output.
  contributions.sort((a, b) =>
    a.requirementId < b.requirementId ? -1 : a.requirementId > b.requirementId ? 1 : 0
  );

  return Object.freeze({
    schemaVersion: REQUIREMENT_COMPOSITION_SCHEMA_VERSION,
    bindingId: binding.bindingId,
    workId: binding.workId,
    contributions: Object.freeze(contributions.map((c) => Object.freeze({ ...c }))),
  });
}

// ---------------------------------------------------------------------------
// Public: compose a list of bindings. Dedup by `requirementId`.
// The composition never duplicates; if two bindings contribute
// the same `requirementId`, the first one wins and the
// contribution surfaces a `duplicates` array (audit trail only,
// not part of PO2's contract).
// ---------------------------------------------------------------------------

export function composeBindingsToRequirements({ bindings, requiredness = 'REQUIRED', options = {} } = {}) {
  if (!Array.isArray(bindings)) {
    const err = new Error('composeBindingsToRequirements: bindings must be an array');
    err.code = REQUIREMENT_COMPOSITION_ERROR_CODES.INVALID_INPUT;
    err.detail = { reason: 'bindings_must_be_array' };
    throw err;
  }
  const allContribs = [];
  const duplicates = [];
  const seen = new Set();
  for (const b of bindings) {
    const c = composeBindingToRequirements({ binding: b, requiredness, options });
    for (const x of c.contributions) {
      if (seen.has(x.requirementId)) {
        duplicates.push(x.requirementId);
        continue;
      }
      seen.add(x.requirementId);
      allContribs.push(x);
    }
  }
  allContribs.sort((a, b) =>
    a.requirementId < b.requirementId ? -1 : a.requirementId > b.requirementId ? 1 : 0
  );
  return Object.freeze({
    schemaVersion: REQUIREMENT_COMPOSITION_SCHEMA_VERSION,
    contributions: Object.freeze(allContribs.map((c) => Object.freeze({ ...c }))),
    duplicates: Object.freeze(duplicates.slice().sort()),
  });
}

// ---------------------------------------------------------------------------
// Public: drop PO3-internal metadata from a contribution list.
// PO2's `validateRequirement` already drops unknown fields, but
// this helper makes the contract explicit at the call site:
// PO3-emitted contributions are PO2-shape-clean.
//
//   stripProvenance(contributions) -> frozen PO2-shape list
// ---------------------------------------------------------------------------

export function stripProvenance(contributions) {
  if (!Array.isArray(contributions)) return Object.freeze([]);
  const out = contributions.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const { _provenance, ...rest } = c;
    return { ...rest };
  });
  return Object.freeze(out);
}

// Re-export the upstream enums for downstream consumers.
export {
  CAPABILITY_ERROR_CODES,
  CAPABILITY_KINDS,
  OPERATIONAL_BINDING_ERROR_CODES,
  OPERATIONAL_BINDING_SCHEMA_VERSION,
};
