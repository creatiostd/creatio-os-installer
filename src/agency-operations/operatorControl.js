// P8-WU2 — Operator State + Human Action Queue
// ============================================================================
// Read-only aggregation for one Job. This module owns no lifecycle and no
// approval / authorization authority. Pending human evaluation may create an
// operator action, but never an approval, decision, or authorization record.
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
import { listAutonomyAuditRecordsForJob } from '../governed-autonomy/autonomy-audit-store.js';

export const OPERATOR_CONTROL_SCHEMA_VERSION = 1;

export const OPERATOR_CONTROL_ERROR_CODES = Object.freeze({
  CORRUPT_EVIDENCE: 'CREATIO_OS_OPERATOR_CORRUPT_EVIDENCE',
  CROSS_CLIENT_EVIDENCE: 'CREATIO_OS_OPERATOR_CROSS_CLIENT_EVIDENCE',
  STALE_EVIDENCE: 'CREATIO_OS_OPERATOR_STALE_EVIDENCE',
});

const EVALUATION_SUBJECT_TYPES = new Set(['service', 'adaptive-loop']);
const EVALUATION_RUN_STATES = new Set(['STRUCTURE_VALIDATED', 'COLLECTING', 'COMPLETE']);
const EVALUATION_GRADER_STATES = new Set(['PENDING', 'SUBMITTED']);
const PROVIDER_USAGE_FIELDS = Object.freeze([
  'input_tokens',
  'output_tokens',
  'total_tokens',
  'cached_input_tokens',
  'reasoning_tokens',
]);

function operatorError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function validateWorkBinding(job, work) {
  if (work.workId !== job.work_ref.work_id) {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
      `Work '${work.workId}' does not match Job Work '${job.work_ref.work_id}'`,
      { expected_work_id: job.work_ref.work_id, actual_work_id: work.workId },
    );
  }
  if (work.revision !== job.work_ref.revision) {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
      `Work '${work.workId}' revision no longer matches the Job binding`,
      {
        work_id: work.workId,
        job_work_revision: job.work_ref.revision,
        current_work_revision: work.revision,
      },
    );
  }
}

