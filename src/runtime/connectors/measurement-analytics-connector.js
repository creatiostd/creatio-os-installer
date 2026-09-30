// P7-WU4 — Runtime Measurement / Analytics Connector
// ============================================================================
// Executes one explicitly bound, authorized, read-only live measurement query.
// Credential material is visible only inside the Runtime lease callback.

import {
  MEASUREMENT_ANALYTICS_CAPABILITY_ID,
  MEASUREMENT_ANALYTICS_FAILURE_CATEGORIES,
  validateMeasurementAnalyticsQuery,
  validateMeasurementAnalyticsResult,
} from '../../../platform-core/public/contracts/measurement-analytics.contract.js';
import {
  validateConnectorError,
  validateConnectorResult,
} from '../../../platform-core/public/contracts/connector.contract.js';

export class MeasurementAnalyticsConnectorError extends Error {
  constructor(code, category, message, { retryable = false, evidence = null } = {}) {
    super(message);
    this.name = 'MeasurementAnalyticsConnectorError';
    this.code = code;
    this.category = category;
    this.retryable = retryable;
    this.evidence = evidence;
  }
}

function immutable(value) {
  const copy = structuredClone(value);
  const freeze = (item) => {
    if (item && typeof item === 'object' && !Object.isFrozen(item)) {
      Object.freeze(item);
      Object.values(item).forEach(freeze);
    }
    return item;
  };
  return freeze(copy);
}

function domainError(code, category, message, options = {}) {
  return new MeasurementAnalyticsConnectorError(code, category, message, options);
}

function mapBoundaryError(error) {
  if (error instanceof MeasurementAnalyticsConnectorError) return error;
  const code = String(error?.code || 'MEASUREMENT_PROVIDER_ERROR');
  if (code.startsWith('CONNECTOR_')) {
    return domainError(code, 'binding-unavailable', 'measurement connector binding is unavailable');
  }
  if (code === 'CREDENTIAL_RUNTIME_FAILURE') {
    return domainError('MEASUREMENT_PROVIDER_ERROR', 'provider-error', 'measurement provider failed; provider detail redacted');
  }
  if (code.startsWith('CREDENTIAL_')) {
    return domainError(code, 'credential-unavailable', 'measurement connector credential is unavailable');
  }
  if (code === 'MEASUREMENT_TIMEOUT') return domainError(code, 'timeout', 'measurement provider timed out', { retryable: true });
  if (code === 'MEASUREMENT_RATE_LIMIT') return domainError(code, 'rate-limit', 'measurement provider rate limited the request', { retryable: true });
  if (code === 'MEASUREMENT_PARTIAL_DATA') return domainError(code, 'partial-data', 'measurement provider returned partial coverage');
  if (code === 'MEASUREMENT_MALFORMED_RESPONSE') return domainError(code, 'malformed-response', 'measurement provider returned malformed evidence');
  return domainError('MEASUREMENT_PROVIDER_ERROR', 'provider-error', 'measurement provider failed; provider detail redacted');
}

function assertDependencies({ registry, credentialResolver, transport }) {
  if (!registry || typeof registry.resolveRequest !== 'function') {
    throw domainError('MEASUREMENT_REGISTRY_REQUIRED', 'binding-unavailable', 'connector registry is required');
  }
  if (!credentialResolver || typeof credentialResolver.resolve !== 'function') {
    throw domainError('MEASUREMENT_CREDENTIAL_RESOLVER_REQUIRED', 'credential-unavailable', 'credential resolver is required');
  }
  if (typeof transport !== 'function') {
    throw domainError('MEASUREMENT_TRANSPORT_REQUIRED', 'provider-error', 'explicit measurement transport is required');
  }
}

