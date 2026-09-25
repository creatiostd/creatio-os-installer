// P5-WU3 — Canonical execution authorization projection
// ============================================================================
// Read-only bridge from canonical Product Operations evidence to Execution
// Control authorization. This module NEVER persists business state.
//
// Authority remains where it already lives:
//   Review      -> product-operations/reviewModel.js
//   Deliverable -> product-operations/deliverableModel.js
//   Work        -> product-operations/workModel.js
//   Readiness   -> product-operations/readiness.js (caller projection)
//   Governance  -> authority-specific verifier, only when explicitly scoped
//
// A Review ACCEPT is eligible only for the protected operation explicitly
// bound to that reviewed Deliverable. Human classification alone is not
// trusted provenance: human-required operations also need a trusted verifier.
// ============================================================================

import {
  evaluateReviewFreshness,
  getReview,
} from '../../product-operations/reviewModel.js';
import { getDeliverable } from '../../product-operations/deliverableModel.js';
import { getWork } from '../../product-operations/workModel.js';

export const AUTHORIZATION_VERSION = 'v1';

export const AUTHORIZATION_DENIAL_CODES = Object.freeze({
  INVALID_INPUT: 'CREATIO_AUTHORIZATION_INVALID_INPUT',
  READINESS_INVALID: 'CREATIO_AUTHORIZATION_READINESS_INVALID',
  READINESS_BLOCKED: 'CREATIO_AUTHORIZATION_READINESS_BLOCKED',
  REVIEW_REQUIRED: 'CREATIO_AUTHORIZATION_REVIEW_REQUIRED',
  REVIEW_INVALID: 'CREATIO_AUTHORIZATION_REVIEW_INVALID',
  REVIEW_NOT_ACCEPTED: 'CREATIO_AUTHORIZATION_REVIEW_NOT_ACCEPTED',
  REVIEW_STALE: 'CREATIO_AUTHORIZATION_REVIEW_STALE',
  OPERATION_TARGET_MISMATCH: 'CREATIO_AUTHORIZATION_OPERATION_TARGET_MISMATCH',
  WORK_BINDING_MISMATCH: 'CREATIO_AUTHORIZATION_WORK_BINDING_MISMATCH',
  WORK_INVALID: 'CREATIO_AUTHORIZATION_WORK_INVALID',
  HUMAN_REVIEW_REQUIRED: 'CREATIO_AUTHORIZATION_HUMAN_REVIEW_REQUIRED',
  HUMAN_EVALUATOR_REQUIRED: 'CREATIO_AUTHORIZATION_HUMAN_EVALUATOR_REQUIRED',
  HUMAN_PROVENANCE_REQUIRED: 'CREATIO_AUTHORIZATION_HUMAN_PROVENANCE_REQUIRED',
  HUMAN_PROVENANCE_UNVERIFIED: 'CREATIO_AUTHORIZATION_HUMAN_PROVENANCE_UNVERIFIED',
  GOVERNANCE_SCOPE_MISMATCH: 'CREATIO_AUTHORIZATION_GOVERNANCE_SCOPE_MISMATCH',
  GOVERNANCE_EVIDENCE_REQUIRED: 'CREATIO_AUTHORIZATION_GOVERNANCE_EVIDENCE_REQUIRED',
  GOVERNANCE_EVIDENCE_UNVERIFIED: 'CREATIO_AUTHORIZATION_GOVERNANCE_EVIDENCE_UNVERIFIED',
});

const issuedAuthorizationResults = new WeakSet();
const ALLOWABLE_READINESS_STATES = new Set(['READY', 'READY_WITH_GAPS']);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function normalizeOperation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!isNonEmptyString(value.operationId)) return null;
  if (!isNonEmptyString(value.scope)) return null;
  if (!isNonEmptyString(value.deliverableId)) return null;
  if (typeof value.reviewRequired !== 'boolean') return null;
  if (typeof value.humanRequired !== 'boolean') return null;
  if (
    value.governanceAuthority !== undefined
    && value.governanceAuthority !== null
    && !isNonEmptyString(value.governanceAuthority)
  ) return null;

  return Object.freeze({
    operationId: value.operationId,
    scope: value.scope,
    deliverableId: value.deliverableId,
    reviewRequired: value.reviewRequired,
    humanRequired: value.humanRequired,
    ...(value.governanceAuthority
      ? { governanceAuthority: value.governanceAuthority }
      : {}),
  });
}

