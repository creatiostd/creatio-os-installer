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
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import {
  AUTHORIZED_RESUME_OUTCOMES,
  AUTHORIZED_RESUME_REASON_CODES,
  HUMAN_ESCALATION_STORAGE_DIR,
  createHumanEscalation,
  evaluateAuthorizedResume,
  readHumanEscalation,
} from '../../src/governed-autonomy/human-escalation.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork, getWork, transitionWork } from '../../src/product-operations/workModel.js';
import {
  claimExecution,
  claimExecutionSideEffect,
  readExecutionRecord,
  recordExecutionTransition,
} from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T17:00:00.000Z';
const BEFORE = '2026-09-28T16:00:00.000Z';
const AFTER = '2026-09-28T19:00:00.000Z';

async function canonicalAuthorization(fx, {
  operationId,
  scope,
  deliverableId,
  readinessRef,
  reviewId,
} = {}) {
  const deliverable = fx.deliverables.get(deliverableId) ?? await createDeliverable(fx.instanceRoot, {
    id: deliverableId,
    type: 'governance',
    state: 'draft',
    created_at: BEFORE,
    payload_ref: `inline://${deliverableId}`,
    workId: fx.work.workId,
    content: `authorize ${operationId}`,
    origin: { kind: 'MANUAL' },
  });
  fx.deliverables.set(deliverableId, deliverable);
  const review = await createReview(fx.instanceRoot, {
    id: reviewId ?? `${deliverableId}-review`,
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: `authority-${operationId.replaceAll('.', '-')}` }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const protectedOperationRef = {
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
  return { authorization, protectedOperationRef, review, deliverable };
}

async function fixture({ prefix = 'p9-wu3', adapter = null } = {}) {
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

  let work = await createWork(instanceRoot, { workId: `${prefix}-work`, title: 'P9 WU3 work' }, { now: () => BEFORE });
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
      execution_binding: { executor: 'test-executor', adapter },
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
    deliverables: new Map(),
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };
  const envelopeAuthority = await canonicalAuthorization(fx, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: `${prefix}-envelope-authority`,
    readinessRef: `readiness:${prefix}:envelope`,
  });
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: envelopeAuthority.authorization,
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
      usage_limits: { max_invocations: 10 },
      stop_conditions: ['operator-stop'],
    },
    now: () => NOW,
  });
  return fx;
}

function requested() {
  return {
    capability: 'execution.continue',
    action: 'advance-step',
    provider: 'openai',
    model: 'gpt-5.6-sol',
    side_effect_class: 'read-only',
  };
}

