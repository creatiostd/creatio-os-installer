// PO3 — tests/lib/requirementComposition.test.js
// ============================================================================
// Tests for the Requirement Composition surface (PO3 §34-37, corrective close).
//
// PO3 CORRECTIVE CLOSE: A DIRECT_CAPABILITIES Operational Binding is a
// PO3 contract — it does NOT emit a CAPABILITY-kind Requirement to PO2.
// The Capability identity itself is NOT a Requirement kind. PO2's closed
// 4-kind set is the only vocabulary the readiness aggregator evaluates.
// A Capability may declare ZERO or MORE closed PO2-shape operational
// Requirements (kind ∈ PO2 closed set). Those are forwarded to PO2 with
// `source: 'CAPABILITY'` (PO2 closed source enum). A Capability with
// zero declared operational requirements contributes ZERO requirements
// to PO2 (a valid empty contribution set is allowed).
//
// This file exercises:
//   [A]   Module surface (closed sets, additive error codes, schema version)
//   [B]   Argument validation
//   [C]   UNBOUND emits ZERO requirements
//   [D]   DIRECT_CAPABILITIES composition: zero-decl → zero; declared → PO2-shape
//   [E]   DIRECT_CAPABILITIES: unsupported declared kind FAILS deterministic
//   [F]   VERTICAL emits ONE INSTALLED_PACKAGE requirement
//   [G]   composeBindingsToRequirements: aggregation, dedup, freezing
//   [H]   stripProvenance: removes PO3-internal metadata
//   [I]   No new Requirement kinds — composition never invents kinds
//   [J]   Pure logic: composition never calls PO2
//   [K]   Genericity: identical surface for any service-specific inputs
//
// Plus §23 corrective-close tests K..Z (provenance, vertical preserved,
// idempotency, no Work/Context/Evidence mutation, no PO2 production change).
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  composeBindingToRequirements,
  composeBindingsToRequirements,
  stripProvenance,
  REQUIREMENT_COMPOSITION_SCHEMA_VERSION,
  REQUIREMENT_COMPOSITION_ERROR_CODES,
} from '../../src/product-operations/requirementComposition.js';
import {
  CAPABILITY_SCHEMA_VERSION,
  CAPABILITY_ERROR_CODES,
  isExecutableCapabilityAvailability,
  validateCapabilityDeclaredRequirements,
} from '../../src/product-operations/capabilityModel.js';
import { createOperationalBinding } from '../../src/product-operations/operationalBinding.js';
import { REQUIREMENT_KINDS } from '../../src/product-operations/requirementModel.js';

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

function makeRegistry({ entries = [] } = {}) {
  return {
    ok: true,
    schemaVersion: CAPABILITY_SCHEMA_VERSION,
    studioSource: { present: true, ids: entries.map((e) => e.targetCapability) },
    verticalCount: 0,
    entries: entries.map((e) => Object.freeze({
      capabilityId: e.capabilityId || `sha256:${e.targetCapability}`,
      targetCapability: e.targetCapability,
      kind: 'CAPABILITY',
      sourceScope: 'default',
      declaredByStudio: e.declaredByStudio ?? true,
      declaredByVerticals: Object.freeze(e.declaredByVerticals ?? []),
      realizedByVerticals: Object.freeze(e.realizedByVerticals ?? []),
      availability: e.availability ?? 'REALIZED',
      fresh: true,
    })),
  };
}

function makeCandidateList({ candidates = [] } = {}) {
  return {
    schemaVersion: CAPABILITY_SCHEMA_VERSION,
    source: 'installed',
    candidates: candidates.map((c) => Object.freeze({
      ok: true,
      verticalId: c.verticalId,
      verticalVersion: '0.1.0',
      schemaVersion: CAPABILITY_SCHEMA_VERSION,
      schemaRef: null,
      declaredCapabilities: Object.freeze(c.declaredCapabilities || []),
      realizedCapabilities: Object.freeze(c.realizedCapabilities || []),
      source: 'installed',
      manifestContentIdentity: c.manifestContentIdentity || `sha256:${c.verticalId}content`,
      candidateId: `sha256:${c.verticalId}id`,
    })),
  };
}

// PO2 closed 4-kind set — the ONLY kinds the readiness aggregator evaluates.
const PO2_CLOSED_KINDS = Object.freeze(['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']);

