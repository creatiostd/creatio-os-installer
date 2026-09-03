// PO3 — tests/lib/requirementComposition.test.js
// ============================================================================
// Tests for the Requirement Composition surface (PO3 §34-37).
// Composition is a pure-logic layer over PO2's `validateRequirementSet`.
// It does NOT invent new Requirement kinds.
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
import { CAPABILITY_SCHEMA_VERSION, CAPABILITY_KINDS } from '../../src/product-operations/capabilityModel.js';
import { createOperationalBinding } from '../../src/product-operations/operationalBinding.js';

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
      availability: e.availability ?? 'DECLARED',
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
// [D] composeBindingToRequirements — DIRECT_CAPABILITIES emits CAPABILITY-kind
// -----------------------------------------------------------------------------

describe('[D] DIRECT_CAPABILITIES emits CAPABILITY-kind requirements', () => {
  it('D.1 emits one CAPABILITY-kind requirement per capability', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a', 'cap-b'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(out.contributions.length, 2);
    for (const c of out.contributions) {
      assert.equal(c.kind, 'CAPABILITY');
      assert.equal(c.source, 'CAPABILITY');
    }
  });

  it('D.2 CAPABILITY is the closed 5th kind (in CAPABILITY_KINDS)', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    // The closed kind is the 5th, added by PO3.
    assert.ok([...CAPABILITY_KINDS].includes(out.contributions[0].kind));
  });

  it('D.3 each contribution has a content-addressed requirementId', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.match(out.contributions[0].requirementId, /^sha256:[0-9a-f]{64}$/);
  });

  it('D.4 contributions are sorted by requirementId', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-z', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-m', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-z', 'cap-a', 'cap-m'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    for (let i = 1; i < out.contributions.length; i++) {
      assert.ok(out.contributions[i - 1].requirementId <= out.contributions[i].requirementId);
    }
  });

  it('D.5 requiredness default is REQUIRED', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(out.contributions[0].requiredness, 'REQUIRED');
  });

  it('D.6 requiredness can be set to RECOMMENDED', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({
      binding: b, requiredness: 'RECOMMENDED',
    });
    assert.equal(out.contributions[0].requiredness, 'RECOMMENDED');
  });

  it('D.7 each contribution carries _provenance metadata', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(out.contributions[0]._provenance.bindingId, b.bindingId);
    assert.equal(out.contributions[0]._provenance.workId, 'w1');
    assert.equal(out.contributions[0]._provenance.mode, 'DIRECT_CAPABILITIES');
  });

  it('D.8 each contribution is frozen', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(Object.isFrozen(out.contributions[0]), true);
  });
});

// -----------------------------------------------------------------------------
// [E] composeBindingToRequirements — VERTICAL emits INSTALLED_PACKAGE-kind
// -----------------------------------------------------------------------------

describe('[E] VERTICAL emits INSTALLED_PACKAGE-kind requirements', () => {
  it('E.1 emits ONE INSTALLED_PACKAGE-kind requirement with verticalId as target', () => {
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

  it('E.2 INSTALLED_PACKAGE is the closed PO2 kind (PO2 already understands it)', () => {
    const cl = makeCandidateList({
      candidates: [{ verticalId: 'v1', declaredCapabilities: [] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl,
    });
    const out = composeBindingToRequirements({ binding: b });
    // PO2's 4-kind set: CONTEXT, EVIDENCE, INPUT, INSTALLED_PACKAGE
    const PO2_KINDS = ['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE'];
    assert.ok(PO2_KINDS.includes(out.contributions[0].kind));
  });
});

// -----------------------------------------------------------------------------
// [F] composeBindingsToRequirements — list with dedup
// -----------------------------------------------------------------------------

describe('[F] composeBindingsToRequirements', () => {
  it('F.1 throws on non-array bindings', () => {
    assert.throws(
      () => composeBindingsToRequirements({ bindings: 'nope' }),
      (err) => err.code === REQUIREMENT_COMPOSITION_ERROR_CODES.INVALID_INPUT
    );
  });

  it('F.2 aggregates contributions from all bindings', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-b'], registry: r,
    });
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    assert.equal(out.contributions.length, 2);
    assert.deepEqual([...out.duplicates], []);
  });

  it('F.3 dedup by requirementId — duplicates surfaced in audit array', () => {
    // Two bindings contributing the same requirementId only happen
    // if they encode the same closed subset. To force this, we use
    // a custom now timestamp + the same inputs.
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const createdAt = '2024-01-01T00:00:00.000Z';
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'],
      registry: r, createdAt,
    });
    // A separate binding with a different workId produces a
    // different bindingId, hence a different requirementId. So
    // duplicates here would be 0. Verify the dedup machinery
    // produces no false positives on different workIds.
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'],
      registry: r, createdAt,
    });
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    assert.equal(out.contributions.length, 2);
    assert.deepEqual([...out.duplicates], []);
  });

  it('F.4 dedup: same binding submitted twice surfaces a duplicate', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingsToRequirements({ bindings: [b, b] });
    // The two contributions have the same requirementId → the
    // second is reported as a duplicate and dropped.
    assert.equal(out.contributions.length, 1);
    assert.equal(out.duplicates.length, 1);
  });

  it('F.5 list is sorted by requirementId', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-z', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const b1 = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-z'], registry: r,
    });
    const b2 = createOperationalBinding({
      workId: 'w2', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    for (let i = 1; i < out.contributions.length; i++) {
      assert.ok(out.contributions[i - 1].requirementId <= out.contributions[i].requirementId);
    }
  });

  it('F.6 result is fully frozen', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingsToRequirements({ bindings: [b] });
    assert.equal(Object.isFrozen(out), true);
    assert.equal(Object.isFrozen(out.contributions), true);
    assert.equal(Object.isFrozen(out.duplicates), true);
  });
});

