// P9-WU2 — Governed Continuation Decision
// ============================================================================
// Read-only governance boundary for deciding whether an already-bound
// Job/Work/Execution may advance now. It consumes P9-WU1 canonical envelope
// verification and existing authority/state records; it issues no authority,
// performs no execution, and owns no recovery or side-effect behavior.
// ============================================================================

import { getJob } from '../agency-operations/jobControl.js';
import { isCanonicalAuthorizationResult } from '../execution-control/authorization/authorization-evaluator.js';
import { getWork } from '../product-operations/workModel.js';
import { readExecutionRecord } from '../runtime/execution-journal.js';
import { verifyAutonomyEnvelope } from './autonomy-envelope.js';
import {
  RESOURCE_ENFORCEMENT_OUTCOMES,
  evaluateResourceEnforcement,
} from './resource-enforcement.js';
import {
  PROVIDER_MODEL_ENFORCEMENT_OUTCOMES,
  evaluateProviderModelEnforcement,
} from './provider-model-enforcement.js';
import {
  INTERRUPTION_CONTROL_REASON_CODES,
  INTERRUPTION_CONTROL_STATES,
  evaluateInterruptionControl,
} from './interruption-control.js';

export const GOVERNED_CONTINUATION_KIND = 'creatio-governed-continuation-decision/v1';
const issuedGovernedContinuationDecisions = new WeakSet();

export const GOVERNED_CONTINUATION_DECISIONS = Object.freeze({
  CONTINUE: 'CONTINUE',
  PAUSE: 'PAUSE',
  STOP: 'STOP',
  ESCALATE: 'ESCALATE',
  DENY: 'DENY',
});

export const GOVERNED_CONTINUATION_REASON_CODES = Object.freeze({
  AUTHORIZED: 'CONTINUATION_AUTHORIZED',
  ENVELOPE_DENIED: 'AUTONOMY_ENVELOPE_DENIED',
  STATE_UNREADABLE: 'CONTINUATION_STATE_UNREADABLE',
  JOB_WORK_MISMATCH: 'JOB_WORK_BINDING_MISMATCH',
  JOB_EXECUTION_MISMATCH: 'JOB_EXECUTION_BINDING_MISMATCH',
  WORK_REVISION_MISMATCH: 'WORK_REVISION_MISMATCH',
  EXECUTION_WORK_MISMATCH: 'EXECUTION_WORK_BINDING_MISMATCH',
  JOB_NOT_RUNNING: 'JOB_NOT_RUNNING',
  JOB_BLOCKED: 'JOB_BLOCKED',
  JOB_CANCELLED: 'JOB_CANCELLED',
  JOB_FINISHED: 'JOB_FINISHED',
  WORK_NOT_ACTIVE: 'WORK_NOT_ACTIVE',
  WORK_PAUSED: 'WORK_PAUSED',
  WORK_CANCELLED: 'WORK_CANCELLED',
  WORK_COMPLETED: 'WORK_COMPLETED',
  EXECUTION_MISSING: 'EXECUTION_MISSING',
  EXECUTION_RETRY_REQUIRED: 'EXECUTION_RETRY_REQUIRED',
  EXECUTION_FAILED: 'EXECUTION_FAILED',
  EXECUTION_TERMINAL: 'EXECUTION_TERMINAL',
  AMBIGUOUS_SIDE_EFFECT: 'AMBIGUOUS_SIDE_EFFECT',
  STOP_CONDITION_TRIGGERED: 'STOP_CONDITION_TRIGGERED',
  PROTECTED_AUTHORIZATION_REQUIRED: 'PROTECTED_AUTHORIZATION_REQUIRED',
  PROTECTED_AUTHORIZATION_INVALID: 'PROTECTED_AUTHORIZATION_INVALID',
  PROTECTED_AUTHORIZATION_DENIED: 'PROTECTED_AUTHORIZATION_DENIED',
  PROTECTED_AUTHORIZATION_MISMATCH: 'PROTECTED_AUTHORIZATION_MISMATCH',
  RESOURCE_LIMIT_REACHED: 'RESOURCE_LIMIT_REACHED',
  RESOURCE_LIMIT_EXCEEDED: 'RESOURCE_LIMIT_EXCEEDED',
  RESOURCE_EVIDENCE_UNKNOWN: 'RESOURCE_EVIDENCE_UNKNOWN',
  RESOURCE_ENFORCEMENT_DENIED: 'RESOURCE_ENFORCEMENT_DENIED',
  PROVIDER_MODEL_DENIED: 'PROVIDER_MODEL_ENFORCEMENT_DENIED',
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function textList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item) => typeof item === 'string' && item.length > 0))].sort();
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