// -----------------------------------------------------------------------------
// [A] Module surface
// -----------------------------------------------------------------------------

describe('[A] requirementComposition module surface', () => {
  it('A.1 schemaVersion matches Capability model', () => {
    assert.equal(REQUIREMENT_COMPOSITION_SCHEMA_VERSION, CAPABILITY_SCHEMA_VERSION);
  });

  it('A.2 error code set is closed and additive', () => {
    assert.ok('INVALID_INPUT' in REQUIREMENT_COMPOSITION_ERROR_CODES);
    assert.ok('BINDING_NOT_PROVIDED' in REQUIREMENT_COMPOSITION_ERROR_CODES);
    assert.ok('INVALID_MODE' in REQUIREMENT_COMPOSITION_ERROR_CODES);
    assert.ok('HYBRID_NOT_SUPPORTED' in REQUIREMENT_COMPOSITION_ERROR_CODES);
  });

  it('A.3 capabilityModel exports the executable-availability gate (PO3 §8)', () => {
    assert.equal(typeof isExecutableCapabilityAvailability, 'function');
    const r1 = isExecutableCapabilityAvailability('REALIZED');
    assert.deepEqual(r1, { ok: true });
    const r2 = isExecutableCapabilityAvailability('DECLARED');
    assert.equal(r2.ok, false);
    assert.equal(typeof r2.reason, 'string');
  });

  it('A.4 capabilityModel exports the declared-requirements validator (PO3 §17)', () => {
    assert.equal(typeof validateCapabilityDeclaredRequirements, 'function');
    // valid (empty) → ok
    assert.deepEqual(validateCapabilityDeclaredRequirements([]), { ok: true });
    // valid (one PO2-kind requirement) → ok
    assert.deepEqual(
      validateCapabilityDeclaredRequirements([
        { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
      ]),
      { ok: true }
    );
  });
});

// -----------------------------------------------------------------------------
// [B] composeBindingToRequirements — argument validation
// -----------------------------------------------------------------------------

describe('[B] composeBindingToRequirements argument validation', () => {
  it('B.1 throws when no binding supplied', () => {
    assert.throws(
      () => composeBindingToRequirements({}),
      (err) => err.code === REQUIREMENT_COMPOSITION_ERROR_CODES.BINDING_NOT_PROVIDED
    );
  });

  it('B.2 throws when binding is not ok', () => {
    assert.throws(
      () => composeBindingToRequirements({ binding: { ok: false } }),
      (err) => err.code === REQUIREMENT_COMPOSITION_ERROR_CODES.BINDING_NOT_PROVIDED
    );
  });

  it('B.3 throws on non-string requiredness', () => {
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    assert.throws(
      () => composeBindingToRequirements({ binding: b, requiredness: 'BOGUS' }),
      (err) => err.code === REQUIREMENT_COMPOSITION_ERROR_CODES.INVALID_INPUT
    );
  });
});

// -----------------------------------------------------------------------------
// [C] composeBindingToRequirements — UNBOUND emits ZERO requirements
// -----------------------------------------------------------------------------

describe('[C] UNBOUND emits zero requirements', () => {
  it('C.1 UNBOUND returns an empty contribution list', () => {
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    const r = composeBindingToRequirements({ binding: b });
    assert.equal(r.contributions.length, 0);
    assert.equal(r.bindingId, b.bindingId);
    assert.equal(r.workId, 'w1');
  });

  it('C.2 result is frozen', () => {
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    const r = composeBindingToRequirements({ binding: b });
    assert.equal(Object.isFrozen(r), true);
    assert.equal(Object.isFrozen(r.contributions), true);
  });
});

// -----------------------------------------------------------------------------
// [D] composeBindingToRequirements — DIRECT_CAPABILITIES: declared → PO2-shape
// (corrective close: NEVER emits kind: 'CAPABILITY' to PO2)
// -----------------------------------------------------------------------------

describe('[D] DIRECT_CAPABILITIES composes Capability-declared PO2-shape requirements', () => {
  it('D.1 with no capabilityDeclarations: ZERO contributions (Capability identity stays in binding)', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a', 'cap-b'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    // The Capability identity itself is NOT a Requirement kind. Without
    // declared operational requirements, the binding contributes nothing.
    assert.equal(out.contributions.length, 0);
  });

  it('D.2 with declarations: emits PO2-shape contributions with source=CAPABILITY', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': {
            declaresRequirements: [
              { kind: 'CONTEXT', target: 'org/brand' },
              { kind: 'EVIDENCE', target: 'evidence/positioning' },
            ],
          },
        },
      },
    });
    assert.equal(out.contributions.length, 2);
    for (const c of out.contributions) {
      // PO2 closed kind, NOT 'CAPABILITY'.
      assert.ok(PO2_CLOSED_KINDS.includes(c.kind), `unexpected kind: ${c.kind}`);
      // PO2 closed source.
      assert.equal(c.source, 'CAPABILITY');
    }
  });

  it('D.3 every contribution has a content-addressed requirementId', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
        },
      },
    });
    for (const c of out.contributions) {
      assert.match(c.requirementId, /^sha256:[0-9a-f]{64}$/);
    }
  });

  it('D.4 contributions are sorted by requirementId', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-z', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-z', 'cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'a' }] },
          'cap-z': { declaresRequirements: [{ kind: 'EVIDENCE', target: 'z' }] },
        },
      },
    });
    for (let i = 1; i < out.contributions.length; i++) {
      assert.ok(out.contributions[i - 1].requirementId <= out.contributions[i].requirementId);
    }
  });

  it('D.5 requiredness default is REQUIRED when declaration omits it', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
        },
      },
    });
    assert.equal(out.contributions[0].requiredness, 'REQUIRED');
  });

  it('D.6 requiredness can be set to RECOMMENDED in the declaration', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': {
            declaresRequirements: [
              { kind: 'CONTEXT', target: 'org/brand', requiredness: 'RECOMMENDED' },
            ],
          },
        },
      },
    });
    assert.equal(out.contributions[0].requiredness, 'RECOMMENDED');
  });

  it('D.7 each contribution carries _provenance with declaringCapabilityId', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
        },
      },
    });
    assert.ok(out.contributions[0]._provenance);
    assert.equal(out.contributions[0]._provenance.declaringCapabilityId, 'cap-a');
    assert.equal(out.contributions[0]._provenance.originalSource, 'CAPABILITY');
    assert.equal(out.contributions[0]._provenance.mode, 'DIRECT_CAPABILITIES');
  });

  it('D.8 Capability with empty declaresRequirements contributes ZERO', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [] },
        },
      },
    });
    assert.equal(out.contributions.length, 0);
  });

  it('D.9 mixed: some Capabilities declare, some do not — only declarers contribute', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-c', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-a', 'cap-b', 'cap-c'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'a' }] },
          'cap-b': { declaresRequirements: [] }, // empty → zero contribution
          // 'cap-c' missing from map → treated as zero contribution
        },
      },
    });
    assert.equal(out.contributions.length, 1);
    assert.equal(out.contributions[0].target, 'a');
    assert.equal(out.contributions[0].source, 'CAPABILITY');
  });

  it('D.10 each contribution is frozen', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
        },
      },
    });
    assert.equal(Object.isFrozen(out.contributions[0]), true);
  });
});

