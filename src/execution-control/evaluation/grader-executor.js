import { validateEvaluationResult } from '../../product-operations/agencyEvaluationHarness.js';
import {
  isProviderModelExecutionResult,
  PROVIDER_MODEL_EXECUTION_STATUSES,
} from './provider-model-execution-adapter.js';

export const GRADER_EXECUTION_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_GRADER_EXECUTION_INVALID',
  UNASSIGNED: 'CREATIO_OS_GRADER_EXECUTION_UNASSIGNED',
  HUMAN_BOUNDARY: 'CREATIO_OS_GRADER_EXECUTION_HUMAN_BOUNDARY',
  INVALID_RESPONSE: 'CREATIO_OS_GRADER_EXECUTION_INVALID_RESPONSE',
});

function executionError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function assignmentFor(run, graderId) {
  const assignment = run?.expectedGraders?.find(({ graderId: id }) => id === graderId);
  if (!assignment || assignment.status !== 'PENDING') {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.UNASSIGNED, `grader '${graderId}' has no pending assignment`);
  }
  return assignment;
}

function baseResult({ definition, run, assignment, resultId, graderIdentityRef, artifactRefs, startedAt, completedAt }) {
  return {
    result_id: resultId,
    run_id: run.runId,
    task_id: run.taskId,
    subject_type: run.subjectType,
    service_id: run.serviceId,
    loop_id: run.loopId,
    profile_version: definition.profileVersion,
    grader_id: assignment.graderId,
    grader_type: assignment.graderType,
    creator_identity_ref: run.creatorIdentityRef,
    grader_identity_ref: graderIdentityRef,
    evaluated_artifact_refs: [...artifactRefs],
    started_at: startedAt,
    completed_at: completedAt,
    supersedes_result_id: null,
  };
}

function assertResult(result, definition) {
  const validation = validateEvaluationResult(result, definition);
  if (!validation.valid) {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.INVALID_RESPONSE, 'grader produced an invalid result', validation.errors);
  }
  return result;
}

function failureResult({ base, definition, failureKind, message }) {
  const evidenceRef = `execution://grader/${base.grader_id}/${failureKind}`;
  const assignedDimensions = definition.profile.dimensions.filter(({ method }) => method === base.grader_type);
  return {
    ...base,
    dimension_results: assignedDimensions.map(({ id }) => ({
      dimension_id: id,
      verdict: 'NOT_EVALUATED',
      rationale: `Grader execution ${failureKind}; no professional result was inferred.`,
      evidence_refs: [evidenceRef],
    })),
    findings: [{
      finding_id: `execution-${failureKind}`,
      severity: 'blocking',
      description: message,
      evidence_refs: [evidenceRef],
      revision_guidance: 'Retry with a healthy isolated grader or escalate for explicit human handling.',
    }],
    gate_results: definition.profile.gates.map(({ id }) => ({ gate_id: id, verdict: 'NOT_EVALUATED', evidence_refs: [evidenceRef] })),
    verdict: 'NOT_EVALUATED',
    limitations: [message],
    human_decision_refs: [],
    human_review_attestation: null,
  };
}

