// P8-WU2 — Operator State + Human Approval Queue
// ============================================================================
// Read-only aggregation for one Job. This module owns no lifecycle and no
// approval authority. It only projects authoritative records that already
// exist inside the same Client Instance.
// ============================================================================

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { getJob } from './jobControl.js';
import { getWork } from '../product-operations/workModel.js';
import { listDeliverables } from '../product-operations/deliverableModel.js';
import {
  evaluateReviewFreshness,
  getReview,
  listReviews,
} from '../product-operations/reviewModel.js';
import {
  evaluateQaFreshness,
  getQaAssessment,
  listQaAssessments,
} from '../product-operations/qaModel.js';
import {
  readExecutionRecord,
  reconcileExecution,
} from '../runtime/execution-journal.js';
import { EVALUATION_RUN_STORAGE_DIR } from '../product-operations/agencyEvaluationHarness.js';

export const OPERATOR_CONTROL_SCHEMA_VERSION = 1;

export const OPERATOR_CONTROL_ERROR_CODES = Object.freeze({
  CORRUPT_EVIDENCE: 'CREATIO_OS_OPERATOR_CORRUPT_EVIDENCE',
  CROSS_CLIENT_EVIDENCE: 'CREATIO_OS_OPERATOR_CROSS_CLIENT_EVIDENCE',
});

function operatorError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

