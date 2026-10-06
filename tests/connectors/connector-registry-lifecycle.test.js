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
    observer_ref: `operator://p10-v17/${suffix}`,
    evidence_ref: `evidence://p10-v17/${suffix}`,
    correlation_ref: `correlation://p10-v17/${suffix}`,
  };
}

function capability(id = 'documents.read') {
  return {
    capability_id: id,
    side_effect_class: 'read-only',
    input_contract_ref: `contract://p10-v17/${id}/input`,
    output_contract_ref: `contract://p10-v17/${id}/output`,
    authorization_required: false,
  };
}

function connector(version, overrides = {}) {
  return {
    connector_id: 'documents-primary',
    connector_version: version,
    adapter_ref: `adapter://documents/${version}`,
    maturity: 'validated',
    capabilities: [capability()],
    provenance: provenance(`connector-${version}`),
    ...overrides,
  };
}

function binding(id) {
  return {
    binding_id: id,
    client_id: 'client-a',
    connector_id: 'documents-primary',
    environment: 'pilot',
    capability_ids: ['documents.read'],
    provenance: provenance(id),
  };
}

test('P10-V17 connector install, update, replacement, rollback, and disable preserve append-only lifecycle history', () => {
  const registry = createConnectorRegistry();
  registry.registerConnector(connector('1.0.0'));
  registry.registerBinding(binding('binding-v1'));

  const installedHistory = registry.listConnectorLifecycle('documents-primary');
  assert.deepEqual(installedHistory.map((entry) => entry.event), ['installed']);
  assert.equal(Object.isFrozen(installedHistory), true);
  assert.equal(Object.isFrozen(installedHistory[0]), true);

  registry.updateConnector(connector('1.1.0'));
  assert.equal(registry.lookupConnector('documents-primary').connector_version, '1.1.0');
  assert.throws(
    () => registry.inspectCapability('binding-v1', 'documents.read'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_VERSION_MISMATCH,
  );
  registry.registerBinding(binding('binding-v11'));

  registry.replaceConnector(connector('2.0.0'));
  assert.equal(registry.lookupConnector('documents-primary').connector_version, '2.0.0');
  assert.throws(
    () => registry.inspectCapability('binding-v11', 'documents.read'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_VERSION_MISMATCH,
  );

  const rolledBack = registry.rollbackConnector('documents-primary');
  assert.equal(rolledBack.connector_version, '1.1.0');
  assert.equal(registry.lookupConnector('documents-primary').connector_version, '1.1.0');
  assert.equal(
    registry.inspectCapability('binding-v11', 'documents.read').connector_version,
    '1.1.0',
  );

  registry.disableConnector('documents-primary');
  assert.throws(
    () => registry.inspectCapability('binding-v11', 'documents.read'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_DISABLED,
  );

  const history = registry.listConnectorLifecycle('documents-primary');
  assert.deepEqual(
    history.map((entry) => [entry.event, entry.from_version, entry.to_version]),
    [
      ['installed', null, '1.0.0'],
      ['updated', '1.0.0', '1.1.0'],
      ['replaced', '1.1.0', '2.0.0'],
      ['rolled-back', '2.0.0', '1.1.0'],
      ['disabled', '1.1.0', '1.1.0'],
    ],
  );
  assert.deepEqual(installedHistory.map((entry) => entry.event), ['installed']);
});

test('P10-V17 rollback is explicit, deterministic, and cannot erase lifecycle history', () => {
  const registry = createConnectorRegistry();
  registry.registerConnector(connector('1.0.0'));

  assert.throws(
    () => registry.rollbackConnector('documents-primary'),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.ROLLBACK_UNAVAILABLE,
  );

  registry.updateConnector(connector('1.1.0'));
  registry.updateConnector(connector('1.2.0'));
  registry.rollbackConnector('documents-primary');
  registry.rollbackConnector('documents-primary');

  assert.equal(registry.lookupConnector('documents-primary').connector_version, '1.0.0');
  assert.deepEqual(
    registry.listConnectorLifecycle('documents-primary').map((entry) => entry.event),
    ['installed', 'updated', 'updated', 'rolled-back', 'rolled-back'],
  );
});
