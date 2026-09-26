// Phase 7 — Tool and Connector Plane / P7-WU1 Connector Registry
// ============================================================================
// Exact-binding registry for provider-neutral connector declarations.
// It exposes no capability/provider discovery API and never selects a
// connector from business semantics or registration order.

import {
  validateConnectorBinding,
  validateConnectorHealth,
  validateConnectorManifest,
  validateConnectorRequest,
} from '../../platform-core/public/contracts/connector.contract.js';

export const CONNECTOR_REGISTRY_ERROR_CODES = Object.freeze({
  MANIFEST_INVALID: 'CREATIO_CONNECTOR_MANIFEST_INVALID',
  CONNECTOR_DUPLICATE: 'CREATIO_CONNECTOR_DUPLICATE',
  CONNECTOR_NOT_FOUND: 'CREATIO_CONNECTOR_NOT_FOUND',
  BINDING_INVALID: 'CREATIO_CONNECTOR_BINDING_INVALID',
  BINDING_DUPLICATE: 'CREATIO_CONNECTOR_BINDING_DUPLICATE',
  BINDING_NOT_FOUND: 'CREATIO_CONNECTOR_BINDING_NOT_FOUND',
  CLIENT_MISMATCH: 'CREATIO_CONNECTOR_CLIENT_MISMATCH',
  CONNECTOR_MISMATCH: 'CREATIO_CONNECTOR_IDENTITY_MISMATCH',
  CAPABILITY_MISMATCH: 'CREATIO_CONNECTOR_CAPABILITY_MISMATCH',
  HEALTH_INVALID: 'CREATIO_CONNECTOR_HEALTH_INVALID',
  HEALTH_UNVERIFIED: 'CREATIO_CONNECTOR_HEALTH_UNVERIFIED',
  CONNECTOR_UNAVAILABLE: 'CREATIO_CONNECTOR_UNAVAILABLE',
  REQUEST_INVALID: 'CREATIO_CONNECTOR_REQUEST_INVALID',
});

export class ConnectorRegistryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ConnectorRegistryError';
    this.code = code;
  }
}

function registryError(code, message) {
  return new ConnectorRegistryError(code, message);
}

function immutableCopy(value) {
  const copy = structuredClone(value);
  const freeze = (candidate) => {
    if (candidate && typeof candidate === 'object' && !Object.isFrozen(candidate)) {
      Object.freeze(candidate);
      for (const nested of Object.values(candidate)) freeze(nested);
    }
    return candidate;
  };
  return freeze(copy);
}

function normalizeInitialState(initial) {
  if (Array.isArray(initial)) return { connectors: initial, bindings: [], health: [] };
  if (!initial || typeof initial !== 'object') return { connectors: [], bindings: [], health: [] };
  return {
    connectors: initial.connectors ?? [],
    bindings: initial.bindings ?? [],
    health: initial.health ?? [],
  };
}

export class ConnectorRegistry {
  constructor(initial = {}) {
    this._connectors = new Map();
    this._bindings = new Map();
    this._health = new Map();

    const state = normalizeInitialState(initial);
    for (const manifest of state.connectors) this.registerConnector(manifest);
    for (const binding of state.bindings) this.registerBinding(binding);
    for (const health of state.health) this.recordHealth(health);
  }

