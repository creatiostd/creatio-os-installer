// PO5 — Review model (PO5 public API surface: Review)
// ============================================================================
// Review = judgment-oriented evaluation of an exact Deliverable content
// snapshot (the (deliverableId, content_identity, revision) triple).
//
// PO5 is the horizontal evaluation layer; it does not mutate the
// Deliverable lifecycle, does not write to Work, Evidence, Governance,
// Context, Readiness or Runtime. Review records are immutable
// append-only history (§18/§19, §50).
//
// Storage: records/reviews/<reviewId>.json
// Public surface:
//   - createReview(instanceRoot, input, { now })
//   - getReview(instanceRoot, reviewId)
//   - listReviews(instanceRoot)
//   - evaluateReviewFreshness(instanceRoot, reviewId)
//
// No update, no delete (§19, §50). See CREATIO_OS_PO5_REVIEW_QA_REPORT.md
// for the full contract.

import { join } from 'node:path';
import {
  EVAL_ID_REGEX,
  isValidEvalId,
  evalFilePath,
  evalDirPath,
  ensureEvalDir,
  readEvalFile,
  listEvalIds,
  atomicWriteJson,
  nowStamp,
} from './_reviewQaShared.js';
import { getDeliverable } from './deliverableModel.js';

// ---------------------------------------------------------------------------
// Public error code set (PO5 §10, §54)
// ---------------------------------------------------------------------------

export const REVIEW_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_REVIEW_INVALID',
  INVALID_ID: 'CREATIO_OS_REVIEW_INVALID_ID',
  NOT_FOUND: 'CREATIO_OS_REVIEW_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_REVIEW_ALREADY_EXISTS',
  INVALID_OUTCOME: 'CREATIO_OS_REVIEW_INVALID_OUTCOME',
  INVALID_TARGET: 'CREATIO_OS_REVIEW_INVALID_TARGET',
  TARGET_MISMATCH: 'CREATIO_OS_REVIEW_TARGET_MISMATCH',
  UNSUPPORTED_SCHEMA: 'CREATIO_OS_REVIEW_UNSUPPORTED_SCHEMA',
  CORRUPT_RECORD: 'CREATIO_OS_REVIEW_CORRUPT_RECORD',
});

export const REVIEW_OUTCOMES = Object.freeze([
  'ACCEPT',
  'REVISE',
  'REJECT',
]);

// Shared freshness / target codes (used by both Review and QA).
export const EVAL_ERROR_CODES = Object.freeze({
  CORRUPT_TARGET: 'CREATIO_OS_EVAL_CORRUPT_TARGET',
  FRESHNESS_INVALID: 'CREATIO_OS_EVAL_FRESHNESS_INVALID',
});

const ROOT_DIR = 'records/reviews';

// ---------------------------------------------------------------------------
// Schema (PO5 §22, §26) — server-side validation of the frozen record shape.
// ---------------------------------------------------------------------------

const SUPPORTED_SCHEMA_VERSION = 1;
const SEVERITIES = ['INFO', 'WARNING', 'ERROR'];

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateEvaluator(evaluator, errors, path) {
  if (evaluator === null || evaluator === undefined) return;
  if (!isPlainObject(evaluator)) {
    errors.push(`${path} must be a non-null object or null`);
    return;
  }
  if (typeof evaluator.kind !== 'string' || evaluator.kind.length === 0) {
    errors.push(`${path}.kind must be a non-empty string`);
  }
  if (evaluator.ref !== undefined && typeof evaluator.ref !== 'string') {
    errors.push(`${path}.ref must be a string when present`);
  }
}