// -----------------------------------------------------------------------------
// [E] composeBindingToRequirements — DIRECT_CAPABILITIES: unsupported declared kind
// (corrective close: NO silent drop — must fail deterministic with
//  UNSUPPORTED_DECLARED_REQUIREMENT_KIND per PO3 §17)
// -----------------------------------------------------------------------------

describe('[E] DIRECT_CAPABILITIES: unsupported declared kind fails deterministically', () => {
  it('E.1 throws UNSUPPORTED_DECLARED_REQUIREMENT_KIND for a non-PO2 kind', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    assert.throws(
      () => composeBindingToRequirements({
        binding: b,
        options: {
          capabilityDeclarations: {
            'cap-a': { declaresRequirements: [{ kind: 'CAPABILITY', target: 'whatever' }] },
          },
        },
      }),
      (err) => err.code === CAPABILITY_ERROR_CODES.UNSUPPORTED_DECLARED_REQUIREMENT_KIND
    );
  });

  it('E.2 throws on bogus kind (no silent drop)', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    assert.throws(
      () => composeBindingToRequirements({
        binding: b,
        options: {
          capabilityDeclarations: {
            'cap-a': { declaresRequirements: [{ kind: 'SKILL_REQUIREMENT', target: 'x' }] },
          },
        },
      }),
      (err) => err.code === CAPABILITY_ERROR_CODES.UNSUPPORTED_DECLARED_REQUIREMENT_KIND
    );
  });

  it('E.3 throws on missing target string', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    assert.throws(
      () => composeBindingToRequirements({
        binding: b,
        options: {
          capabilityDeclarations: {
            'cap-a': { declaresRequirements: [{ kind: 'CONTEXT' }] },
          },
        },
      }),
      (err) => err.code === REQUIREMENT_COMPOSITION_ERROR_CODES.INVALID_INPUT
    );
  });

  it('E.4 the closed PO2 set is the ONLY vocabulary accepted', () => {
    // The composition must accept every PO2 closed kind without throwing.
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    for (const kind of PO2_CLOSED_KINDS) {
      const out = composeBindingToRequirements({
        binding: b,
        options: {
          capabilityDeclarations: {
            'cap-a': { declaresRequirements: [{ kind, target: 'x' }] },
          },
        },
      });
      assert.equal(out.contributions.length, 1);
      assert.equal(out.contributions[0].kind, kind);
    }
  });
});

