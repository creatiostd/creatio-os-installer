// W4 — Platform Core / Public / Types / Identity
// ============================================================================
// Generic identity primitive. Core owns the AUTHORITATIVE implementation
// of these primitives; legacy/Product code (including the W3
// `src/lib/identityMachine.js` facade) re-exports from this surface.
//
// Concepts exposed:
//   - content identity: deterministic, content-addressed (SHA-256).
//     Same bytes always produce the same id. Different bytes always
//     produce a different id (within SHA-256 collision resistance).
//
//   - ephemeral identity: random, scoped to a run/session/event. Two
//     invocations are independent and must never collide within a
//     reasonable lifetime.
//
//   - LABEL: a small enum of opaque slot names that ephemeral ids
//     are typically scoped to. The interpreter (Studio, vertical)
//     decides when each slot is appropriate; Core only names the
//     slots so callers can refer to them opaquely.
//
// Core does NOT know the meaning of any specific id. Identifiers are
// opaque strings. Core only enforces shape (`sha256:<64hex>` and
// UUID v4) and exposes the two generation mechanisms.
//
// IMPORTANT — W4 dependency-direction rule: this module is the
// AUTHORITATIVE source for generic identity. It must NOT import from
// `src/`, `bin/`, `product/`, `studio/`, `verticals/`, `client/`, or
// any concrete adapter. The implementation lives entirely on
// Node's standard `node:crypto` module and Core's own helpers.

import { createHash, randomUUID } from 'node:crypto';

// ---------------------------------------------------------------------------
// Opaque slot labels for ephemeral identity.
// ---------------------------------------------------------------------------
export const LABEL = Object.freeze({
  RUN: 'run',
  SESSION: 'session',
  EVENT: 'event',
});

export const CONTENT_ADDRESS_PREFIX = 'sha256:';
export const CONTENT_ADDRESS_HEX_LENGTH = 64;

// ---------------------------------------------------------------------------
// contentAddress — deterministic SHA-256 content-addressed identity.
// ---------------------------------------------------------------------------
// Inputs supported:
//   - string (UTF-8 encoded)
//   - Buffer
//   - Uint8Array
//
// Returns a string of shape `sha256:<64 lowercase hex chars>`. The same
// byte sequence always produces the same id. Different byte sequences
// always produce different ids (with overwhelming probability given
// SHA-256 collision resistance).
export function contentAddress(input) {
  let buffer;
  if (typeof input === 'string') {
    buffer = Buffer.from(input, 'utf-8');
  } else if (Buffer.isBuffer(input)) {
    buffer = input;
  } else if (input instanceof Uint8Array) {
    buffer = Buffer.from(input);
  } else {
    throw new Error(
      'contentAddress requires a string or Buffer/Uint8Array, got ' +
      (input === null ? 'null' : typeof input),
    );
  }

  const hash = createHash('sha256').update(buffer).digest('hex');
  return `${CONTENT_ADDRESS_PREFIX}${hash}`;
}

// ---------------------------------------------------------------------------
// ephemeralId — random UUID v4 for run/session/event scope.
// ---------------------------------------------------------------------------
// Prefers `globalThis.crypto.randomUUID` (browser / modern Node), falls
// back to `node:crypto.randomUUID`. Always returns a v4-shaped UUID
// string. Never deterministic; never reusable as content identity.
export function ephemeralId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  try {
    return randomUUID();
  } catch (err) {
    throw new Error('ephemeralId: no UUID source available');
  }
}

// ---------------------------------------------------------------------------
// Shape validators.
// ---------------------------------------------------------------------------
// Matches `sha256:` followed by exactly 64 lowercase hex characters.
const CONTENT_ADDRESS_PATTERN = new RegExp(
  `^${CONTENT_ADDRESS_PREFIX}[0-9a-f]{${CONTENT_ADDRESS_HEX_LENGTH}}$`,
);

export function isContentAddress(value) {
  if (typeof value !== 'string') return false;
  return CONTENT_ADDRESS_PATTERN.test(value);
}

// UUID v4 (RFC 4122): version digit `4` and variant bits `8|9|a|b` in
// the third group's first nibble.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isEphemeralId(value) {
  return typeof value === 'string' && UUID_V4.test(value);
}
