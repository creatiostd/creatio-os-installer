// P7-WU2 — Platform Core / Public / Credential Reference Contract
// ============================================================================
// Public metadata for credentials. This contract intentionally contains only
// opaque semantic references and scope declarations; credential material is
// resolved solely inside the Runtime boundary.

import { validateConnectorProvenance } from './connector.contract.js';

export const CREDENTIAL_REFERENCE_STATES = Object.freeze([
  'active',
  'revoked',
  'invalid',
]);

const REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const SEMANTIC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const DISALLOWED_REF_SCHEMES = new Set(['file']);
const SECRET_FIELD_PATTERN = /(?:secret|password|passwd|token|bearer|api[_-]?key|private[_-]?key|access[_-]?key|credential[_-]?(?:material|value|secret))/i;
const SECRET_VALUE_PATTERNS = Object.freeze([
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}={0,2}\b/i,
  /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
]);

const CREDENTIAL_REFERENCE_KEYS = new Set([
  'credential_ref',
  'client_ref',
  'connector_ref',
  'environment',
  'capabilities',
  'scopes',
  'state',
  'provenance',
]);

const isPlainObject = (value) => (
  value !== null
  && typeof value === 'object'
  && !Array.isArray(value)
);

const fail = (reason) => ({ ok: false, reason });

function containsSecretMaterial(value) {
  if (typeof value === 'string') {
    return SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value));
  }
  if (Array.isArray(value)) return value.some(containsSecretMaterial);
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, nested]) => (
    SECRET_FIELD_PATTERN.test(key) || containsSecretMaterial(nested)
  ));
}

function isOpaqueRef(value) {
  if (typeof value !== 'string' || !REF_PATTERN.test(value) || containsSecretMaterial(value)) return false;
  const scheme = value.slice(0, value.indexOf('://')).toLowerCase();
  return !DISALLOWED_REF_SCHEMES.has(scheme);
}

function isSemanticId(value) {
  return typeof value === 'string'
    && SEMANTIC_ID_PATTERN.test(value)
    && !containsSecretMaterial(value);
}

function validateUniqueSemanticList(value, field) {
  if (!Array.isArray(value) || value.length === 0) {
    return fail(`credential reference.${field} must be a non-empty array`);
  }
  if (new Set(value).size !== value.length) {
    return fail(`credential reference.${field} must not contain duplicates`);
  }
  if (value.some((item) => !isSemanticId(item))) {
    return fail(`credential reference.${field} must contain safe semantic identifiers`);
  }
  return { ok: true };
}

export function validateCredentialReference(reference) {
  if (!isPlainObject(reference)) return fail('credential reference must be an object');
  for (const key of Object.keys(reference)) {
    if (SECRET_FIELD_PATTERN.test(key)) {
      return fail('credential reference must not contain credential material');
    }
    if (!CREDENTIAL_REFERENCE_KEYS.has(key)) {
      return fail(`credential reference contains unsupported field '${key}'`);
    }
  }
  if (containsSecretMaterial(reference)) {
    return fail('credential reference must not contain recognizable secret material');
  }
  for (const field of ['credential_ref', 'client_ref', 'connector_ref']) {
    if (!isOpaqueRef(reference[field])) {
      return fail(`credential reference.${field} must be a safe opaque reference`);
    }
  }
  if (!isSemanticId(reference.environment)) {
    return fail('credential reference.environment must be a safe semantic identifier');
  }
  const capabilities = validateUniqueSemanticList(reference.capabilities, 'capabilities');
  if (!capabilities.ok) return capabilities;
  const scopes = validateUniqueSemanticList(reference.scopes, 'scopes');
  if (!scopes.ok) return scopes;
  if (!CREDENTIAL_REFERENCE_STATES.includes(reference.state)) {
    return fail(`credential reference.state must be one of: ${CREDENTIAL_REFERENCE_STATES.join(', ')}`);
  }
  const provenance = validateConnectorProvenance(reference.provenance);
  if (!provenance.ok) return fail(`credential reference provenance invalid: ${provenance.reason}`);
  return { ok: true };
}

export function serializePublicCredentialReference(reference) {
  const validation = validateCredentialReference(reference);
  if (!validation.ok) {
    throw new Error(`cannot serialize public credential reference: ${validation.reason}`);
  }
  return JSON.stringify(reference);
}
