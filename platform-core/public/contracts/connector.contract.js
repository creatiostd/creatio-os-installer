// Phase 7 — Tool and Connector Plane / P7-WU1 Connector Contract
// ============================================================================
// Provider-neutral public shapes for governed external capabilities.
//
// This contract deliberately stops before credential resolution and provider
// execution. It carries only semantic identities and opaque references; it
// cannot select a connector, grant authority, expose credential material, or
// promote connector output into canonical Context or Memory.

export const CONNECTOR_CONTRACT = Object.freeze({
  id: 'connector.contract',
  version: 'p7-wu1-v1',
});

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
  'success',
  'partial',
  'failure',
]);

// Backward-compatible export name used by the initial untracked P7 draft.
export const CONNECTOR_RESULT_STATUS = CONNECTOR_RESULT_STATUSES;
export const CONNECTOR_OUTPUT_TRUST = 'untrusted-connector-output';

const PUBLIC_REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const SEMANTIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const DISALLOWED_REF_SCHEMES = new Set(['file']);
const SECRET_FIELD_PATTERN = /(?:^|[_-])(?:secret|password|passwd|token|bearer|api[_-]?key|private[_-]?key|access[_-]?key|credential[_-]?(?:material|value|secret))(?:$|[_-])/i;
const SECRET_VALUE_PATTERNS = Object.freeze([
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}={0,2}\b/i,
  /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
]);

const PROVENANCE_FIELDS = new Set([
  'observed_at', 'observer_ref', 'evidence_ref', 'correlation_ref', 'fingerprint',
  'connector_id', 'connector_version', 'binding_id', 'invocation_ref',
]);
const CAPABILITY_FIELDS = new Set([
  'capability_id', 'side_effect_class', 'input_contract_ref',
  'output_contract_ref', 'authorization_required',
]);
const MANIFEST_FIELDS = new Set([
  'connector_id', 'connector_version', 'adapter_ref', 'maturity',
  'capabilities', 'provenance',
]);
const BINDING_FIELDS = new Set([
  'binding_id', 'client_id', 'connector_id', 'environment',
  'capability_ids', 'provenance',
]);
const REQUEST_FIELDS = new Set([
  'request_id', 'binding_id', 'client_id', 'connector_id', 'capability_id',
  'payload_ref', 'authorization_ref', 'policy_ref', 'provenance',
]);
const RESULT_FIELDS = new Set([
  'request_id', 'binding_id', 'client_id', 'connector_id', 'connector_version',
  'capability_id', 'status', 'output_ref', 'trust', 'provenance',
]);
const ERROR_FIELDS = new Set([
  'request_id', 'binding_id', 'client_id', 'connector_id', 'connector_version',
  'capability_id', 'code', 'category', 'retryable', 'detail_ref', 'provenance',
]);
const HEALTH_FIELDS = new Set([
  'connector_id', 'connector_version', 'state', 'observed_at',
  'evidence_ref', 'detail_ref',
]);

function fail(reason) {
  return { ok: false, reason };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function containsSecretMaterial(value) {
  if (typeof value === 'string') {
    return SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value));
  }
  if (Array.isArray(value)) return value.some(containsSecretMaterial);
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, nested]) => (
    SECRET_FIELD_PATTERN.test(key) || containsSecretMaterial(nested)
  ));
}

function validateShape(value, label, allowedFields) {
  if (!isPlainObject(value)) return fail(`${label} must be an object`);
  for (const field of Object.keys(value)) {
    if (SECRET_FIELD_PATTERN.test(field)) {
      return fail(`${label} must not contain secret or credential material`);
    }
    if (!allowedFields.has(field)) return fail(`${label} contains unsupported field '${field}'`);
  }
  if (containsSecretMaterial(value)) return fail(`${label} must not contain recognizable secret material`);
  return { ok: true };
}

function isSemanticId(value) {
  return typeof value === 'string'
    && SEMANTIC_ID_PATTERN.test(value)
    && !containsSecretMaterial(value);
}

function isPublicRef(value) {
  if (typeof value !== 'string' || !PUBLIC_REF_PATTERN.test(value) || containsSecretMaterial(value)) return false;
  const scheme = value.slice(0, value.indexOf('://')).toLowerCase();
  return !DISALLOWED_REF_SCHEMES.has(scheme);
}

function requireSemanticIds(value, fields, label) {
  for (const field of fields) {
    if (!isSemanticId(value[field])) return fail(`${label}.${field} must be a safe semantic identifier`);
  }
  return { ok: true };
}

function requirePublicRefs(value, fields, label) {
  for (const field of fields) {
    if (!isPublicRef(value[field])) return fail(`${label}.${field} must be a safe opaque reference`);
  }
  return { ok: true };
}

function validateIsoTimestamp(value, label) {
  if (typeof value !== 'string' || value.length === 0 || Number.isNaN(Date.parse(value))) {
    return fail(`${label} must be an ISO-8601 timestamp`);
  }
  return { ok: true };
}

