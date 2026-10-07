import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import {
  correlateJobExecution,
  createJob,
  JOB_ERROR_CODES,
} from '../../src/agency-operations/jobControl.js';
import {
  getAuditCorrelationForJob,
  getCostUsageForJob,
  getHumanActionQueueForJob,
  getHumanApprovalQueueForJob,
  getOperatorStateForJob,
  OPERATOR_CONTROL_ERROR_CODES,
} from '../../src/agency-operations/operatorControl.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createWork } from '../../src/product-operations/workModel.js';
import {
  createDeliverable,
  updateDeliverable,
} from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createQaAssessment } from '../../src/product-operations/qaModel.js';
import { startEvaluationDryRun } from '../../src/product-operations/agencyEvaluationHarness.js';
import { openEvaluationRun } from '../../src/product-operations/agencyEvaluationRun.js';
import {
  claimExecution,
  claimExecutionSideEffect,
  commitExecutionSideEffect,
  completeExecution,
  recordExecutionFailure,
  startExecutionAttempt,
} from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T12:00:00.000Z';
const LATER = '2026-09-28T12:05:00.000Z';
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const intelligenceRoot = join(repoRoot, 'studio', 'studio-intelligence');

async function fixture(clientName = 'Operator Client') {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p8-operator-'));
  const identity = buildClientIdentity({ client: { name: clientName }, now: () => NOW });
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

  const work = await createWork(
    instanceRoot,
    { title: 'Operator Work', workId: 'operator-work-0001' },
    { now: () => NOW },
  );
  const job = await createJob(instanceRoot, {
    job_id: 'operator-job-0001',
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => NOW });

  return {
    instanceRoot,
    client_id: identity.slug,
    work,
    job,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };
}

async function createBoundDeliverable(fx, { id = 'operator-deliverable-001' } = {}) {
  return createDeliverable(fx.instanceRoot, {
    id,
    type: 'creative',
    workId: fx.work.workId,
    content: `candidate:${id}`,
    state: 'draft',
    created_at: NOW,
    payload_ref: `inline://${id}`,
    origin: { kind: 'MANUAL' },
    metadata: { service_id: 'brand-strategy' },
  }, { now: () => NOW });
}

async function createCorrelatedExecution(fx, executionId, { adapter = null } = {}) {
  await claimExecution({
    instanceRoot: fx.instanceRoot,
    request: {
      interface_version: 'test/v1',
      execution_identity: {
        execution_id: executionId,
        build_ref: `build:${executionId}`,
        work_id: fx.work.workId,
        work_revision: fx.work.revision,
      },
      client_identity: { client_slug: fx.client_id },
      admission_proof: {
        authorization_evidence_ref: `authorization:${executionId}`,
        admission_marker: 'admitted:test',
        correlation_key: `corr:${executionId}`,
      },
      execution_binding: { executor: 'test-executor', adapter },
      session_requirement: { session_correlation: `session:${executionId}` },
      retry_correlation: { idempotency_key: `idem:${executionId}` },
    },
    now: () => NOW,
  });
  await correlateJobExecution(
    fx.instanceRoot,
    fx.job.job_id,
    executionId,
    { client_id: fx.client_id, now: () => LATER },
  );
  return executionId;
}

async function bindDeliverableToExecution(fx, deliverable, executionId, overrides = {}) {
  const path = join(fx.instanceRoot, 'records', 'deliverables', `${deliverable.id}.json`);
  const persisted = JSON.parse(await readFile(path, 'utf8'));
  persisted.origin = {
    kind: 'RUNTIME_BUILD',
    buildRef: overrides.buildRef ?? `build:${executionId}`,
  };
  persisted.metadata = {
    ...(persisted.metadata ?? {}),
    execution_id: overrides.executionId ?? executionId,
    correlation_key: overrides.correlationKey ?? `corr:${executionId}`,
  };
  await writeFile(path, `${JSON.stringify(persisted, null, 2)}\n`, 'utf8');
  return persisted;
}

