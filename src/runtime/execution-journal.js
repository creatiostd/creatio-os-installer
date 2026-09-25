// P5-WU4 — Runtime execution journal
// ============================================================================
// Durable, non-authoritative operational provenance for admitted execution.
// This module does not authorize, route, approve, publish, create Product
// Operations records, or mutate governance. It only makes Runtime execution
// resumable and observable across interruption.
// ============================================================================

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { RUNTIME_ROOTS } from './build-reference.js';

export const EXECUTION_STATES = Object.freeze([
  'incomplete',
  'retryable',
  'failed',
  'terminal',
]);

const SCHEMA = 'creatio.runtime.execution-journal/v1';

function stamp(now) {
  if (typeof now === 'function') return now();
  if (typeof now === 'string' && now.length > 0) return now;
  return new Date().toISOString();
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonical(value[key])]),
    );
  }
  return value === undefined ? null : value;
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

export function deriveExecutionIdempotencyKey(input) {
  return `idem-${digest(input)}`;
}

export function deriveExecutionFingerprint(request) {
  return `sha256:${digest({
    interface_version: request?.interface_version || null,
    execution_identity: request?.execution_identity || null,
    client_identity: request?.client_identity || null,
    authorization_evidence_ref: request?.admission_proof?.authorization_evidence_ref || null,
    admission_marker: request?.admission_proof?.admission_marker || null,
    materialization_build_ref: request?.materialization_input?.build_ref || null,
    execution_context_binding_id: request?.execution_context?.binding_id || null,
    execution_context_resolution_id: request?.execution_context?.resolution_id || null,
    execution_binding: request?.execution_binding || null,
    session_requirement: request?.session_requirement || null,
    retry_correlation: request?.retry_correlation || null,
  })}`;
}

function assertExecutionId(executionId) {
  if (typeof executionId !== 'string' || !/^[A-Za-z0-9._-]{3,96}$/.test(executionId)) {
    const err = new Error('execution journal requires a filesystem-safe execution_id');
    err.code = 'CREATIO_RUNTIME_INVALID_EXECUTION_ID';
    throw err;
  }
}

function journalDir(instanceRoot) {
  return join(instanceRoot, RUNTIME_ROOTS.EXECUTIONS);
}

function journalPath(instanceRoot, executionId) {
  assertExecutionId(executionId);
  return join(journalDir(instanceRoot), `${executionId}.json`);
}

async function atomicWrite(path, value) {
  const tmp = `${path}.tmp-${randomUUID()}`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf-8');
  try {
    await rename(tmp, path);
  } catch (err) {
    try { await unlink(tmp); } catch { /* best effort */ }
    throw err;
  }
}

