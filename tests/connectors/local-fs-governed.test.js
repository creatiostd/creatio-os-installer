import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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

async function fixture({ workId } = {}) {
  const module = await import('../../src/connectors/local-fs.js');
  const instanceRoot = await mkdtemp(join(tmpdir(), 'p10-v12-instance-'));
  const authorizedRoot = await mkdtemp(join(tmpdir(), 'p10-v12-root-'));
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

  let work = await createWork(instanceRoot, {
    title: 'P10-V12 governed local-fs',
    ...(workId ? { workId } : {}),
  }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => BEFORE });
  let job = await createJob(instanceRoot, {
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => BEFORE });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => BEFORE });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });

  const evidenceRoot = join(
    instanceRoot,
    'records',
    'evidence',
    'connectors',
    'local-fs',
    identity.slug,
    work.workId,
  );
  const fx = { instanceRoot, authorizedRoot, evidenceRoot, identity, work, job, module };
  fx.admissionAuthorization = await canonicalAuthorization(fx, {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId: 'p10-v12-admission-authority',
  });
  fx.envelopeAuthority = await canonicalAuthorization(fx, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: 'p10-v12-envelope-authority',
  });
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: fx.envelopeAuthority,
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
  };
  return fx;
}

async function envelopeWithLimits(fx, envelopeId, usageLimits) {
  return issueAutonomyEnvelope({
    instanceRoot: fx.instanceRoot,
    client_id: fx.identity.slug,
    authority: fx.envelopeAuthority,
    envelope: {
      envelope_id: envelopeId,
      envelope_version: 1,
      client_id: fx.identity.slug,
      permitted_capabilities: ['execution.continue'],
      permitted_actions: ['advance-step'],
      provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }],
      side_effect_classes: ['read-only'],
      valid_from: BEFORE,
      expires_at: AFTER,
      usage_limits: usageLimits,
      stop_conditions: ['operator-stop'],
    },
    now: NOW,
  });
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
    resolverRequest: {
      artifact_targets: [],
      context_requirements: [],
      ...(fx.runtimeReplayTag
        ? { instance_parameters: { governed_replay: fx.runtimeReplayTag } }
        : {}),
    },
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    authorizationProvider: async () => fx.admissionAuthorization,
    governedAutonomy: governed,
    now: NOW,
  };
}

async function freshRuntimeReplayContext(fx, suffix) {
  let job = await createJob(fx.instanceRoot, {
    client_id: fx.identity.slug,
    intake_run_id: fx.job.intake_ref.run_id,
    work_id: fx.work.workId,
  }, { now: () => BEFORE });
  job = await transitionJobStatus(
    fx.instanceRoot,
    job.job_id,
    'scheduled',
    { client_id: fx.identity.slug, now: () => BEFORE },
  );
  job = await transitionJobStatus(
    fx.instanceRoot,
    job.job_id,
    'running',
    { client_id: fx.identity.slug, now: () => NOW },
  );
  const replayFx = {
    ...fx,
    job,
    runtimeReplayTag: suffix,
  };
  replayFx.admissionAuthorization = await canonicalAuthorization(replayFx, {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId: `p10-v15-replay-authority-${suffix}`,
  });
  return replayFx;
}