function validateEvaluationRun(run, runId) {
  if (!run || typeof run !== 'object' || Array.isArray(run)) return 'run must be an object';
  if (run.schemaVersion !== 1) return 'unsupported schemaVersion';
  if (run.runId !== runId) return 'run identity mismatch';
  if (!isNonEmptyString(run.taskId)) return 'taskId is required';
  if (!EVALUATION_SUBJECT_TYPES.has(run.subjectType)) return 'subjectType is invalid';
  if (!isNonEmptyString(run.subjectId)) return 'subjectId is required';
  if (!EVALUATION_RUN_STATES.has(run.status)) return 'status is invalid';

  if (run.subjectType === 'service') {
    if (run.serviceId !== run.subjectId || run.loopId != null) {
      return 'service subject identity is inconsistent';
    }
  } else if (run.loopId !== run.subjectId || run.serviceId != null) {
    return 'adaptive-loop subject identity is inconsistent';
  }

  if (run.status === 'COLLECTING' || run.status === 'COMPLETE') {
    if (!Array.isArray(run.expectedGraders)) return 'expectedGraders is required';
    for (const grader of run.expectedGraders) {
      if (!grader || typeof grader !== 'object' || Array.isArray(grader)) return 'grader assignment is invalid';
      if (!isNonEmptyString(grader.graderId) || !isNonEmptyString(grader.graderType)) return 'grader identity is invalid';
      if (grader.roleId != null && !isNonEmptyString(grader.roleId)) return 'grader roleId is invalid';
      if (!EVALUATION_GRADER_STATES.has(grader.status)) return 'grader status is invalid';
      if (grader.status === 'PENDING' && grader.resultId != null) return 'pending grader cannot have resultId';
      if (grader.status === 'SUBMITTED' && !isNonEmptyString(grader.resultId)) return 'submitted grader requires resultId';
    }
    if (run.status === 'COMPLETE' && run.expectedGraders.some(({ status }) => status !== 'SUBMITTED')) {
      return 'complete run still has pending graders';
    }
  } else if (run.expectedGraders !== undefined && !Array.isArray(run.expectedGraders)) {
    return 'expectedGraders is invalid';
  }

  return null;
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
      const invalidReason = validateEvaluationRun(run, entry.name);
      if (invalidReason) throw new Error(invalidReason);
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

function jobEvaluationSubjects({ work, deliverables, executions }) {
  const subjects = {
    service: new Set(),
    'adaptive-loop': new Set(),
  };

  const addExplicitSubjects = (record) => {
    if (!record || typeof record !== 'object') return;
    for (const value of [record.service_id, record.serviceId]) {
      if (isNonEmptyString(value)) subjects.service.add(value);
    }
    for (const value of [record.loop_id, record.loopId]) {
      if (isNonEmptyString(value)) subjects['adaptive-loop'].add(value);
    }
  };

  addExplicitSubjects(work);
  for (const deliverable of deliverables) {
    addExplicitSubjects(deliverable);
    addExplicitSubjects(deliverable.metadata);
  }
  for (const { record } of executions) addExplicitSubjects(record);
  return subjects;
}

function pendingHumanActions(runs, subjects) {
  const pending = [];
  for (const run of runs) {
    if (!subjects[run.subjectType]?.has(run.subjectId)) continue;
    for (const grader of run.expectedGraders || []) {
      if (grader?.graderType !== 'human' || grader?.status !== 'PENDING') continue;
      pending.push(Object.freeze({
        source: 'evaluation-run',
        action: 'SUBMIT_HUMAN_EVALUATION',
        run_id: run.runId,
        subject_type: run.subjectType,
        subject_id: run.subjectId,
        grader_id: grader.graderId,
        role_id: grader.roleId ?? null,
        state: 'pending',
      }));
    }
  }
  return pending.sort((a, b) => `${a.run_id}:${a.grader_id}`.localeCompare(`${b.run_id}:${b.grader_id}`));
}

async function collectReviews(instanceRoot, deliverableIds) {
  const out = [];
  for (const reviewId of await listReviews(instanceRoot)) {
    let review;
    try {
      review = await getReview(instanceRoot, reviewId);
    } catch (cause) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Review '${reviewId}' is corrupt or unreadable`,
        { review_id: reviewId, cause: cause?.code || cause?.message || String(cause) },
      );
    }
    if (review.id !== reviewId || !isNonEmptyString(review.deliverableId)) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Review '${reviewId}' has invalid identity or target`,
        { review_id: reviewId },
      );
    }
    if (!deliverableIds.has(review.deliverableId)) continue;
    const freshness = await evaluateReviewFreshness(instanceRoot, reviewId);
    if (freshness.state === 'INVALID') {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Review '${reviewId}' freshness evidence is invalid`,
        { review_id: reviewId, reason: freshness.reason ?? null },
      );
    }
    if (freshness.state === 'STALE') {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
        `Review '${reviewId}' no longer targets the current Deliverable revision`,
        {
          review_id: reviewId,
          deliverable_id: review.deliverableId,
          recorded_revision: freshness.recordedRevision ?? review.deliverableRevision,
          current_revision: freshness.currentRevision ?? null,
        },
      );
    }
    out.push({
      record: review,
      freshness,
    });
  }
  return out;
}

async function collectQa(instanceRoot, deliverableIds) {
  const out = [];
  for (const qaId of await listQaAssessments(instanceRoot)) {
    let qa;
    try {
      qa = await getQaAssessment(instanceRoot, qaId);
    } catch (cause) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `QA '${qaId}' is corrupt or unreadable`,
        { qa_id: qaId, cause: cause?.code || cause?.message || String(cause) },
      );
    }
    if (qa.id !== qaId || !isNonEmptyString(qa.deliverableId)) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `QA '${qaId}' has invalid identity or target`,
        { qa_id: qaId },
      );
    }
    if (!deliverableIds.has(qa.deliverableId)) continue;
    const freshness = await evaluateQaFreshness(instanceRoot, qaId);
    if (freshness.state === 'INVALID') {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `QA '${qaId}' freshness evidence is invalid`,
        { qa_id: qaId, reason: freshness.reason ?? null },
      );
    }
    if (freshness.state === 'STALE') {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
        `QA '${qaId}' no longer targets the current Deliverable revision`,
        {
          qa_id: qaId,
          deliverable_id: qa.deliverableId,
          recorded_revision: freshness.recordedRevision ?? qa.deliverableRevision,
          current_revision: freshness.currentRevision ?? null,
        },
      );
    }
    out.push({
      record: qa,
      freshness,
    });
  }
  return out;
}

async function collectExecutionRecords(instanceRoot, job, work) {
  const executions = [];
  for (const correlation of job.execution_correlations) {
    if (correlation.work_id !== work.workId) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `Execution correlation '${correlation.execution_id}' does not match Job Work`,
        {
          execution_id: correlation.execution_id,
          expected_work_id: work.workId,
          actual_work_id: correlation.work_id,
        },
      );
    }
    let record;
    try {
      record = await readExecutionRecord(instanceRoot, correlation.execution_id);
    } catch (cause) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Execution '${correlation.execution_id}' is corrupt or unreadable`,
        { execution_id: correlation.execution_id, cause: cause?.code || cause?.message || String(cause) },
      );
    }
    if (!record) {
      executions.push({ correlation, record: null });
      continue;
    }
    if (record.execution_id !== correlation.execution_id || record.work_id !== work.workId) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `Execution '${correlation.execution_id}' does not match Job Work`,
        {
          execution_id: correlation.execution_id,
          expected_work_id: work.workId,
          actual_work_id: record.work_id,
        },
      );
    }
    const provenanceFields = [
      ['work_revision', correlation.work_revision, record.work_revision ?? null],
      ['correlation_key', correlation.correlation_key, record.correlation_key ?? null],
      ['build_ref', correlation.build_ref, record.build_ref ?? null],
    ];
    const mismatch = provenanceFields.find(([, expected, actual]) => expected !== actual);
    if (mismatch) {
      const [field, expected, actual] = mismatch;
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Execution '${correlation.execution_id}' provenance no longer matches the Job correlation`,
        { execution_id: correlation.execution_id, field, expected, actual },
      );
    }
    if (!Array.isArray(record.attempts) || !Array.isArray(record.history) || !record.side_effect || typeof record.side_effect !== 'object') {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Execution '${correlation.execution_id}' recovery evidence is malformed`,
        { execution_id: correlation.execution_id },
      );
    }
    executions.push({ correlation, record });
  }
  return executions;
}

