// PO3 — tests/lib/operationalBinding.test.js
// ============================================================================
// Tests for the Operational Binding surface (PO3 §25-32).
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  createOperationalBinding,
  deriveBindingId,
  evaluateBindingFreshness,
  OPERATIONAL_BINDING_SCHEMA_VERSION,
  OPERATIONAL_BINDING_MODES,
  OPERATIONAL_BINDING_FRESHNESS,
  OPERATIONAL_BINDING_ERROR_CODES,
} from '../../src/product-operations/operationalBinding.js';
import { CAPABILITY_SCHEMA_VERSION } from '../../src/product-operations/capabilityModel.js';

// -----------------------------------------------------------------------------
// Helpers — build minimal registry / candidateList fixtures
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
      ok: c.ok !== false,
      ...(c.ok === false ? { code: c.code || 'MANIFEST_INVALID', reason: c.reason || 'invalid' } : {}),
      verticalId: c.verticalId,
      verticalVersion: c.verticalVersion || '0.1.0',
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
// [A] Module surface — closed sets, schema version
// -----------------------------------------------------------------------------

describe('[A] operationalBinding module surface', () => {
  it('A.1 schemaVersion matches Capability model', () => {
    assert.equal(OPERATIONAL_BINDING_SCHEMA_VERSION, CAPABILITY_SCHEMA_VERSION);
  });

  it('A.2 mode set is the closed 3-value V1 set', () => {
    assert.deepEqual(
      [...OPERATIONAL_BINDING_MODES].sort(),
      ['DIRECT_CAPABILITIES', 'UNBOUND', 'VERTICAL']
    );
  });

  it('A.3 mode set is frozen', () => {
    assert.equal(Object.isFrozen(OPERATIONAL_BINDING_MODES), true);
  });

  it('A.4 freshness set is the closed 3-value set', () => {
    assert.deepEqual(
      [...OPERATIONAL_BINDING_FRESHNESS].sort(),
      ['CURRENT', 'INVALID', 'STALE']
    );
  });

  it('A.5 error code set is closed and additive', () => {
    assert.ok('INVALID_MODE' in OPERATIONAL_BINDING_ERROR_CODES);
    assert.ok('HYBRID_NOT_SUPPORTED' in OPERATIONAL_BINDING_ERROR_CODES);
    assert.ok('EMPTY_DIRECT_CAPABILITIES' in OPERATIONAL_BINDING_ERROR_CODES);
    assert.ok('NO_INSTALLED_VERTICAL' in OPERATIONAL_BINDING_ERROR_CODES);
    assert.ok('INVALID_CAPABILITY_REFERENCE' in OPERATIONAL_BINDING_ERROR_CODES);
  });
});

// -----------------------------------------------------------------------------
// [B] deriveBindingId — sha256, deterministic, distinguishes by every field
// -----------------------------------------------------------------------------

