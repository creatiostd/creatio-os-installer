import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONNECTOR_HEALTH_STATES,
  CONNECTOR_MATURITY_STATES,
  CONNECTOR_SIDE_EFFECT_CLASSES,
  validateConnectorBinding,
  validateConnectorCapability,
  validateConnectorError,
  validateConnectorHealth,
  validateConnectorProvenance,
  validateConnectorRequest,
  validateConnectorResult,
  serializePublicConnectorRecord,
} from '../../platform-core/public/contracts/connector.contract.js';
import {
  InMemoryConnectorRegistry,
  ConnectorRegistryError,
} from '../../platform-core/internal/registry/in-memory-connector-registry.js';

const provenance = Object.freeze({
  observed_at: '2026-09-24T18:00:00.000Z',
  observer_ref: 'agent://codex',
  evidence_ref: 'evidence://p7-wu1/test',
  correlation_ref: 'correlation://p7-wu1',
});

const readCapability = Object.freeze({
  capability_id: 'analytics.measure.read',
  side_effect_class: 'read-only',
  input_contract_ref: 'contract://analytics/read-input/v1',
  output_contract_ref: 'contract://analytics/read-output/v1',
  authorization_required: false,
});

const publishCapability = Object.freeze({
  capability_id: 'cms.stage.publish',
  side_effect_class: 'publication',
  input_contract_ref: 'contract://cms/publish-input/v1',
  output_contract_ref: 'contract://cms/publish-output/v1',
  authorization_required: true,
});

const binding = Object.freeze({
  binding_id: 'binding://client-alpha/analytics-primary',
  connector_ref: 'connector://analytics-primary',
  adapter_ref: 'adapter://analytics-http/v1',
  client_ref: 'client://alpha',
  environment: 'production',
  capabilities: [readCapability, publishCapability],
  provenance,
});

const availableHealth = Object.freeze({
  connector_ref: binding.connector_ref,
  state: 'available',
  observed_at: '2026-09-24T18:00:00.000Z',
  evidence_ref: 'evidence://health/analytics-primary',
});

const readRequest = Object.freeze({
  request_id: 'request://read-001',
  binding_ref: binding.binding_id,
  connector_ref: binding.connector_ref,
  client_ref: binding.client_ref,
  capability_id: readCapability.capability_id,
  payload_ref: 'payload://read-001',
  authorization_ref: null,
  idempotency_key: 'idempotency://read-001',
  provenance,
});

