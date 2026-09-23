import { loadEvaluationDefinition } from '../../product-operations/agencyEvaluationHarness.js';
import {
  analyzeBenchmarkCampaign,
  getBenchmarkCampaign,
  transitionBenchmarkCampaign,
} from '../../product-operations/agencyBenchmarkCampaign.js';
import { continueWithHumanReview, coordinateAutomatedEvaluation } from './evaluation-coordinator.js';

export const BENCHMARK_COORDINATOR_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_BENCHMARK_COORDINATOR_INVALID',
  NEEDS_EXECUTOR: 'CREATIO_OS_BENCHMARK_COORDINATOR_NEEDS_EXECUTOR',
  NEEDS_HUMAN_REVIEW: 'CREATIO_OS_BENCHMARK_COORDINATOR_NEEDS_HUMAN_REVIEW',
});

function coordinatorError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function resolveExecutor(assignment, executors) {
  return executors?.byGraderId?.[assignment.graderId] || executors?.byType?.[assignment.graderType] || null;
}

export async function coordinateBenchmarkAutomatedPhase({
  instanceRoot,
  intelligenceRoot,
  campaignId,
  artifactRefsFor,
  artifactReader,
  executors,
  timeoutMs = 30000,
  resultIdFactory,
  graderIdentityFactory,
  now = () => new Date().toISOString(),
}) {
  let campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.status === 'AWAITING_HUMAN_REVIEW') {
    return { outcome: 'AWAITING_HUMAN_REVIEW', campaign, runs: [] };
  }
  if (!['PLANNED', 'RUNNING'].includes(campaign.status)) {
    throw coordinatorError(BENCHMARK_COORDINATOR_ERROR_CODES.INVALID, `campaign '${campaignId}' cannot run automated phase from ${campaign.status}`);
  }
  if (typeof artifactRefsFor !== 'function' || typeof artifactReader !== 'function') {
    throw coordinatorError(BENCHMARK_COORDINATOR_ERROR_CODES.INVALID, 'artifactRefsFor and artifactReader are required');
  }

  const missing = [];
  for (const item of campaign.plan) {
    const definition = await loadEvaluationDefinition(intelligenceRoot, item.taskId);
    for (const grader of definition.profile.graders.filter(({ type }) => type !== 'human')) {
      const assignment = { graderId: grader.id, graderType: grader.type };
      if (!resolveExecutor(assignment, executors)) missing.push({ taskId: item.taskId, graderId: grader.id, graderType: grader.type });
    }
  }
  const uniqueMissing = [...new Map(missing.map((entry) => [`${entry.taskId}:${entry.graderId}`, entry])).values()];
  if (uniqueMissing.length > 0) {
    return { outcome: 'NEEDS_EXECUTOR', campaign, missingGraders: uniqueMissing, runs: [] };
  }

  if (campaign.status === 'PLANNED') {
    campaign = await transitionBenchmarkCampaign({ instanceRoot, campaignId, expectedStatus: 'PLANNED', nextStatus: 'RUNNING', now });
  }
  const runs = [];
  const statuses = new Map();
  for (const item of campaign.plan) {
    const outcome = await coordinateAutomatedEvaluation({
      instanceRoot,
      intelligenceRoot,
      runId: item.runId,
      artifactRefs: await artifactRefsFor(item.taskId, item.runId, item.repetition),
      artifactReader,
      executors,
      timeoutMs,
      ...(resultIdFactory ? { resultIdFactory } : {}),
      ...(graderIdentityFactory ? { graderIdentityFactory } : {}),
      now,
    });
    if (outcome.outcome !== 'AWAITING_HUMAN_REVIEW' && outcome.outcome !== 'COMPLETE') {
      throw coordinatorError(BENCHMARK_COORDINATOR_ERROR_CODES.NEEDS_EXECUTOR, `run '${item.runId}' did not reach human review`, outcome);
    }
    statuses.set(item.runId, outcome.outcome);
    runs.push({ runId: item.runId, taskId: item.taskId, outcome: outcome.outcome, executedGraders: outcome.executedGraders });
  }
  campaign = await transitionBenchmarkCampaign({
    instanceRoot,
    campaignId,
    expectedStatus: 'RUNNING',
    nextStatus: 'AWAITING_HUMAN_REVIEW',
    planStatuses: statuses,
    now,
  });
  return { outcome: 'AWAITING_HUMAN_REVIEW', campaign, runs };
}

export async function continueBenchmarkHumanPhase({
  instanceRoot,
  intelligenceRoot,
  campaignId,
  reviewsByRun,
  resultIdFactory,
  now = () => new Date().toISOString(),
}) {
  let campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.status === 'READY_FOR_ANALYSIS') return { outcome: 'READY_FOR_ANALYSIS', campaign, runs: [] };
  if (campaign.status !== 'AWAITING_HUMAN_REVIEW') {
    throw coordinatorError(BENCHMARK_COORDINATOR_ERROR_CODES.INVALID, `campaign '${campaignId}' cannot accept human phase from ${campaign.status}`);
  }
  const missingReviews = campaign.plan.filter(({ runId, status }) => status !== 'COMPLETE' && !reviewsByRun?.[runId]).map(({ runId }) => runId);
  if (missingReviews.length > 0) {
    return { outcome: 'NEEDS_HUMAN_REVIEW', campaign, missingRunIds: missingReviews, runs: [] };
  }
  const runs = [];
  const statuses = new Map();
  for (const item of campaign.plan) {
    if (item.status === 'COMPLETE') {
      statuses.set(item.runId, 'COMPLETE');
      continue;
    }
    const outcome = await continueWithHumanReview({
      instanceRoot,
      intelligenceRoot,
      runId: item.runId,
      review: reviewsByRun[item.runId],
      ...(resultIdFactory ? { resultIdFactory } : {}),
      now,
    });
    statuses.set(item.runId, outcome.outcome);
    runs.push({ runId: item.runId, taskId: item.taskId, outcome: outcome.outcome, aggregateVerdict: outcome.aggregation.aggregateVerdict });
  }
  campaign = await transitionBenchmarkCampaign({
    instanceRoot,
    campaignId,
    expectedStatus: 'AWAITING_HUMAN_REVIEW',
    nextStatus: 'READY_FOR_ANALYSIS',
    planStatuses: statuses,
    now,
  });
  return { outcome: 'READY_FOR_ANALYSIS', campaign, runs };
}

export async function analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId, now = () => new Date().toISOString() }) {
  const report = await analyzeBenchmarkCampaign({ instanceRoot, intelligenceRoot, campaignId, now });
  return { outcome: 'ANALYZED', campaign: await getBenchmarkCampaign(instanceRoot, campaignId), report };
}

