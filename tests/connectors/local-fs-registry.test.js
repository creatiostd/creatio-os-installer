import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createConnectorRegistry, CONNECTOR_REGISTRY_ERROR_CODES } from '../../src/connectors/connector-registry.js';

const OBSERVED_AT = '2026-09-29T12:00:00.000Z';

function provenance(suffix) {
  return {
    observed_at: OBSERVED_AT,
    observer_ref: `operator://p10/${suffix}`,
    evidence_ref: `evidence://p10/${suffix}`,
    correlation_ref: `correlation://p10/${suffix}`,
  };
}

function pilotBinding(overrides = {}) {
  return {
    binding_id: 'binding-local-fs-pilot-client',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    capability_ids: ['fs.read', 'fs.stat', 'fs.list'],
    provenance: provenance('pilot-binding'),
    ...overrides,
  };
}

function localFsCredentialDescriptor(overrides = {}) {
  return {
    credential_ref: 'credref://pilot-client/local-fs-root',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    environment: 'pilot',
    allowed_capabilities: ['fs.read', 'fs.stat', 'fs.list'],
    ...overrides,
  };
}

function localFsCredentialUse(overrides = {}) {
  return {
    credential_ref: 'credref://pilot-client/local-fs-root',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    environment: 'pilot',
    capability_id: 'fs.read',
    ...overrides,
  };
}

function localFsHealth(overrides = {}) {
  return {
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    root_ref: 'credref://pilot-client/local-fs-root',
    capability_id: 'fs.read',
    state: 'available',
    observed_at: '2026-09-29T12:00:00.000Z',
    evidence_ref: 'evidence://p10/local-fs-health/read',
    ...overrides,
  };
}

function localFsHealthRequest(overrides = {}) {
  return {
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    root_ref: 'credref://pilot-client/local-fs-root',
    capability_id: 'fs.read',
    ...overrides,
  };
}

test('P10 local-fs registers one Phase 7 connector with only read-only capabilities', async () => {
  const { LOCAL_FS_CONNECTOR_MANIFEST, registerLocalFsConnector } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();

  const registered = registerLocalFsConnector(registry);

  assert.equal(registered.connector_id, 'local-fs');
  assert.equal(registered.connector_version, '0.1.0');
  assert.equal(registered.maturity, 'structurally-ready');
  assert.deepEqual(registered.capabilities.map((entry) => entry.capability_id), ['fs.read', 'fs.stat', 'fs.list']);
  assert.ok(registered.capabilities.every((entry) => entry.side_effect_class === 'read-only'));
  assert.ok(registered.capabilities.every((entry) => entry.authorization_required === false));
  assert.deepEqual(registry.listConnectors(), ['local-fs']);
  assert.deepEqual(registered, LOCAL_FS_CONNECTOR_MANIFEST);
});

test('P10 local-fs binding cannot broaden the declared capability set', async () => {
  const { registerLocalFsConnector } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();
  registerLocalFsConnector(registry);

  assert.throws(
    () => registry.registerBinding({
      binding_id: 'binding-local-fs-invalid',
      client_id: 'pilot-client',
      connector_id: 'local-fs',
      environment: 'pilot',
      capability_ids: ['fs.write'],
      provenance: provenance('invalid-binding'),
    }),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CAPABILITY_MISMATCH,
  );
});

test('P10 local-fs rejects malformed connector version and manifest', async () => {
  const { LOCAL_FS_CONNECTOR_MANIFEST } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();

  assert.throws(
    () => registry.registerConnector({ ...LOCAL_FS_CONNECTOR_MANIFEST, connector_version: '' }),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.MANIFEST_INVALID,
  );
  assert.throws(
    () => registry.registerConnector({ ...LOCAL_FS_CONNECTOR_MANIFEST, capabilities: [] }),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.MANIFEST_INVALID,
  );
});