function evidenceProjection({
  envelope,
  envelopeVerification,
  job,
  work,
  execution,
  protectedAuthorization,
  humanActionRefs,
  providerModelDecision,
  resourceDecision,
  interruptionDecision,
}) {
  return {
    envelope: {
      envelope_id: envelope?.envelope_id ?? null,
      envelope_version: envelope?.envelope_version ?? null,
      verification_decision: envelopeVerification?.decision ?? null,
      verification_denial_code: envelopeVerification?.denialCode ?? null,
      authority_provenance: envelope?.authority_provenance
        ? {
            kind: envelope.authority_provenance.kind,
            authorization_evidence_ref: envelope.authority_provenance.authorization_evidence_ref,
            human_gate_provenance_ref: envelope.authority_provenance.human_gate_provenance_ref,
          }
        : null,
    },
    job: job
      ? { job_id: job.job_id, revision: job.revision, status: job.status }
      : null,
    work: work
      ? { work_id: work.workId, revision: work.revision, status: work.status }
      : null,
    execution: execution
      ? {
          execution_id: execution.execution_id,
          state: execution.state,
          phase: execution.phase,
          work_id: execution.work_id ?? null,
          work_revision: execution.work_revision ?? null,
          side_effect_status: execution.side_effect?.status ?? 'not_required',
          side_effect_receipt_present: Boolean(execution.side_effect?.receipt),
        }
      : null,
    protected_authorization: protectedAuthorization
      ? {
          canonical: isCanonicalAuthorizationResult(protectedAuthorization),
          decision: protectedAuthorization.decision ?? null,
          allowed: protectedAuthorization.allowed === true,
          work_id: protectedAuthorization.workId ?? null,
          work_revision: protectedAuthorization.workRevision ?? null,
          evidence_refs: { ...(protectedAuthorization.evidenceRefs ?? {}) },
        }
      : null,
    human_action_refs: textList(humanActionRefs),
    interruption_control: interruptionDecision ?? null,
    provider_model_enforcement: providerModelDecision ?? null,
    resource_enforcement: resourceDecision ?? null,
  };
}

function decision({
  outcome,
  reasonCode,
  reason,
  clientId,
  jobId,
  workId,
  executionId,
  evidence,
}) {
  const result = deepFreeze({
    kind: GOVERNED_CONTINUATION_KIND,
    decision: outcome,
    reason_code: reasonCode,
    reason,
    client_id: clientId ?? null,
    job_id: jobId ?? null,
    work_id: workId ?? null,
    execution_id: executionId ?? null,
    evidence,
    authority_granted: false,
  });
  issuedGovernedContinuationDecisions.add(result);
  return result;
}

export function isCanonicalGovernedContinuationDecision(value) {
  return Boolean(value && typeof value === 'object' && issuedGovernedContinuationDecisions.has(value));
}

/**
 * Decide whether an existing autonomous execution may advance now.
 *
 * This function is intentionally read-only. It does not mutate Job, Work,
 * Execution, the autonomy envelope, authorization evidence, or P8 audit state.
 * It does not call recovery/retry reconciliation and performs no side effect.
 */
