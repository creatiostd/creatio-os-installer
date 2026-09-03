// PO3 — tests/lib/capabilityModel.test.js
// ============================================================================
// Tests for the closed Capability model contract.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  CAPABILITY_SCHEMA_VERSION,
  CAPABILITY_KINDS,
  CAPABILITY_AVAILABILITY,
  CAPABILITY_FRESHNESS,
  CAPABILITY_ERROR_CODES,
  STUDIO_CAPABILITY_FAMILY,
  STUDIO_MANIFEST_PATH,
  STUDIO_SKILL_DIR,
  deriveCapabilityId,
  validateCapability,
  validateCapabilitySet,
} from '../../src/product-operations/capabilityModel.js';

// -----------------------------------------------------------------------------
// [A] Module surface — closed sets, schema version, reserved constants
// -----------------------------------------------------------------------------

describe('[A] capabilityModel module surface', () => {
  it('A.1 schemaVersion is 1', () => {
    assert.equal(CAPABILITY_SCHEMA_VERSION, 1);
  });

  it('A.2 CAPABILITY_KINDS is the closed 4-kind set from PO0 §12.3', () => {
    assert.deepEqual([...CAPABILITY_KINDS], ['WORK', 'CAPABILITY', 'VERTICAL', 'CALLER']);
  });

  it('A.3 CAPABILITY_KINDS is frozen', () => {
    assert.equal(Object.isFrozen(CAPABILITY_KINDS), true);
  });

  it('A.4 CAPABILITY_AVAILABILITY is the closed 3-value set', () => {
    assert.deepEqual([...CAPABILITY_AVAILABILITY], ['DECLARED', 'REALIZED', 'UNAVAILABLE']);
  });

  it('A.5 CAPABILITY_FRESHNESS is the closed 3-value set', () => {
    assert.deepEqual([...CAPABILITY_FRESHNESS], ['CURRENT', 'STALE', 'INVALID']);
  });

  it('A.6 CAPABILITY_ERROR_CODES is the closed 6-code set (corrective close: +UNSUPPORTED_EXECUTABLE_AVAILABILITY, +UNSUPPORTED_DECLARED_REQUIREMENT_KIND)', () => {
    assert.deepEqual(
      Object.keys(CAPABILITY_ERROR_CODES).sort(),
      [
        'CORRUPT_SOURCE',
        'INVALID',
        'UNSUPPORTED_DECLARED_REQUIREMENT_KIND',
        'UNSUPPORTED_EXECUTABLE_AVAILABILITY',
        'UNSUPPORTED_KIND',
        'UNSUPPORTED_SCHEMA',
      ].sort()
    );
  });

  it('A.7 reserved constants are present and frozen-shape', () => {
    assert.equal(STUDIO_CAPABILITY_FAMILY, 'skills');
    assert.equal(STUDIO_MANIFEST_PATH, 'studio/MANIFEST.yaml');
    assert.equal(STUDIO_SKILL_DIR, 'studio/skills');
  });
});

// -----------------------------------------------------------------------------
// [B] Identity derivation — sha256, deterministic, distinguishes by every field
// -----------------------------------------------------------------------------

