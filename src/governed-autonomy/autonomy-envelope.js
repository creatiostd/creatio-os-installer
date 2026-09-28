// P9-WU1 — Autonomy Envelope & Canonical Verification
// ============================================================================
// This module defines bounded autonomy authority only. It does not continue
// Jobs, execute Work, authorize protected operations, recover executions, or
// perform side effects.
//
// Human authority is consumed from the existing canonical execution
// authorization boundary. The envelope can only narrow that authority.
// ============================================================================

import { createHash } from 'node:crypto';

import { isCanonicalAuthorizationResult } from '../execution-control/authorization/authorization-evaluator.js';
import { readClientIdentity } from '../lib/clientIdentity.js';

export const AUTONOMY_ENVELOPE_KIND = 'creatio-autonomy-envelope/v1';
export const AUTONOMY_ENVELOPE_SCHEMA_VERSION = 1;
export const AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE = 'governed-autonomy-envelope';
export const AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION = 'issue-autonomy-envelope';

export const AUTONOMY_ENVELOPE_ERROR_CODES = Object.freeze({
  INVALID_INPUT: 'CREATIO_OS_AUTONOMY_ENVELOPE_INVALID_INPUT',
  INVALID_ENVELOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_INVALID',
  MISSING_AUTHORITY: 'CREATIO_OS_AUTONOMY_ENVELOPE_AUTHORITY_MISSING',
  FABRICATED_AUTHORITY: 'CREATIO_OS_AUTONOMY_ENVELOPE_AUTHORITY_FABRICATED',
  SELF_ISSUED_AUTHORITY: 'CREATIO_OS_AUTONOMY_ENVELOPE_AUTHORITY_SELF_ISSUED',
  AUTHORITY_SCOPE_MISMATCH: 'CREATIO_OS_AUTONOMY_ENVELOPE_AUTHORITY_SCOPE_MISMATCH',
  CLIENT_IDENTITY_MISSING: 'CREATIO_OS_AUTONOMY_ENVELOPE_CLIENT_IDENTITY_MISSING',
  CLIENT_MISMATCH: 'CREATIO_OS_AUTONOMY_ENVELOPE_CLIENT_MISMATCH',
});

export const AUTONOMY_ENVELOPE_DENIAL_CODES = Object.freeze({
  MISSING_ENVELOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_MISSING',
  MALFORMED_ENVELOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_MALFORMED',
  FABRICATED_ENVELOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_FABRICATED',
  MUTATED_AUTHORITY: 'CREATIO_OS_AUTONOMY_ENVELOPE_MUTATED',
  NOT_YET_VALID: 'CREATIO_OS_AUTONOMY_ENVELOPE_NOT_YET_VALID',
  EXPIRED: 'CREATIO_OS_AUTONOMY_ENVELOPE_EXPIRED',
  CLIENT_IDENTITY_MISSING: 'CREATIO_OS_AUTONOMY_ENVELOPE_CLIENT_IDENTITY_MISSING',
  CLIENT_MISMATCH: 'CREATIO_OS_AUTONOMY_ENVELOPE_CLIENT_MISMATCH',
  CAPABILITY_OUTSIDE_SCOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_CAPABILITY_OUTSIDE_SCOPE',
  ACTION_OUTSIDE_SCOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_ACTION_OUTSIDE_SCOPE',
  PROVIDER_OUTSIDE_SCOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_PROVIDER_OUTSIDE_SCOPE',
  MODEL_OUTSIDE_SCOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_MODEL_OUTSIDE_SCOPE',
  SIDE_EFFECT_OUTSIDE_SCOPE: 'CREATIO_OS_AUTONOMY_ENVELOPE_SIDE_EFFECT_OUTSIDE_SCOPE',
});

const issuedEnvelopes = new WeakMap();
const issuedVerificationResults = new WeakSet();

function envelopeError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 256) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE,
      `${field} must be a non-empty string up to 256 characters`,
    );
  }
  return value.trim();
}

function normalizeTextList(value, field, { allowEmpty = false } = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE,
      `${field} must be ${allowEmpty ? 'an array' : 'a non-empty array'}`,
    );
  }
  const normalized = [...new Set(value.map((item) => requireText(item, field)))];
  if (!allowEmpty && normalized.length === 0) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, `${field} cannot be empty`);
  }
  return normalized;
}

