import test from 'node:test';
import assert from 'node:assert/strict';

import { createInMemoryConnectorRegistry } from '../../platform-core/internal/registry/in-memory-connector-registry.js';
import { InMemoryRuntimeCredentialResolver } from '../../src/runtime/credential-reference-resolver.js';
import {
  MEASUREMENT_ANALYTICS_CAPABILITY_ID,
  MEASUREMENT_ANALYTICS_PERMISSION_MATRIX,
  validateMeasurementAnalyticsQuery,
  validateMeasurementAnalyticsResult,
} from '../../platform-core/public/contracts/measurement-analytics.contract.js';
import {
  executeMeasurementAnalyticsQuery,
  toMeasurementConnectorErrorRecord,
} from '../../src/runtime/connectors/measurement-analytics-connector.js';

const provenance = (suffix = '001') => ({
  observed_at: '2026-09-25T12:00:00.000Z',
  observer_ref: 'operator://workspace-owner',
  evidence_ref: `evidence://p7-wu4/${suffix}`,
  correlation_ref: `correlation://p7-wu4/${suffix}`,
});

function binding() {
  return {
    binding_id: 'binding://client-acme/measurement-primary',
    connector_ref: 'connector://measurement/provider-primary',
    adapter_ref: 'adapter://measurement/provider-primary-v1',
    client_ref: 'client://acme',
    environment: 'production',
    capabilities: [{
      capability_id: MEASUREMENT_ANALYTICS_CAPABILITY_ID,
      side_effect_class: 'read-only',
      input_contract_ref: 'contract://measurement/query-v1',
      output_contract_ref: 'contract://measurement/result-v1',
      authorization_required: true,
    }],
    provenance: provenance('binding'),
  };
}

function request(overrides = {}) {
  return {
    request_id: 'request://measurement/001',
    binding_ref: 'binding://client-acme/measurement-primary',
    connector_ref: 'connector://measurement/provider-primary',
    client_ref: 'client://acme',
    capability_id: MEASUREMENT_ANALYTICS_CAPABILITY_ID,
    credential_ref: 'credential://client-acme/measurement-primary',
    payload_ref: 'payload://measurement/query-001',
    authorization_ref: 'authorization://client-acme/measurement-read-001',
    idempotency_key: 'idempotency://measurement/query-001',
    provenance: provenance('request'),
    ...overrides,
  };
}

function query(overrides = {}) {
  return {
    query_ref: 'query://measurement/001',
    client_ref: 'client://acme',
    dataset_ref: 'dataset://client-acme/web-analytics',
    metric_ids: ['sessions', 'conversions'],
    window_start: '2026-09-01T00:00:00.000Z',
    window_end: '2026-09-08T00:00:00.000Z',
    granularity: 'day',
    scopes: ['analytics.metrics.read'],
    live_measurement: true,
    provenance: provenance('query'),
    ...overrides,
  };
}

function harness({ capability = binding().capabilities[0] } = {}) {
  const selectedBinding = { ...binding(), capabilities: [capability] };
  const registry = createInMemoryConnectorRegistry([selectedBinding]);
  registry.recordHealth({
    connector_ref: selectedBinding.connector_ref,
    state: 'available',
    observed_at: '2026-09-25T12:00:00.000Z',
    evidence_ref: 'health://measurement/provider-primary',
  });
  const credentialResolver = new InMemoryRuntimeCredentialResolver();
  credentialResolver.register({
    reference: {
      credential_ref: 'credential://client-acme/measurement-primary',
      client_ref: 'client://acme',
      connector_ref: selectedBinding.connector_ref,
      environment: 'production',
      capabilities: [MEASUREMENT_ANALYTICS_CAPABILITY_ID],
      scopes: ['analytics.metrics.read'],
      state: 'active',
      provenance: provenance('credential'),
    },
    material: { access: 'runtime-only-value' },
  });
  return { registry, credentialResolver };
}

test('P7-WU4 freezes the read-only measurement permission matrix', () => {
  assert.equal(MEASUREMENT_ANALYTICS_PERMISSION_MATRIX.side_effect_class, 'read-only');
  assert.equal(MEASUREMENT_ANALYTICS_PERMISSION_MATRIX.authorization_required, true);
  assert.ok(MEASUREMENT_ANALYTICS_PERMISSION_MATRIX.forbidden_effects.includes('canonical-memory-write'));
});

test('P7-WU4 validates explicit live queries and rejects non-live substitution', () => {
  assert.deepEqual(validateMeasurementAnalyticsQuery(query()), { ok: true });
  assert.match(validateMeasurementAnalyticsQuery(query({ live_measurement: false })).reason, /explicitly true/);
  assert.match(validateMeasurementAnalyticsQuery(query({ scopes: ['analytics.admin'] })).reason, /permission matrix/);
});