function validateFinding(finding, errors, path) {
  if (!isPlainObject(finding)) {
    errors.push(`${path} must be a non-null object`);
    return;
  }
  if (typeof finding.id !== 'string' || finding.id.length === 0) {
    errors.push(`${path}.id must be a non-empty string`);
  }
  if (!SEVERITIES.includes(finding.severity)) {
    errors.push(
      `${path}.severity must be one of ${SEVERITIES.join('|')}`
    );
  }
  if (typeof finding.message !== 'string' || finding.message.length === 0) {
    errors.push(`${path}.message must be a non-empty string`);
  }
  if (finding.subject !== undefined && typeof finding.subject !== 'string') {
    errors.push(`${path}.subject must be a string when present`);
  }
  if (finding.location !== undefined && typeof finding.location !== 'string') {
    errors.push(`${path}.location must be a string when present`);
  }
  if (finding.details !== undefined && !isPlainObject(finding.details)) {
    errors.push(`${path}.details must be a non-null object when present`);
  }
}

function validateCriterion(criterion, errors, path) {
  if (!isPlainObject(criterion)) {
    errors.push(`${path} must be a non-null object`);
    return;
  }
  if (typeof criterion.id !== 'string' || criterion.id.length === 0) {
    errors.push(`${path}.id must be a non-empty string`);
  }
  if (criterion.label !== undefined && typeof criterion.label !== 'string') {
    errors.push(`${path}.label must be a string when present`);
  }
  if (criterion.source !== undefined && typeof criterion.source !== 'string') {
    errors.push(`${path}.source must be a string when present`);
  }
}

function validateCreateInput(input) {
  const errors = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['input must be a non-null object'] };
  }
  if (!isValidEvalId(input.id)) {
    errors.push('id must be a valid kebab-case id (3-64 chars)');
  }
  if (!isValidEvalId(input.deliverableId)) {
    errors.push('deliverableId must be a valid kebab-case id (3-64 chars)');
  }
  if (typeof input.deliverableContentIdentity !== 'string' ||
      !input.deliverableContentIdentity.startsWith('sha256:')) {
    errors.push('deliverableContentIdentity must be a sha256:<64hex> string');
  }
  if (!Number.isInteger(input.deliverableRevision) ||
      input.deliverableRevision < 1) {
    errors.push('deliverableRevision must be an integer >= 1');
  }
  if (!REVIEW_OUTCOMES.includes(input.outcome)) {
    errors.push(`outcome must be one of ${REVIEW_OUTCOMES.join('|')}`);
  }
  if (!Array.isArray(input.criteria)) {
    errors.push('criteria must be an array');
  } else {
    input.criteria.forEach((c, i) => validateCriterion(c, errors, `criteria[${i}]`));
  }
  if (input.findings !== undefined) {
    if (!Array.isArray(input.findings)) {
      errors.push('findings must be an array when present');
    } else {
      input.findings.forEach((f, i) => validateFinding(f, errors, `findings[${i}]`));
    }
  }
  if (input.summary !== undefined && typeof input.summary !== 'string') {
    errors.push('summary must be a string when present');
  }
  validateEvaluator(input.evaluator, errors, 'evaluator');
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

/**
 * Create a new Review record bound to an exact Deliverable content snapshot.
 * The record is immutable once written; no update path exists (§19, §50).
 *
 * @param {string} instanceRoot — client instance root (resolve()-stable)
 * @param {object} input        — { id, deliverableId, deliverableContentIdentity,
 *                                 deliverableRevision, outcome, criteria,
 *                                 findings?, summary?, evaluator? }
 * @param {object} [opts]       — { now?: () => string }
 * @returns {Promise<object>} the persisted Review record
 */
