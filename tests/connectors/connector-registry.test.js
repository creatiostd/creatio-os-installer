import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONNECTOR_HEALTH_STATES,
  CONNECTOR_MATURITY_STATES,
  CONNECTOR_OUTPUT_TRUST,
  CONNECTOR_SIDE_EFFECT_CLASSES,
  serializePublicConnectorRecord,
  validateConnectorBinding,
  validateConnectorCapability,
  validateConnectorError,
  validateConnectorHealth,
  validateConnectorManifest,
  validateConnectorProvenance,
  validateConnectorRequest,
  validateConnectorResult,
} from '../../platform-core/public/contracts/connector.contract.js';
import {
  CONNECTOR_REGISTRY_ERROR_CODES,
  ConnectorRegistry,
  createConnectorRegistry,
} from '../../src/connectors/connector-registry.js';

const observedAt = '2026-09-26T12:00:00.000Z';

function provenance(overrides = {}) {
  return {
    observed_at: observedAt,
    observer_ref: 'agent://phase-7-reviewer',
    evidence_ref: 'evidence://p7-wu1/focused-test',
    correlation_ref: 'correlation://p7-wu1/test-run',
    ...overrides,
  };
}

const readCapability = Object.freeze({
  capability_id: 'documents.read',
  side_effect_class: 'read-only',
  input_contract_ref: 'contract://documents/read-input/v1',
  output_contract_ref: 'contract://documents/read-output/v1',
  authorization_required: false,
});

const publishCapability = Object.freeze({
  capability_id: 'documents.publish',
  side_effect_class: 'publication',
  input_contract_ref: 'contract://documents/publish-input/v1',
  output_contract_ref: 'contract://documents/publish-output/v1',
  authorization_required: true,
});

function connector(overrides = {}) {
  return {
    connector_id: 'documents-primary',
    connector_version: '1.0.0',
    adapter_ref: 'adapter://documents-http/v1',
    maturity: 'declared',
    capabilities: [readCapability, publishCapability],
    provenance: provenance(),
    ...overrides,
  };
}

function binding(overrides = {}) {
  return {
    binding_id: 'binding-documents-client-a',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    environment: 'production',
    capability_ids: ['documents.read', 'documents.publish'],
    provenance: provenance(),
    ...overrides,
  };
}

function request(overrides = {}) {
  return {
    request_id: 'request-001',
    binding_id: 'binding-documents-client-a',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    capability_id: 'documents.read',
    payload_ref: 'payload://documents/read-001',
    authorization_ref: 'authorization://execution-control/read-001',
    policy_ref: 'policy://connector/read-v1',
    provenance: provenance(),
    ...overrides,
  };
}

function health(overrides = {}) {
  return {
    connector_id: 'documents-primary',
    connector_version: '1.0.0',
    state: 'available',
    observed_at: observedAt,
    evidence_ref: 'evidence://health/documents-primary',
    ...overrides,
  };
}

function executionProvenance(overrides = {}) {
  return provenance({
    connector_id: 'documents-primary',
    connector_version: '1.0.0',
    binding_id: 'binding-documents-client-a',
    invocation_ref: 'invocation://documents/001',
    ...overrides,
  });
}

test('P7-WU1 exposes closed side-effect, health, and maturity vocabularies', () => {
  assert.deepEqual(CONNECTOR_SIDE_EFFECT_CLASSES, [
    'read-only',
    'reversible-write',
    'publication',
    'spending',
    'destructive',
    'privileged',
  ]);
  assert.deepEqual(CONNECTOR_HEALTH_STATES, ['available', 'degraded', 'unavailable']);
  assert.deepEqual(CONNECTOR_MATURITY_STATES, [
    'declared',
    'structurally-ready',
    'bound',
    'validated',
    'production-approved',
  ]);
});

test('P7-WU1 validates all provider-neutral contract families', () => {
  assert.deepEqual(validateConnectorProvenance(provenance()), { ok: true });
  assert.deepEqual(validateConnectorCapability(readCapability), { ok: true });
  assert.deepEqual(validateConnectorManifest(connector()), { ok: true });
  assert.deepEqual(validateConnectorBinding(binding()), { ok: true });
  assert.deepEqual(validateConnectorRequest(request()), { ok: true });
  assert.deepEqual(validateConnectorHealth(health()), { ok: true });

  assert.deepEqual(validateConnectorResult({
    request_id: 'request-001',
    binding_id: 'binding-documents-client-a',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    connector_version: '1.0.0',
    capability_id: 'documents.read',
    status: 'success',
    output_ref: 'result://documents/read-001',
    trust: CONNECTOR_OUTPUT_TRUST,
    provenance: executionProvenance(),
  }), { ok: true });

  assert.deepEqual(validateConnectorError({
    request_id: 'request-001',
    binding_id: 'binding-documents-client-a',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    connector_version: '1.0.0',
    capability_id: 'documents.read',
    code: 'CONNECTOR_UNAVAILABLE',
    category: 'availability',
    retryable: false,
    detail_ref: 'evidence://errors/documents-read-001',
    provenance: executionProvenance(),
  }), { ok: true });
});

test('P7-WU1 rejects unknown side-effect classes and unprotected mutation declarations', () => {
  assert.equal(validateConnectorCapability({ ...readCapability, side_effect_class: 'write-ish' }).ok, false);
  assert.equal(validateConnectorCapability({ ...publishCapability, authorization_required: false }).ok, false);
});

test('P7-WU1 request requires explicit binding, authorization, and policy evidence', () => {
  const missingBinding = { ...request() };
  delete missingBinding.binding_id;
  assert.match(validateConnectorRequest(missingBinding).reason, /binding_id/);

  const missingAuthorization = { ...request() };
  delete missingAuthorization.authorization_ref;
  assert.match(validateConnectorRequest(missingAuthorization).reason, /authorization_ref/);

  const missingPolicy = { ...request() };
  delete missingPolicy.policy_ref;
  assert.match(validateConnectorRequest(missingPolicy).reason, /policy_ref/);
});

