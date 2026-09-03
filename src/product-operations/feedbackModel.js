// PO6 — Operational Feedback model (PO6 public API surface: Feedback)
// ============================================================================
// Operational Feedback = durable, immutable, append-only source-of-truth
// record that an explicit human or system author has recorded about a
// Work, optionally attached to a Deliverable / Review / QA subject.
//
// PO6 is the feedback-source history layer; it does NOT promote Feedback
// to Evidence, Context, Memory, or Learning-snapshots. It does not
// mutate Work, Deliverable, Review, QA, Binding, Readiness, Governance,
// or Runtime.
//
// Storage: records/operational-feedback/<feedbackId>.json
// Public surface:
//   - createOperationalFeedback(instanceRoot, input, { now })
//   - getOperationalFeedback(instanceRoot, feedbackId)
//   - listOperationalFeedbacks(instanceRoot)
//
// No update, no delete (§19, §55, §46). See
// CREATIO_OS_PO6_LEARNING_FEEDBACK_REPORT.md for the full contract.

import {
  FEEDBACK_ID_REGEX,
  isValidFeedbackId,
  feedbackFilePath,
  feedbackDirPath,
  ensureFeedbackDir,
  readFeedbackFile,
  listFeedbackIds,
  atomicWriteJson,
  nowStamp,
} from './_learningFeedbackShared.js';
import { getWork } from './workModel.js';

// ---------------------------------------------------------------------------
// Public error code set (PO6 §10, §54)
// ---------------------------------------------------------------------------

export const FEEDBACK_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_FEEDBACK_INVALID',
  INVALID_ID: 'CREATIO_OS_FEEDBACK_INVALID_ID',
  NOT_FOUND: 'CREATIO_OS_FEEDBACK_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_FEEDBACK_ALREADY_EXISTS',
  INVALID_TARGET: 'CREATIO_OS_FEEDBACK_INVALID_TARGET',
  CORRUPT_RECORD: 'CREATIO_OS_FEEDBACK_CORRUPT_RECORD',
  UNSUPPORTED_SCHEMA: 'CREATIO_OS_FEEDBACK_UNSUPPORTED_SCHEMA',
});

const ROOT_DIR = 'records/operational-feedback';
const SUPPORTED_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Schema validation (PO6 §25)
// ---------------------------------------------------------------------------

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateAuthor(author, errors, path) {
  if (author === null || author === undefined) return;
  if (!isPlainObject(author)) {
    errors.push(`${path} must be a non-null object or null`);
    return;
  }
  if (typeof author.kind !== 'string' || author.kind.length === 0) {
    errors.push(`${path}.kind must be a non-empty string`);
  }
  if (author.ref !== undefined && typeof author.ref !== 'string') {
    errors.push(`${path}.ref must be a string when present`);
  }
}

function validateSubjectRef(subjectRef, errors, path) {
  if (subjectRef === null || subjectRef === undefined) return;
  if (!isPlainObject(subjectRef)) {
    errors.push(`${path} must be a non-null object or null`);
    return;
  }
  const allowedKeys = ['deliverableId', 'reviewId', 'qaId'];
  const presentKeys = Object.keys(subjectRef);
  if (presentKeys.length === 0) {
    errors.push(`${path} must contain at least one of ${allowedKeys.join('|')}`);
    return;
  }
  for (const key of presentKeys) {
    if (!allowedKeys.includes(key)) {
      errors.push(`${path}.${key} is not an allowed subject reference`);
      continue;
    }
    if (typeof subjectRef[key] !== 'string' || subjectRef[key].length === 0) {
      errors.push(`${path}.${key} must be a non-empty string`);
    }
  }
}

function validateCreateInput(input) {
  const errors = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['input must be a non-null object'] };
  }
  if (!isValidFeedbackId(input.id)) {
    errors.push('id must be a valid kebab-case id (1-64 chars)');
  }
  if (typeof input.workId !== 'string' || !isValidFeedbackId(input.workId)) {
    errors.push('workId must be a valid kebab-case id');
  }
  if (typeof input.category !== 'string' || input.category.length === 0) {
    errors.push('category must be a non-empty string');
  }
  if (typeof input.statement !== 'string' || input.statement.length === 0) {
    errors.push('statement must be a non-empty string');
  }
  validateSubjectRef(input.subjectRef, errors, 'subjectRef');
  validateAuthor(input.author, errors, 'author');
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

/**
 * Create a new Operational Feedback record attached to a Work.
 * The record is immutable once written; no update path exists.
 *
 * @param {string} instanceRoot
 * @param {object} input        — { id, workId, subjectRef?, category,
 *                                 statement, author? }
 * @param {object} [opts]       — { now?: () => string }
 * @returns {Promise<object>} the persisted Feedback record
 */
