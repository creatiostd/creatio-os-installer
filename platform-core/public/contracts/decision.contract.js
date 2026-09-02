// W10 — Platform Core / Public / Contracts / Decision
// ============================================================================
// Generic contract for a "human decision" — the WHY/WHAT record of a
// governance judgment (approve, reject, request-change, supersede).
// A decision is SEPARATE from an approval:
//   - decision:  WHY / WHAT WAS DECIDED (human/policy judgment)
//   - approval:  AUTHORIZATION / GATE SATISFACTION (binding to a
//                specific candidate identity)
//
// W10 INVARIANTS (binding):
//   - A decision is NEVER enough on its own to promote. A promotion
//     also requires a separate approval that binds to the exact
//     candidate content_identity.
//   - Decisions live under records/decisions/. They are CLIENT-OWNED.
//   - Decision identity is content-derived from
//     (subject, actor, decision_type, rationale). A retry with the
//     same inputs produces the same id. Two semantically distinct
//     human decisions do not collapse.
//   - `created_at` is NOT in the identity hash (idempotency on retry).
//   - decision_type is opaque to Core. The values used by W10 are
//     "approve" | "reject" | "request-change" | "supersede", but
//     Core does not enforce this list. Core enforces SHAPE only.
//
// Core does NOT know:
//   - what "request-change" means as a workflow action
//   - which decisions are blocking
//   - how a decision is rendered to a human reviewer
//
// Concepts exposed:
//   - decision_id: opaque id, content-derived (see deriveDecisionId).
//   - subject: opaque reference to what the decision is about
//              (typically a candidate_id).
//   - decision_type: opaque string (e.g. "approve", "reject").
//   - actor: opaque actor id.
//   - rationale: opaque explanation string. Optional. If present,
//               it must be a non-empty string.
//   - created_at: ISO-8601 timestamp. NOT in the identity hash.
//   - record_version: integer >= 1.
//   - schema_version: pinned, currently 1.

import {
  isOpaqueRef,
} from '../types/approval-gate.js';
import {
  contentAddress,
} from '../types/identity.js';

export const DECISION_CONTRACT = Object.freeze({
  id: 'decision',
  version: '0.1.0-experimental',
  description:
    'Generic contract for a human/policy decision (approve, reject, ' +
    'request-change, supersede). Lives under records/decisions/. ' +
    'Decisions do not promote by themselves.',
});

const SUGGESTED_DECISION_TYPES = Object.freeze([
  'approve',
  'reject',
  'request-change',
  'supersede',
]);

// ---------------------------------------------------------------------------
// deriveDecisionId — content-derived, idempotent.
// Binds: subject, actor, decision_type, rationale.
// `created_at` is intentionally NOT in the hash (idempotency on retry).
// ---------------------------------------------------------------------------
export function deriveDecisionId(subject, actor, decisionType, rationale) {
  if (!isOpaqueRef(subject)) {
    throw new Error('deriveDecisionId: subject must be a non-empty string');
  }
  if (!isOpaqueRef(actor)) {
    throw new Error('deriveDecisionId: actor must be a non-empty string');
  }
  if (!isOpaqueRef(decisionType)) {
    throw new Error('deriveDecisionId: decisionType must be a non-empty string');
  }
  if (rationale != null && typeof rationale !== 'string') {
    throw new Error('deriveDecisionId: rationale must be a string or null');
  }
  const rationaleForHash = rationale == null ? '' : rationale;
  const hash = contentAddress(
    `decision ${subject} ${actor} ${decisionType} ${rationaleForHash}`,
  );
  return `dec-${hash.slice('sha256:'.length)}`;
}

// ---------------------------------------------------------------------------
// isDecisionId — shape check.
// ---------------------------------------------------------------------------
export function isDecisionId(value) {
  return typeof value === 'string' && /^dec-[0-9a-f]{64}$/.test(value);
}

// ---------------------------------------------------------------------------
// validateDecision — shape-only check; no I/O.
// ---------------------------------------------------------------------------
export function validateDecision(d) {
  if (!d || typeof d !== 'object') {
    return { ok: false, reason: 'decision must be an object' };
  }
  if (!isDecisionId(d.decision_id)) {
    return { ok: false, reason: 'decision_id must be a valid decision_id (dec-<64hex>)' };
  }
  if (!isOpaqueRef(d.subject)) {
    return { ok: false, reason: 'subject must be a non-empty string' };
  }
  if (!isOpaqueRef(d.decision_type)) {
    return { ok: false, reason: 'decision_type must be a non-empty string' };
  }
  if (!isOpaqueRef(d.actor)) {
    return { ok: false, reason: 'actor must be a non-empty string' };
  }
  if (d.rationale != null && (typeof d.rationale !== 'string' || d.rationale.length === 0)) {
    return { ok: false, reason: 'rationale must be a non-empty string when present' };
  }
  if (typeof d.created_at !== 'string' || d.created_at.length === 0) {
    return { ok: false, reason: 'created_at must be a non-empty ISO-8601 string' };
  }
  if (!Number.isInteger(d.record_version) || d.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  if (!Number.isInteger(d.schema_version) || d.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  return { ok: true };
}

export { SUGGESTED_DECISION_TYPES };