async function protectedEscalation(fx, { id = 'protected-action' } = {}) {
  const deliverable = await createDeliverable(fx.instanceRoot, {
    id: `${fx.work.workId}-${id}`,
    type: 'governance',
    state: 'draft',
    created_at: BEFORE,
    payload_ref: `inline://${id}`,
    workId: fx.work.workId,
    content: 'protected resume authority',
    origin: { kind: 'MANUAL' },
  });
  fx.deliverables.set(deliverable.id, deliverable);
  const review = await createReview(fx.instanceRoot, {
    id: `${deliverable.id}-review`,
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'protected-resume' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const protectedOperation = {
    operationId: 'external.publish',
    scope: 'client-output',
    deliverableId: deliverable.id,
    reviewRequired: true,
    humanRequired: true,
  };
  const escalation = await createHumanEscalation({
    instanceRoot: fx.instanceRoot,
    escalation_id: `${fx.job.job_id}-escalation`,
    continuation_request: {
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      envelope: fx.envelope,
      job_id: fx.job.job_id,
      execution_id: fx.execution.execution_id,
      requested: requested(),
      protected_operation: protectedOperation,
      human_action_refs: ['evaluation:completed-human-action'],
      now: () => NOW,
    },
    now: () => NOW,
  });
  const authorization = await evaluateExecutionAuthorization({
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    protectedOperationRef: protectedOperation,
    readinessProjection: Object.freeze({ schemaVersion: 1, workId: fx.work.workId, status: 'READY' }),
    readinessRef: `readiness:${fx.work.workId}:protected`,
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
  assert.equal(authorization.allowed, true);
  return { escalation, authorization, protectedOperation };
}

test('P9-WU3 persists immutable client-bound escalation from canonical ESCALATE', async () => {
  const fx = await fixture();
  try {
    const { escalation } = await protectedEscalation(fx);
    const persisted = await readHumanEscalation(fx.instanceRoot, escalation.escalation_id);
    assert.deepEqual(persisted, escalation);
    assert.equal(escalation.client_id, fx.client_id);
    assert.equal(escalation.continuation_decision.decision, 'ESCALATE');
    assert.equal(escalation.required_human_action, 'PROVIDE_CANONICAL_AUTHORIZATION');
    assert.equal(escalation.authority_granted, false);
    assert.equal(Object.isFrozen(escalation), true);
    assert.ok(escalation.record_fingerprint);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU3 Human Action completion alone cannot resume; valid canonical authorization re-enters governed continuation', async () => {
  const fx = await fixture();
  try {
    const { escalation, authorization } = await protectedEscalation(fx);
    const paused = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      now: () => NOW,
    });
    assert.equal(paused.outcome, AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED);
    assert.equal(paused.reason_code, AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_REQUIRED);
    assert.equal(paused.continuation.decision, 'ESCALATE');

    const resumed = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(resumed.outcome, AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED);
    assert.equal(resumed.continuation.kind, 'creatio-governed-continuation-decision/v1');
    assert.equal(resumed.continuation.decision, 'CONTINUE');
    assert.equal(resumed.authority_granted, false);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU3 rejects fabricated, wrong-scope, and wrong-client authorization', async () => {
  const fx = await fixture();
  const other = await fixture({ prefix: 'p9-wu3-other' });
  try {
    const { escalation, authorization } = await protectedEscalation(fx);
    const fabricated = { ...authorization };
    const invalid = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: fabricated,
      now: () => NOW,
    });
    assert.equal(invalid.outcome, AUTHORIZED_RESUME_OUTCOMES.DENY);
    assert.equal(invalid.reason_code, AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_INVALID);

    const wrongScope = await canonicalAuthorization(fx, {
      operationId: 'external.other',
      scope: 'other-scope',
      deliverableId: `${fx.work.workId}-wrong-scope`,
      readinessRef: 'readiness:wrong-scope',
    });
    const scopeDenied = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: wrongScope.authorization,
      now: () => NOW,
    });
    assert.equal(scopeDenied.reason_code, AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_MISMATCH);

    const otherAuthority = await canonicalAuthorization(other, {
      operationId: 'external.publish',
      scope: 'client-output',
      deliverableId: `${other.work.workId}-wrong-client`,
      readinessRef: 'readiness:wrong-client',
    });
    const clientDenied = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: otherAuthority.authorization,
      now: () => NOW,
    });
    assert.equal(clientDenied.outcome, AUTHORIZED_RESUME_OUTCOMES.DENY);
    assert.equal(clientDenied.reason_code, AUTHORIZED_RESUME_REASON_CODES.AUTHORIZATION_MISMATCH);
  } finally {
    await fx.dispose();
    await other.dispose();
  }
});

