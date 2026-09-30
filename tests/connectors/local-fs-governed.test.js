import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createConnectorRegistry } from '../../src/connectors/connector-registry.js';
import {
  ADMISSION_ERROR_CODES,
} from '../../src/execution-control/admission/admission-composer.js';
import {
  createJob,
  transitionJobStatus,
} from '../../src/agency-operations/jobControl.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import { listAutonomyAuditRecordsForJob } from '../../src/governed-autonomy/autonomy-audit-store.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork, transitionWork } from '../../src/product-operations/workModel.js';

const BEFORE = '2026-09-29T10:00:00.000Z';
const NOW = '2026-09-29T12:00:00.000Z';
const AFTER = '2026-09-29T14:00:00.000Z';
const OBSERVED_AT = '2026-09-29T11:59:30.000Z';

function provenance(suffix) {
  return {
    observed_at: OBSERVED_AT,
    observer_ref: `operator://p10-v12/${suffix}`,
    evidence_ref: `evidence://p10-v12/${suffix}`,
    correlation_ref: `correlation://p10-v12/${suffix}`,
  };
}

async function canonicalAuthorization(fx, {
  operationId,
  scope,
  deliverableId,
}) {
  const deliverable = await createDeliverable(fx.instanceRoot, {
    id: deliverableId,
    type: 'governance',
    state: 'draft',
    created_at: BEFORE,
    payload_ref: `inline://${deliverableId}`,
    workId: fx.work.workId,
    content: `authorize ${operationId}`,
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(fx.instanceRoot, {
    id: `${deliverableId}-review`,
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: `${deliverableId}-criterion` }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  return evaluateExecutionAuthorization({
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    protectedOperationRef: {
      operationId,
      scope,
      deliverableId: deliverable.id,
      reviewRequired: true,
      humanRequired: true,
    },
    readinessProjection: Object.freeze({
      schemaVersion: 1,
      workId: fx.work.workId,
      status: 'READY',
    }),
    readinessRef: `readiness:${deliverableId}`,
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
}

async function fixture() {
  const module = await import('../../src/connectors/local-fs.js');
  const instanceRoot = await mkdtemp(join(tmpdir(), 'p10-v12-instance-'));
  const authorizedRoot = await mkdtemp(join(tmpdir(), 'p10-v12-root-'));
  const evidenceRoot = await mkdtemp(join(tmpdir(), 'p10-v12-evidence-'));
  await writeFile(join(instanceRoot, 'instance.json'), JSON.stringify({ schemaVersion: 1 }));
  await mkdir(join(authorizedRoot, 'nested'));
  await writeFile(join(authorizedRoot, 'nested', 'note.txt'), 'governed evidence');

  const identity = buildClientIdentity({ client: { name: 'Pilot Client' }, now: () => BEFORE });
  await writeClientIdentity(instanceRoot, identity, { now: () => BEFORE });

  const intakeBuild = buildIntakeRunRecord({
    started_at: BEFORE,
    finished_at: BEFORE,
    status: 'ok',
    declarations: [],
    results: [],
    summary: null,
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(intakeBuild.ok, true);
  const historyDir = join(instanceRoot, 'intake', 'history');
  await mkdir(historyDir, { recursive: true });
  await writeFile(
    join(historyDir, deriveIntakeRunFilename(intakeBuild.record)),
    `${JSON.stringify(intakeBuild.record, null, 2)}\n`,
    'utf8',
  );

  let work = await createWork(instanceRoot, { title: 'P10-V12 governed local-fs' }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => BEFORE });
  let job = await createJob(instanceRoot, {
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => BEFORE });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => BEFORE });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });

  const fx = { instanceRoot, authorizedRoot, evidenceRoot, identity, work, job, module };
  fx.admissionAuthorization = await canonicalAuthorization(fx, {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId: 'p10-v12-admission-authority',
  });
  const envelopeAuthority = await canonicalAuthorization(fx, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: 'p10-v12-envelope-authority',
  });
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: envelopeAuthority,
    envelope: {
      envelope_id: 'p10-v12-production-envelope',
      envelope_version: 1,
      client_id: identity.slug,
      permitted_capabilities: ['execution.continue'],
      permitted_actions: ['advance-step'],
      provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }],
      side_effect_classes: ['read-only'],
      valid_from: BEFORE,
      expires_at: AFTER,
      usage_limits: { max_invocations: 10, max_total_tokens: 10000 },
      stop_conditions: ['operator-stop'],
    },
    now: NOW,
  });

  fx.registry = createConnectorRegistry();
  module.registerLocalFsConnector(fx.registry);
  fx.binding = module.registerLocalFsPilotBinding(fx.registry, {
    binding_id: `binding-local-fs-${identity.slug}`,
    client_id: identity.slug,
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    capability_ids: ['fs.read', 'fs.stat', 'fs.list'],
    provenance: provenance('binding'),
  });
  fx.credentialRef = `credref://${identity.slug}/local-fs-root`;
  fx.credentialStore = module.createLocalFsCredentialStore();
  fx.credentialStore.register({
    descriptor: {
      credential_ref: fx.credentialRef,
      client_id: identity.slug,
      connector_id: 'local-fs',
      environment: 'pilot',
      allowed_capabilities: ['fs.read', 'fs.stat', 'fs.list'],
    },
    authorized_root: authorizedRoot,
  });
  fx.healthStore = module.createLocalFsHealthStore({ max_age_ms: 60_000 });
  fx.healthStore.record({
    client_id: identity.slug,
    connector_id: 'local-fs',
    connector_version: '0.1.0',
    environment: 'pilot',
    root_ref: fx.credentialRef,
    capability_id: 'fs.read',
    state: 'available',
    observed_at: OBSERVED_AT,
    evidence_ref: 'evidence://p10-v12/health/fs-read',
  });

  fx.dispose = async () => {
    await rm(instanceRoot, { recursive: true, force: true });
    await rm(authorizedRoot, { recursive: true, force: true });
    await rm(evidenceRoot, { recursive: true, force: true });
  };
  return fx;
}