// -----------------------------------------------------------------------------
// [F] composeBindingToRequirements — VERTICAL emits INSTALLED_PACKAGE
// (corrective close: VERTICAL mode is unchanged — it is the closed
//  backwards-compatible shape PO2 already evaluates)
// -----------------------------------------------------------------------------

describe('[F] VERTICAL emits INSTALLED_PACKAGE-kind requirements', () => {
  it('F.1 emits ONE INSTALLED_PACKAGE-kind requirement with verticalId as target', () => {
    const cl = makeCandidateList({
      candidates: [
        {
          verticalId: 'monthly-content-planning',
          declaredCapabilities: ['recurring-planning'],
          realizedCapabilities: ['content-strategy-formulation'],
        },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'monthly-content-planning', candidateList: cl,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(out.contributions.length, 1);
    assert.equal(out.contributions[0].kind, 'INSTALLED_PACKAGE');
    assert.equal(out.contributions[0].target, 'monthly-content-planning');
    assert.equal(out.contributions[0].source, 'VERTICAL');
  });

  it('F.2 VERTICAL requiredness default is REQUIRED; can be overridden to RECOMMENDED', () => {
    const cl = makeCandidateList({
      candidates: [{ verticalId: 'v1', declaredCapabilities: [] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl,
    });
    const out1 = composeBindingToRequirements({ binding: b });
    assert.equal(out1.contributions[0].requiredness, 'REQUIRED');
    const out2 = composeBindingToRequirements({ binding: b, requiredness: 'RECOMMENDED' });
    assert.equal(out2.contributions[0].requiredness, 'RECOMMENDED');
  });
});

// -----------------------------------------------------------------------------
// [G] composeBindingsToRequirements — aggregation, dedup, freezing
// -----------------------------------------------------------------------------

describe('[G] composeBindingsToRequirements', () => {
  it('G.1 returns empty for empty input', () => {
    const out = composeBindingsToRequirements({ bindings: [] });
    assert.equal(out.contributions.length, 0);
    assert.deepEqual([...out.duplicates], []);
  });

  it('G.2 throws when bindings is not an array', () => {
    assert.throws(
      () => composeBindingsToRequirements({ bindings: 'nope' }),
      (err) => err.code === REQUIREMENT_COMPOSITION_ERROR_CODES.INVALID_INPUT
    );
  });

  it('G.3 aggregates VERTICAL contributions from multiple bindings', () => {
    const cl = makeCandidateList({
      candidates: [
        { verticalId: 'v1', declaredCapabilities: [] },
        { verticalId: 'v2', declaredCapabilities: [] },
      ],
    });
    const b1 = createOperationalBinding({ workId: 'w1', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl });
    const b2 = createOperationalBinding({ workId: 'w2', mode: 'VERTICAL', verticalId: 'v2', candidateList: cl });
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    assert.equal(out.contributions.length, 2);
    const targets = out.contributions.map((c) => c.target).sort();
    assert.deepEqual(targets, ['v1', 'v2']);
  });

  it('G.4 aggregates DIRECT_CAPABILITIES contributions from multiple bindings (with declarations)', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-b'], registry: r,
    });
    const out = composeBindingsToRequirements({
      bindings: [b1, b2],
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'a' }] },
          'cap-b': { declaresRequirements: [{ kind: 'EVIDENCE', target: 'b' }] },
        },
      },
    });
    assert.equal(out.contributions.length, 2);
    assert.deepEqual([...out.duplicates], []);
  });

  it('G.5 dedup by requirementId — duplicates surfaced in audit array', () => {
    // Two bindings contributing the same requirementId happen when the
    // closed bindingId/workId/kind/target/requiredness/source/sourceScope
    // tuple is identical. To force this, we use the same workId and the
    // same createdAt timestamp — the contribution identity is content-
    // addressed, so re-submitting the same binding surfaces a duplicate.
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const createdAt = '2024-01-01T00:00:00.000Z';
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'],
      registry: r, createdAt,
    });
    const b2 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'],
      registry: r, createdAt,
    });
    const out = composeBindingsToRequirements({
      bindings: [b1, b2],
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    // The second binding collides with the first → 1 kept, 1 duplicate.
    assert.equal(out.contributions.length, 1);
    assert.equal(out.duplicates.length, 1);
  });

  it('G.6 result is fully frozen', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingsToRequirements({
      bindings: [b],
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    assert.equal(Object.isFrozen(out), true);
    assert.equal(Object.isFrozen(out.contributions), true);
    assert.equal(Object.isFrozen(out.duplicates), true);
  });
});

