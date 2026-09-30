// P7-WU1 — Platform Core / Internal / Connector Registry
// ============================================================================
// Deterministic exact-binding registry for provider-neutral connector records.
// It deliberately exposes no capability search/routing API: callers must name
// the explicit binding selected by Execution Control.

import {
  validateConnectorBinding,
  validateConnectorHealth,
  validateConnectorRequest,
} from '../../public/contracts/connector.contract.js';

export class ConnectorRegistryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ConnectorRegistryError';
    this.code = code;
  }
}

function clone(value) {
  return structuredClone(value);
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) deepFreeze(nested);
  }
  return value;
}

function immutableCopy(value) {
  return deepFreeze(clone(value));
}

export class InMemoryConnectorRegistry {
  constructor() {
    this._bindings = new Map();
    this._healthByConnector = new Map();
  }

  register(binding) {
    const validation = validateConnectorBinding(binding);
    if (!validation.ok) {
      throw new ConnectorRegistryError('CONNECTOR_BINDING_INVALID', validation.reason);
    }
    if (this._bindings.has(binding.binding_id)) {
      throw new ConnectorRegistryError(
        'CONNECTOR_BINDING_DUPLICATE',
        `duplicate connector binding_id: ${binding.binding_id}`,
      );
    }
    const stored = immutableCopy(binding);
    this._bindings.set(stored.binding_id, stored);
    return stored;
  }

  unregister(bindingId) {
    this._bindings.delete(bindingId);
  }

  list() {
    return [...this._bindings.keys()].sort();
  }

  lookup(bindingId) {
    if (typeof bindingId !== 'string' || bindingId.length === 0) return null;
    return this._bindings.get(bindingId) ?? null;
  }

  recordHealth(health) {
    const validation = validateConnectorHealth(health);
    if (!validation.ok) {
      throw new ConnectorRegistryError('CONNECTOR_HEALTH_INVALID', validation.reason);
    }
    const knownConnector = [...this._bindings.values()].some(
      (binding) => binding.connector_ref === health.connector_ref,
    );
    if (!knownConnector) {
      throw new ConnectorRegistryError(
        'CONNECTOR_HEALTH_CONNECTOR_UNKNOWN',
        `health references unknown connector: ${health.connector_ref}`,
      );
    }
    const stored = immutableCopy(health);
    this._healthByConnector.set(stored.connector_ref, stored);
    return stored;
  }

  health(connectorRef) {
    if (typeof connectorRef !== 'string' || connectorRef.length === 0) return null;
    return this._healthByConnector.get(connectorRef) ?? null;
  }

  inspectCapability(bindingId, capabilityId) {
    if (typeof bindingId !== 'string' || bindingId.length === 0) {
      throw new ConnectorRegistryError(
        'CONNECTOR_BINDING_REQUIRED',
        'explicit binding_id is required; connector inference is prohibited',
      );
    }
    if (typeof capabilityId !== 'string' || capabilityId.length === 0) {
      throw new ConnectorRegistryError('CONNECTOR_CAPABILITY_REQUIRED', 'explicit capability_id is required');
    }
    const binding = this._bindings.get(bindingId);
    if (!binding) {
      throw new ConnectorRegistryError('CONNECTOR_BINDING_NOT_FOUND', `connector binding not found: ${bindingId}`);
    }
    const capability = binding.capabilities.find((item) => item.capability_id === capabilityId);
    if (!capability) {
      throw new ConnectorRegistryError(
        'CONNECTOR_CAPABILITY_MISMATCH',
        `binding ${bindingId} does not declare capability ${capabilityId}`,
      );
    }
    return immutableCopy({
      binding_id: binding.binding_id,
      connector_ref: binding.connector_ref,
      adapter_ref: binding.adapter_ref,
      client_ref: binding.client_ref,
      capability_id: capability.capability_id,
      side_effect_class: capability.side_effect_class,
      authorization_required: capability.authorization_required,
    });
  }

  resolve(bindingId, capabilityId) {
    const inspection = this.inspectCapability(bindingId, capabilityId);
    const binding = this._bindings.get(bindingId);
    const capability = binding.capabilities.find((item) => item.capability_id === capabilityId);
    const health = this._healthByConnector.get(binding.connector_ref);
    if (!health) {
      throw new ConnectorRegistryError(
        'CONNECTOR_HEALTH_UNVERIFIED',
        `connector health is not recorded: ${binding.connector_ref}`,
      );
    }
    if (health.state === 'unavailable') {
      throw new ConnectorRegistryError(
        'CONNECTOR_UNAVAILABLE',
        `connector is unavailable: ${binding.connector_ref}`,
      );
    }
    return immutableCopy({
      binding,
      capability,
      health,
      connector_ref: inspection.connector_ref,
      adapter_ref: inspection.adapter_ref,
      client_ref: inspection.client_ref,
    });
  }

  resolveRequest(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new ConnectorRegistryError(
        'CONNECTOR_REQUEST_INVALID',
        'connector request must be an object',
      );
    }

    const binding = this._bindings.get(request.binding_ref);
    if (!binding) {
      throw new ConnectorRegistryError(
        'CONNECTOR_BINDING_NOT_FOUND',
        `connector binding not found: ${request.binding_ref}`,
      );
    }

    const capability = binding.capabilities.find(
      (item) => item.capability_id === request.capability_id,
    );
    if (!capability) {
      throw new ConnectorRegistryError(
        'CONNECTOR_CAPABILITY_MISMATCH',
        `binding ${binding.binding_id} does not declare capability ${request.capability_id}`,
      );
    }

    const validation = validateConnectorRequest(request, { capability });
    if (!validation.ok) {
      throw new ConnectorRegistryError('CONNECTOR_REQUEST_INVALID', validation.reason);
    }

    if (request.binding_ref !== binding.binding_id) {
      throw new ConnectorRegistryError('CONNECTOR_BINDING_MISMATCH', 'connector request binding_ref does not match resolved binding');
    }
    if (request.connector_ref !== binding.connector_ref) {
      throw new ConnectorRegistryError('CONNECTOR_IDENTITY_MISMATCH', 'connector request connector_ref does not match resolved binding');
    }
    if (request.client_ref !== binding.client_ref) {
      throw new ConnectorRegistryError('CONNECTOR_CLIENT_MISMATCH', 'connector request client_ref does not match resolved binding');
    }

    return this.resolve(binding.binding_id, capability.capability_id);
  }
}

export function createInMemoryConnectorRegistry(initialBindings = []) {
  const registry = new InMemoryConnectorRegistry();
  for (const binding of initialBindings) registry.register(binding);
  return registry;
}
