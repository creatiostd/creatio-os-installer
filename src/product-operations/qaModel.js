// PO5 — QA model (PO5 public API surface: QA)
// ============================================================================
// QA = contract / rule / completeness validation of an exact Deliverable
// content snapshot (the (deliverableId, content_identity, revision)
// triple). QA evaluates a caller-supplied set of checks and produces a
// deterministic aggregate result.
//
// PO5 is the horizontal evaluation layer; it does not mutate the
// Deliverable lifecycle, does not write to Work, Evidence, Governance,
// Context, Readiness or Runtime. QA records are immutable append-only
// history (§18/§19, §55).
//
// Storage: records/qa/<qaId>.json
// Public surface:
//   - createQaAssessment(instanceRoot, input, { now })
//   - getQaAssessment(instanceRoot, qaId)
//   - listQaAssessments(instanceRoot)
//   - evaluateQaFreshness(instanceRoot, qaId)
//   - aggregateQaChecks(checks)
//
// No update, no delete (§19, §55). See CREATIO_OS_PO5_REVIEW_QA_REPORT.md.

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
import { evaluateFreshnessForReview } from './reviewModel.js';

// ---------------------------------------------------------------------------
// Public error code set (PO5 §10, §54)
// ---------------------------------------------------------------------------

export const QA_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_QA_INVALID',
  INVALID_ID: 'CREATIO_OS_QA_INVALID_ID',
  NOT_FOUND: 'CREATIO_OS_QA_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_QA_ALREADY_EXISTS',
  INVALID_OUTCOME: 'CREATIO_OS_QA_INVALID_OUTCOME',
  INVALID_TARGET: 'CREATIO_OS_QA_INVALID_TARGET',
  TARGET_MISMATCH: 'CREATIO_OS_QA_TARGET_MISMATCH',
  UNSUPPORTED_SCHEMA: 'CREATIO_OS_QA_UNSUPPORTED_SCHEMA',
  CORRUPT_RECORD: 'CREATIO_OS_QA_CORRUPT_RECORD',
});

export const QA_AGGREGATES = Object.freeze([
  'PASS',
  'PASS_WITH_WARNINGS',
  'FAIL',
]);

export const QA_CHECK_RESULTS = Object.freeze([
  'PASS',
  'WARNING',
  'FAIL',
  'NOT_APPLICABLE',
]);

const ROOT_DIR = 'records/qa';
const SUPPORTED_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Aggregation rule (PO5 §24, §58). The ONLY closed rule in PO5 QA.
// NOT_APPLICABLE is excluded from aggregation.
// ---------------------------------------------------------------------------