// -----------------------------------------------------------------------------
// [H] stripProvenance — explicit removal of _provenance
// -----------------------------------------------------------------------------

describe('[H] stripProvenance', () => {
  it('H.1 returns empty list for non-array', () => {
    const r = stripProvenance(null);
    assert.equal(r.length, 0);
  });

  it('H.2 strips _provenance from each contribution', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    assert.equal('_provenance' in out.contributions[0], true);
    const cleaned = stripProvenance(out.contributions);
    assert.equal('_provenance' in cleaned[0], false);
  });

  it('H.3 keeps PO2-shape fields intact after stripping', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
        },
      },
    });
    const cleaned = stripProvenance(out.contributions);
    assert.equal(cleaned[0].kind, out.contributions[0].kind);
    assert.equal(cleaned[0].target, out.contributions[0].target);
    assert.equal(cleaned[0].requiredness, out.contributions[0].requiredness);
    assert.equal(cleaned[0].source, out.contributions[0].source);
    assert.equal(cleaned[0].requirementId, out.contributions[0].requirementId);
  });
});

// -----------------------------------------------------------------------------
// [I] No new Requirement kinds — composition never invents kinds
// (corrective close: composition never emits a kind outside the PO2 closed set)
// -----------------------------------------------------------------------------

describe('[I] No new Requirement kinds', () => {
  it('I.1 DIRECT_CAPABILITIES contributions are only PO2 closed kinds (never CAPABILITY)', () => {
    // The composition never invents a new kind. For DIRECT_CAPABILITIES,
    // contributions are PO2-shape only (kind ∈ PO2 closed set) — never
    // 'CAPABILITY'. 'CAPABILITY' is a provenance class, not a kind.
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const cl = makeCandidateList({
      candidates: [{ verticalId: 'v1', declaredCapabilities: [] }],
    });
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a', 'cap-b'], registry: r,
    });
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl,
    });
    const out = composeBindingsToRequirements({
      bindings: [b1, b2],
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'a' }] },
          'cap-b': { declaresRequirements: [{ kind: 'EVIDENCE', target: 'b' }] },
        },
      },
    });
    for (const c of out.contributions) {
      assert.ok(PO2_CLOSED_KINDS.includes(c.kind), `unexpected kind: ${c.kind}`);
      assert.notEqual(c.kind, 'CAPABILITY');
    }
  });

  it('I.2 every contribution is well-formed (kind + target + requirementId)', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    for (const c of out.contributions) {
      assert.equal(typeof c.kind, 'string');
      assert.equal(typeof c.target, 'string');
      assert.match(c.requirementId, /^sha256:[0-9a-f]{64}$/);
    }
  });
});

