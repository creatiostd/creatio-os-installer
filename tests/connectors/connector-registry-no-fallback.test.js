import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONNECTOR_REGISTRY_ERROR_CODES,
  createConnectorRegistry,
} from '../../src/connectors/connector-registry.js';

const OBSERVED_AT = '2026-09-30T12:00:00.000Z';

function provenance(suffix) {
  return {
    observed_at: OBSERVED_AT,
    observer_ref: `operator://p10-v18/${suffix}`,
    evidence_ref: `evidence://p10-v18/${suffix}`,
    correlation_ref: `correlation://p10-v18/${suffix}`,
  };
}

function capability(id) {
  return {
    capability_id: id,
    side_effect_class: 'read-only',
    input_contract_ref: `contract://p10-v18/${id}/input`,
    output_contract_ref: `contract://p10-v18/${id}/output`,
    authorization_required: false,
  };
}

function connector(id, version, capabilityIds = ['documents.read']) {
  return {
    connector_id: id,
    connector_version: version,
    adapter_ref: `adapter://${id}/${version}`,
    maturity: 'validated',
    capabilities: capabilityIds.map(capability),
    provenance: provenance(`${id}-${version}`),
  };
}

function binding() {
  return {
    binding_id: 'binding-primary',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    environment: 'pilot',
    capability_ids: ['documents.read'],
    provenance: provenance('binding-primary'),
  };
}

function request(overrides = {}) {
  return {
    request_id: 'request-v18',
    binding_id: 'binding-primary',
    client_id: 'client-a',
    connector_id: 'documents-primary',
    capability_id: 'documents.read',
    payload_ref: 'payload://p10-v18/read',
    authorization_ref: 'authorization://p10-v18/read',
    policy_ref: 'policy://p10-v18/read',
    provenance: provenance('request-v18'),
    ...overrides,
  };
}

function registryWithFallbackCandidate() {
  const registry = createConnectorRegistry();
  registry.registerConnector(connector('documents-primary', '1.0.0'));
  registry.registerConnector(connector('documents-secondary', '9.0.0', [
    'documents.read',
    'documents.export',
  ]));
  registry.registerBinding(binding());
  return registry;
}

test('P10-V18 disabled explicit connector never falls back to another registered connector', () => {
  const registry = registryWithFallbackCandidate();
  registry.disableConnector('documents-primary');

  assert.throws(
    () => registry.inspectCapability('binding-primary', 'documents.read'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_DISABLED,
  );
});

test('P10-V18 version-mismatched binding never follows the active connector version implicitly', () => {
  const registry = registryWithFallbackCandidate();
  registry.updateConnector(connector('documents-primary', '2.0.0'));

  assert.throws(
    () => registry.inspectCapability('binding-primary', 'documents.read'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_VERSION_MISMATCH,
  );
});

test('P10-V18 missing or mismatched explicit identity never selects another connector', () => {
  const registry = registryWithFallbackCandidate();

  assert.throws(
    () => registry.resolveRequest(request({ connector_id: 'documents-missing' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_MISMATCH,
  );
  assert.throws(
    () => registry.resolveRequest(request({ binding_id: 'binding-missing' })),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.BINDING_NOT_FOUND,
  );
});

test('P10-V18 capability outside the explicit binding never broadens to another connector capability', () => {
  const registry = registryWithFallbackCandidate();

  assert.throws(
    () => registry.inspectCapability('binding-primary', 'documents.export'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
  );
});