export async function createReview(instanceRoot, input, opts = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('createReview requires an instanceRoot');
    e.code = REVIEW_ERROR_CODES.INVALID;
    throw e;
  }
  const { ok, errors } = validateCreateInput(input);
  if (!ok) {
    // Distinguish outcome vocabulary violation as INVALID_OUTCOME per
    // the closed Review error code set (§10, §54).
    const isOutcomeError = errors.some((m) => m.startsWith('outcome must be'));
    const e = new Error(
      `Review input invalid: ${errors.join('; ')}`
    );
    e.code = isOutcomeError
      ? REVIEW_ERROR_CODES.INVALID_OUTCOME
      : REVIEW_ERROR_CODES.INVALID;
    e.detail = { errors };
    throw e;
  }

  // Resolve the live Deliverable and verify the caller-supplied triple
  // matches the current content snapshot. This is the only targeting
  // rule (§11, §12, §57).
  let deliverable;
  try {
    deliverable = await getDeliverable(instanceRoot, input.deliverableId);
  } catch (err) {
    if (err && err.code === 'CREATIO_OS_DELIVERABLE_NOT_FOUND') {
      const e = new Error(
        `Review target Deliverable '${input.deliverableId}' not found`
      );
      e.code = REVIEW_ERROR_CODES.NOT_FOUND;
      e.detail = { deliverableId: input.deliverableId };
      throw e;
    }
    if (err &&
        (err.code === 'CREATIO_OS_DELIVERABLE_CORRUPT_RECORD' ||
         err.code === 'CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA')) {
      const e = new Error(
        `Review target Deliverable is corrupt or unsupported: ${err.message}`
      );
      e.code = EVAL_ERROR_CODES.CORRUPT_TARGET;
      e.detail = { deliverableId: input.deliverableId, cause: err.code };
      throw e;
    }
    if (err && err.code === 'CREATIO_OS_DELIVERABLE_INVALID_ID') {
      const e = new Error(
        `Review target Deliverable id invalid: ${err.message}`
      );
      e.code = REVIEW_ERROR_CODES.INVALID_TARGET;
      e.detail = { deliverableId: input.deliverableId };
      throw e;
    }
    throw err;
  }

  if (deliverable.content_identity !== input.deliverableContentIdentity) {
    const e = new Error(
      'Review target content_identity does not match current Deliverable'
    );
    e.code = REVIEW_ERROR_CODES.TARGET_MISMATCH;
    e.detail = {
      deliverableId: input.deliverableId,
      expected: deliverable.content_identity,
      received: input.deliverableContentIdentity,
    };
    throw e;
  }
  if (deliverable.revision !== input.deliverableRevision) {
    const e = new Error(
      'Review target revision does not match current Deliverable'
    );
    e.code = REVIEW_ERROR_CODES.TARGET_MISMATCH;
    e.detail = {
      deliverableId: input.deliverableId,
      expected: deliverable.revision,
      received: input.deliverableRevision,
    };
    throw e;
  }

  const filePath = evalFilePath(instanceRoot, ROOT_DIR, input.id);
  const { existsSync } = await import('node:fs');
  if (existsSync(filePath)) {
    const e = new Error(
      `Review record '${input.id}' already exists in instance`
    );
    e.code = REVIEW_ERROR_CODES.ALREADY_EXISTS;
    e.detail = { reviewId: input.id };
    throw e;
  }

  const now = nowStamp(opts.now);
  const record = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    id: input.id,
    deliverableId: input.deliverableId,
    deliverableContentIdentity: input.deliverableContentIdentity,
    deliverableRevision: input.deliverableRevision,
    evaluator: input.evaluator === undefined ? null : input.evaluator,
    criteria: input.criteria,
    outcome: input.outcome,
    findings: input.findings || [],
    summary: input.summary,
    createdAt: now,
  };
  // Strip undefined optionals for clean serialization.
  if (record.summary === undefined) delete record.summary;

  await ensureEvalDir(instanceRoot, ROOT_DIR);
  await atomicWriteJson(filePath, record);
  return record;
}

/**
 * Read a Review record by id. Throws NOT_FOUND if absent,
 * UNSUPPORTED_SCHEMA on a version mismatch, CORRUPT_RECORD on a
 * bad JSON.
 */
