// P7-WU1 — Platform Core / Public / Connector Contract
// ============================================================================
// Provider-neutral semantic contracts for governed external capabilities.
//
// A Connector is NOT an Adapter:
//   - Connector = governed binding to an external capability.
//   - Adapter   = concrete translation/invocation mechanism.
//
// This module contains no provider selection, credential resolution, network
// invocation, business authority, retry engine, or canonical-memory writes.

export const CONNECTOR_SIDE_EFFECT_CLASSES = Object.freeze([
  'read-only',
  'reversible-write',
  'publication',
  'spending',
  'destructive',
  'privileged',
]);

export const CONNECTOR_HEALTH_STATES = Object.freeze([
  'available',
  'degraded',
  'unavailable',
]);

export const CONNECTOR_MATURITY_STATES = Object.freeze([
  'declared',
  'structurally-ready',
  'bound',
  'validated',
  'production-approved',
]);

export const CONNECTOR_RESULT_STATUSES = Object.freeze([
  'succeeded',
  'partial',
  'failed',
]);

const PUBLIC_REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const DISALLOWED_PUBLIC_REF_SCHEMES = new Set(['file']);
const SEMANTIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const SECRET_FIELD_PATTERN = /^(?:secret|password|passwd|token|bearer|api[_-]?key|private[_-]?key|access[_-]?key|credential[_-]?(?:material|value|secret))$/i;
const SECRET_VALUE_PATTERNS = Object.freeze([
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}={0,2}\b/i,
  /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
]);

const isPlainObject = (value) => (
  value !== null
  && typeof value === 'object'
  && !Array.isArray(value)
);

const fail = (reason) => ({ ok: false, reason });

function hasSecretValue(value) {
  if (typeof value === 'string') {
    return SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value));
  }
  if (Array.isArray(value)) return value.some(hasSecretValue);
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, nested]) => (
    SECRET_FIELD_PATTERN.test(key) || hasSecretValue(nested)
  ));
}

function validateShape(record, label, allowedKeys) {
  if (!isPlainObject(record)) return fail(`${label} must be an object`);
  for (const key of Object.keys(record)) {
    if (SECRET_FIELD_PATTERN.test(key)) return fail(`${label} must not contain secret or credential material`);
    if (!allowedKeys.has(key)) return fail(`${label} contains unsupported field '${key}'`);
  }
  if (hasSecretValue(record)) return fail(`${label} must not contain recognizable secret material`);
  return { ok: true };
}

function isPublicRef(value) {
  if (typeof value !== 'string' || !PUBLIC_REF_PATTERN.test(value) || hasSecretValue(value)) return false;
  const scheme = value.slice(0, value.indexOf('://')).toLowerCase();
  return !DISALLOWED_PUBLIC_REF_SCHEMES.has(scheme);
}

function isSemanticId(value) {
  return typeof value === 'string' && SEMANTIC_ID_PATTERN.test(value) && !hasSecretValue(value);
}

function requireRefs(record, fields, label) {
  for (const field of fields) {
    if (!isPublicRef(record[field])) return fail(`${label}.${field} must be a safe opaque reference`);
  }
  return { ok: true };
}

const PROVENANCE_KEYS = new Set([
  'observed_at',
  'observer_ref',
  'evidence_ref',
  'correlation_ref',
  'fingerprint',
]);

export function validateConnectorProvenance(provenance) {
  const shape = validateShape(provenance, 'connector provenance', PROVENANCE_KEYS);
  if (!shape.ok) return shape;
  if (typeof provenance.observed_at !== 'string' || provenance.observed_at.length === 0 || Number.isNaN(Date.parse(provenance.observed_at))) {
    return fail('connector provenance.observed_at must be an ISO-8601 timestamp');
  }
  const refs = requireRefs(provenance, ['observer_ref', 'evidence_ref', 'correlation_ref'], 'connector provenance');
  if (!refs.ok) return refs;
  if (provenance.fingerprint !== undefined && !isSemanticId(provenance.fingerprint)) {
    return fail('connector provenance.fingerprint must be a safe semantic identifier when present');
  }
  return { ok: true };
}

