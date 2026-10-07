import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createConnectorRegistry } from '../../src/connectors/connector-registry.js';
import {
  CONNECTOR_OUTPUT_TRUST,
  validateConnectorError,
  validateConnectorResult,
} from '../../platform-core/public/contracts/connector.contract.js';
import {
  createGovernedLocalFsTestContext,
  executeGovernedLocalFsRecord,
} from './support/governed-local-fs-test-context.js';

const OBSERVED_AT = '2026-09-29T12:00:00.000Z';
const NOW = '2026-09-29T12:00:30.000Z';
const CREDENTIAL_REF = 'credref://pilot-client/local-fs-root';

function provenance(suffix) {
  return {
    observed_at: OBSERVED_AT,
    observer_ref: `operator://p10-v10/${suffix}`,
    evidence_ref: `evidence://p10-v10/${suffix}`,
    correlation_ref: `correlation://p10-v10/${suffix}`,
  };
}

function pilotBinding() {
  return {
    binding_id: 'binding-local-fs-pilot-client',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    capability_ids: ['fs.read', 'fs.stat', 'fs.list'],
    provenance: provenance('pilot-binding'),
  };
}

function connectorRequest(capabilityId, requestId) {
  return {
    request_id: requestId,
    binding_id: 'binding-local-fs-pilot-client',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    capability_id: capabilityId,
    payload_ref: `payload://p10-v10/${requestId}`,
    authorization_ref: 'authorization://p10-v10/read-only',
    policy_ref: 'policy://p10-v10/local-fs',
    provenance: provenance(`request-${requestId}`),
  };
}

async function fixture() {
  const productionModule = await import('../../src/connectors/local-fs.js');
  const governedContext = await createGovernedLocalFsTestContext({
    prefix: 'p10-v10',
    workId: 'p10-v10-work',
  });
  const module = {
    ...productionModule,
    executeLocalFsRead: (execution) => executeGovernedLocalFsRecord(
      productionModule,
      governedContext,
      execution,
    ),
  };
  const root = await mkdtemp(join(tmpdir(), 'p10-v10-root-'));
  const evidenceRoot = governedContext.evidenceRoot;
  await mkdir(join(root, 'nested'));
  await writeFile(join(root, 'nested', 'note.txt'), 'safe evidence');

  const registry = createConnectorRegistry();
  module.registerLocalFsConnector(registry);
  module.registerLocalFsPilotBinding(registry, pilotBinding());

  const credentialStore = module.createLocalFsCredentialStore();
  credentialStore.register({
    descriptor: {
      credential_ref: CREDENTIAL_REF,
      client_id: 'pilot-client',
      connector_id: 'local-fs',
      environment: 'pilot',
      allowed_capabilities: ['fs.read', 'fs.stat', 'fs.list'],
    },
    authorized_root: root,
  });

  const healthStore = module.createLocalFsHealthStore({ max_age_ms: 60_000 });
  for (const capabilityId of ['fs.read', 'fs.stat', 'fs.list']) {
    healthStore.record({
      client_id: 'pilot-client',
      connector_id: 'local-fs',
      connector_version: '0.1.0',
      environment: 'pilot',
      root_ref: CREDENTIAL_REF,
      capability_id: capabilityId,
      state: 'available',
      observed_at: OBSERVED_AT,
      evidence_ref: `evidence://p10-v10/health/${capabilityId.replace('.', '-')}`,
    });
  }

  return {
    module,
    root,
    evidenceRoot,
    registry,
    credentialStore,
    healthStore,
    governedContext,
  };
}

async function cleanup({ root, governedContext }) {
  await rm(root, { recursive: true, force: true });
  await governedContext.dispose();
}

