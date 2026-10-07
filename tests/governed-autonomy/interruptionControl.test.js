import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createJob,
  correlateJobExecution,
  transitionJobStatus,
} from '../../src/agency-operations/jobControl.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import {
  GOVERNED_CONTINUATION_DECISIONS,
  decideGovernedContinuation,
} from '../../src/governed-autonomy/governed-continuation.js';
import {
  INTERRUPTION_CONTROL_REASON_CODES,
  INTERRUPTION_CONTROL_STATES,
  evaluateInterruptionControl,
} from '../../src/governed-autonomy/interruption-control.js';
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
  recordExecutionFailure,
} from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T18:00:00.000Z';
const BEFORE = '2026-09-28T17:00:00.000Z';
const AFTER = '2026-09-28T20:00:00.000Z';

async function canonicalEnvelopeAuthority(fx) {
  const deliverable = await createDeliverable(fx.instanceRoot, {
    id: 'p9-wu6-envelope-authority',
    type: 'governance',
    state: 'draft',
    created_at: BEFORE,
    payload_ref: 'inline://p9-wu6-envelope-authority',
    workId: fx.work.workId,
    content: 'authorize governed autonomy envelope',
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(fx.instanceRoot, {
    id: 'p9-wu6-envelope-authority-review',
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'p9-wu6-envelope-authority' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const protectedOperationRef = {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: deliverable.id,
    reviewRequired: true,
    humanRequired: true,
  };
  return evaluateExecutionAuthorization({
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    protectedOperationRef,
    readinessProjection: Object.freeze({ schemaVersion: 1, workId: fx.work.workId, status: 'READY' }),
    readinessRef: 'readiness:p9-wu6-envelope',
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
}

async function fixture({ adapter = null } = {}) {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p9wu6-'));
  const identity = buildClientIdentity({ client: { name: 'P9 WU6 Client' }, now: () => NOW });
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
  await writeFile(join(historyDir, deriveIntakeRunFilename(intakeBuild.record)), `${JSON.stringify(intakeBuild.record, null, 2)}\n`, 'utf8');

  let work = await createWork(instanceRoot, { workId: 'p9-wu6-work', title: 'P9 WU6' }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => NOW });
  let job = await createJob(instanceRoot, {
    job_id: 'p9-wu6-job',
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });
  const claim = await claimExecution({
    instanceRoot,
    request: {
      interface_version: 'test/v1',
      execution_identity: {
        execution_id: 'exec-p9-wu6',
        build_ref: 'build:p9-wu6',
        work_id: work.workId,
        work_revision: work.revision,
      },
      client_identity: { client_slug: identity.slug },
      admission_proof: {
        authorization_evidence_ref: 'approval:p9-wu6',
        admission_marker: 'admitted:p9-wu6',
        correlation_key: 'corr:p9-wu6',
      },
      execution_binding: { executor: 'test-executor', adapter },
      session_requirement: { session_correlation: 'session:p9-wu6' },
      retry_correlation: { idempotency_key: 'idem:p9-wu6' },
    },
    now: () => NOW,
  });
  job = await correlateJobExecution(instanceRoot, job.job_id, claim.record.execution_id, {
    client_id: identity.slug,
    now: () => NOW,
  });
  const fx = {
    instanceRoot,
    client_id: identity.slug,
    work,
    job,
    execution: claim.record,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };
  const authority = await canonicalEnvelopeAuthority(fx);
  assert.equal(authority.allowed, true);
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority,
    envelope: {
      envelope_id: 'p9-wu6-envelope',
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

function controlRequest(fx, overrides = {}) {
  return {
    instanceRoot: fx.instanceRoot,
    client_id: fx.client_id,
    envelope: fx.envelope,
    job_id: fx.job.job_id,
    execution_id: fx.execution.execution_id,
    now: () => NOW,
    ...overrides,
  };
}

function continuationRequest(fx, overrides = {}) {
  return {
    ...controlRequest(fx),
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

test('P9-WU6 returns CLEAR and preserves source records', async () => {
  const fx = await fixture();
  try {
    const beforeWork = await getWork(fx.instanceRoot, fx.work.workId);
    const beforeExecution = await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id);
    const control = await evaluateInterruptionControl(controlRequest(fx));
    assert.equal(control.state, INTERRUPTION_CONTROL_STATES.CLEAR);
    assert.equal(control.reason_code, INTERRUPTION_CONTROL_REASON_CODES.CLEAR);
    assert.equal(control.authority_granted, false);
    assert.equal(Object.isFrozen(control), true);
    assert.equal(typeof control.integrity_fingerprint, 'string');
    assert.deepEqual(await getWork(fx.instanceRoot, fx.work.workId), beforeWork);
    assert.deepEqual(await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id), beforeExecution);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU6 preserves distinct PAUSE, STOP, and CANCEL semantics with deterministic precedence', async () => {
  const paused = await fixture();
  try {
    paused.job = await transitionJobStatus(paused.instanceRoot, paused.job.job_id, 'blocked', {
      client_id: paused.client_id,
      now: () => NOW,
    });
    const pauseControl = await evaluateInterruptionControl(controlRequest(paused));
    assert.equal(pauseControl.state, INTERRUPTION_CONTROL_STATES.PAUSED);
    assert.equal(pauseControl.reason_code, INTERRUPTION_CONTROL_REASON_CODES.JOB_BLOCKED);
    const continuation = await decideGovernedContinuation(continuationRequest(paused));
    assert.equal(continuation.decision, GOVERNED_CONTINUATION_DECISIONS.PAUSE);
  } finally {
    await paused.dispose();
  }

  const stopped = await fixture();
  try {
    const stopControl = await evaluateInterruptionControl(controlRequest(stopped, { triggered_stop_conditions: ['operator-stop'] }));
    assert.equal(stopControl.state, INTERRUPTION_CONTROL_STATES.STOPPED);
    const continuation = await decideGovernedContinuation(continuationRequest(stopped, { triggered_stop_conditions: ['operator-stop'] }));
    assert.equal(continuation.decision, GOVERNED_CONTINUATION_DECISIONS.STOP);
  } finally {
    await stopped.dispose();
  }

  const cancelled = await fixture();
  try {
    cancelled.job = await transitionJobStatus(cancelled.instanceRoot, cancelled.job.job_id, 'cancelled', {
      client_id: cancelled.client_id,
      now: () => NOW,
    });
    const cancelControl = await evaluateInterruptionControl(controlRequest(cancelled, { triggered_stop_conditions: ['operator-stop'] }));
    assert.equal(cancelControl.state, INTERRUPTION_CONTROL_STATES.CANCELLED);
    assert.equal(cancelControl.reason_code, INTERRUPTION_CONTROL_REASON_CODES.JOB_CANCELLED);
    const continuation = await decideGovernedContinuation(continuationRequest(cancelled));
    assert.equal(continuation.decision, GOVERNED_CONTINUATION_DECISIONS.STOP);
  } finally {
    await cancelled.dispose();
  }
});

test('P9-WU6 fails closed for wrong client, stale evidence, tampering, and mismatched execution', async () => {
  const fx = await fixture();
  try {
    const wrongClient = await evaluateInterruptionControl(controlRequest(fx, { client_id: 'wrong-client' }));
    assert.equal(wrongClient.state, INTERRUPTION_CONTROL_STATES.DENY);
    assert.equal(wrongClient.reason_code, INTERRUPTION_CONTROL_REASON_CODES.ENVELOPE_DENIED);

    const clear = await evaluateInterruptionControl(controlRequest(fx));
    const tampered = structuredClone(clear);
    tampered.state = INTERRUPTION_CONTROL_STATES.PAUSED;
    const tamperCheck = await evaluateInterruptionControl(controlRequest(fx, { control_evidence: tampered }));
    assert.equal(tamperCheck.state, INTERRUPTION_CONTROL_STATES.DENY);
    assert.equal(tamperCheck.reason_code, INTERRUPTION_CONTROL_REASON_CODES.CONTROL_EVIDENCE_INVALID);

    await recordExecutionFailure({
      instanceRoot: fx.instanceRoot,
      executionId: fx.execution.execution_id,
      failure: { class: 'provider-transient', message: 'retry later' },
      retryable: true,
      now: () => NOW,
    });
    const stale = await evaluateInterruptionControl(controlRequest(fx, { control_evidence: clear }));
    assert.equal(stale.state, INTERRUPTION_CONTROL_STATES.DENY);
    assert.equal(stale.reason_code, INTERRUPTION_CONTROL_REASON_CODES.CONTROL_EVIDENCE_STALE);

    const other = await claimExecution({
      instanceRoot: fx.instanceRoot,
      request: {
        interface_version: 'test/v1',
        execution_identity: {
          execution_id: 'exec-p9-wu6-other',
          build_ref: 'build:p9-wu6-other',
          work_id: fx.work.workId,
          work_revision: fx.work.revision,
        },
        client_identity: { client_slug: fx.client_id },
        admission_proof: {
          authorization_evidence_ref: 'approval:p9-wu6-other',
          admission_marker: 'admitted:p9-wu6-other',
          correlation_key: 'corr:p9-wu6-other',
        },
        execution_binding: { executor: 'test-executor', adapter: null },
        session_requirement: { session_correlation: 'session:p9-wu6-other' },
        retry_correlation: { idempotency_key: 'idem:p9-wu6-other' },
      },
      now: () => NOW,
    });
    const mismatch = await evaluateInterruptionControl(controlRequest(fx, { execution_id: other.record.execution_id }));
    assert.equal(mismatch.state, INTERRUPTION_CONTROL_STATES.DENY);
    assert.equal(mismatch.reason_code, INTERRUPTION_CONTROL_REASON_CODES.JOB_EXECUTION_MISMATCH);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU6 interruption cannot be bypassed by retry/provider changes and ambiguous side effects remain fail-closed', async () => {
  const retryFx = await fixture();
  try {
    await recordExecutionFailure({
      instanceRoot: retryFx.instanceRoot,
      executionId: retryFx.execution.execution_id,
      failure: { class: 'provider-transient', message: 'retry later' },
      retryable: true,
      now: () => NOW,
    });
    const retryControl = await evaluateInterruptionControl(controlRequest(retryFx));
    assert.equal(retryControl.state, INTERRUPTION_CONTROL_STATES.PAUSED);
    const retryContinuation = await decideGovernedContinuation(continuationRequest(retryFx));
    assert.equal(retryContinuation.decision, GOVERNED_CONTINUATION_DECISIONS.PAUSE);
    const providerChange = await decideGovernedContinuation(continuationRequest(retryFx, {
      requested: {
        capability: 'execution.continue',
        action: 'advance-step',
        provider: 'other-provider',
        model: 'other-model',
        side_effect_class: 'read-only',
      },
    }));
    assert.notEqual(providerChange.decision, GOVERNED_CONTINUATION_DECISIONS.CONTINUE);
  } finally {
    await retryFx.dispose();
  }

  const ambiguousFx = await fixture({ adapter: 'opensquad' });
  try {
    await claimExecutionSideEffect({
      instanceRoot: ambiguousFx.instanceRoot,
      executionId: ambiguousFx.execution.execution_id,
      now: () => NOW,
    });
    const control = await evaluateInterruptionControl(controlRequest(ambiguousFx));
    assert.equal(control.state, INTERRUPTION_CONTROL_STATES.DENY);
    assert.equal(control.reason_code, INTERRUPTION_CONTROL_REASON_CODES.AMBIGUOUS_SIDE_EFFECT);
    const continuation = await decideGovernedContinuation(continuationRequest(ambiguousFx));
    assert.equal(continuation.decision, GOVERNED_CONTINUATION_DECISIONS.ESCALATE);
  } finally {
    await ambiguousFx.dispose();
  }
});
