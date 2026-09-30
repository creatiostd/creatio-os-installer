// P7-WU4 — Measurement / Analytics Domain Contract
// ============================================================================
// Provider-neutral query and result records for governed live measurement.
// Provider payloads, credential material and physical storage paths never cross
// this public boundary.

import { validateConnectorProvenance } from './connector.contract.js';

export const MEASUREMENT_ANALYTICS_CAPABILITY_ID = 'measurement.analytics.read';
export const MEASUREMENT_ANALYTICS_SCOPES = Object.freeze([
  'analytics.metrics.read',
  'analytics.dimensions.read',
]);
export const MEASUREMENT_ANALYTICS_GRANULARITIES = Object.freeze([
  'hour',
  'day',
  'week',
  'month',
]);
export const MEASUREMENT_ANALYTICS_COVERAGE = Object.freeze([
  'complete',
  'partial',
]);
export const MEASUREMENT_ANALYTICS_FAILURE_CATEGORIES = Object.freeze([
  'invalid-request',
  'permission-denied',
  'binding-unavailable',
  'credential-unavailable',
  'timeout',
  'rate-limit',
  'malformed-response',
  'partial-data',
  'provider-error',
]);

export const MEASUREMENT_ANALYTICS_PERMISSION_MATRIX = Object.freeze({
  capability_id: MEASUREMENT_ANALYTICS_CAPABILITY_ID,
  side_effect_class: 'read-only',
  authorization_required: true,
  allowed_scopes: MEASUREMENT_ANALYTICS_SCOPES,
  forbidden_effects: Object.freeze([
    'publication',
    'spending',
    'destructive',
    'canonical-memory-write',
  ]),
});

const REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const QUERY_KEYS = new Set([
  'query_ref', 'client_ref', 'dataset_ref', 'metric_ids', 'window_start',
  'window_end', 'granularity', 'scopes', 'live_measurement', 'provenance',
]);
const RESULT_KEYS = new Set([
  'query_ref', 'client_ref', 'dataset_ref', 'metric_ids', 'requested_window',
  'returned_window', 'granularity', 'coverage', 'rows_ref',
  'measurement_source', 'live_measurement', 'provenance',
]);

const fail = (reason) => ({ ok: false, reason });
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isRef = (value) => typeof value === 'string' && REF_PATTERN.test(value) && !value.startsWith('file://');
const isId = (value) => typeof value === 'string' && ID_PATTERN.test(value);
const isTimestamp = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

function validateShape(value, label, keys) {
  if (!isObject(value)) return fail(`${label} must be an object`);
  for (const key of Object.keys(value)) {
    if (!keys.has(key)) return fail(`${label} contains unsupported field '${key}'`);
  }
  return { ok: true };
}

function validateIds(value, label) {
  if (!Array.isArray(value) || value.length === 0 || new Set(value).size !== value.length) {
    return fail(`${label} must be a non-empty unique array`);
  }
  if (value.some((item) => !isId(item))) return fail(`${label} must contain semantic identifiers`);
  return { ok: true };
}

function validateWindow(start, end, label) {
  if (!isTimestamp(start) || !isTimestamp(end)) return fail(`${label} must contain ISO-8601 timestamps`);
  if (Date.parse(start) >= Date.parse(end)) return fail(`${label} start must precede end`);
  return { ok: true };
}

export function validateMeasurementAnalyticsQuery(query) {
  const shape = validateShape(query, 'measurement query', QUERY_KEYS);
  if (!shape.ok) return shape;
  for (const field of ['query_ref', 'client_ref', 'dataset_ref']) {
    if (!isRef(query[field])) return fail(`measurement query.${field} must be a safe opaque reference`);
  }
  const metrics = validateIds(query.metric_ids, 'measurement query.metric_ids');
  if (!metrics.ok) return metrics;
  const scopes = validateIds(query.scopes, 'measurement query.scopes');
  if (!scopes.ok) return scopes;
  if (query.scopes.some((scope) => !MEASUREMENT_ANALYTICS_SCOPES.includes(scope))) {
    return fail('measurement query.scopes contains a scope outside the permission matrix');
  }
  const window = validateWindow(query.window_start, query.window_end, 'measurement query window');
  if (!window.ok) return window;
  if (!MEASUREMENT_ANALYTICS_GRANULARITIES.includes(query.granularity)) {
    return fail(`measurement query.granularity must be one of: ${MEASUREMENT_ANALYTICS_GRANULARITIES.join(', ')}`);
  }
  if (query.live_measurement !== true) {
    return fail('measurement query.live_measurement must be explicitly true for the live connector path');
  }
  const provenance = validateConnectorProvenance(query.provenance);
  if (!provenance.ok) return fail(`measurement query provenance invalid: ${provenance.reason}`);
  return { ok: true };
}

export function validateMeasurementAnalyticsResult(result) {
  const shape = validateShape(result, 'measurement result', RESULT_KEYS);
  if (!shape.ok) return shape;
  for (const field of ['query_ref', 'client_ref', 'dataset_ref', 'rows_ref']) {
    if (!isRef(result[field])) return fail(`measurement result.${field} must be a safe opaque reference`);
  }
  const metrics = validateIds(result.metric_ids, 'measurement result.metric_ids');
  if (!metrics.ok) return metrics;
  if (!isObject(result.requested_window) || !isObject(result.returned_window)) {
    return fail('measurement result windows must be objects');
  }
  for (const [label, value] of [['requested', result.requested_window], ['returned', result.returned_window]]) {
    const window = validateWindow(value.start, value.end, `measurement result ${label} window`);
    if (!window.ok) return window;
  }
  if (!MEASUREMENT_ANALYTICS_GRANULARITIES.includes(result.granularity)) return fail('measurement result granularity is invalid');
  if (!MEASUREMENT_ANALYTICS_COVERAGE.includes(result.coverage)) return fail('measurement result coverage is invalid');
  if (result.measurement_source !== 'provider-connector' || result.live_measurement !== true) {
    return fail('measurement result must identify provider-connector live measurement explicitly');
  }
  const provenance = validateConnectorProvenance(result.provenance);
  if (!provenance.ok) return fail(`measurement result provenance invalid: ${provenance.reason}`);
  return { ok: true };
}