function projectRecoveryRetry(record, reconciliation) {
  const attempts = record.attempts.map((attempt) => Object.freeze({
    attempt: attempt.attempt,
    started_at: attempt.started_at ?? null,
    ended_at: attempt.ended_at ?? null,
    outcome: attempt.outcome ?? null,
    failure: attempt.failure ? Object.freeze({ ...attempt.failure }) : null,
  }));
  const interruptedAttemptIndex = attempts.findIndex(({ outcome }) => outcome === 'retryable');
  const completedAfterInterruption = interruptedAttemptIndex >= 0
    && attempts.slice(interruptedAttemptIndex + 1).some(({ outcome }) => outcome === 'completed');
  const ambiguousExternalSideEffect = reconciliation.blocked_reason === 'ambiguous-side-effect';
  const humanActionRequired = ambiguousExternalSideEffect
    ? Object.freeze({
      source: 'execution-journal',
      action: 'RESOLVE_AMBIGUOUS_EXTERNAL_SIDE_EFFECT',
      execution_id: record.execution_id,
      state: 'pending',
      reason: 'ambiguous-side-effect',
    })
    : null;

  return Object.freeze({
    execution_id: record.execution_id,
    state: record.state,
    phase: record.phase,
    attempt_count: attempts.length,
    attempts: Object.freeze(attempts),
    first_failure: record.first_failure ? Object.freeze({ ...record.first_failure }) : null,
    retryable: record.state === 'retryable' && reconciliation.resumable,
    resumable: reconciliation.resumable,
    interrupted: interruptedAttemptIndex >= 0,
    recovered: record.state === 'terminal' && completedAfterInterruption,
    blocked_reason: reconciliation.blocked_reason ?? null,
    side_effect: Object.freeze({
      key: record.side_effect.key ?? null,
      status: record.side_effect.status ?? 'not_required',
      claimed_at: record.side_effect.claimed_at ?? null,
      committed_at: record.side_effect.committed_at ?? null,
      receipt: record.side_effect.receipt ?? null,
    }),
    ambiguous_external_side_effect: ambiguousExternalSideEffect,
    human_action_required: humanActionRequired,
    provenance: Object.freeze({
      work_id: record.work_id,
      work_revision: record.work_revision ?? null,
      correlation_key: record.correlation_key ?? null,
      build_ref: record.build_ref ?? null,
      request_fingerprint: record.request_fingerprint ?? null,
      executor_bound: record.executor_bound ?? null,
      adapter_bound: record.adapter_bound ?? null,
    }),
  });
}

function providerExecutionEvidenceCandidates(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return [];
  const candidates = [];
  const pushExplicit = (value, source) => {
    if (value !== undefined) candidates.push({ value, source });
  };

  pushExplicit(snapshot.providerExecution, 'result_snapshot.providerExecution');
  pushExplicit(snapshot.provider_execution, 'result_snapshot.provider_execution');
  if (snapshot.execution && typeof snapshot.execution === 'object'
    && ['provider', 'model', 'invocation_ref'].some((field) => Object.hasOwn(snapshot.execution, field))) {
    pushExplicit(snapshot.execution, 'result_snapshot.execution');
  }
  if (['provider', 'model', 'invocation_ref'].every((field) => Object.hasOwn(snapshot, field))) {
    pushExplicit(snapshot, 'result_snapshot');
  }
  if (Array.isArray(snapshot.executedGraders)) {
    snapshot.executedGraders.forEach((grader, index) => {
      if (grader && typeof grader === 'object' && Object.hasOwn(grader, 'providerExecution')) {
        pushExplicit(grader.providerExecution, `result_snapshot.executedGraders[${index}].providerExecution`);
      }
    });
  }
  return candidates;
}

