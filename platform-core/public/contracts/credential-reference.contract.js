// Phase 7 — Tool and Connector Plane / Credential Reference Contract
// ============================================================================
// Public shapes contain references and scope metadata only. Credential
// material is deliberately absent from this contract and remains owned by the
// host/provider credential store.

import { isOpaqueRef } from '../types/approval-gate.js';

export const CREDENTIAL_REFERENCE_CONTRACT = Object.freeze({
  id: 'credential-reference.contract',
  version: 'p7-v1',
});

const REFERENCE_FIELDS = new Set([
  'credential_ref',
  'client_id',
  'connector_id',
  'environment',
  'allowed_capabilities',
]);

const USE_FIELDS = new Set([
  'credential_ref',
  'client_id',
  'connector_id',
  'environment',
  'capability_id',
]);

const CREDENTIAL_REF_PATTERN = /^credref:\/\/[A-Za-z0-9._~:/-]+$/;
const SECRET_VALUE_PATTERNS = Object.freeze([
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}={0,2}\b/i,
  /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
]);

function fail(reason) {
  return { ok: false, reason };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyFields(value, allowed) {
  return Object.keys(value).every((key) => allowed.has(key));
}

function containsRecognizableSecret(value) {
  return typeof value === 'string'
    && SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value));
}

export function isCredentialReference(value) {
  return typeof value === 'string'
    && CREDENTIAL_REF_PATTERN.test(value)
    && !containsRecognizableSecret(value);
}

export function validateCredentialReferenceDescriptor(descriptor) {
  if (!isPlainObject(descriptor)) return fail('credential reference descriptor must be an object');
  if (!hasOnlyFields(descriptor, REFERENCE_FIELDS)) {
    return fail('credential reference descriptor contains unsupported metadata');
  }
  if (!isCredentialReference(descriptor.credential_ref)) {
    return fail('credential_ref must be an opaque credref:// reference');
  }
  for (const field of ['client_id', 'connector_id', 'environment']) {
    if (!isOpaqueRef(descriptor[field]) || containsRecognizableSecret(descriptor[field])) {
      return fail(`${field} must be safe non-secret scope metadata`);
    }
  }
  if (!Array.isArray(descriptor.allowed_capabilities) || descriptor.allowed_capabilities.length === 0) {
    return fail('allowed_capabilities must be a non-empty array');
  }
  const uniqueCapabilities = new Set(descriptor.allowed_capabilities);
  if (uniqueCapabilities.size !== descriptor.allowed_capabilities.length) {
    return fail('allowed_capabilities must not contain duplicates');
  }
  for (const capability of descriptor.allowed_capabilities) {
    if (!isOpaqueRef(capability) || containsRecognizableSecret(capability)) {
      return fail('allowed_capabilities must contain safe non-secret strings');
    }
  }
  return { ok: true };
}

export function validateCredentialReferenceUse(request) {
  if (!isPlainObject(request)) return fail('credential reference use must be an object');
  if (!hasOnlyFields(request, USE_FIELDS)) {
    return fail('credential reference use contains unsupported metadata');
  }
  if (!isCredentialReference(request.credential_ref)) {
    return fail('credential_ref must be an opaque credref:// reference');
  }
  for (const field of ['client_id', 'connector_id', 'environment', 'capability_id']) {
    if (!isOpaqueRef(request[field]) || containsRecognizableSecret(request[field])) {
      return fail(`${field} must be safe non-secret scope metadata`);
    }
  }
  return { ok: true };
}