export async function getReview(instanceRoot, reviewId) {
  const { parsed, filePath } = await readEvalFile(
    instanceRoot,
    ROOT_DIR,
    reviewId,
    {
      notFoundCode: REVIEW_ERROR_CODES.NOT_FOUND,
      corruptCode: REVIEW_ERROR_CODES.CORRUPT_RECORD,
      unsupportedCode: REVIEW_ERROR_CODES.UNSUPPORTED_SCHEMA,
    }
  );
  if (parsed.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    const e = new Error(
      `Review record '${reviewId}' has unsupported schemaVersion ${parsed.schemaVersion}`
    );
    e.code = REVIEW_ERROR_CODES.UNSUPPORTED_SCHEMA;
    e.detail = { reviewId, filePath, schemaVersion: parsed.schemaVersion };
    throw e;
  }
  return parsed;
}

/**
 * List all Review record ids under records/reviews/. Sorted ascending.
 * Returns [] when the directory does not exist (fresh client).
 */
export async function listReviews(instanceRoot) {
  return listEvalIds(instanceRoot, ROOT_DIR);
}

/**
 * Evaluate freshness of a Review relative to the current Deliverable
 * content snapshot. NEVER mutates the Review record (§56).
 *
 * Returns one of:
 *   - { state: 'CURRENT',   deliverable: {...} }
 *   - { state: 'STALE',     deliverable: {...}, currentContentIdentity, currentRevision }
 *   - { state: 'INVALID',   reason, ... }
 */
export async function evaluateReviewFreshness(instanceRoot, reviewId) {
  let review;
  try {
    review = await getReview(instanceRoot, reviewId);
  } catch (err) {
    if (err && (
      err.code === REVIEW_ERROR_CODES.NOT_FOUND ||
      err.code === REVIEW_ERROR_CODES.CORRUPT_RECORD ||
      err.code === REVIEW_ERROR_CODES.UNSUPPORTED_SCHEMA
    )) {
      return {
        state: 'INVALID',
        reason: err.code,
        reviewId,
      };
    }
    throw err;
  }
  return evaluateFreshnessForReview(instanceRoot, review);
}

// Internal helper used by both evaluateReviewFreshness and any future
// "freshness of a hypothetical review" callers. Pure: never mutates the
// Review record or the Deliverable.
export async function evaluateFreshnessForReview(instanceRoot, review) {
  let deliverable;
  try {
    deliverable = await getDeliverable(instanceRoot, review.deliverableId);
  } catch (err) {
    if (err && err.code === 'CREATIO_OS_DELIVERABLE_NOT_FOUND') {
      return {
        state: 'INVALID',
        reason: 'TARGET_MISSING',
        reviewId: review.id,
        deliverableId: review.deliverableId,
      };
    }
    if (err && (
      err.code === 'CREATIO_OS_DELIVERABLE_CORRUPT_RECORD' ||
      err.code === 'CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA'
    )) {
      return {
        state: 'INVALID',
        reason: 'CORRUPT_TARGET',
        reviewId: review.id,
        deliverableId: review.deliverableId,
        cause: err.code,
      };
    }
    throw err;
  }
  if (deliverable.content_identity !== review.deliverableContentIdentity ||
      deliverable.revision !== review.deliverableRevision) {
    return {
      state: 'STALE',
      reviewId: review.id,
      deliverableId: review.deliverableId,
      currentContentIdentity: deliverable.content_identity,
      currentRevision: deliverable.revision,
      recordedContentIdentity: review.deliverableContentIdentity,
      recordedRevision: review.deliverableRevision,
    };
  }
  return {
    state: 'CURRENT',
    reviewId: review.id,
    deliverableId: review.deliverableId,
    contentIdentity: deliverable.content_identity,
    revision: deliverable.revision,
  };
}

// ---------------------------------------------------------------------------
// Re-exports for QA — share the schema-version and target-validation
// patterns, but the QA module owns its own public surface.
// ---------------------------------------------------------------------------

export {
  EVAL_ID_REGEX,
  ROOT_DIR as REVIEW_ROOT_DIR,
  evalDirPath as reviewDirPath,
};