async function listEvaluationRuns(instanceRoot) {
  const root = join(instanceRoot, EVALUATION_RUN_STORAGE_DIR);
  let names;
  try {
    names = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }

  const runs = [];
  for (const entry of names.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(root, entry.name, 'run.json');
    try {
      const run = JSON.parse(await readFile(path, 'utf8'));
      if (!run || typeof run !== 'object' || run.runId !== entry.name) {
        throw new Error('run identity mismatch');
      }
      runs.push(run);
    } catch (cause) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Evaluation run '${entry.name}' is corrupt or unreadable`,
        { run_id: entry.name, cause: cause?.code || cause?.message || String(cause) },
      );
    }
  }
  return runs;
}

function jobSubjectRefs({ job, work, deliverables, executions }) {
  const refs = new Set([
    job.job_id,
    work.workId,
    work.projectRef,
    work.campaignRef,
    ...deliverables.flatMap((deliverable) => [deliverable.id, deliverable.build_ref, deliverable.origin?.buildRef]),
    ...executions.flatMap(({ record }) => [record?.execution_id, record?.build_ref, record?.correlation_key]),
  ].filter((value) => typeof value === 'string' && value.length > 0));
  return refs;
}

function pendingHumanAssignments(runs, refs) {
  const pending = [];
  for (const run of runs) {
    if (!refs.has(run.subjectId)) continue;
    for (const grader of run.expectedGraders || []) {
      if (grader?.graderType !== 'human' || grader?.status !== 'PENDING') continue;
      pending.push(Object.freeze({
        source: 'evaluation-run',
        run_id: run.runId,
        subject_type: run.subjectType ?? null,
        subject_id: run.subjectId,
        grader_id: grader.graderId,
        role_id: grader.roleId ?? null,
        decision_state: 'pending',
        blocking: true,
      }));
    }
  }
  return pending.sort((a, b) => `${a.run_id}:${a.grader_id}`.localeCompare(`${b.run_id}:${b.grader_id}`));
}

async function collectReviews(instanceRoot, deliverableIds) {
  const out = [];
  for (const reviewId of await listReviews(instanceRoot)) {
    const review = await getReview(instanceRoot, reviewId);
    if (!deliverableIds.has(review.deliverableId)) continue;
    out.push({
      record: review,
      freshness: await evaluateReviewFreshness(instanceRoot, reviewId),
    });
  }
  return out;
}

async function collectQa(instanceRoot, deliverableIds) {
  const out = [];
  for (const qaId of await listQaAssessments(instanceRoot)) {
    const qa = await getQaAssessment(instanceRoot, qaId);
    if (!deliverableIds.has(qa.deliverableId)) continue;
    out.push({
      record: qa,
      freshness: await evaluateQaFreshness(instanceRoot, qaId),
    });
  }
  return out;
}

export async function getHumanApprovalQueueForJob(instanceRoot, jobId, { client_id } = {}) {
  const job = await getJob(instanceRoot, jobId, { client_id });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
  const executions = [];
  for (const correlation of job.execution_correlations) {
    const record = await readExecutionRecord(instanceRoot, correlation.execution_id);
    if (!record) continue;
    if (record.work_id !== work.workId) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `Execution '${record.execution_id}' no longer matches Job Work`,
        { execution_id: record.execution_id, expected_work_id: work.workId, actual_work_id: record.work_id },
      );
    }
    executions.push({ record });
  }
  const refs = jobSubjectRefs({ job, work, deliverables, executions });
  return Object.freeze(pendingHumanAssignments(await listEvaluationRuns(instanceRoot), refs));
}

export async function getOperatorStateForJob(instanceRoot, jobId, { client_id } = {}) {
  const job = await getJob(instanceRoot, jobId, { client_id });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
  const deliverableIds = new Set(deliverables.map(({ id }) => id));

  const executions = [];
  const blockers = [];
  const failuresRetries = [];
  const sideEffects = [];
  for (const correlation of job.execution_correlations) {
    const record = await readExecutionRecord(instanceRoot, correlation.execution_id);
    const reconciliation = await reconcileExecution(instanceRoot, correlation.execution_id);
    if (!record) {
      blockers.push(`missing-execution:${correlation.execution_id}`);
      executions.push({ correlation, record: null, reconciliation });
      continue;
    }
    if (record.work_id !== work.workId) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `Execution '${record.execution_id}' does not match Job Work`,
        { execution_id: record.execution_id, expected_work_id: work.workId, actual_work_id: record.work_id },
      );
    }
    executions.push({ correlation, record, reconciliation });
    if (reconciliation.blocked_reason) blockers.push(`execution:${record.execution_id}:${reconciliation.blocked_reason}`);
    if (reconciliation.first_failure || reconciliation.attempts > 1) {
      failuresRetries.push({
        execution_id: record.execution_id,
        attempts: reconciliation.attempts,
        resumable: reconciliation.resumable,
        first_failure: reconciliation.first_failure ?? null,
      });
    }
    sideEffects.push({
      execution_id: record.execution_id,
      status: reconciliation.side_effect_status,
      receipt: record.side_effect?.receipt ?? null,
    });
  }

  const reviews = await collectReviews(instanceRoot, deliverableIds);
  const qa = await collectQa(instanceRoot, deliverableIds);
  for (const item of reviews) {
    if (item.freshness.state !== 'CURRENT') blockers.push(`review:${item.record.id}:${item.freshness.state.toLowerCase()}`);
  }
  for (const item of qa) {
    if (item.freshness.state !== 'CURRENT') blockers.push(`qa:${item.record.id}:${item.freshness.state.toLowerCase()}`);
  }

  const pendingHumanDecisions = await getHumanApprovalQueueForJob(instanceRoot, jobId, { client_id });
  for (const decision of pendingHumanDecisions) {
    blockers.push(`human-decision-pending:${decision.run_id}:${decision.grader_id}`);
  }

  return Object.freeze({
    schema_version: OPERATOR_CONTROL_SCHEMA_VERSION,
    job_id: job.job_id,
    client_id: job.client_id,
    status: Object.freeze({
      job: job.status,
      work: work.status,
      executions: executions.map(({ record, reconciliation }) => ({
        execution_id: reconciliation.execution_id,
        status: reconciliation.status,
        phase: reconciliation.phase ?? null,
        terminal: reconciliation.terminal,
        resumable: reconciliation.resumable,
        record_present: Boolean(record),
      })),
      deliverables: deliverables.map(({ id, state, revision }) => ({ id, state, revision })),
    }),
    blockers: Object.freeze([...new Set(blockers)].sort()),
    failures_retries: Object.freeze(failuresRetries),
    evidence: Object.freeze({
      intake_refs: Object.freeze([...job.evidence_refs]),
      execution_correlations: Object.freeze(job.execution_correlations.map((item) => ({ ...item }))),
      deliverables: Object.freeze(deliverables.map(({ id, content_identity, revision }) => ({ id, content_identity, revision }))),
      reviews: Object.freeze(reviews.map(({ record, freshness }) => ({
        id: record.id,
        deliverable_id: record.deliverableId,
        outcome: record.outcome,
        freshness: freshness.state,
      }))),
      qa: Object.freeze(qa.map(({ record, freshness }) => ({
        id: record.id,
        deliverable_id: record.deliverableId,
        aggregate: record.aggregate,
        freshness: freshness.state,
      }))),
      side_effects: Object.freeze(sideEffects),
    }),
    pending_human_decisions: pendingHumanDecisions,
    authority: Object.freeze({
      source: 'projection-only',
      job_status_grants_authority: false,
      agent_can_autoapprove: false,
      synthetic_human_decisions: false,
    }),
  });
}