test('P10-V06 registers an explicit immutable pilot binding pinned to client, environment, version, and exact capabilities', async () => {
  const {
    registerLocalFsConnector,
    registerLocalFsPilotBinding,
  } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();
  registerLocalFsConnector(registry);

  const registered = registerLocalFsPilotBinding(registry, pilotBinding());

  assert.deepEqual(registered, pilotBinding());
  assert.equal(Object.isFrozen(registered), true);
  assert.equal(Object.isFrozen(registered.capability_ids), true);
  assert.deepEqual(registry.lookupBinding(registered.binding_id), {
    binding_id: registered.binding_id,
    client_id: registered.client_id,
    connector_id: registered.connector_id,
    environment: registered.environment,
    capability_ids: registered.capability_ids,
    provenance: registered.provenance,
  });
  assert.equal(
    registry.inspectCapability(registered.binding_id, 'fs.read').connector_version,
    registered.connector_version,
  );
});

test('P10-V06 rejects wrong environment and connector version before binding registration', async () => {
  const {
    LOCAL_FS_BINDING_ERROR_CODES,
    registerLocalFsConnector,
    registerLocalFsPilotBinding,
  } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();
  registerLocalFsConnector(registry);

  assert.throws(
    () => registerLocalFsPilotBinding(registry, pilotBinding({ environment: 'production' })),
    (error) => error.code === LOCAL_FS_BINDING_ERROR_CODES.SCOPE_MISMATCH,
  );
  assert.throws(
    () => registerLocalFsPilotBinding(registry, pilotBinding({ connector_version: '0.2.0' })),
    (error) => error.code === LOCAL_FS_BINDING_ERROR_CODES.VERSION_MISMATCH,
  );
  assert.deepEqual(registry.listBindings(), []);
});

test('P10-V06 rejects any capability subset, expansion, or duplicate', async () => {
  const {
    LOCAL_FS_BINDING_ERROR_CODES,
    registerLocalFsConnector,
    registerLocalFsPilotBinding,
  } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();
  registerLocalFsConnector(registry);

  for (const capability_ids of [
    ['fs.read', 'fs.stat'],
    ['fs.read', 'fs.stat', 'fs.list', 'fs.write'],
    ['fs.read', 'fs.stat', 'fs.list', 'fs.list'],
  ]) {
    assert.throws(
      () => registerLocalFsPilotBinding(registry, pilotBinding({ capability_ids })),
      (error) => error.code === LOCAL_FS_BINDING_ERROR_CODES.CAPABILITY_MISMATCH,
    );
  }
  assert.deepEqual(registry.listBindings(), []);
});

test('P10-V06 registered binding fails closed for a wrong client request', async () => {
  const {
    registerLocalFsConnector,
    registerLocalFsPilotBinding,
  } = await import('../../src/connectors/local-fs.js');
  const registry = createConnectorRegistry();
  registerLocalFsConnector(registry);
  const registered = registerLocalFsPilotBinding(registry, pilotBinding());

  assert.throws(
    () => registry.resolveRequest({
      request_id: 'request-local-fs-wrong-client',
      binding_id: registered.binding_id,
      client_id: 'another-client',
      connector_id: registered.connector_id,
      capability_id: 'fs.read',
      payload_ref: 'payload://p10/local-fs/wrong-client',
      authorization_ref: 'authorization://p10/local-fs/read',
      policy_ref: 'policy://p10/local-fs/read-only',
      provenance: provenance('wrong-client-request'),
    }),
    (error) => error.code === CONNECTOR_REGISTRY_ERROR_CODES.CLIENT_MISMATCH,
  );
});