export function validateConnectorProvenance(provenance, { execution = false } = {}) {
  const shape = validateShape(provenance, 'connector provenance', PROVENANCE_FIELDS);
  if (!shape.ok) return shape;
  const timestamp = validateIsoTimestamp(provenance.observed_at, 'connector provenance.observed_at');
  if (!timestamp.ok) return timestamp;
  const refs = requirePublicRefs(
    provenance,
    ['observer_ref', 'evidence_ref', 'correlation_ref'],
    'connector provenance',
  );
  if (!refs.ok) return refs;
  if (provenance.fingerprint !== undefined && !isSemanticId(provenance.fingerprint)) {
    return fail('connector provenance.fingerprint must be a safe semantic identifier when present');
  }

  const executionFields = ['connector_id', 'connector_version', 'binding_id', 'invocation_ref'];
  const presentExecutionFields = executionFields.filter((field) => provenance[field] !== undefined);
  if (execution || presentExecutionFields.length > 0) {
    if (presentExecutionFields.length !== executionFields.length) {
      return fail('connector execution provenance must contain connector_id, connector_version, binding_id, and invocation_ref together');
    }
    const ids = requireSemanticIds(
      provenance,
      ['connector_id', 'connector_version', 'binding_id'],
      'connector provenance',
    );
    if (!ids.ok) return ids;
    if (!isPublicRef(provenance.invocation_ref)) {
      return fail('connector provenance.invocation_ref must be a safe opaque reference');
    }
  }
  return { ok: true };
}

export function validateConnectorCapability(capability) {
  const shape = validateShape(capability, 'connector capability', CAPABILITY_FIELDS);
  if (!shape.ok) return shape;
  if (!isSemanticId(capability.capability_id)) {
    return fail('connector capability.capability_id must be a safe semantic identifier');
  }
  if (!CONNECTOR_SIDE_EFFECT_CLASSES.includes(capability.side_effect_class)) {
    return fail(`connector capability.side_effect_class must be one of: ${CONNECTOR_SIDE_EFFECT_CLASSES.join(', ')}`);
  }
  const refs = requirePublicRefs(
    capability,
    ['input_contract_ref', 'output_contract_ref'],
    'connector capability',
  );
  if (!refs.ok) return refs;
  if (typeof capability.authorization_required !== 'boolean') {
    return fail('connector capability.authorization_required must be a boolean');
  }
  if (capability.side_effect_class !== 'read-only' && capability.authorization_required !== true) {
    return fail('protected connector side effects require authorization_required=true');
  }
  return { ok: true };
}

export function validateConnectorManifest(manifest) {
  const shape = validateShape(manifest, 'connector manifest', MANIFEST_FIELDS);
  if (!shape.ok) return shape;
  const ids = requireSemanticIds(manifest, ['connector_id', 'connector_version'], 'connector manifest');
  if (!ids.ok) return ids;
  if (!isPublicRef(manifest.adapter_ref)) {
    return fail('connector manifest.adapter_ref must be a safe opaque reference');
  }
  if (!CONNECTOR_MATURITY_STATES.includes(manifest.maturity)) {
    return fail(`connector manifest.maturity must be one of: ${CONNECTOR_MATURITY_STATES.join(', ')}`);
  }
  if (!Array.isArray(manifest.capabilities) || manifest.capabilities.length === 0) {
    return fail('connector manifest.capabilities must be a non-empty array');
  }
  const seen = new Set();
  for (const [index, capability] of manifest.capabilities.entries()) {
    const validation = validateConnectorCapability(capability);
    if (!validation.ok) return fail(`connector manifest.capabilities[${index}] invalid: ${validation.reason}`);
    if (seen.has(capability.capability_id)) {
      return fail(`connector manifest has duplicate capability_id: ${capability.capability_id}`);
    }
    seen.add(capability.capability_id);
  }
  return validateConnectorProvenance(manifest.provenance);
}

export function validateConnectorBinding(binding) {
  const shape = validateShape(binding, 'connector binding', BINDING_FIELDS);
  if (!shape.ok) return shape;
  const ids = requireSemanticIds(
    binding,
    ['binding_id', 'client_id', 'connector_id', 'environment'],
    'connector binding',
  );
  if (!ids.ok) return ids;
  if (!Array.isArray(binding.capability_ids) || binding.capability_ids.length === 0) {
    return fail('connector binding.capability_ids must be a non-empty array');
  }
  const seen = new Set();
  for (const capabilityId of binding.capability_ids) {
    if (!isSemanticId(capabilityId)) {
      return fail('connector binding.capability_ids must contain safe semantic identifiers');
    }
    if (seen.has(capabilityId)) return fail(`connector binding has duplicate capability_id: ${capabilityId}`);
    seen.add(capabilityId);
  }
  return validateConnectorProvenance(binding.provenance);
}