export async function decideGovernedContinuation({
  instanceRoot,
  client_id,
  envelope,
  job_id,
  execution_id,
  requested = {},
  triggered_stop_conditions = [],
  protected_operation = null,
  protected_authorization = null,
  human_action_refs = [],
  now = () => new Date().toISOString(),
} = {}) {
  const required = isRecord(requested) ? {
    ...(requested.capability ? { capability: requested.capability } : {}),
    ...(requested.action ? { action: requested.action } : {}),
    ...(requested.provider ? { provider: requested.provider } : {}),
    ...(requested.model ? { model: requested.model } : {}),
    ...(requested.side_effect_class ? { side_effect_class: requested.side_effect_class } : {}),
  } : {};

  const envelopeVerification = await verifyAutonomyEnvelope({
    instanceRoot,
    client_id,
    envelope,
    required,
    now,
  });

  const baseIds = {
    clientId: client_id,
    jobId: job_id,
    workId: null,
    executionId: execution_id,
  };

  if (!envelopeVerification.verified) {
    return decision({
      outcome: GOVERNED_CONTINUATION_DECISIONS.DENY,
      reasonCode: GOVERNED_CONTINUATION_REASON_CODES.ENVELOPE_DENIED,
      reason: envelopeVerification.denialReason ?? 'Canonical autonomy envelope verification denied continuation',
      ...baseIds,
      evidence: evidenceProjection({
        envelope,
        envelopeVerification,
        protectedAuthorization: protected_authorization,
        humanActionRefs: human_action_refs,
      }),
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
    return decision({
      outcome: GOVERNED_CONTINUATION_DECISIONS.DENY,
      reasonCode: GOVERNED_CONTINUATION_REASON_CODES.STATE_UNREADABLE,
      reason: error?.code ? `Required state could not be verified (${error.code})` : 'Required state could not be verified',
      ...baseIds,
      evidence: evidenceProjection({
        envelope,
        envelopeVerification,
        job,
        work,
        execution,
        protectedAuthorization: protected_authorization,
        humanActionRefs: human_action_refs,
      }),
    });
  }

  baseIds.workId = work?.workId ?? job?.work_ref?.work_id ?? null;
  let providerModelDecision = null;
  let resourceDecision = null;
  let interruptionDecision = null;
  const evidence = () => evidenceProjection({
    envelope,
    envelopeVerification,
    job,
    work,
    execution,
    protectedAuthorization: protected_authorization,
    humanActionRefs: human_action_refs,
    providerModelDecision,
    resourceDecision,
    interruptionDecision,
  });
  const decide = (outcome, reasonCode, reason) => decision({
    outcome,
    reasonCode,
    reason,
    ...baseIds,
    evidence: evidence(),
  });

  if (!work || job.work_ref.work_id !== work.workId) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.JOB_WORK_MISMATCH,
      'Job Work binding could not be verified');
  }
  if (job.work_ref.revision !== work.revision) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.WORK_REVISION_MISMATCH,
      'Job Work revision is stale relative to current Work');
  }
  if (!execution) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.EXECUTION_MISSING,
      'Execution record is required for governed continuation');
  }
  const correlation = job.execution_correlations.find((item) => item.execution_id === execution_id);
  if (!correlation || correlation.work_id !== work.workId) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.JOB_EXECUTION_MISMATCH,
      'Execution is not canonically correlated to this Job and Work');
  }
  if (execution.work_id !== work.workId || execution.work_revision !== work.revision) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.EXECUTION_WORK_MISMATCH,
      'Execution Work binding does not match current Work');
  }

  interruptionDecision = await evaluateInterruptionControl({
    instanceRoot,
    client_id,
    envelope,
    job_id,
    execution_id,
    triggered_stop_conditions,
    now,
  });
  const snapshotStillMatches = interruptionDecision.evidence?.job?.revision === job.revision
    && interruptionDecision.evidence?.job?.status === job.status
    && interruptionDecision.evidence?.work?.revision === work.revision
    && interruptionDecision.evidence?.work?.status === work.status
    && interruptionDecision.evidence?.execution?.state === execution.state
    && interruptionDecision.evidence?.execution?.phase === execution.phase
    && interruptionDecision.evidence?.execution?.side_effect_status === (execution.side_effect?.status ?? 'not_required');
  if (!snapshotStillMatches) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.STATE_UNREADABLE,
      'Authoritative interruption state changed during continuation evaluation');
  }
  if (interruptionDecision.state === INTERRUPTION_CONTROL_STATES.CANCELLED) {
    const code = interruptionDecision.reason_code === INTERRUPTION_CONTROL_REASON_CODES.WORK_CANCELLED
      ? GOVERNED_CONTINUATION_REASON_CODES.WORK_CANCELLED
      : GOVERNED_CONTINUATION_REASON_CODES.JOB_CANCELLED;
    return decide(GOVERNED_CONTINUATION_DECISIONS.STOP, code, interruptionDecision.reason);
  }
  if (interruptionDecision.state === INTERRUPTION_CONTROL_STATES.STOPPED) {
    const mapping = {
      [INTERRUPTION_CONTROL_REASON_CODES.STOP_CONDITION_TRIGGERED]: GOVERNED_CONTINUATION_REASON_CODES.STOP_CONDITION_TRIGGERED,
      [INTERRUPTION_CONTROL_REASON_CODES.JOB_FINISHED]: GOVERNED_CONTINUATION_REASON_CODES.JOB_FINISHED,
      [INTERRUPTION_CONTROL_REASON_CODES.WORK_COMPLETED]: GOVERNED_CONTINUATION_REASON_CODES.WORK_COMPLETED,
      [INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_FAILED]: GOVERNED_CONTINUATION_REASON_CODES.EXECUTION_FAILED,
      [INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_TERMINAL]: GOVERNED_CONTINUATION_REASON_CODES.EXECUTION_TERMINAL,
    };
    return decide(GOVERNED_CONTINUATION_DECISIONS.STOP,
      mapping[interruptionDecision.reason_code] ?? GOVERNED_CONTINUATION_REASON_CODES.STATE_UNREADABLE,
      interruptionDecision.reason);
  }
  if (interruptionDecision.state === INTERRUPTION_CONTROL_STATES.PAUSED) {
    const mapping = {
      [INTERRUPTION_CONTROL_REASON_CODES.JOB_BLOCKED]: GOVERNED_CONTINUATION_REASON_CODES.JOB_BLOCKED,
      [INTERRUPTION_CONTROL_REASON_CODES.JOB_NOT_RUNNING]: GOVERNED_CONTINUATION_REASON_CODES.JOB_NOT_RUNNING,
      [INTERRUPTION_CONTROL_REASON_CODES.WORK_PAUSED]: GOVERNED_CONTINUATION_REASON_CODES.WORK_PAUSED,
      [INTERRUPTION_CONTROL_REASON_CODES.WORK_NOT_ACTIVE]: GOVERNED_CONTINUATION_REASON_CODES.WORK_NOT_ACTIVE,
      [INTERRUPTION_CONTROL_REASON_CODES.EXECUTION_RETRY_REQUIRED]: GOVERNED_CONTINUATION_REASON_CODES.EXECUTION_RETRY_REQUIRED,
    };
    return decide(GOVERNED_CONTINUATION_DECISIONS.PAUSE,
      mapping[interruptionDecision.reason_code] ?? GOVERNED_CONTINUATION_REASON_CODES.STATE_UNREADABLE,
      interruptionDecision.reason);
  }
  if (interruptionDecision.state === INTERRUPTION_CONTROL_STATES.DENY) {
    if (interruptionDecision.reason_code === INTERRUPTION_CONTROL_REASON_CODES.AMBIGUOUS_SIDE_EFFECT) {
      return decide(GOVERNED_CONTINUATION_DECISIONS.ESCALATE, GOVERNED_CONTINUATION_REASON_CODES.AMBIGUOUS_SIDE_EFFECT,
        interruptionDecision.reason);
    }
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.STATE_UNREADABLE,
      interruptionDecision.reason);
  }

  if (requested.provider !== undefined || requested.model !== undefined) {
    providerModelDecision = await evaluateProviderModelEnforcement({
      instanceRoot,
      client_id,
      envelope,
      execution_id,
      requested: { provider: requested.provider, model: requested.model },
      now,
    });
    if (providerModelDecision.outcome !== PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.ALLOWED) {
      return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.PROVIDER_MODEL_DENIED,
        providerModelDecision.reason);
    }
  }

  resourceDecision = await evaluateResourceEnforcement({
    instanceRoot,
    client_id,
    envelope,
    job_id,
    now,
  });
  if (resourceDecision.outcome === RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_REACHED) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.ESCALATE, GOVERNED_CONTINUATION_REASON_CODES.RESOURCE_LIMIT_REACHED,
      resourceDecision.reason);
  }
  if (resourceDecision.outcome === RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_EXCEEDED) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.ESCALATE, GOVERNED_CONTINUATION_REASON_CODES.RESOURCE_LIMIT_EXCEEDED,
      resourceDecision.reason);
  }
  if (resourceDecision.outcome === RESOURCE_ENFORCEMENT_OUTCOMES.UNKNOWN_EVIDENCE) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.ESCALATE, GOVERNED_CONTINUATION_REASON_CODES.RESOURCE_EVIDENCE_UNKNOWN,
      resourceDecision.reason);
  }
  if (resourceDecision.outcome !== RESOURCE_ENFORCEMENT_OUTCOMES.WITHIN_LIMITS) {
    return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.RESOURCE_ENFORCEMENT_DENIED,
      resourceDecision.reason);
  }

  if (protected_operation !== null && protected_operation !== undefined) {
    if (!isRecord(protected_operation)) {
      return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_INVALID,
        'Protected operation requirement is malformed');
    }
    if (!protected_authorization) {
      return decide(GOVERNED_CONTINUATION_DECISIONS.ESCALATE, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_REQUIRED,
        'Protected operation requires canonical authorization; Human Action evidence is not approval');
    }
    if (!isCanonicalAuthorizationResult(protected_authorization)) {
      return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_INVALID,
        'Protected operation authorization is not canonical');
    }
    if (protected_authorization.allowed !== true || protected_authorization.decision !== 'APPROVED') {
      return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_DENIED,
        'Canonical protected-operation authorization denied the operation');
    }
    if (
      protected_authorization.workId !== work.workId
      || protected_authorization.workRevision !== work.revision
      || !operationMatches(protected_authorization.protectedOperationRef, protected_operation)
    ) {
      return decide(GOVERNED_CONTINUATION_DECISIONS.DENY, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_MISMATCH,
        'Protected-operation authorization is bound to different Work or operation evidence');
    }
  }

  return decide(GOVERNED_CONTINUATION_DECISIONS.CONTINUE, GOVERNED_CONTINUATION_REASON_CODES.AUTHORIZED,
    'Canonical envelope and current bound state permit autonomous progression');
}