function normalizeProviderConstraints(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE,
      'provider_constraints must be a non-empty array',
    );
  }
  const seen = new Set();
  return value.map((constraint) => {
    if (!isRecord(constraint)) {
      throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'provider constraint must be an object');
    }
    const provider = requireText(constraint.provider, 'provider_constraints.provider');
    if (seen.has(provider)) {
      throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, `duplicate provider constraint '${provider}'`);
    }
    seen.add(provider);
    return {
      provider,
      models: normalizeTextList(constraint.models, `provider_constraints.${provider}.models`),
    };
  });
}

function normalizeUsageLimits(value) {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'usage_limits must be an object when supplied');
  }
  const allowed = [
    'max_invocations',
    'max_input_tokens',
    'max_output_tokens',
    'max_total_tokens',
    'max_runtime_attempts',
    'max_provider_attempts',
    'max_elapsed_ms',
  ];
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, `unknown usage limit '${unknown[0]}'`);
  }
  const normalized = {};
  for (const key of allowed) {
    if (value[key] === undefined) continue;
    if (!Number.isInteger(value[key]) || value[key] < 0) {
      throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, `${key} must be an integer >= 0`);
    }
    normalized[key] = value[key];
  }
  return normalized;
}

function normalizeBudgetLimits(value) {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'budget_limits must be an object when supplied');
  }
  const allowed = ['max_monetary_cost', 'currency', 'pricing_evidence_ref'];
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, `unknown budget limit '${unknown[0]}'`);
  }
  if (!Number.isFinite(value.max_monetary_cost) || value.max_monetary_cost < 0) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'max_monetary_cost must be a number >= 0');
  }
  return {
    max_monetary_cost: value.max_monetary_cost,
    currency: requireText(value.currency, 'budget_limits.currency'),
    pricing_evidence_ref: requireText(value.pricing_evidence_ref, 'budget_limits.pricing_evidence_ref'),
  };
}

function parseTimestamp(value, field) {
  const text = requireText(value, field);
  const time = Date.parse(text);
  if (!Number.isFinite(time)) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, `${field} must be an ISO-compatible timestamp`);
  }
  return { text, time };
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function fingerprint(value) {
  return createHash('sha256').update(stableSerialize(value)).digest('hex');
}

function validateVisibleEnvelopeShape(value) {
  if (!isRecord(value)) return false;
  if (value.kind !== AUTONOMY_ENVELOPE_KIND) return false;
  if (value.schema_version !== AUTONOMY_ENVELOPE_SCHEMA_VERSION) return false;
  if (typeof value.envelope_id !== 'string' || value.envelope_id.length === 0) return false;
  if (!Number.isInteger(value.envelope_version) || value.envelope_version < 1) return false;
  if (typeof value.client_id !== 'string' || value.client_id.length === 0) return false;
  if (!isRecord(value.authority_provenance) || value.authority_provenance.kind !== 'human') return false;
  if (!Array.isArray(value.permitted_capabilities) || value.permitted_capabilities.length === 0) return false;
  if (!Array.isArray(value.permitted_actions) || value.permitted_actions.length === 0) return false;
  if (!Array.isArray(value.provider_constraints) || value.provider_constraints.length === 0) return false;
  if (!Array.isArray(value.side_effect_classes)) return false;
  if (!isRecord(value.validity)) return false;
  if (!Array.isArray(value.stop_conditions) || value.stop_conditions.length === 0) return false;
  return true;
}

function verificationResult({ verified, envelope, denialCode, denialReason }) {
  const result = Object.freeze({
    kind: 'creatio-autonomy-envelope-verification/v1',
    verified: Boolean(verified),
    decision: verified ? 'VERIFIED' : 'DENIED',
    envelope_id: envelope?.envelope_id ?? null,
    envelope_version: envelope?.envelope_version ?? null,
    client_id: envelope?.client_id ?? null,
    ...(denialCode ? { denialCode } : {}),
    ...(denialReason ? { denialReason } : {}),
  });
  issuedVerificationResults.add(result);
  return result;
}

function deny(envelope, denialCode, denialReason) {
  return verificationResult({ verified: false, envelope, denialCode, denialReason });
}

