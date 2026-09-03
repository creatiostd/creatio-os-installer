// PO2 — Requirement Model tests
// ============================================================================
// Covers the closed contract surface of src/product-operations/requirementModel.js.
// Each test is named after its source contract bullet (A, B, C ...) so a
// future reviewer can map test names back to the directive / PO0 contract.
// ============================================================================

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  REQUIREMENT_SCHEMA_VERSION,
  REQUIREMENT_KINDS,
  REQUIREMENT_REQUIREDNESS,
  REQUIREMENT_SOURCES,
  REQUIREMENT_ERROR_CODES,
  VERTICAL_REQUIREMENTS_EXTENSION_KEY,
  deriveRequirementId,
  validateRequirement,
  validateRequirementSet,
  extractRequirementsFromVerticalAdapter,
} from '../../src/product-operations/requirementModel.js';

// ---------------------------------------------------------------------------
// A — Module surface (contract existence, exports)
// ---------------------------------------------------------------------------

describe('[A] Module surface (contract existence)', () => {
  test('exports the closed kind set (4)', () => {
    assert.deepEqual([...REQUIREMENT_KINDS].sort(), [
      'CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE',
    ]);
    assert.equal(REQUIREMENT_KINDS.length, 4);
  });
  test('exports the closed requiredness set (2)', () => {
    assert.deepEqual([...REQUIREMENT_REQUIREDNESS].sort(), ['RECOMMENDED', 'REQUIRED']);
    assert.equal(REQUIREMENT_REQUIREDNESS.length, 2);
  });
  test('exports the closed source set (4)', () => {
    assert.deepEqual([...REQUIREMENT_SOURCES].sort(), [
      'CALLER', 'CAPABILITY', 'VERTICAL', 'WORK',
    ]);
    assert.equal(REQUIREMENT_SOURCES.length, 4);
  });
  test('exports the closed error code set (3)', () => {
    assert.equal(Object.keys(REQUIREMENT_ERROR_CODES).length, 3);
    assert.equal(REQUIREMENT_ERROR_CODES.INVALID, 'CREATIO_OS_REQUIREMENT_INVALID');
    assert.equal(REQUIREMENT_ERROR_CODES.UNSUPPORTED_KIND, 'CREATIO_OS_UNSUPPORTED_REQUIREMENT_KIND');
    assert.equal(REQUIREMENT_ERROR_CODES.UNSUPPORTED_SCHEMA, 'CREATIO_OS_UNSUPPORTED_SCHEMA');
  });
  test('exports schema version, identity, validators, and adapter', () => {
    assert.equal(REQUIREMENT_SCHEMA_VERSION, 1);
    assert.equal(typeof deriveRequirementId, 'function');
    assert.equal(typeof validateRequirement, 'function');
    assert.equal(typeof validateRequirementSet, 'function');
    assert.equal(typeof extractRequirementsFromVerticalAdapter, 'function');
    assert.equal(typeof VERTICAL_REQUIREMENTS_EXTENSION_KEY, 'string');
    assert.equal(VERTICAL_REQUIREMENTS_EXTENSION_KEY, 'product_operations_requirements');
  });
});

// ---------------------------------------------------------------------------
// B — Identity derivation (deterministic, content-addressed)
// ---------------------------------------------------------------------------

describe('[B] Identity derivation', () => {
  test('derives a sha256:<64hex> id', () => {
    const id = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice',
      source: 'WORK', sourceScope: 'default',
    });
    assert.match(id, /^sha256:[0-9a-f]{64}$/);
  });
  test('is deterministic for the same semantic declaration', () => {
    const a = deriveRequirementId({
      kind: 'EVIDENCE', requiredness: 'RECOMMENDED', target: 'cand-1',
      source: 'WORK', sourceScope: 'default',
    });
    const b = deriveRequirementId({
      kind: 'EVIDENCE', requiredness: 'RECOMMENDED', target: 'cand-1',
      source: 'WORK', sourceScope: 'default',
    });
    assert.equal(a, b);
  });
  test('differs when kind changes', () => {
    const a = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice',
      source: 'WORK', sourceScope: 'default',
    });
    const b = deriveRequirementId({
      kind: 'EVIDENCE', requiredness: 'REQUIRED', target: 'brand/voice',
      source: 'WORK', sourceScope: 'default',
    });
    assert.notEqual(a, b);
  });
  test('differs when requiredness changes', () => {
    const a = deriveRequirementId({
      kind: 'INPUT', requiredness: 'REQUIRED', target: 'k1', source: 'WORK', sourceScope: 'default',
    });
    const b = deriveRequirementId({
      kind: 'INPUT', requiredness: 'RECOMMENDED', target: 'k1', source: 'WORK', sourceScope: 'default',
    });
    assert.notEqual(a, b);
  });
  test('differs when target changes', () => {
    const a = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK', sourceScope: 'default',
    });
    const b = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/positioning', source: 'WORK', sourceScope: 'default',
    });
    assert.notEqual(a, b);
  });
  test('differs when source changes', () => {
    const a = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK', sourceScope: 'default',
    });
    const b = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'CAPABILITY', sourceScope: 'default',
    });
    assert.notEqual(a, b);
  });
  test('differs when sourceScope changes', () => {
    const a = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK', sourceScope: 'default',
    });
    const b = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK', sourceScope: 'naming',
    });
    assert.notEqual(a, b);
  });
  test('matches a manual sha256 of the canonical tab-joined string', () => {
    const canonical = [
      String(REQUIREMENT_SCHEMA_VERSION),
      'CONTEXT', 'REQUIRED', 'brand/voice', 'WORK', 'default',
    ].join('\t');
    const expected = `sha256:${createHash('sha256').update(canonical, 'utf-8').digest('hex')}`;
    const actual = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice',
      source: 'WORK', sourceScope: 'default',
    });
    assert.equal(actual, expected);
  });
  test('default sourceScope is "default"', () => {
    const a = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK',
    });
    const b = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK', sourceScope: 'default',
    });
    assert.equal(a, b);
  });
  test('id has no random/UUID component', () => {
    const id = deriveRequirementId({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice',
      source: 'WORK', sourceScope: 'default',
    });
    assert.equal(id.includes('-'), false); // sha256 hex has no dashes
    assert.equal(id.length, 'sha256:'.length + 64);
  });
});

