// P9-WU6 — Authoritative Stop, Pause & Cancel Control
// ============================================================================
// Canonical, read-only interruption projection for governed autonomy.
// It consumes existing Job / Work / Execution authority and the P9-WU1
// envelope. It grants no authority, performs no execution, and owns no
// recovery, retry, abort, or side-effect behavior.
// ============================================================================

import { createHash } from 'node:crypto';

import { getJob } from '../agency-operations/jobControl.js';
import { getWork } from '../product-operations/workModel.js';
import { readExecutionRecord } from '../runtime/execution-journal.js';
import { verifyAutonomyEnvelope } from './autonomy-envelope.js';

export const INTERRUPTION_CONTROL_KIND = 'creatio-autonomy-interruption-control/v1';
const issuedInterruptionControlResults = new WeakSet();

export const INTERRUPTION_CONTROL_STATES = Object.freeze({
  CLEAR: 'CLEAR',
  PAUSED: 'PAUSED',
  STOPPED: 'STOPPED',
  CANCELLED: 'CANCELLED',
  DENY: 'DENY',
});

export const INTERRUPTION_CONTROL_REASON_CODES = Object.freeze({
  CLEAR: 'NO_AUTHORITATIVE_INTERRUPTION',
  ENVELOPE_DENIED: 'AUTONOMY_ENVELOPE_DENIED',
  STATE_UNREADABLE: 'INTERRUPTION_STATE_UNREADABLE',
  JOB_WORK_MISMATCH: 'JOB_WORK_BINDING_MISMATCH',
  WORK_REVISION_MISMATCH: 'WORK_REVISION_MISMATCH',
  JOB_EXECUTION_MISMATCH: 'JOB_EXECUTION_BINDING_MISMATCH',
  EXECUTION_WORK_MISMATCH: 'EXECUTION_WORK_BINDING_MISMATCH',
  CONTROL_EVIDENCE_INVALID: 'INTERRUPTION_CONTROL_EVIDENCE_INVALID',
  CONTROL_EVIDENCE_STALE: 'INTERRUPTION_CONTROL_EVIDENCE_STALE',
  JOB_CANCELLED: 'JOB_CANCELLED',
  WORK_CANCELLED: 'WORK_CANCELLED',
  STOP_CONDITION_TRIGGERED: 'STOP_CONDITION_TRIGGERED',
  JOB_FINISHED: 'JOB_FINISHED',
  WORK_COMPLETED: 'WORK_COMPLETED',
  EXECUTION_FAILED: 'EXECUTION_FAILED',
  EXECUTION_TERMINAL: 'EXECUTION_TERMINAL',
  JOB_BLOCKED: 'JOB_BLOCKED',
  JOB_NOT_RUNNING: 'JOB_NOT_RUNNING',
  WORK_PAUSED: 'WORK_PAUSED',
  WORK_NOT_ACTIVE: 'WORK_NOT_ACTIVE',
  EXECUTION_RETRY_REQUIRED: 'EXECUTION_RETRY_REQUIRED',
  AMBIGUOUS_SIDE_EFFECT: 'AMBIGUOUS_SIDE_EFFECT',
  UNKNOWN_EXECUTION_STATE: 'UNKNOWN_EXECUTION_STATE',
});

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

function fingerprint(value) {
  return createHash('sha256').update(stableSerialize(value)).digest('hex');
}

function textList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item) => typeof item === 'string' && item.length > 0))].sort();
}

function sourceSnapshot({ envelope, envelopeVerification, job, work, execution, triggeredStopConditions }) {
  return {
    envelope: {
      envelope_id: envelope?.envelope_id ?? null,
      envelope_version: envelope?.envelope_version ?? null,
      verified: envelopeVerification?.verified === true,
      verification_decision: envelopeVerification?.decision ?? null,
    },
    job: job ? { job_id: job.job_id, revision: job.revision, status: job.status } : null,
    work: work ? { work_id: work.workId, revision: work.revision, status: work.status } : null,
    execution: execution ? {
      execution_id: execution.execution_id,
      work_id: execution.work_id ?? null,
      work_revision: execution.work_revision ?? null,
      state: execution.state ?? null,
      phase: execution.phase ?? null,
      side_effect_status: execution.side_effect?.status ?? 'not_required',
      side_effect_receipt_present: Boolean(execution.side_effect?.receipt),
    } : null,
    triggered_stop_conditions: textList(triggeredStopConditions),
  };
}

function result({ state, reasonCode, reason, clientId, jobId, workId, executionId, evidence }) {
  const payload = {
    kind: INTERRUPTION_CONTROL_KIND,
    state,
    reason_code: reasonCode,
    reason,
    client_id: clientId ?? null,
    job_id: jobId ?? null,
    work_id: workId ?? null,
    execution_id: executionId ?? null,
    evidence,
    authority_granted: false,
  };
  const value = deepFreeze({ ...payload, integrity_fingerprint: fingerprint(payload) });
  issuedInterruptionControlResults.add(value);
  return value;
}