test('P7-WU1 side-effect and maturity vocabularies are closed', () => {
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

test('P7-WU1 validates provider-neutral capability, provenance and binding records', () => {
  assert.deepEqual(validateConnectorCapability(readCapability), { ok: true });
  assert.deepEqual(validateConnectorProvenance(provenance), { ok: true });
  assert.deepEqual(validateConnectorBinding(binding), { ok: true });
});

test('P7-WU1 rejects unknown side-effect classes before execution', () => {
  assert.match(
    validateConnectorCapability({ ...readCapability, side_effect_class: 'write-ish' }).reason,
    /side_effect_class/,
  );
});

test('P7-WU1 protected effects require an authorization reference in ConnectorRequest', () => {
  const request = {
    request_id: 'request://publish-001',
    binding_ref: binding.binding_id,
    connector_ref: binding.connector_ref,
    client_ref: binding.client_ref,
    capability_id: publishCapability.capability_id,
    payload_ref: 'payload://publish-001',
    authorization_ref: null,
    idempotency_key: 'idempotency://publish-001',
    provenance,
  };
  assert.match(validateConnectorRequest(request, { capability: publishCapability }).reason, /authorization_ref/);
  assert.deepEqual(
    validateConnectorRequest({ ...request, authorization_ref: 'authorization://human/publish-001' }, { capability: publishCapability }),
    { ok: true },
  );
});

test('P7-WU1 validates normalized result, error and health without provider-local payloads', () => {
  assert.deepEqual(validateConnectorResult({
    request_id: 'request://read-001',
    binding_ref: binding.binding_id,
    connector_ref: binding.connector_ref,
    capability_id: readCapability.capability_id,
    status: 'succeeded',
    output_ref: 'result://read-001',
    provenance,
  }), { ok: true });
  assert.deepEqual(validateConnectorError({
    request_id: 'request://read-001',
    binding_ref: binding.binding_id,
    connector_ref: binding.connector_ref,
    capability_id: readCapability.capability_id,
    code: 'CONNECTOR_UNAVAILABLE',
    category: 'availability',
    retryable: false,
    detail_ref: 'evidence://error/read-001',
    provenance,
  }), { ok: true });
  assert.deepEqual(validateConnectorHealth(availableHealth), { ok: true });
});

test('P7-WU1 public records reject credential material and provider secret fields', () => {
  const secretCases = [
    { ...binding, api_key: 'sk-proj-abcdefghijklmnopqrstuvwxyz123456' },
    { ...binding, token: 'Bearer abcdefghijklmnopqrstuvwxyz' },
    { ...binding, password: 'never-store-this' },
    { ...binding, credential_material: { value: 'never-store-this' } },
  ];
  for (const candidate of secretCases) {
    assert.equal(validateConnectorBinding(candidate).ok, false);
    assert.throws(() => serializePublicConnectorRecord('binding', candidate), /secret|unsupported|credential/i);
  }
});

test('P7-WU1 public serialization rejects recognizable secret values even in otherwise allowed fields', () => {
  const contaminated = {
    ...binding,
    adapter_ref: 'adapter://sk-proj-abcdefghijklmnopqrstuvwxyz123456',
  };
  assert.equal(validateConnectorBinding(contaminated).ok, false);
  assert.throws(() => serializePublicConnectorRecord('binding', contaminated), /secret/i);
});

test('P7-WU1 public records reject physical file locators instead of treating them as opaque references', () => {
  const physicalBinding = {
    ...binding,
    adapter_ref: 'file:///tmp/provider-adapter.js',
  };
  assert.equal(validateConnectorBinding(physicalBinding).ok, false);
  assert.throws(
    () => serializePublicConnectorRecord('binding', physicalBinding),
    /opaque reference/i,
  );
});

test('P7-WU1 exact registry lookup requires an explicit binding id', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  registry.recordHealth(availableHealth);

  assert.equal(registry.resolve(binding.binding_id, readCapability.capability_id).connector_ref, binding.connector_ref);
  assert.throws(() => registry.resolve(null, readCapability.capability_id), ConnectorRegistryError);
  assert.throws(() => registry.resolve('', readCapability.capability_id), ConnectorRegistryError);
});

test('P7-WU1 registry never infers a connector from capability, provider availability or registration order', () => {
  const alternate = {
    ...binding,
    binding_id: 'binding://client-alpha/analytics-secondary',
    connector_ref: 'connector://analytics-secondary',
    adapter_ref: 'adapter://analytics-secondary/v1',
  };
  const registry = new InMemoryConnectorRegistry();
  registry.register(alternate);
  registry.register(binding);
  registry.recordHealth({ ...availableHealth, connector_ref: alternate.connector_ref });
  registry.recordHealth(availableHealth);

  assert.equal(typeof registry.resolveCapability, 'undefined');
  assert.equal(registry.resolve(binding.binding_id, readCapability.capability_id).connector_ref, binding.connector_ref);
  assert.equal(registry.resolve(alternate.binding_id, readCapability.capability_id).connector_ref, alternate.connector_ref);
});

test('P7-WU1 capability mismatch fails closed', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  registry.recordHealth(availableHealth);
  assert.throws(
    () => registry.resolve(binding.binding_id, 'unknown.capability'),
    (error) => error instanceof ConnectorRegistryError && error.code === 'CONNECTOR_CAPABILITY_MISMATCH',
  );
});

