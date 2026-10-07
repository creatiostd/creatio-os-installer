import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createJob,
  getJob,
  transitionJobStatus,
  correlateJobExecution,
  JOB_ERROR_CODES,
  JOB_INITIAL_STATUS,
} from '../../src/agency-operations/jobControl.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createWork, getWork } from '../../src/product-operations/workModel.js';
import { claimExecution } from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T12:00:00.000Z';
const LATER = '2026-09-28T12:05:00.000Z';

async function fixture(clientName = 'Client A') {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p8-job-'));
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
    { title: 'Operational Work', workId: 'operational-work-0001' },
    { now: () => NOW },
  );

  return {
    instanceRoot,
    client_id: identity.slug,
    intake: intakeBuild.record,
    work,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };
}

async function createExecution(fx, executionId = 'exec-job-001', work = fx.work) {
  return claimExecution({
    instanceRoot: fx.instanceRoot,
    request: {
      interface_version: 'test/v1',
      execution_identity: {
        execution_id: executionId,
        build_ref: 'build:test-job-control',
        work_id: work.workId,
        work_revision: work.revision,
      },
      client_identity: { client_slug: fx.client_id },
      admission_proof: {
        authorization_evidence_ref: 'approval:test',
        admission_marker: 'admitted:test',
        correlation_key: `corr:${executionId}`,
      },
      execution_binding: { executor: 'test-executor', adapter: null },
      session_requirement: { session_correlation: `session:${executionId}` },
      retry_correlation: { idempotency_key: `idem:${executionId}` },
    },
    now: () => NOW,
  });
}

describe('P8 Job Control', () => {
  test('creates Job as an Intake -> Job -> Work operational binding', async () => {
    const fx = await fixture();
    try {
      const job = await createJob(fx.instanceRoot, {
        job_id: 'job-control-001',
        client_id: fx.client_id,
        intake_run_id: fx.intake.run_id,
        work_id: fx.work.workId,
      }, { now: () => NOW });

      assert.equal(job.job_id, 'job-control-001');
      assert.equal(job.client_id, fx.client_id);
      assert.deepEqual(job.intake_ref, { run_id: fx.intake.run_id });
      assert.deepEqual(job.work_ref, { work_id: fx.work.workId, revision: fx.work.revision });
      assert.equal(job.status, JOB_INITIAL_STATUS);
      assert.deepEqual(job.execution_correlations, []);

      const persisted = await getJob(fx.instanceRoot, job.job_id, { client_id: fx.client_id });
      assert.deepEqual(persisted, job);
    } finally {
      await fx.dispose();
    }
  });

  test('fails closed for the wrong client on create and read', async () => {
    const fx = await fixture();
    try {
      await assert.rejects(
        () => createJob(fx.instanceRoot, {
          job_id: 'job-wrong-client',
          client_id: 'another-client',
          intake_run_id: fx.intake.run_id,
          work_id: fx.work.workId,
        }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );

      const job = await createJob(fx.instanceRoot, {
        job_id: 'job-client-read',
        client_id: fx.client_id,
        intake_run_id: fx.intake.run_id,
        work_id: fx.work.workId,
      });
      await assert.rejects(
        () => getJob(fx.instanceRoot, job.job_id, { client_id: 'another-client' }),
        (error) => error.code === JOB_ERROR_CODES.WRONG_CLIENT,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('uses a closed operational status lifecycle without changing Work authority', async () => {
    const fx = await fixture();
    try {
      const job = await createJob(fx.instanceRoot, {
        job_id: 'job-status-001',
        client_id: fx.client_id,
        intake_run_id: fx.intake.run_id,
        work_id: fx.work.workId,
      }, { now: () => NOW });
      const scheduled = await transitionJobStatus(
        fx.instanceRoot,
        job.job_id,
        'scheduled',
        { client_id: fx.client_id, now: () => LATER },
      );
      assert.equal(scheduled.status, 'scheduled');
      assert.equal(scheduled.updated_at, LATER);
      assert.equal(scheduled.revision, 2);

      const workAfter = await getWork(fx.instanceRoot, fx.work.workId);
      assert.deepEqual(workAfter, fx.work);

      await assert.rejects(
        () => transitionJobStatus(
          fx.instanceRoot,
          job.job_id,
          'finished',
          { client_id: fx.client_id },
        ),
        (error) => error.code === JOB_ERROR_CODES.INVALID_TRANSITION,
      );
    } finally {
      await fx.dispose();
    }
  });

  test('rejects duplicate job_id and keeps repeated execution correlation idempotent', async () => {
    const fx = await fixture();
    try {
      const input = {
        job_id: 'job-duplicate-001',
        client_id: fx.client_id,
        intake_run_id: fx.intake.run_id,
        work_id: fx.work.workId,
      };
      const job = await createJob(fx.instanceRoot, input, { now: () => NOW });
      await assert.rejects(
        () => createJob(fx.instanceRoot, input, { now: () => NOW }),
        (error) => error.code === JOB_ERROR_CODES.ALREADY_EXISTS,
      );

      await createExecution(fx);
      const correlated = await correlateJobExecution(
        fx.instanceRoot,
        job.job_id,
        'exec-job-001',
        { client_id: fx.client_id, now: () => LATER },
      );
      assert.equal(correlated.execution_correlations.length, 1);
      assert.equal(correlated.execution_correlations[0].work_id, fx.work.workId);

      const repeated = await correlateJobExecution(
        fx.instanceRoot,
        job.job_id,
        'exec-job-001',
        { client_id: fx.client_id, now: () => '2099-01-01T00:00:00.000Z' },
      );
      assert.equal(repeated.execution_correlations.length, 1);
      assert.equal(repeated.revision, correlated.revision);
      assert.equal(repeated.updated_at, correlated.updated_at);
    } finally {
      await fx.dispose();
    }
  });

  test('rejects an execution correlated to another Work or another Job', async () => {
    const fx = await fixture();
    try {
      const secondWork = await createWork(
        fx.instanceRoot,
        { title: 'Other Work', workId: 'other-work-0002' },
        { now: () => NOW },
      );
      const firstJob = await createJob(fx.instanceRoot, {
        job_id: 'job-correlation-a',
        client_id: fx.client_id,
        intake_run_id: fx.intake.run_id,
        work_id: fx.work.workId,
      });
      const secondJob = await createJob(fx.instanceRoot, {
        job_id: 'job-correlation-b',
        client_id: fx.client_id,
        intake_run_id: fx.intake.run_id,
        work_id: fx.work.workId,
      });

      await createExecution(fx, 'exec-other-work', secondWork);
      await assert.rejects(
        () => correlateJobExecution(
          fx.instanceRoot,
          firstJob.job_id,
          'exec-other-work',
          { client_id: fx.client_id },
        ),
        (error) => error.code === JOB_ERROR_CODES.EXECUTION_CORRELATION_CONFLICT,
      );

      await createExecution(fx, 'exec-shared-job');
      await correlateJobExecution(
        fx.instanceRoot,
        firstJob.job_id,
        'exec-shared-job',
        { client_id: fx.client_id },
      );
      await assert.rejects(
        () => correlateJobExecution(
          fx.instanceRoot,
          secondJob.job_id,
          'exec-shared-job',
          { client_id: fx.client_id },
        ),
        (error) => error.code === JOB_ERROR_CODES.EXECUTION_CORRELATION_CONFLICT,
      );
    } finally {
      await fx.dispose();
    }
  });
});