export async function createOperationalFeedback(instanceRoot, input, opts = {}) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    const e = new Error('createOperationalFeedback requires an instanceRoot');
    e.code = FEEDBACK_ERROR_CODES.INVALID;
    throw e;
  }
  const { ok, errors } = validateCreateInput(input);
  if (!ok) {
    const e = new Error(`Feedback input invalid: ${errors.join('; ')}`);
    e.code = FEEDBACK_ERROR_CODES.INVALID;
    e.detail = { errors };
    throw e;
  }

  // Verify the target Work exists (PO6 §33 target check).
  // PO6 only writes Feedback; if the Work is missing, the call is
  // rejected as INVALID_TARGET (the Feedback would otherwise dangle).
  let work;
  try {
    work = await getWork(instanceRoot, input.workId);
  } catch (err) {
    if (err && (
      err.code === 'CREATIO_OS_WORK_NOT_FOUND' ||
      err.code === 'CREATIO_OS_WORK_INVALID_ID'
    )) {
      const e = new Error(
        `Feedback target Work '${input.workId}' not found`
      );
      e.code = FEEDBACK_ERROR_CODES.INVALID_TARGET;
      e.detail = { workId: input.workId, cause: err.code };
      throw e;
    }
    if (err && (
      err.code === 'CREATIO_OS_WORK_CORRUPT_RECORD' ||
      err.code === 'CREATIO_OS_WORK_UNSUPPORTED_SCHEMA'
    )) {
      const e = new Error(
        `Feedback target Work is corrupt or unsupported: ${err.message}`
      );
      e.code = FEEDBACK_ERROR_CODES.INVALID_TARGET;
      e.detail = { workId: input.workId, cause: err.code };
      throw e;
    }
    throw err;
  }

  // Sanity: returned work id must match the requested one. The Work
  // record (PO1) exposes the identifier as `workId`, not `id`.
  const returnedId = work && (work.workId || work.id);
  if (work && returnedId !== input.workId) {
    const e = new Error(
      `Feedback target Work id mismatch: requested '${input.workId}' got '${returnedId}'`
    );
    e.code = FEEDBACK_ERROR_CODES.INVALID_TARGET;
    e.detail = { requested: input.workId, returned: returnedId };
    throw e;
  }

  const filePath = feedbackFilePath(instanceRoot, ROOT_DIR, input.id);
  const { existsSync } = await import('node:fs');
  if (existsSync(filePath)) {
    const e = new Error(
      `Operational Feedback record '${input.id}' already exists in instance`
    );
    e.code = FEEDBACK_ERROR_CODES.ALREADY_EXISTS;
    e.detail = { feedbackId: input.id };
    throw e;
  }

  const now = nowStamp(opts.now);
  const record = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    id: input.id,
    workId: input.workId,
    subjectRef:
      input.subjectRef === undefined ? null : input.subjectRef,
    category: input.category,
    statement: input.statement,
    author: input.author === undefined ? null : input.author,
    createdAt: now,
  };

  await ensureFeedbackDir(instanceRoot, ROOT_DIR);
  await atomicWriteJson(filePath, record);
  return record;
}

/**
 * Read an Operational Feedback record by id.
 */
export async function getOperationalFeedback(instanceRoot, feedbackId) {
  const { parsed, filePath } = await readFeedbackFile(
    instanceRoot,
    ROOT_DIR,
    feedbackId,
    {
      notFoundCode: FEEDBACK_ERROR_CODES.NOT_FOUND,
      corruptCode: FEEDBACK_ERROR_CODES.CORRUPT_RECORD,
      filenameExt: '.json',
    }
  );
  if (parsed.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    const e = new Error(
      `Operational Feedback record '${feedbackId}' has unsupported schemaVersion ${parsed.schemaVersion}`
    );
    e.code = FEEDBACK_ERROR_CODES.UNSUPPORTED_SCHEMA;
    e.detail = { feedbackId, filePath, schemaVersion: parsed.schemaVersion };
    throw e;
  }
  return parsed;
}

/**
 * List all Operational Feedback record ids under records/operational-feedback/.
 * Sorted ascending. Returns [] when the directory does not exist (fresh client).
 */
export async function listOperationalFeedbacks(instanceRoot) {
  return listFeedbackIds(instanceRoot, ROOT_DIR);
}

export {
  FEEDBACK_ID_REGEX,
  ROOT_DIR as FEEDBACK_ROOT_DIR,
  feedbackDirPath as feedbackDirPath,
};