async function createReviewAndQa(fx, deliverable) {
  const review = await createReview(fx.instanceRoot, {
    id: 'operator-review-001',
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'operator-criterion' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'operator-reviewer' },
    summary: 'Current review evidence.',
  }, { now: () => NOW });
  const qa = await createQaAssessment(fx.instanceRoot, {
    id: 'operator-qa-001',
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    checks: [{ id: 'operator-check', result: 'PASS' }],
    findings: [],
    evaluator: { kind: 'rule-engine', ref: 'operator-qa' },
  }, { now: () => NOW });
  return { review, qa };
}

async function openBrandEvaluation(fx) {
  await startEvaluationDryRun({
    instanceRoot: fx.instanceRoot,
    intelligenceRoot,
    taskId: 'gt-brand-strategy-001',
    runId: 'operator-evaluation-001',
    creatorIdentityRef: 'operator-test-creator',
    now: () => NOW,
  });
  return openEvaluationRun({
    instanceRoot: fx.instanceRoot,
    intelligenceRoot,
    runId: 'operator-evaluation-001',
    now: () => LATER,
  });
}

describe('P8 Operator Control', () => {
  test('projects the correct Job without creating authority', async () => {
    const fx = await fixture();
    try {
      const deliverable = await createBoundDeliverable(fx);
      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });

      assert.equal(state.job_id, fx.job.job_id);
      assert.equal(state.client_id, fx.client_id);
      assert.equal(state.status.job, fx.job.status);
      assert.equal(state.status.work, fx.work.status);
      assert.deepEqual(state.status.deliverables, [{ id: deliverable.id, state: deliverable.state, revision: deliverable.revision }]);
      assert.equal(state.authority.source, 'projection-only');
      assert.equal(state.authority.job_status_grants_authority, false);
      assert.equal(state.authority.agent_can_autoapprove, false);
      assert.equal(state.authority.synthetic_human_decisions, false);
      assert.equal(state.authority.human_evaluation_grants_authorization, false);
    } finally {
      await fx.dispose();
    }
  });

  test('fails closed when a Job execution correlation points at the wrong Work', async () => {
    const fx = await fixture();
    try {
      await createWork(
        fx.instanceRoot,
        { title: 'Other Work', workId: 'other-work-0002' },
        { now: () => NOW },
      );
      const jobPath = join(fx.instanceRoot, 'records', 'jobs', `${fx.job.job_id}.json`);
      const persisted = JSON.parse(await readFile(jobPath, 'utf8'));
      persisted.execution_correlations.push({
        execution_id: 'wrong-work-execution',
        correlation_key: null,
        work_id: 'other-work-0002',
        work_revision: 1,
        build_ref: null,
        correlated_at: LATER,
      });
      await writeFile(jobPath, `${JSON.stringify(persisted, null, 2)}\n`, 'utf8');

      await assert.rejects(
        () => getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('fails closed on stale Review evidence', async () => {
    const fx = await fixture();
    try {
      const deliverable = await createBoundDeliverable(fx);
      await createReview(fx.instanceRoot, {
        id: 'stale-review-001',
        deliverableId: deliverable.id,
        deliverableContentIdentity: deliverable.content_identity,
        deliverableRevision: deliverable.revision,
        outcome: 'ACCEPT',
        criteria: [{ id: 'operator-criterion' }],
        findings: [],
        evaluator: { kind: 'human', ref: 'operator-reviewer' },
      }, { now: () => NOW });
      await updateDeliverable(
        fx.instanceRoot,
        deliverable.id,
        { metadata: { service_id: 'brand-strategy', touched: true } },
        { now: () => LATER, expectedRevision: deliverable.revision },
      );

      await assert.rejects(
        () => getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('fails closed on stale QA evidence', async () => {
    const fx = await fixture();
    try {
      const deliverable = await createBoundDeliverable(fx);
      await createQaAssessment(fx.instanceRoot, {
        id: 'stale-qa-001',
        deliverableId: deliverable.id,
        deliverableContentIdentity: deliverable.content_identity,
        deliverableRevision: deliverable.revision,
        checks: [{ id: 'operator-check', result: 'PASS' }],
        findings: [],
        evaluator: { kind: 'rule-engine', ref: 'operator-qa' },
      }, { now: () => NOW });
      await updateDeliverable(
        fx.instanceRoot,
        deliverable.id,
        { metadata: { service_id: 'brand-strategy', touched: true } },
        { now: () => LATER, expectedRevision: deliverable.revision },
      );

      await assert.rejects(
        () => getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('fails closed on corrupt evidence', async () => {
    const fx = await fixture();
    try {
      const deliverable = await createBoundDeliverable(fx);
      await createReview(fx.instanceRoot, {
        id: 'corrupt-review-001',
        deliverableId: deliverable.id,
        deliverableContentIdentity: deliverable.content_identity,
        deliverableRevision: deliverable.revision,
        outcome: 'ACCEPT',
        criteria: [{ id: 'operator-criterion' }],
        findings: [],
        evaluator: { kind: 'human', ref: 'operator-reviewer' },
      }, { now: () => NOW });
      await writeFile(join(fx.instanceRoot, 'records', 'reviews', 'corrupt-review-001.json'), '{not-json', 'utf8');

      await assert.rejects(
        () => getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('preserves strict client isolation', async () => {
    const fx = await fixture();
    try {
      await assert.rejects(
        () => getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: 'another-client' }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );
      await assert.rejects(
        () => getHumanActionQueueForJob(fx.instanceRoot, fx.job.job_id, { client_id: 'another-client' }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('reads Review and QA without mutating either record', async () => {
    const fx = await fixture();
    try {
      const deliverable = await createBoundDeliverable(fx);
      await createReviewAndQa(fx, deliverable);
      const reviewPath = join(fx.instanceRoot, 'records', 'reviews', 'operator-review-001.json');
      const qaPath = join(fx.instanceRoot, 'records', 'qa', 'operator-qa-001.json');
      const beforeReview = await readFile(reviewPath, 'utf8');
      const beforeQa = await readFile(qaPath, 'utf8');

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(state.evidence.reviews[0].freshness, 'CURRENT');
      assert.equal(state.evidence.qa[0].freshness, 'CURRENT');
      assert.equal(await readFile(reviewPath, 'utf8'), beforeReview);
      assert.equal(await readFile(qaPath, 'utf8'), beforeQa);
    } finally {
      await fx.dispose();
    }
  });

  test('projects pending human evaluation as a Human Action, never an approval or authorization', async () => {
    const fx = await fixture();
    try {
      await createBoundDeliverable(fx);
      await openBrandEvaluation(fx);

      const queue = await getHumanActionQueueForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(queue.length, 1);
      assert.deepEqual(queue[0], {
        source: 'evaluation-run',
        action: 'SUBMIT_HUMAN_EVALUATION',
        run_id: 'operator-evaluation-001',
        subject_type: 'service',
        subject_id: 'brand-strategy',
        grader_id: 'brand-human-decision',
        role_id: null,
        state: 'pending',
      });
      for (const forbidden of ['approval', 'authorization', 'decision', 'decision_state', 'blocking']) {
        assert.equal(Object.hasOwn(queue[0], forbidden), false, `Human Action must not synthesize ${forbidden}`);
      }

      const compatibilityQueue = await getHumanApprovalQueueForJob(
        fx.instanceRoot,
        fx.job.job_id,
        { client_id: fx.client_id },
      );
      assert.deepEqual(compatibilityQueue, queue);

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.deepEqual(state.pending_human_actions, queue);
      assert.equal(Object.hasOwn(state, 'pending_human_decisions'), false);
      assert.equal(state.authority.synthetic_human_decisions, false);
      assert.equal(state.authority.human_evaluation_grants_authorization, false);
      assert.ok(state.blockers.includes('human-action-pending:operator-evaluation-001:brand-human-decision'));
    } finally {
      await fx.dispose();
    }
  });

  test('rejects corrupt evaluation manifests instead of synthesizing a human action', async () => {
    const fx = await fixture();
    try {
      await createBoundDeliverable(fx);
      const runDir = join(fx.instanceRoot, 'records', 'evaluations', 'runs', 'corrupt-evaluation-001');
      await mkdir(runDir, { recursive: true });
      await writeFile(join(runDir, 'run.json'), JSON.stringify({
        schemaVersion: 1,
        runId: 'corrupt-evaluation-001',
        taskId: 'gt-brand-strategy-001',
        subjectType: 'service',
        subjectId: 'brand-strategy',
        serviceId: 'brand-strategy',
        loopId: null,
        status: 'COLLECTING',
        expectedGraders: [{
          graderId: 'brand-human-decision',
          graderType: 'human',
          roleId: 'creative-director',
          status: 'PENDING',
          resultId: 'impossible-result',
        }],
      }), 'utf8');

      await assert.rejects(
        () => getHumanActionQueueForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('projects a failed execution as non-retryable operational state', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-failed');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_FATAL', stage: 'runtime', detail: 'fatal test failure' },
        retryable: false,
        now: () => LATER,
      });

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      const recovery = state.recovery_retry[0];
      assert.equal(recovery.state, 'failed');
      assert.equal(recovery.retryable, false);
      assert.equal(recovery.resumable, false);
      assert.equal(recovery.blocked_reason, 'terminal-operational-failure');
      assert.equal(recovery.first_failure.failure_code, 'CREATIO_TEST_FATAL');
      assert.equal(recovery.attempts[0].outcome, 'failed');
    } finally {
      await fx.dispose();
    }
  });

  test('projects a retryable interruption without starting another attempt', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-retryable');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_INTERRUPTION', stage: 'runtime', detail: 'retryable interruption' },
        retryable: true,
        now: () => LATER,
      });

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      const recovery = state.recovery_retry[0];
      assert.equal(recovery.state, 'retryable');
      assert.equal(recovery.retryable, true);
      assert.equal(recovery.resumable, true);
      assert.equal(recovery.interrupted, true);
      assert.equal(recovery.recovered, false);
      assert.equal(recovery.attempt_count, 1);
    } finally {
      await fx.dispose();
    }
  });

  test('projects a recovered execution from durable attempts and first failure', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-recovered');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_INTERRUPTION', stage: 'runtime', detail: 'first interruption' },
        retryable: true,
        now: () => LATER,
      });
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => '2026-09-28T12:06:00.000Z' });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: { status: 'completed' },
        now: () => '2026-09-28T12:07:00.000Z',
      });

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      const recovery = state.recovery_retry[0];
      assert.equal(recovery.state, 'terminal');
      assert.equal(recovery.interrupted, true);
      assert.equal(recovery.recovered, true);
      assert.equal(recovery.attempt_count, 2);
      assert.deepEqual(recovery.attempts.map(({ outcome }) => outcome), ['retryable', 'completed']);
      assert.equal(recovery.first_failure.detail, 'first interruption');
    } finally {
      await fx.dispose();
    }
  });

  test('keeps an ambiguous external side effect blocked and requires human resolution', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-ambiguous', { adapter: 'opensquad' });
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await claimExecutionSideEffect({ instanceRoot: fx.instanceRoot, executionId, now: () => LATER });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_INTERRUPTION', stage: 'external-effect', detail: 'receipt unknown' },
        retryable: true,
        now: () => '2026-09-28T12:06:00.000Z',
      });

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      const recovery = state.recovery_retry[0];
      assert.equal(recovery.ambiguous_external_side_effect, true);
      assert.equal(recovery.retryable, false);
      assert.equal(recovery.resumable, false);
      assert.equal(recovery.blocked_reason, 'ambiguous-side-effect');
      assert.equal(recovery.side_effect.status, 'claimed');
      assert.equal(recovery.side_effect.receipt, null);
      assert.deepEqual(recovery.human_action_required, {
        source: 'execution-journal',
        action: 'RESOLVE_AMBIGUOUS_EXTERNAL_SIDE_EFFECT',
        execution_id: executionId,
        state: 'pending',
        reason: 'ambiguous-side-effect',
      });
      assert.ok(state.blockers.includes(`execution:${executionId}:ambiguous-side-effect`));
    } finally {
      await fx.dispose();
    }
  });

  test('projects multiple attempts in order while preserving the first failure', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-multiple-attempts');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_FIRST', stage: 'runtime', detail: 'first' },
        retryable: true,
        now: () => LATER,
      });
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => '2026-09-28T12:06:00.000Z' });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_SECOND', stage: 'runtime', detail: 'second' },
        retryable: true,
        now: () => '2026-09-28T12:07:00.000Z',
      });

      const state = await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      const recovery = state.recovery_retry[0];
      assert.equal(recovery.attempt_count, 2);
      assert.deepEqual(recovery.attempts.map(({ attempt }) => attempt), [1, 2]);
      assert.deepEqual(recovery.attempts.map(({ failure }) => failure.failure_code), ['CREATIO_TEST_FIRST', 'CREATIO_TEST_SECOND']);
      assert.equal(recovery.first_failure.failure_code, 'CREATIO_TEST_FIRST');
    } finally {
      await fx.dispose();
    }
  });

  test('recovery projection preserves client isolation', async () => {
    const fx = await fixture();
    try {
      await createCorrelatedExecution(fx, 'operator-exec-client-isolation');
      await assert.rejects(
        () => getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: 'wrong-client' }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('recovery projection does not mutate the execution journal', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-read-only');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_READ_ONLY', stage: 'runtime', detail: 'snapshot me' },
        retryable: true,
        now: () => LATER,
      });
      const journalPath = join(fx.instanceRoot, 'runtime', 'executions', `${executionId}.json`);
      const before = await readFile(journalPath, 'utf8');

      await getOperatorStateForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });

      assert.equal(await readFile(journalPath, 'utf8'), before);
    } finally {
      await fx.dispose();
    }
  });

  test('projects single execution provider/model usage without monetary cost', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-usage-single');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: {
          status: 'completed',
          providerExecution: {
            provider: 'provider-a',
            model: 'model-a',
            invocation_ref: 'invocation-usage-single',
            started_at: NOW,
            completed_at: LATER,
            duration_ms: 250,
            attempts: 1,
            usage: { input_tokens: 120, output_tokens: 30, total_tokens: 150 },
          },
        },
        now: () => LATER,
      });

      const projection = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(projection.executions[0].provider, 'provider-a');
      assert.equal(projection.executions[0].model, 'model-a');
      assert.equal(projection.executions[0].invocation_count, 1);
      assert.deepEqual(projection.executions[0].usage, { input_tokens: 120, output_tokens: 30, total_tokens: 150 });
      assert.equal(projection.executions[0].timing.duration_ms, 250);
      assert.equal(projection.executions[0].attempts, 1);
      assert.equal(projection.executions[0].monetary_cost, null);
      assert.equal(projection.executions[0].pricing_evidence, null);
    } finally {
      await fx.dispose();
    }
  });

  test('aggregates usage across multiple correlated executions', async () => {
    const fx = await fixture();
    try {
      for (const [executionId, invocationRef, inputTokens, outputTokens, duration] of [
        ['operator-exec-usage-a', 'invocation-usage-a', 100, 20, 200],
        ['operator-exec-usage-b', 'invocation-usage-b', 50, 10, 125],
      ]) {
        await createCorrelatedExecution(fx, executionId);
        await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
        await completeExecution({
          instanceRoot: fx.instanceRoot,
          executionId,
          resultSnapshot: {
            providerExecution: {
              provider: 'provider-a',
              model: 'model-a',
              invocation_ref: invocationRef,
              started_at: NOW,
              completed_at: LATER,
              duration_ms: duration,
              attempts: 1,
              usage: { input_tokens: inputTokens, output_tokens: outputTokens },
            },
          },
          now: () => LATER,
        });
      }

      const projection = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(projection.aggregation.execution_count, 2);
      assert.equal(projection.aggregation.invocation_count, 2);
      assert.deepEqual(projection.aggregation.usage, { input_tokens: 150, output_tokens: 30 });
      assert.equal(projection.aggregation.timing.duration_ms, 325);
      assert.deepEqual(projection.aggregation.providers, ['provider-a']);
      assert.deepEqual(projection.aggregation.models, ['model-a']);
    } finally {
      await fx.dispose();
    }
  });

  test('keeps runtime attempts separate from provider invocation attempts', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-usage-attempts');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await recordExecutionFailure({
        instanceRoot: fx.instanceRoot,
        executionId,
        failure: { failure_code: 'CREATIO_TEST_RETRY', stage: 'runtime', detail: 'retry once' },
        retryable: true,
        now: () => LATER,
      });
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => '2026-09-28T12:06:00.000Z' });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: {
          providerExecution: {
            provider: 'provider-a',
            model: 'model-a',
            invocation_ref: 'invocation-usage-attempts',
            started_at: NOW,
            completed_at: '2026-09-28T12:07:00.000Z',
            duration_ms: 700,
            attempts: 3,
            usage: { input_tokens: 80, output_tokens: 20 },
          },
        },
        now: () => '2026-09-28T12:07:00.000Z',
      });

      const projection = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(projection.executions[0].attempts, 2);
      assert.equal(projection.executions[0].provider_attempts, 3);
      assert.equal(projection.aggregation.attempts, 2);
      assert.equal(projection.aggregation.provider_attempts, 3);
    } finally {
      await fx.dispose();
    }
  });

  test('preserves missing provider usage instead of synthesizing zero usage', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-usage-missing');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: {
          providerExecution: {
            provider: 'provider-a',
            model: 'model-a',
            invocation_ref: 'invocation-usage-missing',
            started_at: NOW,
            completed_at: LATER,
            duration_ms: 100,
            attempts: 1,
            usage: null,
          },
        },
        now: () => LATER,
      });

      const projection = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(projection.executions[0].usage, null);
      assert.deepEqual(projection.executions[0].usage_coverage, {
        invocations_with_usage: 0,
        invocations_without_usage: 1,
      });
      assert.equal(projection.aggregation.usage, null);
    } finally {
      await fx.dispose();
    }
  });

  test('cost/usage projection preserves strict client isolation', async () => {
    const fx = await fixture();
    try {
      await createCorrelatedExecution(fx, 'operator-exec-usage-client');
      await assert.rejects(
        () => getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: 'wrong-client' }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('never synthesizes monetary cost without pricing evidence', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-usage-no-cost');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: {
          providerExecution: {
            provider: 'provider-a',
            model: 'model-a',
            invocation_ref: 'invocation-usage-no-cost',
            started_at: NOW,
            completed_at: LATER,
            duration_ms: 100,
            attempts: 1,
            usage: { input_tokens: 1000, output_tokens: 500 },
          },
        },
        now: () => LATER,
      });

      const projection = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
      assert.equal(projection.executions[0].monetary_cost, null);
      assert.equal(projection.executions[0].pricing_evidence, null);
      assert.equal(projection.aggregation.monetary_cost, null);
      assert.equal(projection.aggregation.pricing_evidence, null);
    } finally {
      await fx.dispose();
    }
  });

  test('cost/usage projection does not mutate execution source records', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-usage-read-only');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: {
          providerExecution: {
            provider: 'provider-a',
            model: 'model-a',
            invocation_ref: 'invocation-usage-read-only',
            started_at: NOW,
            completed_at: LATER,
            duration_ms: 100,
            attempts: 1,
            usage: { input_tokens: 10, output_tokens: 2 },
          },
        },
        now: () => LATER,
      });
      const journalPath = join(fx.instanceRoot, 'runtime', 'executions', `${executionId}.json`);
      const before = await readFile(journalPath, 'utf8');

      await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });

      assert.equal(await readFile(journalPath, 'utf8'), before);
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation projects a complete valid chain with exact snapshots', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-complete');
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await completeExecution({
        instanceRoot: fx.instanceRoot,
        executionId,
        resultSnapshot: { status: 'completed' },
        now: () => LATER,
      });
      const deliverable = await createBoundDeliverable(fx, { id: 'operator-audit-deliverable' });
      await bindDeliverableToExecution(fx, deliverable, executionId);
      const bound = JSON.parse(await readFile(
        join(fx.instanceRoot, 'records', 'deliverables', `${deliverable.id}.json`),
        'utf8',
      ));
      await createReviewAndQa(fx, bound);

      const audit = await getAuditCorrelationForJob(
        fx.instanceRoot,
        fx.job.job_id,
        { client_id: fx.client_id },
      );

      assert.equal(audit.work.work_id, fx.work.workId);
      assert.equal(audit.job.job_id, fx.job.job_id);
      assert.equal(audit.executions[0].execution_id, executionId);
      assert.equal(audit.executions[0].deliverables[0].deliverable.id, deliverable.id);
      assert.equal(audit.executions[0].deliverables[0].deliverable.revision, deliverable.revision);
      assert.equal(audit.executions[0].deliverables[0].reviews[0].deliverable_revision, deliverable.revision);
      assert.equal(audit.executions[0].deliverables[0].qa[0].deliverable_revision, deliverable.revision);
      assert.deepEqual(audit.gaps, []);
      assert.equal(audit.authority.grants_authority, false);
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation reports a missing Deliverable as an explicit gap', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-missing-dlv');
      const audit = await getAuditCorrelationForJob(
        fx.instanceRoot,
        fx.job.job_id,
        { client_id: fx.client_id },
      );
      assert.ok(audit.gaps.includes(`missing-deliverable:${executionId}`));
      assert.deepEqual(audit.executions[0].deliverables, []);
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation fails closed on wrong Work evidence', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-wrong-work');
      const jobPath = join(fx.instanceRoot, 'records', 'jobs', `${fx.job.job_id}.json`);
      const persisted = JSON.parse(await readFile(jobPath, 'utf8'));
      persisted.execution_correlations[0].work_id = 'different-work-0001';
      await writeFile(jobPath, `${JSON.stringify(persisted, null, 2)}\n`, 'utf8');

      await assert.rejects(
        () => getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE
          && error.detail.execution_id === executionId,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation fails closed when a Deliverable points at the wrong Execution', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-right');
      const deliverable = await createBoundDeliverable(fx, { id: 'operator-audit-wrong-execution' });
      await bindDeliverableToExecution(fx, deliverable, executionId, { executionId: 'operator-exec-not-in-job' });

      await assert.rejects(
        () => getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation fails closed on inconsistent Deliverable provenance', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-wrong-dlv');
      const deliverable = await createBoundDeliverable(fx, { id: 'operator-audit-wrong-dlv' });
      await bindDeliverableToExecution(fx, deliverable, executionId, { buildRef: 'build:wrong-provenance' });

      await assert.rejects(
        () => getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation fails closed on Review snapshot mismatch', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-review');
      const deliverable = await createBoundDeliverable(fx, { id: 'operator-audit-review-dlv' });
      await bindDeliverableToExecution(fx, deliverable, executionId);
      const bound = JSON.parse(await readFile(
        join(fx.instanceRoot, 'records', 'deliverables', `${deliverable.id}.json`),
        'utf8',
      ));
      await createReview(fx.instanceRoot, {
        id: 'operator-audit-review',
        deliverableId: bound.id,
        deliverableContentIdentity: bound.content_identity,
        deliverableRevision: bound.revision,
        outcome: 'ACCEPT',
        criteria: [{ id: 'operator-criterion' }],
        findings: [],
      }, { now: () => NOW });
      const reviewPath = join(fx.instanceRoot, 'records', 'reviews', 'operator-audit-review.json');
      const review = JSON.parse(await readFile(reviewPath, 'utf8'));
      review.deliverableRevision += 1;
      await writeFile(reviewPath, `${JSON.stringify(review, null, 2)}\n`, 'utf8');

      await assert.rejects(
        () => getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation fails closed on QA snapshot mismatch', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-qa');
      const deliverable = await createBoundDeliverable(fx, { id: 'operator-audit-qa-dlv' });
      await bindDeliverableToExecution(fx, deliverable, executionId);
      const bound = JSON.parse(await readFile(
        join(fx.instanceRoot, 'records', 'deliverables', `${deliverable.id}.json`),
        'utf8',
      ));
      await createQaAssessment(fx.instanceRoot, {
        id: 'operator-audit-qa',
        deliverableId: bound.id,
        deliverableContentIdentity: bound.content_identity,
        deliverableRevision: bound.revision,
        checks: [{ id: 'operator-check', result: 'PASS' }],
        findings: [],
      }, { now: () => NOW });
      const qaPath = join(fx.instanceRoot, 'records', 'qa', 'operator-audit-qa.json');
      const qa = JSON.parse(await readFile(qaPath, 'utf8'));
      qa.deliverableContentIdentity = 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      await writeFile(qaPath, `${JSON.stringify(qa, null, 2)}\n`, 'utf8');

      await assert.rejects(
        () => getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }),
        (error) => error.code === OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation preserves external side-effect claim, receipt, and provenance', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-side-effect', { adapter: 'opensquad' });
      await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId, now: () => NOW });
      await claimExecutionSideEffect({ instanceRoot: fx.instanceRoot, executionId, now: () => LATER });
      await commitExecutionSideEffect({
        instanceRoot: fx.instanceRoot,
        executionId,
        receipt: { receipt_id: 'external-receipt-001' },
        now: () => '2026-09-28T12:06:00.000Z',
      });

      const audit = await getAuditCorrelationForJob(
        fx.instanceRoot,
        fx.job.job_id,
        { client_id: fx.client_id },
      );
      const effect = audit.executions[0].external_side_effect;
      assert.equal(effect.status, 'committed');
      assert.equal(effect.claimed_at, LATER);
      assert.equal(effect.committed_at, '2026-09-28T12:06:00.000Z');
      assert.deepEqual(effect.receipt, { receipt_id: 'external-receipt-001' });
      assert.equal(effect.provenance.execution_id, executionId);
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation preserves strict client isolation', async () => {
    const fx = await fixture();
    try {
      await assert.rejects(
        () => getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: 'wrong-client' }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation reports missing execution evidence as unknown instead of inferring it', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-missing-evidence');
      await rm(join(fx.instanceRoot, 'runtime', 'executions', `${executionId}.json`));

      const audit = await getAuditCorrelationForJob(
        fx.instanceRoot,
        fx.job.job_id,
        { client_id: fx.client_id },
      );
      assert.equal(audit.executions[0].record_present, false);
      assert.equal(audit.executions[0].state, 'missing');
      assert.equal(audit.executions[0].external_side_effect.status, 'unknown');
      assert.ok(audit.gaps.includes(`missing-execution:${executionId}`));
    } finally {
      await fx.dispose();
    }
  });

  test('audit correlation does not mutate Work, Job, Execution, Deliverable, Review, or QA records', async () => {
    const fx = await fixture();
    try {
      const executionId = await createCorrelatedExecution(fx, 'operator-exec-audit-read-only');
      const deliverable = await createBoundDeliverable(fx, { id: 'operator-audit-read-only-dlv' });
      await bindDeliverableToExecution(fx, deliverable, executionId);
      const bound = JSON.parse(await readFile(
        join(fx.instanceRoot, 'records', 'deliverables', `${deliverable.id}.json`),
        'utf8',
      ));
      await createReviewAndQa(fx, bound);

      const paths = [
        join(fx.instanceRoot, 'domain', 'works', `${fx.work.workId}.json`),
        join(fx.instanceRoot, 'records', 'jobs', `${fx.job.job_id}.json`),
        join(fx.instanceRoot, 'runtime', 'executions', `${executionId}.json`),
        join(fx.instanceRoot, 'records', 'deliverables', `${deliverable.id}.json`),
        join(fx.instanceRoot, 'records', 'reviews', 'operator-review-001.json'),
        join(fx.instanceRoot, 'records', 'qa', 'operator-qa-001.json'),
      ];
      const before = await Promise.all(paths.map((path) => readFile(path, 'utf8')));

      await getAuditCorrelationForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });

      const after = await Promise.all(paths.map((path) => readFile(path, 'utf8')));
      assert.deepEqual(after, before);
    } finally {
      await fx.dispose();
    }
  });
});
