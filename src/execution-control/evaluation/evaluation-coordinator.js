import { randomUUID } from 'node:crypto';

import { loadEvaluationDefinition, snapshotEvaluationArtifacts } from '../../product-operations/agencyEvaluationHarness.js';
import {
  finalizeEvaluationRun,
  getEvaluationRun,
  openEvaluationRun,
  submitEvaluationResult,
} from '../../product-operations/agencyEvaluationRun.js';
import { executeAssignedGrader, recordHumanReview } from './grader-executor.js';

export const EVALUATION_COORDINATOR_OUTCOMES = Object.freeze([
  'NEEDS_EXECUTOR',
  'AWAITING_HUMAN_REVIEW',
  'COMPLETE',
]);

export const EVALUATION_COORDINATOR_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_EVALUATION_COORDINATOR_INVALID',
  HUMAN_NOT_PENDING: 'CREATIO_OS_EVALUATION_COORDINATOR_HUMAN_NOT_PENDING',
});

function coordinatorError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function executorFor(assignment, executors) {
  return executors?.byGraderId?.[assignment.graderId]
    || executors?.byType?.[assignment.graderType]
    || null;
}

function defaultResultId(runId, graderId) {
  return `${graderId}-${randomUUID()}`.slice(0, 127).replace(/-$/, '0');
}

function defaultGraderIdentity(runId, graderId) {
  return `evaluation-grader:${runId}:${graderId}:${randomUUID()}`;
}

export async function coordinateAutomatedEvaluation({
  instanceRoot,
  intelligenceRoot,
  runId,
  artifactRefs,
  artifactReader,
  executors,
  timeoutMs = 30000,
  resultIdFactory = defaultResultId,
  graderIdentityFactory = defaultGraderIdentity,
  now = () => new Date().toISOString(),
}) {
  let run = await getEvaluationRun(instanceRoot, runId);
  if (run.status === 'COMPLETE') {
    return {
      outcome: 'COMPLETE',
      run,
      aggregation: await finalizeEvaluationRun({ instanceRoot, runId, now }),
      executedGraders: [],
    };
  }
  if (run.status === 'STRUCTURE_VALIDATED') {
    run = await openEvaluationRun({ instanceRoot, intelligenceRoot, runId, now });
  }
  if (run.status !== 'COLLECTING') {
    throw coordinatorError(EVALUATION_COORDINATOR_ERROR_CODES.INVALID, `run '${runId}' is not coordinatable from ${run.status}`);
  }
  const definition = await loadEvaluationDefinition(intelligenceRoot, run.taskId);
  const artifactSnapshot = await snapshotEvaluationArtifacts({ instanceRoot, runId, artifactRefs, artifactReader, now });
  const artifactsByRef = new Map(artifactSnapshot.artifacts.map(({ ref, content }) => [ref, content]));
  const snapshotReader = async (ref) => {
    if (!artifactsByRef.has(ref)) throw coordinatorError(EVALUATION_COORDINATOR_ERROR_CODES.INVALID, `artifact '${ref}' is outside the run snapshot`);
    return artifactsByRef.get(ref);
  };
  const pendingAutomated = run.expectedGraders.filter(({ status, graderType }) => status === 'PENDING' && graderType !== 'human');
  const missingExecutors = pendingAutomated.filter((assignment) => !executorFor(assignment, executors));
  if (missingExecutors.length > 0) {
    return {
      outcome: 'NEEDS_EXECUTOR',
      run,
      missingGraders: missingExecutors.map(({ graderId, graderType }) => ({ graderId, graderType })),
      executedGraders: [],
    };
  }

  const executedGraders = [];
  for (const assignment of pendingAutomated) {
    const execution = await executeAssignedGrader({
      definition,
      run,
      graderId: assignment.graderId,
      resultId: resultIdFactory(runId, assignment.graderId),
      graderIdentityRef: graderIdentityFactory(runId, assignment.graderId),
      artifactRefs,
      artifactReader: snapshotReader,
      executor: executorFor(assignment, executors),
      timeoutMs,
      now,
    });
    const submission = await submitEvaluationResult({ instanceRoot, intelligenceRoot, result: execution.result, now });
    run = submission.manifest;
    executedGraders.push({
      graderId: assignment.graderId,
      resultId: execution.result.result_id,
      executionStatus: execution.execution.status,
      failureKind: execution.execution.failureKind,
      ...(execution.execution.providerExecution ? { providerExecution: execution.execution.providerExecution } : {}),
    });
  }

  const pendingHuman = run.expectedGraders.filter(({ status, graderType }) => status === 'PENDING' && graderType === 'human');
  if (pendingHuman.length > 0) {
    return {
      outcome: 'AWAITING_HUMAN_REVIEW',
      run,
      pendingHumanGraders: pendingHuman.map(({ graderId, roleId }) => ({ graderId, roleId })),
      executedGraders,
    };
  }

  return {
    outcome: 'COMPLETE',
    run,
    aggregation: await finalizeEvaluationRun({ instanceRoot, runId, now }),
    executedGraders,
  };
}

export async function continueWithHumanReview({
  instanceRoot,
  intelligenceRoot,
  runId,
  review,
  resultIdFactory = defaultResultId,
  now = () => new Date().toISOString(),
}) {
  let run = await getEvaluationRun(instanceRoot, runId);
  if (run.status === 'COMPLETE') {
    return { outcome: 'COMPLETE', run, aggregation: await finalizeEvaluationRun({ instanceRoot, runId, now }) };
  }
  if (run.status !== 'COLLECTING') {
    throw coordinatorError(EVALUATION_COORDINATOR_ERROR_CODES.INVALID, `run '${runId}' cannot accept human review from ${run.status}`);
  }
  const humanAssignment = run.expectedGraders.find(({ status, graderType }) => status === 'PENDING' && graderType === 'human');
  if (!humanAssignment) {
    throw coordinatorError(EVALUATION_COORDINATOR_ERROR_CODES.HUMAN_NOT_PENDING, `run '${runId}' has no pending human assignment`);
  }
  const otherPending = run.expectedGraders.filter(({ status, graderType }) => status === 'PENDING' && graderType !== 'human');
  if (otherPending.length > 0) {
    throw coordinatorError(EVALUATION_COORDINATOR_ERROR_CODES.INVALID, 'human review cannot bypass pending non-human assignments', otherPending.map(({ graderId }) => graderId));
  }
  if (!review || typeof review !== 'object') {
    throw coordinatorError(EVALUATION_COORDINATOR_ERROR_CODES.INVALID, 'explicit human review payload is required');
  }
  const definition = await loadEvaluationDefinition(intelligenceRoot, run.taskId);
  const result = recordHumanReview({
    definition,
    run,
    graderId: humanAssignment.graderId,
    resultId: review.resultId || resultIdFactory(runId, humanAssignment.graderId),
    reviewerRef: review.reviewerRef,
    artifactRefs: review.artifactRefs,
    verdict: review.verdict,
    gateResults: review.gateResults,
    findings: review.findings,
    limitations: review.limitations,
    humanDecisionRefs: review.humanDecisionRefs,
    rationale: review.rationale,
    reviewedAt: review.reviewedAt,
  });
  run = (await submitEvaluationResult({ instanceRoot, intelligenceRoot, result, now })).manifest;
  const aggregation = await finalizeEvaluationRun({ instanceRoot, runId, now });
  return { outcome: 'COMPLETE', run: await getEvaluationRun(instanceRoot, runId), aggregation, humanResultId: result.result_id };
}