test('P10-V07 keeps the authorized root internal while exposing only opaque credential scope', async () => {
  const { createLocalFsCredentialStore } = await import('../../src/connectors/local-fs.js');
  const store = createLocalFsCredentialStore();
  const authorizedRoot = '/srv/creatio/pilot-client';

  const registered = store.register({
    descriptor: localFsCredentialDescriptor(),
    authorized_root: authorizedRoot,
  });
  const resolved = store.resolveReference(localFsCredentialUse());

  assert.deepEqual(registered, localFsCredentialDescriptor());
  assert.deepEqual(resolved, {
    credential_ref: 'credref://pilot-client/local-fs-root',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    environment: 'pilot',
    capability_id: 'fs.read',
  });
  assert.equal(JSON.stringify(registered).includes(authorizedRoot), false);
  assert.equal(JSON.stringify(resolved).includes(authorizedRoot), false);
  assert.equal(JSON.stringify(store).includes(authorizedRoot), false);
});

test('P10-V07 resolves the authorized root only to the internal consumer and returns reference-only evidence', async () => {
  const { createLocalFsCredentialStore } = await import('../../src/connectors/local-fs.js');
  const store = createLocalFsCredentialStore();
  const authorizedRoot = '/srv/creatio/pilot-client';
  store.register({
    descriptor: localFsCredentialDescriptor(),
    authorized_root: authorizedRoot,
  });

  let observedRoot = null;
  const resolved = store.withAuthorizedRoot(localFsCredentialUse(), (root) => {
    observedRoot = root;
    return root;
  });

  assert.equal(observedRoot, authorizedRoot);
  assert.deepEqual(resolved, {
    credential_ref: 'credref://pilot-client/local-fs-root',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    environment: 'pilot',
    capability_id: 'fs.read',
  });
  assert.equal(JSON.stringify(resolved).includes(authorizedRoot), false);
});

test('P10-V07 revoked credential references fail closed and cannot reach the authorized root', async () => {
  const {
    LOCAL_FS_CREDENTIAL_ERROR_CODES,
    createLocalFsCredentialStore,
  } = await import('../../src/connectors/local-fs.js');
  const store = createLocalFsCredentialStore();
  const authorizedRoot = '/srv/creatio/pilot-client';
  const descriptor = localFsCredentialDescriptor();
  store.register({ descriptor, authorized_root: authorizedRoot });

  assert.deepEqual(store.revoke(descriptor.credential_ref), {
    credential_ref: descriptor.credential_ref,
  });

  let consumerCalled = false;
  assert.throws(
    () => store.withAuthorizedRoot(localFsCredentialUse(), () => {
      consumerCalled = true;
    }),
    (error) => {
      const rendered = `${error.message}\n${JSON.stringify(error)}`;
      return error.code === LOCAL_FS_CREDENTIAL_ERROR_CODES.REVOKED
        && !rendered.includes(authorizedRoot);
    },
  );
  assert.equal(consumerCalled, false);
});

test('P10-V07 rejects credential scope or capability broadening before storing an authorized root', async () => {
  const {
    LOCAL_FS_CREDENTIAL_ERROR_CODES,
    createLocalFsCredentialStore,
  } = await import('../../src/connectors/local-fs.js');
  const authorizedRoot = '/srv/creatio/pilot-client';

  for (const descriptor of [
    localFsCredentialDescriptor({ connector_id: 'documents-primary' }),
    localFsCredentialDescriptor({ environment: 'production' }),
  ]) {
    const store = createLocalFsCredentialStore();
    assert.throws(
      () => store.register({ descriptor, authorized_root: authorizedRoot }),
      (error) => error.code === LOCAL_FS_CREDENTIAL_ERROR_CODES.SCOPE_MISMATCH,
    );
  }

  const store = createLocalFsCredentialStore();
  assert.throws(
    () => store.register({
      descriptor: localFsCredentialDescriptor({
        allowed_capabilities: ['fs.read', 'fs.stat', 'fs.list', 'fs.write'],
      }),
      authorized_root: authorizedRoot,
    }),
    (error) => error.code === LOCAL_FS_CREDENTIAL_ERROR_CODES.CAPABILITY_MISMATCH,
  );
});