test('P9-WU3 rejects wrong client, expired envelope, and copied/expanded envelope', async () => {
  const fx = await fixture();
  try {
    const { escalation, authorization } = await protectedEscalation(fx);
    const wrongClient = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: 'wrong-client',
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(wrongClient.reason_code, AUTHORIZED_RESUME_REASON_CODES.CLIENT_MISMATCH);

    const expired = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => AFTER,
    });
    assert.equal(expired.reason_code, AUTHORIZED_RESUME_REASON_CODES.ENVELOPE_DENIED);

    const copiedExpanded = {
      ...fx.envelope,
      permitted_actions: [...fx.envelope.permitted_actions, 'publish'],
    };
    const copied = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: copiedExpanded,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(copied.reason_code, AUTHORIZED_RESUME_REASON_CODES.ENVELOPE_DENIED);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU3 fails stale after Execution change and stops after cancellation', async () => {
  const fx = await fixture();
  const cancelled = await fixture({ prefix: 'p9-wu3-cancelled' });
  try {
    const first = await protectedEscalation(fx);
    await recordExecutionTransition({
      instanceRoot: fx.instanceRoot,
      executionId: fx.execution.execution_id,
      event: 'external-state-changed',
      now: () => '2026-09-28T17:01:00.000Z',
    });
    const stale = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: first.escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: first.authorization,
      now: () => NOW,
    });
    assert.equal(stale.outcome, AUTHORIZED_RESUME_OUTCOMES.DENY);
    assert.equal(stale.reason_code, AUTHORIZED_RESUME_REASON_CODES.ESCALATION_STALE);

    const second = await protectedEscalation(cancelled);
    await transitionJobStatus(cancelled.instanceRoot, cancelled.job.job_id, 'cancelled', {
      client_id: cancelled.client_id,
      now: () => '2026-09-28T17:01:00.000Z',
    });
    const stopped = await evaluateAuthorizedResume({
      instanceRoot: cancelled.instanceRoot,
      client_id: cancelled.client_id,
      escalation_id: second.escalation.escalation_id,
      envelope: cancelled.envelope,
      protected_authorization: second.authorization,
      now: () => NOW,
    });
    assert.equal(stopped.outcome, AUTHORIZED_RESUME_OUTCOMES.STOP);
    assert.equal(stopped.continuation.decision, 'STOP');
  } finally {
    await fx.dispose();
    await cancelled.dispose();
  }
});

test('P9-WU6 authorized resume re-evaluates newer PAUSE and Human Action cannot clear it', async () => {
  const fx = await fixture({ prefix: 'p9-wu6-resume-pause' });
  try {
    const { escalation, authorization } = await protectedEscalation(fx);
    await transitionJobStatus(fx.instanceRoot, fx.job.job_id, 'blocked', {
      client_id: fx.client_id,
      now: () => '2026-09-28T17:01:00.000Z',
    });

    const result = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });

    assert.equal(result.outcome, AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED);
    assert.equal(result.reason_code, AUTHORIZED_RESUME_REASON_CODES.CONTINUATION_PAUSED);
    assert.equal(result.continuation.decision, 'PAUSE');
  } finally {
    await fx.dispose();
  }
});

test('P9-WU6 authorized resume cannot override newer STOP or CANCEL', async () => {
  const stopped = await fixture({ prefix: 'p9-wu6-resume-stop' });
  const cancelled = await fixture({ prefix: 'p9-wu6-resume-cancel' });
  try {
    const stopEscalation = await protectedEscalation(stopped);
    await transitionJobStatus(stopped.instanceRoot, stopped.job.job_id, 'finished', {
      client_id: stopped.client_id,
      now: () => '2026-09-28T17:01:00.000Z',
    });
    const stopResult = await evaluateAuthorizedResume({
      instanceRoot: stopped.instanceRoot,
      client_id: stopped.client_id,
      escalation_id: stopEscalation.escalation.escalation_id,
      envelope: stopped.envelope,
      protected_authorization: stopEscalation.authorization,
      now: () => NOW,
    });
    assert.equal(stopResult.outcome, AUTHORIZED_RESUME_OUTCOMES.STOP);
    assert.equal(stopResult.continuation.decision, 'STOP');

    const cancelEscalation = await protectedEscalation(cancelled);
    await transitionJobStatus(cancelled.instanceRoot, cancelled.job.job_id, 'cancelled', {
      client_id: cancelled.client_id,
      now: () => '2026-09-28T17:01:00.000Z',
    });
    const cancelResult = await evaluateAuthorizedResume({
      instanceRoot: cancelled.instanceRoot,
      client_id: cancelled.client_id,
      escalation_id: cancelEscalation.escalation.escalation_id,
      envelope: cancelled.envelope,
      protected_authorization: cancelEscalation.authorization,
      now: () => NOW,
    });
    assert.equal(cancelResult.outcome, AUTHORIZED_RESUME_OUTCOMES.STOP);
    assert.equal(cancelResult.continuation.decision, 'STOP');
  } finally {
    await stopped.dispose();
    await cancelled.dispose();
  }
});