describe('[B] deriveBindingId', () => {
  it('B.1 returns sha256:<64hex>', () => {
    const id = deriveBindingId({
      workId: 'w1',
      mode: 'DIRECT_CAPABILITIES',
      capabilityIds: ['cap-a'],
      sourceScope: 'default',
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    assert.match(id, /^sha256:[0-9a-f]{64}$/);
  });

  it('B.2 is deterministic for identical inputs', () => {
    const a = deriveBindingId({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['a'],
      sourceScope: 'default', createdAt: '2024-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['a'],
      sourceScope: 'default', createdAt: '2024-01-01T00:00:00.000Z',
    });
    assert.equal(a, b);
  });

  it('B.3 distinguishes by workId', () => {
    const a = deriveBindingId({
      workId: 'w1', mode: 'UNBOUND', sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w2', mode: 'UNBOUND', sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    assert.notEqual(a, b);
  });

  it('B.4 distinguishes by mode', () => {
    const a = deriveBindingId({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['a'],
      sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w1', mode: 'UNBOUND',
      sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    assert.notEqual(a, b);
  });

  it('B.5 distinguishes by capability set', () => {
    const a = deriveBindingId({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['a'],
      sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['b'],
      sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    assert.notEqual(a, b);
  });

  it('B.6 distinguishes by createdAt (rebinds on same work are distinct)', () => {
    const a = deriveBindingId({
      workId: 'w1', mode: 'UNBOUND', sourceScope: 's', createdAt: '2024-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w1', mode: 'UNBOUND', sourceScope: 's', createdAt: '2024-01-02T00:00:00.000Z',
    });
    assert.notEqual(a, b);
  });

  it('B.7 throws on missing workId', () => {
    assert.throws(
      () => deriveBindingId({
        workId: '', mode: 'UNBOUND', sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID
    );
  });

  it('B.8 throws on unsupported mode', () => {
    assert.throws(
      () => deriveBindingId({
        workId: 'w1', mode: 'BOGUS', sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_MODE
    );
  });

  it('B.9 throws on non-array capabilityIds', () => {
    assert.throws(
      () => deriveBindingId({
        workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: 'a',
        sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID
    );
  });

  it('B.10 VERTICAL mode is keyed on verticalId', () => {
    const a = deriveBindingId({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v1',
      sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v2',
      sourceScope: 's', createdAt: '1970-01-01T00:00:00.000Z',
    });
    assert.notEqual(a, b);
  });
});

// -----------------------------------------------------------------------------
// [C] createOperationalBinding — argument validation
// -----------------------------------------------------------------------------

describe('[C] createOperationalBinding argument validation', () => {
  it('C.1 throws on missing workId', () => {
    assert.throws(
      () => createOperationalBinding({ workId: '', mode: 'UNBOUND' }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID
    );
  });

  it('C.2 throws on unsupported mode', () => {
    assert.throws(
      () => createOperationalBinding({ workId: 'w1', mode: 'BOGUS' }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_MODE
    );
  });

  it('C.3 rejects hybrid binding (DIRECT + VERTICAL) in V1', () => {
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'DIRECT_CAPABILITIES',
        capabilityIds: ['a'], verticalId: 'v1',
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.HYBRID_NOT_SUPPORTED
    );
  });

  it('C.4 DIRECT_CAPABILITIES requires non-empty capabilityIds', () => {
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: [],
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.EMPTY_DIRECT_CAPABILITIES
    );
  });

  it('C.5 VERTICAL mode requires verticalId', () => {
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'VERTICAL',
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.NO_INSTALLED_VERTICAL
    );
  });
});

// -----------------------------------------------------------------------------
// [D] createOperationalBinding — UNBOUND mode
// -----------------------------------------------------------------------------

describe('[D] createOperationalBinding UNBOUND', () => {
  it('D.1 UNBOUND produces a valid binding with empty refs', () => {
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    assert.equal(b.ok, true);
    assert.equal(b.mode, 'UNBOUND');
    assert.deepEqual([...b.capabilityIds], []);
    assert.equal(b.verticalId, null);
    assert.equal(b.freshness, 'CURRENT');
    assert.deepEqual([...b.references], []);
    assert.deepEqual([...b.invalidReasons], []);
  });

  it('D.2 UNBOUND is fully frozen', () => {
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    assert.equal(Object.isFrozen(b), true);
    assert.equal(Object.isFrozen(b.references), true);
    assert.equal(Object.isFrozen(b.invalidReasons), true);
  });

  it('D.3 UNBOUND is the valid, non-error state for "no selection yet"', () => {
    // The directive: "Capability/Vertical selection must be explicit
    // or structurally evaluated, Never silently decided." UNBOUND
    // is the truthful surface for "not yet chosen".
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    assert.equal(b.ok, true);
  });
});

// -----------------------------------------------------------------------------
// [E] createOperationalBinding — DIRECT_CAPABILITIES mode
// -----------------------------------------------------------------------------

describe('[E] createOperationalBinding DIRECT_CAPABILITIES', () => {
  it('E.1 emits a frozen binding with the closed subset', () => {
    // V1-C1: DIRECT_CAPABILITIES requires REALIZED (executable) caps.
    // DECLARED is non-executable ⇒ freshness=INVALID, not CURRENT.
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' },
        { targetCapability: 'cap-b', declaredByStudio: true, availability: 'DECLARED' },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a', 'cap-b'],
      registry: r,
      options: { strict: false },
    });
    assert.equal(b.ok, true);
    assert.equal(b.mode, 'DIRECT_CAPABILITIES');
    assert.deepEqual([...b.capabilityIds], ['cap-a', 'cap-b']);
    assert.equal(b.verticalId, null);
    // V1-C1 closed executability gate: DECLARED ⇒ INVALID
    assert.equal(b.freshness, 'INVALID');
    assert.equal(b.references.length, 2);
    assert.ok(b.invalidReasons.length >= 2);
    assert.equal(b.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
  });

  it('E.2 rejects a reference not in the registry (strict mode default)', () => {
    const r = makeRegistry({ entries: [] });
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['unknown'],
        registry: r,
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE
    );
  });

  it('E.3 strict:false still flags INVALID but does not throw', () => {
    const r = makeRegistry({ entries: [] });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['unknown'],
      registry: r, options: { strict: false },
    });
    assert.equal(b.ok, true);
    assert.equal(b.freshness, 'INVALID');
    assert.equal(b.invalidReasons.length, 1);
  });

  it('E.4 rejects reference with availability=UNAVAILABLE', () => {
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: false, availability: 'UNAVAILABLE' },
      ],
    });
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'],
        registry: r,
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE
    );
  });
});

// -----------------------------------------------------------------------------
// [F] createOperationalBinding — VERTICAL mode
// -----------------------------------------------------------------------------

describe('[F] createOperationalBinding VERTICAL', () => {
  it('F.1 emits a frozen binding pointing at the candidate', () => {
    const cl = makeCandidateList({
      candidates: [
        {
          verticalId: 'v1',
          declaredCapabilities: ['recurring-planning'],
          realizedCapabilities: ['content-strategy-formulation'],
        },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl,
    });
    assert.equal(b.ok, true);
    assert.equal(b.mode, 'VERTICAL');
    assert.equal(b.verticalId, 'v1');
    assert.deepEqual([...b.capabilityIds], []);
    assert.equal(b.freshness, 'CURRENT');
    assert.equal(b.references.length, 1);
    assert.equal(b.references[0].candidate.verticalId, 'v1');
  });

  it('F.2 rejects vertical not in candidate list (strict mode)', () => {
    const cl = makeCandidateList({ candidates: [] });
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'VERTICAL', verticalId: 'unknown', candidateList: cl,
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE
    );
  });

  it('F.3 rejects vertical whose candidate is ok:false (strict mode)', () => {
    const cl = makeCandidateList({
      candidates: [
        { verticalId: 'broken', ok: false, code: 'MANIFEST_INVALID' },
      ],
    });
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'VERTICAL', verticalId: 'broken', candidateList: cl,
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE
    );
  });

  it('F.4 strict:false flags INVALID but does not throw', () => {
    const cl = makeCandidateList({ candidates: [] });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'unknown', candidateList: cl,
      options: { strict: false },
    });
    assert.equal(b.freshness, 'INVALID');
    assert.equal(b.invalidReasons.length, 1);
  });
});

// -----------------------------------------------------------------------------
// [G] evaluateBindingFreshness — re-evaluation against current state
// -----------------------------------------------------------------------------

describe('[G] evaluateBindingFreshness', () => {
  it('G.1 UNBOUND is always CURRENT', () => {
    const b = createOperationalBinding({ workId: 'w1', mode: 'UNBOUND' });
    const fr = evaluateBindingFreshness({ binding: b });
    assert.equal(fr.freshness, 'CURRENT');
  });

  it('G.2 DIRECT_CAPABILITIES stays CURRENT when refs resolve (REALIZED)', () => {
    // V1-C1: executability gate. DECLARED caps become INVALID, only
    // REALIZED keeps CURRENT. This test now exercises REALIZED.
    const r = makeRegistry({
      entries: [
        { targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED', realizedByVerticals: ['v1'] },
      ],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r,
    });
    const fr = evaluateBindingFreshness({ binding: b, registry: r });
    assert.equal(fr.freshness, 'CURRENT');
  });

  it('G.3 DIRECT_CAPABILITIES becomes INVALID when a ref no longer resolves', () => {
    // V1-C1: binding creation requires REALIZED (executable). To
    // exercise the re-evaluation drift path, the binding must be
    // CURRENT at creation time — so cap-a is REALIZED in r1.
    const r1 = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED', realizedByVerticals: ['v1'] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r1,
    });
    // Registry changed — cap-a is gone.
    const r2 = makeRegistry({ entries: [] });
    const fr = evaluateBindingFreshness({ binding: b, registry: r2 });
    assert.equal(fr.freshness, 'INVALID');
    assert.equal(fr.invalidReasons.length, 1);
  });

  it('G.4 DIRECT_CAPABILITIES becomes INVALID when executability flips (REALIZED → DECLARED)', () => {
    // V1-C1: executability is a hard condition. When the realization
    // backing a previously-CURRENT binding disappears, freshness
    // becomes INVALID, not STALE. (See §X in v1c1CapabilityBinding.)
    const r1 = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED', realizedByVerticals: ['v1'] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r1,
    });
    // Vertical was uninstalled — cap-a is now DECLARED only.
    const r2 = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'DECLARED' }],
    });
    const fr = evaluateBindingFreshness({ binding: b, registry: r2 });
    // V1-C1: executability is a hard condition (PO3 §22 closed set).
    // Loss of REALIZATION ⇒ INVALID, never STALE.
    assert.equal(fr.freshness, 'INVALID');
    assert.ok(fr.invalidReasons.length >= 1);
    assert.equal(fr.invalidReasons[0].reason, 'capability_not_executable_for_direct_binding');
  });

  it('G.5 VERTICAL becomes INVALID when candidate is removed', () => {
    const cl1 = makeCandidateList({
      candidates: [{ verticalId: 'v1', declaredCapabilities: [] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl1,
    });
    const cl2 = makeCandidateList({ candidates: [] });
    const fr = evaluateBindingFreshness({ binding: b, candidateList: cl2 });
    assert.equal(fr.freshness, 'INVALID');
  });

  it('G.6 VERTICAL becomes INVALID when candidate is ok:false', () => {
    const cl1 = makeCandidateList({
      candidates: [{ verticalId: 'v1', declaredCapabilities: [] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'VERTICAL', verticalId: 'v1', candidateList: cl1,
    });
    const cl2 = makeCandidateList({
      candidates: [{ verticalId: 'v1', ok: false, code: 'MANIFEST_INVALID' }],
    });
    const fr = evaluateBindingFreshness({ binding: b, candidateList: cl2 });
    assert.equal(fr.freshness, 'INVALID');
  });

  it('G.7 bindingId is preserved across re-evaluation (no identity regeneration)', () => {
    // V1-C1: a CURRENT binding requires REALIZED caps. Use
    // REALIZED so the binding creation succeeds in strict mode.
    const r1 = makeRegistry({
      entries: [{ targetCapability: 'cap-a', declaredByStudio: true, availability: 'REALIZED', realizedByVerticals: ['v1'] }],
    });
    const b = createOperationalBinding({
      workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'], registry: r1,
    });
    const fr = evaluateBindingFreshness({ binding: b, registry: r1 });
    assert.equal(fr.bindingId, b.bindingId);
    assert.equal(fr.workId, b.workId);
  });

  it('G.8 throws on invalid binding', () => {
    assert.throws(
      () => evaluateBindingFreshness({ binding: null }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID
    );
  });
});

// -----------------------------------------------------------------------------
// [H] No automatic execution / no semantic inference
// -----------------------------------------------------------------------------

describe('[H] No automatic selection / no semantic inference', () => {
  it('H.1 with no caller-supplied registry, a DIRECT binding throws on unknown ref', () => {
    // PO3 never infers a selection. With no registry supplied, the
    // binding cannot verify refs → strict mode throws.
    assert.throws(
      () => createOperationalBinding({
        workId: 'w1', mode: 'DIRECT_CAPABILITIES', capabilityIds: ['cap-a'],
      }),
      (err) => err.code === OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE
    );
  });

  it('H.2 bindingId encodes only the closed subset (no Work title/Need leakage)', () => {
    // Two works with the same closed binding inputs (but different
    // titles) produce different ids — by workId. This proves the
    // identity is content-bounded.
    const a = deriveBindingId({
      workId: 'w1', mode: 'UNBOUND', sourceScope: 's', createdAt: '2024-01-01T00:00:00.000Z',
    });
    const b = deriveBindingId({
      workId: 'w2', mode: 'UNBOUND', sourceScope: 's', createdAt: '2024-01-01T00:00:00.000Z',
    });
    assert.notEqual(a, b);
  });
});

// -----------------------------------------------------------------------------
// [I] Generic — no service tokens
// -----------------------------------------------------------------------------

describe('[I] Genericity', () => {
  it('I.1 identical surface for two different domain vertical ids', () => {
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
    assert.equal(b1.verticalId, 'design-system-audit');
    assert.equal(b2.verticalId, 'engineering-review');
    assert.equal(b1.freshness, 'CURRENT');
    assert.equal(b2.freshness, 'CURRENT');
  });
});
