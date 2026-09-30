import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';

import {
  validateConnectorRequest,
} from '../../platform-core/public/contracts/connector.contract.js';
import {
  CREDENTIAL_REFERENCE_STATES,
  serializePublicCredentialReference,
  validateCredentialReference,
} from '../../platform-core/public/contracts/credential-reference.contract.js';
import {
  CredentialResolutionError,
  InMemoryRuntimeCredentialResolver,
} from '../../src/runtime/credential-reference-resolver.js';

const provenance = Object.freeze({
  observed_at: '2026-09-25T12:00:00.000Z',
  observer_ref: 'agent://codex',
  evidence_ref: 'evidence://p7-wu2/credential-boundary',
  correlation_ref: 'correlation://p7-wu2',
});

const credentialReference = Object.freeze({
  credential_ref: 'credential://client-alpha/analytics-primary',
  client_ref: 'client://alpha',
  connector_ref: 'connector://analytics-primary',
  environment: 'production',
  capabilities: ['analytics.measure.read'],
  scopes: ['metrics.read', 'reports.read'],
  state: 'active',
  provenance,
});

const connectorRequest = Object.freeze({
  request_id: 'request://read-credential-001',
  binding_ref: 'binding://client-alpha/analytics-primary',
  connector_ref: credentialReference.connector_ref,
  client_ref: credentialReference.client_ref,
  capability_id: 'analytics.measure.read',
  credential_ref: credentialReference.credential_ref,
  payload_ref: 'payload://read-credential-001',
  authorization_ref: null,
  idempotency_key: 'idempotency://read-credential-001',
  provenance,
});

const resolutionRequest = Object.freeze({
  credential_ref: credentialReference.credential_ref,
  client_ref: credentialReference.client_ref,
  connector_ref: credentialReference.connector_ref,
  environment: credentialReference.environment,
  capability_id: 'analytics.measure.read',
  scopes: ['metrics.read'],
});

function createRuntimeMaterial() {
  return {
    api_key: ['runtime', 'credential', 'alpha', '001'].join('-'),
    account: 'acct-alpha-runtime',
  };
}

function registeredResolver(reference = credentialReference) {
  const resolver = new InMemoryRuntimeCredentialResolver();
  resolver.register({ reference, material: createRuntimeMaterial() });
  return resolver;
}

test('P7-WU2 credential reference states are closed and public records contain metadata only', () => {
  assert.deepEqual(CREDENTIAL_REFERENCE_STATES, ['active', 'revoked', 'invalid']);
  assert.deepEqual(validateCredentialReference(credentialReference), { ok: true });

  const serialized = serializePublicCredentialReference(credentialReference);
  assert.equal(serialized.includes('runtime-credential'), false);
  assert.equal(serialized.includes('api_key'), false);
  assert.equal(serialized.includes('credential_material'), false);
});

test('P7-WU2 public credential records reject secret material, physical locators and duplicate scope declarations', () => {
  for (const candidate of [
    { ...credentialReference, token: 'forbidden' },
    { ...credentialReference, credential_material: { value: 'forbidden' } },
    { ...credentialReference, credential_ref: 'file:///tmp/client-alpha.key' },
    { ...credentialReference, scopes: ['metrics.read', 'metrics.read'] },
    { ...credentialReference, capabilities: ['analytics.measure.read', 'analytics.measure.read'] },
  ]) {
    assert.equal(validateCredentialReference(candidate).ok, false);
    assert.throws(() => serializePublicCredentialReference(candidate));
  }
});

test('P7-WU2 ConnectorRequest may carry only an opaque credential reference', () => {
  assert.deepEqual(validateConnectorRequest(connectorRequest), { ok: true });
  assert.equal(
    validateConnectorRequest({ ...connectorRequest, credential_ref: 'file:///tmp/client-alpha.key' }).ok,
    false,
  );
  assert.equal(
    validateConnectorRequest({ ...connectorRequest, credential_material: createRuntimeMaterial() }).ok,
    false,
  );
});

test('P7-WU2 resolves an exact runtime credential without exposing material in lease, logs or snapshots', async () => {
  const material = createRuntimeMaterial();
  const resolver = new InMemoryRuntimeCredentialResolver();
  resolver.register({ reference: credentialReference, material });

  const lease = resolver.resolve(resolutionRequest);
  assert.equal(lease.credential_ref, credentialReference.credential_ref);
  assert.equal('material' in lease, false);
  assert.equal('credential_material' in lease, false);
  assert.equal('secret' in lease, false);

  const observed = await lease.use((runtimeMaterial) => ({
    account: runtimeMaterial.account,
    matches: runtimeMaterial.api_key === material.api_key,
  }));
  assert.deepEqual(observed, { account: 'acct-alpha-runtime', matches: true });

  for (const publicSurface of [
    JSON.stringify(lease),
    inspect(lease),
    JSON.stringify(resolver.snapshot()),
    inspect(resolver.snapshot()),
  ]) {
    assert.equal(publicSurface.includes(material.api_key), false);
    assert.equal(publicSurface.includes('api_key'), false);
  }
});