test('P10-V10 normalizes fs.read, fs.stat, and fs.list success as immutable untrusted durable evidence', async () => {
  const state = await fixture();
  try {
    const { executeLocalFsRead, readLocalFsEvidence } = state.module;
    assert.equal(typeof executeLocalFsRead, 'function');
    assert.equal(typeof readLocalFsEvidence, 'function');

    const cases = [
      ['fs.read', 'req-v10-read', 'nested/note.txt'],
      ['fs.stat', 'req-v10-stat', 'nested/note.txt'],
      ['fs.list', 'req-v10-list', 'nested'],
    ];

    for (const [capabilityId, requestId, requestedPath] of cases) {
      const record = await executeLocalFsRead({
        registry: state.registry,
        credential_store: state.credentialStore,
        health_store: state.healthStore,
        evidence_root: state.evidenceRoot,
        request: connectorRequest(capabilityId, requestId),
        credential_ref: CREDENTIAL_REF,
        requested_path: requestedPath,
        now: NOW,
      });

      assert.equal(validateConnectorResult(record).ok, true);
      assert.equal(record.status, 'success');
      assert.equal(record.capability_id, capabilityId);
      assert.equal(record.trust, CONNECTOR_OUTPUT_TRUST);
      assert.equal(Object.isFrozen(record), true);
      assert.equal('authority_granted' in record, false);

      const evidence = await readLocalFsEvidence({
        evidence_root: state.evidenceRoot,
        request_id: requestId,
      });
      assert.equal(Object.isFrozen(evidence), true);
      assert.deepEqual(evidence.record, record);
      assert.equal(evidence.evidence_ref, record.provenance.evidence_ref);
      assert.equal(JSON.stringify(evidence).includes(state.root), false);
      assert.equal(JSON.stringify(evidence).includes(CREDENTIAL_REF), false);
    }

    const readEvidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: 'req-v10-read',
    });
    assert.equal(readEvidence.output, 'safe evidence');

    const statEvidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: 'req-v10-stat',
    });
    assert.deepEqual(
      Object.keys(statEvidence.output).sort(),
      ['kind', 'mtimeMs', 'size'],
    );
    assert.equal(statEvidence.output.kind, 'file');
    assert.equal(statEvidence.output.size, 13);

    const listEvidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: 'req-v10-list',
    });
    assert.deepEqual(listEvidence.output, [{ name: 'note.txt', kind: 'file' }]);
  } finally {
    await cleanup(state);
  }
});

test('P10-V10 normalizes adapter failures without leaking physical paths or granting authority', async () => {
  const state = await fixture();
  try {
    const { executeLocalFsRead, readLocalFsEvidence } = state.module;
    assert.equal(typeof executeLocalFsRead, 'function');

    const record = await executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request: connectorRequest('fs.read', 'req-v10-error'),
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested',
      now: NOW,
    });

    assert.equal(validateConnectorError(record).ok, true);
    assert.equal(record.code, 'local_fs.not_a_file');
    assert.equal(record.category, 'filesystem');
    assert.equal(record.retryable, false);
    assert.equal('message' in record, false);
    assert.equal('authority_granted' in record, false);

    const evidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: 'req-v10-error',
    });
    const rendered = JSON.stringify(evidence);
    assert.deepEqual(evidence.record, record);
    assert.equal(evidence.output, null);
    assert.equal(rendered.includes(state.root), false);
    assert.equal(rendered.includes(CREDENTIAL_REF), false);
  } finally {
    await cleanup(state);
  }
});

test('P10-V14 identical canonical request is idempotent and returns original durable evidence without adapter re-entry', async () => {
  const state = await fixture();
  try {
    const {
      executeLocalFsRead,
      readLocalFsEvidence,
    } = state.module;
    assert.equal(typeof executeLocalFsRead, 'function');

    const request = connectorRequest('fs.read', 'req-v10-immutable');
    const first = await executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested/note.txt',
      now: NOW,
    });
    await rm(join(state.root, 'nested', 'note.txt'));

    const second = await executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested/note.txt',
      now: NOW,
    });
    assert.deepEqual(second, first);

    const evidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: request.request_id,
    });
    assert.equal(evidence.output, 'safe evidence');
  } finally {
    await cleanup(state);
  }
});

test('P10-V14 concurrent identical canonical requests collapse to one durable execution result', async () => {
  const state = await fixture();
  try {
    const {
      executeLocalFsRead,
      readLocalFsEvidence,
    } = state.module;
    const request = connectorRequest('fs.read', 'req-v14-concurrent');
    const execution = {
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested/note.txt',
      now: NOW,
    };

    const [first, second] = await Promise.all([
      executeLocalFsRead(execution),
      executeLocalFsRead(execution),
    ]);

    assert.deepEqual(second, first);
    const evidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: request.request_id,
    });
    assert.deepEqual(evidence.record, first);
    assert.equal(evidence.output, 'safe evidence');
  } finally {
    await cleanup(state);
  }
});

test('P10-V14 reused request_id with conflicting canonical invocation fails closed and preserves original evidence', async () => {
  const state = await fixture();
  try {
    const {
      LOCAL_FS_EVIDENCE_ERROR_CODES,
      executeLocalFsRead,
      readLocalFsEvidence,
    } = state.module;
    const request = connectorRequest('fs.read', 'req-v14-conflict');

    await executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested/note.txt',
      now: NOW,
    });

    await assert.rejects(
      () => executeLocalFsRead({
        registry: state.registry,
        credential_store: state.credentialStore,
        health_store: state.healthStore,
        evidence_root: state.evidenceRoot,
        request,
        credential_ref: CREDENTIAL_REF,
        requested_path: 'nested',
        now: NOW,
      }),
      (error) => error.code === LOCAL_FS_EVIDENCE_ERROR_CODES.ALREADY_EXISTS,
    );

    const evidence = await readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: request.request_id,
    });
    assert.equal(evidence.output, 'safe evidence');
  } finally {
    await cleanup(state);
  }
});

