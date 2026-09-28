import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
  GOVERNED_CONTINUATION_DECISIONS,
  GOVERNED_CONTINUATION_REASON_CODES,
  decideGovernedContinuation,
} from '../../src/governed-autonomy/governed-continuation.js';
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
} from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T16:30:00.000Z';
const BEFORE = '2026-09-28T15:30:00.000Z';
const AFTER = '2026-09-28T18:30:00.000Z';

async function canonicalAuthorization(fx, {
  operationId,
  scope,
  deliverableId,
  readinessRef,
  criterion,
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
    criteria: [{ id: criterion }],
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
  return { authorization, protectedOperationRef };
}

async function fixture({ workStatus = 'active', jobStatus = 'running', adapter = null } = {}) {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p9wu2-'));
  const identity = buildClientIdentity({ client: { name: 'P9 WU2 Client' }, now: () => NOW });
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

  let work = await createWork(instanceRoot, { workId: 'p9-continuation-work', title: 'P9 continuation' }, { now: () => BEFORE });
  if (workStatus !== 'planned') {
    work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => NOW });
  }
  if (workStatus !== 'planned' && workStatus !== 'active') {
    work = await transitionWork(instanceRoot, work.workId, workStatus, { now: () => NOW });
  }

  let job = await createJob(instanceRoot, {
    job_id: 'p9-continuation-job',
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => NOW });
  if (jobStatus !== 'received') {
    job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => NOW });
  }
  if (jobStatus !== 'received' && jobStatus !== 'scheduled') {
    job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });
  }
  if (!['received', 'scheduled', 'running'].includes(jobStatus)) {
    job = await transitionJobStatus(instanceRoot, job.job_id, jobStatus, { client_id: identity.slug, now: () => NOW });
  }

  const executionClaim = await claimExecution({
    instanceRoot,
    request: {
      interface_version: 'test/v1',
      execution_identity: {
        execution_id: 'exec-p9-wu2',
        build_ref: 'build:p9-wu2-test',
        work_id: work.workId,
        work_revision: work.revision,
      },
      client_identity: { client_slug: identity.slug },
      admission_proof: {
        authorization_evidence_ref: 'approval:p9-wu2-test',
        admission_marker: 'admitted:p9-wu2-test',
        correlation_key: 'corr:p9-wu2-test',
      },
      execution_binding: { executor: 'test-executor', adapter },
      session_requirement: { session_correlation: 'session:p9-wu2-test' },
      retry_correlation: { idempotency_key: 'idem:p9-wu2-test' },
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
    intake: intakeBuild.record,
    work,
    job,
    execution,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };

  const envelopeAuthority = await canonicalAuthorization(fx, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: 'p9-wu2-envelope-authority',
    readinessRef: 'readiness:p9-wu2-envelope',
    criterion: 'p9-wu2-envelope-authority',
  });
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: envelopeAuthority.authorization,
    envelope: {
      envelope_id: 'p9-wu2-envelope',
      envelope_version: 1,
      client_id: identity.slug,
      permitted_capabilities: ['execution.continue'],
      permitted_actions: ['advance-step'],
      provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }],
      side_effect_classes: ['read-only'],
      valid_from: BEFORE,
      expires_at: AFTER,
      usage_limits: { max_invocations: 10, max_total_tokens: 10000 },
      stop_conditions: ['operator-stop', 'work-paused'],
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

test('P9-WU2 returns deterministic CONTINUE for valid bounded authority without mutating sources', async () => {
  const fx = await fixture();
  try {
    const before = {
      job: await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
      work: await getWork(fx.instanceRoot, fx.work.workId),
      execution: await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id),
      envelope: JSON.stringify(fx.envelope),
    };
    const first = await decideGovernedContinuation(requestFor(fx));
    const second = await decideGovernedContinuation(requestFor(fx));

    assert.equal(first.decision, GOVERNED_CONTINUATION_DECISIONS.CONTINUE);
    assert.equal(first.reason_code, GOVERNED_CONTINUATION_REASON_CODES.AUTHORIZED);
    assert.equal(first.authority_granted, false);
    assert.deepEqual(second, first);
    assert.equal(Object.isFrozen(first), true);
    assert.equal(Object.isFrozen(first.evidence), true);
    assert.deepEqual(await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }), before.job);
    assert.deepEqual(await getWork(fx.instanceRoot, fx.work.workId), before.work);
    assert.deepEqual(await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id), before.execution);
    assert.equal(JSON.stringify(fx.envelope), before.envelope);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU2 fails closed for expired envelope and wrong client', async () => {
  const fx = await fixture();
  try {
    const expired = await decideGovernedContinuation(requestFor(fx, { now: () => AFTER }));
    assert.equal(expired.decision, GOVERNED_CONTINUATION_DECISIONS.DENY);
    assert.equal(expired.reason_code, GOVERNED_CONTINUATION_REASON_CODES.ENVELOPE_DENIED);

    const wrongClient = await decideGovernedContinuation(requestFor(fx, { client_id: 'wrong-client' }));
    assert.equal(wrongClient.decision, GOVERNED_CONTINUATION_DECISIONS.DENY);
    assert.equal(wrongClient.reason_code, GOVERNED_CONTINUATION_REASON_CODES.ENVELOPE_DENIED);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU2 denies action/provider/model scope violations and attempted envelope expansion', async () => {
  const fx = await fixture();
  try {
    for (const requested of [
      { ...requestFor(fx).requested, action: 'publish' },
      { ...requestFor(fx).requested, provider: 'other-provider' },
      { ...requestFor(fx).requested, model: 'other-model' },
    ]) {
      const result = await decideGovernedContinuation(requestFor(fx, { requested }));
      assert.equal(result.decision, GOVERNED_CONTINUATION_DECISIONS.DENY);
      assert.equal(result.reason_code, GOVERNED_CONTINUATION_REASON_CODES.ENVELOPE_DENIED);
    }

    const expanded = {
      ...fx.envelope,
      permitted_actions: [...fx.envelope.permitted_actions, 'publish'],
    };
    const expansionAttempt = await decideGovernedContinuation(requestFor(fx, {
      envelope: expanded,
      requested: { ...requestFor(fx).requested, action: 'publish' },
    }));
    assert.equal(expansionAttempt.decision, GOVERNED_CONTINUATION_DECISIONS.DENY);
    assert.equal(expansionAttempt.reason_code, GOVERNED_CONTINUATION_REASON_CODES.ENVELOPE_DENIED);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU2 enforces paused/cancelled Work and blocked/cancelled Job states', async () => {
  const cases = [
    [{ workStatus: 'paused' }, GOVERNED_CONTINUATION_DECISIONS.PAUSE, GOVERNED_CONTINUATION_REASON_CODES.WORK_PAUSED],
    [{ workStatus: 'cancelled' }, GOVERNED_CONTINUATION_DECISIONS.STOP, GOVERNED_CONTINUATION_REASON_CODES.WORK_CANCELLED],
    [{ jobStatus: 'blocked' }, GOVERNED_CONTINUATION_DECISIONS.PAUSE, GOVERNED_CONTINUATION_REASON_CODES.JOB_BLOCKED],
    [{ jobStatus: 'cancelled' }, GOVERNED_CONTINUATION_DECISIONS.STOP, GOVERNED_CONTINUATION_REASON_CODES.JOB_CANCELLED],
  ];
  for (const [fixtureOptions, expectedDecision, expectedReason] of cases) {
    const fx = await fixture(fixtureOptions);
    try {
      const result = await decideGovernedContinuation(requestFor(fx));
      assert.equal(result.decision, expectedDecision);
      assert.equal(result.reason_code, expectedReason);
    } finally {
      await fx.dispose();
    }
  }
});