function normalizeProviderExecutionEvidence(candidate, executionId) {
  const { value, source } = candidate;
  const invalid = (reason) => {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      `Execution '${executionId}' has malformed provider/model usage evidence`,
      { execution_id: executionId, source, reason },
    );
  };
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('provider execution must be an object');
  if (!isNonEmptyString(value.provider)) invalid('provider is required');
  if (!isNonEmptyString(value.model)) invalid('model is required');
  if (!isNonEmptyString(value.invocation_ref)) invalid('invocation_ref is required');
  if (!Number.isInteger(value.attempts) || value.attempts < 1) invalid('attempts must be an integer >= 1');
  if (value.started_at != null && !isNonEmptyString(value.started_at)) invalid('started_at must be a non-empty string when present');
  if (value.completed_at != null && !isNonEmptyString(value.completed_at)) invalid('completed_at must be a non-empty string when present');
  if (value.duration_ms != null && (!Number.isFinite(value.duration_ms) || value.duration_ms < 0)) {
    invalid('duration_ms must be a non-negative finite number when present');
  }

  let usage = null;
  if (value.usage != null) {
    if (typeof value.usage !== 'object' || Array.isArray(value.usage)) invalid('usage must be an object when present');
    usage = {};
    for (const field of PROVIDER_USAGE_FIELDS) {
      if (!Object.hasOwn(value.usage, field)) continue;
      const amount = value.usage[field];
      if (!Number.isFinite(amount) || amount < 0) invalid(`${field} must be a non-negative finite number`);
      usage[field] = amount;
    }
    if (Object.keys(usage).length === 0) usage = null;
  }

  let monetaryCost = null;
  let pricingEvidence = null;
  if (value.monetary_cost != null || value.pricing_evidence != null) {
    if (!Number.isFinite(value.monetary_cost) || value.monetary_cost < 0) {
      invalid('monetary_cost must be a non-negative finite number when pricing evidence is present');
    }
    if (!value.pricing_evidence || typeof value.pricing_evidence !== 'object' || Array.isArray(value.pricing_evidence)) {
      invalid('pricing_evidence must be an object when monetary_cost is present');
    }
    if (!isNonEmptyString(value.pricing_evidence.ref)) invalid('pricing_evidence.ref is required');
    if (!isNonEmptyString(value.pricing_evidence.currency)) invalid('pricing_evidence.currency is required');
    if (value.pricing_evidence.complete !== true) invalid('pricing_evidence.complete must be true');
    monetaryCost = value.monetary_cost;
    pricingEvidence = Object.freeze({
      ref: value.pricing_evidence.ref,
      currency: value.pricing_evidence.currency,
      complete: true,
    });
  }

  return Object.freeze({
    provider: value.provider,
    model: value.model,
    invocation_ref: value.invocation_ref,
    started_at: value.started_at ?? null,
    completed_at: value.completed_at ?? null,
    duration_ms: value.duration_ms ?? null,
    attempts: value.attempts,
    usage: usage ? Object.freeze(usage) : null,
    monetary_cost: monetaryCost,
    pricing_evidence: pricingEvidence,
  });
}

function aggregateMonetaryCost(invocations) {
  if (invocations.length === 0) {
    return Object.freeze({ monetary_cost: null, pricing_evidence: null, coverage: 'none' });
  }
  const priced = invocations.filter((invocation) => invocation.monetary_cost != null && invocation.pricing_evidence);
  if (priced.length === 0) {
    return Object.freeze({ monetary_cost: null, pricing_evidence: null, coverage: 'missing' });
  }
  if (priced.length !== invocations.length) {
    return Object.freeze({ monetary_cost: null, pricing_evidence: null, coverage: 'partial' });
  }
  const currencies = [...new Set(priced.map(({ pricing_evidence }) => pricing_evidence.currency))];
  if (currencies.length !== 1) {
    return Object.freeze({ monetary_cost: null, pricing_evidence: null, coverage: 'incompatible' });
  }
  return Object.freeze({
    monetary_cost: priced.reduce((sum, invocation) => sum + invocation.monetary_cost, 0),
    pricing_evidence: Object.freeze({
      refs: Object.freeze([...new Set(priced.map(({ pricing_evidence }) => pricing_evidence.ref))].sort()),
      currency: currencies[0],
      complete: true,
    }),
    coverage: 'complete',
  });
}

