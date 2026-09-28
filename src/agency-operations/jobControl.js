// P8-WU1 — Agency Operations Job Control
// ============================================================================
// Job is a non-authoritative operational correlation layer:
//
//   Intake -> Job -> Work -> Execution -> Deliverable
//
// It does not replace Work, authorize execution, approve anything, perform
// recovery, invoke connectors, or own Deliverable / Review / QA lifecycle.
// It only binds existing records inside one Client Instance and exposes a
// small operational status surface for later operator tooling.
// ============================================================================

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';

import { readClientIdentity } from '../lib/clientIdentity.js';
import { deriveIntakeRunFilename, validateIntakeRunRecord } from '../intake/intakeHistory.js';
import { getWork } from '../product-operations/workModel.js';
import { readExecutionRecord } from '../runtime/execution-journal.js';

export const JOB_STORAGE_DIR = 'records/jobs';
export const JOB_SCHEMA_VERSION = 1;
export const JOB_INITIAL_STATUS = 'received';

// Operational only. These states never imply authorization, approval, or a
// Work lifecycle transition.
export const JOB_STATUSES = Object.freeze([
  'received',
  'scheduled',
  'running',
  'blocked',
  'finished',
  'cancelled',
]);

export const JOB_TRANSITIONS = Object.freeze({
  received: Object.freeze(['scheduled', 'blocked', 'cancelled']),
  scheduled: Object.freeze(['running', 'blocked', 'cancelled']),
  running: Object.freeze(['blocked', 'finished', 'cancelled']),
  blocked: Object.freeze(['scheduled', 'running', 'cancelled']),
  finished: Object.freeze([]),
  cancelled: Object.freeze([]),
});

export const JOB_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_JOB_INVALID',
  INVALID_ID: 'CREATIO_OS_JOB_INVALID_ID',
  NOT_FOUND: 'CREATIO_OS_JOB_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_JOB_ALREADY_EXISTS',
  INVALID_TRANSITION: 'CREATIO_OS_JOB_INVALID_TRANSITION',
  CLIENT_IDENTITY_MISSING: 'CREATIO_OS_JOB_CLIENT_IDENTITY_MISSING',
  WRONG_CLIENT: 'CREATIO_OS_JOB_WRONG_CLIENT',
  INTAKE_NOT_FOUND: 'CREATIO_OS_JOB_INTAKE_NOT_FOUND',
  INTAKE_INVALID: 'CREATIO_OS_JOB_INTAKE_INVALID',
  CORRUPT_RECORD: 'CREATIO_OS_JOB_CORRUPT_RECORD',
  EXECUTION_NOT_FOUND: 'CREATIO_OS_JOB_EXECUTION_NOT_FOUND',
  EXECUTION_CORRELATION_CONFLICT: 'CREATIO_OS_JOB_EXECUTION_CORRELATION_CONFLICT',
});

const JOB_ID_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,94}[a-z0-9])?$/;

export function isValidJobId(jobId) {
  return typeof jobId === 'string'
    && jobId.length >= 3
    && jobId.length <= 96
    && JOB_ID_REGEX.test(jobId);
}

function jobError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function stamp(now) {
  const value = typeof now === 'function'
    ? now()
    : typeof now === 'string'
      ? now
      : new Date().toISOString();
  if (typeof value !== 'string' || value.length === 0) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'Job timestamp must be a non-empty string');
  }
  return value;
}

function safeJoin(instanceRoot, ...parts) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'Job persistence requires an instanceRoot');
  }
  if (parts.some((part) => isAbsolute(part || ''))) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'Job path components must be relative');
  }
  const root = resolve(instanceRoot);
  const target = resolve(root, ...parts);
  const rootWithSep = root.endsWith(sep) ? root : `${root}${sep}`;
  if (target !== root && !target.startsWith(rootWithSep)) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'Job path escapes instanceRoot');
  }
  return target;
}

function jobsDir(instanceRoot) {
  return safeJoin(instanceRoot, JOB_STORAGE_DIR);
}