async function requireClientBinding(instanceRoot, clientId) {
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0 || typeof clientId !== 'string' || clientId.length === 0) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_INPUT, 'instanceRoot and client_id are required');
  }
  const identity = await readClientIdentity(instanceRoot);
  if (!identity?.slug) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.CLIENT_IDENTITY_MISSING, 'client-identity.json is required');
  }
  if (identity.slug !== clientId) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.CLIENT_MISMATCH,
      'Autonomy envelope client_id does not match the workspace client identity',
      { expected: identity.slug, provided: clientId },
    );
  }
  return identity;
}

function requireCanonicalHumanAuthority(authority) {
  if (!authority) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.MISSING_AUTHORITY, 'Canonical human authority is required');
  }
  if (authority.deciderKind !== 'human') {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.SELF_ISSUED_AUTHORITY,
      'Autonomy envelopes require explicit human-granted authority; agent or self-issued authority is rejected',
    );
  }
  if (!isCanonicalAuthorizationResult(authority) || authority.allowed !== true || authority.decision !== 'APPROVED') {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.FABRICATED_AUTHORITY,
      'Authority must be an approved canonical authorization result',
    );
  }
  if (
    authority.protectedOperationRef?.operationId !== AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION
    || authority.protectedOperationRef?.scope !== AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE
  ) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.AUTHORITY_SCOPE_MISMATCH,
      'Canonical human authority is not scoped to autonomy-envelope issuance',
    );
  }
  const humanProvenanceRef = authority.evidenceRefs?.human_gate_provenance_ref;
  if (typeof humanProvenanceRef !== 'string' || humanProvenanceRef.length === 0) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.FABRICATED_AUTHORITY,
      'Canonical authority must preserve verified human-gate provenance',
    );
  }
  return authority;
}

function normalizeDraft(draft, authority, issuedAt) {
  if (!isRecord(draft)) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'Envelope draft must be an object');
  }
  const envelopeId = requireText(draft.envelope_id, 'envelope_id');
  if (!Number.isInteger(draft.envelope_version) || draft.envelope_version < 1) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'envelope_version must be an integer >= 1');
  }
  const clientId = requireText(draft.client_id, 'client_id');
  const validFrom = parseTimestamp(draft.valid_from, 'valid_from');
  const expiresAt = parseTimestamp(draft.expires_at, 'expires_at');
  if (validFrom.time >= expiresAt.time) {
    throw envelopeError(AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE, 'valid_from must be earlier than expires_at');
  }

  return {
    kind: AUTONOMY_ENVELOPE_KIND,
    schema_version: AUTONOMY_ENVELOPE_SCHEMA_VERSION,
    envelope_id: envelopeId,
    envelope_version: draft.envelope_version,
    client_id: clientId,
    issued_at: issuedAt,
    authority_provenance: {
      kind: 'human',
      authorization_version: authority.authorizationVersion,
      authorization_evidence_ref: authority.evidenceRef,
      human_gate_provenance_ref: authority.evidenceRefs.human_gate_provenance_ref,
      protected_operation: {
        operation_id: authority.protectedOperationRef.operationId,
        scope: authority.protectedOperationRef.scope,
        deliverable_id: authority.protectedOperationRef.deliverableId,
      },
      work_id: authority.workId,
      work_revision: authority.workRevision,
    },
    permitted_capabilities: normalizeTextList(draft.permitted_capabilities, 'permitted_capabilities'),
    permitted_actions: normalizeTextList(draft.permitted_actions, 'permitted_actions'),
    provider_constraints: normalizeProviderConstraints(draft.provider_constraints),
    side_effect_classes: normalizeTextList(draft.side_effect_classes ?? [], 'side_effect_classes', { allowEmpty: true }),
    validity: {
      valid_from: validFrom.text,
      expires_at: expiresAt.text,
    },
    usage_limits: normalizeUsageLimits(draft.usage_limits),
    budget_limits: normalizeBudgetLimits(draft.budget_limits),
    stop_conditions: normalizeTextList(draft.stop_conditions, 'stop_conditions'),
  };
}

/**
 * Issue an in-memory canonical autonomy envelope from canonical human-granted
 * authorization. This creates bounded authority only; it does not persist,
 * execute, continue, retry, or approve protected operations.
 */