describe('[B] deriveCapabilityId', () => {
  it('B.1 returns a sha256:<64hex> string', () => {
    const id = deriveCapabilityId({
      kind: 'CAPABILITY',
      capabilityId: 'creative-direction',
      sourceScope: 'default',
    });
    assert.match(id, /^sha256:[0-9a-f]{64}$/);
  });

  it('B.2 is deterministic for identical inputs', () => {
    const a = deriveCapabilityId({ kind: 'WORK', capabilityId: 'foo', workId: 'w1', sourceScope: 's' });
    const b = deriveCapabilityId({ kind: 'WORK', capabilityId: 'foo', workId: 'w1', sourceScope: 's' });
    assert.equal(a, b);
  });

  it('B.3 distinguishes by kind', () => {
    const a = deriveCapabilityId({ kind: 'WORK', capabilityId: 'foo', workId: 'w1', sourceScope: 's' });
    const b = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo', workId: 'w1', sourceScope: 's' });
    assert.notEqual(a, b);
  });

  it('B.4 distinguishes by capabilityId', () => {
    const a = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo', sourceScope: 's' });
    const b = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'bar', sourceScope: 's' });
    assert.notEqual(a, b);
  });

  it('B.5 distinguishes by workId (WORK kind)', () => {
    const a = deriveCapabilityId({ kind: 'WORK', capabilityId: 'foo', workId: 'w1', sourceScope: 's' });
    const b = deriveCapabilityId({ kind: 'WORK', capabilityId: 'foo', workId: 'w2', sourceScope: 's' });
    assert.notEqual(a, b);
  });

  it('B.6 distinguishes by verticalId (VERTICAL kind)', () => {
    const a = deriveCapabilityId({ kind: 'VERTICAL', capabilityId: 'foo', verticalId: 'v1', sourceScope: 's' });
    const b = deriveCapabilityId({ kind: 'VERTICAL', capabilityId: 'foo', verticalId: 'v2', sourceScope: 's' });
    assert.notEqual(a, b);
  });

  it('B.7 distinguishes by sourceScope', () => {
    const a = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo', sourceScope: 's1' });
    const b = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo', sourceScope: 's2' });
    assert.notEqual(a, b);
  });

  it('B.8 CALLER kind ignores workId and verticalId (fixed scope "caller")', () => {
    const a = deriveCapabilityId({ kind: 'CALLER', capabilityId: 'foo', sourceScope: 's' });
    const b = deriveCapabilityId({ kind: 'CALLER', capabilityId: 'foo', workId: 'w1', sourceScope: 's' });
    const c = deriveCapabilityId({ kind: 'CALLER', capabilityId: 'foo', verticalId: 'v1', sourceScope: 's' });
    assert.equal(a, b);
    assert.equal(a, c);
  });

  it('B.9 throws on unsupported kind', () => {
    assert.throws(
      () => deriveCapabilityId({ kind: 'INVALID', capabilityId: 'foo', sourceScope: 's' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.UNSUPPORTED_KIND
    );
  });

  it('B.10 throws on invalid capabilityId shape (uppercase)', () => {
    assert.throws(
      () => deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'BAD', sourceScope: 's' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('B.11 throws on absolute path capabilityId', () => {
    assert.throws(
      () => deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: '/etc/passwd', sourceScope: 's' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('B.12 throws on _stage_ prefix (W18 layered gate)', () => {
    assert.throws(
      () => deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: '_stage_foo', sourceScope: 's' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('B.13 throws on _prev_ prefix (W18 layered gate)', () => {
    assert.throws(
      () => deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: '_prev_foo', sourceScope: 's' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('B.14 throws on traversal', () => {
    assert.throws(
      () => deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo/../bar', sourceScope: 's' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('B.15 default sourceScope is "default"', () => {
    const a = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo' });
    const b = deriveCapabilityId({ kind: 'CAPABILITY', capabilityId: 'foo', sourceScope: 'default' });
    assert.equal(a, b);
  });
});

// -----------------------------------------------------------------------------
// [C] validateCapability — frozen normal form, field validation
// -----------------------------------------------------------------------------

describe('[C] validateCapability', () => {
  it('C.1 returns frozen normal form', () => {
    const r = validateCapability({
      capabilityId: 'creative-direction',
      kind: 'CAPABILITY',
      sourceScope: 'default',
    });
    assert.equal(Object.isFrozen(r), true);
    assert.equal(r.targetCapability, 'creative-direction');
    assert.equal(r.kind, 'CAPABILITY');
    assert.equal(r.sourceScope, 'default');
  });

  it('C.2 rejects non-object', () => {
    assert.throws(() => validateCapability('foo'), (err) => err.code === CAPABILITY_ERROR_CODES.INVALID);
  });

  it('C.3 rejects unknown kind', () => {
    assert.throws(
      () => validateCapability({ capabilityId: 'foo', kind: 'UNKNOWN' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('C.4 rejects VERTICAL without verticalId', () => {
    assert.throws(
      () => validateCapability({ capabilityId: 'foo', kind: 'VERTICAL' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('C.5 rejects uppercase capabilityId', () => {
    assert.throws(
      () => validateCapability({ capabilityId: 'BAD', kind: 'CAPABILITY' }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('C.6 rejects description > 1024 chars', () => {
    assert.throws(
      () => validateCapability({
        capabilityId: 'foo',
        kind: 'CAPABILITY',
        description: 'x'.repeat(1025),
      }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('C.7 rejects non-string sourceScope', () => {
    assert.throws(
      () => validateCapability({ capabilityId: 'foo', kind: 'CAPABILITY', sourceScope: 42 }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('C.8 drops unknown fields', () => {
    const r = validateCapability({
      capabilityId: 'foo',
      kind: 'CAPABILITY',
      surpriseField: 'should-be-dropped',
    });
    assert.equal(r.surpriseField, undefined);
  });

  it('C.9 keeps optional description when present', () => {
    const r = validateCapability({
      capabilityId: 'foo',
      kind: 'CAPABILITY',
      description: 'a description',
    });
    assert.equal(r.description, 'a description');
  });

  it('C.10 omits description when absent', () => {
    const r = validateCapability({
      capabilityId: 'foo',
      kind: 'CAPABILITY',
    });
    assert.equal('description' in r, false);
  });

  it('C.11 rejects invalid availability', () => {
    assert.throws(
      () => validateCapability({
        capabilityId: 'foo',
        kind: 'CAPABILITY',
        availability: 'BOGUS',
      }),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('C.12 keeps valid availability', () => {
    const r = validateCapability({
      capabilityId: 'foo',
      kind: 'CAPABILITY',
      availability: 'DECLARED',
    });
    assert.equal(r.availability, 'DECLARED');
  });
});

// -----------------------------------------------------------------------------
// [D] validateCapabilitySet — sorted, throws on first invalid
// -----------------------------------------------------------------------------

describe('[D] validateCapabilitySet', () => {
  it('D.1 returns empty for empty input', () => {
    const r = validateCapabilitySet([]);
    assert.deepEqual([...r], []);
  });

  it('D.2 rejects non-array', () => {
    assert.throws(
      () => validateCapabilitySet('not an array'),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('D.3 throws on first invalid', () => {
    assert.throws(
      () => validateCapabilitySet([
        { capabilityId: 'foo', kind: 'CAPABILITY' },
        { capabilityId: 'BAR', kind: 'CAPABILITY' }, // invalid (uppercase)
        { capabilityId: 'baz', kind: 'CAPABILITY' },
      ]),
      (err) => err.code === CAPABILITY_ERROR_CODES.INVALID
    );
  });

  it('D.4 returns sorted by capabilityId (sha256 content-addressed)', () => {
    const r = validateCapabilitySet([
      { capabilityId: 'zzz', kind: 'CAPABILITY' },
      { capabilityId: 'aaa', kind: 'CAPABILITY' },
      { capabilityId: 'mmm', kind: 'CAPABILITY' },
    ]);
    // Sorted by the content-addressed capabilityId, not by
    // targetCapability. Verify monotonic order.
    for (let i = 1; i < r.length; i++) {
      assert.ok(r[i - 1].capabilityId <= r[i].capabilityId);
    }
    // And verify each id is unique.
    const seen = new Set();
    for (const x of r) {
      assert.equal(seen.has(x.capabilityId), false);
      seen.add(x.capabilityId);
    }
  });
});