export function isCanonicalInterruptionControlResult(value) {
  return Boolean(value && typeof value === 'object' && issuedInterruptionControlResults.has(value));
}

function priorEvidenceStatus(controlEvidence, current) {
  if (controlEvidence === null || controlEvidence === undefined) return { ok: true };
  if (!isRecord(controlEvidence) || controlEvidence.kind !== INTERRUPTION_CONTROL_KIND) {
    return { ok: false, stale: false };
  }
  const { integrity_fingerprint: recordedFingerprint, ...payload } = controlEvidence;
  if (typeof recordedFingerprint !== 'string' || fingerprint(payload) !== recordedFingerprint) {
    return { ok: false, stale: false };
  }
  const sameContext = controlEvidence.client_id === current.client_id
    && controlEvidence.job_id === current.job_id
    && controlEvidence.work_id === current.work_id
    && controlEvidence.execution_id === current.execution_id
    && controlEvidence.evidence?.envelope?.envelope_id === current.evidence.envelope.envelope_id
    && controlEvidence.evidence?.envelope?.envelope_version === current.evidence.envelope.envelope_version;
  if (!sameContext) return { ok: false, stale: false };

  const sameSources = stableSerialize(controlEvidence.evidence?.job ?? null) === stableSerialize(current.evidence.job)
    && stableSerialize(controlEvidence.evidence?.work ?? null) === stableSerialize(current.evidence.work)
    && stableSerialize(controlEvidence.evidence?.execution ?? null) === stableSerialize(current.evidence.execution)
    && stableSerialize(controlEvidence.evidence?.triggered_stop_conditions ?? [])
      === stableSerialize(current.evidence.triggered_stop_conditions);
  return sameSources ? { ok: true } : { ok: false, stale: true };
}

/**
 * Evaluate whether current authoritative state interrupts autonomous
 * continuation. Existing source records are read only and remain authoritative.
 * Optional control_evidence is previous projection evidence only; it never
 * grants permission and is rejected when tampered, mismatched, or stale.
 */
