// P7-WU3 — Platform Core / Public / Provider Execution Contract
// Provider/model identity and operational evidence only. These records do not
// grant business authority, select a provider, resolve credentials, or retry.

export const PROVIDER_EXECUTION_STATUSES = Object.freeze([
  'succeeded',
  'partial',
  'failed',
]);

export const PROVIDER_FAILURE_CATEGORIES = Object.freeze([
  'timeout',
  'malformed-response',
  'refusal',
  'rate-limit',
  'partial-result',
  'provider-error',
]);

const PUBLIC_REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const SEMANTIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const SECRET_KEY_PATTERN = /^(?:secret|password|passwd|token|bearer|api[_-]?key|private[_-]?key|credential[_-]?(?:material|value|secret))$/i;

const fail = (reason) => ({ ok: false, reason });
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isRef = (value) => typeof value === 'string' && PUBLIC_REF_PATTERN.test(value) && !value.startsWith('file://');
const isId = (value) => typeof value === 'string' && SEMANTIC_ID_PATTERN.test(value);
const isIso = (value) => typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));

function validateShape(record, label, keys) {
  if (!isObject(record)) return fail(`${label} must be an object`);
  for (const key of Object.keys(record)) {
    if (SECRET_KEY_PATTERN.test(key)) return fail(`${label} must not contain credential material`);
    if (!keys.has(key)) return fail(`${label} contains unsupported field '${key}'`);
  }
  return { ok: true };
}

const BINDING_KEYS = new Set([
  'binding_ref', 'provider_ref', 'model_ref', 'adapter_ref', 'client_ref',
  'environment', 'capability_ids',
]);

export function validateProviderModelBinding(binding) {
  const shape = validateShape(binding, 'provider model binding', BINDING_KEYS);
  if (!shape.ok) return shape;
  for (const field of ['binding_ref', 'provider_ref', 'model_ref', 'adapter_ref', 'client_ref']) {
    if (!isRef(binding[field])) return fail(`provider model binding.${field} must be a safe opaque reference`);
  }
  if (!isId(binding.environment)) return fail('provider model binding.environment must be a safe semantic identifier');
  if (!Array.isArray(binding.capability_ids) || binding.capability_ids.length === 0 || !binding.capability_ids.every(isId)) {
    return fail('provider model binding.capability_ids must be a non-empty array of semantic identifiers');
  }
  if (new Set(binding.capability_ids).size !== binding.capability_ids.length) {
    return fail('provider model binding.capability_ids must not contain duplicates');
  }
  return { ok: true };
}

const INVOCATION_KEYS = new Set([
  'invocation_ref', 'correlation_ref', 'binding_ref', 'provider_ref',
  'model_ref', 'client_ref', 'capability_id', 'input_ref',
  'idempotency_key', 'attempt', 'timeout_ms',
]);

export function validateProviderInvocation(invocation, { binding = null } = {}) {
  const shape = validateShape(invocation, 'provider invocation', INVOCATION_KEYS);
  if (!shape.ok) return shape;
  for (const field of [
    'invocation_ref', 'correlation_ref', 'binding_ref', 'provider_ref',
    'model_ref', 'client_ref', 'input_ref', 'idempotency_key',
  ]) {
    if (!isRef(invocation[field])) return fail(`provider invocation.${field} must be a safe opaque reference`);
  }
  if (!isId(invocation.capability_id)) return fail('provider invocation.capability_id must be a safe semantic identifier');
  if (!Number.isInteger(invocation.attempt) || invocation.attempt < 1) return fail('provider invocation.attempt must be a positive integer');
  if (!Number.isInteger(invocation.timeout_ms) || invocation.timeout_ms < 1 || invocation.timeout_ms > 300000) {
    return fail('provider invocation.timeout_ms must be an integer from 1 to 300000');
  }
  if (binding !== null) {
    const bindingValidation = validateProviderModelBinding(binding);
    if (!bindingValidation.ok) return fail(`provider invocation binding invalid: ${bindingValidation.reason}`);
    for (const field of ['binding_ref', 'provider_ref', 'model_ref', 'client_ref']) {
      if (invocation[field] !== binding[field]) return fail(`provider invocation.${field} does not match explicit binding`);
    }
    if (!binding.capability_ids.includes(invocation.capability_id)) {
      return fail('provider invocation capability is not declared by explicit binding');
    }
  }
  return { ok: true };
}

