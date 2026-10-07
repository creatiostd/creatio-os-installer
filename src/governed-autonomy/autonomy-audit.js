// P9-WU7 — Autonomy Decision Ledger & Audit Records
// ============================================================================
// Canonical event adapters over the append-only audit store. Source governance
// results remain authoritative in their own domains; these records only make
// their decisions reconstructable.
// ============================================================================

import { randomUUID } from 'node:crypto';

import {
  isCanonicalAutonomyEnvelope,
  isCanonicalAutonomyEnvelopeVerification,
  verifyAutonomyEnvelope,
} from './autonomy-envelope.js';
import {
  AUTONOMY_AUDIT_EVENT_TYPES,
  appendAutonomyAuditRecord,
  autonomyAuditFingerprint,
} from './autonomy-audit-store.js';
import {
  GOVERNED_CONTINUATION_DECISIONS,
  decideGovernedContinuation,
  isCanonicalGovernedContinuationDecision,
} from './governed-continuation.js';
import {
  AUTHORIZED_RESUME_OUTCOMES,
  HUMAN_ESCALATION_KIND,
  isCanonicalAuthorizedResumeResult,
  readHumanEscalation,
} from './human-escalation.js';
import {
  INTERRUPTION_CONTROL_STATES,
  isCanonicalInterruptionControlResult,
} from './interruption-control.js';
import { isCanonicalProviderModelEnforcementResult } from './provider-model-enforcement.js';
import { isCanonicalResourceEnforcementResult } from './resource-enforcement.js';

export { AUTONOMY_AUDIT_EVENT_TYPES } from './autonomy-audit-store.js';

function auditSourceError(message) {
  const error = new Error(message);
  error.code = 'CREATIO_P9_AUDIT_FABRICATED_PROVENANCE';
  return error;
}

function defaultRecordId(eventType) {
  return `${eventType.toLowerCase().replaceAll('_', '-')}-${randomUUID()}`;
}

function sameEnvelope(source, envelope) {
  return source?.envelope_id === envelope.envelope_id && source?.envelope_version === envelope.envelope_version;
}

function requestedEnvelopeRequirements(requested) {
  if (!requested || typeof requested !== 'object' || Array.isArray(requested)) return {};
  return {
    ...(requested.capability ? { capability: requested.capability } : {}),
    ...(requested.action ? { action: requested.action } : {}),
    ...(requested.provider ? { provider: requested.provider } : {}),
    ...(requested.model ? { model: requested.model } : {}),
    ...(requested.side_effect_class ? { side_effect_class: requested.side_effect_class } : {}),
  };
}

function requireCorrelations(source, { client_id, job_id, work_id, execution_id }, fields = ['client_id', 'job_id', 'work_id', 'execution_id']) {
  const expected = { client_id, job_id, work_id, execution_id };
  for (const field of fields) {
    if (source?.[field] !== expected[field]) throw auditSourceError(`Canonical source ${field} does not match requested audit correlation`);
  }
}