test('P9-WU3 unresolved ambiguous side effect remains paused', async () => {
  const fx = await fixture({ prefix: 'p9-wu3-side-effect', adapter: 'external-adapter' });
  try {
    await claimExecutionSideEffect({
      instanceRoot: fx.instanceRoot,
      executionId: fx.execution.execution_id,
      now: () => NOW,
    });
    const escalation = await createHumanEscalation({
      instanceRoot: fx.instanceRoot,
      escalation_id: 'ambiguous-side-effect-escalation',
      continuation_request: {
        instanceRoot: fx.instanceRoot,
        client_id: fx.client_id,
        envelope: fx.envelope,
        job_id: fx.job.job_id,
        execution_id: fx.execution.execution_id,
        requested: requested(),
        now: () => NOW,
      },
      now: () => NOW,
    });
    const result = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      now: () => NOW,
    });
    assert.equal(result.outcome, AUTHORIZED_RESUME_OUTCOMES.REMAIN_PAUSED);
    assert.equal(result.continuation.decision, 'ESCALATE');
    assert.equal(result.continuation.reason_code, 'AMBIGUOUS_SIDE_EFFECT');
  } finally {
    await fx.dispose();
  }
});

test('P9-WU3 authorized resume is single-consumption and source records remain unchanged', async () => {
  const fx = await fixture({ prefix: 'p9-wu3-replay' });
  try {
    const { escalation, authorization } = await protectedEscalation(fx);
    const before = {
      job: await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
      work: await getWork(fx.instanceRoot, fx.work.workId),
      execution: await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id),
      envelope: JSON.stringify(fx.envelope),
    };
    const first = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(first.outcome, AUTHORIZED_RESUME_OUTCOMES.RESUME_ALLOWED);

    const replay = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(replay.outcome, AUTHORIZED_RESUME_OUTCOMES.DENY);
    assert.equal(replay.reason_code, AUTHORIZED_RESUME_REASON_CODES.ESCALATION_REPLAYED);
    assert.deepEqual(await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }), before.job);
    assert.deepEqual(await getWork(fx.instanceRoot, fx.work.workId), before.work);
    assert.deepEqual(await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id), before.execution);
    assert.equal(JSON.stringify(fx.envelope), before.envelope);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU3 rejects tampered durable escalation records', async () => {
  const fx = await fixture({ prefix: 'p9-wu3-tamper' });
  try {
    const { escalation, authorization } = await protectedEscalation(fx);
    const path = join(fx.instanceRoot, HUMAN_ESCALATION_STORAGE_DIR, `${escalation.escalation_id}.json`);
    const raw = JSON.parse(await readFile(path, 'utf8'));
    raw.protected_operation.scope = 'expanded-scope';
    await writeFile(path, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
    assert.equal(await readHumanEscalation(fx.instanceRoot, escalation.escalation_id), null);
    const denied = await evaluateAuthorizedResume({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      escalation_id: escalation.escalation_id,
      envelope: fx.envelope,
      protected_authorization: authorization,
      now: () => NOW,
    });
    assert.equal(denied.reason_code, AUTHORIZED_RESUME_REASON_CODES.ESCALATION_INVALID);
  } finally {
    await fx.dispose();
  }
});