export async function issueAutonomyEnvelope({ instanceRoot, client_id, authority, envelope, now = () => new Date().toISOString() } = {}) {
  const canonicalAuthority = requireCanonicalHumanAuthority(authority);
  await requireClientBinding(instanceRoot, client_id);

  const issuedAt = requireText(typeof now === 'function' ? now() : now, 'issued_at');
  const normalized = normalizeDraft(envelope, canonicalAuthority, issuedAt);
  if (normalized.client_id !== client_id) {
    throw envelopeError(
      AUTONOMY_ENVELOPE_ERROR_CODES.CLIENT_MISMATCH,
      'Envelope client_id must match the explicitly verified client binding',
      { expected: client_id, provided: normalized.client_id },
    );
  }

  const canonical = deepFreeze(normalized);
  issuedEnvelopes.set(canonical, fingerprint(canonical));
  return canonical;
}

export function isCanonicalAutonomyEnvelope(value) {
  const expected = value && typeof value === 'object' ? issuedEnvelopes.get(value) : null;
  return Boolean(expected && fingerprint(value) === expected);
}

export function isCanonicalAutonomyEnvelopeVerification(value) {
  return Boolean(value && typeof value === 'object' && issuedVerificationResults.has(value));
}

/**
 * Verify envelope identity, immutability, time/client binding, and optional
 * requested scope. This is a read-only boundary; it grants no protected
 * operation authorization and performs no execution.
 */
export async function verifyAutonomyEnvelope({
  instanceRoot,
  client_id,
  envelope,
  required = {},
  now = () => new Date().toISOString(),
} = {}) {
  if (envelope === undefined || envelope === null) {
    return deny(null, AUTONOMY_ENVELOPE_DENIAL_CODES.MISSING_ENVELOPE, 'Autonomy envelope is required');
  }
  if (!validateVisibleEnvelopeShape(envelope)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.MALFORMED_ENVELOPE, 'Autonomy envelope is malformed or unsupported');
  }

  const expectedFingerprint = issuedEnvelopes.get(envelope);
  if (!expectedFingerprint) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.FABRICATED_ENVELOPE, 'Envelope was not issued by the canonical autonomy-envelope boundary');
  }
  if (fingerprint(envelope) !== expectedFingerprint) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.MUTATED_AUTHORITY, 'Envelope authority differs from its issued immutable snapshot');
  }

  let identity;
  try {
    identity = await readClientIdentity(instanceRoot);
  } catch {
    identity = null;
  }
  if (!identity?.slug) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.CLIENT_IDENTITY_MISSING, 'Canonical client identity is missing or unreadable');
  }
  if (identity.slug !== client_id || envelope.client_id !== client_id) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.CLIENT_MISMATCH, 'Envelope, requested client, and workspace client identity must match');
  }

  const current = Date.parse(typeof now === 'function' ? now() : now);
  if (!Number.isFinite(current)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.MALFORMED_ENVELOPE, 'Verification time is invalid');
  }
  if (current < Date.parse(envelope.validity.valid_from)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.NOT_YET_VALID, 'Envelope validity window has not started');
  }
  if (current >= Date.parse(envelope.validity.expires_at)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.EXPIRED, 'Envelope validity window has expired');
  }

  if (!isRecord(required)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.MALFORMED_ENVELOPE, 'Required scope must be an object');
  }
  if (required.capability && !envelope.permitted_capabilities.includes(required.capability)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.CAPABILITY_OUTSIDE_SCOPE, `Capability '${required.capability}' is outside the envelope`);
  }
  if (required.action && !envelope.permitted_actions.includes(required.action)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.ACTION_OUTSIDE_SCOPE, `Action '${required.action}' is outside the envelope`);
  }
  if (required.provider) {
    const providerConstraint = envelope.provider_constraints.find((item) => item.provider === required.provider);
    if (!providerConstraint) {
      return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.PROVIDER_OUTSIDE_SCOPE, `Provider '${required.provider}' is outside the envelope`);
    }
    if (required.model && !providerConstraint.models.includes(required.model)) {
      return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.MODEL_OUTSIDE_SCOPE, `Model '${required.model}' is outside the provider constraint`);
    }
  } else if (required.model && !envelope.provider_constraints.some((item) => item.models.includes(required.model))) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.MODEL_OUTSIDE_SCOPE, `Model '${required.model}' is outside the envelope`);
  }
  if (required.side_effect_class && !envelope.side_effect_classes.includes(required.side_effect_class)) {
    return deny(envelope, AUTONOMY_ENVELOPE_DENIAL_CODES.SIDE_EFFECT_OUTSIDE_SCOPE, `Side-effect class '${required.side_effect_class}' is outside the envelope`);
  }

  return verificationResult({ verified: true, envelope });
}