  registerConnector(manifest) {
    const validation = validateConnectorManifest(manifest);
    if (!validation.ok) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.MANIFEST_INVALID,
        `ConnectorRegistry.registerConnector: ${validation.reason}`,
      );
    }
    if (this._connectors.has(manifest.connector_id)) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_DUPLICATE,
        `ConnectorRegistry.registerConnector: duplicate connector_id '${manifest.connector_id}'`,
      );
    }
    const stored = immutableCopy(manifest);
    this._connectors.set(stored.connector_id, stored);
    return stored;
  }

  // Compatibility aliases for the initial P7 draft.
  register(manifest) {
    return this.registerConnector(manifest);
  }

  listConnectors() {
    return [...this._connectors.keys()].sort();
  }

  list() {
    return this.listConnectors();
  }

  lookupConnector(connectorId) {
    return this._connectors.get(connectorId) ?? null;
  }

  lookup(connectorId) {
    return this.lookupConnector(connectorId);
  }

  registerBinding(binding) {
    const validation = validateConnectorBinding(binding);
    if (!validation.ok) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.BINDING_INVALID,
        `ConnectorRegistry.registerBinding: ${validation.reason}`,
      );
    }
    if (this._bindings.has(binding.binding_id)) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.BINDING_DUPLICATE,
        `ConnectorRegistry.registerBinding: duplicate binding_id '${binding.binding_id}'`,
      );
    }

    const connector = this._connectors.get(binding.connector_id);
    if (!connector) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_NOT_FOUND,
        `ConnectorRegistry.registerBinding: connector not found: ${binding.connector_id}`,
      );
    }
    const declaredCapabilities = new Set(connector.capabilities.map(({ capability_id: id }) => id));
    const undeclared = binding.capability_ids.find((capabilityId) => !declaredCapabilities.has(capabilityId));
    if (undeclared) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
        `ConnectorRegistry.registerBinding: connector '${binding.connector_id}' does not declare capability '${undeclared}'`,
      );
    }

    const stored = immutableCopy(binding);
    this._bindings.set(stored.binding_id, stored);
    return stored;
  }

  listBindings() {
    return [...this._bindings.keys()].sort();
  }

  lookupBinding(bindingId) {
    return this._bindings.get(bindingId) ?? null;
  }

  recordHealth(health) {
    const validation = validateConnectorHealth(health);
    if (!validation.ok) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.HEALTH_INVALID,
        `ConnectorRegistry.recordHealth: ${validation.reason}`,
      );
    }
    const connector = this._connectors.get(health.connector_id);
    if (!connector) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_NOT_FOUND,
        `ConnectorRegistry.recordHealth: connector not found: ${health.connector_id}`,
      );
    }
    if (health.connector_version !== connector.connector_version) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_MISMATCH,
        'ConnectorRegistry.recordHealth: connector_version does not match registered declaration',
      );
    }
    const stored = immutableCopy(health);
    this._health.set(stored.connector_id, stored);
    return stored;
  }

  getHealth(connectorId) {
    return this._health.get(connectorId) ?? null;
  }

  inspectCapability(bindingId, capabilityId) {
    if (typeof bindingId !== 'string' || bindingId.length === 0) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.BINDING_NOT_FOUND,
        'ConnectorRegistry.inspectCapability: explicit binding_id is required',
      );
    }
    const binding = this._bindings.get(bindingId);
    if (!binding) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.BINDING_NOT_FOUND,
        `ConnectorRegistry.inspectCapability: binding not found: ${bindingId}`,
      );
    }
    if (!binding.capability_ids.includes(capabilityId)) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
        `ConnectorRegistry.inspectCapability: binding '${bindingId}' does not allow capability '${capabilityId}'`,
      );
    }
    const connector = this._connectors.get(binding.connector_id);
    const capability = connector.capabilities.find((entry) => entry.capability_id === capabilityId);
    if (!capability) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
        `ConnectorRegistry.inspectCapability: connector '${binding.connector_id}' does not declare capability '${capabilityId}'`,
      );
    }
    return immutableCopy({
      binding_id: binding.binding_id,
      client_id: binding.client_id,
      connector_id: connector.connector_id,
      connector_version: connector.connector_version,
      adapter_ref: connector.adapter_ref,
      capability_id: capability.capability_id,
      side_effect_class: capability.side_effect_class,
      authorization_required: capability.authorization_required,
    });
  }

  resolveRequest(request) {
    const initialValidation = validateConnectorRequest(request);
    if (!initialValidation.ok) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.REQUEST_INVALID,
        `ConnectorRegistry.resolveRequest: ${initialValidation.reason}`,
      );
    }
    const binding = this._bindings.get(request.binding_id);
    if (!binding) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.BINDING_NOT_FOUND,
        `ConnectorRegistry.resolveRequest: binding not found: ${request.binding_id}`,
      );
    }
    if (binding.client_id !== request.client_id) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CLIENT_MISMATCH,
        'ConnectorRegistry.resolveRequest: request client_id does not match explicit binding',
      );
    }
    if (binding.connector_id !== request.connector_id) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_MISMATCH,
        'ConnectorRegistry.resolveRequest: request connector_id does not match explicit binding',
      );
    }

    const inspection = this.inspectCapability(binding.binding_id, request.capability_id);
    const connector = this._connectors.get(binding.connector_id);
    const capability = connector.capabilities.find((entry) => entry.capability_id === request.capability_id);
    const boundValidation = validateConnectorRequest(request, { capability });
    if (!boundValidation.ok) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.REQUEST_INVALID,
        `ConnectorRegistry.resolveRequest: ${boundValidation.reason}`,
      );
    }

    const health = this._health.get(connector.connector_id);
    if (!health) {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.HEALTH_UNVERIFIED,
        `ConnectorRegistry.resolveRequest: connector health is not recorded: ${connector.connector_id}`,
      );
    }
    if (health.state === 'unavailable') {
      throw registryError(
        CONNECTOR_REGISTRY_ERROR_CODES.CONNECTOR_UNAVAILABLE,
        `ConnectorRegistry.resolveRequest: connector is unavailable: ${connector.connector_id}`,
      );
    }

    return immutableCopy({ request, binding, connector, capability, health, inspection });
  }
}

export function createConnectorRegistry(initial = {}) {
  return new ConnectorRegistry(initial);
}