function providerExecutionsForRecord(record) {
  const byInvocation = new Map();
  for (const candidate of providerExecutionEvidenceCandidates(record.result_snapshot)) {
    const normalized = normalizeProviderExecutionEvidence(candidate, record.execution_id);
    const key = `${normalized.provider}\u0000${normalized.model}\u0000${normalized.invocation_ref}`;
    const existing = byInvocation.get(key);
    if (existing && JSON.stringify(existing) !== JSON.stringify(normalized)) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
        `Execution '${record.execution_id}' contains conflicting provider/model invocation evidence`,
        { execution_id: record.execution_id, invocation_ref: normalized.invocation_ref },
      );
    }
    byInvocation.set(key, normalized);
  }
  return [...byInvocation.values()].sort((a, b) => a.invocation_ref.localeCompare(b.invocation_ref));
}

function aggregateUsage(invocations) {
  const usage = {};
  let withUsage = 0;
  for (const invocation of invocations) {
    if (!invocation.usage) continue;
    withUsage += 1;
    for (const field of PROVIDER_USAGE_FIELDS) {
      if (!Object.hasOwn(invocation.usage, field)) continue;
      usage[field] = (usage[field] ?? 0) + invocation.usage[field];
    }
  }
  return Object.freeze({
    values: Object.keys(usage).length > 0 ? Object.freeze(usage) : null,
    invocations_with_usage: withUsage,
    invocations_without_usage: invocations.length - withUsage,
  });
}

function aggregateTiming(invocations) {
  const starts = invocations.map(({ started_at }) => started_at).filter(isNonEmptyString).sort();
  const completions = invocations.map(({ completed_at }) => completed_at).filter(isNonEmptyString).sort();
  const durations = invocations.map(({ duration_ms }) => duration_ms).filter((value) => Number.isFinite(value));
  return Object.freeze({
    started_at: starts[0] ?? null,
    completed_at: completions.at(-1) ?? null,
    duration_ms: durations.length > 0 ? durations.reduce((sum, value) => sum + value, 0) : null,
    invocations_with_duration: durations.length,
  });
}

function projectCostUsage(executionRecords) {
  const executions = [];
  const invocationByIdentity = new Map();
  let runtimeAttemptCount = 0;

  for (const { correlation, record } of executionRecords) {
    if (!record) {
      executions.push(Object.freeze({
        execution_id: correlation.execution_id,
        provider: null,
        model: null,
        invocation_count: 0,
        invocations: Object.freeze([]),
        usage: null,
        usage_coverage: Object.freeze({ invocations_with_usage: 0, invocations_without_usage: 0 }),
        timing: Object.freeze({ started_at: null, completed_at: null, duration_ms: null, invocations_with_duration: 0 }),
        attempts: null,
        provider_attempts: null,
        monetary_cost: null,
        pricing_evidence: null,
      }));
      continue;
    }

    const invocations = providerExecutionsForRecord(record);
    for (const invocation of invocations) {
      const key = `${invocation.provider}\u0000${invocation.model}\u0000${invocation.invocation_ref}`;
      const existing = invocationByIdentity.get(key);
      if (existing && JSON.stringify(existing) !== JSON.stringify(invocation)) {
        throw operatorError(
          OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
          `Correlated Executions contain conflicting evidence for provider invocation '${invocation.invocation_ref}'`,
          { invocation_ref: invocation.invocation_ref },
        );
      }
      invocationByIdentity.set(key, invocation);
    }
    runtimeAttemptCount += record.attempts.length;
    const providers = [...new Set(invocations.map(({ provider }) => provider))];
    const models = [...new Set(invocations.map(({ model }) => model))];
    const usage = aggregateUsage(invocations);
    const timing = aggregateTiming(invocations);
    const monetary = aggregateMonetaryCost(invocations);
    executions.push(Object.freeze({
      execution_id: record.execution_id,
      provider: providers.length === 1 ? providers[0] : null,
      model: models.length === 1 ? models[0] : null,
      invocation_count: invocations.length,
      invocations: Object.freeze(invocations),
      usage: usage.values,
      usage_coverage: Object.freeze({
        invocations_with_usage: usage.invocations_with_usage,
        invocations_without_usage: usage.invocations_without_usage,
      }),
      timing,
      attempts: record.attempts.length,
      provider_attempts: invocations.length > 0
        ? invocations.reduce((sum, invocation) => sum + invocation.attempts, 0)
        : null,
      monetary_cost: monetary.monetary_cost,
      pricing_evidence: monetary.pricing_evidence,
      pricing_coverage: monetary.coverage,
    }));
  }

  const allInvocations = [...invocationByIdentity.values()].sort((a, b) => {
    const providerOrder = a.provider.localeCompare(b.provider);
    if (providerOrder !== 0) return providerOrder;
    const modelOrder = a.model.localeCompare(b.model);
    if (modelOrder !== 0) return modelOrder;
    return a.invocation_ref.localeCompare(b.invocation_ref);
  });
  const aggregate = aggregateUsage(allInvocations);
  const timing = aggregateTiming(allInvocations);
  const monetary = aggregateMonetaryCost(allInvocations);
  return Object.freeze({
    executions: Object.freeze(executions),
    aggregation: Object.freeze({
      execution_count: executionRecords.length,
      invocation_count: allInvocations.length,
      attempts: runtimeAttemptCount,
      provider_attempts: allInvocations.length > 0
        ? allInvocations.reduce((sum, invocation) => sum + invocation.attempts, 0)
        : null,
      providers: Object.freeze([...new Set(allInvocations.map(({ provider }) => provider))].sort()),
      models: Object.freeze([...new Set(allInvocations.map(({ model }) => model))].sort()),
      usage: aggregate.values,
      usage_coverage: Object.freeze({
        invocations_with_usage: aggregate.invocations_with_usage,
        invocations_without_usage: aggregate.invocations_without_usage,
      }),
      timing,
      monetary_cost: monetary.monetary_cost,
      pricing_evidence: monetary.pricing_evidence,
      pricing_coverage: monetary.coverage,
    }),
  });
}