// ---------------------------------------------------------------------------
// C — validateRequirement (single-item shape, normalization)
// ---------------------------------------------------------------------------

describe('[C] validateRequirement', () => {
  test('returns a frozen normal form for a valid Requirement', () => {
    const r = validateRequirement({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice', source: 'WORK',
    });
    assert.equal(r.kind, 'CONTEXT');
    assert.equal(r.requiredness, 'REQUIRED');
    assert.equal(r.target, 'brand/voice');
    assert.equal(r.source, 'WORK');
    assert.equal(r.sourceScope, 'default');
    assert.match(r.requirementId, /^sha256:[0-9a-f]{64}$/);
    assert.equal(Object.isFrozen(r), true);
  });
  test('rejects non-object', () => {
    assert.throws(
      () => validateRequirement(null),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
    assert.throws(
      () => validateRequirement('foo'),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
    assert.throws(
      () => validateRequirement([]),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('rejects unknown kind', () => {
    assert.throws(
      () => validateRequirement({ kind: 'BOGUS', requiredness: 'REQUIRED', target: 'k' }),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('rejects unknown requiredness', () => {
    assert.throws(
      () => validateRequirement({ kind: 'CONTEXT', requiredness: 'MAYBE', target: 'k' }),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('rejects unsafe target (uppercase, spaces, traversal, absolute)', () => {
    for (const bad of [
      'Brand/Voice',     // uppercase
      'brand voice',     // space
      '../etc/passwd',   // traversal
      '/abs/path',       // absolute
      'C:\\Windows',     // absolute Windows
      '',                // empty
    ]) {
      assert.throws(
        () => validateRequirement({ kind: 'CONTEXT', requiredness: 'REQUIRED', target: bad }),
        (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID,
        `expected throw for target: ${JSON.stringify(bad)}`
      );
    }
  });
  test('rejects unknown source', () => {
    assert.throws(
      () => validateRequirement({ kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k', source: 'BOGUS' }),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('rejects non-string sourceScope', () => {
    assert.throws(
      () => validateRequirement({ kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k', sourceScope: 123 }),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('rejects sourceScope > 128 chars', () => {
    assert.throws(
      () => validateRequirement({
        kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k',
        source: 'WORK', sourceScope: 'a'.repeat(129),
      }),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('rejects description > 1024 chars', () => {
    assert.throws(
      () => validateRequirement({
        kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k',
        description: 'x'.repeat(1025),
      }),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('drops unknown fields (closed shape)', () => {
    const r = validateRequirement({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k',
      source: 'WORK', sourceScope: 'default',
      somethingElse: 'noise', other: 42,
    });
    assert.equal('somethingElse' in r, false);
    assert.equal('other' in r, false);
  });
  test('keeps optional description when present', () => {
    const r = validateRequirement({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k',
      description: 'a note',
    });
    assert.equal(r.description, 'a note');
  });
  test('omits description when absent', () => {
    const r = validateRequirement({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k',
    });
    assert.equal('description' in r, false);
  });
  test('defaults source to CALLER when absent', () => {
    const r = validateRequirement({
      kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'k',
    });
    assert.equal(r.source, 'CALLER');
  });
});

// ---------------------------------------------------------------------------
// D — validateRequirementSet (batch + sort + dedup-by-id semantics)
// ---------------------------------------------------------------------------

describe('[D] validateRequirementSet', () => {
  test('throws on non-array', () => {
    assert.throws(
      () => validateRequirementSet(null),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
    assert.throws(
      () => validateRequirementSet('foo'),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('returns an array of frozen items, sorted by requirementId', () => {
    const set = validateRequirementSet([
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'b', source: 'WORK', sourceScope: 's' },
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'a', source: 'WORK', sourceScope: 's' },
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'c', source: 'WORK', sourceScope: 's' },
    ]);
    assert.equal(set.length, 3);
    assert.ok(set[0].requirementId < set[1].requirementId);
    assert.ok(set[1].requirementId < set[2].requirementId);
  });
  test('throws on the first invalid item (does not silently skip)', () => {
    assert.throws(
      () => validateRequirementSet([
        { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'a' },
        { kind: 'BOGUS', requiredness: 'REQUIRED', target: 'b' },
      ]),
      (e) => e.code === REQUIREMENT_ERROR_CODES.INVALID
    );
  });
  test('empty input → empty output', () => {
    const set = validateRequirementSet([]);
    assert.deepEqual(set, []);
  });
});

// ---------------------------------------------------------------------------
// E — extractRequirementsFromVerticalAdapter
// ---------------------------------------------------------------------------

describe('[E] extractRequirementsFromVerticalAdapter', () => {
  test('null adapter → ok with empty list', () => {
    const r = extractRequirementsFromVerticalAdapter(null);
    assert.deepEqual(r, { ok: true, requirements: [] });
  });
  test('undefined adapter → ok with empty list', () => {
    const r = extractRequirementsFromVerticalAdapter(undefined);
    assert.deepEqual(r, { ok: true, requirements: [] });
  });
  test('non-object adapter → not ok', () => {
    const r = extractRequirementsFromVerticalAdapter('foo');
    assert.equal(r.ok, false);
  });
  test('object without extension_surface → ok with empty list', () => {
    const r = extractRequirementsFromVerticalAdapter({ vertical_id: 'acme-marketing' });
    assert.deepEqual(r, { ok: true, requirements: [] });
  });
  test('non-object extension_surface → not ok', () => {
    const r = extractRequirementsFromVerticalAdapter({ extension_surface: 'oops' });
    assert.equal(r.ok, false);
  });
  test('extension_surface without the reserved key → ok with empty list', () => {
    const r = extractRequirementsFromVerticalAdapter({
      extension_surface: { other: 'unread' },
    });
    assert.deepEqual(r, { ok: true, requirements: [] });
  });
  test('extension_surface with non-array reserved key → not ok', () => {
    const r = extractRequirementsFromVerticalAdapter({
      extension_surface: { [VERTICAL_REQUIREMENTS_EXTENSION_KEY]: 'oops' },
    });
    assert.equal(r.ok, false);
  });
  test('extension_surface with array reserved key → ok + returns it', () => {
    const decls = [
      { kind: 'CONTEXT', requiredness: 'REQUIRED', target: 'brand/voice' },
    ];
    const r = extractRequirementsFromVerticalAdapter({
      extension_surface: { [VERTICAL_REQUIREMENTS_EXTENSION_KEY]: decls },
    });
    assert.equal(r.ok, true);
    assert.deepEqual(r.requirements, decls);
  });
  test('does not read any other key (closed surface)', () => {
    const r = extractRequirementsFromVerticalAdapter({
      vertical_id: 'acme',
      capabilities: ['k1'],
      extension_surface: { random: 'no' },
    });
    assert.equal(r.ok, true);
    assert.equal(r.requirements.length, 0);
  });
});

// ---------------------------------------------------------------------------
// F — Generic across archetypes (no service-specific tokens)
// ---------------------------------------------------------------------------

describe('[F] Generic across archetypes', () => {
  test('all 4 kinds are satisfied by Requirement over arbitrary semantic targets', () => {
    for (const kind of REQUIREMENT_KINDS) {
      // For each kind, pick a generic (non-service-specific) target.
      const target = kind === 'INPUT' ? 'arbitrary_input_key' : 'arbitrary/target';
      const id = deriveRequirementId({
        kind, requiredness: 'REQUIRED', target, source: 'CALLER', sourceScope: 'default',
      });
      assert.match(id, /^sha256:[0-9a-f]{64}$/);
    }
  });
  test('archetype labels (Diagnostic / Creative / Recurring) map to identical schema', () => {
    const target = 'arbitrary/target';
    const ids = ['Diagnostic', 'Creative', 'Recurring'].map((label) =>
      deriveRequirementId({
        kind: 'CONTEXT', requiredness: 'REQUIRED', target, source: 'WORK', sourceScope: label,
      })
    );
    // Each has the same shape, only differing by sourceScope (the label).
    for (const id of ids) assert.match(id, /^sha256:[0-9a-f]{64}$/);
    // The sourceScope actually influences the id, so they are distinct.
    assert.notEqual(ids[0], ids[1]);
    assert.notEqual(ids[1], ids[2]);
  });
});