const USAGE_KEYS = new Set(['input_units', 'output_units', 'total_units']);

export function validateProviderUsage(usage) {
  const shape = validateShape(usage, 'provider usage', USAGE_KEYS);
  if (!shape.ok) return shape;
  for (const field of USAGE_KEYS) {
    if (!Number.isInteger(usage[field]) || usage[field] < 0) return fail(`provider usage.${field} must be a non-negative integer`);
  }
  if (usage.total_units !== usage.input_units + usage.output_units) {
    return fail('provider usage.total_units must equal input_units + output_units');
  }
  return { ok: true };
}

const FAILURE_KEYS = new Set(['category', 'code', 'retryable', 'detail_ref']);

export function validateProviderFailure(failure) {
  const shape = validateShape(failure, 'provider failure', FAILURE_KEYS);
  if (!shape.ok) return shape;
  if (!PROVIDER_FAILURE_CATEGORIES.includes(failure.category)) {
    return fail(`provider failure.category must be one of: ${PROVIDER_FAILURE_CATEGORIES.join(', ')}`);
  }
  if (!isId(failure.code)) return fail('provider failure.code must be a safe semantic identifier');
  if (typeof failure.retryable !== 'boolean') return fail('provider failure.retryable must be a boolean');
  if (!isRef(failure.detail_ref)) return fail('provider failure.detail_ref must be a safe opaque reference');
  return { ok: true };
}

const RECORD_KEYS = new Set([
  'invocation_ref', 'correlation_ref', 'binding_ref', 'provider_ref',
  'model_ref', 'client_ref', 'capability_id', 'status', 'started_at',
  'completed_at', 'duration_ms', 'attempt', 'idempotency_key',
  'provider_request_ref', 'output_ref', 'usage', 'failure', 'trust',
]);

export function validateProviderExecutionRecord(record) {
  const shape = validateShape(record, 'provider execution record', RECORD_KEYS);
  if (!shape.ok) return shape;
  for (const field of [
    'invocation_ref', 'correlation_ref', 'binding_ref', 'provider_ref',
    'model_ref', 'client_ref', 'idempotency_key',
  ]) {
    if (!isRef(record[field])) return fail(`provider execution record.${field} must be a safe opaque reference`);
  }
  if (!isId(record.capability_id)) return fail('provider execution record.capability_id must be a semantic identifier');
  if (!PROVIDER_EXECUTION_STATUSES.includes(record.status)) return fail('provider execution record.status is invalid');
  if (!isIso(record.started_at) || !isIso(record.completed_at)) return fail('provider execution timestamps must be ISO-8601 values');
  if (!Number.isInteger(record.duration_ms) || record.duration_ms < 0) return fail('provider execution record.duration_ms must be non-negative');
  if (!Number.isInteger(record.attempt) || record.attempt < 1) return fail('provider execution record.attempt must be positive');
  if (record.trust !== 'untrusted-provider-output') return fail('provider execution record.trust must remain untrusted-provider-output');
  for (const optionalRef of ['provider_request_ref', 'output_ref']) {
    if (record[optionalRef] !== null && record[optionalRef] !== undefined && !isRef(record[optionalRef])) {
      return fail(`provider execution record.${optionalRef} must be a safe opaque reference when present`);
    }
  }
  if (record.usage !== null && record.usage !== undefined) {
    const usage = validateProviderUsage(record.usage);
    if (!usage.ok) return usage;
  }
  if (record.failure !== null && record.failure !== undefined) {
    const failure = validateProviderFailure(record.failure);
    if (!failure.ok) return failure;
  }
  if (record.status === 'succeeded' && record.failure !== null) return fail('successful provider execution must not contain failure evidence');
  if (record.status !== 'succeeded' && !record.failure) return fail('partial or failed provider execution requires normalized failure evidence');
  return { ok: true };
}

export function serializePublicProviderExecutionRecord(record) {
  const validation = validateProviderExecutionRecord(record);
  if (!validation.ok) throw new Error(`cannot serialize provider execution record: ${validation.reason}`);
  return JSON.stringify(record);
}