function validateDeliverableExecutionBinding(deliverable, executionById) {
  const executionId = deliverable.metadata?.execution_id ?? null;
  if (executionId == null) return null;
  if (!isNonEmptyString(executionId)) {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      `Deliverable '${deliverable.id}' has malformed execution provenance`,
      { deliverable_id: deliverable.id, execution_id: executionId },
    );
  }

  const execution = executionById.get(executionId);
  if (!execution) {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
      `Deliverable '${deliverable.id}' points at an Execution outside this Job`,
      { deliverable_id: deliverable.id, execution_id: executionId },
    );
  }

  const { correlation, record } = execution;
  const expectedBuildRef = record?.build_ref ?? correlation.build_ref ?? null;
  if (deliverable.origin?.kind !== 'RUNTIME_BUILD'
      || deliverable.origin?.buildRef !== expectedBuildRef) {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      `Deliverable '${deliverable.id}' execution provenance is inconsistent`,
      {
        deliverable_id: deliverable.id,
        execution_id: executionId,
        expected_build_ref: expectedBuildRef,
        actual_build_ref: deliverable.origin?.buildRef ?? null,
      },
    );
  }
  if (deliverable.metadata?.correlation_key !== undefined
      && deliverable.metadata.correlation_key !== (record?.correlation_key ?? correlation.correlation_key ?? null)) {
    throw operatorError(
      OPERATOR_CONTROL_ERROR_CODES.CORRUPT_EVIDENCE,
      `Deliverable '${deliverable.id}' correlation provenance is inconsistent`,
      { deliverable_id: deliverable.id, execution_id: executionId },
    );
  }
  return executionId;
}

function auditDeliverableSnapshot(deliverable) {
  return Object.freeze({
    id: deliverable.id,
    work_id: deliverable.workId,
    revision: deliverable.revision,
    content_identity: deliverable.content_identity,
    state: deliverable.state,
    created_at: deliverable.created_at ?? deliverable.createdAt ?? null,
    updated_at: deliverable.updatedAt ?? null,
    origin: deliverable.origin ? Object.freeze({ ...deliverable.origin }) : null,
    build_ref: deliverable.build_ref ?? deliverable.origin?.buildRef ?? null,
    execution_id: deliverable.metadata?.execution_id ?? null,
  });
}

function auditEvaluationSnapshot(record, kind) {
  return Object.freeze({
    id: record.id,
    kind,
    deliverable_id: record.deliverableId,
    deliverable_revision: record.deliverableRevision,
    deliverable_content_identity: record.deliverableContentIdentity,
    created_at: record.createdAt ?? null,
    outcome: kind === 'review' ? record.outcome : record.aggregate,
    evaluator: record.evaluator == null ? null : Object.freeze({ ...record.evaluator }),
  });
}

