import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateCredentialReferenceDescriptor,
  validateCredentialReferenceUse,
} from '../../platform-core/public/contracts/credential-reference.contract.js';
import {
  CREDENTIAL_REFERENCE_ERROR_CODES,
  CredentialReferenceBoundary,
  createCredentialReferenceBoundary,
} from '../../src/connectors/credential-reference-boundary.js';

const reference = Object.freeze({
  credential_ref: 'credref://client-a/provider-primary',
  client_id: 'client-a',
  connector_id: 'provider.primary',
  environment: 'production',
  allowed_capabilities: ['model.execute'],
});

function use(overrides = {}) {
  return {
    credential_ref: reference.credential_ref,
    client_id: reference.client_id,
    connector_id: reference.connector_id,
    environment: reference.environment,
    capability_id: 'model.execute',
    ...overrides,
  };
}

test('P7-P3 credential contract contains only opaque reference and scope metadata', () => {
  assert.deepEqual(validateCredentialReferenceDescriptor(reference), { ok: true });
  assert.deepEqual(validateCredentialReferenceUse(use()), { ok: true });

  const boundary = createCredentialReferenceBoundary([reference]);
  assert.deepEqual(boundary.resolveReference(use()), {
    credential_ref: reference.credential_ref,
    client_id: 'client-a',
    connector_id: 'provider.primary',
    environment: 'production',
    capability_id: 'model.execute',
  });
});

test('P7-P3 wrong client fails closed', () => {
  const boundary = createCredentialReferenceBoundary([reference]);
  assert.throws(
    () => boundary.resolveReference(use({ client_id: 'client-b' })),
    (error) => error.code === CREDENTIAL_REFERENCE_ERROR_CODES.CLIENT_MISMATCH,
  );
});

test('P7-P3 wrong environment fails closed', () => {
  const boundary = createCredentialReferenceBoundary([reference]);
  assert.throws(
    () => boundary.resolveReference(use({ environment: 'staging' })),
    (error) => error.code === CREDENTIAL_REFERENCE_ERROR_CODES.ENVIRONMENT_MISMATCH,
  );
});

test('P7-P3 wrong capability fails closed', () => {
  const boundary = createCredentialReferenceBoundary([reference]);
  assert.throws(
    () => boundary.resolveReference(use({ capability_id: 'documents.write' })),
    (error) => error.code === CREDENTIAL_REFERENCE_ERROR_CODES.CAPABILITY_MISMATCH,
  );
});

test('P7-P3 wrong connector fails closed', () => {
  const boundary = createCredentialReferenceBoundary([reference]);
  assert.throws(
    () => boundary.resolveReference(use({ connector_id: 'provider.secondary' })),
    (error) => error.code === CREDENTIAL_REFERENCE_ERROR_CODES.CONNECTOR_MISMATCH,
  );
});

test('P7-P3 sensitive-bearing unsupported input is rejected without echoing its value', () => {
  const boundary = new CredentialReferenceBoundary();
  const sensitiveField = ['api', 'key'].join('_');
  const sensitiveValue = ['should', 'never', 'escape'].join('-');
  const invalid = { ...reference, [sensitiveField]: sensitiveValue };

  assert.throws(
    () => boundary.register(invalid),
    (error) => {
      const rendered = `${error.message}\n${JSON.stringify(error)}`;
      return error.code === CREDENTIAL_REFERENCE_ERROR_CODES.INVALID
        && !rendered.includes(sensitiveValue);
    },
  );
  assert.equal(boundary.lookup(reference.credential_ref), null);
});

test('P7-P3 rejects recognizable secret material embedded in opaque references or scope metadata', () => {
  const sensitiveValue = ['sk', 'proj', 'abcdefghijklmnopqrstuvwx'].join('-');
  const contaminatedReference = {
    ...reference,
    credential_ref: `credref://${sensitiveValue}`,
  };
  const contaminatedCapability = {
    ...reference,
    allowed_capabilities: [`model.execute.${sensitiveValue}`],
  };

  assert.equal(validateCredentialReferenceDescriptor(contaminatedReference).ok, false);
  assert.equal(validateCredentialReferenceDescriptor(contaminatedCapability).ok, false);
  assert.equal(validateCredentialReferenceUse({
    ...use(),
    credential_ref: contaminatedReference.credential_ref,
  }).ok, false);

  const boundary = new CredentialReferenceBoundary();
  assert.throws(
    () => boundary.register(contaminatedReference),
    (error) => {
      const rendered = `${error.message}\n${JSON.stringify(error)}`;
      return error.code === CREDENTIAL_REFERENCE_ERROR_CODES.INVALID
        && !rendered.includes(sensitiveValue);
    },
  );
});

test('P7-P3 duplicate reference is rejected without overwriting scope', () => {
  const boundary = new CredentialReferenceBoundary([reference]);
  assert.throws(
    () => boundary.register({ ...reference, client_id: 'client-b' }),
    (error) => error.code === CREDENTIAL_REFERENCE_ERROR_CODES.DUPLICATE,
  );
  assert.equal(boundary.lookup(reference.credential_ref).client_id, 'client-a');
});