export async function evaluateInterruptionControl({
  instanceRoot,
  client_id,
  envelope,
  job_id,
  execution_id,
  triggered_stop_conditions = [],
  control_evidence = null,
  now = () => new Date().toISOString(),
} = {}) {
  const envelopeVerification = await verifyAutonomyEnvelope({
    instanceRoot,
    client_id,
    envelope,
    required: {},
    now,
  });
  const base = { clientId: client_id, jobId: job_id, workId: null, executionId: execution_id };
  if (!envelopeVerification.verified) {
    return result({
      state: INTERRUPTION_CONTROL_STATES.DENY,
      reasonCode: INTERRUPTION_CONTROL_REASON_CODES.ENVELOPE_DENIED,
      reason: envelopeVerification.denialReason ?? 'Canonical autonomy envelope verification failed',
      ...base,
      evidence: sourceSnapshot({ envelope, envelopeVerification, triggeredStopConditions: triggered_stop_conditions }),
    });
  }

  let job;
  let work;
  let execution;
  try {
    job = await getJob(instanceRoot, job_id, { client_id });
    work = await getWork(instanceRoot, job.work_ref.work_id);
    execution = await readExecutionRecord(instanceRoot, execution_id);
  } catch (error) {
    return result({
      state: INTERRUPTION_CONTROL_STATES.DENY,
      reasonCode: INTERRUPTION_CONTROL_REASON_CODES.STATE_UNREADABLE,
      reason: error?.code ? `Required interruption state could not be verified (${error.code})` : 'Required interruption state could not be verified',
      ...base,
      evidence: sourceSnapshot({ envelope, envelopeVerification, job, work, execution, triggeredStopConditions: triggered_stop_conditions }),
    });
  }
  base.workId = work?.workId ?? job?.work_ref?.work_id ?? null;
  const evidence = sourceSnapshot({ envelope, envelopeVerification, job, work, execution, triggeredStopConditions: triggered_stop_conditions });
  const current = {
    client_id,
    job_id,
    work_id: base.workId,
    execution_id,
    evidence,
  };
  const decide = (state, reasonCode, reason) => result({ state, reasonCode, reason, ...base, evidence });

  if (!work || job.work_ref.work_id !== work.workId) {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.JOB_WORK_MISMATCH,
      'Job Work binding could not be verified');
  }
  if (job.work_ref.revision !== work.revision) {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.WORK_REVISION_MISMATCH,
      'Job Work revision is stale relative to current Work');
  }
  if (!execution) {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.STATE_UNREADABLE,
      'Execution record is required for interruption control');
  }
  const correlation = job.execution_correlations.find((item) => item.execution_id === execution_id);
  if (!correlation || correlation.work_id !== work.workId) {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.JOB_EXECUTION_MISMATCH,
      'Execution is not canonically correlated to this Job and Work');
  }
  if (execution.work_id !== work.workId || execution.work_revision !== work.revision) {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_WORK_MISMATCH,
      'Execution Work binding does not match current Work');
  }

  const prior = priorEvidenceStatus(control_evidence, current);
  if (!prior.ok) {
    return decide(
      INTERRUPTION_CONTROL_STATES.DENY,
      prior.stale ? INTERRUPTION_CONTROL_REASON_CODES.CONTROL_EVIDENCE_STALE : INTERRUPTION_CONTROL_REASON_CODES.CONTROL_EVIDENCE_INVALID,
      prior.stale ? 'Prior interruption control evidence is stale relative to current authoritative state' : 'Prior interruption control evidence is invalid, tampered, or mismatched',
    );
  }

  // Strongest authoritative controls win. Less restrictive evidence can never
  // weaken cancellation or terminal stop semantics.
  if (job.status === 'cancelled') {
    return decide(INTERRUPTION_CONTROL_STATES.CANCELLED, INTERRUPTION_CONTROL_REASON_CODES.JOB_CANCELLED, 'Job is cancelled');
  }
  if (work.status === 'cancelled') {
    return decide(INTERRUPTION_CONTROL_STATES.CANCELLED, INTERRUPTION_CONTROL_REASON_CODES.WORK_CANCELLED, 'Work is cancelled');
  }

  const triggered = textList(triggered_stop_conditions);
  const matchedStop = triggered.find((item) => envelope.stop_conditions.includes(item));
  if (matchedStop) {
    return decide(INTERRUPTION_CONTROL_STATES.STOPPED, INTERRUPTION_CONTROL_REASON_CODES.STOP_CONDITION_TRIGGERED,
      `Envelope stop condition '${matchedStop}' is active`);
  }
  if (job.status === 'finished') {
    return decide(INTERRUPTION_CONTROL_STATES.STOPPED, INTERRUPTION_CONTROL_REASON_CODES.JOB_FINISHED, 'Job is finished');
  }
  if (work.status === 'completed') {
    return decide(INTERRUPTION_CONTROL_STATES.STOPPED, INTERRUPTION_CONTROL_REASON_CODES.WORK_COMPLETED, 'Work is completed');
  }
  if (execution.state === 'failed') {
    return decide(INTERRUPTION_CONTROL_STATES.STOPPED, INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_FAILED,
      'Execution journal records a terminal operational failure');
  }
  if (execution.state === 'terminal') {
    return decide(INTERRUPTION_CONTROL_STATES.STOPPED, INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_TERMINAL,
      'Execution is already terminal');
  }

  if (execution.side_effect?.status === 'claimed') {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.AMBIGUOUS_SIDE_EFFECT,
      'External side effect is claimed without a durable receipt; execution-journal recovery remains authoritative');
  }

  if (job.status === 'blocked') {
    return decide(INTERRUPTION_CONTROL_STATES.PAUSED, INTERRUPTION_CONTROL_REASON_CODES.JOB_BLOCKED, 'Job is operationally blocked');
  }
  if (job.status !== 'running') {
    return decide(INTERRUPTION_CONTROL_STATES.PAUSED, INTERRUPTION_CONTROL_REASON_CODES.JOB_NOT_RUNNING,
      `Job status '${job.status}' does not permit autonomous progression`);
  }
  if (work.status === 'paused') {
    return decide(INTERRUPTION_CONTROL_STATES.PAUSED, INTERRUPTION_CONTROL_REASON_CODES.WORK_PAUSED, 'Work is paused');
  }
  if (work.status !== 'active') {
    return decide(INTERRUPTION_CONTROL_STATES.PAUSED, INTERRUPTION_CONTROL_REASON_CODES.WORK_NOT_ACTIVE,
      `Work status '${work.status}' does not permit autonomous progression`);
  }
  if (execution.state === 'retryable') {
    return decide(INTERRUPTION_CONTROL_STATES.PAUSED, INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_RETRY_REQUIRED,
      'Execution requires recovery/retry handling by the execution-journal boundary');
  }
  if (execution.state !== 'incomplete') {
    return decide(INTERRUPTION_CONTROL_STATES.DENY, INTERRUPTION_CONTROL_REASON_CODES.UNKNOWN_EXECUTION_STATE,
      `Execution state '${execution.state}' is not recognized for interruption control`);
  }

  return decide(INTERRUPTION_CONTROL_STATES.CLEAR, INTERRUPTION_CONTROL_REASON_CODES.CLEAR,
    'No authoritative interruption prevents autonomous continuation');
}
