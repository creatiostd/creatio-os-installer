// P9-WU7 — Durable Autonomy Audit Store
// ============================================================================
// Append-only, client-bound governance evidence. Audit records are
// observational and never grant continuation, resume, retry, provider/model,
// budget, recovery, or side-effect authority.
// ============================================================================

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { getJob } from '../agency-operations/jobControl.js';
import { readClientIdentity } from '../lib/clientIdentity.js';
import { getWork } from '../product-operations/workModel.js';
import { readExecutionRecord } from '../runtime/execution-journal.js';
import { isCanonicalAutonomyEnvelope } from './autonomy-envelope.js';

export const AUTONOMY_AUDIT_KIND = 'creatio-autonomy-audit-record/v1';
export const AUTONOMY_AUDIT_SCHEMA_VERSION = 1;
export const AUTONOMY_AUDIT_STORAGE_DIR = 'records/governed-autonomy/audit-ledger';

export const AUTONOMY_AUDIT_EVENT_TYPES = Object.freeze({
  ENVELOPE_ISSUED: 'ENVELOPE_ISSUED',
  ENVELOPE_VERIFIED: 'ENVELOPE_VERIFIED',
  CONTINUATION_DECIDED: 'CONTINUATION_DECIDED',
  HUMAN_ESCALATED: 'HUMAN_ESCALATED',
  RESUME_EVALUATED: 'RESUME_EVALUATED',
  RESOURCE_ENFORCEMENT_EVALUATED: 'RESOURCE_ENFORCEMENT_EVALUATED',
  PROVIDER_MODEL_EVALUATED: 'PROVIDER_MODEL_EVALUATED',
  INTERRUPTION_EVALUATED: 'INTERRUPTION_EVALUATED',
  AUTONOMY_STOPPED: 'AUTONOMY_STOPPED',
});

export const AUTONOMY_AUDIT_ERROR_CODES = Object.freeze({
  INVALID_RECORD: 'CREATIO_P9_AUDIT_INVALID_RECORD',
  CLIENT_MISMATCH: 'CREATIO_P9_AUDIT_CLIENT_MISMATCH',
  ENVELOPE_MISMATCH: 'CREATIO_P9_AUDIT_ENVELOPE_MISMATCH',
  CORRELATION_INVALID: 'CREATIO_P9_AUDIT_CORRELATION_INVALID',
  PREVIOUS_RECORD_INVALID: 'CREATIO_P9_AUDIT_PREVIOUS_RECORD_INVALID',
  DUPLICATE_CONFLICT: 'CREATIO_P9_AUDIT_DUPLICATE_CONFLICT',
  INTEGRITY_FAILED: 'CREATIO_P9_AUDIT_INTEGRITY_FAILED',
});

const EVENT_TYPES = new Set(Object.values(AUTONOMY_AUDIT_EVENT_TYPES));
const ENVELOPE_ONLY_EVENTS = new Set([
  AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_ISSUED,
  AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_VERIFIED,
]);
const PARTIAL_CORRELATION_EVENTS = new Set([
  AUTONOMY_AUDIT_EVENT_TYPES.CONTINUATION_DECIDED,
]);

function auditError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function autonomyAuditFingerprint(value) {
  return createHash('sha256').update(stableSerialize(value)).digest('hex');
}

function requireText(value, field, max = 512) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, `${field} must be a non-empty string`);
  }
  return value.trim();
}

function safeId(value, field = 'record_id') {
  const text = requireText(value, field, 180);
  if (!/^[A-Za-z0-9._-]+$/.test(text)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, `${field} must be filesystem-safe`);
  }
  return text;
}

function stamp(now) {
  const value = typeof now === 'function' ? now() : now;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, 'occurred_at must be a valid timestamp');
  }
  return value;
}

function textList(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.length === 0)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, 'evidence/gate references must be string arrays');
  }
  return [...new Set(value)].sort();
}

function auditDir(instanceRoot) {
  return join(instanceRoot, AUTONOMY_AUDIT_STORAGE_DIR);
}