test('P7-WU2 fails closed on wrong client, connector, environment, capability and scope', () => {
  const resolver = registeredResolver();
  const cases = [
    [{ ...resolutionRequest, client_ref: 'client://beta' }, 'CREDENTIAL_CLIENT_MISMATCH'],
    [{ ...resolutionRequest, connector_ref: 'connector://analytics-secondary' }, 'CREDENTIAL_CONNECTOR_MISMATCH'],
    [{ ...resolutionRequest, environment: 'staging' }, 'CREDENTIAL_ENVIRONMENT_MISMATCH'],
    [{ ...resolutionRequest, capability_id: 'analytics.measure.write' }, 'CREDENTIAL_CAPABILITY_MISMATCH'],
    [{ ...resolutionRequest, scopes: ['admin.write'] }, 'CREDENTIAL_SCOPE_MISMATCH'],
  ];

  for (const [request, code] of cases) {
    assert.throws(
      () => resolver.resolve(request),
      (error) => error instanceof CredentialResolutionError && error.code === code,
    );
  }
});

test('P7-WU2 runtime resolution rejects physical locators and material-bearing request fields', () => {
  const resolver = registeredResolver();
  for (const request of [
    { ...resolutionRequest, credential_ref: 'file:///tmp/client-alpha.key' },
    { ...resolutionRequest, client_ref: 'file:///tmp/client-alpha' },
    { ...resolutionRequest, connector_ref: 'file:///tmp/connector' },
    { ...resolutionRequest, credential_material: createRuntimeMaterial() },
    { ...resolutionRequest, api_key: 'forbidden-runtime-input' },
  ]) {
    assert.throws(
      () => resolver.resolve(request),
      (error) => error instanceof CredentialResolutionError
        && ['CREDENTIAL_REFERENCE_REQUIRED', 'CREDENTIAL_RESOLUTION_REQUEST_INVALID'].includes(error.code),
    );
  }
});

test('P7-WU2 missing, revoked and invalid references fail closed with no fallback or inference', () => {
  const resolver = registeredResolver();

  assert.throws(
    () => resolver.resolve({ ...resolutionRequest, credential_ref: 'credential://client-alpha/missing' }),
    (error) => error.code === 'CREDENTIAL_REFERENCE_NOT_FOUND',
  );
  assert.throws(
    () => resolver.resolve({ ...resolutionRequest, credential_ref: null }),
    (error) => error.code === 'CREDENTIAL_REFERENCE_REQUIRED',
  );
  assert.equal(typeof resolver.resolveByCapability, 'undefined');
  assert.equal(typeof resolver.resolveByConnector, 'undefined');

  resolver.revoke(credentialReference.credential_ref);
  assert.throws(
    () => resolver.resolve(resolutionRequest),
    (error) => error.code === 'CREDENTIAL_REFERENCE_REVOKED',
  );

  const invalidReference = {
    ...credentialReference,
    credential_ref: 'credential://client-alpha/analytics-invalid',
    state: 'invalid',
  };
  const invalidResolver = registeredResolver(invalidReference);
  assert.throws(
    () => invalidResolver.resolve({
      ...resolutionRequest,
      credential_ref: invalidReference.credential_ref,
    }),
    (error) => error.code === 'CREDENTIAL_REFERENCE_INVALID_STATE',
  );
});

test('P7-WU2 duplicate credential references fail closed instead of creating precedence', () => {
  const resolver = registeredResolver();
  assert.throws(
    () => resolver.register({
      reference: { ...credentialReference, client_ref: 'client://beta' },
      material: createRuntimeMaterial(),
    }),
    (error) => error.code === 'CREDENTIAL_REFERENCE_DUPLICATE',
  );
});

test('P7-WU2 redacts runtime secret material from public callback failures', async () => {
  const material = createRuntimeMaterial();
  const resolver = new InMemoryRuntimeCredentialResolver();
  resolver.register({ reference: credentialReference, material });
  const lease = resolver.resolve(resolutionRequest);

  await assert.rejects(
    lease.use(async (runtimeMaterial) => {
      throw new Error(`provider rejected runtime credential ${runtimeMaterial.api_key}`);
    }),
    (error) => {
      assert.equal(error instanceof CredentialResolutionError, true);
      assert.equal(error.code, 'CREDENTIAL_RUNTIME_FAILURE');
      assert.equal(error.message.includes(material.api_key), false);
      assert.equal(error.stack.includes(material.api_key), false);
      assert.equal(JSON.stringify(error).includes(material.api_key), false);
      assert.match(error.message, /redacted/i);
      return true;
    },
  );
});