export async function readExecutionRecord(instanceRoot, executionId) {
  try {
    const raw = await readFile(journalPath(instanceRoot, executionId), 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export async function findExecutionByIdempotencyKey(instanceRoot, idempotencyKey) {
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length === 0) return null;
  let names;
  try {
    names = await readdir(journalDir(instanceRoot));
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
  for (const name of names.sort()) {
    if (!name.endsWith('.json') || name.includes('.tmp-')) continue;
    const raw = await readFile(join(journalDir(instanceRoot), name), 'utf-8');
    const record = JSON.parse(raw);
    if (record.idempotency_key === idempotencyKey) return record;
  }
  return null;
}

export async function claimExecution({
  instanceRoot,
  request,
  now,
}) {
  const executionId = request.execution_identity.execution_id;
  const idempotencyKey = request.retry_correlation.idempotency_key;
  const fingerprint = deriveExecutionFingerprint(request);
  const at = stamp(now);

  await mkdir(journalDir(instanceRoot), { recursive: true });

  const byKey = await findExecutionByIdempotencyKey(instanceRoot, idempotencyKey);
  if (byKey) {
    if (byKey.execution_id !== executionId || byKey.request_fingerprint !== fingerprint) {
      const err = new Error('execution idempotency key is already bound to divergent execution provenance');
      err.code = 'CREATIO_RUNTIME_EXECUTION_IDEMPOTENCY_CONFLICT';
      throw err;
    }
    return { created: false, record: byKey };
  }

  const byId = await readExecutionRecord(instanceRoot, executionId);
  if (byId) {
    if (byId.idempotency_key !== idempotencyKey || byId.request_fingerprint !== fingerprint) {
      const err = new Error('execution_id is already bound to divergent execution provenance');
      err.code = 'CREATIO_RUNTIME_EXECUTION_IDENTITY_CONFLICT';
      throw err;
    }
    return { created: false, record: byId };
  }

  const record = {
    schema: SCHEMA,
    execution_id: executionId,
    idempotency_key: idempotencyKey,
    request_fingerprint: fingerprint,
    correlation_key: request.admission_proof.correlation_key,
    session_correlation: request.session_requirement.session_correlation,
    build_ref: request.execution_identity.build_ref,
    work_id: request.execution_identity.work_id || null,
    work_revision: request.execution_identity.work_revision ?? null,
    executor_bound: request.execution_binding.executor,
    adapter_bound: request.execution_binding.adapter || null,
    state: 'incomplete',
    phase: 'claimed',
    created_at: at,
    updated_at: at,
    attempts: [],
    history: [{ at, event: 'execution-claimed' }],
    first_failure: null,
    side_effect: {
      key: request.execution_binding.adapter ? `adapter:${request.execution_binding.adapter}` : null,
      status: request.execution_binding.adapter ? 'not_claimed' : 'not_required',
      claimed_at: null,
      committed_at: null,
      receipt: null,
    },
    session_id: null,
    result_snapshot: null,
  };
  await atomicWrite(journalPath(instanceRoot, executionId), record);
  return { created: true, record };
}

async function mutate(instanceRoot, executionId, mutator) {
  const current = await readExecutionRecord(instanceRoot, executionId);
  if (!current) {
    const err = new Error(`execution journal record '${executionId}' not found`);
    err.code = 'CREATIO_RUNTIME_EXECUTION_NOT_FOUND';
    throw err;
  }
  const next = mutator(structuredClone(current));
  await atomicWrite(journalPath(instanceRoot, executionId), next);
  return next;
}

export async function startExecutionAttempt({ instanceRoot, executionId, now }) {
  return mutate(instanceRoot, executionId, (record) => {
    if (record.state === 'terminal' || record.state === 'failed') return record;
    const at = stamp(now);
    const attempt = record.attempts.length + 1;
    record.state = 'incomplete';
    record.phase = 'attempt-started';
    record.updated_at = at;
    record.attempts.push({ attempt, started_at: at, ended_at: null, outcome: 'incomplete', failure: null });
    record.history.push({ at, event: 'attempt-started', attempt });
    return record;
  });
}

export async function recordExecutionTransition({
  instanceRoot, executionId, event, phase = event, detail = null, now,
}) {
  return mutate(instanceRoot, executionId, (record) => {
    const at = stamp(now);
    record.phase = phase;
    record.updated_at = at;
    record.history.push({ at, event, ...(detail === null ? {} : { detail }) });
    return record;
  });
}

export async function claimExecutionSideEffect({ instanceRoot, executionId, now }) {
  const current = await readExecutionRecord(instanceRoot, executionId);
  if (!current) {
    const err = new Error(`execution journal record '${executionId}' not found`);
    err.code = 'CREATIO_RUNTIME_EXECUTION_NOT_FOUND';
    throw err;
  }
  if (current.side_effect.status === 'committed') {
    return { status: 'committed', receipt: current.side_effect.receipt, record: current };
  }
  if (current.side_effect.status === 'claimed') {
    return { status: 'ambiguous', receipt: null, record: current };
  }
  const next = await mutate(instanceRoot, executionId, (record) => {
    const at = stamp(now);
    record.side_effect.status = 'claimed';
    record.side_effect.claimed_at = at;
    record.phase = 'side-effect-claimed';
    record.updated_at = at;
    record.history.push({ at, event: 'side-effect-claimed', key: record.side_effect.key });
    return record;
  });
  return { status: 'claimed', receipt: null, record: next };
}

export async function commitExecutionSideEffect({ instanceRoot, executionId, receipt, now }) {
  return mutate(instanceRoot, executionId, (record) => {
    const at = stamp(now);
    if (record.side_effect.status === 'committed') return record;
    if (record.side_effect.status !== 'claimed') {
      const err = new Error('side effect cannot be committed before a durable claim');
      err.code = 'CREATIO_RUNTIME_SIDE_EFFECT_NOT_CLAIMED';
      throw err;
    }
    record.side_effect.status = 'committed';
    record.side_effect.committed_at = at;
    record.side_effect.receipt = receipt || null;
    record.phase = 'side-effect-committed';
    record.updated_at = at;
    record.history.push({ at, event: 'side-effect-committed', key: record.side_effect.key });
    return record;
  });
}

export async function recordExecutionSession({ instanceRoot, executionId, sessionId, now }) {
  return mutate(instanceRoot, executionId, (record) => {
    if (record.session_id && record.session_id !== sessionId) {
      const err = new Error('execution already owns a different Runtime session');
      err.code = 'CREATIO_RUNTIME_EXECUTION_SESSION_CONFLICT';
      throw err;
    }
    const at = stamp(now);
    record.session_id = sessionId;
    record.phase = 'session-persisted';
    record.updated_at = at;
    record.history.push({ at, event: 'session-persisted', session_id: sessionId });
    return record;
  });
}

export async function recordExecutionFailure({
  instanceRoot, executionId, failure, retryable, resultSnapshot = null, now,
}) {
  return mutate(instanceRoot, executionId, (record) => {
    const at = stamp(now);
    const normalizedFailure = {
      failure_code: failure?.failure_code || 'CREATIO_RUNTIME_EXECUTION_FAILURE',
      stage: failure?.stage || 'runtime',
      detail: failure?.detail || null,
      recorded_at: at,
    };
    if (!record.first_failure) record.first_failure = normalizedFailure;
    const currentAttempt = record.attempts.at(-1);
    if (currentAttempt && currentAttempt.ended_at === null) {
      currentAttempt.ended_at = at;
      currentAttempt.outcome = retryable ? 'retryable' : 'failed';
      currentAttempt.failure = normalizedFailure;
    }
    record.state = retryable ? 'retryable' : 'failed';
    record.phase = retryable ? 'retryable-failure' : 'failed';
    record.updated_at = at;
    if (resultSnapshot) record.result_snapshot = resultSnapshot;
    record.history.push({ at, event: record.phase, failure: normalizedFailure });
    return record;
  });
}

export async function completeExecution({ instanceRoot, executionId, resultSnapshot, now }) {
  return mutate(instanceRoot, executionId, (record) => {
    const at = stamp(now);
    const currentAttempt = record.attempts.at(-1);
    if (currentAttempt && currentAttempt.ended_at === null) {
      currentAttempt.ended_at = at;
      currentAttempt.outcome = 'completed';
    }
    record.state = 'terminal';
    record.phase = 'completed';
    record.updated_at = at;
    record.result_snapshot = resultSnapshot;
    record.history.push({ at, event: 'execution-completed' });
    return record;
  });
}

export async function reconcileExecution(instanceRoot, executionId) {
  const record = await readExecutionRecord(instanceRoot, executionId);
  if (!record) {
    return Object.freeze({
      execution_id: executionId,
      status: 'missing',
      resumable: false,
      terminal: false,
      blocked_reason: 'execution-not-found',
    });
  }
  const ambiguousSideEffect = record.side_effect?.status === 'claimed';
  return Object.freeze({
    execution_id: record.execution_id,
    status: record.state,
    phase: record.phase,
    attempts: record.attempts.length,
    terminal: record.state === 'terminal',
    resumable: record.state === 'incomplete' || (record.state === 'retryable' && !ambiguousSideEffect),
    blocked_reason: ambiguousSideEffect
      ? 'ambiguous-side-effect'
      : (record.state === 'failed' ? 'terminal-operational-failure' : null),
    side_effect_status: record.side_effect?.status || 'not_required',
    first_failure: record.first_failure,
    session_id: record.session_id,
    result_available: Boolean(record.result_snapshot),
  });
}
