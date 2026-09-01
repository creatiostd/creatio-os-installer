// W3 — Identity Machine tests
// ============================================================================
// Three tests:
//   1. contentAddress: determinism + change-detection
//   2. contentAddress: prefix and hex shape
//   3. ephemeralId: uniqueness + UUID v4 shape

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { contentAddress, ephemeralId, LABEL } from '../../src/lib/identityMachine.js';

test('contentAddress: determinism + change-detection', () => {
  // Same input -> same id
  assert.equal(contentAddress('hello'), contentAddress('hello'));
  // Different input -> different id
  assert.notEqual(contentAddress('hello'), contentAddress('hello!'));
  // Buffer input works the same as string
  const buf = Buffer.from('hello', 'utf-8');
  assert.equal(contentAddress(buf), contentAddress('hello'));
  // Uint8Array input works
  const u8 = new TextEncoder().encode('hello');
  assert.equal(contentAddress(u8), contentAddress('hello'));
  // Empty content still produces a valid id (SHA-256 of empty)
  const empty = contentAddress('');
  const expected = `sha256:${createHash('sha256').update(Buffer.alloc(0)).digest('hex')}`;
  assert.equal(empty, expected);
});

test('contentAddress: returns sha256:<64hex> shape', () => {
  const id = contentAddress('test');
  assert.match(id, /^sha256:[0-9a-f]{64}$/);
});

test('contentAddress: throws on invalid input types', () => {
  assert.throws(() => contentAddress(null), /string or Buffer/);
  assert.throws(() => contentAddress(undefined), /string or Buffer/);
  assert.throws(() => contentAddress(42), /string or Buffer/);
  assert.throws(() => contentAddress({}), /string or Buffer/);
});

test('ephemeralId: uniqueness + UUID v4 shape', () => {
  const ids = new Set();
  for (let i = 0; i < 100; i++) {
    const id = ephemeralId();
    // UUID v4: 8-4-4-4-12 hex chars, version digit 4, variant 8/9/a/b
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    ids.add(id);
  }
  // 100 invocations must yield 100 unique ids
  assert.equal(ids.size, 100);
});

test('LABEL: contains the three known labels', () => {
  assert.equal(LABEL.RUN, 'run');
  assert.equal(LABEL.SESSION, 'session');
  assert.equal(LABEL.EVENT, 'event');
});

// W3 patch: explicitly cover the three ephemeral-id slots (run, session,
// event). The LABEL constant is the namespace; each call to ephemeralId()
// produces a fresh UUID v4 that the caller can stamp with its slot name.
test('ephemeralId: run/session/event slots each yield a fresh UUID v4', () => {
  const uuids = {
    [LABEL.RUN]: ephemeralId(),
    [LABEL.SESSION]: ephemeralId(),
    [LABEL.EVENT]: ephemeralId(),
  };
  // All three must be UUID v4 by shape.
  const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  for (const [slot, id] of Object.entries(uuids)) {
    assert.match(id, uuidV4, `${slot} id must be UUID v4; got: ${id}`);
  }
  // All three must be unique (no collisions between slots).
  assert.equal(new Set(Object.values(uuids)).size, 3,
    'run/session/event ids must be distinct');
});