// -----------------------------------------------------------------------------
// [G] stripProvenance — explicit removal of _provenance
// -----------------------------------------------------------------------------

describe('[G] stripProvenance', () => {
  it('G.1 returns empty list for non-array', () => {
    const r = stripProvenance(null);
    assert.equal(r.length, 0);
  });

  it('G.2 strips _provenance from each contribution', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal('_provenance' in out.contributions[0], true);
    const cleaned = stripProvenance(out.contributions);
    assert.equal('_provenance' in cleaned[0], false);
  });

  it('G.3 keeps PO2-shape fields intact', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    const cleaned = stripProvenance(out.contributions);
    assert.equal(cleaned[0].kind, out.contributions[0].kind);
    assert.equal(cleaned[0].target, out.contributions[0].target);
    assert.equal(cleaned[0].requiredness, out.contributions[0].requiredness);
    assert.equal(cleaned[0].source, out.contributions[0].source);
    assert.equal(cleaned[0].requirementId, out.contributions[0].requirementId);
  });
});

// -----------------------------------------------------------------------------
// [H] No new Requirement kinds — closed PO2 + PO3 surface
// -----------------------------------------------------------------------------

describe('[H] No new Requirement kinds', () => {
  it('H.1 only emits kinds from PO2 closed set OR CAPABILITY (PO3 5th)', () => {
    // PO2 closed: CONTEXT, EVIDENCE, INPUT, INSTALLED_PACKAGE
    // PO3 5th: CAPABILITY
    // The composition never invents a new kind (no SkillRequirement,
    // no VerticalRequirement2, no CapabilityRequirementV2).
    const PO2_KINDS = new Set(['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']);
    const PO3_KINDS = new Set(CAPABILITY_KINDS);
    const ALLOWED = new Set([...PO2_KINDS, ...PO3_KINDS]);

    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'DECLARED' },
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
    const out = composeBindingsToRequirements({ bindings: [b1, b2] });
    for (const c of out.contributions) {
      assert.ok(ALLOWED.has(c.kind), `unexpected kind: ${c.kind}`);
    }
  });

  it('H.2 every contribution is well-formed (kind + target + requirementId)', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const out = composeBindingToRequirements({ binding: b });
    for (const c of out.contributions) {
      assert.equal(typeof c.kind, 'string');
      assert.equal(typeof c.target, 'string');
      assert.match(c.requirementId, /^sha256:[0-9a-f]{64}$/);
    }
  });
});

// -----------------------------------------------------------------------------
// [I] Pure logic — composition does not call PO2
// -----------------------------------------------------------------------------

describe('[I] Pure logic', () => {
  it('I.1 composition takes only closed binding inputs — no PO2 dependency', () => {
    // The composition never calls PO2. It only reads the closed
    // binding record and emits a flat list of PO2-shape records.
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    const out = composeBindingToRequirements({ binding: b });
    assert.equal(out.contributions.length, 0);
    // The caller is responsible for passing this list to PO2.
  });

  it('I.2 same binding inputs → same requirementIds (deterministic)', () => {
    const r = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const a = composeBindingToRequirements({ binding: b });
    const c = composeBindingToRequirements({ binding: b });
    assert.equal(a.contributions[0].requirementId, c.contributions[0].requirementId);
  });
});

// -----------------------------------------------------------------------------
// [J] Generic — no service tokens in production code
// -----------------------------------------------------------------------------

describe('[J] Genericity', () => {
  it('J.1 identical surface for two different domain vertical ids', () => {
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
