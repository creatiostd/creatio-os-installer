import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createJob,
  correlateJobExecution,
  getJob,
  transitionJobStatus,
} from '../../src/agency-operations/jobControl.js';
import {
  getAuditCorrelationForJob,
  getCostUsageForJob,
} from '../../src/agency-operations/operatorControl.js';
import {
  AUTONOMY_AUDIT_EVENT_TYPES,
  decideGovernedContinuationWithAudit,
  recordAutonomyAuditEvent,
  resumeAuditAllowsProgression,
} from '../../src/governed-autonomy/autonomy-audit.js';
import {
  AUTONOMY_AUDIT_ERROR_CODES,
  AUTONOMY_AUDIT_STORAGE_DIR,
  verifyAutonomyAuditRecord,
} from '../../src/governed-autonomy/autonomy-audit-store.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import {
  AUTHORIZED_RESUME_OUTCOMES,
  createHumanEscalation,
  evaluateAuthorizedResume,
} from '../../src/governed-autonomy/human-escalation.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork, getWork, transitionWork } from '../../src/product-operations/workModel.js';
import { claimExecution, readExecutionRecord } from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T19:00:00.000Z';
const BEFORE = '2026-09-28T18:00:00.000Z';
const AFTER = '2026-09-28T21:00:00.000Z';