test('P10-V08 accepts only fresh health bound to client, environment, root ref, version, and capability', async () => {
  const { createLocalFsHealthStore } = await import('../../src/connectors/local-fs.js');
  const store = createLocalFsHealthStore({ max_age_ms: 60_000 });

  const recorded = store.record(localFsHealth());
  const resolved = store.requireFresh(localFsHealthRequest(), {
    now: '2026-09-29T12:00:30.000Z',
  });

  assert.deepEqual(resolved, recorded);
  assert.equal(Object.isFrozen(recorded), true);
  assert.equal(recorded.root_ref, 'credref://pilot-client/local-fs-root');
  assert.equal(JSON.stringify(recorded).includes('/srv/creatio/pilot-client'), false);
});

test('P10-V08 rejects stale health evidence', async () => {
  const {
    LOCAL_FS_HEALTH_ERROR_CODES,
    createLocalFsHealthStore,
  } = await import('../../src/connectors/local-fs.js');
  const store = createLocalFsHealthStore({ max_age_ms: 60_000 });
  store.record(localFsHealth());

  assert.throws(
    () => store.requireFresh(localFsHealthRequest(), {
      now: '2026-09-29T12:01:00.001Z',
    }),
    (error) => error.code === LOCAL_FS_HEALTH_ERROR_CODES.STALE,
  );
});

test('P10-V08 rejects client, environment, root-ref, version, and capability mismatches', async () => {
  const {
    LOCAL_FS_HEALTH_ERROR_CODES,
    createLocalFsHealthStore,
  } = await import('../../src/connectors/local-fs.js');
  const store = createLocalFsHealthStore({ max_age_ms: 60_000 });
  store.record(localFsHealth());

  const cases = [
    [localFsHealthRequest({ client_id: 'other-client' }), LOCAL_FS_HEALTH_ERROR_CODES.SCOPE_MISMATCH],
    [localFsHealthRequest({ environment: 'production' }), LOCAL_FS_HEALTH_ERROR_CODES.SCOPE_MISMATCH],
    [localFsHealthRequest({ root_ref: 'credref://pilot-client/other-root' }), LOCAL_FS_HEALTH_ERROR_CODES.ROOT_REF_MISMATCH],
    [localFsHealthRequest({ connector_version: '0.2.0' }), LOCAL_FS_HEALTH_ERROR_CODES.VERSION_MISMATCH],
    [localFsHealthRequest({ capability_id: 'fs.stat' }), LOCAL_FS_HEALTH_ERROR_CODES.CAPABILITY_MISMATCH],
  ];

  for (const [request, expectedCode] of cases) {
    assert.throws(
      () => store.requireFresh(request, { now: '2026-09-29T12:00:30.000Z' }),
      (error) => error.code === expectedCode,
    );
  }
});

test('P10-V08 fails closed for missing or unavailable health without exposing physical roots or credential material', async () => {
  const {
    LOCAL_FS_HEALTH_ERROR_CODES,
    createLocalFsHealthStore,
  } = await import('../../src/connectors/local-fs.js');
  const missing = createLocalFsHealthStore({ max_age_ms: 60_000 });

  assert.throws(
    () => missing.requireFresh(localFsHealthRequest(), { now: '2026-09-29T12:00:30.000Z' }),
    (error) => error.code === LOCAL_FS_HEALTH_ERROR_CODES.UNVERIFIED,
  );

  const unavailable = createLocalFsHealthStore({ max_age_ms: 60_000 });
  unavailable.record(localFsHealth({ state: 'unavailable' }));
  assert.throws(
    () => unavailable.requireFresh(localFsHealthRequest(), { now: '2026-09-29T12:00:30.000Z' }),
    (error) => {
      const rendered = `${error.message}\n${JSON.stringify(error)}`;
      return error.code === LOCAL_FS_HEALTH_ERROR_CODES.UNAVAILABLE
        && !rendered.includes('/srv/creatio/pilot-client')
        && !rendered.includes('credential material');
    },
  );
});

