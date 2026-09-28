// P9-WU4 — Budget & Usage Enforcement
// ============================================================================
// Read-only enforcement over canonical autonomy limits and authoritative P8
// usage evidence. This boundary never invokes providers, executes Work,
// mutates counters, estimates pricing, or grants authority.
// ============================================================================

import { getCostUsageForJob } from '../agency-operations/operatorControl.js';
import { verifyAutonomyEnvelope } from './autonomy-envelope.js';

export const RESOURCE_ENFORCEMENT_KIND = 'creatio-autonomy-resource-enforcement/v1';
const issuedResourceEnforcementResults = new WeakSet();

export const RESOURCE_ENFORCEMENT_OUTCOMES = Object.freeze({
  WITHIN_LIMITS: 'WITHIN_LIMITS',
  LIMIT_REACHED: 'LIMIT_REACHED',
  LIMIT_EXCEEDED: 'LIMIT_EXCEEDED',
  ESCALATE: 'ESCALATE',
  DENY: 'DENY',
  UNKNOWN_EVIDENCE: 'UNKNOWN_EVIDENCE',
});

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function result({ outcome, reasonCode, reason, clientId, jobId, envelope, checks = [], evidence = null }) {
  const value = deepFreeze({
    kind: RESOURCE_ENFORCEMENT_KIND,
    outcome,
    reason_code: reasonCode,
    reason,
    client_id: clientId ?? null,
    job_id: jobId ?? null,
    envelope_id: envelope?.envelope_id ?? null,
    envelope_version: envelope?.envelope_version ?? null,
    checks,
    evidence,
    authority_granted: false,
  });
  issuedResourceEnforcementResults.add(value);
  return value;
}

export function isCanonicalResourceEnforcementResult(value) {
  return Boolean(value && typeof value === 'object' && issuedResourceEnforcementResults.has(value));
}

function compareLimit(name, actual, limit) {
  if (actual == null || !Number.isFinite(actual)) {
    return { name, limit, actual: null, state: 'UNKNOWN' };
  }
  if (actual > limit) return { name, limit, actual, state: 'EXCEEDED' };
  if (actual === limit) return { name, limit, actual, state: 'REACHED' };
  return { name, limit, actual, state: 'WITHIN' };
}

function tokenValue(aggregation, field) {
  if (aggregation.invocation_count === 0) return 0;
  const coverage = aggregation.usage_coverage;
  if (!coverage || coverage.invocations_without_usage > 0) return null;
  return aggregation.usage?.[field] ?? null;
}

function runtimeAttempts(projection) {
  return projection.executions.some((item) => item.attempts == null)
    ? null
    : projection.aggregation.attempts;
}

function providerAttempts(projection) {
  if (projection.executions.some((item) => item.invocation_count > 0 && item.provider_attempts == null)) return null;
  return projection.executions.reduce((sum, item) => sum + (item.provider_attempts ?? 0), 0);
}

function elapsedDuration(projection) {
  const count = projection.aggregation.invocation_count;
  if (count === 0) return 0;
  if (projection.aggregation.timing?.invocations_with_duration !== count) return null;
  return projection.aggregation.timing.duration_ms;
}

function monetaryCheck(envelope, projection) {
  const budget = envelope.budget_limits;
  if (!budget) return null;
  const aggregation = projection.aggregation;
  const pricing = aggregation.pricing_evidence;
  if (
    aggregation.pricing_coverage !== 'complete'
    || aggregation.monetary_cost == null
    || !pricing
    || pricing.complete !== true
    || pricing.currency !== budget.currency
    || !Array.isArray(pricing.refs)
    || !pricing.refs.includes(budget.pricing_evidence_ref)
  ) {
    return {
      name: 'max_monetary_cost',
      limit: budget.max_monetary_cost,
      actual: null,
      state: 'UNKNOWN',
      evidence_gap: 'Authoritative pricing evidence is missing, partial, incompatible, or does not match the envelope pricing reference',
    };
  }
  return compareLimit('max_monetary_cost', aggregation.monetary_cost, budget.max_monetary_cost);
}