function issueResult({
  allowed,
  denialCode,
  denialReason,
  protectedOperationRef,
  workId,
  workRevision,
  readinessRef,
  reviewRef,
  governanceRef,
  humanGateProvenanceRef,
  reviewTarget,
  deciderKind,
}) {
  const evidenceRefs = Object.freeze({
    ...(isNonEmptyString(readinessRef) ? { readiness_ref: readinessRef } : {}),
    ...(isNonEmptyString(reviewRef) ? { review_ref: reviewRef } : {}),
    ...(isNonEmptyString(governanceRef) ? { governance_ref: governanceRef } : {}),
    ...(isNonEmptyString(humanGateProvenanceRef)
      ? { human_gate_provenance_ref: humanGateProvenanceRef }
      : {}),
  });

  const result = Object.freeze({
    authorizationVersion: AUTHORIZATION_VERSION,
    allowed: Boolean(allowed),
    decision: allowed ? 'APPROVED' : 'DENIED',
    ...(denialCode ? { denialCode } : {}),
    ...(denialReason ? { denialReason } : {}),
    protectedOperationRef,
    workId,
    ...(Number.isInteger(workRevision) ? { workRevision } : {}),
    evidenceRefs,
    ...(reviewTarget ? { reviewTarget: Object.freeze({ ...reviewTarget }) } : {}),
    ...(deciderKind ? { deciderKind } : {}),
    // P5-WU2 compatibility projection. This is a reference to canonical
    // evidence, not a new persisted approval record.
    ...(isNonEmptyString(reviewRef)
      ? { evidenceRef: reviewRef }
      : isNonEmptyString(governanceRef)
        ? { evidenceRef: governanceRef }
        : isNonEmptyString(humanGateProvenanceRef)
          ? { evidenceRef: humanGateProvenanceRef }
          : {}),
  });
  issuedAuthorizationResults.add(result);
  return result;
}

function deny(input, code, reason, extra = {}) {
  return issueResult({
    allowed: false,
    denialCode: code,
    denialReason: reason,
    ...input,
    ...extra,
  });
}

/**
 * True only for result objects actually emitted by this module in the current
 * process. Admission uses this to reject inline/fabricated authorization
 * objects even when their visible fields imitate AUTHORIZATION_RESULT_V1.
 */
export function isCanonicalAuthorizationResult(value) {
  return Boolean(value && typeof value === 'object' && issuedAuthorizationResults.has(value));
}

/**
 * Evaluate a bounded protected operation from canonical references.
 *
 * The trusted verifier callbacks are integration trust boundaries, not
 * persistence authorities. They must verify externally issued provenance and
 * scoped Governance evidence; a truthy inline claim is intentionally
 * insufficient.
 */