export function aggregateQaChecks(checks) {
  if (!Array.isArray(checks)) {
    const e = new Error('aggregateQaChecks: checks must be an array');
    e.code = QA_ERROR_CODES.INVALID_OUTCOME;
    throw e;
  }
  for (const c of checks) {
    if (!c || !QA_CHECK_RESULTS.includes(c.result)) {
      const e = new Error(
        `aggregateQaChecks: every check must have result ∈ ${QA_CHECK_RESULTS.join('|')}`
      );
      e.code = QA_ERROR_CODES.INVALID_OUTCOME;
      e.detail = { received: c && c.result };
      throw e;
    }
  }
  let hasWarning = false;
  for (const c of checks) {
    if (c.result === 'FAIL') return 'FAIL';
    if (c.result === 'WARNING') hasWarning = true;
  }
  if (hasWarning) return 'PASS_WITH_WARNINGS';
  return 'PASS';
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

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
  if (!['INFO', 'WARNING', 'ERROR'].includes(finding.severity)) {
    errors.push(`${path}.severity must be one of INFO|WARNING|ERROR`);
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

function validateCheck(check, errors, path) {
  if (!isPlainObject(check)) {
    errors.push(`${path} must be a non-null object`);
    return;
  }
  if (typeof check.id !== 'string' || check.id.length === 0) {
    errors.push(`${path}.id must be a non-empty string`);
  }
  if (!QA_CHECK_RESULTS.includes(check.result)) {
    errors.push(
      `${path}.result must be one of ${QA_CHECK_RESULTS.join('|')}`
    );
  }
  if (check.criterion !== undefined && typeof check.criterion !== 'string') {
    errors.push(`${path}.criterion must be a string when present`);
  }
  if (check.message !== undefined && typeof check.message !== 'string') {
    errors.push(`${path}.message must be a string when present`);
  }
  if (check.details !== undefined && !isPlainObject(check.details)) {
    errors.push(`${path}.details must be a non-null object when present`);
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
  if (!Array.isArray(input.checks)) {
    errors.push('checks must be an array');
  } else {
    input.checks.forEach((c, i) => validateCheck(c, errors, `checks[${i}]`));
  }
  if (input.aggregate !== undefined) {
    if (!QA_AGGREGATES.includes(input.aggregate)) {
      errors.push(
        `aggregate must be one of ${QA_AGGREGATES.join('|')} when present`
      );
    }
  }
  if (input.findings !== undefined) {
    if (!Array.isArray(input.findings)) {
      errors.push('findings must be an array when present');
    } else {
      input.findings.forEach((f, i) => validateFinding(f, errors, `findings[${i}]`));
    }
  }
  validateEvaluator(input.evaluator, errors, 'evaluator');
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

/**
 * Create a new QA assessment bound to an exact Deliverable content snapshot.
 * The record is immutable once written; no update path exists (§19, §55).
 *
 * @param {string} instanceRoot
 * @param {object} input        — { id, deliverableId, deliverableContentIdentity,
 *                                 deliverableRevision, checks, aggregate?,
 *                                 findings?, evaluator? }
 * @param {object} [opts]       — { now?: () => string }
 * @returns {Promise<object>} the persisted QA record (aggregate is filled
 *                            if missing, derived deterministically)
 */
export async function createQaAssessment(instanceRoot, input, opts = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('createQaAssessment requires an instanceRoot');
    e.code = QA_ERROR_CODES.INVALID;
    throw e;
  }
  const { ok, errors } = validateCreateInput(input);
  if (!ok) {
    const isOutcomeError = errors.some(
      (m) => m.startsWith('aggregate must be')
    );
    const e = new Error(`QA input invalid: ${errors.join('; ')}`);
    e.code = isOutcomeError
      ? QA_ERROR_CODES.INVALID_OUTCOME
      : QA_ERROR_CODES.INVALID;
    e.detail = { errors };
    throw e;
  }

  // Verify the supplied aggregate matches the deterministic rule, if given.
  const derivedAggregate = aggregateQaChecks(input.checks);
  if (input.aggregate !== undefined && input.aggregate !== derivedAggregate) {
    const e = new Error(
      `QA aggregate '${input.aggregate}' does not match deterministic rule '${derivedAggregate}'`
    );
    e.code = QA_ERROR_CODES.INVALID_OUTCOME;
    e.detail = { derived: derivedAggregate, supplied: input.aggregate };
    throw e;
  }

  // Target validation (PO5 §11, §12, §57).
  let deliverable;
  try {
    deliverable = await getDeliverable(instanceRoot, input.deliverableId);
  } catch (err) {
    if (err && err.code === 'CREATIO_OS_DELIVERABLE_NOT_FOUND') {
      const e = new Error(
        `QA target Deliverable '${input.deliverableId}' not found`
      );
      e.code = QA_ERROR_CODES.NOT_FOUND;
      e.detail = { deliverableId: input.deliverableId };
      throw e;
    }
    if (err &&
        (err.code === 'CREATIO_OS_DELIVERABLE_CORRUPT_RECORD' ||
         err.code === 'CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA')) {
      const e = new Error(
        `QA target Deliverable is corrupt or unsupported: ${err.message}`
      );
      e.code = 'CREATIO_OS_EVAL_CORRUPT_TARGET';
      e.detail = { deliverableId: input.deliverableId, cause: err.code };
      throw e;
    }
    if (err && err.code === 'CREATIO_OS_DELIVERABLE_INVALID_ID') {
      const e = new Error(
        `QA target Deliverable id invalid: ${err.message}`
      );
      e.code = QA_ERROR_CODES.INVALID_TARGET;
      e.detail = { deliverableId: input.deliverableId };
      throw e;
    }
    throw err;
  }
  if (deliverable.content_identity !== input.deliverableContentIdentity) {
    const e = new Error(
      'QA target content_identity does not match current Deliverable'
    );
    e.code = QA_ERROR_CODES.TARGET_MISMATCH;
    e.detail = {
      deliverableId: input.deliverableId,
      expected: deliverable.content_identity,
      received: input.deliverableContentIdentity,
    };
    throw e;
  }
  if (deliverable.revision !== input.deliverableRevision) {
    const e = new Error(
      'QA target revision does not match current Deliverable'
    );
    e.code = QA_ERROR_CODES.TARGET_MISMATCH;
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
      `QA record '${input.id}' already exists in instance`
    );
    e.code = QA_ERROR_CODES.ALREADY_EXISTS;
    e.detail = { qaId: input.id };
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
    checks: input.checks,
    aggregate: derivedAggregate,
    findings: input.findings || [],
    createdAt: now,
  };

  await ensureEvalDir(instanceRoot, ROOT_DIR);
  await atomicWriteJson(filePath, record);
  return record;
}

/**
 * Read a QA record by id.
 */
export async function getQaAssessment(instanceRoot, qaId) {
  const { parsed, filePath } = await readEvalFile(
    instanceRoot,
    ROOT_DIR,
    qaId,
    {
      notFoundCode: QA_ERROR_CODES.NOT_FOUND,
      corruptCode: QA_ERROR_CODES.CORRUPT_RECORD,
      unsupportedCode: QA_ERROR_CODES.UNSUPPORTED_SCHEMA,
    }
  );
  if (parsed.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    const e = new Error(
      `QA record '${qaId}' has unsupported schemaVersion ${parsed.schemaVersion}`
    );
    e.code = QA_ERROR_CODES.UNSUPPORTED_SCHEMA;
    e.detail = { qaId, filePath, schemaVersion: parsed.schemaVersion };
    throw e;
  }
  return parsed;
}

/**
 * List all QA record ids under records/qa/. Sorted ascending.
 * Returns [] when the directory does not exist (fresh client).
 */
export async function listQaAssessments(instanceRoot) {
  return listEvalIds(instanceRoot, ROOT_DIR);
}

/**
 * Evaluate freshness of a QA record against the current Deliverable
 * content snapshot. Never mutates the record (§56).
 */
export async function evaluateQaFreshness(instanceRoot, qaId) {
  let qa;
  try {
    qa = await getQaAssessment(instanceRoot, qaId);
  } catch (err) {
    if (err && (
      err.code === QA_ERROR_CODES.NOT_FOUND ||
      err.code === QA_ERROR_CODES.CORRUPT_RECORD ||
      err.code === QA_ERROR_CODES.UNSUPPORTED_SCHEMA
    )) {
      return { state: 'INVALID', reason: err.code, qaId };
    }
    throw err;
  }
  // Reuse the Review freshness helper — the (deliverableId,
  // content_identity, revision) targeting rule is identical.
  return evaluateFreshnessForReview(instanceRoot, {
    id: qa.id,
    deliverableId: qa.deliverableId,
    deliverableContentIdentity: qa.deliverableContentIdentity,
    deliverableRevision: qa.deliverableRevision,
  });
}

export { EVAL_ID_REGEX, ROOT_DIR as QA_ROOT_DIR };