async function projectCanonicalEvent({ instanceRoot, event_type, client_id, envelope, job_id, work_id, execution_id, source_result }) {
  if (!isCanonicalAutonomyEnvelope(envelope) || envelope.client_id !== client_id) {
    throw auditSourceError('Canonical autonomy envelope is required for audit provenance');
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_ISSUED) {
    if (source_result !== envelope) throw auditSourceError('ENVELOPE_ISSUED must reference the canonical issued envelope object');
    return {
      outcome: 'ISSUED',
      reason: 'Canonical autonomy envelope issued from explicit human authority',
      source: { kind: envelope.kind, fingerprint: autonomyAuditFingerprint(envelope) },
      gate_refs: ['p9-wu1:autonomy-envelope'],
      evidence_refs: [
        envelope.authority_provenance.authorization_evidence_ref,
        envelope.authority_provenance.human_gate_provenance_ref,
      ].filter(Boolean),
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_VERIFIED) {
    if (!isCanonicalAutonomyEnvelopeVerification(source_result) || !sameEnvelope(source_result, envelope) || source_result.client_id !== client_id) {
      throw auditSourceError('ENVELOPE_VERIFIED requires a canonical verification result for this envelope and client');
    }
    return {
      outcome: source_result.decision,
      reason: source_result.denialReason ?? 'Canonical autonomy envelope verified',
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu1:autonomy-envelope-verification'],
      evidence_refs: source_result.denialCode ? [`denial:${source_result.denialCode}`] : [],
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.CONTINUATION_DECIDED) {
    if (!isCanonicalGovernedContinuationDecision(source_result)) throw auditSourceError('CONTINUATION_DECIDED requires a canonical governed-continuation result');
    requireCorrelations(source_result, { client_id, job_id, work_id, execution_id });
    if (source_result.evidence?.envelope?.envelope_id !== envelope.envelope_id || source_result.evidence?.envelope?.envelope_version !== envelope.envelope_version) {
      throw auditSourceError('Continuation decision envelope evidence does not match');
    }
    return {
      outcome: source_result.decision,
      reason: source_result.reason,
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu2:governed-continuation'],
      evidence_refs: [`reason:${source_result.reason_code}`],
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.RESOURCE_ENFORCEMENT_EVALUATED) {
    if (!isCanonicalResourceEnforcementResult(source_result)) throw auditSourceError('RESOURCE_ENFORCEMENT_EVALUATED requires a canonical resource result');
    requireCorrelations(source_result, { client_id, job_id }, ['client_id', 'job_id']);
    if (!sameEnvelope(source_result, envelope)) throw auditSourceError('Resource result envelope does not match');
    return {
      outcome: source_result.outcome,
      reason: source_result.reason,
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu4:resource-enforcement'],
      evidence_refs: [`p8-cost-usage:${job_id}`, `reason:${source_result.reason_code}`],
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.PROVIDER_MODEL_EVALUATED) {
    if (!isCanonicalProviderModelEnforcementResult(source_result)) throw auditSourceError('PROVIDER_MODEL_EVALUATED requires a canonical provider/model result');
    requireCorrelations(source_result, { client_id, execution_id }, ['client_id', 'execution_id']);
    if (!sameEnvelope(source_result, envelope)) throw auditSourceError('Provider/model result envelope does not match');
    return {
      outcome: source_result.outcome,
      reason: source_result.reason,
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu5:provider-model-enforcement'],
      evidence_refs: [
        `execution:${execution_id}`,
        `provider:${source_result.requested_provider}`,
        `model:${source_result.requested_model}`,
        `reason:${source_result.reason_code}`,
      ],
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.INTERRUPTION_EVALUATED) {
    if (!isCanonicalInterruptionControlResult(source_result)) throw auditSourceError('INTERRUPTION_EVALUATED requires a canonical interruption result');
    requireCorrelations(source_result, { client_id, job_id, work_id, execution_id });
    if (source_result.evidence?.envelope?.envelope_id !== envelope.envelope_id || source_result.evidence?.envelope?.envelope_version !== envelope.envelope_version) {
      throw auditSourceError('Interruption result envelope does not match');
    }
    return {
      outcome: source_result.state,
      reason: source_result.reason,
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu6:interruption-control'],
      evidence_refs: [`execution:${execution_id}`, `reason:${source_result.reason_code}`],
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.HUMAN_ESCALATED) {
    if (source_result?.kind !== HUMAN_ESCALATION_KIND || typeof source_result.escalation_id !== 'string') throw auditSourceError('HUMAN_ESCALATED requires a durable human escalation record');
    const durable = await readHumanEscalation(instanceRoot, source_result.escalation_id);
    if (!durable || autonomyAuditFingerprint(durable) !== autonomyAuditFingerprint(source_result)) throw auditSourceError('Human escalation provenance is missing, tampered, or fabricated');
    requireCorrelations(durable, { client_id, job_id, work_id, execution_id });
    if (durable.envelope?.envelope_id !== envelope.envelope_id || durable.envelope?.envelope_version !== envelope.envelope_version) throw auditSourceError('Escalation envelope does not match');
    return {
      outcome: 'ESCALATED',
      reason: durable.escalation_reason.text,
      source: { kind: durable.kind, fingerprint: durable.record_fingerprint },
      gate_refs: ['p9-wu3:human-escalation'],
      evidence_refs: [`human-escalation:${durable.escalation_id}`, `reason:${durable.escalation_reason.code}`],
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.RESUME_EVALUATED) {
    if (!isCanonicalAuthorizedResumeResult(source_result)) throw auditSourceError('RESUME_EVALUATED requires a canonical authorized-resume result');
    requireCorrelations(source_result, { client_id, job_id, work_id, execution_id });
    return {
      outcome: source_result.outcome,
      reason: source_result.reason,
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu3:authorized-resume'],
      evidence_refs: [
        `human-escalation:${source_result.escalation_id}`,
        source_result.authorization_evidence_ref,
        source_result.consumption_ref,
        `reason:${source_result.reason_code}`,
      ].filter(Boolean),
    };
  }

  if (event_type === AUTONOMY_AUDIT_EVENT_TYPES.AUTONOMY_STOPPED) {
    const continuationStop = isCanonicalGovernedContinuationDecision(source_result)
      && source_result.decision === GOVERNED_CONTINUATION_DECISIONS.STOP;
    const interruptionStop = isCanonicalInterruptionControlResult(source_result)
      && [INTERRUPTION_CONTROL_STATES.STOPPED, INTERRUPTION_CONTROL_STATES.CANCELLED].includes(source_result.state);
    if (!continuationStop && !interruptionStop) throw auditSourceError('AUTONOMY_STOPPED requires a canonical terminal continuation/interruption result');
    if (continuationStop) {
      requireCorrelations(source_result, { client_id, job_id, work_id, execution_id });
      return {
        outcome: source_result.decision,
        reason: source_result.reason,
        source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
        gate_refs: ['p9-wu2:governed-continuation'],
        evidence_refs: [`reason:${source_result.reason_code}`],
      };
    }
    requireCorrelations(source_result, { client_id, job_id, work_id, execution_id });
    return {
      outcome: source_result.state,
      reason: source_result.reason,
      source: { kind: source_result.kind, fingerprint: autonomyAuditFingerprint(source_result) },
      gate_refs: ['p9-wu6:interruption-control'],
      evidence_refs: [`reason:${source_result.reason_code}`],
    };
  }

  throw auditSourceError(`Unsupported autonomy audit event '${event_type}'`);
}

export async function recordAutonomyAuditEvent({
  instanceRoot,
  event_type,
  client_id,
  envelope,
  job_id = null,
  work_id = null,
  execution_id = null,
  source_result,
  record_id = defaultRecordId(event_type),
  previous_record_ref = null,
  correlation_ids = {},
  now = () => new Date().toISOString(),
} = {}) {
  const projected = await projectCanonicalEvent({ instanceRoot, event_type, client_id, envelope, job_id, work_id, execution_id, source_result });
  return appendAutonomyAuditRecord({
    instanceRoot,
    record_id,
    event_type,
    client_id,
    envelope,
    job_id,
    work_id,
    execution_id,
    outcome: projected.outcome,
    reason: projected.reason,
    source: projected.source,
    gate_refs: projected.gate_refs,
    evidence_refs: projected.evidence_refs,
    correlation_ids,
    previous_record_ref,
    now,
  });
}

export async function decideGovernedContinuationWithAudit(request = {}, {
  record_id_prefix = `continuation-audit-${randomUUID()}`,
  previous_record_ref = null,
} = {}) {
  const continuation = await decideGovernedContinuation(request);
  const records = [];
  let previous = previous_record_ref;
  const add = async (suffix, eventType, sourceResult) => {
    const envelopeOnly = eventType === AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_VERIFIED;
    const record = await recordAutonomyAuditEvent({
      instanceRoot: request.instanceRoot,
      event_type: eventType,
      client_id: request.client_id,
      envelope: request.envelope,
      job_id: envelopeOnly ? null : request.job_id,
      work_id: envelopeOnly ? null : continuation.work_id,
      execution_id: envelopeOnly ? null : request.execution_id,
      source_result: sourceResult,
      record_id: `${record_id_prefix}-${suffix}`,
      previous_record_ref: previous,
      now: request.now,
    });
    records.push(record);
    previous = record.record_id;
  };

  try {
    const verification = await verifyAutonomyEnvelope({
      instanceRoot: request.instanceRoot,
      client_id: request.client_id,
      envelope: request.envelope,
      required: requestedEnvelopeRequirements(request.requested),
      now: request.now,
    });
    await add('envelope-verified', AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_VERIFIED, verification);
    if (continuation.evidence?.interruption_control) {
      await add('interruption', AUTONOMY_AUDIT_EVENT_TYPES.INTERRUPTION_EVALUATED, continuation.evidence.interruption_control);
    }
    if (continuation.evidence?.provider_model_enforcement) {
      await add('provider-model', AUTONOMY_AUDIT_EVENT_TYPES.PROVIDER_MODEL_EVALUATED, continuation.evidence.provider_model_enforcement);
    }
    if (continuation.evidence?.resource_enforcement) {
      await add('resource', AUTONOMY_AUDIT_EVENT_TYPES.RESOURCE_ENFORCEMENT_EVALUATED, continuation.evidence.resource_enforcement);
    }
    await add('continuation', AUTONOMY_AUDIT_EVENT_TYPES.CONTINUATION_DECIDED, continuation);
    if (continuation.decision === GOVERNED_CONTINUATION_DECISIONS.STOP) {
      await add('stopped', AUTONOMY_AUDIT_EVENT_TYPES.AUTONOMY_STOPPED, continuation);
    }
  } catch (error) {
    return Object.freeze({
      kind: 'creatio-governed-continuation-audited/v1',
      decision: continuation.decision === GOVERNED_CONTINUATION_DECISIONS.CONTINUE
        ? GOVERNED_CONTINUATION_DECISIONS.DENY
        : continuation.decision,
      continuation,
      audit_persisted: false,
      progression_allowed: false,
      audit_error: Object.freeze({ code: error?.code ?? 'CREATIO_P9_AUDIT_PERSISTENCE_FAILED', message: error?.message ?? 'Required autonomy audit persistence failed' }),
      record_refs: Object.freeze(records.map((record) => record.record_id)),
      authority_granted: false,
    });
  }

  return Object.freeze({
    kind: 'creatio-governed-continuation-audited/v1',
    decision: continuation.decision,
    continuation,
    audit_persisted: true,
    progression_allowed: continuation.decision === GOVERNED_CONTINUATION_DECISIONS.CONTINUE,
    audit_error: null,
    record_refs: Object.freeze(records.map((record) => record.record_id)),
    authority_granted: false,
  });
}

export function resumeAuditAllowsProgression(result) {
  return Boolean(
    isCanonicalAuthorizedResumeResult(result)
    && result.outcome === AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED
  );
}