export async function executeMeasurementAnalyticsQuery({
  request,
  query,
  registry,
  credentialResolver,
  transport,
  now = () => new Date().toISOString(),
} = {}) {
  assertDependencies({ registry, credentialResolver, transport });
  const queryValidation = validateMeasurementAnalyticsQuery(query);
  if (!queryValidation.ok) {
    throw domainError('MEASUREMENT_QUERY_INVALID', 'invalid-request', queryValidation.reason);
  }
  if (request?.capability_id !== MEASUREMENT_ANALYTICS_CAPABILITY_ID) {
    throw domainError('MEASUREMENT_CAPABILITY_MISMATCH', 'permission-denied', 'measurement capability must be explicit');
  }
  if (!request.authorization_ref) {
    throw domainError('MEASUREMENT_AUTHORIZATION_REQUIRED', 'permission-denied', 'measurement authorization_ref is required');
  }
  if (!request.credential_ref) {
    throw domainError('MEASUREMENT_CREDENTIAL_REQUIRED', 'credential-unavailable', 'measurement credential_ref is required');
  }
  if (request.client_ref !== query.client_ref) {
    throw domainError('MEASUREMENT_CLIENT_MISMATCH', 'permission-denied', 'measurement query client does not match request client');
  }

  try {
    const resolved = registry.resolveRequest(request);
    if (resolved.capability.side_effect_class !== 'read-only' || resolved.capability.authorization_required !== true) {
      throw domainError('MEASUREMENT_PERMISSION_MATRIX_MISMATCH', 'permission-denied', 'measurement binding violates the permission matrix');
    }
    const lease = credentialResolver.resolve({
      credential_ref: request.credential_ref,
      client_ref: request.client_ref,
      connector_ref: request.connector_ref,
      environment: resolved.binding.environment,
      capability_id: request.capability_id,
      scopes: query.scopes,
    });
    const transportOutcome = await lease.use(async (credential) => {
      try {
        return {
          ok: true,
          value: await transport({
            credential,
            request: immutable(request),
            query: immutable(query),
            binding: immutable(resolved.binding),
          }),
        };
      } catch (error) {
        return { ok: false, code: String(error?.code || 'MEASUREMENT_PROVIDER_ERROR') };
      }
    });
    if (!transportOutcome.ok) throw Object.assign(new Error('measurement transport failed'), { code: transportOutcome.code });
    const raw = transportOutcome.value;
    if (!raw || !['complete', 'partial'].includes(raw.coverage)) {
      throw domainError('MEASUREMENT_MALFORMED_RESPONSE', 'malformed-response', 'measurement response coverage is invalid');
    }
    const observedAt = now();
    const provenance = {
      observed_at: observedAt,
      observer_ref: resolved.binding.adapter_ref,
      evidence_ref: raw.evidence_ref,
      correlation_ref: request.request_id,
      ...(raw.fingerprint ? { fingerprint: raw.fingerprint } : {}),
    };
    const measurement = {
      query_ref: query.query_ref,
      client_ref: query.client_ref,
      dataset_ref: query.dataset_ref,
      metric_ids: [...raw.metric_ids],
      requested_window: { start: query.window_start, end: query.window_end },
      returned_window: { start: raw.window_start, end: raw.window_end },
      granularity: query.granularity,
      coverage: raw.coverage,
      rows_ref: raw.rows_ref,
      measurement_source: 'provider-connector',
      live_measurement: true,
      provenance,
    };
    const measurementValidation = validateMeasurementAnalyticsResult(measurement);
    if (!measurementValidation.ok) {
      throw domainError('MEASUREMENT_MALFORMED_RESPONSE', 'malformed-response', measurementValidation.reason);
    }
    const connectorResult = {
      request_id: request.request_id,
      binding_ref: request.binding_ref,
      connector_ref: request.connector_ref,
      capability_id: request.capability_id,
      status: raw.coverage === 'complete' ? 'succeeded' : 'partial',
      output_ref: raw.rows_ref,
      provenance,
    };
    const connectorValidation = validateConnectorResult(connectorResult);
    if (!connectorValidation.ok) throw domainError('MEASUREMENT_MALFORMED_RESPONSE', 'malformed-response', connectorValidation.reason);
    return immutable({ connector_result: connectorResult, measurement });
  } catch (error) {
    throw mapBoundaryError(error);
  }
}

export function toMeasurementConnectorErrorRecord(error, request, now = () => new Date().toISOString()) {
  const normalized = mapBoundaryError(error);
  if (!MEASUREMENT_ANALYTICS_FAILURE_CATEGORIES.includes(normalized.category)) {
    throw domainError('MEASUREMENT_FAILURE_CATEGORY_INVALID', 'provider-error', 'measurement failure category is invalid');
  }
  const record = {
    request_id: request.request_id,
    binding_ref: request.binding_ref,
    connector_ref: request.connector_ref,
    capability_id: request.capability_id,
    code: normalized.code,
    category: normalized.category,
    retryable: normalized.retryable,
    detail_ref: `error://measurement/${request.request_id.split('://').at(-1)}`,
    provenance: {
      observed_at: now(),
      observer_ref: 'runtime://connectors/measurement-analytics',
      evidence_ref: `evidence://measurement/errors/${request.request_id.split('://').at(-1)}`,
      correlation_ref: request.request_id,
    },
  };
  const validation = validateConnectorError(record);
  if (!validation.ok) throw domainError('MEASUREMENT_ERROR_RECORD_INVALID', 'provider-error', validation.reason);
  return immutable(record);
}