function auditPath(instanceRoot, recordId) {
  return join(auditDir(instanceRoot), `${safeId(recordId)}.json`);
}

function validateRecordShape(record) {
  if (!isRecord(record)) return false;
  if (record.kind !== AUTONOMY_AUDIT_KIND || record.schema_version !== AUTONOMY_AUDIT_SCHEMA_VERSION) return false;
  if (typeof record.record_id !== 'string' || !EVENT_TYPES.has(record.event_type)) return false;
  if (typeof record.occurred_at !== 'string' || !Number.isFinite(Date.parse(record.occurred_at))) return false;
  if (typeof record.client_id !== 'string' || record.client_id.length === 0) return false;
  if (!isRecord(record.envelope) || typeof record.envelope.envelope_id !== 'string' || !Number.isInteger(record.envelope.envelope_version)) return false;
  if (!isRecord(record.source) || typeof record.source.kind !== 'string' || typeof record.source.fingerprint !== 'string') return false;
  if (typeof record.outcome !== 'string' || typeof record.reason !== 'string') return false;
  if (!Array.isArray(record.gate_refs) || !Array.isArray(record.evidence_refs)) return false;
  if (!isRecord(record.correlations)) return false;
  if (typeof record.record_fingerprint !== 'string') return false;
  return true;
}

async function requireClient(instanceRoot, clientId) {
  const identity = await readClientIdentity(instanceRoot);
  if (!identity?.slug || identity.slug !== clientId) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CLIENT_MISMATCH, 'Audit client does not match workspace client identity');
  }
}

async function validateCorrelation(instanceRoot, clientId, { job_id, work_id, execution_id }, { required, allowPartial = false }) {
  if (!job_id && !work_id && !execution_id) {
    if (required) {
      throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'At least one operational identity is required for this autonomy event');
    }
    return;
  }
  if (!allowPartial && (!job_id || !work_id || !execution_id)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Job, Work, and Execution identities must remain distinct and complete');
  }
  let job = null;
  let work = null;
  let execution = null;
  try {
    if (job_id) job = await getJob(instanceRoot, job_id, { client_id: clientId });
    if (work_id) work = await getWork(instanceRoot, work_id);
    if (execution_id) execution = await readExecutionRecord(instanceRoot, execution_id);
  } catch (error) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Job/Work/Execution correlation could not be verified', { cause: error?.code ?? null });
  }
  if (job_id && !job) throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Job correlation is missing');
  if (work_id && !work) throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Work correlation is missing');
  if (execution_id && !execution) throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Execution correlation is missing');

  if (job && work && (job.work_ref?.work_id !== work_id || job.work_ref?.revision !== work.revision)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Job/Work correlation is stale, mismatched, or cross-boundary');
  }
  if (work && execution && (execution.work_id !== work_id || execution.work_revision !== work.revision)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Work/Execution correlation is stale, mismatched, or cross-boundary');
  }
  if (job && execution) {
    const correlation = job.execution_correlations?.find((item) => item.execution_id === execution_id);
    const expectedWorkId = work_id ?? job.work_ref?.work_id ?? null;
    if (!correlation || correlation.work_id !== expectedWorkId || execution.work_id !== expectedWorkId) {
      throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, 'Job/Execution correlation is stale, mismatched, or cross-boundary');
    }
  }
}

