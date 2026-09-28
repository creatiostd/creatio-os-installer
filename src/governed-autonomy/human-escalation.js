// P9-WU3 — Human Escalation & Authorized Resume
// ============================================================================
// Durable governance records for autonomous escalation and explicit,
// canonically-authorized resume evaluation. Human Action evidence is
// observational only and never grants authority.
// ============================================================================

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { getHumanActionQueueForJob } from '../agency-operations/operatorControl.js';
import { getJob } from '../agency-operations/jobControl.js';
import { isCanonicalAuthorizationResult } from '../execution-control/authorization/authorization-evaluator.js';
import { getWork } from '../product-operations/workModel.js';
import { readExecutionRecord } from '../runtime/execution-journal.js';
import { verifyAutonomyEnvelope } from './autonomy-envelope.js';
import {
  GOVERNED_CONTINUATION_DECISIONS,
  decideGovernedContinuation,
} from './governed-continuation.js';

export const HUMAN_ESCALATION_KIND = 'creatio-human-escalation/v1';
export const AUTHORIZED_RESUME_KIND = 'creatio-authorized-resume-evaluation/v1';
export const HUMAN_ESCALATION_STORAGE_DIR = 'records/governed-autonomy/human-escalations';
const issuedAuthorizedResumeResults = new WeakSet();

export const AUTHORIZED_RESUME_OUTCOMES = Object.freeze({
  RESUME_ALLOWED: 'RESUME_ALLOWED',
  REMAIN_PAUSED: 'REMAIN_PAUSED',
  STOP: 'STOP',
  DENY: 'DENY',
});

export const AUTHORIZED_RESUME_REASON_CODES = Object.freeze({
  AUTHORIZED: 'RESUME_AUTHORIZED',
  ESCALATION_INVALID: 'ESCALATION_INVALID',
  ESCALATION_STALE: 'ESCALATION_STALE',
  ESCALATION_REPLAYED: 'ESCALATION_REPLAYED',
  CLIENT_MISMATCH: 'CLIENT_MISMATCH',
  ENVELOPE_DENIED: 'AUTONOMY_ENVELOPE_DENIED',
  AUTHORIZATION_REQUIRED: 'CANONICAL_AUTHORIZATION_REQUIRED',
  AUTHORIZATION_INVALID: 'CANONICAL_AUTHORIZATION_INVALID',
  AUTHORIZATION_DENIED: 'CANONICAL_AUTHORIZATION_DENIED',
  AUTHORIZATION_MISMATCH: 'CANONICAL_AUTHORIZATION_MISMATCH',
  CONTINUATION_PAUSED: 'GOVERNED_CONTINUATION_PAUSED',
  CONTINUATION_STOPPED: 'GOVERNED_CONTINUATION_STOPPED',
  CONTINUATION_DENIED: 'GOVERNED_CONTINUATION_DENIED',
  CONTINUATION_ESCALATED: 'GOVERNED_CONTINUATION_ESCALATED',
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function fingerprint(value) {
  return createHash('sha256').update(stableSerialize(value)).digest('hex');
}

function stamp(now) {
  const value = typeof now === 'function' ? now() : now;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new Error('Human escalation requires a valid timestamp');
  }
  return value;
}

function safeId(value, field) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._-]{3,128}$/.test(value)) {
    throw new Error(`${field} must be a filesystem-safe identifier`);
  }
  return value;
}

function escalationDir(instanceRoot) {
  return join(instanceRoot, HUMAN_ESCALATION_STORAGE_DIR);
}

function escalationPath(instanceRoot, escalationId) {
  return join(escalationDir(instanceRoot), `${safeId(escalationId, 'escalation_id')}.json`);
}

function consumptionPath(instanceRoot, escalationId) {
  return join(escalationDir(instanceRoot), `${safeId(escalationId, 'escalation_id')}.resume.json`);
}

function operationMatches(actual, expected) {
  if (!isRecord(actual) || !isRecord(expected)) return false;
  return actual.operationId === expected.operationId
    && actual.scope === expected.scope
    && actual.deliverableId === expected.deliverableId
    && actual.reviewRequired === expected.reviewRequired
    && actual.humanRequired === expected.humanRequired
    && (actual.governanceAuthority ?? null) === (expected.governanceAuthority ?? null);
}