function projectAuditCorrelation({ job, work, deliverables, executionRecords, reviews, qa, governedAutonomy = [] }) {
  const executionById = new Map(executionRecords.map((item) => [item.correlation.execution_id, item]));
  const deliverablesByExecution = new Map();
  const deliverableSnapshots = new Map();

  for (const deliverable of deliverables) {
    if (deliverable.workId !== work.workId) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `Deliverable '${deliverable.id}' does not belong to Job Work`,
        { deliverable_id: deliverable.id, expected_work_id: work.workId, actual_work_id: deliverable.workId },
      );
    }
    const executionId = validateDeliverableExecutionBinding(deliverable, executionById);
    deliverableSnapshots.set(deliverable.id, auditDeliverableSnapshot(deliverable));
    if (executionId) {
      const current = deliverablesByExecution.get(executionId) ?? [];
      current.push(deliverable.id);
      deliverablesByExecution.set(executionId, current);
    }
  }

  const reviewsByDeliverable = new Map();
  for (const { record } of reviews) {
    const snapshot = deliverableSnapshots.get(record.deliverableId);
    if (!snapshot) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `Review '${record.id}' points at a Deliverable outside this Job Work`,
        { review_id: record.id, deliverable_id: record.deliverableId },
      );
    }
    if (record.deliverableRevision !== snapshot.revision
        || record.deliverableContentIdentity !== snapshot.content_identity) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
        `Review '${record.id}' snapshot does not match Deliverable '${record.deliverableId}'`,
        { review_id: record.id, deliverable_id: record.deliverableId },
      );
    }
    const current = reviewsByDeliverable.get(record.deliverableId) ?? [];
    current.push(auditEvaluationSnapshot(record, 'review'));
    reviewsByDeliverable.set(record.deliverableId, current);
  }

  const qaByDeliverable = new Map();
  for (const { record } of qa) {
    const snapshot = deliverableSnapshots.get(record.deliverableId);
    if (!snapshot) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.CROSS_CLIENT_EVIDENCE,
        `QA '${record.id}' points at a Deliverable outside this Job Work`,
        { qa_id: record.id, deliverable_id: record.deliverableId },
      );
    }
    if (record.deliverableRevision !== snapshot.revision
        || record.deliverableContentIdentity !== snapshot.content_identity) {
      throw operatorError(
        OPERATOR_CONTROL_ERROR_CODES.STALE_EVIDENCE,
        `QA '${record.id}' snapshot does not match Deliverable '${record.deliverableId}'`,
        { qa_id: record.id, deliverable_id: record.deliverableId },
      );
    }
    const current = qaByDeliverable.get(record.deliverableId) ?? [];
    current.push(auditEvaluationSnapshot(record, 'qa'));
    qaByDeliverable.set(record.deliverableId, current);
  }

  const gaps = [];
  const executions = executionRecords.map(({ correlation, record }) => {
    const deliverableIds = [...(deliverablesByExecution.get(correlation.execution_id) ?? [])].sort();
    if (!record) gaps.push(`missing-execution:${correlation.execution_id}`);
    if (deliverableIds.length === 0) gaps.push(`missing-deliverable:${correlation.execution_id}`);

    const linkedDeliverables = deliverableIds.map((deliverableId) => {
      const reviewSnapshots = Object.freeze([...(reviewsByDeliverable.get(deliverableId) ?? [])]);
      const qaSnapshots = Object.freeze([...(qaByDeliverable.get(deliverableId) ?? [])]);
      if (reviewSnapshots.length === 0) gaps.push(`missing-review:${deliverableId}`);
      if (qaSnapshots.length === 0) gaps.push(`missing-qa:${deliverableId}`);
      return Object.freeze({
        deliverable: deliverableSnapshots.get(deliverableId),
        reviews: reviewSnapshots,
        qa: qaSnapshots,
      });
    });

    const sideEffect = record?.side_effect ?? null;
    return Object.freeze({
      execution_id: correlation.execution_id,
      correlation: Object.freeze({ ...correlation }),
      record_present: Boolean(record),
      state: record?.state ?? 'missing',
      phase: record?.phase ?? null,
      created_at: record?.created_at ?? null,
      updated_at: record?.updated_at ?? null,
      first_failure: record?.first_failure ? Object.freeze({ ...record.first_failure }) : null,
      provenance: Object.freeze({
        work_id: record?.work_id ?? correlation.work_id,
        work_revision: record?.work_revision ?? correlation.work_revision ?? null,
        correlation_key: record?.correlation_key ?? correlation.correlation_key ?? null,
        build_ref: record?.build_ref ?? correlation.build_ref ?? null,
        request_fingerprint: record?.request_fingerprint ?? null,
      }),
      deliverables: Object.freeze(linkedDeliverables),
      external_side_effect: sideEffect ? Object.freeze({
        key: sideEffect.key ?? null,
        status: sideEffect.status ?? 'unknown',
        claimed_at: sideEffect.claimed_at ?? null,
        committed_at: sideEffect.committed_at ?? null,
        receipt: sideEffect.receipt ?? null,
        provenance: Object.freeze({ execution_id: correlation.execution_id }),
      }) : Object.freeze({
        key: null,
        status: 'unknown',
        claimed_at: null,
        committed_at: null,
        receipt: null,
        provenance: Object.freeze({ execution_id: correlation.execution_id }),
      }),
    });
  });

  return Object.freeze({
    schema_version: OPERATOR_CONTROL_SCHEMA_VERSION,
    client_id: job.client_id,
    work: Object.freeze({
      work_id: work.workId,
      revision: work.revision,
      status: work.status,
      created_at: work.createdAt ?? null,
      updated_at: work.updatedAt ?? null,
    }),
    job: Object.freeze({
      job_id: job.job_id,
      revision: job.revision,
      status: job.status,
      created_at: job.created_at,
      updated_at: job.updated_at,
      work_ref: Object.freeze({ ...job.work_ref }),
    }),
    executions: Object.freeze(executions),
    governed_autonomy: Object.freeze(governedAutonomy.map((record) => Object.freeze({
      record_id: record.record_id,
      occurred_at: record.occurred_at,
      event_type: record.event_type,
      outcome: record.outcome,
      envelope_id: record.envelope.envelope_id,
      envelope_version: record.envelope.envelope_version,
      job_id: record.correlations.job_id,
      work_id: record.correlations.work_id,
      execution_id: record.correlations.execution_id,
      record_fingerprint: record.record_fingerprint,
      previous_record_ref: record.previous_record_ref,
      authority_granted: false,
    }))),
    gaps: Object.freeze([...new Set(gaps)].sort()),
    authority: Object.freeze({ source: 'projection-only', grants_authority: false }),
  });
}

