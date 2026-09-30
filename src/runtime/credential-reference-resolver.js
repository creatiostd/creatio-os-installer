// P7-WU2 — Runtime-only Credential Reference Resolver
// ============================================================================
// Deterministic in-memory boundary used to prove credential scoping and secret
// redaction before any live provider authentication exists.

import {
  validateCredentialReference,
} from '../../platform-core/public/contracts/credential-reference.contract.js';

const REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const SEMANTIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const DISALLOWED_REF_SCHEMES = new Set(['file']);
const RESOLUTION_REQUEST_KEYS = new Set([
  'credential_ref',
  'client_ref',
  'connector_ref',
  'environment',
  'capability_id',
  'scopes',
]);
const SENSITIVE_FIELD_PATTERN = /(?:secret|password|passwd|token|bearer|api[_-]?key|private[_-]?key|access[_-]?key|credential[_-]?(?:material|value|secret))/i;

export class CredentialResolutionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CredentialResolutionError';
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

function resolutionError(code, message) {
  return new CredentialResolutionError(code, message);
}

function isSafeOpaqueRef(value) {
  if (typeof value !== 'string' || !REF_PATTERN.test(value)) return false;
  const scheme = value.slice(0, value.indexOf('://')).toLowerCase();
  return !DISALLOWED_REF_SCHEMES.has(scheme);
}

function validateResolutionRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw resolutionError('CREDENTIAL_RESOLUTION_REQUEST_INVALID', 'credential resolution request must be an object');
  }
  for (const key of Object.keys(request)) {
    if (SENSITIVE_FIELD_PATTERN.test(key) || !RESOLUTION_REQUEST_KEYS.has(key)) {
      throw resolutionError(
        'CREDENTIAL_RESOLUTION_REQUEST_INVALID',
        'credential resolution request contains unsupported or sensitive fields',
      );
    }
  }
  if (!isSafeOpaqueRef(request.credential_ref)) {
    throw resolutionError('CREDENTIAL_REFERENCE_REQUIRED', 'explicit credential_ref is required');
  }
  for (const field of ['client_ref', 'connector_ref']) {
    if (!isSafeOpaqueRef(request[field])) {
      throw resolutionError('CREDENTIAL_RESOLUTION_REQUEST_INVALID', `${field} must be an opaque reference`);
    }
  }
  for (const field of ['environment', 'capability_id']) {
    if (typeof request[field] !== 'string' || !SEMANTIC_ID_PATTERN.test(request[field])) {
      throw resolutionError('CREDENTIAL_RESOLUTION_REQUEST_INVALID', `${field} must be a semantic identifier`);
    }
  }
  if (!Array.isArray(request.scopes) || request.scopes.length === 0) {
    throw resolutionError('CREDENTIAL_RESOLUTION_REQUEST_INVALID', 'scopes must be a non-empty array');
  }
  if (new Set(request.scopes).size !== request.scopes.length
    || request.scopes.some((scope) => typeof scope !== 'string' || !SEMANTIC_ID_PATTERN.test(scope))) {
    throw resolutionError('CREDENTIAL_RESOLUTION_REQUEST_INVALID', 'scopes must contain unique semantic identifiers');
  }
}

function createLease(reference, material) {
  const publicLease = {
    credential_ref: reference.credential_ref,
    client_ref: reference.client_ref,
    connector_ref: reference.connector_ref,
    environment: reference.environment,
    capability_id: null,
    scopes: [],
    async use(callback) {
      if (typeof callback !== 'function') {
        throw resolutionError('CREDENTIAL_RUNTIME_CALLBACK_REQUIRED', 'runtime credential callback is required');
      }
      try {
        return await callback(clone(material));
      } catch {
        throw resolutionError(
          'CREDENTIAL_RUNTIME_FAILURE',
          'runtime credential callback failed; provider detail redacted',
        );
      }
    },
  };
  return publicLease;
}

export class InMemoryRuntimeCredentialResolver {
  #entries = new Map();

  register({ reference, material } = {}) {
    if (reference?.credential_ref && this.#entries.has(reference.credential_ref)) {
      throw resolutionError('CREDENTIAL_REFERENCE_DUPLICATE', 'credential reference is already registered');
    }
    const validation = validateCredentialReference(reference);
    if (!validation.ok) {
      throw resolutionError('CREDENTIAL_REFERENCE_INVALID', validation.reason);
    }
    if (material === null || material === undefined) {
      throw resolutionError('CREDENTIAL_MATERIAL_REQUIRED', 'runtime credential material is required');
    }
    this.#entries.set(reference.credential_ref, {
      reference: immutableCopy(reference),
      material: clone(material),
    });
    return immutableCopy(reference);
  }

  revoke(credentialRef) {
    const entry = this.#entries.get(credentialRef);
    if (!entry) {
      throw resolutionError('CREDENTIAL_REFERENCE_NOT_FOUND', 'credential reference not found');
    }
    entry.reference = immutableCopy({ ...entry.reference, state: 'revoked' });
    return immutableCopy(entry.reference);
  }

  resolve(request) {
    validateResolutionRequest(request);
    const entry = this.#entries.get(request.credential_ref);
    if (!entry) {
      throw resolutionError('CREDENTIAL_REFERENCE_NOT_FOUND', 'credential reference not found');
    }

    const { reference, material } = entry;
    if (reference.state === 'revoked') {
      throw resolutionError('CREDENTIAL_REFERENCE_REVOKED', 'credential reference is revoked');
    }
    if (reference.state !== 'active') {
      throw resolutionError('CREDENTIAL_REFERENCE_INVALID_STATE', 'credential reference is not active');
    }
    if (request.client_ref !== reference.client_ref) {
      throw resolutionError('CREDENTIAL_CLIENT_MISMATCH', 'credential reference does not belong to requested client');
    }
    if (request.connector_ref !== reference.connector_ref) {
      throw resolutionError('CREDENTIAL_CONNECTOR_MISMATCH', 'credential reference does not belong to requested connector');
    }
    if (request.environment !== reference.environment) {
      throw resolutionError('CREDENTIAL_ENVIRONMENT_MISMATCH', 'credential reference does not match requested environment');
    }
    if (!reference.capabilities.includes(request.capability_id)) {
      throw resolutionError('CREDENTIAL_CAPABILITY_MISMATCH', 'credential reference does not allow requested capability');
    }
    if (request.scopes.some((scope) => !reference.scopes.includes(scope))) {
      throw resolutionError('CREDENTIAL_SCOPE_MISMATCH', 'credential reference does not allow one or more requested scopes');
    }

    const lease = createLease(reference, material);
    lease.capability_id = request.capability_id;
    lease.scopes = [...request.scopes];
    return deepFreeze(lease);
  }

  snapshot() {
    return [...this.#entries.values()]
      .map(({ reference }) => immutableCopy(reference))
      .sort((a, b) => a.credential_ref.localeCompare(b.credential_ref));
  }
}