async function readStoredRecord(instanceRoot, recordId) {
  try {
    return JSON.parse(await readFile(auditPath(instanceRoot, recordId), 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function verifyFingerprint(record) {
  const { record_fingerprint: recorded, ...payload } = record;
  return typeof recorded === 'string' && autonomyAuditFingerprint(payload) === recorded;
}

async function validatePrevious(instanceRoot, previousRef, current) {
  if (previousRef === null || previousRef === undefined) return null;
  const previous = await readStoredRecord(instanceRoot, safeId(previousRef, 'previous_record_ref'));
  if (!previous || !validateRecordShape(previous) || !verifyFingerprint(previous)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.PREVIOUS_RECORD_INVALID, 'Previous autonomy audit record is missing or invalid');
  }
  if (
    previous.client_id !== current.client_id
    || previous.envelope.envelope_id !== current.envelope.envelope_id
    || previous.envelope.envelope_version !== current.envelope.envelope_version
  ) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.PREVIOUS_RECORD_INVALID, 'Previous audit record belongs to another client or autonomy envelope');
  }
  for (const field of ['job_id', 'work_id', 'execution_id']) {
    if (previous.correlations[field] && current.correlations[field] && previous.correlations[field] !== current.correlations[field]) {
      throw auditError(AUTONOMY_AUDIT_ERROR_CODES.PREVIOUS_RECORD_INVALID, `Previous audit record ${field} does not match current correlation`);
    }
  }
  return previous;
}

export async function appendAutonomyAuditRecord({
  instanceRoot,
  record_id,
  event_type,
  client_id,
  envelope,
  job_id = null,
  work_id = null,
  execution_id = null,
  outcome,
  reason,
  source,
  gate_refs = [],
  evidence_refs = [],
  correlation_ids = {},
  previous_record_ref = null,
  now = () => new Date().toISOString(),
} = {}) {
  if (!EVENT_TYPES.has(event_type)) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, `Unknown autonomy audit event type '${event_type}'`);
  }
  await requireClient(instanceRoot, client_id);
  if (!isCanonicalAutonomyEnvelope(envelope) || envelope.client_id !== client_id) {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.ENVELOPE_MISMATCH, 'Audit record requires the canonical client-bound autonomy envelope');
  }
  if (!isRecord(source) || typeof source.kind !== 'string' || typeof source.fingerprint !== 'string') {
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, 'Canonical source reference is required');
  }
  await validateCorrelation(instanceRoot, client_id, { job_id, work_id, execution_id }, {
    required: !ENVELOPE_ONLY_EVENTS.has(event_type),
    allowPartial: PARTIAL_CORRELATION_EVENTS.has(event_type),
  });

  const base = {
    kind: AUTONOMY_AUDIT_KIND,
    schema_version: AUTONOMY_AUDIT_SCHEMA_VERSION,
    record_id: safeId(record_id),
    occurred_at: stamp(now),
    client_id,
    envelope: {
      envelope_id: envelope.envelope_id,
      envelope_version: envelope.envelope_version,
    },
    event_type,
    outcome: requireText(outcome, 'outcome'),
    reason: requireText(reason, 'reason', 2048),
    source: {
      kind: requireText(source.kind, 'source.kind'),
      fingerprint: requireText(source.fingerprint, 'source.fingerprint'),
    },
    gate_refs: textList(gate_refs),
    authority_provenance_ref: requireText(envelope.authority_provenance.authorization_evidence_ref, 'authority_provenance_ref'),
    evidence_refs: textList(evidence_refs),
    correlations: {
      job_id,
      work_id,
      execution_id,
      ...Object.fromEntries(Object.entries(correlation_ids ?? {}).filter(([, value]) => typeof value === 'string' && value.length > 0)),
    },
    previous_record_ref: previous_record_ref ? safeId(previous_record_ref, 'previous_record_ref') : null,
    previous_record_fingerprint: null,
    authority_granted: false,
  };
  const previous = await validatePrevious(instanceRoot, previous_record_ref, base);
  if (previous) base.previous_record_fingerprint = previous.record_fingerprint;

  const record = deepFreeze({ ...base, record_fingerprint: autonomyAuditFingerprint(base) });
  await mkdir(auditDir(instanceRoot), { recursive: true });
  try {
    await writeFile(auditPath(instanceRoot, record.record_id), `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    const existing = await readStoredRecord(instanceRoot, record.record_id);
    if (existing && validateRecordShape(existing) && verifyFingerprint(existing) && existing.record_fingerprint === record.record_fingerprint) {
      return deepFreeze(existing);
    }
    throw auditError(AUTONOMY_AUDIT_ERROR_CODES.DUPLICATE_CONFLICT, `Audit record '${record.record_id}' already exists with conflicting evidence`);
  }
  return record;
}

export async function verifyAutonomyAuditRecord({ instanceRoot, record_id, client_id, envelope = null } = {}) {
  const fail = (reason_code, reason) => deepFreeze({ verified: false, reason_code, reason, record: null, authority_granted: false });
  let record;
  try {
    record = await readStoredRecord(instanceRoot, record_id);
  } catch {
    return fail(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, 'Audit record could not be read');
  }
  if (!record || !validateRecordShape(record)) return fail(AUTONOMY_AUDIT_ERROR_CODES.INVALID_RECORD, 'Audit record is missing, malformed, or has an unknown schema/version');
  if (!verifyFingerprint(record)) return fail(AUTONOMY_AUDIT_ERROR_CODES.INTEGRITY_FAILED, 'Audit record integrity verification failed');
  try {
    await requireClient(instanceRoot, client_id);
  } catch {
    return fail(AUTONOMY_AUDIT_ERROR_CODES.CLIENT_MISMATCH, 'Audit record client could not be verified');
  }
  if (record.client_id !== client_id) return fail(AUTONOMY_AUDIT_ERROR_CODES.CLIENT_MISMATCH, 'Audit record is bound to another client');
  if (envelope) {
    if (
      !isCanonicalAutonomyEnvelope(envelope)
      || envelope.client_id !== client_id
      || record.envelope.envelope_id !== envelope.envelope_id
      || record.envelope.envelope_version !== envelope.envelope_version
    ) {
      return fail(AUTONOMY_AUDIT_ERROR_CODES.ENVELOPE_MISMATCH, 'Audit record is bound to another autonomy envelope');
    }
  }
  try {
    await validateCorrelation(instanceRoot, client_id, record.correlations, {
      required: !ENVELOPE_ONLY_EVENTS.has(record.event_type),
      allowPartial: PARTIAL_CORRELATION_EVENTS.has(record.event_type),
    });
    if (record.previous_record_ref) {
      const previous = await validatePrevious(instanceRoot, record.previous_record_ref, record);
      if (!previous || previous.record_fingerprint !== record.previous_record_fingerprint) {
        return fail(AUTONOMY_AUDIT_ERROR_CODES.PREVIOUS_RECORD_INVALID, 'Previous audit record fingerprint does not match');
      }
    }
  } catch (error) {
    return fail(error?.code ?? AUTONOMY_AUDIT_ERROR_CODES.CORRELATION_INVALID, error?.message ?? 'Audit correlation verification failed');
  }
  return deepFreeze({ verified: true, reason_code: 'AUTONOMY_AUDIT_VERIFIED', reason: 'Immutable autonomy audit record verified', record: deepFreeze(record), authority_granted: false });
}

export async function listAutonomyAuditRecordsForJob(instanceRoot, jobId, { client_id } = {}) {
  await requireClient(instanceRoot, client_id);
  let names;
  try {
    names = await readdir(auditDir(instanceRoot));
  } catch (error) {
    if (error?.code === 'ENOENT') return Object.freeze([]);
    throw error;
  }
  const records = [];
  for (const name of names.filter((item) => item.endsWith('.json')).sort()) {
    const recordId = name.slice(0, -5);
    const record = await readStoredRecord(instanceRoot, recordId);
    if (!record || !validateRecordShape(record) || !verifyFingerprint(record)) {
      throw auditError(AUTONOMY_AUDIT_ERROR_CODES.INTEGRITY_FAILED, `Autonomy audit record '${recordId}' is malformed or tampered`);
    }
    if (record.client_id !== client_id) {
      throw auditError(AUTONOMY_AUDIT_ERROR_CODES.CLIENT_MISMATCH, 'Cross-client autonomy audit projection is forbidden');
    }
    if (record.correlations.job_id === jobId) {
      const verified = await verifyAutonomyAuditRecord({ instanceRoot, record_id: recordId, client_id });
      if (!verified.verified) throw auditError(verified.reason_code, verified.reason);
      records.push(verified.record);
    }
  }
  records.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.record_id.localeCompare(b.record_id));
  return Object.freeze(records);
}