test('P9-WU2 returns STOP for an explicit active envelope stop condition', async () => {
  const fx = await fixture();
  try {
    const result = await decideGovernedContinuation(requestFor(fx, {
      triggered_stop_conditions: ['operator-stop'],
    }));
    assert.equal(result.decision, GOVERNED_CONTINUATION_DECISIONS.STOP);
    assert.equal(result.reason_code, GOVERNED_CONTINUATION_REASON_CODES.STOP_CONDITION_TRIGGERED);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU2 escalates ambiguous side effects and does not reconcile or mutate the journal', async () => {
  const fx = await fixture({ adapter: 'external-test-adapter' });
  try {
    await claimExecutionSideEffect({
      instanceRoot: fx.instanceRoot,
      executionId: fx.execution.execution_id,
      now: () => NOW,
    });
    const before = await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id);
    const result = await decideGovernedContinuation(requestFor(fx));
    const after = await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id);

    assert.equal(result.decision, GOVERNED_CONTINUATION_DECISIONS.ESCALATE);
    assert.equal(result.reason_code, GOVERNED_CONTINUATION_REASON_CODES.AMBIGUOUS_SIDE_EFFECT);
    assert.deepEqual(after, before);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU2 treats Human Action as evidence only and escalates protected work without canonical authorization', async () => {
  const fx = await fixture();
  try {
    const protectedOperation = {
      operationId: 'external.publish',
      scope: 'client-output',
      deliverableId: 'required-protected-deliverable',
      reviewRequired: true,
      humanRequired: true,
    };
    const result = await decideGovernedContinuation(requestFor(fx, {
      protected_operation: protectedOperation,
      human_action_refs: ['human-action:pending-review'],
    }));

    assert.equal(result.decision, GOVERNED_CONTINUATION_DECISIONS.ESCALATE);
    assert.equal(result.reason_code, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_REQUIRED);
    assert.deepEqual(result.evidence.human_action_refs, ['human-action:pending-review']);
    assert.equal(result.evidence.protected_authorization, null);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU2 accepts only exact canonical protected-operation authorization', async () => {
  const fx = await fixture();
  try {
    const protectedAuthority = await canonicalAuthorization(fx, {
      operationId: 'external.publish',
      scope: 'client-output',
      deliverableId: 'p9-wu2-protected-operation',
      readinessRef: 'readiness:p9-wu2-protected',
      criterion: 'p9-wu2-protected-authority',
    });
    const result = await decideGovernedContinuation(requestFor(fx, {
      protected_operation: protectedAuthority.protectedOperationRef,
      protected_authorization: protectedAuthority.authorization,
      human_action_refs: ['human-action:already-resolved'],
    }));
    assert.equal(result.decision, GOVERNED_CONTINUATION_DECISIONS.CONTINUE);
    assert.equal(result.reason_code, GOVERNED_CONTINUATION_REASON_CODES.AUTHORIZED);
    assert.equal(result.evidence.protected_authorization.canonical, true);

    const fabricated = { ...protectedAuthority.authorization };
    const denied = await decideGovernedContinuation(requestFor(fx, {
      protected_operation: protectedAuthority.protectedOperationRef,
      protected_authorization: fabricated,
    }));
    assert.equal(denied.decision, GOVERNED_CONTINUATION_DECISIONS.DENY);
    assert.equal(denied.reason_code, GOVERNED_CONTINUATION_REASON_CODES.PROTECTED_AUTHORIZATION_INVALID);
  } finally {
    await fx.dispose();
  }
});