export async function evaluateExecutionAuthorization({
  instanceRoot,
  workId,
  protectedOperationRef,
  readinessProjection,
  readinessRef,
  reviewRef,
  humanGateProvenanceRef,
  trustedHumanGateVerifier,
  governanceRef,
  trustedGovernanceVerifier,
} = {}) {
  const operation = normalizeOperation(protectedOperationRef);
  const base = {
    protectedOperationRef: operation,
    workId,
    readinessRef,
    reviewRef,
    governanceRef,
    humanGateProvenanceRef,
  };

  if (!isNonEmptyString(instanceRoot) || !isNonEmptyString(workId) || !operation) {
    return deny(base, AUTHORIZATION_DENIAL_CODES.INVALID_INPUT,
      'Authorization requires instanceRoot, workId, and an explicit protected operation identity/scope/deliverable binding.');
  }

  if (
    !readinessProjection
    || typeof readinessProjection !== 'object'
    || readinessProjection.workId !== workId
    || !isNonEmptyString(readinessProjection.status)
  ) {
    return deny(base, AUTHORIZATION_DENIAL_CODES.READINESS_INVALID,
      'Current Product Operations readiness projection is missing, invalid, or bound to a different Work.');
  }
  if (!ALLOWABLE_READINESS_STATES.has(readinessProjection.status)) {
    return deny(base, AUTHORIZATION_DENIAL_CODES.READINESS_BLOCKED,
      `Readiness state '${readinessProjection.status}' does not permit the protected operation.`);
  }

  let review = null;
  let deliverable = null;
  let reviewTarget = null;

  if (operation.reviewRequired) {
    if (!isNonEmptyString(reviewRef)) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.REVIEW_REQUIRED,
        'This protected operation requires a canonical persisted Review reference.');
    }

    try {
      review = await getReview(instanceRoot, reviewRef);
    } catch (error) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.REVIEW_INVALID,
        `Canonical Review '${reviewRef}' is missing, corrupt, unsupported, or unreadable.`, {
          denialDetail: error?.code,
        });
    }

    if (review.outcome !== 'ACCEPT') {
      return deny(base, AUTHORIZATION_DENIAL_CODES.REVIEW_NOT_ACCEPTED,
        `Review outcome '${review.outcome}' does not authorize the next protected action.`);
    }

    const freshness = await evaluateReviewFreshness(instanceRoot, reviewRef);
    if (freshness.state !== 'CURRENT') {
      return deny(base,
        freshness.state === 'STALE'
          ? AUTHORIZATION_DENIAL_CODES.REVIEW_STALE
          : AUTHORIZATION_DENIAL_CODES.REVIEW_INVALID,
        `Review '${reviewRef}' is ${freshness.state}; CURRENT review evidence is required.`);
    }

    try {
      deliverable = await getDeliverable(instanceRoot, review.deliverableId);
    } catch {
      return deny(base, AUTHORIZATION_DENIAL_CODES.REVIEW_INVALID,
        `Review target Deliverable '${review.deliverableId}' cannot be resolved.`);
    }

    reviewTarget = {
      deliverableId: review.deliverableId,
      deliverableContentIdentity: review.deliverableContentIdentity,
      deliverableRevision: review.deliverableRevision,
    };

    if (operation.deliverableId !== review.deliverableId) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.OPERATION_TARGET_MISMATCH,
        `Protected operation target '${operation.deliverableId}' does not match reviewed Deliverable '${review.deliverableId}'.`,
        { reviewTarget });
    }
    if (deliverable.workId !== workId) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.WORK_BINDING_MISMATCH,
        `Reviewed Deliverable belongs to Work '${deliverable.workId}', not requested Work '${workId}'.`,
        { reviewTarget });
    }
  }

  let work;
  try {
    work = await getWork(instanceRoot, workId);
  } catch {
    return deny(base, AUTHORIZATION_DENIAL_CODES.WORK_INVALID,
      `Current Work '${workId}' cannot be resolved.`, { reviewTarget });
  }

  if (operation.humanRequired) {
    if (!operation.reviewRequired || !review) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.HUMAN_REVIEW_REQUIRED,
        'Human-required authorization needs canonical Review evidence in this P5-WU3 path.',
        { workRevision: work.revision, reviewTarget });
    }
    if (!review.evaluator || review.evaluator.kind !== 'human') {
      return deny(base, AUTHORIZATION_DENIAL_CODES.HUMAN_EVALUATOR_REQUIRED,
        'Human-required authorization needs Review evaluator.kind === human.',
        { workRevision: work.revision, reviewTarget });
    }
    if (!isNonEmptyString(humanGateProvenanceRef) || typeof trustedHumanGateVerifier !== 'function') {
      return deny(base, AUTHORIZATION_DENIAL_CODES.HUMAN_PROVENANCE_REQUIRED,
        'Trusted human-gate provenance and verifier are required; evaluator.kind alone is insufficient.',
        { workRevision: work.revision, reviewTarget, deciderKind: 'human' });
    }

    let humanVerification;
    try {
      humanVerification = await trustedHumanGateVerifier({
        instanceRoot,
        provenanceRef: humanGateProvenanceRef,
        protectedOperationRef: operation,
        work,
        deliverable,
        review,
      });
    } catch {
      humanVerification = null;
    }
    if (
      !humanVerification
      || humanVerification.verified !== true
      || humanVerification.provenanceRef !== humanGateProvenanceRef
    ) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.HUMAN_PROVENANCE_UNVERIFIED,
        'Trusted human-gate provenance could not be verified.',
        { workRevision: work.revision, reviewTarget, deciderKind: 'human' });
    }
  }

  if (operation.governanceAuthority) {
    if (!isNonEmptyString(governanceRef) || typeof trustedGovernanceVerifier !== 'function') {
      return deny(base, AUTHORIZATION_DENIAL_CODES.GOVERNANCE_EVIDENCE_REQUIRED,
        `Protected operation requires scoped Governance authority '${operation.governanceAuthority}'.`,
        { workRevision: work.revision, reviewTarget, deciderKind: operation.humanRequired ? 'human' : undefined });
    }
    let governanceVerification;
    try {
      governanceVerification = await trustedGovernanceVerifier({
        instanceRoot,
        governanceRef,
        authority: operation.governanceAuthority,
        protectedOperationRef: operation,
        work,
        deliverable,
        review,
      });
    } catch {
      governanceVerification = null;
    }
    if (
      !governanceVerification
      || governanceVerification.verified !== true
      || governanceVerification.governanceRef !== governanceRef
      || governanceVerification.authority !== operation.governanceAuthority
    ) {
      return deny(base, AUTHORIZATION_DENIAL_CODES.GOVERNANCE_EVIDENCE_UNVERIFIED,
        `Scoped Governance evidence for '${operation.governanceAuthority}' could not be verified.`,
        { workRevision: work.revision, reviewTarget, deciderKind: operation.humanRequired ? 'human' : undefined });
    }
  } else if (isNonEmptyString(governanceRef)) {
    return deny(base, AUTHORIZATION_DENIAL_CODES.GOVERNANCE_SCOPE_MISMATCH,
      'Governance evidence was supplied for an operation that declares no Governance authority scope.',
      { workRevision: work.revision, reviewTarget, deciderKind: operation.humanRequired ? 'human' : undefined });
  }

  return issueResult({
    allowed: true,
    protectedOperationRef: operation,
    workId,
    workRevision: work.revision,
    readinessRef,
    reviewRef,
    governanceRef,
    humanGateProvenanceRef,
    reviewTarget,
    deciderKind: operation.humanRequired ? 'human' : undefined,
  });
}

/**
 * Adapter for the existing P5-WU2 Admission provider contract. It deliberately
 * consumes Admission's already-computed Work + Readiness projection and emits
 * only a branded AUTHORIZATION_RESULT_V1 object.
 */
export function createCanonicalAuthorizationProvider({
  instanceRoot,
  protectedOperationRef,
  readinessRef,
  reviewRef,
  humanGateProvenanceRef,
  trustedHumanGateVerifier,
  governanceRef,
  trustedGovernanceVerifier,
} = {}) {
  return async function canonicalAuthorizationProvider({ work, readiness } = {}) {
    return evaluateExecutionAuthorization({
      instanceRoot,
      workId: work?.workId,
      protectedOperationRef,
      readinessProjection: readiness,
      readinessRef,
      reviewRef,
      humanGateProvenanceRef,
      trustedHumanGateVerifier,
      governanceRef,
      trustedGovernanceVerifier,
    });
  };
}