export async function getCostUsageForJob(instanceRoot, jobId, { client_id } = {}) {
  const job = await getJob(instanceRoot, jobId, { client_id });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  validateWorkBinding(job, work);
  const executionRecords = await collectExecutionRecords(instanceRoot, job, work);
  return projectCostUsage(executionRecords);
}

export async function getAuditCorrelationForJob(instanceRoot, jobId, { client_id } = {}) {
  const job = await getJob(instanceRoot, jobId, { client_id });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  validateWorkBinding(job, work);
  const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
  const deliverableIds = new Set(deliverables.map(({ id }) => id));
  const executionRecords = await collectExecutionRecords(instanceRoot, job, work);
  const reviews = await collectReviews(instanceRoot, deliverableIds);
  const qa = await collectQa(instanceRoot, deliverableIds);
  const governedAutonomy = await listAutonomyAuditRecordsForJob(instanceRoot, jobId, { client_id });
  return projectAuditCorrelation({ job, work, deliverables, executionRecords, reviews, qa, governedAutonomy });
}

export async function getHumanActionQueueForJob(instanceRoot, jobId, { client_id } = {}) {
  const job = await getJob(instanceRoot, jobId, { client_id });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  validateWorkBinding(job, work);
  const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
  const executions = await collectExecutionRecords(instanceRoot, job, work);
  const subjects = jobEvaluationSubjects({ work, deliverables, executions });
  return Object.freeze(pendingHumanActions(await listEvaluationRuns(instanceRoot), subjects));
}

// Compatibility alias for callers from the first P8-WU2 draft. The returned
// records are Human Actions only; the legacy function name grants no approval
// or authorization semantics.
export async function getHumanApprovalQueueForJob(instanceRoot, jobId, options = {}) {
  return getHumanActionQueueForJob(instanceRoot, jobId, options);
}

export async function getOperatorStateForJob(instanceRoot, jobId, { client_id } = {}) {
  const job = await getJob(instanceRoot, jobId, { client_id });
  const work = await getWork(instanceRoot, job.work_ref.work_id);
  validateWorkBinding(job, work);
  const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
  const deliverableIds = new Set(deliverables.map(({ id }) => id));

  const executionRecords = await collectExecutionRecords(instanceRoot, job, work);
  const costUsage = projectCostUsage(executionRecords);
  const executions = [];
  const recoveryRetry = [];
  const blockers = [];
  const failuresRetries = [];
  const sideEffects = [];
  for (const { correlation, record } of executionRecords) {
    const reconciliation = await reconcileExecution(instanceRoot, correlation.execution_id);
    if (!record) {
      blockers.push(`missing-execution:${correlation.execution_id}`);
      executions.push({ correlation, record: null, reconciliation });
      continue;
    }
    const recovery = projectRecoveryRetry(record, reconciliation);
    executions.push({ correlation, record, reconciliation, recovery });
    recoveryRetry.push(recovery);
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

  const pendingHumanActions = await getHumanActionQueueForJob(instanceRoot, jobId, { client_id });
  for (const action of pendingHumanActions) {
    blockers.push(`human-action-pending:${action.run_id}:${action.grader_id}`);
  }
  const governedAutonomy = await listAutonomyAuditRecordsForJob(instanceRoot, jobId, { client_id });
  const auditCorrelation = projectAuditCorrelation({
    job,
    work,
    deliverables,
    executionRecords,
    reviews,
    qa,
    governedAutonomy,
  });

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
    recovery_retry: Object.freeze(recoveryRetry),
    cost_usage: costUsage,
    audit_correlation: auditCorrelation,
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
    pending_human_actions: pendingHumanActions,
    authority: Object.freeze({
      source: 'projection-only',
      job_status_grants_authority: false,
      agent_can_autoapprove: false,
      synthetic_human_decisions: false,
      human_evaluation_grants_authorization: false,
    }),
  });
}