const CAPABILITY_KEYS = new Set([
  'capability_id',
  'side_effect_class',
  'input_contract_ref',
  'output_contract_ref',
  'authorization_required',
]);

export function validateConnectorCapability(capability) {
  const shape = validateShape(capability, 'connector capability', CAPABILITY_KEYS);
  if (!shape.ok) return shape;
  if (!isSemanticId(capability.capability_id)) return fail('connector capability.capability_id must be a safe semantic identifier');
  if (!CONNECTOR_SIDE_EFFECT_CLASSES.includes(capability.side_effect_class)) {
    return fail(`connector capability.side_effect_class must be one of: ${CONNECTOR_SIDE_EFFECT_CLASSES.join(', ')}`);
  }
  const refs = requireRefs(capability, ['input_contract_ref', 'output_contract_ref'], 'connector capability');
  if (!refs.ok) return refs;
  if (typeof capability.authorization_required !== 'boolean') {
    return fail('connector capability.authorization_required must be a boolean');
  }
  if (capability.side_effect_class !== 'read-only' && capability.authorization_required !== true) {
    return fail('connector capability.authorization_required must be true for protected side effects');
  }
  return { ok: true };
}

const BINDING_KEYS = new Set([
  'binding_id',
  'connector_ref',
  'adapter_ref',
  'client_ref',
  'environment',
  'capabilities',
  'provenance',
]);

export function validateConnectorBinding(binding) {
  const shape = validateShape(binding, 'connector binding', BINDING_KEYS);
  if (!shape.ok) return shape;
  const refs = requireRefs(binding, ['binding_id', 'connector_ref', 'adapter_ref', 'client_ref'], 'connector binding');
  if (!refs.ok) return refs;
  if (!isSemanticId(binding.environment)) return fail('connector binding.environment must be a safe semantic identifier');
  if (!Array.isArray(binding.capabilities) || binding.capabilities.length === 0) {
    return fail('connector binding.capabilities must be a non-empty array');
  }
  const capabilityIds = new Set();
  for (const [index, capability] of binding.capabilities.entries()) {
    const result = validateConnectorCapability(capability);
    if (!result.ok) return fail(`connector binding.capabilities[${index}] invalid: ${result.reason}`);
    if (capabilityIds.has(capability.capability_id)) {
      return fail(`connector binding has duplicate capability_id: ${capability.capability_id}`);
    }
    capabilityIds.add(capability.capability_id);
  }
  const provenance = validateConnectorProvenance(binding.provenance);
  if (!provenance.ok) return provenance;
  return { ok: true };
}

const REQUEST_KEYS = new Set([
  'request_id',
  'binding_ref',
  'connector_ref',
  'client_ref',
  'capability_id',
  'credential_ref',
  'payload_ref',
  'authorization_ref',
  'idempotency_key',
  'provenance',
]);

export function validateConnectorRequest(request, { capability = null } = {}) {
  const shape = validateShape(request, 'connector request', REQUEST_KEYS);
  if (!shape.ok) return shape;
  const refs = requireRefs(
    request,
    ['request_id', 'binding_ref', 'connector_ref', 'client_ref', 'payload_ref', 'idempotency_key'],
    'connector request',
  );
  if (!refs.ok) return refs;
  if (!isSemanticId(request.capability_id)) return fail('connector request.capability_id must be a safe semantic identifier');
  if (request.credential_ref !== null && request.credential_ref !== undefined && !isPublicRef(request.credential_ref)) {
    return fail('connector request.credential_ref must be a safe opaque reference when present');
  }
  if (request.authorization_ref !== null && request.authorization_ref !== undefined && !isPublicRef(request.authorization_ref)) {
    return fail('connector request.authorization_ref must be a safe opaque reference when present');
  }
  const provenance = validateConnectorProvenance(request.provenance);
  if (!provenance.ok) return provenance;
  if (capability !== null) {
    const capabilityValidation = validateConnectorCapability(capability);
    if (!capabilityValidation.ok) return fail(`connector request capability invalid: ${capabilityValidation.reason}`);
    if (request.capability_id !== capability.capability_id) return fail('connector request capability does not match declared capability');
    if (capability.authorization_required && !isPublicRef(request.authorization_ref)) {
      return fail('connector request.authorization_ref is required for this side-effect class');
    }
  }
  return { ok: true };
}

