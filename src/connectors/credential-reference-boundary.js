// Phase 7 — Tool and Connector Plane / Credential Reference Boundary
// ============================================================================
// This boundary validates whether an opaque reference may be used for a
// specific client, connector, environment, and capability. It never stores,
// returns, logs, or serializes credential material.

import {
  validateCredentialReferenceDescriptor,
  validateCredentialReferenceUse,
} from '../../platform-core/public/contracts/credential-reference.contract.js';

export const CREDENTIAL_REFERENCE_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_CREDENTIAL_REFERENCE_INVALID',
  DUPLICATE: 'CREATIO_CREDENTIAL_REFERENCE_DUPLICATE',
  NOT_FOUND: 'CREATIO_CREDENTIAL_REFERENCE_NOT_FOUND',
  CLIENT_MISMATCH: 'CREATIO_CREDENTIAL_REFERENCE_CLIENT_MISMATCH',
  CONNECTOR_MISMATCH: 'CREATIO_CREDENTIAL_REFERENCE_CONNECTOR_MISMATCH',
  ENVIRONMENT_MISMATCH: 'CREATIO_CREDENTIAL_REFERENCE_ENVIRONMENT_MISMATCH',
  CAPABILITY_MISMATCH: 'CREATIO_CREDENTIAL_REFERENCE_CAPABILITY_MISMATCH',
});

function boundaryError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function canonicalDescriptor(descriptor) {
  return Object.freeze({
    credential_ref: descriptor.credential_ref,
    client_id: descriptor.client_id,
    connector_id: descriptor.connector_id,
    environment: descriptor.environment,
    allowed_capabilities: Object.freeze([...descriptor.allowed_capabilities]),
  });
}

export class CredentialReferenceBoundary {
  constructor(initialReferences = []) {
    this._byReference = new Map();
    for (const descriptor of initialReferences) this.register(descriptor);
  }

  register(descriptor) {
    const validation = validateCredentialReferenceDescriptor(descriptor);
    if (!validation.ok) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.INVALID,
        `CredentialReferenceBoundary.register: ${validation.reason}`,
      );
    }
    if (this._byReference.has(descriptor.credential_ref)) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.DUPLICATE,
        'CredentialReferenceBoundary.register: credential reference already exists',
      );
    }
    const stored = canonicalDescriptor(descriptor);
    this._byReference.set(stored.credential_ref, stored);
    return stored;
  }

  lookup(credentialRef) {
    return this._byReference.get(credentialRef) ?? null;
  }

  resolveReference(request) {
    const validation = validateCredentialReferenceUse(request);
    if (!validation.ok) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.INVALID,
        `CredentialReferenceBoundary.resolveReference: ${validation.reason}`,
      );
    }

    const descriptor = this._byReference.get(request.credential_ref);
    if (!descriptor) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.NOT_FOUND,
        'CredentialReferenceBoundary.resolveReference: credential reference not found',
      );
    }
    if (descriptor.client_id !== request.client_id) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.CLIENT_MISMATCH,
        'CredentialReferenceBoundary.resolveReference: client scope mismatch',
      );
    }
    if (descriptor.connector_id !== request.connector_id) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.CONNECTOR_MISMATCH,
        'CredentialReferenceBoundary.resolveReference: connector scope mismatch',
      );
    }
    if (descriptor.environment !== request.environment) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.ENVIRONMENT_MISMATCH,
        'CredentialReferenceBoundary.resolveReference: environment scope mismatch',
      );
    }
    if (!descriptor.allowed_capabilities.includes(request.capability_id)) {
      throw boundaryError(
        CREDENTIAL_REFERENCE_ERROR_CODES.CAPABILITY_MISMATCH,
        'CredentialReferenceBoundary.resolveReference: capability scope mismatch',
      );
    }

    return Object.freeze({
      credential_ref: descriptor.credential_ref,
      client_id: descriptor.client_id,
      connector_id: descriptor.connector_id,
      environment: descriptor.environment,
      capability_id: request.capability_id,
    });
  }
}

export function createCredentialReferenceBoundary(initialReferences = []) {
  return new CredentialReferenceBoundary(initialReferences);
}
