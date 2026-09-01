// W4 — Platform Core / Public / Types / Evidence
// ============================================================================
// Generic evidence primitive. Core only knows that there exists a
// concept of "evidence" that can be referenced opaquely.
//
// Evidence identifiers are OPAQUE to Core. Core exposes shape-level
// helpers (does a string look like a valid evidence id?) but the
// semantic meaning of any specific evidence id is owned by the
// interpreter (Studio, a vertical, a human policy). Core does NOT
// know:
//   - "brand inconsistency" is a kind of evidence
//   - "weak positioning" is a kind of evidence
//   - "instagram issue" is a kind of evidence
//   - "content-quality rule" is a kind of evidence
//
// W4 contract:
//   - evidence_id: opaque string identifying an evidence record
//   - source_ref: opaque reference to where the evidence came from
//                 (a file path, a URL, a registry id — Core doesn't care)
//   - fingerprint: integrity hash, must satisfy the content-address
//                  shape (`sha256:<64hex>`)
//   - observation_id: opaque string identifying one observation
//   - schema_version: integer >= 1
//   - record_version: integer >= 1
//   - classifier_id: opaque string (interpreter decides meaning)
//   - classifier_version: opaque string (interpreter decides shape)
//   - rule_id: opaque string
//   - standard_id: opaque string
//   - created_at: ISO-8601 timestamp string
//
// Evidence objects are validated for SHAPE only. The semantic meaning
// of classifier_id, rule_id, etc. is the interpreter's problem.

import { isContentAddress } from './identity.js';

export const EVIDENCE_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,256}$/;

export function isEvidenceId(value) {
  return typeof value === 'string' && EVIDENCE_ID_PATTERN.test(value);
}

export function isOpaqueRef(value) {
  // Opaque references are non-empty strings. The interpreter may
  // impose a stricter shape, but Core does not.
  return typeof value === 'string' && value.length > 0;
}

export function validateEvidence(evidence) {
  if (!evidence || typeof evidence !== 'object') {
    return { ok: false, reason: 'evidence must be an object' };
  }
  if (!isEvidenceId(evidence.evidence_id)) {
    return { ok: false, reason: 'evidence_id must be an opaque id string' };
  }
  if (!isOpaqueRef(evidence.source_ref)) {
    return { ok: false, reason: 'source_ref must be a non-empty string' };
  }
  if (!isContentAddress(evidence.fingerprint)) {
    return { ok: false, reason: 'fingerprint must satisfy content-address shape' };
  }
  if (!isEvidenceId(evidence.observation_id)) {
    return { ok: false, reason: 'observation_id must be an opaque id string' };
  }
  if (!Number.isInteger(evidence.schema_version) || evidence.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  if (!Number.isInteger(evidence.record_version) || evidence.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  if (!isOpaqueRef(evidence.classifier_id)) {
    return { ok: false, reason: 'classifier_id must be a non-empty string' };
  }
  if (typeof evidence.classifier_version !== 'string') {
    return { ok: false, reason: 'classifier_version must be a string' };
  }
  if (!isOpaqueRef(evidence.rule_id)) {
    return { ok: false, reason: 'rule_id must be a non-empty string' };
  }
  if (!isOpaqueRef(evidence.standard_id)) {
    return { ok: false, reason: 'standard_id must be a non-empty string' };
  }
  if (typeof evidence.created_at !== 'string' || evidence.created_at.length === 0) {
    return { ok: false, reason: 'created_at must be a non-empty string' };
  }
  return { ok: true };
}