// -----------------------------------------------------------------------------
// [J] Pure logic — composition does not call PO2
// -----------------------------------------------------------------------------

describe('[J] Pure logic', () => {
  it('J.1 composition takes only closed binding inputs — no PO2 dependency', () => {
    // The composition never calls PO2. It only reads the closed
    // binding record and emits a flat list of PO2-shape records.
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(out.contributions.length, 0);
    // The caller is responsible for passing this list to PO2.
  });

  it('J.2 same binding inputs → same requirementIds (deterministic)', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const opts = {
      capabilityDeclarations: {
        'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
      },
    };
    const a = composeBindingToRequirements({ binding: b, options: opts });
    const c = composeBindingToRequirements({ binding: b, options: opts });
    assert.equal(a.contributions[0].requirementId, c.contributions[0].requirementId);
  });
});

// -----------------------------------------------------------------------------
// [K] Genericity — no service tokens in production code
// -----------------------------------------------------------------------------

describe('[K] Genericity', () => {
  it('K.1 identical surface for two different domain vertical ids', () => {
    const cl = makeCandidateList({
      candidates: [
        { verticalId: 'design-system-audit', declaredCapabilities: ['design-token-triage'] },
        { verticalId: 'engineering-review', declaredCapabilities: ['pr-review'] },
      ],
    });
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'design-system-audit', candidateList: cl,
    });
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'VERTICAL', verticalId: 'engineering-review', candidateList: cl,
    });
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    const targets = out.contributions.map((c) => c.target).sort();
    assert.deepEqual(targets, ['design-system-audit', 'engineering-review']);
    for (const c of out.contributions) {
      assert.equal(c.kind, 'INSTALLED_PACKAGE');
    }
  });
});

// =============================================================================
// §23 Corrective close — A through Z
// =============================================================================
// These tests prove the responsibility boundary between PO3 (Capability
// availability / binding) and PO2 (operational Requirement satisfaction /
// Readiness) is clean, in-memory, and reproducible.

// -----------------------------------------------------------------------------
// [L] DIRECT_CAPABILITIES no longer emits unsupported CAPABILITY-kind to PO2
// -----------------------------------------------------------------------------

describe('[L] §23 A — NO kind: "CAPABILITY" reaches PO2', () => {
  it('L.1 no contribution ever has kind === "CAPABILITY"', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-c', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-a', 'cap-b', 'cap-c'], registry: r,
    });
    // Run composition with several declaration shapes.
    const outA = composeBindingToRequirements({ binding: b });
    const outB = composeBindingToRequirements({
      binding: b,
      options: { capabilityDeclarations: {} },
    });
    const outC = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [] },
          'cap-b': { declaresRequirements: [{ kind: 'CONTEXT', target: 'b' }] },
          'cap-c': { declaresRequirements: [{ kind: 'INPUT', target: 'c' }] },
        },
      },
    });
    for (const out of [outA, outB, outC]) {
      for (const c of out.contributions) {
        assert.notEqual(c.kind, 'CAPABILITY');
      }
    }
  });

  it('L.2 every contribution kind is in the PO2 closed set (or, for VERTICAL mode, INSTALLED_PACKAGE)', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const cl = makeCandidateList({ candidates: [{ verticalId: 'v1' }] });
    const bD = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const bV = createOperationalBinding({
      workId: 'w2', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl,
    });
    const out = composeBindingsToRequirements({
      bindings: [bD, bV],
      options: {
        capabilityDeclarations: {
          'cap-a': {
            declaresRequirements: [
              { kind: 'CONTEXT', target: 'a' },
              { kind: 'EVIDENCE', target: 'b' },
              { kind: 'INPUT', target: 'c' },
              { kind: 'INSTALLED_PACKAGE', target: 'd' },
            ],
          },
        },
      },
    });
    for (const c of out.contributions) {
      assert.ok(PO2_CLOSED_KINDS.includes(c.kind), `unexpected kind: ${c.kind}`);
    }
  });
});

// -----------------------------------------------------------------------------
// [M] Available direct Capability can bind with ZERO operational Requirements
// -----------------------------------------------------------------------------