export function validateConnectorRequest(request, { capability = null } = {}) {
  const shape = validateShape(request, 'connector request', REQUEST_FIELDS);
  if (!shape.ok) return shape;
  const ids = requireSemanticIds(
    request,
    ['request_id', 'binding_id', 'client_id', 'connector_id', 'capability_id'],
    'connector request',
  );
  if (!ids.ok) return ids;
  const refs = requirePublicRefs(
    request,
    ['payload_ref', 'authorization_ref', 'policy_ref'],
    'connector request',
  );
  if (!refs.ok) return refs;
  const provenance = validateConnectorProvenance(request.provenance);
  if (!provenance.ok) return provenance;
  if (capability !== null) {
    const capabilityValidation = validateConnectorCapability(capability);
    if (!capabilityValidation.ok) return fail(`connector request capability invalid: ${capabilityValidation.reason}`);
    if (request.capability_id !== capability.capability_id) {
      return fail('connector request capability_id does not match the bound connector capability');
    }
  }
  return { ok: true };
}

// Compatibility name retained from the first P7 draft.
export const validateCapabilityRequest = validateConnectorRequest;

export function validateConnectorResult(result) {
  const shape = validateShape(result, 'connector result', RESULT_FIELDS);
  if (!shape.ok) return shape;
  const ids = requireSemanticIds(
    result,
    ['request_id', 'binding_id', 'client_id', 'connector_id', 'connector_version', 'capability_id'],
    'connector result',
  );
  if (!ids.ok) return ids;
  if (!CONNECTOR_RESULT_STATUSES.includes(result.status)) {
    return fail(`connector result.status must be one of: ${CONNECTOR_RESULT_STATUSES.join(', ')}`);
  }
  if (result.output_ref !== null && result.output_ref !== undefined && !isPublicRef(result.output_ref)) {
    return fail('connector result.output_ref must be a safe opaque reference when present');
  }
  if (result.status !== 'failure' && !isPublicRef(result.output_ref)) {
    return fail('connector result.output_ref is required for success and partial results');
  }
  if (result.trust !== CONNECTOR_OUTPUT_TRUST) {
    return fail(`connector result.trust must be '${CONNECTOR_OUTPUT_TRUST}'`);
  }
  const provenance = validateConnectorProvenance(result.provenance, { execution: true });
  if (!provenance.ok) return provenance;
  for (const field of ['binding_id', 'connector_id', 'connector_version']) {
    if (result[field] !== result.provenance[field]) {
      return fail(`connector result.${field} must match provenance.${field}`);
    }
  }
  return { ok: true };
}

export const validateNormalizedConnectorResult = validateConnectorResult;

export function validateConnectorError(error) {
  const shape = validateShape(error, 'connector error', ERROR_FIELDS);
  if (!shape.ok) return shape;
  const ids = requireSemanticIds(
    error,
    [
      'request_id', 'binding_id', 'client_id', 'connector_id', 'connector_version',
      'capability_id', 'code', 'category',
    ],
    'connector error',
  );
  if (!ids.ok) return ids;
  if (typeof error.retryable !== 'boolean') return fail('connector error.retryable must be a boolean');
  if (!isPublicRef(error.detail_ref)) return fail('connector error.detail_ref must be a safe opaque reference');
  const provenance = validateConnectorProvenance(error.provenance, { execution: true });
  if (!provenance.ok) return provenance;
  for (const field of ['binding_id', 'connector_id', 'connector_version']) {
    if (error[field] !== error.provenance[field]) {
      return fail(`connector error.${field} must match provenance.${field}`);
    }
  }
  return { ok: true };
}

export function validateConnectorHealth(health) {
  const shape = validateShape(health, 'connector health', HEALTH_FIELDS);
  if (!shape.ok) return shape;
  const ids = requireSemanticIds(health, ['connector_id', 'connector_version'], 'connector health');
  if (!ids.ok) return ids;
  if (!CONNECTOR_HEALTH_STATES.includes(health.state)) {
    return fail(`connector health.state must be one of: ${CONNECTOR_HEALTH_STATES.join(', ')}`);
  }
  const timestamp = validateIsoTimestamp(health.observed_at, 'connector health.observed_at');
  if (!timestamp.ok) return timestamp;
  if (!isPublicRef(health.evidence_ref)) return fail('connector health.evidence_ref must be a safe opaque reference');
  if (health.detail_ref !== undefined && !isPublicRef(health.detail_ref)) {
    return fail('connector health.detail_ref must be a safe opaque reference when present');
  }
  return { ok: true };
}

const PUBLIC_VALIDATORS = Object.freeze({
  provenance: validateConnectorProvenance,
  capability: validateConnectorCapability,
  manifest: validateConnectorManifest,
  binding: validateConnectorBinding,
  request: validateConnectorRequest,
  result: validateConnectorResult,
  error: validateConnectorError,
  health: validateConnectorHealth,
});

export function serializePublicConnectorRecord(recordType, record) {
  const validator = PUBLIC_VALIDATORS[recordType];
  if (!validator) throw new Error(`unknown public connector record type: ${recordType}`);
  const validation = validator(record);
  if (!validation.ok) {
    throw new Error(`cannot serialize public connector ${recordType}: ${validation.reason}`);
  }
  if (containsSecretMaterial(record)) {
    throw new Error(`cannot serialize public connector ${recordType}: secret material is forbidden`);
  }
  return JSON.stringify(record);
}