async function withTimeout(promise, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`grader timed out after ${timeoutMs}ms`);
          error.executionFailureKind = 'timeout';
          reject(error);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function executeAssignedGrader({
  definition,
  run,
  graderId,
  resultId,
  graderIdentityRef,
  artifactRefs,
  artifactReader,
  executor,
  timeoutMs = 30000,
  now = () => new Date().toISOString(),
}) {
  const assignment = assignmentFor(run, graderId);
  if (assignment.graderType === 'human') {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.HUMAN_BOUNDARY, 'human grader must use explicit human-review intake');
  }
  if (typeof artifactReader !== 'function' || typeof executor !== 'function') {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.INVALID, 'artifactReader and executor are required functions');
  }
  if (!Array.isArray(artifactRefs) || artifactRefs.length === 0 || !artifactRefs.every((ref) => typeof ref === 'string' && ref.length > 0)) {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.INVALID, 'at least one explicit artifact reference is required');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.INVALID, 'timeoutMs must be an integer from 1 to 300000');
  }
  const startedAt = now();
  const snapshots = [];
  for (const ref of artifactRefs) snapshots.push({ ref, content: await artifactReader(ref) });
  const envelope = deepFreeze({
    contractVersion: 1,
    runId: run.runId,
    taskId: run.taskId,
    subjectType: run.subjectType,
    subjectId: run.subjectId,
    serviceId: run.serviceId,
    loopId: run.loopId,
    suiteId: run.suiteId,
    grader: { id: assignment.graderId, type: assignment.graderType, roleId: assignment.roleId },
    assignedDimensions: definition.profile.dimensions.filter(({ method }) => method === assignment.graderType),
    gates: definition.profile.gates,
    task: definition.task,
    artifacts: snapshots,
    timeoutMs,
  });
  try {
    const executionPromise = Promise.resolve().then(() => executor(envelope));
    const rawResponse = executor.providerModelExecutionAdapter === true
      ? await executionPromise
      : await withTimeout(executionPromise, timeoutMs);
    let response = rawResponse;
    let providerExecution = null;
    if (isProviderModelExecutionResult(rawResponse)) {
      providerExecution = rawResponse.execution;
      if (rawResponse.status !== PROVIDER_MODEL_EXECUTION_STATUSES.SUCCEEDED) {
        const error = new Error(`provider model execution did not succeed: ${rawResponse.status}`);
        error.executionFailureKind = rawResponse.execution?.failure?.kind || 'provider_failure';
        error.providerExecution = providerExecution;
        throw error;
      }
      response = rawResponse.output;
    }
    const completedAt = now();
    const result = {
      ...baseResult({ definition, run, assignment, resultId, graderIdentityRef, artifactRefs, startedAt, completedAt }),
      dimension_results: response?.dimension_results,
      findings: response?.findings,
      gate_results: response?.gate_results,
      verdict: response?.verdict,
      limitations: response?.limitations,
      human_decision_refs: [],
      human_review_attestation: null,
    };
    return {
      result: assertResult(result, definition),
      execution: {
        status: 'SUCCEEDED',
        failureKind: null,
        ...(providerExecution ? { providerExecution } : {}),
      },
      envelope,
    };
  } catch (cause) {
    if (cause?.code === GRADER_EXECUTION_ERROR_CODES.INVALID_RESPONSE) throw cause;
    const failureKind = cause?.executionFailureKind || 'failure';
    const completedAt = now();
    const base = baseResult({ definition, run, assignment, resultId, graderIdentityRef, artifactRefs, startedAt, completedAt });
    const result = failureResult({ base, definition, failureKind, message: cause?.message || 'grader execution failed' });
    return {
      result: assertResult(result, definition),
      execution: {
        status: 'FAILED',
        failureKind,
        ...(cause?.providerExecution ? { providerExecution: cause.providerExecution } : {}),
      },
      envelope,
    };
  }
}

export function recordHumanReview({
  definition,
  run,
  graderId,
  resultId,
  reviewerRef,
  artifactRefs,
  verdict,
  gateResults,
  findings = [],
  limitations = [],
  humanDecisionRefs = [],
  rationale,
  reviewedAt,
}) {
  const assignment = assignmentFor(run, graderId);
  if (assignment.graderType !== 'human') {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.HUMAN_BOUNDARY, 'non-human grader cannot use human-review intake');
  }
  if (![reviewerRef, rationale, reviewedAt, resultId].every((value) => typeof value === 'string' && value.length > 0)) {
    throw executionError(GRADER_EXECUTION_ERROR_CODES.INVALID, 'human review requires reviewer, rationale, timestamp, and result identity');
  }
  const result = {
    ...baseResult({
      definition,
      run,
      assignment,
      resultId,
      graderIdentityRef: reviewerRef,
      artifactRefs,
      startedAt: reviewedAt,
      completedAt: reviewedAt,
    }),
    dimension_results: [],
    findings,
    gate_results: gateResults,
    verdict,
    limitations,
    human_decision_refs: humanDecisionRefs,
    human_review_attestation: { reviewer_ref: reviewerRef, reviewed_at: reviewedAt, rationale },
  };
  return assertResult(result, definition);
}