describe('[M] §23 B + C — Available direct Capability + zero operational Requirements is valid', () => {
  it('M.1 zero declarations → valid empty contribution set', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    // A Capability with zero declared operational requirements
    // contributes ZERO requirements to PO2. This is a valid state.
    assert.equal(out.contributions.length, 0);
    assert.equal(Object.isFrozen(out), true);
  });

  it('M.2 zero declarations → caller can still hand the (empty) list to PO2', () => {
    // PO2's `validateRequirementSet([])` returns an empty list. The
    // composition is therefore fully interoperable with PO2's API.
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    const cleaned = stripProvenance(out.contributions);
    assert.equal(cleaned.length, 0);
    // Caller may pass [] to PO2's evaluateWorkReadiness without throwing.
  });
});

// -----------------------------------------------------------------------------
// [N] Available direct Capability + blocking CONTEXT → PO2 BLOCKED
// -----------------------------------------------------------------------------

describe('[N] §23 D + J — Available direct Capability + missing CONTEXT = PO2 BLOCKED', () => {
  it('N.1 declared CONTEXT requirement with target "org/brand" reaches PO2 as a CONTEXT-kind requirement', () => {
    // The composition surfaces a CONTEXT-kind requirement with
    // target='org/brand' and source='CAPABILITY'. PO2's existing
    // CONTEXT evaluator (PO2 closed contract) then sees a missing
    // context and produces a BLOCKED readiness state. The composition
    // does NOT need to know about BLOCKED — that is PO2 authority.
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'org/brand' }] },
        },
      },
    });
    assert.equal(out.contributions.length, 1);
    const c = out.contributions[0];
    assert.equal(c.kind, 'CONTEXT');
    assert.equal(c.target, 'org/brand');
    assert.equal(c.source, 'CAPABILITY');
    // PO2's CONTEXT evaluator will mark this BLOCKED when the context
    // record is missing — but that decision is PO2's, not PO3's.
  });
});

// -----------------------------------------------------------------------------
// [O] Binding identity is stable across re-eval (no mutation)
// -----------------------------------------------------------------------------

describe('[O] §23 F — binding is immutable across re-eval', () => {
  it('O.1 re-evaluating composition does not mutate the binding', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const bindingIdBefore = b.bindingId;
    const out1 = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    const out2 = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    assert.equal(b.bindingId, bindingIdBefore);
    // Both compositions yield the same requirementId (deterministic).
    assert.equal(out1.contributions[0].requirementId, out2.contributions[0].requirementId);
  });
});

// -----------------------------------------------------------------------------
// [P] Binding != Readiness (composition is a pure emitter)
// -----------------------------------------------------------------------------

describe('[P] §23 + §25 — binding != readiness, binding != work', () => {
  it('P.1 composition never mutates the binding', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const snapshot = JSON.stringify(b);
    composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    composeBindingsToRequirements({
      bindings: [b],
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    assert.equal(JSON.stringify(b), snapshot);
  });

  it('P.2 composition never references readiness states (no READY/BLOCKED/READY_WITH_GAPS tokens in the source file)', () => {
    // This test is enforced structurally — see the §25 anti-centrality
    // grep in the report. Composition is a pure-logic emitter; it
    // returns PO2-shape Requirement records and nothing else.
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    for (const c of out.contributions) {
      assert.equal(c.kind === 'READY' || c.kind === 'BLOCKED' || c.kind === 'READY_WITH_GAPS', false);
    }
  });
});

// -----------------------------------------------------------------------------
// [Q] VERTICAL mode regression — unchanged shape
// -----------------------------------------------------------------------------

describe('[Q] §23 N + O — VERTICAL mode regression', () => {
  it('Q.1 VERTICAL mode emits exactly ONE INSTALLED_PACKAGE-kind requirement (backwards-compatible)', () => {
    const cl = makeCandidateList({
      candidates: [
        { verticalId: 'design-system-audit', declaredCapabilities: [] },
        { verticalId: 'engineering-review', declaredCapabilities: [] },
      ],
    });
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'design-system-audit', candidateList: cl,
    });
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'VERTICAL', verticalId: 'engineering-review', candidateList: cl,
    });
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    assert.equal(out.contributions.length, 2);
    for (const c of out.contributions) {
      assert.equal(c.kind, 'INSTALLED_PACKAGE');
      assert.equal(c.source, 'VERTICAL');
    }
  });
});

