import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createConnectorRegistry } from '../../src/connectors/connector-registry.js';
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
    observer_ref: `operator://p10-v11/${suffix}`,
    evidence_ref: `evidence://p10-v11/${suffix}`,
    correlation_ref: `correlation://p10-v11/${suffix}`,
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

function connectorRequest(requestId) {
  return {
    request_id: requestId,
    binding_id: 'binding-local-fs-pilot-client',
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    capability_id: 'fs.read',
    payload_ref: `payload://p10-v11/${requestId}`,
    authorization_ref: 'authorization://p10-v11/read-only',
    policy_ref: 'policy://p10-v11/local-fs',
    provenance: provenance(`request-${requestId}`),
  };
}

async function fixture() {
  const productionModule = await import('../../src/connectors/local-fs.js');
  const governedContext = await createGovernedLocalFsTestContext({ prefix: 'p10-v11' });
  const module = {
    ...productionModule,
    executeLocalFsRead: (execution) => executeGovernedLocalFsRecord(
      productionModule,
      governedContext,
      execution,
    ),
  };
  const root = await mkdtemp(join(tmpdir(), 'p10-v11-root-'));
  const evidenceRoot = governedContext.evidenceRoot;
  await mkdir(join(root, 'nested'));
  await writeFile(join(root, 'nested', 'note.txt'), 'provenance evidence');

  const registry = createConnectorRegistry();
  module.registerLocalFsConnector(registry);
  const binding = pilotBinding();
  module.registerLocalFsPilotBinding(registry, binding);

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

  const healthEvidenceRef = 'evidence://p10-v11/health/fs-read';
  const healthStore = module.createLocalFsHealthStore({ max_age_ms: 60_000 });
  healthStore.record({
    client_id: 'pilot-client',
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    root_ref: CREDENTIAL_REF,
    capability_id: 'fs.read',
    state: 'available',
    observed_at: OBSERVED_AT,
    evidence_ref: healthEvidenceRef,
  });

  return {
    module,
    root,
    evidenceRoot,
    registry,
    binding,
    credentialStore,
    healthStore,
    healthEvidenceRef,
    governedContext,
  };
}

async function cleanup({ root, governedContext }) {
  await rm(root, { recursive: true, force: true });
  await governedContext.dispose();
}

test('P10-V11 durable invocation provenance binds request, binding, connector, credential, health, and result evidence', async () => {
  const state = await fixture();
  try {
    const request = connectorRequest('req-v11-chain');
    const record = await state.module.executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested/note.txt',
      now: NOW,
    });

    const evidence = await state.module.readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: request.request_id,
    });
    const invocation = evidence.invocation_provenance;

    assert.equal(invocation.request_id, request.request_id);
    assert.match(invocation.request_fingerprint, /^sha256-[a-f0-9]{64}$/);
    assert.equal(invocation.request_evidence_ref, request.provenance.evidence_ref);
    assert.equal(invocation.binding_id, state.binding.binding_id);
    assert.match(invocation.binding_fingerprint, /^sha256-[a-f0-9]{64}$/);
    assert.equal(invocation.connector_id, 'local-fs');
    assert.equal(invocation.connector_version, '0.1.0');
    assert.match(invocation.credential_ref_fingerprint, /^sha256-[a-f0-9]{64}$/);
    assert.equal(invocation.health_evidence_ref, state.healthEvidenceRef);
    assert.equal(invocation.result_evidence_ref, record.provenance.evidence_ref);
    assert.equal(invocation.invocation_ref, record.provenance.invocation_ref);
    assert.match(invocation.result_fingerprint, /^sha256-[a-f0-9]{64}$/);
    assert.match(invocation.chain_fingerprint, /^sha256-[a-f0-9]{64}$/);

    const rendered = JSON.stringify(evidence);
    assert.equal(rendered.includes(state.root), false);
    assert.equal(rendered.includes(CREDENTIAL_REF), false);
    assert.equal('authority_granted' in record, false);
  } finally {
    await cleanup(state);
  }
});


test('P10-V11 durable invocation provenance rejects mismatch and tampering fail-closed', async () => {
  const state = await fixture();
  try {
    const request = connectorRequest('req-v11-tamper');
    await state.module.executeLocalFsRead({
      registry: state.registry,
      credential_store: state.credentialStore,
      health_store: state.healthStore,
      evidence_root: state.evidenceRoot,
      request,
      credential_ref: CREDENTIAL_REF,
      requested_path: 'nested/note.txt',
      now: NOW,
    });

    const valid = await state.module.readLocalFsEvidence({
      evidence_root: state.evidenceRoot,
      request_id: request.request_id,
    });
    const evidencePath = join(state.evidenceRoot, `${request.request_id}.json`);
    const zeroFingerprint = `sha256-${'0'.repeat(64)}`;
    const mutations = [
      ['request_id', 'req-v11-other'],
      ['request_fingerprint', zeroFingerprint],
      ['binding_id', 'binding-local-fs-other-client'],
      ['connector_id', 'other-fs'],
      ['connector_version', '0.2.0'],
      ['credential_ref_fingerprint', zeroFingerprint],
      ['health_evidence_ref', 'evidence://p10-v11/health/tampered'],
      ['result_evidence_ref', 'evidence://local-fs/execution/other'],
      ['invocation_ref', 'invocation://local-fs/other'],
      ['result_fingerprint', zeroFingerprint],
      ['chain_fingerprint', zeroFingerprint],
    ];

    for (const [field, value] of mutations) {
      const tampered = structuredClone(valid);
      tampered.invocation_provenance[field] = value;
      await writeFile(evidencePath, `${JSON.stringify(tampered, null, 2)}\n`);

      await assert.rejects(
        () => state.module.readLocalFsEvidence({
          evidence_root: state.evidenceRoot,
          request_id: request.request_id,
        }),
        (error) => error.code === state.module.LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
        field,
      );
    }
  } finally {
    await cleanup(state);
  }
});
