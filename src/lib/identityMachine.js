// W3 — Identity Machine
// ============================================================================
// Two functions, no I/O, no dependencies:
//   contentAddress(input)  -> deterministic content-addressed id
//   ephemeralId()         -> UUID for run/session/event scope
//
// Content-address identity (SHA-256): same bytes always yield the same id.
// Ephemeral identity (UUID): different each invocation by design.

import { createHash, randomUUID } from 'node:crypto';

export const LABEL = {
  RUN: 'run',
  SESSION: 'session',
  EVENT: 'event',
};

// Normalizes an input to a Buffer, then computes the SHA-256 digest and
// returns it as `sha256:<64hex>`.
//
// Inputs supported:
//   - string (UTF-8)
//   - Buffer / Uint8Array
//
// This is deterministic: the same byte sequence always produces the same
// id. Different byte sequences always produce different ids (with the
// overwhelming probability of the SHA-256 collision resistance).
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
      (input === null ? 'null' : typeof input)
    );
  }

  const hash = createHash('sha256').update(buffer).digest('hex');
  return `sha256:${hash}`;
}

// Ephemeral UUID for run/session/event scope. Prefers `globalThis.crypto`
// (browser-standard / modern Node), falls back to `node:crypto.randomUUID`.
// Always returns a v4-style UUID string.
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