test('P10-V09 contains fs.read, fs.stat, and fs.list targets inside the authorized root before consumer access', async () => {
  const { createLocalFsCredentialStore } = await import('../../src/connectors/local-fs.js');
  const root = await mkdtemp(join(tmpdir(), 'p10-v09-root-'));
  try {
    await mkdir(join(root, 'nested'));
    await writeFile(join(root, 'nested', 'note.txt'), 'safe');
    const canonicalRoot = await realpath(root);
    const store = createLocalFsCredentialStore();
    store.register({ descriptor: localFsCredentialDescriptor(), authorized_root: root });

    for (const [capability_id, path] of [
      ['fs.read', 'nested/note.txt'],
      ['fs.stat', 'nested/note.txt'],
      ['fs.list', 'nested'],
    ]) {
      let internalTarget = null;
      const resolved = await store.withContainedPath(
        localFsCredentialUse({ capability_id }),
        path,
        ({ target_path }) => {
          internalTarget = target_path;
        },
      );

      assert.ok(internalTarget.startsWith(canonicalRoot));
      assert.equal(JSON.stringify(resolved).includes(root), false);
      assert.equal(resolved.capability_id, capability_id);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P10-V09 rejects traversal and absolute override before filesystem consumer access', async () => {
  const {
    LOCAL_FS_PATH_ERROR_CODES,
    createLocalFsCredentialStore,
  } = await import('../../src/connectors/local-fs.js');
  const root = await mkdtemp(join(tmpdir(), 'p10-v09-root-'));
  const outside = await mkdtemp(join(tmpdir(), 'p10-v09-outside-'));
  try {
    await writeFile(join(outside, 'secret.txt'), 'outside');
    const store = createLocalFsCredentialStore();
    store.register({ descriptor: localFsCredentialDescriptor(), authorized_root: root });

    for (const path of ['../outside/secret.txt', join(outside, 'secret.txt')]) {
      let consumerCalled = false;
      await assert.rejects(
        () => store.withContainedPath(localFsCredentialUse(), path, () => {
          consumerCalled = true;
        }),
        (error) => error.code === LOCAL_FS_PATH_ERROR_CODES.ROOT_ESCAPE
          && !`${error.message}\n${JSON.stringify(error)}`.includes(root)
          && !`${error.message}\n${JSON.stringify(error)}`.includes(outside),
      );
      assert.equal(consumerCalled, false);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test('P10-V09 rejects symlink escape for fs.read, fs.stat, and fs.list before consumer access', async () => {
  const {
    LOCAL_FS_PATH_ERROR_CODES,
    createLocalFsCredentialStore,
  } = await import('../../src/connectors/local-fs.js');
  const root = await mkdtemp(join(tmpdir(), 'p10-v09-root-'));
  const outside = await mkdtemp(join(tmpdir(), 'p10-v09-outside-'));
  try {
    await writeFile(join(outside, 'secret.txt'), 'outside');
    await symlink(join(outside, 'secret.txt'), join(root, 'file-link'));
    await symlink(outside, join(root, 'dir-link'));
    const store = createLocalFsCredentialStore();
    store.register({ descriptor: localFsCredentialDescriptor(), authorized_root: root });

    for (const [capability_id, path] of [
      ['fs.read', 'file-link'],
      ['fs.stat', 'file-link'],
      ['fs.list', 'dir-link'],
    ]) {
      let consumerCalled = false;
      await assert.rejects(
        () => store.withContainedPath(
          localFsCredentialUse({ capability_id }),
          path,
          () => {
            consumerCalled = true;
          },
        ),
        (error) => error.code === LOCAL_FS_PATH_ERROR_CODES.ROOT_ESCAPE
          && !`${error.message}\n${JSON.stringify(error)}`.includes(root)
          && !`${error.message}\n${JSON.stringify(error)}`.includes(outside),
      );
      assert.equal(consumerCalled, false);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
