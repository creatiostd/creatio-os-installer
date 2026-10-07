// P9-WU5 — Provider & Model Constraint Enforcement
// ============================================================================
// Read-only autonomy-scoped provider/model governance. Availability is not
// authority: this boundary only evaluates an explicitly requested pair against
// the canonical autonomy envelope and any durable provider/model continuity
// evidence already attached to the Execution journal record.
// ============================================================================

import { readExecutionRecord } from '../runtime/execution-journal.js';
import { verifyAutonomyEnvelope } from './autonomy-envelope.js';

export const PROVIDER_MODEL_ENFORCEMENT_KIND = 'creatio-autonomy-provider-model-enforcement/v1';
const issuedProviderModelEnforcementResults = new WeakSet();

export const PROVIDER_MODEL_ENFORCEMENT_OUTCOMES = Object.freeze({
  ALLOWED: 'ALLOWED',
  DENY: 'DENY',
  ESCALATE: 'ESCALATE',
});

export const PROVIDER_MODEL_ENFORCEMENT_REASON_CODES = Object.freeze({
  ALLOWED: 'PROVIDER_MODEL_ALLOWED',
  ENVELOPE_DENIED: 'PROVIDER_MODEL_ENVELOPE_DENIED',
  IDENTITY_REQUIRED: 'PROVIDER_MODEL_IDENTITY_REQUIRED',
  EXECUTION_MISSING: 'PROVIDER_MODEL_EXECUTION_MISSING',
  EVIDENCE_CONFLICT: 'PROVIDER_MODEL_EVIDENCE_CONFLICT',
  PROVIDER_SUBSTITUTION: 'PROVIDER_SUBSTITUTION_DENIED',
  MODEL_SUBSTITUTION: 'MODEL_SUBSTITUTION_DENIED',
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function providerEvidenceCandidates(snapshot) {
  if (!isRecord(snapshot)) return [];
  const values = [];
  if (snapshot.providerExecution !== undefined) values.push({ source: 'result_snapshot.providerExecution', value: snapshot.providerExecution });
  if (snapshot.provider_execution !== undefined) values.push({ source: 'result_snapshot.provider_execution', value: snapshot.provider_execution });
  if (isRecord(snapshot.execution) && (snapshot.execution.provider !== undefined || snapshot.execution.model !== undefined)) {
    values.push({ source: 'result_snapshot.execution', value: snapshot.execution });
  }
  if (snapshot.provider !== undefined || snapshot.model !== undefined) {
    values.push({ source: 'result_snapshot', value: snapshot });
  }
  if (Array.isArray(snapshot.executedGraders)) {
    snapshot.executedGraders.forEach((grader, index) => {
      if (isRecord(grader) && grader.providerExecution !== undefined) {
        values.push({ source: `result_snapshot.executedGraders[${index}].providerExecution`, value: grader.providerExecution });
      }
    });
  }
  return values;
}

function normalizePair(candidate) {
  const value = candidate.value;
  if (!isRecord(value)
    || typeof value.provider !== 'string' || value.provider.length === 0
    || typeof value.model !== 'string' || value.model.length === 0) {
    return { invalid: true, source: candidate.source };
  }
  return { provider: value.provider, model: value.model, source: candidate.source };
}

function decision({ outcome, reasonCode, reason, clientId, executionId, envelope, requested, verification, continuity }) {
  const value = deepFreeze({
    kind: PROVIDER_MODEL_ENFORCEMENT_KIND,
    outcome,
    reason_code: reasonCode,
    reason,
    client_id: clientId ?? null,
    execution_id: executionId ?? null,
    envelope_id: envelope?.envelope_id ?? null,
    envelope_version: envelope?.envelope_version ?? null,
    requested_provider: requested?.provider ?? null,
    requested_model: requested?.model ?? null,
    evidence: {
      envelope_verification: verification ?? null,
      continuity,
      policy: {
        provider_switch_mode: 'explicit-manual',
        automatic_fallback_allowed: false,
        retry_may_change_provider_model: false,
      },
    },
    authority_granted: false,
  });
  issuedProviderModelEnforcementResults.add(value);
  return value;
}

export function isCanonicalProviderModelEnforcementResult(value) {
  return Boolean(value && typeof value === 'object' && issuedProviderModelEnforcementResults.has(value));
}

/**
 * Evaluate whether an explicitly requested provider/model pair is permitted by
 * autonomy authority and compatible with durable Execution continuity evidence.
 * This function never selects, invokes, retries, falls back, or mutates state.
 */
export async function evaluateProviderModelEnforcement({
  instanceRoot,
  client_id,
  envelope,
  execution_id,
  requested = {},
  now = () => new Date().toISOString(),
} = {}) {
  const provider = isRecord(requested) ? requested.provider : null;
  const model = isRecord(requested) ? requested.model : null;
  if (typeof provider !== 'string' || provider.length === 0 || typeof model !== 'string' || model.length === 0) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.IDENTITY_REQUIRED,
      reason: 'Explicit provider and model identities are required for provider/model-dependent autonomous progression',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification: null,
      continuity: null,
    });
  }

  const verification = await verifyAutonomyEnvelope({
    instanceRoot,
    client_id,
    envelope,
    required: { provider, model },
    now,
  });
  if (!verification.verified) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.ENVELOPE_DENIED,
      reason: verification.denialReason ?? 'Canonical autonomy envelope denied the requested provider/model pair',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification,
      continuity: null,
    });
  }

  const execution = await readExecutionRecord(instanceRoot, execution_id);
  if (!execution) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.EXECUTION_MISSING,
      reason: 'Execution journal evidence is required for provider/model continuity enforcement',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification,
      continuity: null,
    });
  }

  const candidates = providerEvidenceCandidates(execution.result_snapshot).map(normalizePair);
  if (candidates.some((item) => item.invalid)) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.EVIDENCE_CONFLICT,
      reason: 'Provider/model continuity evidence is malformed',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification,
      continuity: { execution_state: execution.state, evidence_sources: candidates.map(({ source }) => source) },
    });
  }

  const pairs = [...new Map(candidates.map((item) => [`${item.provider}\u0000${item.model}`, item])).values()];
  if (pairs.length > 1) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.EVIDENCE_CONFLICT,
      reason: 'Execution contains conflicting provider/model continuity evidence',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification,
      continuity: { execution_state: execution.state, observed_pairs: pairs },
    });
  }

  const prior = pairs[0] ?? null;
  const continuity = {
    execution_state: execution.state,
    idempotency_key: execution.idempotency_key ?? null,
    prior_provider: prior?.provider ?? null,
    prior_model: prior?.model ?? null,
    evidence_sources: prior ? candidates.map(({ source }) => source) : [],
  };

  if (prior && prior.provider !== provider) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.PROVIDER_SUBSTITUTION,
      reason: 'Provider substitution or fallback is not authorized for the existing Execution continuity',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification,
      continuity,
    });
  }
  if (prior && prior.model !== model) {
    return decision({
      outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.MODEL_SUBSTITUTION,
      reason: 'Model substitution or fallback is not authorized for the existing Execution continuity',
      clientId: client_id,
      executionId: execution_id,
      envelope,
      requested,
      verification,
      continuity,
    });
  }

  return decision({
    outcome: PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.ALLOWED,
    reasonCode: PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.ALLOWED,
    reason: prior
      ? 'Requested provider/model pair is within the envelope and preserves Execution continuity'
      : 'Requested provider/model pair is within the canonical autonomy envelope',
    clientId: client_id,
    executionId: execution_id,
    envelope,
    requested,
    verification,
    continuity,
  });
}