test('P7-WU4 executes one exact binding through a Runtime credential lease', async () => {
  const { registry, credentialResolver } = harness();
  let calls = 0;
  const result = await executeMeasurementAnalyticsQuery({
    request: request(), query: query(), registry, credentialResolver,
    now: () => '2026-09-25T12:05:00.000Z',
    transport: async ({ credential, query: submitted }) => {
      calls += 1;
      assert.equal(credential.access, 'runtime-only-value');
      assert.equal(submitted.client_ref, 'client://acme');
      return {
        coverage: 'complete',
        metric_ids: ['sessions', 'conversions'],
        window_start: submitted.window_start,
        window_end: submitted.window_end,
        rows_ref: 'measurement://client-acme/query-001/rows',
        evidence_ref: 'evidence://measurement/query-001',
        fingerprint: 'sha256:measurement001',
      };
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.connector_result.status, 'succeeded');
  assert.equal(result.measurement.live_measurement, true);
  assert.equal(result.measurement.measurement_source, 'provider-connector');
  assert.deepEqual(validateMeasurementAnalyticsResult(result.measurement), { ok: true });
  assert.equal(JSON.stringify(result).includes('runtime-only-value'), false);
});

test('P7-WU4 fails closed before transport without authorization or exact client identity', async () => {
  const { registry, credentialResolver } = harness();
  let calls = 0;
  const transport = async () => { calls += 1; return {}; };
  await assert.rejects(
    executeMeasurementAnalyticsQuery({ request: request({ authorization_ref: null }), query: query(), registry, credentialResolver, transport }),
    (error) => error.category === 'permission-denied',
  );
  await assert.rejects(
    executeMeasurementAnalyticsQuery({ request: request(), query: query({ client_ref: 'client://other' }), registry, credentialResolver, transport }),
    (error) => error.code === 'MEASUREMENT_CLIENT_MISMATCH',
  );
  assert.equal(calls, 0);
});

test('P7-WU4 rejects permission-matrix drift and wrong credential scope', async () => {
  const drifted = { ...binding().capabilities[0], authorization_required: false };
  const driftHarness = harness({ capability: drifted });
  await assert.rejects(
    executeMeasurementAnalyticsQuery({ ...driftHarness, request: request(), query: query(), transport: async () => ({}) }),
    (error) => error.code === 'MEASUREMENT_PERMISSION_MATRIX_MISMATCH',
  );
  const correct = harness();
  await assert.rejects(
    executeMeasurementAnalyticsQuery({ ...correct, request: request(), query: query({ scopes: ['analytics.dimensions.read'] }), transport: async () => ({}) }),
    (error) => error.category === 'credential-unavailable',
  );
});

test('P7-WU4 preserves partial coverage and never imputes missing metrics', async () => {
  const h = harness();
  const result = await executeMeasurementAnalyticsQuery({
    ...h, request: request(), query: query(),
    transport: async ({ query: submitted }) => ({
      coverage: 'partial',
      metric_ids: ['sessions'],
      window_start: submitted.window_start,
      window_end: submitted.window_end,
      rows_ref: 'measurement://client-acme/query-001/partial-rows',
      evidence_ref: 'evidence://measurement/query-001/partial',
    }),
  });
  assert.equal(result.connector_result.status, 'partial');
  assert.equal(result.measurement.coverage, 'partial');
  assert.deepEqual(result.measurement.metric_ids, ['sessions']);
});

test('P7-WU4 normalizes failures without leaking provider or credential detail', () => {
  const error = Object.assign(new Error('provider said access=runtime-only-value'), { code: 'MEASUREMENT_RATE_LIMIT' });
  const record = toMeasurementConnectorErrorRecord(error, request(), () => '2026-09-25T12:10:00.000Z');
  assert.equal(record.category, 'rate-limit');
  assert.equal(record.retryable, true);
  assert.equal(JSON.stringify(record).includes('runtime-only-value'), false);
});

test('P7-WU4 preserves safe transport failure categories across the credential lease', async () => {
  const h = harness();
  await assert.rejects(
    executeMeasurementAnalyticsQuery({
      ...h, request: request(), query: query(),
      transport: async () => { throw Object.assign(new Error('secret provider detail'), { code: 'MEASUREMENT_RATE_LIMIT' }); },
    }),
    (error) => error.category === 'rate-limit' && error.retryable === true && !error.message.includes('secret'),
  );
});