const RESULT_KEYS = new Set([
  'request_id',
  'binding_ref',
  'connector_ref',
  'capability_id',
  'status',
  'output_ref',
  'provenance',
]);

export function validateConnectorResult(result) {
  const shape = validateShape(result, 'connector result', RESULT_KEYS);
  if (!shape.ok) return shape;
  const refs = requireRefs(result, ['request_id', 'binding_ref', 'connector_ref', 'output_ref'], 'connector result');
  if (!refs.ok) return refs;
  if (!isSemanticId(result.capability_id)) return fail('connector result.capability_id must be a safe semantic identifier');
  if (!CONNECTOR_RESULT_STATUSES.includes(result.status)) {
    return fail(`connector result.status must be one of: ${CONNECTOR_RESULT_STATUSES.join(', ')}`);
  }
  const provenance = validateConnectorProvenance(result.provenance);
  if (!provenance.ok) return provenance;
  return { ok: true };
}

const ERROR_KEYS = new Set([
  'request_id',
  'binding_ref',
  'connector_ref',
  'capability_id',
  'code',
  'category',
  'retryable',
  'detail_ref',
  'provenance',
]);

export function validateConnectorError(error) {
  const shape = validateShape(error, 'connector error', ERROR_KEYS);
  if (!shape.ok) return shape;
  const refs = requireRefs(error, ['request_id', 'binding_ref', 'connector_ref', 'detail_ref'], 'connector error');
  if (!refs.ok) return refs;
  for (const field of ['capability_id', 'code', 'category']) {
    if (!isSemanticId(error[field])) return fail(`connector error.${field} must be a safe semantic identifier`);
  }
  if (typeof error.retryable !== 'boolean') return fail('connector error.retryable must be a boolean');
  const provenance = validateConnectorProvenance(error.provenance);
  if (!provenance.ok) return provenance;
  return { ok: true };
}

const HEALTH_KEYS = new Set([
  'connector_ref',
  'state',
  'observed_at',
  'evidence_ref',
  'detail_ref',
]);

export function validateConnectorHealth(health) {
  const shape = validateShape(health, 'connector health', HEALTH_KEYS);
  if (!shape.ok) return shape;
  const refs = requireRefs(health, ['connector_ref', 'evidence_ref'], 'connector health');
  if (!refs.ok) return refs;
  if (!CONNECTOR_HEALTH_STATES.includes(health.state)) {
    return fail(`connector health.state must be one of: ${CONNECTOR_HEALTH_STATES.join(', ')}`);
  }
  if (typeof health.observed_at !== 'string' || health.observed_at.length === 0 || Number.isNaN(Date.parse(health.observed_at))) {
    return fail('connector health.observed_at must be an ISO-8601 timestamp');
  }
  if (health.detail_ref !== undefined && !isPublicRef(health.detail_ref)) {
    return fail('connector health.detail_ref must be a safe opaque reference when present');
  }
  return { ok: true };
}

const VALIDATORS = Object.freeze({
  provenance: validateConnectorProvenance,
  capability: validateConnectorCapability,
  binding: validateConnectorBinding,
  request: validateConnectorRequest,
  result: validateConnectorResult,
  error: validateConnectorError,
  health: validateConnectorHealth,
});

export function serializePublicConnectorRecord(recordType, record) {
  const validator = VALIDATORS[recordType];
  if (!validator) throw new Error(`unknown public connector record type: ${recordType}`);
  const validation = validator(record);
  if (!validation.ok) throw new Error(`cannot serialize public connector ${recordType}: ${validation.reason}`);
  if (hasSecretValue(record)) throw new Error(`cannot serialize public connector ${recordType}: secret material is forbidden`);
  return JSON.stringify(record);
}
