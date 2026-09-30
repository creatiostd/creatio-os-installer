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
  const module = await import('../../src/connectors/local-fs.js');
  const root = await mkdtemp(join(tmpdir(), 'p10-v10-root-'));
  const evidenceRoot = await mkdtemp(join(tmpdir(), 'p10-v10-evidence-'));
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
  };
}

async function cleanup({ root, evidenceRoot }) {
  await rm(root, { recursive: true, force: true });
  await rm(evidenceRoot, { recursive: true, force: true });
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

test('P10-V10 evidence is append-only and a duplicate request cannot overwrite the durable record', async () => {
  const state = await fixture();
  try {
    const {
      LOCAL_FS_EVIDENCE_ERROR_CODES,
      executeLocalFsRead,
      readLocalFsEvidence,
    } = state.module;
    assert.equal(typeof executeLocalFsRead, 'function');
    assert.ok(LOCAL_FS_EVIDENCE_ERROR_CODES);

    const request = connectorRequest('fs.read', 'req-v10-immutable');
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
    await writeFile(join(state.root, 'nested', 'note.txt'), 'changed later');

    await assert.rejects(
      () => executeLocalFsRead({
        registry: state.registry,
        credential_store: state.credentialStore,
        health_store: state.healthStore,
        evidence_root: state.evidenceRoot,
        request,
        credential_ref: CREDENTIAL_REF,
        requested_path: 'nested/note.txt',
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
