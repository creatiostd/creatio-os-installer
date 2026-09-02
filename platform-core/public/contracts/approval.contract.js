// W10 — Platform Core / Public / Contracts / Approval
// ============================================================================
// Generic contract for a "candidate approval" — the AUTHORIZATION
// record that binds an actor to the EXACT content_identity of a
// candidate. An approval is SEPARATE from a decision:
//
//   - decision:  WHY / WHAT WAS DECIDED (human/policy judgment)
//   - approval:  AUTHORIZATION / GATE SATISFACTION (binding to a
//                specific candidate identity)
//
// W10 INVARIANTS (binding):
//   - An approval Binds to the candidate_id AND the candidate's
//     content_identity (sha256:<64hex>). Promotion MUST verify
//     that the current candidate's content_identity matches what
//     the approval was issued for. A stale approval cannot
//     authorize a new content_identity (stale-approval protection).
//   - An approval does NOT mutate evidence. It is its own record.
//   - Approvals live under records/approvals/. They are
//     CLIENT-OWNED.
//   - Approval identity is content-derived from
//     (candidate_id, content_identity, actor, scope). A retry with
//     the same inputs produces the same id (idempotency).
//   - Different actor -> distinct approval identity.
//   - Different candidate_id -> distinct approval identity.
//   - Different content_identity -> distinct approval identity.
//   - `created_at` is NOT in the identity hash (idempotency on retry).
//
// Core does NOT know:
//   - the meaning of "scope" beyond it being an opaque string
//   - whether the scope is satisfied (interpreters may check)
//   - how the approval is presented to a human reviewer
//
// Concepts exposed:
//   - approval_id: opaque id, content-derived (see deriveApprovalId).
//   - candidate_id: opaque ref to a context-candidate.
//   - content_identity: sha256:<64hex>. The exact content identity
//                      being approved. Stale-approval protection
//                      uses this to detect drift.
//   - actor: opaque actor id.
//   - scope: opaque string describing the approval scope
//           (e.g. "canonical-context-promotion"). Must be a
//           non-empty string when present.
//   - created_at: ISO-8601 timestamp. NOT in the identity hash.
//   - record_version: integer >= 1.
//   - schema_version: pinned, currently 1.

import {
  isOpaqueRef,
} from '../types/approval-gate.js';
import {
  isContentAddress,
  contentAddress,
} from '../types/identity.js';
import { isCandidateId } from './context-candidate.contract.js';

export const APPROVAL_CONTRACT = Object.freeze({
  id: 'approval',
  version: '0.1.0-experimental',
  description:
    'Generic contract for a candidate approval. Binds an actor to ' +
    'the exact candidate content_identity. Lives under ' +
    'records/approvals/. Approvals do not promote by themselves; ' +
    'they authorize a separate promotion operation.',
});

// ---------------------------------------------------------------------------
// deriveApprovalId — content-derived, idempotent.
// Binds: candidate_id, content_identity, actor, scope.
// `created_at` is intentionally NOT in the hash (idempotency on retry).
// ---------------------------------------------------------------------------
export function deriveApprovalId(candidateId, contentIdentity, actor, scope) {
  if (!isCandidateId(candidateId)) {
    throw new Error('deriveApprovalId: candidateId must be a valid candidate_id');
  }
  if (!isContentAddress(contentIdentity)) {
    throw new Error('deriveApprovalId: contentIdentity must be sha256:<64hex>');
  }
  if (!isOpaqueRef(actor)) {
    throw new Error('deriveApprovalId: actor must be a non-empty string');
  }
  if (scope != null && !isOpaqueRef(scope)) {
    throw new Error('deriveApprovalId: scope must be a non-empty string or null');
  }
  const scopeForHash = scope == null ? '' : scope;
  const hash = contentAddress(
    `approval ${candidateId} ${contentIdentity} ${actor} ${scopeForHash}`,
  );
  return `appr-${hash.slice('sha256:'.length)}`;
}

// ---------------------------------------------------------------------------
// isApprovalId — shape check.
// ---------------------------------------------------------------------------
export function isApprovalId(value) {
  return typeof value === 'string' && /^appr-[0-9a-f]{64}$/.test(value);
}

// ---------------------------------------------------------------------------
// validateApproval — shape-only check; no I/O.
// ---------------------------------------------------------------------------
export function validateApproval(a) {
  if (!a || typeof a !== 'object') {
    return { ok: false, reason: 'approval must be an object' };
  }
  if (!isApprovalId(a.approval_id)) {
    return { ok: false, reason: 'approval_id must be a valid approval_id (appr-<64hex>)' };
  }
  if (!isCandidateId(a.candidate_id)) {
    return { ok: false, reason: 'candidate_id must be a valid candidate_id' };
  }
  if (!isContentAddress(a.content_identity)) {
    return { ok: false, reason: 'content_identity must be sha256:<64hex>' };
  }
  if (!isOpaqueRef(a.actor)) {
    return { ok: false, reason: 'actor must be a non-empty string' };
  }
  if (a.scope != null && (typeof a.scope !== 'string' || a.scope.length === 0)) {
    return { ok: false, reason: 'scope must be a non-empty string when present' };
  }
  if (typeof a.created_at !== 'string' || a.created_at.length === 0) {
    return { ok: false, reason: 'created_at must be a non-empty ISO-8601 string' };
  }
  if (!Number.isInteger(a.record_version) || a.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  if (!Number.isInteger(a.schema_version) || a.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  return { ok: true };
}