export async function evaluateResourceEnforcement({
  instanceRoot,
  client_id,
  envelope,
  job_id,
  now = () => new Date().toISOString(),
} = {}) {
  const verification = await verifyAutonomyEnvelope({ instanceRoot, client_id, envelope, now });
  if (!verification.verified) {
    return result({
      outcome: RESOURCE_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: 'RESOURCE_ENVELOPE_DENIED',
      reason: verification.denialReason ?? 'Canonical autonomy envelope verification failed',
      clientId: client_id,
      jobId: job_id,
      envelope,
      evidence: { envelope_verification: verification },
    });
  }

  let projection;
  try {
    projection = await getCostUsageForJob(instanceRoot, job_id, { client_id });
  } catch (error) {
    return result({
      outcome: RESOURCE_ENFORCEMENT_OUTCOMES.DENY,
      reasonCode: 'RESOURCE_USAGE_EVIDENCE_DENIED',
      reason: error?.code ? `Authoritative usage evidence could not be verified (${error.code})` : 'Authoritative usage evidence could not be verified',
      clientId: client_id,
      jobId: job_id,
      envelope,
      evidence: { envelope_verification: verification },
    });
  }

  const limits = envelope.usage_limits ?? {};
  const aggregation = projection.aggregation;
  const checks = [];
  const add = (key, actual) => {
    if (limits[key] !== undefined) checks.push(compareLimit(key, actual, limits[key]));
  };
  add('max_invocations', aggregation.invocation_count);
  add('max_input_tokens', tokenValue(aggregation, 'input_tokens'));
  add('max_output_tokens', tokenValue(aggregation, 'output_tokens'));
  add('max_total_tokens', tokenValue(aggregation, 'total_tokens'));
  add('max_runtime_attempts', runtimeAttempts(projection));
  add('max_provider_attempts', providerAttempts(projection));
  add('max_elapsed_ms', elapsedDuration(projection));
  const monetary = monetaryCheck(envelope, projection);
  if (monetary) checks.push(monetary);

  const evidence = {
    envelope_verification: verification,
    usage_projection: projection,
    provenance: {
      source: 'p8-operator-control-cost-usage',
      job_id,
      client_id,
      execution_ids: projection.executions.map(({ execution_id }) => execution_id),
    },
  };

  const unknown = checks.find(({ state }) => state === 'UNKNOWN');
  if (unknown) {
    return result({
      outcome: RESOURCE_ENFORCEMENT_OUTCOMES.UNKNOWN_EVIDENCE,
      reasonCode: 'RESOURCE_EVIDENCE_INCOMPLETE',
      reason: unknown.evidence_gap ?? `Authoritative evidence is incomplete for '${unknown.name}'`,
      clientId: client_id,
      jobId: job_id,
      envelope,
      checks,
      evidence,
    });
  }
  const exceeded = checks.find(({ state }) => state === 'EXCEEDED');
  if (exceeded) {
    return result({
      outcome: RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_EXCEEDED,
      reasonCode: 'RESOURCE_LIMIT_EXCEEDED',
      reason: `Resource limit '${exceeded.name}' is exceeded`,
      clientId: client_id,
      jobId: job_id,
      envelope,
      checks,
      evidence,
    });
  }
  const reached = checks.find(({ state }) => state === 'REACHED');
  if (reached) {
    return result({
      outcome: RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_REACHED,
      reasonCode: 'RESOURCE_LIMIT_REACHED',
      reason: `Resource limit '${reached.name}' is reached`,
      clientId: client_id,
      jobId: job_id,
      envelope,
      checks,
      evidence,
    });
  }
  return result({
    outcome: RESOURCE_ENFORCEMENT_OUTCOMES.WITHIN_LIMITS,
    reasonCode: checks.length === 0 ? 'NO_RESOURCE_LIMITS_CONFIGURED' : 'RESOURCE_LIMITS_WITHIN_BOUNDS',
    reason: checks.length === 0 ? 'No autonomy resource limits are configured' : 'Authoritative usage is within all configured autonomy limits',
    clientId: client_id,
    jobId: job_id,
    envelope,
    checks,
    evidence,
  });
}
