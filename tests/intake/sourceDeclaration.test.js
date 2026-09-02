// W9 — tests/intake/sourceDeclaration.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SOURCE_SCOPES,
  deriveDeclarationId,
  isDeclarationId,
  validateSourceDeclaration,
  FORBIDDEN_DECLARATION_KEYS,
} from '../../src/intake/sourceDeclaration.js';

const baseDeclaration = {
  declaration_id: 'dec-placeholder',
  adapter_id: 'local-fs',
  source_ref: 'domain/source-material/brand-brief.md',
  scope: 'single',
  declared_at: '2026-08-31T00:00:00.000Z',
  declared_by: 'operator@example.com',
};

test('SOURCE_SCOPES is exactly ["single", "tree"]', () => {
  assert.deepEqual([...SOURCE_SCOPES], ['single', 'tree']);
});

test('isDeclarationId accepts dec-<opaque> and rejects garbage', () => {
  assert.equal(isDeclarationId('dec-abc'), true);
  assert.equal(isDeclarationId('dec-' + 'a'.repeat(64)), true);
  assert.equal(isDeclarationId('sr-abc'), false);
  assert.equal(isDeclarationId('dec-'), false);
  assert.equal(isDeclarationId(''), false);
  assert.equal(isDeclarationId(null), false);
});

test('deriveDeclarationId is content-derived and idempotent on the same triple', () => {
  const a = deriveDeclarationId('local-fs', 'domain/source-material/x.md', 'single');
  const b = deriveDeclarationId('local-fs', 'domain/source-material/x.md', 'single');
  assert.equal(a, b);
  assert.equal(a.startsWith('dec-'), true);
});

test('deriveDeclarationId changes when any of the three inputs change', () => {
  const base = deriveDeclarationId('local-fs', 'ref.md', 'single');
  assert.notEqual(base, deriveDeclarationId('local-fs', 'ref.md', 'tree'));
  assert.notEqual(base, deriveDeclarationId('local-fs', 'other.md', 'single'));
  assert.notEqual(base, deriveDeclarationId('other-fs', 'ref.md', 'single'));
});

test('deriveDeclarationId rejects invalid inputs', () => {
  assert.throws(() => deriveDeclarationId('', 'r', 'single'));
  assert.throws(() => deriveDeclarationId('a', '', 'single'));
  assert.throws(() => deriveDeclarationId('a', 'r', 'all'));
});

test('validateSourceDeclaration accepts a valid declaration', () => {
  const decl = {
    ...baseDeclaration,
    declaration_id: deriveDeclarationId('local-fs', 'domain/source-material/brand-brief.md', 'single'),
  };
  const r = validateSourceDeclaration(decl);
  assert.equal(r.ok, true);
});

test('validateSourceDeclaration rejects missing required fields', () => {
  for (const f of ['declaration_id', 'adapter_id', 'source_ref', 'scope', 'declared_at']) {
    const decl = { ...baseDeclaration };
    delete decl[f];
    const r = validateSourceDeclaration(decl);
    assert.equal(r.ok, false, `expected rejection when ${f} missing`);
  }
});

test('validateSourceDeclaration rejects invalid scope', () => {
  const decl = { ...baseDeclaration, scope: 'all' };
  assert.equal(validateSourceDeclaration(decl).ok, false);
});

test('validateSourceDeclaration rejects forbidden credential keys (top-level and nested)', () => {
  for (const bad of FORBIDDEN_DECLARATION_KEYS) {
    const decl = { ...baseDeclaration, [bad]: 'oops' };
    const r = validateSourceDeclaration(decl);
    assert.equal(r.ok, false, `expected rejection for top-level ${bad}`);
  }
  for (const bad of FORBIDDEN_DECLARATION_KEYS.slice(0, 3)) {
    const decl = { ...baseDeclaration, meta: { [bad]: 'oops' } };
    const r = validateSourceDeclaration(decl);
    assert.equal(r.ok, false, `expected rejection for nested ${bad}`);
  }
});

test('validateSourceDeclaration rejects non-object input', () => {
  assert.equal(validateSourceDeclaration(null).ok, false);
  assert.equal(validateSourceDeclaration('string').ok, false);
  assert.equal(validateSourceDeclaration(42).ok, false);
});