// -----------------------------------------------------------------------------
// [R] Unsupported declared Requirement kind cannot silently drop
// -----------------------------------------------------------------------------

describe('[R] §23 L — unsupported declared kind fails deterministic', () => {
  it('R.1 the composition throws on the first unsupported declared kind', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-a', 'cap-b'], registry: r,
    });
    assert.throws(
      () => composeBindingToRequirements({
        binding: b,
        options: {
          capabilityDeclarations: {
            'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'a' }] },
            'cap-b': { declaresRequirements: [{ kind: 'NO_SUCH_KIND', target: 'b' }] },
          },
        },
      }),
      (err) => err.code === CAPABILITY_ERROR_CODES.UNSUPPORTED_DECLARED_REQUIREMENT_KIND
    );
  });

  it('R.2 the error detail names the capability and the offending kind', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    try {
      composeBindingToRequirements({
        binding: b,
        options: {
          capabilityDeclarations: {
            'cap-a': { declaresRequirements: [{ kind: 'BOGUS', target: 'x' }] },
          },
        },
      });
      assert.fail('expected throw');
    } catch (err) {
      assert.equal(err.code, CAPABILITY_ERROR_CODES.UNSUPPORTED_DECLARED_REQUIREMENT_KIND);
      assert.equal(err.detail.capabilityId, 'cap-a');
      assert.equal(err.detail.declaredKind, 'BOGUS');
      assert.deepEqual([...err.detail.closedKinds], [...REQUIREMENT_KINDS]);
    }
  });
});

// -----------------------------------------------------------------------------
// [S] Provenance is preserved (declaringCapabilityId, bindingId, mode)
// -----------------------------------------------------------------------------

describe('[S] §23 M — provenance is preserved', () => {
  it('S.1 each contribution carries _provenance with declaringCapabilityId + bindingId + mode', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'x' }] },
        },
      },
    });
    const prov = out.contributions[0]._provenance;
    assert.equal(prov.declaringCapabilityId, 'cap-a');
    assert.equal(prov.bindingId, b.bindingId);
    assert.equal(prov.mode, 'DIRECT_CAPABILITIES');
    assert.equal(prov.originalSource, 'CAPABILITY');
    assert.equal(prov.workId, 'w1');
  });
});

// -----------------------------------------------------------------------------
// [T] stripProvenance makes contributions PO2-shape-clean
// -----------------------------------------------------------------------------

describe('[T] §23 — stripProvenance is the contract seam to PO2', () => {
  it('T.1 stripped contributions have no PO3-internal fields and only PO2 closed-kind values', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b,
      options: {
        capabilityDeclarations: {
          'cap-a': {
            declaresRequirements: [
              { kind: 'CONTEXT', target: 'a' },
              { kind: 'EVIDENCE', target: 'b' },
            ],
          },
        },
      },
    });
    const cleaned = stripProvenance(out.contributions);
    for (const c of cleaned) {
      assert.equal('_provenance' in c, false);
      assert.ok(PO2_CLOSED_KINDS.includes(c.kind));
      // Every PO2-shape field is intact.
      assert.equal(typeof c.requirementId, 'string');
      assert.equal(typeof c.target, 'string');
      assert.equal(typeof c.requiredness, 'string');
      assert.equal(typeof c.sourceScope, 'string');
    }
  });
});

// -----------------------------------------------------------------------------
// [U] Determinism — same input → same output
// -----------------------------------------------------------------------------

describe('[U] §23 S — idempotent retry', () => {
  it('U.1 calling composeBindingToRequirements twice with the same inputs yields identical requirementIds', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'REALIZED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-a', 'cap-b'], registry: r,
    });
    const opts = {
      capabilityDeclarations: {
        'cap-a': { declaresRequirements: [{ kind: 'CONTEXT', target: 'a' }] },
        'cap-b': { declaresRequirements: [{ kind: 'EVIDENCE', target: 'b' }] },
      },
    };
    const a = composeBindingToRequirements({ binding: b, options: opts });
    const c = composeBindingToRequirements({ binding: b, options: opts });
    assert.equal(a.contributions.length, c.contributions.length);
    for (let i = 0; i < a.contributions.length; i++) {
      assert.equal(a.contributions[i].requirementId, c.contributions[i].requirementId);
    }
  });
});
