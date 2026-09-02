// W10 — Platform Core / Public / Contracts / Promotion Record
// ============================================================================
// Generic contract for a "promotion record" — the durable historical
// record that a specific approved candidate version was promoted
// into a specific canonical-context slot. Promotion records live
// under records/context/history/.
//
// W10 INVARIANTS (binding):
//   - A promotion record is the IMMUTABLE record of a single
//     successful promotion. Once written, it is not edited.
//   - A promotion record Binds:
//       * the promoted candidate_id
//       * the promoted content_identity (sha256:<64hex>)
//       * the approval_id that authorized the promotion
//       * the canonical target (semantic path) that was written to
//       * the prior canonical content_identity (if any) so that
//         history is reconstructable without an external DB
//   - Promotion identity is content-derived from
//     (candidate_id, content_identity, approval_id, target,
//     promoted_at). A retry of the same promotion (idempotency
//     case) produces the same id and does NOT create a duplicate
//     history entry.
//   - `promoted_at` IS in the identity hash (a real promotion
//     happened at a specific time). The retry that the user
//     asked about would either share promoted_at (idempotent)
//     or be a new promotion at a new time (a new history entry).
//     The W10 promotion orchestrator enforces idempotency by
//     refusing to write a promotion record whose identity
//     already exists.
//
// Concepts exposed:
//   - promotion_id: opaque id, content-derived.
//   - candidate_id: the candidate that was promoted.
//   - content_identity: sha256:<64hex> of the promoted body.
//   - approval_id: the approval that authorized the promotion.
//   - target: the canonical-context path that was written to
//             (e.g. "brand/context.md"). Generic to Core.
//   - prior_content_identity: sha256:<64hex> | null. The content
//                             identity that occupied the slot
//                             before this promotion, or null if
//                             the slot was previously empty.
//   - promoted_at: ISO-8601 timestamp. IS in the identity hash.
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
import { isApprovalId } from './approval.contract.js';

export const PROMOTION_RECORD_CONTRACT = Object.freeze({
  id: 'promotion-record',
  version: '0.1.0-experimental',
  description:
    'Generic contract for an immutable promotion record. Written to ' +
    'records/context/history/ on each successful promotion. ' +
    'Promotion records are never edited in place.',
});

// ---------------------------------------------------------------------------
// derivePromotionId — content-derived, includes promoted_at.
// Binds: candidate_id, content_identity, approval_id, target, promoted_at.
// ---------------------------------------------------------------------------
export function derivePromotionId(candidateId, contentIdentity, approvalId, target, promotedAt) {
  if (!isCandidateId(candidateId)) {
    throw new Error('derivePromotionId: candidateId must be a valid candidate_id');
  }
  if (!isContentAddress(contentIdentity)) {
    throw new Error('derivePromotionId: contentIdentity must be sha256:<64hex>');
  }
  if (!isApprovalId(approvalId)) {
    throw new Error('derivePromotionId: approvalId must be a valid approval_id');
  }
  if (!isOpaqueRef(target)) {
    throw new Error('derivePromotionId: target must be a non-empty string');
  }
  if (!isOpaqueRef(promotedAt)) {
    throw new Error('derivePromotionId: promotedAt must be a non-empty ISO-8601 string');
  }
  const hash = contentAddress(
    `promotion ${candidateId} ${contentIdentity} ${approvalId} ${target} ${promotedAt}`,
  );
  return `promo-${hash.slice('sha256:'.length)}`;
}

// ---------------------------------------------------------------------------
// isPromotionId — shape check.
// ---------------------------------------------------------------------------
export function isPromotionId(value) {
  return typeof value === 'string' && /^promo-[0-9a-f]{64}$/.test(value);
}

// ---------------------------------------------------------------------------
// validatePromotionRecord — shape-only check; no I/O.
// ---------------------------------------------------------------------------
export function validatePromotionRecord(p) {
  if (!p || typeof p !== 'object') {
    return { ok: false, reason: 'promotion record must be an object' };
  }
  if (!isPromotionId(p.promotion_id)) {
    return { ok: false, reason: 'promotion_id must be a valid promotion_id (promo-<64hex>)' };
  }
  if (!isCandidateId(p.candidate_id)) {
    return { ok: false, reason: 'candidate_id must be a valid candidate_id' };
  }
  if (!isContentAddress(p.content_identity)) {
    return { ok: false, reason: 'content_identity must be sha256:<64hex>' };
  }
  if (!isApprovalId(p.approval_id)) {
    return { ok: false, reason: 'approval_id must be a valid approval_id' };
  }
  if (!isOpaqueRef(p.target)) {
    return { ok: false, reason: 'target must be a non-empty string' };
  }
  if (p.prior_content_identity != null && !isContentAddress(p.prior_content_identity)) {
    return { ok: false, reason: 'prior_content_identity must be sha256:<64hex> or null' };
  }
  if (typeof p.promoted_at !== 'string' || p.promoted_at.length === 0) {
    return { ok: false, reason: 'promoted_at must be a non-empty ISO-8601 string' };
  }
  if (!Number.isInteger(p.record_version) || p.record_version < 1) {
    return { ok: false, reason: 'record_version must be an integer >= 1' };
  }
  if (!Number.isInteger(p.schema_version) || p.schema_version < 1) {
    return { ok: false, reason: 'schema_version must be an integer >= 1' };
  }
  return { ok: true };
}