test('P7-WU1 missing or unavailable health fails closed and degraded remains inspectable', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  assert.throws(
    () => registry.resolve(binding.binding_id, readCapability.capability_id),
    (error) => error.code === 'CONNECTOR_HEALTH_UNVERIFIED',
  );

  registry.recordHealth({ ...availableHealth, state: 'unavailable' });
  assert.throws(
    () => registry.resolve(binding.binding_id, readCapability.capability_id),
    (error) => error.code === 'CONNECTOR_UNAVAILABLE',
  );

  registry.recordHealth({ ...availableHealth, state: 'degraded' });
  const resolved = registry.resolve(binding.binding_id, readCapability.capability_id);
  assert.equal(resolved.health.state, 'degraded');
});

test('P7-WU1 side-effect class is inspectable from exact binding before invocation', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  registry.recordHealth(availableHealth);
  const inspection = registry.inspectCapability(binding.binding_id, publishCapability.capability_id);
  assert.equal(inspection.connector_ref, binding.connector_ref);
  assert.equal(inspection.side_effect_class, 'publication');
  assert.equal(inspection.authorization_required, true);
});

test('P7-WU1 duplicate binding ids fail closed instead of becoming registration-order routing', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  assert.throws(
    () => registry.register({ ...binding, connector_ref: 'connector://replacement' }),
    (error) => error.code === 'CONNECTOR_BINDING_DUPLICATE',
  );
  assert.equal(registry.lookup(binding.binding_id).connector_ref, binding.connector_ref);
});

test('P7-WU1 registry keeps health separate from binding and does not grant authority', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  registry.recordHealth(availableHealth);
  const resolved = registry.resolve(binding.binding_id, publishCapability.capability_id);
  assert.equal(resolved.health.state, 'available');
  assert.equal(resolved.capability.authorization_required, true);
  assert.equal('authorized' in resolved, false);
  assert.equal('authorization_ref' in resolved, false);
});

test('P7-WU1 request resolution cross-checks binding, connector, client and capability identities', () => {
  const registry = new InMemoryConnectorRegistry();
  registry.register(binding);
  registry.recordHealth(availableHealth);

  const resolved = registry.resolveRequest(readRequest);
  assert.equal(resolved.binding.binding_id, binding.binding_id);
  assert.equal(resolved.connector_ref, binding.connector_ref);
  assert.equal(resolved.client_ref, binding.client_ref);

  assert.throws(
    () => registry.resolveRequest({ ...readRequest, connector_ref: 'connector://other' }),
    (error) => error.code === 'CONNECTOR_IDENTITY_MISMATCH',
  );
  assert.throws(
    () => registry.resolveRequest({ ...readRequest, client_ref: 'client://other' }),
    (error) => error.code === 'CONNECTOR_CLIENT_MISMATCH',
  );
  assert.throws(
    () => registry.resolveRequest({ ...readRequest, capability_id: 'analytics.other.read' }),
    (error) => error.code === 'CONNECTOR_CAPABILITY_MISMATCH',
  );
});

test('P7-WU1 registry returns immutable records detached from caller-owned input', () => {
  const mutableBinding = structuredClone(binding);
  const registry = new InMemoryConnectorRegistry();
  const stored = registry.register(mutableBinding);
  registry.recordHealth(availableHealth);

  mutableBinding.client_ref = 'client://mutated';
  mutableBinding.capabilities[0].capability_id = 'mutated.capability';

  assert.equal(registry.lookup(binding.binding_id).client_ref, binding.client_ref);
  assert.equal(registry.lookup(binding.binding_id).capabilities[0].capability_id, readCapability.capability_id);
  assert.equal(Object.isFrozen(stored), true);
  assert.equal(Object.isFrozen(stored.capabilities), true);
  assert.equal(Object.isFrozen(registry.resolve(binding.binding_id, readCapability.capability_id)), true);
});