async function canonicalAuthorization(fx, {
  operationId,
  scope,
  deliverableId,
  readinessRef,
  protectedOperation = null,
} = {}) {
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
    criteria: [{ id: `authority-${operationId.replaceAll('.', '-')}` }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const protectedOperationRef = protectedOperation ?? {
    operationId,
    scope,
    deliverableId: deliverable.id,
    reviewRequired: true,
    humanRequired: true,
  };
  const authorization = await evaluateExecutionAuthorization({
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    protectedOperationRef,
    readinessProjection: Object.freeze({ schemaVersion: 1, workId: fx.work.workId, status: 'READY' }),
    readinessRef,
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
  assert.equal(authorization.allowed, true);
  return { authorization, protectedOperationRef };
}

async function fixture({ prefix = 'p9-wu7' } = {}) {
  const instanceRoot = await mkdtemp(join(tmpdir(), `${prefix}-`));
  const identity = buildClientIdentity({ client: { name: `${prefix} Client` }, now: () => NOW });
  await writeClientIdentity(instanceRoot, identity, { now: () => NOW });

  const intakeBuild = buildIntakeRunRecord({
    started_at: NOW,
    finished_at: NOW,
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

  let work = await createWork(instanceRoot, { workId: `${prefix}-work`, title: 'P9 WU7 audit work' }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => NOW });
  let job = await createJob(instanceRoot, {
    job_id: `${prefix}-job`,
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });

  const executionClaim = await claimExecution({
    instanceRoot,
    request: {
      interface_version: 'test/v1',
      execution_identity: {
        execution_id: `${prefix}-execution`,
        build_ref: `build:${prefix}`,
        work_id: work.workId,
        work_revision: work.revision,
      },
      client_identity: { client_slug: identity.slug },
      admission_proof: {
        authorization_evidence_ref: `approval:${prefix}`,
        admission_marker: `admitted:${prefix}`,
        correlation_key: `corr:${prefix}`,
      },
      execution_binding: { executor: 'test-executor', adapter: 'provider-adapter-never-invoked' },
      session_requirement: { session_correlation: `session:${prefix}` },
      retry_correlation: { idempotency_key: `idem:${prefix}` },
    },
    now: () => NOW,
  });
  const execution = executionClaim.record;
  job = await correlateJobExecution(instanceRoot, job.job_id, execution.execution_id, {
    client_id: identity.slug,
    now: () => NOW,
  });

  const fx = {
    instanceRoot,
    client_id: identity.slug,
    work,
    job,
    execution,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };
  const authority = await canonicalAuthorization(fx, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: `${prefix}-envelope-authority`,
    readinessRef: `readiness:${prefix}:envelope`,
  });
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: authority.authorization,
    envelope: {
      envelope_id: `${prefix}-envelope`,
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
    now: () => NOW,
  });
  return fx;
}

function requestFor(fx, overrides = {}) {
  return {
    instanceRoot: fx.instanceRoot,
    client_id: fx.client_id,
    envelope: fx.envelope,
    job_id: fx.job.job_id,
    execution_id: fx.execution.execution_id,
    requested: {
      capability: 'execution.continue',
      action: 'advance-step',
      provider: 'openai',
      model: 'gpt-5.6-sol',
      side_effect_class: 'read-only',
    },
    now: () => NOW,
    ...overrides,
  };
}

function withoutGovernedAutonomy(value) {
  const copy = structuredClone(value);
  copy.governed_autonomy = [];
  return copy;
}

async function createProtectedEscalation(fx) {
  const deliverableId = `${fx.work.workId}-protected-operation`;
  const protectedOperation = {
    operationId: 'external.publish',
    scope: 'client-output',
    deliverableId,
    reviewRequired: true,
    humanRequired: true,
  };
  const authority = await canonicalAuthorization(fx, {
    operationId: protectedOperation.operationId,
    scope: protectedOperation.scope,
    deliverableId,
    readinessRef: `readiness:${fx.work.workId}:protected`,
    protectedOperation,
  });
  const escalation = await createHumanEscalation({
    instanceRoot: fx.instanceRoot,
    escalation_id: `${fx.job.job_id}-escalation`,
    continuation_request: {
      ...requestFor(fx),
      protected_operation: protectedOperation,
      human_action_refs: ['evaluation:completed-human-action'],
    },
    now: () => NOW,
  });
  return { escalation, authorization: authority.authorization };
}

test('P9-WU7 creates immutable chained audit evidence and projects it into P8 without mutating authoritative sources', async () => {
  const fx = await fixture();
  try {
    const before = {
      job: await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
      work: await getWork(fx.instanceRoot, fx.work.workId),
      execution: await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id),
      p8: await getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
      usage: await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
    };

    const audited = await decideGovernedContinuationWithAudit(requestFor(fx, {
      requested: { ...requestFor(fx).requested, non_authoritative_metadata: 'ignored-by-envelope-verification' },
    }), { record_id_prefix: 'audit-main' });

    assert.equal(audited.decision, 'CONTINUE');
    assert.equal(audited.audit_persisted, true);
    assert.equal(audited.progression_allowed, true);
    assert.equal(audited.authority_granted, false);
    assert.deepEqual(audited.record_refs, [
      'audit-main-envelope-verified',
      'audit-main-interruption',
      'audit-main-provider-model',
      'audit-main-resource',
      'audit-main-continuation',
    ]);

    const verifiedRecords = [];
    for (const recordId of audited.record_refs) {
      const verified = await verifyAutonomyAuditRecord({
        instanceRoot: fx.instanceRoot,
        record_id: recordId,
        client_id: fx.client_id,
        envelope: fx.envelope,
      });
      assert.equal(verified.verified, true);
      assert.equal(verified.authority_granted, false);
      assert.equal(Object.isFrozen(verified.record), true);
      verifiedRecords.push(verified.record);
    }
    assert.deepEqual(verifiedRecords.map((record) => record.event_type), [
      AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_VERIFIED,
      AUTONOMY_AUDIT_EVENT_TYPES.INTERRUPTION_EVALUATED,
      AUTONOMY_AUDIT_EVENT_TYPES.PROVIDER_MODEL_EVALUATED,
      AUTONOMY_AUDIT_EVENT_TYPES.RESOURCE_ENFORCEMENT_EVALUATED,
      AUTONOMY_AUDIT_EVENT_TYPES.CONTINUATION_DECIDED,
    ]);
    assert.deepEqual(verifiedRecords[0].correlations, { job_id: null, work_id: null, execution_id: null });
    for (const record of verifiedRecords.slice(1)) {
      assert.equal(record.correlations.job_id, fx.job.job_id);
      assert.equal(record.correlations.work_id, fx.work.workId);
      assert.equal(record.correlations.execution_id, fx.execution.execution_id);
    }
    for (let index = 1; index < verifiedRecords.length; index += 1) {
      assert.equal(verifiedRecords[index].previous_record_ref, verifiedRecords[index - 1].record_id);
      assert.equal(verifiedRecords[index].previous_record_fingerprint, verifiedRecords[index - 1].record_fingerprint);
    }

    const afterP8 = await getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
    assert.deepEqual(withoutGovernedAutonomy(afterP8), withoutGovernedAutonomy(before.p8));
    assert.deepEqual(afterP8.governed_autonomy.map(({ event_type }) => event_type).sort(), [
      AUTONOMY_AUDIT_EVENT_TYPES.CONTINUATION_DECIDED,
      AUTONOMY_AUDIT_EVENT_TYPES.INTERRUPTION_EVALUATED,
      AUTONOMY_AUDIT_EVENT_TYPES.PROVIDER_MODEL_EVALUATED,
      AUTONOMY_AUDIT_EVENT_TYPES.RESOURCE_ENFORCEMENT_EVALUATED,
    ].sort());
    assert.deepEqual(await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }), before.job);
    assert.deepEqual(await getWork(fx.instanceRoot, fx.work.workId), before.work);
    assert.deepEqual(await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id), before.execution);
    const afterUsage = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
    assert.deepEqual(afterUsage, before.usage);
    assert.equal(afterUsage.aggregation.invocation_count, 0);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU7 rejects tampering, wrong-client verification, envelope reassignment, and conflicting duplicate identity', async () => {
  const fx = await fixture({ prefix: 'p9-wu7-integrity' });
  try {
    const issued = await recordAutonomyAuditEvent({
      instanceRoot: fx.instanceRoot,
      event_type: AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_ISSUED,
      client_id: fx.client_id,
      envelope: fx.envelope,
      source_result: fx.envelope,
      record_id: 'issued-once',
      now: () => NOW,
    });
    assert.equal(Object.isFrozen(issued), true);
    assert.equal(issued.authority_granted, false);

    await assert.rejects(
      () => recordAutonomyAuditEvent({
        instanceRoot: fx.instanceRoot,
        event_type: AUTONOMY_AUDIT_EVENT_TYPES.ENVELOPE_ISSUED,
        client_id: fx.client_id,
        envelope: fx.envelope,
        source_result: fx.envelope,
        record_id: 'issued-once',
        now: () => '2026-09-28T19:00:01.000Z',
      }),
      (error) => error?.code === AUTONOMY_AUDIT_ERROR_CODES.DUPLICATE_CONFLICT,
    );

    const wrongClient = await verifyAutonomyAuditRecord({
      instanceRoot: fx.instanceRoot,
      record_id: issued.record_id,
      client_id: 'wrong-client',
      envelope: fx.envelope,
    });
    assert.equal(wrongClient.verified, false);
    assert.equal(wrongClient.reason_code, AUTONOMY_AUDIT_ERROR_CODES.CLIENT_MISMATCH);

    const secondAuthority = await canonicalAuthorization(fx, {
      operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
      scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
      deliverableId: `${fx.work.workId}-second-envelope-authority`,
      readinessRef: `readiness:${fx.work.workId}:second-envelope`,
    });
    const secondEnvelope = await issueAutonomyEnvelope({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      authority: secondAuthority.authorization,
      envelope: {
        envelope_id: 'second-envelope',
        envelope_version: 1,
        client_id: fx.client_id,
        permitted_capabilities: ['execution.continue'],
        permitted_actions: ['advance-step'],
        provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }],
        side_effect_classes: ['read-only'],
        valid_from: BEFORE,
        expires_at: AFTER,
        usage_limits: { max_invocations: 10 },
        stop_conditions: ['operator-stop'],
      },
      now: () => NOW,
    });
    const wrongEnvelope = await verifyAutonomyAuditRecord({
      instanceRoot: fx.instanceRoot,
      record_id: issued.record_id,
      client_id: fx.client_id,
      envelope: secondEnvelope,
    });
    assert.equal(wrongEnvelope.verified, false);
    assert.equal(wrongEnvelope.reason_code, AUTONOMY_AUDIT_ERROR_CODES.ENVELOPE_MISMATCH);

    const path = join(fx.instanceRoot, AUTONOMY_AUDIT_STORAGE_DIR, `${issued.record_id}.json`);
    const tampered = JSON.parse(await readFile(path, 'utf8'));
    tampered.outcome = 'REWRITTEN';
    await writeFile(path, `${JSON.stringify(tampered, null, 2)}\n`, 'utf8');
    const tamperCheck = await verifyAutonomyAuditRecord({
      instanceRoot: fx.instanceRoot,
      record_id: issued.record_id,
      client_id: fx.client_id,
      envelope: fx.envelope,
    });
    assert.equal(tamperCheck.verified, false);
    assert.equal(tamperCheck.reason_code, AUTONOMY_AUDIT_ERROR_CODES.INTEGRITY_FAILED);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU7 records early envelope denial with partial known correlation instead of fabricating Work identity', async () => {
  const fx = await fixture({ prefix: 'p9-wu7-early-deny' });
  try {
    const audited = await decideGovernedContinuationWithAudit(requestFor(fx, { now: () => AFTER }), {
      record_id_prefix: 'expired-envelope',
    });
    assert.equal(audited.continuation.decision, 'DENY');
    assert.equal(audited.audit_persisted, true);
    assert.equal(audited.progression_allowed, false);
    assert.deepEqual(audited.record_refs, [
      'expired-envelope-envelope-verified',
      'expired-envelope-continuation',
    ]);
    const verified = await verifyAutonomyAuditRecord({
      instanceRoot: fx.instanceRoot,
      record_id: 'expired-envelope-continuation',
      client_id: fx.client_id,
      envelope: fx.envelope,
    });
    assert.equal(verified.verified, true);
    assert.equal(verified.record.correlations.job_id, fx.job.job_id);
    assert.equal(verified.record.correlations.work_id, null);
    assert.equal(verified.record.correlations.execution_id, fx.execution.execution_id);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU7 fails closed when mandatory audit persistence is unavailable before autonomous progression', async () => {
  const fx = await fixture({ prefix: 'p9-wu7-persist-fail' });
  try {
    const beforeExecution = await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id);
    const beforeUsage = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
    const ledgerDir = join(fx.instanceRoot, AUTONOMY_AUDIT_STORAGE_DIR);
    await mkdir(ledgerDir, { recursive: true });
    await writeFile(join(ledgerDir, 'blocked-envelope-verified.json'), '{"conflict":true}\n', 'utf8');

    const audited = await decideGovernedContinuationWithAudit(requestFor(fx), { record_id_prefix: 'blocked' });
    assert.equal(audited.continuation.decision, 'CONTINUE');
    assert.equal(audited.decision, 'DENY');
    assert.equal(audited.audit_persisted, false);
    assert.equal(audited.progression_allowed, false);
    assert.equal(audited.audit_error.code, AUTONOMY_AUDIT_ERROR_CODES.DUPLICATE_CONFLICT);
    assert.equal(audited.authority_granted, false);
    assert.deepEqual(await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id), beforeExecution);
    const afterUsage = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
    assert.deepEqual(afterUsage, beforeUsage);
    assert.equal(afterUsage.aggregation.invocation_count, 0);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU7 records escalation and resume evaluation while Human Action alone remains non-authoritative', async () => {
  const fx = await fixture({ prefix: 'p9-wu7-resume' });
  try {
    const { escalation, authorization } = await createProtectedEscalation(fx);
    const escalationAudit = await recordAutonomyAuditEvent({
      instanceRoot: fx.instanceRoot,
      event_type: AUTONOMY_AUDIT_EVENT_TYPES.HUMAN_ESCALATED,
      client_id: fx.client_id,
      envelope: fx.envelope,
      job_id: fx.job.job_id,
      work_id: fx.work.workId,
      execution_id: fx.execution.execution_id,
      source_result: escalation,
      record_id: 'human-escalated',
      now: () => NOW,
    });
    assert.equal(escalationAudit.outcome, 'ESCALATED');
    assert.equal(escalationAudit.authority_granted, false);

    const paused = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      now: () => NOW,
    });
    assert.equal(paused.outcome, AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED);
    assert.equal(resumeAuditAllowsProgression(paused), false);
    const pausedAudit = await recordAutonomyAuditEvent({
      instanceRoot: fx.instanceRoot,
      event_type: AUTONOMY_AUDIT_EVENT_TYPES.RESUME_EVALUATED,
      client_id: fx.client_id,
      envelope: fx.envelope,
      job_id: fx.job.job_id,
      work_id: fx.work.workId,
      execution_id: fx.execution.execution_id,
      source_result: paused,
      record_id: 'resume-paused',
      previous_record_ref: escalationAudit.record_id,
      now: () => NOW,
    });
    assert.equal(pausedAudit.outcome, AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED);
    assert.equal(pausedAudit.authority_granted, false);

    const resumed = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(resumed.outcome, AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED);
    assert.equal(resumeAuditAllowsProgression(resumed), true);
    const resumedAudit = await recordAutonomyAuditEvent({
      instanceRoot: fx.instanceRoot,
      event_type: AUTONOMY_AUDIT_EVENT_TYPES.RESUME_EVALUATED,
      client_id: fx.client_id,
      envelope: fx.envelope,
      job_id: fx.job.job_id,
      work_id: fx.work.workId,
      execution_id: fx.execution.execution_id,
      source_result: resumed,
      record_id: 'resume-allowed',
      previous_record_ref: pausedAudit.record_id,
      now: () => NOW,
    });
    assert.equal(resumedAudit.outcome, AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED);
    assert.equal(resumedAudit.authority_granted, false);
    assert.ok(resumedAudit.evidence_refs.includes(resumed.authorization_evidence_ref));
    assert.ok(resumedAudit.evidence_refs.includes(resumed.consumption_ref));
    const verified = await verifyAutonomyAuditRecord({
      instanceRoot: fx.instanceRoot,
      record_id: resumedAudit.record_id,
      client_id: fx.client_id,
      envelope: fx.envelope,
    });
    assert.equal(verified.verified, true);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU7 records terminal autonomy stop without changing interruption authority', async () => {
  const fx = await fixture({ prefix: 'p9-wu7-stop' });
  try {
    const audited = await decideGovernedContinuationWithAudit(requestFor(fx, {
      triggered_stop_conditions: ['operator-stop'],
    }), { record_id_prefix: 'terminal-stop' });
    assert.equal(audited.decision, 'STOP');
    assert.equal(audited.audit_persisted, true);
    assert.equal(audited.progression_allowed, false);
    const terminal = await verifyAutonomyAuditRecord({
      instanceRoot: fx.instanceRoot,
      record_id: 'terminal-stop-stopped',
      client_id: fx.client_id,
      envelope: fx.envelope,
    });
    assert.equal(terminal.verified, true);
    assert.equal(terminal.record.event_type, AUTONOMY_AUDIT_EVENT_TYPES.AUTONOMY_STOPPED);
    assert.equal(terminal.record.outcome, 'STOP');
    assert.equal(terminal.record.authority_granted, false);
  } finally {
    await fx.dispose();
  }
});