function executionSnapshot(record) {
  if (!record) return null;
  return {
    execution_id: record.execution_id,
    work_id: record.work_id ?? null,
    work_revision: record.work_revision ?? null,
    request_fingerprint: record.request_fingerprint ?? null,
    state: record.state ?? null,
    phase: record.phase ?? null,
    updated_at: record.updated_at ?? null,
    side_effect_status: record.side_effect?.status ?? 'not_required',
    side_effect_receipt: record.side_effect?.receipt ?? null,
  };
}

function sameExecutionSnapshot(current, saved) {
  return JSON.stringify(executionSnapshot(current)) === JSON.stringify(saved);
}

function resumeResult({
  outcome,
  reasonCode,
  reason,
  escalation,
  continuation = null,
  authorizationEvidenceRef = null,
  consumptionRef = null,
}) {
  const value = deepFreeze({
    kind: AUTHORIZED_RESUME_KIND,
    outcome,
    reason_code: reasonCode,
    reason,
    escalation_id: escalation?.escalation_id ?? null,
    client_id: escalation?.client_id ?? null,
    job_id: escalation?.job_id ?? null,
    work_id: escalation?.work_id ?? null,
    execution_id: escalation?.execution_id ?? null,
    continuation: continuation ? clone(continuation) : null,
    authorization_evidence_ref: authorizationEvidenceRef,
    consumption_ref: consumptionRef,
    authority_granted: false,
  });
  issuedAuthorizedResumeResults.add(value);
  return value;
}

export function isCanonicalAuthorizedResumeResult(value) {
  return Boolean(value && typeof value === 'object' && issuedAuthorizedResumeResults.has(value));
}