function jobPath(instanceRoot, jobId) {
  if (!isValidJobId(jobId)) {
    throw jobError(
      JOB_ERROR_CODES.INVALID_ID,
      `Job id '${jobId}' is not a valid Job id`,
      { job_id: jobId },
    );
  }
  return safeJoin(instanceRoot, JOB_STORAGE_DIR, `${jobId}.json`);
}

function validateExecutionCorrelation(value) {
  return value
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof value.execution_id === 'string'
    && value.execution_id.length > 0
    && typeof value.work_id === 'string'
    && value.work_id.length > 0
    && typeof value.correlated_at === 'string'
    && value.correlated_at.length > 0;
}

function validateJobShape(job) {
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    return { ok: false, reason: 'record must be an object' };
  }
  if (job.schema_version !== JOB_SCHEMA_VERSION) {
    return { ok: false, reason: 'unsupported schema_version' };
  }
  if (!isValidJobId(job.job_id)) {
    return { ok: false, reason: 'invalid job_id' };
  }
  if (typeof job.client_id !== 'string' || job.client_id.length === 0) {
    return { ok: false, reason: 'client_id is required' };
  }
  if (!job.intake_ref || typeof job.intake_ref.run_id !== 'string') {
    return { ok: false, reason: 'intake_ref.run_id is required' };
  }
  if (!job.work_ref || typeof job.work_ref.work_id !== 'string') {
    return { ok: false, reason: 'work_ref.work_id is required' };
  }
  if (!Number.isInteger(job.work_ref.revision) || job.work_ref.revision < 1) {
    return { ok: false, reason: 'work_ref.revision must be an integer >= 1' };
  }
  if (!JOB_STATUSES.includes(job.status)) {
    return { ok: false, reason: 'unknown operational status' };
  }
  if (typeof job.created_at !== 'string' || typeof job.updated_at !== 'string') {
    return { ok: false, reason: 'created_at and updated_at are required' };
  }
  if (!Number.isInteger(job.revision) || job.revision < 1) {
    return { ok: false, reason: 'revision must be an integer >= 1' };
  }
  if (!job.provenance || typeof job.provenance !== 'object' || Array.isArray(job.provenance)) {
    return { ok: false, reason: 'provenance is required' };
  }
  if (!Array.isArray(job.evidence_refs) || job.evidence_refs.some((ref) => typeof ref !== 'string' || ref.length === 0)) {
    return { ok: false, reason: 'evidence_refs must be an array of non-empty strings' };
  }
  if (!Array.isArray(job.execution_correlations) || job.execution_correlations.some((item) => !validateExecutionCorrelation(item))) {
    return { ok: false, reason: 'execution_correlations is invalid' };
  }
  return { ok: true };
}

async function verifyClient(instanceRoot, clientId) {
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'client_id is required');
  }
  const identity = await readClientIdentity(instanceRoot);
  if (!identity?.slug) {
    throw jobError(
      JOB_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'client-identity.json is required for Job operations',
    );
  }
  if (identity.slug !== clientId) {
    throw jobError(
      JOB_ERROR_CODES.WRONG_CLIENT,
      'Job client_id does not match the workspace client identity',
      { expected: identity.slug, provided: clientId },
    );
  }
  return identity;
}

async function readIntakeRun(instanceRoot, runId) {
  let filename;
  try {
    filename = deriveIntakeRunFilename({ run_id: runId });
  } catch {
    throw jobError(JOB_ERROR_CODES.INTAKE_INVALID, 'Job intake reference has an invalid run_id');
  }
  const path = safeJoin(instanceRoot, 'intake/history', filename);
  let record;
  try {
    record = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw jobError(
        JOB_ERROR_CODES.INTAKE_NOT_FOUND,
        `Intake run '${runId}' was not found in this Client Instance`,
        { run_id: runId },
      );
    }
    throw jobError(
      JOB_ERROR_CODES.INTAKE_INVALID,
      `Intake run '${runId}' could not be read: ${error.message}`,
      { run_id: runId },
    );
  }
  const check = validateIntakeRunRecord(record);
  if (!check.ok || record.run_id !== runId) {
    throw jobError(
      JOB_ERROR_CODES.INTAKE_INVALID,
      `Intake run '${runId}' is invalid`,
      { run_id: runId, reason: check.ok ? 'run-id-mismatch' : check.reason },
    );
  }
  return record;
}