function governedAutonomy(fx, overrides = {}) {
  return {
    envelope: fx.envelope,
    job_id: fx.job.job_id,
    requested: {
      capability: 'execution.continue',
      action: 'advance-step',
      provider: 'openai',
      model: 'gpt-5.6-sol',
      side_effect_class: 'read-only',
    },
    ...overrides,
  };
}

function admission(fx, governed = governedAutonomy(fx)) {
  return {
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    clientSlug: fx.identity.slug,
    resolverRequest: { artifact_targets: [], context_requirements: [] },
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    authorizationProvider: async () => fx.admissionAuthorization,
    governedAutonomy: governed,
    now: NOW,
  };
}

function connectorExecution(fx, requestId) {
  return {
    registry: fx.registry,
    credential_store: fx.credentialStore,
    health_store: fx.healthStore,
    evidence_root: fx.evidenceRoot,
    request: {
      request_id: requestId,
      binding_id: fx.binding.binding_id,
      client_id: fx.identity.slug,
      connector_id: 'local-fs',
      capability_id: 'fs.read',
      payload_ref: `payload://p10-v12/${requestId}`,
      authorization_ref: 'authorization://p10-v12/read-only',
      policy_ref: 'policy://p10-v12/local-fs',
      provenance: provenance(`request-${requestId}`),
    },
    credential_ref: fx.credentialRef,
    requested_path: 'nested/note.txt',
    now: NOW,
  };
}

test('P10-V12 governed local-fs entrypoint reaches connector only after admission, audited continuation, and Runtime', async () => {
  const fx = await fixture();
  try {
    assert.equal(typeof fx.module.executeGovernedLocalFsRead, 'function');
    const result = await fx.module.executeGovernedLocalFsRead({
      admission: admission(fx),
      connector_execution: connectorExecution(fx, 'req-v12-continue'),
    });

    assert.equal(result.kind, 'creatio-governed-local-fs-execution/v1');
    assert.match(result.runtime_execution_id, /^exec-/);
    assert.equal(result.connector_record.status, 'success');
    assert.equal(result.connector_record.capability_id, 'fs.read');
    assert.equal(result.authority_granted, false);

    const evidence = await fx.module.readLocalFsEvidence({
      evidence_root: fx.evidenceRoot,
      request_id: 'req-v12-continue',
    });
    assert.equal(evidence.output, 'governed evidence');
    assert.equal(JSON.stringify(evidence).includes(fx.authorizedRoot), false);
    assert.equal(JSON.stringify(evidence).includes(fx.credentialRef), false);

    const audit = await listAutonomyAuditRecordsForJob(
      fx.instanceRoot,
      fx.job.job_id,
      { client_id: fx.identity.slug },
    );
    assert.ok(audit.some((record) => (
      record.event_type === 'CONTINUATION_DECIDED'
      && record.outcome === 'CONTINUE'
    )));
  } finally {
    await fx.dispose();
  }
});

test('P10-V12 STOP fails closed before local-fs adapter execution', async () => {
  const fx = await fixture();
  try {
    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: admission(fx, governedAutonomy(fx, { triggered_stop_conditions: ['operator-stop'] })),
        connector_execution: connectorExecution(fx, 'req-v12-stop'),
      }),
      (error) => error.code === ADMISSION_ERROR_CODES.GOVERNED_AUTONOMY_BLOCKED,
    );
    await assert.rejects(
      () => fx.module.readLocalFsEvidence({
        evidence_root: fx.evidenceRoot,
        request_id: 'req-v12-stop',
      }),
      (error) => error.code === fx.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
    );
  } finally {
    await fx.dispose();
  }
});

test('P10-V12 admission BLOCK fails closed before local-fs adapter execution', async () => {
  const fx = await fixture();
  try {
    const blockedAdmission = {
      ...admission(fx),
      authorizationProvider: async () => null,
    };
    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: blockedAdmission,
        connector_execution: connectorExecution(fx, 'req-v12-block'),
      }),
      (error) => error.code === ADMISSION_ERROR_CODES.MISSING_AUTHORIZATION,
    );
    await assert.rejects(
      () => fx.module.readLocalFsEvidence({
        evidence_root: fx.evidenceRoot,
        request_id: 'req-v12-block',
      }),
      (error) => error.code === fx.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
    );
  } finally {
    await fx.dispose();
  }
});