export async function readHumanEscalation(instanceRoot, escalationId) {
  try {
    const record = JSON.parse(await readFile(escalationPath(instanceRoot, escalationId), 'utf8'));
    const { record_fingerprint: recordedFingerprint, ...payload } = record;
    if (typeof recordedFingerprint !== 'string' || fingerprint(payload) !== recordedFingerprint) {
      return null;
    }
    return deepFreeze(record);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Re-evaluates governed continuation and persists a durable escalation only
 * when the canonical P9-WU2 decision is ESCALATE.
 */
export async function createHumanEscalation({
  instanceRoot,
  continuation_request,
  escalation_id = `human-escalation-${randomUUID()}`,
  now = () => new Date().toISOString(),
} = {}) {
  if (!isRecord(continuation_request)) throw new Error('continuation_request is required');
  const continuation = await decideGovernedContinuation(continuation_request);
  if (continuation.decision !== GOVERNED_CONTINUATION_DECISIONS.ESCALATE) {
    const error = new Error('Human escalation can only be created from an ESCALATE governed-continuation decision');
    error.code = 'CREATIO_P9_ESCALATION_NOT_REQUIRED';
    throw error;
  }

  const { instanceRoot: requestRoot, client_id: clientId, envelope, job_id: jobId, execution_id: executionId } = continuation_request;
  if (requestRoot !== instanceRoot) throw new Error('Escalation instanceRoot must match continuation request');

  const job = await getJob(instanceRoot, jobId, { client_id: clientId });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  const execution = await readExecutionRecord(instanceRoot, executionId);
  const humanActions = await getHumanActionQueueForJob(instanceRoot, jobId, { client_id: clientId });
  const createdAt = stamp(now);

  const payload = {
    kind: HUMAN_ESCALATION_KIND,
    schema_version: 1,
    escalation_id: safeId(escalation_id, 'escalation_id'),
    created_at: createdAt,
    client_id: clientId,
    job_id: job.job_id,
    job_revision: job.revision,
    work_id: work.workId,
    work_revision: work.revision,
    execution_id: executionId,
    execution_snapshot: executionSnapshot(execution),
    envelope: {
      envelope_id: envelope?.envelope_id ?? null,
      envelope_version: envelope?.envelope_version ?? null,
    },
    continuation_decision: clone(continuation),
    escalation_reason: {
      code: continuation.reason_code,
      text: continuation.reason,
    },
    required_human_action: continuation_request.protected_operation
      ? 'PROVIDE_CANONICAL_AUTHORIZATION'
      : 'RESOLVE_ESCALATED_CONDITION',
    human_action_queue: clone(humanActions),
    requested: clone(continuation_request.requested ?? {}),
    triggered_stop_conditions: clone(continuation_request.triggered_stop_conditions ?? []),
    protected_operation: clone(continuation_request.protected_operation ?? null),
    provenance: {
      source: 'p9-wu2-governed-continuation',
      continuation_kind: continuation.kind,
      envelope_verification: clone(continuation.evidence?.envelope ?? null),
    },
    authority_granted: false,
  };
  const record = deepFreeze({
    ...payload,
    record_fingerprint: fingerprint(payload),
  });

  await mkdir(escalationDir(instanceRoot), { recursive: true });
  await writeFile(escalationPath(instanceRoot, record.escalation_id), `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  return record;
}

/**
 * Evaluate an explicit resume request. This function does not execute,
 * reconcile, retry, invoke providers/tools, or mutate P8 source records.
 */
export async function evaluateAuthorizedResume({
  instanceRoot,
  client_id,
  escalation_id,
  envelope,
  protected_authorization = null,
  now = () => new Date().toISOString(),
} = {}) {
  const escalation = await readHumanEscalation(instanceRoot, escalation_id);
  if (!escalation || escalation.kind !== HUMAN_ESCALATION_KIND) {
    return resumeResult({
      outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
      reasonCode: AUTHORIZED_RESUME_REASON_CODES.ESCALATION_INVALID,
      reason: 'Durable human escalation record is missing or invalid',
      escalation,
    });
  }
  if (escalation.client_id !== client_id) {
    return resumeResult({
      outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
      reasonCode: AUTHORIZED_RESUME_REASON_CODES.CLIENT_MISMATCH,
      reason: 'Escalation is bound to a different client',
      escalation,
    });
  }

  try {
    await readFile(consumptionPath(instanceRoot, escalation_id), 'utf8');
    return resumeResult({
      outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
      reasonCode: AUTHORIZED_RESUME_REASON_CODES.ESCALATION_REPLAYED,
      reason: 'This escalation already produced an authorized resume',
      escalation,
    });
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const envelopeVerification = await verifyAutonomyEnvelope({
    instanceRoot,
    client_id,
    envelope,
    required: escalation.requested,
    now,
  });
  if (
    !envelopeVerification.verified
    || envelopeVerification.envelope_id !== escalation.envelope.envelope_id
    || envelopeVerification.envelope_version !== escalation.envelope.envelope_version
  ) {
    return resumeResult({
      outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
      reasonCode: AUTHORIZED_RESUME_REASON_CODES.ENVELOPE_DENIED,
      reason: envelopeVerification.denialReason ?? 'Autonomy envelope no longer matches the escalation',
      escalation,
    });
  }

  let job;
  let work;
  let execution;
  try {
    job = await getJob(instanceRoot, escalation.job_id, { client_id });
    work = await getWork(instanceRoot, escalation.work_id);
    execution = await readExecutionRecord(instanceRoot, escalation.execution_id);
  } catch {
    return resumeResult({
      outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
      reasonCode: AUTHORIZED_RESUME_REASON_CODES.ESCALATION_STALE,
      reason: 'Escalation correlation can no longer be verified',
      escalation,
    });
  }
  if (
    job.work_ref.work_id !== escalation.work_id
    || job.work_ref.revision !== work.revision
    || work.revision !== escalation.work_revision
    || !execution
    || execution.work_id !== escalation.work_id
    || execution.work_revision !== escalation.work_revision
    || !sameExecutionSnapshot(execution, escalation.execution_snapshot)
  ) {
    return resumeResult({
      outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
      reasonCode: AUTHORIZED_RESUME_REASON_CODES.ESCALATION_STALE,
      reason: 'Job, Work, or Execution state changed after escalation',
      escalation,
    });
  }

  if (escalation.protected_operation) {
    if (!protected_authorization) {
      const continuation = await decideGovernedContinuation({
        instanceRoot,
        client_id,
        envelope,
        job_id: escalation.job_id,
        execution_id: escalation.execution_id,
        requested: escalation.requested,
        triggered_stop_conditions: escalation.triggered_stop_conditions,
        protected_operation: escalation.protected_operation,
        protected_authorization: null,
        human_action_refs: escalation.human_action_queue.map((item) => `evaluation:${item.run_id}:${item.grader_id}`),
        now,
      });
      return resumeResult({
        outcome: AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED,
        reasonCode: AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_REQUIRED,
        reason: 'Human Action completion does not replace canonical authorization',
        escalation,
        continuation,
      });
    }
    if (!isCanonicalAuthorizationResult(protected_authorization)) {
      return resumeResult({
        outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
        reasonCode: AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_INVALID,
        reason: 'Resume authorization is not a canonical authorization result',
        escalation,
      });
    }
    if (protected_authorization.allowed !== true || protected_authorization.decision !== 'APPROVED') {
      return resumeResult({
        outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
        reasonCode: AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_DENIED,
        reason: 'Canonical authorization did not approve the protected operation',
        escalation,
      });
    }
    if (
      protected_authorization.workId !== escalation.work_id
      || protected_authorization.workRevision !== escalation.work_revision
      || !operationMatches(protected_authorization.protectedOperationRef, escalation.protected_operation)
    ) {
      return resumeResult({
        outcome: AUTHORIZED_RESUME_OUTCOMES.DENY,
        reasonCode: AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_MISMATCH,
        reason: 'Canonical authorization is scoped to a different Work revision or protected operation',
        escalation,
      });
    }
  }

  const continuation = await decideGovernedContinuation({
    instanceRoot,
    client_id,
    envelope,
    job_id: escalation.job_id,
    execution_id: escalation.execution_id,
    requested: escalation.requested,
    triggered_stop_conditions: escalation.triggered_stop_conditions,
    protected_operation: escalation.protected_operation,
    protected_authorization,
    human_action_refs: escalation.human_action_queue.map((item) => `evaluation:${item.run_id}:${item.grader_id}`),
    now,
  });

  let outcome;
  let reasonCode;
  if (continuation.decision === GOVERNED_CONTINUATION_DECISIONS.CONTINUE) {
    outcome = AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED;
    reasonCode = AUTHORIZED_RESUME_REASON_CODES.AUTHORIZED;
  } else if (continuation.decision === GOVERNED_CONTINUATION_DECISIONS.STOP) {
    outcome = AUTHORIZED_RESUME_OUTCOMES.STOP;
    reasonCode = AUTHORIZED_RESUME_REASON_CODES.CONTINUATION_STOPPED;
  } else if (continuation.decision === GOVERNED_CONTINUATION_DECISIONS.PAUSE) {
    outcome = AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED;
    reasonCode = AUTHORIZED_RESUME_REASON_CODES.CONTINUATION_PAUSED;
  } else if (continuation.decision === GOVERNED_CONTINUATION_DECISIONS.ESCALATE) {
    outcome = AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED;
    reasonCode = AUTHORIZED_RESUME_REASON_CODES.CONTINUATION_ESCALATED;
  } else {
    outcome = AUTHORIZED_RESUME_OUTCOMES.DENY;
    reasonCode = AUTHORIZED_RESUME_REASON_CODES.CONTINUATION_DENIED;
  }

  const consumptionRef = outcome === AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED
    ? `human-escalation:${escalation.escalation_id}:resume-consumption`
    : null;
  const result = resumeResult({
    outcome,
    reasonCode,
    reason: continuation.reason,
    escalation,
    continuation,
    authorizationEvidenceRef: protected_authorization?.evidenceRef ?? null,
    consumptionRef,
  });

  if (outcome === AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED) {
    const consumption = deepFreeze({
      kind: 'creatio-authorized-resume-consumption/v1',
      escalation_id: escalation.escalation_id,
      client_id,
      consumed_at: stamp(now),
      authorization_evidence_ref: protected_authorization?.evidenceRef ?? null,
      continuation_reason_code: continuation.reason_code,
      authority_granted: false,
    });
    await writeFile(consumptionPath(instanceRoot, escalation_id), `${JSON.stringify(consumption, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  }
  return result;
}
