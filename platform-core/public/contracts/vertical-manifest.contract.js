// W4 — Platform Core / Public / Contracts / Vertical Manifest
// ============================================================================
// Generic contract describing a "vertical" — a domain-specific extension
// package that contributes capabilities, content types, agents, and
// adapters to the platform. The contract is intentionally generic: it
// names the SHAPE a vertical manifest must have, but does NOT name what
// a vertical IS for any particular domain (marketing, sales, ...).
//
// Concepts exposed:
//   - vertical_id: opaque id naming one vertical
//   - vertical_version: opaque version string
//   - capabilities: list of opaque capability identifiers
//   - compatibility: list of opaque compatibility constraints
//                   (e.g. "core:>=0.1.0")
//   - content_types: list of opaque content-type identifiers
//   - agents: list of opaque agent identifiers
//   - adapters: list of opaque adapter identifiers
//   - schema_refs: list of opaque references to schemas
//   - extension_surface: arbitrary key/value surface for vertical-
//                         specific data. Core does NOT interpret it.
//
// W4 does NOT know:
//   - what "monthly-content-planning" is
//   - what "creative-director" is
//   - what "content-strategist" is
//   - what a content pillar / brief / post is
//   - what channels/formats any specific vertical uses

import { isOpaqueRef } from '../types/approval-gate.js';

export const VERTICAL_MANIFEST_CONTRACT = Object.freeze({
  id: 'vertical-manifest.contract',
  version: '0.1.0-experimental',
  description:
    'Generic contract describing a domain-specific vertical extension. ' +
    'Core validates SHAPE only. The interpreter defines the meaning of ' +
    'capabilities, content_types, agents, and adapters.',
});

export const VERTICAL_MANIFEST_REQUIRED_FIELDS = Object.freeze([
  'vertical_id',
  'vertical_version',
  'capabilities',
  'compatibility',
]);

export const VERTICAL_MANIFEST_OPTIONAL_FIELDS = Object.freeze([
  'content_types',
  'agents',
  'adapters',
  'schema_refs',
  'extension_surface',
]);

export function validateVerticalManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, reason: 'manifest must be an object' };
  }
  for (const field of VERTICAL_MANIFEST_REQUIRED_FIELDS) {
    if (!(field in manifest)) {
      return { ok: false, reason: `missing required field: ${field}` };
    }
  }
  if (!isOpaqueRef(manifest.vertical_id)) {
    return { ok: false, reason: 'vertical_id must be a non-empty string' };
  }
  if (typeof manifest.vertical_version !== 'string' || manifest.vertical_version.length === 0) {
    return { ok: false, reason: 'vertical_version must be a non-empty string' };
  }
  if (!Array.isArray(manifest.capabilities)) {
    return { ok: false, reason: 'capabilities must be an array of strings' };
  }
  for (const cap of manifest.capabilities) {
    if (!isOpaqueRef(cap)) {
      return { ok: false, reason: 'each capability must be a non-empty string' };
    }
  }
  if (!Array.isArray(manifest.compatibility)) {
    return { ok: false, reason: 'compatibility must be an array' };
  }
  for (const c of manifest.compatibility) {
    if (typeof c !== 'string' || c.length === 0) {
      return { ok: false, reason: 'each compatibility entry must be a non-empty string' };
    }
  }
  if (manifest.content_types !== undefined) {
    if (!Array.isArray(manifest.content_types)) {
      return { ok: false, reason: 'content_types must be an array when present' };
    }
    for (const t of manifest.content_types) {
      if (!isOpaqueRef(t)) {
        return { ok: false, reason: 'each content_type must be a non-empty string' };
      }
    }
  }
  if (manifest.agents !== undefined) {
    if (!Array.isArray(manifest.agents)) {
      return { ok: false, reason: 'agents must be an array when present' };
    }
    for (const a of manifest.agents) {
      if (!isOpaqueRef(a)) {
        return { ok: false, reason: 'each agent must be a non-empty string' };
      }
    }
  }
  if (manifest.adapters !== undefined) {
    if (!Array.isArray(manifest.adapters)) {
      return { ok: false, reason: 'adapters must be an array when present' };
    }
    for (const a of manifest.adapters) {
      if (!isOpaqueRef(a)) {
        return { ok: false, reason: 'each adapter must be a non-empty string' };
      }
    }
  }
  if (manifest.schema_refs !== undefined) {
    if (!Array.isArray(manifest.schema_refs)) {
      return { ok: false, reason: 'schema_refs must be an array when present' };
    }
    for (const s of manifest.schema_refs) {
      if (!isOpaqueRef(s)) {
        return { ok: false, reason: 'each schema_ref must be a non-empty string' };
      }
    }
  }
  if (manifest.extension_surface !== undefined) {
    if (typeof manifest.extension_surface !== 'object' || manifest.extension_surface === null) {
      return { ok: false, reason: 'extension_surface must be an object when present' };
    }
  }
  return { ok: true };
}