function intakeEvidenceRefs(intakeRun) {
  return [...new Set(
    intakeRun.results
      .map((result) => result?.observation_id)
      .filter((value) => typeof value === 'string' && value.length > 0),
  )].sort();
}

async function atomicReplace(path, record) {
  const tmp = `${path}.tmp-${randomUUID()}`;
  await writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  try {
    await rename(tmp, path);
  } catch (error) {
    try { await unlink(tmp); } catch { /* best effort */ }
    throw error;
  }
}

async function readJobRecord(instanceRoot, jobId) {
  let record;
  try {
    record = JSON.parse(await readFile(jobPath(instanceRoot, jobId), 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw jobError(JOB_ERROR_CODES.NOT_FOUND, `Job '${jobId}' not found`, { job_id: jobId });
    }
    throw jobError(
      JOB_ERROR_CODES.CORRUPT_RECORD,
      `Job '${jobId}' could not be read: ${error.message}`,
      { job_id: jobId },
    );
  }
  const check = validateJobShape(record);
  if (!check.ok) {
    throw jobError(
      JOB_ERROR_CODES.CORRUPT_RECORD,
      `Job '${jobId}' is invalid: ${check.reason}`,
      { job_id: jobId, reason: check.reason },
    );
  }
  return record;
}

async function readJobForClient(instanceRoot, jobId, clientId) {
  await verifyClient(instanceRoot, clientId);
  const job = await readJobRecord(instanceRoot, jobId);
  if (job.client_id !== clientId) {
    throw jobError(
      JOB_ERROR_CODES.WRONG_CLIENT,
      `Job '${jobId}' belongs to a different client`,
      { expected: job.client_id, provided: clientId },
    );
  }
  return job;
}

async function findOtherJobForExecution(instanceRoot, executionId, currentJobId) {
  let names;
  try {
    names = await readdir(jobsDir(instanceRoot));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  for (const name of names.filter((entry) => entry.endsWith('.json')).sort()) {
    const candidateId = name.slice(0, -'.json'.length);
    if (candidateId === currentJobId || !isValidJobId(candidateId)) continue;
    const candidate = await readJobRecord(instanceRoot, candidateId);
    if (candidate.execution_correlations.some((item) => item.execution_id === executionId)) {
      return candidate;
    }
  }
  return null;
}

export async function createJob(instanceRoot, input = {}, { now } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'createJob requires an object input');
  }
  await verifyClient(instanceRoot, input.client_id);

  const jobId = input.job_id ?? `job-${randomUUID()}`;
  if (!isValidJobId(jobId)) {
    throw jobError(JOB_ERROR_CODES.INVALID_ID, `Invalid job_id '${jobId}'`, { job_id: jobId });
  }
  if (input.status !== undefined && input.status !== JOB_INITIAL_STATUS) {
    throw jobError(
      JOB_ERROR_CODES.INVALID,
      `New Jobs must begin in operational status '${JOB_INITIAL_STATUS}'`,
      { provided: input.status },
    );
  }
  if (typeof input.intake_run_id !== 'string' || input.intake_run_id.length === 0) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'intake_run_id is required');
  }
  if (typeof input.work_id !== 'string' || input.work_id.length === 0) {
    throw jobError(JOB_ERROR_CODES.INVALID, 'work_id is required');
  }

  const [intakeRun, work] = await Promise.all([
    readIntakeRun(instanceRoot, input.intake_run_id),
    getWork(instanceRoot, input.work_id),
  ]);
  const at = stamp(now);
  const record = {
    schema_version: JOB_SCHEMA_VERSION,
    job_id: jobId,
    client_id: input.client_id,
    intake_ref: { run_id: intakeRun.run_id },
    work_ref: { work_id: work.workId, revision: work.revision },
    status: JOB_INITIAL_STATUS,
    created_at: at,
    updated_at: at,
    revision: 1,
    provenance: {
      source: 'intake-job-work-binding',
      intake_run_id: intakeRun.run_id,
      work_id: work.workId,
      work_revision: work.revision,
    },
    evidence_refs: intakeEvidenceRefs(intakeRun),
    execution_correlations: [],
  };
  const check = validateJobShape(record);
  if (!check.ok) {
    throw jobError(JOB_ERROR_CODES.INVALID, `Invalid Job: ${check.reason}`);
  }

  await mkdir(jobsDir(instanceRoot), { recursive: true });
  try {
    await writeFile(jobPath(instanceRoot, jobId), `${JSON.stringify(record, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    });
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw jobError(
        JOB_ERROR_CODES.ALREADY_EXISTS,
        `Job '${jobId}' already exists`,
        { job_id: jobId },
      );
    }
    throw error;
  }
  return record;
}

export async function getJob(instanceRoot, jobId, { client_id } = {}) {
  return readJobForClient(instanceRoot, jobId, client_id);
}

export async function transitionJobStatus(
  instanceRoot,
  jobId,
  targetStatus,
  { client_id, now } = {},
) {
  if (!JOB_STATUSES.includes(targetStatus)) {
    throw jobError(
      JOB_ERROR_CODES.INVALID,
      `Unknown Job operational status '${targetStatus}'`,
      { target_status: targetStatus },
    );
  }
  const current = await readJobForClient(instanceRoot, jobId, client_id);
  if (current.status === targetStatus) return current;

  const allowed = JOB_TRANSITIONS[current.status] || [];
  if (!allowed.includes(targetStatus)) {
    throw jobError(
      JOB_ERROR_CODES.INVALID_TRANSITION,
      `Invalid Job operational transition '${current.status}' -> '${targetStatus}'`,
      { job_id: jobId, from: current.status, to: targetStatus, allowed },
    );
  }
  const next = {
    ...current,
    status: targetStatus,
    updated_at: stamp(now),
    revision: current.revision + 1,
  };
  await atomicReplace(jobPath(instanceRoot, jobId), next);
  return next;
}

export async function correlateJobExecution(
  instanceRoot,
  jobId,
  executionId,
  { client_id, now } = {},
) {
  const current = await readJobForClient(instanceRoot, jobId, client_id);
  const execution = await readExecutionRecord(instanceRoot, executionId);
  if (!execution) {
    throw jobError(
      JOB_ERROR_CODES.EXECUTION_NOT_FOUND,
      `Execution '${executionId}' was not found in this Client Instance`,
      { execution_id: executionId },
    );
  }
  if (execution.work_id !== current.work_ref.work_id) {
    throw jobError(
      JOB_ERROR_CODES.EXECUTION_CORRELATION_CONFLICT,
      `Execution '${executionId}' does not belong to Job '${jobId}' Work`,
      {
        execution_id: executionId,
        job_work_id: current.work_ref.work_id,
        execution_work_id: execution.work_id ?? null,
      },
    );
  }

  const existing = current.execution_correlations.find((item) => item.execution_id === executionId);
  if (existing) {
    const stableMatches = existing.work_id === execution.work_id
      && existing.work_revision === (execution.work_revision ?? null)
      && existing.correlation_key === (execution.correlation_key ?? null)
      && existing.build_ref === (execution.build_ref ?? null);
    if (!stableMatches) {
      throw jobError(
        JOB_ERROR_CODES.EXECUTION_CORRELATION_CONFLICT,
        `Execution '${executionId}' correlation provenance changed`,
        { execution_id: executionId, job_id: jobId },
      );
    }
    return current;
  }

  const otherJob = await findOtherJobForExecution(instanceRoot, executionId, jobId);
  if (otherJob) {
    throw jobError(
      JOB_ERROR_CODES.EXECUTION_CORRELATION_CONFLICT,
      `Execution '${executionId}' is already correlated to another Job`,
      { execution_id: executionId, existing_job_id: otherJob.job_id },
    );
  }

  const at = stamp(now);
  const correlation = {
    execution_id: execution.execution_id,
    correlation_key: execution.correlation_key ?? null,
    work_id: execution.work_id,
    work_revision: execution.work_revision ?? null,
    build_ref: execution.build_ref ?? null,
    correlated_at: at,
  };
  const next = {
    ...current,
    updated_at: at,
    revision: current.revision + 1,
    execution_correlations: [...current.execution_correlations, correlation],
  };
  await atomicReplace(jobPath(instanceRoot, jobId), next);
  return next;
}