function semanticFingerprint(value) {
  return `sha256-${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
}

function connectorExecution(fx, requestId) {
  return {
    registry: fx.registry,
    credential_store: fx.credentialStore,
    health_store: fx.healthStore,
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

test('P10-V12 direct local-fs execution stays blocked when NODE_TEST_CONTEXT is spoofed', () => {
  const moduleUrl = new URL('../../src/connectors/local-fs.js', import.meta.url).href;
  const expectedCode = 'CREATIO_LOCAL_FS_GOVERNED_DIRECT_EXECUTION_BLOCKED';
  const script = `
    import { executeLocalFsRead } from ${JSON.stringify(moduleUrl)};
    try {
      await executeLocalFsRead();
      process.exit(2);
    } catch (error) {
      if (error?.code !== ${JSON.stringify(expectedCode)}) process.exit(3);
    }
  `;
  const env = { ...process.env, NODE_TEST_CONTEXT: 'child' };
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script], {
    encoding: 'utf8',
    env,
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('P10-V10 governed evidence root is derived from the admitted instance and cannot be caller-controlled', async () => {
  const fx = await fixture();
  const outsideRoot = await mkdtemp(join(tmpdir(), 'p10-v10-outside-evidence-'));
  try {
    const rejected = connectorExecution(fx, 'req-v10-caller-evidence-root');
    rejected.evidence_root = outsideRoot;
    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: admission(fx),
        connector_execution: rejected,
      }),
      (error) => error?.code === fx.module.LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
    );
    assert.deepEqual(await readdir(outsideRoot), []);

    const governed = connectorExecution(fx, 'req-v10-canonical-evidence-root');
    delete governed.evidence_root;
    const result = await fx.module.executeGovernedLocalFsRead({
      admission: admission(fx),
      connector_execution: governed,
    });
    const expectedRoot = join(
      fx.instanceRoot,
      'records',
      'evidence',
      'connectors',
      'local-fs',
      fx.identity.slug,
      fx.work.workId,
    );
    assert.equal(result.connector_record.status, 'success');
    assert.ok((await readdir(expectedRoot)).includes('req-v10-canonical-evidence-root.json'));
  } finally {
    await rm(outsideRoot, { recursive: true, force: true });
    await fx.dispose();
  }
});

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

test('P10-V15 governed connector evidence is deterministically correlated to Runtime and the canonical autonomy audit', async () => {
  const fx = await fixture();
  try {
    const requestId = 'req-v15-correlation';
    const execution = connectorExecution(fx, requestId);
    const result = await fx.module.executeGovernedLocalFsRead({
      admission: admission(fx),
      connector_execution: execution,
    });

    const evidence = await fx.module.readLocalFsEvidence({
      evidence_root: fx.evidenceRoot,
      request_id: requestId,
    });
    const audit = await listAutonomyAuditRecordsForJob(
      fx.instanceRoot,
      fx.job.job_id,
      { client_id: fx.identity.slug },
    );
    const continuation = audit.find((record) => (
      record.event_type === 'CONTINUATION_DECIDED'
      && record.correlations.execution_id === result.runtime_execution_id
    ));

    assert.ok(continuation);
    assert.equal(evidence.governance_correlation.runtime_execution_id, result.runtime_execution_id);
    assert.equal(evidence.governance_correlation.audit_record_id, continuation.record_id);
    assert.equal(evidence.governance_correlation.job_id, fx.job.job_id);
    assert.equal(evidence.governance_correlation.work_id, fx.work.workId);
    assert.equal(
      evidence.governance_correlation.connector_correlation_ref,
      execution.request.provenance.correlation_ref,
    );
    assert.match(evidence.governance_correlation.fingerprint, /^sha256-[a-f0-9]{64}$/);
    assert.equal(result.governance_correlation.audit_record_id, continuation.record_id);
    assert.equal(result.authority_granted, false);
  } finally {
    await fx.dispose();
  }
});

test('P10-V15 idempotent governed replay keeps durable correlation immutable while exposing the current Runtime correlation', async () => {
  const firstFx = await fixture({ workId: 'p10-v15-idempotent-work' });
  try {
    const requestId = 'req-v15-idempotent-replay-correlation';
    const execution = connectorExecution(firstFx, requestId);
    const first = await firstFx.module.executeGovernedLocalFsRead({
      admission: admission(firstFx),
      connector_execution: execution,
    });
    const replayFx = await freshRuntimeReplayContext(firstFx, 'idempotent');
    const replay = await firstFx.module.executeGovernedLocalFsRead({
      admission: admission(replayFx),
      connector_execution: execution,
    });
    const durableEvidence = await firstFx.module.readLocalFsEvidence({
      evidence_root: firstFx.evidenceRoot,
      request_id: requestId,
    });

    assert.deepEqual(replay.connector_record, first.connector_record);
    assert.notEqual(replay.runtime_execution_id, first.runtime_execution_id);
    assert.equal(replay.governance_correlation.runtime_execution_id, replay.runtime_execution_id);
    assert.equal(
      durableEvidence.governance_correlation.runtime_execution_id,
      first.runtime_execution_id,
    );
    assert.deepEqual(
      replay.durable_governance_correlation,
      durableEvidence.governance_correlation,
    );
    assert.equal(replay.durable_evidence_ref, durableEvidence.evidence_ref);
    assert.equal(
      replay.governance_correlation.work_id,
      durableEvidence.governance_correlation.work_id,
    );
    assert.notEqual(
      replay.governance_correlation.job_id,
      durableEvidence.governance_correlation.job_id,
    );
    assert.equal(
      replay.governance_correlation.connector_correlation_ref,
      durableEvidence.governance_correlation.connector_correlation_ref,
    );
  } finally {
    await firstFx.dispose();
  }
});

test('P10-V15 governed replay fails closed when durable governance correlation leaves the admitted work scope', async () => {
  const firstFx = await fixture();
  try {
    const requestId = 'req-v15-replay-correlation';
    const execution = connectorExecution(firstFx, requestId);
    const first = await firstFx.module.executeGovernedLocalFsRead({
      admission: admission(firstFx),
      connector_execution: execution,
    });
    const evidencePath = join(firstFx.evidenceRoot, `${requestId}.json`);
    const envelope = JSON.parse(await readFile(evidencePath, 'utf8'));
    const driftedCorrelation = {
      runtime_execution_id: envelope.governance_correlation.runtime_execution_id,
      audit_record_id: envelope.governance_correlation.audit_record_id,
      job_id: envelope.governance_correlation.job_id,
      work_id: 'different-work-scope',
      connector_correlation_ref: envelope.governance_correlation.connector_correlation_ref,
    };
    envelope.governance_correlation = {
      ...driftedCorrelation,
      fingerprint: semanticFingerprint(driftedCorrelation),
    };
    await writeFile(evidencePath, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8');
    const replayFx = await freshRuntimeReplayContext(firstFx, 'scope-mismatch');

    await assert.rejects(
      () => firstFx.module.executeGovernedLocalFsRead({
        admission: admission(replayFx),
        connector_execution: execution,
      }),
      (error) => (
        error.code === 'CREATIO_LOCAL_FS_GOVERNED_AUDIT_CORRELATION_MISMATCH'
      ),
    );

    const durableEvidence = await firstFx.module.readLocalFsEvidence({
      evidence_root: firstFx.evidenceRoot,
      request_id: requestId,
    });
    assert.equal(durableEvidence.governance_correlation.runtime_execution_id, first.runtime_execution_id);
    assert.equal(durableEvidence.governance_correlation.work_id, 'different-work-scope');
  } finally {
    await firstFx.dispose();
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

test('P10-V13 provider/model enforcement cannot be bypassed through the governed local-fs chain', async () => {
  const fx = await fixture();
  try {
    for (const [requestId, requested] of [
      ['req-v13-provider', { provider: 'anthropic', model: 'claude-sonnet-4' }],
      ['req-v13-model', { provider: 'openai', model: 'gpt-4o' }],
    ]) {
      await assert.rejects(
        () => fx.module.executeGovernedLocalFsRead({
          admission: admission(fx, governedAutonomy(fx, { requested: {
            capability: 'execution.continue',
            action: 'advance-step',
            side_effect_class: 'read-only',
            ...requested,
          } })),
          connector_execution: connectorExecution(fx, requestId),
        }),
        (error) => error.code === ADMISSION_ERROR_CODES.GOVERNED_AUTONOMY_BLOCKED,
      );
      await assert.rejects(
        () => fx.module.readLocalFsEvidence({ evidence_root: fx.evidenceRoot, request_id: requestId }),
        (error) => error.code === fx.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
      );
    }
  } finally {
    await fx.dispose();
  }
});

test('P10-V13 resource limits cannot be bypassed through the governed local-fs chain', async () => {
  const fx = await fixture();
  try {
    const limitedEnvelope = await envelopeWithLimits(
      fx,
      'p10-v13-resource-envelope',
      { max_invocations: 0 },
    );
    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: admission(fx, governedAutonomy(fx, { envelope: limitedEnvelope })),
        connector_execution: connectorExecution(fx, 'req-v13-resource'),
      }),
      (error) => error.code === ADMISSION_ERROR_CODES.GOVERNED_AUTONOMY_BLOCKED,
    );
    await assert.rejects(
      () => fx.module.readLocalFsEvidence({ evidence_root: fx.evidenceRoot, request_id: 'req-v13-resource' }),
      (error) => error.code === fx.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
    );
  } finally {
    await fx.dispose();
  }
});

test('P10-V13 interruption and client isolation cannot be bypassed through the governed local-fs chain', async () => {
  const fx = await fixture();
  try {
    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: admission(fx, governedAutonomy(fx, { triggered_stop_conditions: ['operator-stop'] })),
        connector_execution: connectorExecution(fx, 'req-v13-interruption'),
      }),
      (error) => error.code === ADMISSION_ERROR_CODES.GOVERNED_AUTONOMY_BLOCKED,
    );

    const wrongClientExecution = connectorExecution(fx, 'req-v13-wrong-client');
    wrongClientExecution.request = {
      ...wrongClientExecution.request,
      client_id: 'another-client',
    };
    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: admission(fx),
        connector_execution: wrongClientExecution,
      }),
      (error) => error.code === fx.module.LOCAL_FS_GOVERNED_ERROR_CODES.CLIENT_MISMATCH,
    );

    for (const requestId of ['req-v13-interruption', 'req-v13-wrong-client']) {
      await assert.rejects(
        () => fx.module.readLocalFsEvidence({ evidence_root: fx.evidenceRoot, request_id: requestId }),
        (error) => error.code === fx.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
      );
    }
  } finally {
    await fx.dispose();
  }
});

test('P10-V19 connector evidence cannot self-authorize protected work through the governed local-fs chain', async () => {
  const evidenceFx = await fixture();
  const fx = await fixture();
  try {
    const connectorEvidence = (await evidenceFx.module.executeGovernedLocalFsRead({
      admission: admission(evidenceFx),
      connector_execution: connectorExecution(evidenceFx, 'req-v19-untrusted-evidence'),
    })).connector_record;
    const protectedOperation = {
      operationId: 'external.publish',
      scope: 'client-output',
      deliverableId: 'p10-v19-protected-output',
      reviewRequired: true,
      humanRequired: true,
    };

    await assert.rejects(
      () => fx.module.executeGovernedLocalFsRead({
        admission: admission(fx, governedAutonomy(fx, {
          protected_operation: protectedOperation,
          protected_authorization: connectorEvidence,
          human_action_refs: ['connector-evidence:req-v19-untrusted-evidence'],
        })),
        connector_execution: connectorExecution(fx, 'req-v19-self-approval'),
      }),
      (error) => (
        error.code === ADMISSION_ERROR_CODES.GOVERNED_AUTONOMY_BLOCKED
        && error.detail?.continuationReasonCode === 'PROTECTED_AUTHORIZATION_INVALID'
      ),
    );
    await assert.rejects(
      () => fx.module.readLocalFsEvidence({
        evidence_root: fx.evidenceRoot,
        request_id: 'req-v19-self-approval',
      }),
      (error) => error.code === fx.module.LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
    );
  } finally {
    await evidenceFx.dispose();
    await fx.dispose();
  }
});

test('P10-V19 exact external human authority permits governed read while connector evidence grants no authority', async () => {
  const fx = await fixture();
  try {
    const result = await fx.module.executeGovernedLocalFsRead({
      admission: admission(fx, governedAutonomy(fx, {
        protected_operation: fx.envelopeAuthority.protectedOperationRef,
        protected_authorization: fx.envelopeAuthority,
        human_action_refs: ['human-gate:workspace-owner'],
      })),
      connector_execution: connectorExecution(fx, 'req-v19-human-authority'),
    });

    assert.equal(result.connector_record.status, 'success');
    assert.equal(result.authority_granted, false);
  } finally {
    await fx.dispose();
  }
});