test('P10-V16 revoked, stale, unavailable, and root-escape failures fail closed before durable execution evidence', async () => {
  const cases = [
    {
      name: 'revoked credential',
      prepare: (state) => state.credentialStore.revoke(CREDENTIAL_REF),
      now: NOW,
      requestedPath: 'nested/note.txt',
      expectedCode: 'CREATIO_LOCAL_FS_CREDENTIAL_REVOKED',
    },
    {
      name: 'stale health',
      prepare: () => {},
      now: '2026-09-29T12:02:00.001Z',
      requestedPath: 'nested/note.txt',
      expectedCode: 'CREATIO_LOCAL_FS_HEALTH_STALE',
    },
    {
      name: 'unavailable health',
      prepare: (state) => state.healthStore.record({
        client_id: 'pilot-client',
        connector_id: 'local-fs',
        connector_version: '0.1.0',
        environment: 'pilot',
        root_ref: CREDENTIAL_REF,
        capability_id: 'fs.read',
        state: 'unavailable',
        observed_at: OBSERVED_AT,
        evidence_ref: 'evidence://p10-v16/health/unavailable',
      }),
      now: NOW,
      requestedPath: 'nested/note.txt',
      expectedCode: 'CREATIO_LOCAL_FS_HEALTH_UNAVAILABLE',
    },
    {
      name: 'root escape',
      prepare: () => {},
      now: NOW,
      requestedPath: '../outside.txt',
      expectedCode: 'CREATIO_LOCAL_FS_PATH_ROOT_ESCAPE',
    },
  ];

  for (const scenario of cases) {
    const state = await fixture();
    const requestId = `req-v16-${scenario.name.replaceAll(' ', '-')}`;
    try {
      scenario.prepare(state);
      await assert.rejects(
        () => state.module.executeLocalFsRead({
          registry: state.registry,
          credential_store: state.credentialStore,
          health_store: state.healthStore,
          evidence_root: state.evidenceRoot,
          request: connectorRequest('fs.read', requestId),
          credential_ref: CREDENTIAL_REF,
          requested_path: scenario.requestedPath,
          now: scenario.now,
        }),
        (error) => error.code === scenario.expectedCode,
      );
      await assert.rejects(
        () => state.module.readLocalFsEvidence({
          evidence_root: state.evidenceRoot,
          request_id: requestId,
        }),
        (error) => error.code === state.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
      );
    } finally {
      await cleanup(state);
    }
  }
});

test('P10-V16 adapter-error retry is deterministic and cannot swap credential scope for the same request identity', async () => {
  const state = await fixture();
  const alternateCredentialRef = 'credref://pilot-client/local-fs-root-alternate';
  try {
    const request = connectorRequest('fs.read', 'req-v16-retry-error');
    const first = await state.module.executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested',
      now: NOW,
    });
    assert.equal(validateConnectorError(first).ok, true);
    assert.equal(first.code, 'local_fs.not_a_file');

    const retry = await state.module.executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested',
      now: NOW,
    });
    assert.deepEqual(retry, first);

    state.credentialStore.register({
      descriptor: {
        credential_ref: alternateCredentialRef,
        client_id: 'pilot-client',
        connector_id: 'local-fs',
        environment: 'pilot',
        allowed_capabilities: ['fs.read', 'fs.stat', 'fs.list'],
      },
      authorized_root: state.root,
    });
    state.healthStore.record({
      client_id: 'pilot-client',
      connector_id: 'local-fs',
      connector_version: '0.1.0',
      environment: 'pilot',
      root_ref: alternateCredentialRef,
      capability_id: 'fs.read',
      state: 'available',
      observed_at: OBSERVED_AT,
      evidence_ref: 'evidence://p10-v16/health/alternate-root',
    });

    await assert.rejects(
      () => state.module.executeLocalFsRead({
        registry: state.registry,
        credential_store: state.credentialStore,
        health_store: state.healthStore,
        evidence_root: state.evidenceRoot,
        request,
        credential_ref: alternateCredentialRef,
        requested_path: 'nested',
        now: NOW,
      }),
      (error) => error.code === state.module.LOCAL_FS_EVIDENCE_ERROR_CODES.ALREADY_EXISTS,
    );
  } finally {
    await cleanup(state);
  }
});

test('P10-V10 exact dispatch fails closed for capabilities outside the local-fs read-only set', async () => {
  const state = await fixture();
  try {
    const { executeLocalFsRead } = state.module;
    assert.equal(typeof executeLocalFsRead, 'function');

    await assert.rejects(
      () => executeLocalFsRead({
        registry: state.registry,
        credential_store: state.credentialStore,
        health_store: state.healthStore,
        evidence_root: state.evidenceRoot,
        request: connectorRequest('fs.write', 'req-v10-write'),
        credential_ref: CREDENTIAL_REF,
        requested_path: 'nested/note.txt',
        now: NOW,
      }),
    );
  } finally {
    await cleanup(state);
  }
});
