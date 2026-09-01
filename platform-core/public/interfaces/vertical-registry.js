// W4 — Platform Core / Public / Interfaces / Vertical Registry
// ============================================================================
// Generic interface to a vertical registry. The registry is the SHAPE
// Core exposes to look up installed verticals. Core does NOT implement
// the registry; the implementation lives in `platform-core/internal/`.
//
// The interface defines four minimal operations:
//   - list(): returns the set of installed vertical ids
//   - lookup(id): returns the manifest of one vertical, or null
//   - compatibility(id, requirement): returns whether a vertical
//                                     satisfies a compatibility shape
//   - resolveCapability(capability): returns verticals that advertise
//                                    a given capability
//
// The interface does NOT specify HOW the registry is implemented
// (in-memory, file-scanned, network-fetched, ...). That is the
// implementation's choice.

import { isOpaqueRef } from '../types/approval-gate.js';

export const VERTICAL_REGISTRY_INTERFACE = Object.freeze({
  id: 'vertical-registry.interface',
  version: '0.1.0-experimental',
  description:
    'Generic interface to a vertical registry. Core defines the SHAPE ' +
    'of the registry; the implementation lives in platform-core/internal/.',
});

export const REQUIRED_OPERATIONS = Object.freeze([
  'list',
  'lookup',
  'compatibility',
  'resolveCapability',
]);

export function validateRegistryObject(registry) {
  if (!registry || typeof registry !== 'object') {
    return { ok: false, reason: 'registry must be an object' };
  }
  for (const op of REQUIRED_OPERATIONS) {
    if (typeof registry[op] !== 'function') {
      return { ok: false, reason: `registry must implement operation: ${op}` };
    }
  }
  return { ok: true };
}

export function validateListResult(result) {
  if (!Array.isArray(result)) {
    return { ok: false, reason: 'list() must return an array' };
  }
  for (const id of result) {
    if (!isOpaqueRef(id)) {
      return { ok: false, reason: 'each list entry must be a non-empty string' };
    }
  }
  return { ok: true };
}

export function validateCompatibilityResult(result) {
  if (!result || typeof result !== 'object') {
    return { ok: false, reason: 'compatibility result must be an object' };
  }
  if (typeof result.satisfied !== 'boolean') {
    return { ok: false, reason: 'satisfied must be a boolean' };
  }
  if (result.detail !== undefined && typeof result.detail !== 'string') {
    return { ok: false, reason: 'detail must be a string when present' };
  }
  return { ok: true };
}