test('P7-WU1 registry resolves only an explicit registered binding and has no discovery fallback', () => {
  const registry = createConnectorRegistry({
    connectors: [connector()],
    bindings: [binding()],
    health: [health()],
  });

  const resolved = registry.resolveRequest(request());
  assert.equal(resolved.connector.connector_id, 'documents-primary');
  assert.equal(resolved.binding.binding_id, 'binding-documents-client-a');
  assert.equal(resolved.capability.capability_id, 'documents.read');
  assert.equal(typeof registry.resolveCapability, 'undefined');
  assert.throws(
    () => registry.resolveRequest(request({ binding_id: 'binding-missing' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.BINDING_NOT_FOUND,
  );
});

test('P7-WU1 client, connector, and capability mismatches fail closed', () => {
  const registry = createConnectorRegistry({
    connectors: [connector()],
    bindings: [binding()],
    health: [health()],
  });
  assert.throws(
    () => registry.resolveRequest(request({ client_id: 'client-b' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CLIENT_MISMATCH,
  );
  assert.throws(
    () => registry.resolveRequest(request({ connector_id: 'documents-secondary' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_MISMATCH,
  );
  assert.throws(
    () => registry.resolveRequest(request({ capability_id: 'documents.delete' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
  );
});

test('P7-WU1 side-effect class is inspectable before execution and grants no authority', () => {
  const registry = createConnectorRegistry({ connectors: [connector()], bindings: [binding()] });
  const inspection = registry.inspectCapability('binding-documents-client-a', 'documents.publish');
  assert.equal(inspection.side_effect_class, 'publication');
  assert.equal(inspection.authorization_required, true);
  assert.equal(Object.hasOwn(inspection, 'authorized'), false);
  assert.equal(Object.hasOwn(inspection, 'policy_decision'), false);
});

test('P7-WU1 health remains separate and unavailable or missing health fails closed', () => {
  const missing = createConnectorRegistry({ connectors: [connector()], bindings: [binding()] });
  assert.throws(
    () => missing.resolveRequest(request()),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.HEALTH_UNVERIFIED,
  );

  const unavailable = createConnectorRegistry({
    connectors: [connector()],
    bindings: [binding()],
    health: [health({ state: 'unavailable' })],
  });
  assert.throws(
    () => unavailable.resolveRequest(request()),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_UNAVAILABLE,
  );

  const degraded = createConnectorRegistry({
    connectors: [connector()],
    bindings: [binding()],
    health: [health({ state: 'degraded' })],
  }).resolveRequest(request());
  assert.equal(degraded.health.state, 'degraded');
  assert.equal(Object.hasOwn(degraded, 'authorized'), false);
});

test('P7-WU1 binding cannot broaden a connector declaration', () => {
  const registry = new ConnectorRegistry([connector()]);
  assert.throws(
    () => registry.registerBinding(binding({ capability_ids: ['documents.delete'] })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
  );
});

test('P7-WU1 duplicate identities fail closed and records are immutable copies', () => {
  const mutable = connector();
  const registry = new ConnectorRegistry();
  const stored = registry.registerConnector(mutable);
  mutable.connector_version = '9.9.9';
  mutable.capabilities[0] = publishCapability;

  assert.equal(registry.lookupConnector('documents-primary').connector_version, '1.0.0');
  assert.equal(registry.lookupConnector('documents-primary').capabilities[0].capability_id, 'documents.read');
  assert.equal(Object.isFrozen(stored), true);
  assert.equal(Object.isFrozen(stored.capabilities), true);
  assert.throws(
    () => registry.registerConnector(connector({ connector_version: '2.0.0' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_DUPLICATE,
  );
});

test('P7-WU1 public contracts reject secret-bearing fields, recognizable values, and physical locators', () => {
  const secretField = ['api', 'key'].join('_');
  const secretValue = ['sk', 'proj', 'abcdefghijklmnopqrstuvwx'].join('-');
  const withSecretField = { ...connector(), [secretField]: secretValue };
  assert.equal(validateConnectorManifest(withSecretField).ok, false);
  assert.throws(() => serializePublicConnectorRecord('manifest', withSecretField), /secret|credential/i);

  const contaminated = connector({ adapter_ref: `adapter://${secretValue}` });
  assert.equal(validateConnectorManifest(contaminated).ok, false);
  assert.throws(() => serializePublicConnectorRecord('manifest', contaminated), /secret/i);

  const physical = connector({ adapter_ref: 'file:///tmp/provider-adapter.js' });
  assert.equal(validateConnectorManifest(physical).ok, false);
  assert.throws(() => serializePublicConnectorRecord('manifest', physical), /opaque reference/i);
});

test('P7-WU1 output is reference-only, explicitly untrusted, and provenance-bound', () => {
  const base = {
    request_id: 'request-001',
    binding_id: 'binding-documents-client-a',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    connector_version: '1.0.0',
    capability_id: 'documents.read',
    status: 'success',
    output_ref: 'result://documents/read-001',
    trust: CONNECTOR_OUTPUT_TRUST,
    provenance: executionProvenance(),
  };
  assert.deepEqual(validateConnectorResult(base), { ok: true });
  assert.equal(validateConnectorResult({ ...base, output: { raw: true } }).ok, false);
  assert.equal(validateConnectorResult({ ...base, trust: 'approved-truth' }).ok, false);
  assert.equal(validateConnectorResult({
    ...base,
    provenance: executionProvenance({ connector_id: 'documents-secondary' }),
  }).ok, false);
});
