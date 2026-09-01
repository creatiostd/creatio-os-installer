// W4 — Platform Core / Public / Interfaces / Adapter
// ============================================================================
// Generic adapter interface foundation.
//
// An Adapter is a generic mechanism that maps between a Core contract
// and a concrete implementation surface. Core defines the SHAPE of an
// adapter; concrete adapters (local-fs, OpenSquad, etc.) live OUTSIDE
// Core, in `adapters/<name>/<impl>/...`.
//
// Concepts exposed:
//   - adapter_id: opaque id naming one adapter
//   - adapter_version: opaque version string
//   - capabilities: list of opaque capability identifiers the adapter
//                   advertises. The interpreter defines the meaning
//                   of each capability.
//   - compatibility: a list of opaque version constraints
//                    (e.g. "core:>=0.1.0")
//   - input_contract: opaque reference to the contract the adapter
//                     accepts as input
//   - output_contract: opaque reference to the contract the adapter
//                      produces as output
//   - health_result: result of a liveness/availability probe
//
// Core does NOT know:
//   - that an adapter talks to OpenSquad
//   - that an adapter talks to the local filesystem
//   - what "channels" or "formats" an adapter maps to
//   - which concrete tools any adapter uses
//
// The OpenSquad adapter and the local-fs adapter are CONCRETE
// implementations. They must NOT live under `platform-core/`. They
// live in `adapters/<name>/<impl>/...` outside Core.

import { isOpaqueRef } from '../types/approval-gate.js';

export const ADAPTER_HEALTH_STATES = Object.freeze([
  'available',
  'degraded',
  'unavailable',
]);

export function isAdapterHealthState(value) {
  return typeof value === 'string' && ADAPTER_HEALTH_STATES.includes(value);
}

export function validateAdapterManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, reason: 'adapter manifest must be an object' };
  }
  if (!isOpaqueRef(manifest.adapter_id)) {
    return { ok: false, reason: 'adapter_id must be a non-empty string' };
  }
  if (typeof manifest.adapter_version !== 'string' || manifest.adapter_version.length === 0) {
    return { ok: false, reason: 'adapter_version must be a non-empty string' };
  }
  if (!Array.isArray(manifest.capabilities)) {
    return { ok: false, reason: 'capabilities must be an array of strings' };
  }
  for (const cap of manifest.capabilities) {
    if (!isOpaqueRef(cap)) {
      return { ok: false, reason: 'each capability must be a non-empty string' };
    }
  }
  if (manifest.compatibility !== undefined && !Array.isArray(manifest.compatibility)) {
    return { ok: false, reason: 'compatibility must be an array when present' };
  }
  if (!isOpaqueRef(manifest.input_contract)) {
    return { ok: false, reason: 'input_contract must be a non-empty string' };
  }
  if (!isOpaqueRef(manifest.output_contract)) {
    return { ok: false, reason: 'output_contract must be a non-empty string' };
  }
  return { ok: true };
}

export function validateAdapterHealthResult(result) {
  if (!result || typeof result !== 'object') {
    return { ok: false, reason: 'health result must be an object' };
  }
  if (!isOpaqueRef(result.adapter_id)) {
    return { ok: false, reason: 'adapter_id must be a non-empty string' };
  }
  if (!isAdapterHealthState(result.state)) {
    return {
      ok: false,
      reason: `state must be one of: ${ADAPTER_HEALTH_STATES.join(', ')}`,
    };
  }
  if (result.detail !== undefined && typeof result.detail !== 'string') {
    return { ok: false, reason: 'detail must be a string when present' };
  }
  return { ok: true };
}
