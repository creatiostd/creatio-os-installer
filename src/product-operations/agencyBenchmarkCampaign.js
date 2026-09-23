import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import yaml from 'js-yaml';

import { listEvaluationResults, loadEvaluationDefinition, startEvaluationDryRun } from './agencyEvaluationHarness.js';
import { finalizeEvaluationRun, getEvaluationRun } from './agencyEvaluationRun.js';

export const BENCHMARK_CAMPAIGN_STORAGE_DIR = 'records/evaluations/benchmarks';
export const BENCHMARK_CAMPAIGN_STATES = Object.freeze([
  'PLANNED',
  'RUNNING',
  'AWAITING_HUMAN_REVIEW',
  'READY_FOR_ANALYSIS',
  'ANALYZED',
]);

export const BENCHMARK_CAMPAIGN_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_BENCHMARK_CAMPAIGN_INVALID',
  NOT_FOUND: 'CREATIO_OS_BENCHMARK_CAMPAIGN_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_BENCHMARK_CAMPAIGN_ALREADY_EXISTS',
  INVALID_STATE: 'CREATIO_OS_BENCHMARK_CAMPAIGN_INVALID_STATE',
  INCOMPLETE: 'CREATIO_OS_BENCHMARK_CAMPAIGN_INCOMPLETE',
  CORRUPT: 'CREATIO_OS_BENCHMARK_CAMPAIGN_CORRUPT',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])?$/;

function campaignError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity of at most 80 characters`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, 'invalid benchmark campaign path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, 'benchmark campaign path escapes its root');
  }
  return target;
}

function paths(instanceRoot, campaignId) {
  requireId(campaignId, 'campaignId');
  const dir = safePath(instanceRoot, BENCHMARK_CAMPAIGN_STORAGE_DIR, campaignId);
  return { dir, manifest: safePath(dir, 'campaign.json'), report: safePath(dir, 'analysis.json') };
}

async function parseJson(path, notFoundCode, label) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw campaignError(notFoundCode, `${label} not found`);
    if (cause instanceof SyntaxError) throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `${label} is corrupt`);
    throw cause;
  }
}

async function replaceJson(path, value) {
  const temporary = join(dirname(path), `.${randomUUID()}.tmp`);
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await rename(temporary, path);
}

async function loadSuite(intelligenceRoot, suiteId) {
  const registryPath = safePath(intelligenceRoot, 'registry', 'agency-benchmark-registry.yaml');
  let registry;
  try {
    registry = yaml.load(await readFile(registryPath, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, 'benchmark registry not found');
    throw cause;
  }
  const suite = registry.suites?.find(({ suite_id }) => suite_id === suiteId);
  if (!suite) throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, `benchmark suite '${suiteId}' not found`);
  return suite;
}

export async function getBenchmarkCampaign(instanceRoot, campaignId) {
  return parseJson(paths(instanceRoot, campaignId).manifest, BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, `campaign '${campaignId}'`);
}

export async function createBenchmarkCampaign({ instanceRoot, intelligenceRoot, suiteId, campaignId, creatorIdentityRef, now = () => new Date().toISOString() }) {
  const campaignPaths = paths(instanceRoot, campaignId);
  const suite = await loadSuite(intelligenceRoot, suiteId);
  if (!Number.isInteger(suite.minimum_runs_per_task) || suite.minimum_runs_per_task < 2) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suiteId}' has invalid repetition requirements`);
  }
  const plan = [];
  let sequence = 1;
  for (const taskId of suite.task_refs) {
    const definition = await loadEvaluationDefinition(intelligenceRoot, taskId);
    if (definition.suite.suite_id !== suiteId) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `task '${taskId}' does not belong to suite '${suiteId}'`);
    }
    for (let repetition = 1; repetition <= suite.minimum_runs_per_task; repetition += 1) {
      plan.push({
        runId: `${campaignId}-run-${String(sequence).padStart(2, '0')}`,
        taskId,
        repetition,
        status: 'PLANNED',
      });
      sequence += 1;
    }
  }
  await mkdir(campaignPaths.dir, { recursive: true });
  const campaign = {
    schemaVersion: 1,
    campaignId,
    suiteId,
    serviceId: suite.service_id,
    suiteStatusAtCreation: suite.status,
    minimumRunsPerTask: suite.minimum_runs_per_task,
    creatorIdentityRef,
    status: 'PLANNED',
    plan,
    coverage: { planned: plan.length, started: 0, completed: 0 },
    createdAt: now(),
    analysisRef: null,
    calibrationEligible: false,
  };
  try {
    await writeFile(campaignPaths.manifest, `${JSON.stringify(campaign, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.ALREADY_EXISTS, `campaign '${campaignId}' already exists`);
    throw cause;
  }
  for (const item of plan) {
    await startEvaluationDryRun({
      instanceRoot,
      intelligenceRoot,
      taskId: item.taskId,
      runId: item.runId,
      creatorIdentityRef,
      now,
    });
  }
  return campaign;
}

export async function transitionBenchmarkCampaign({ instanceRoot, campaignId, expectedStatus, nextStatus, planStatuses, now = () => new Date().toISOString() }) {
  if (!BENCHMARK_CAMPAIGN_STATES.includes(nextStatus)) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, `unknown campaign state '${nextStatus}'`);
  }
  const campaignPaths = paths(instanceRoot, campaignId);
  const campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.status !== expectedStatus) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID_STATE, `campaign '${campaignId}' expected ${expectedStatus}, found ${campaign.status}`);
  }
  const statuses = planStatuses || new Map();
  const plan = campaign.plan.map((item) => statuses.has(item.runId) ? { ...item, status: statuses.get(item.runId) } : item);
  const updated = {
    ...campaign,
    status: nextStatus,
    plan,
    coverage: {
      planned: plan.length,
      started: plan.filter(({ status }) => status !== 'PLANNED').length,
      completed: plan.filter(({ status }) => status === 'COMPLETE').length,
    },
    updatedAt: now(),
  };
  await replaceJson(campaignPaths.manifest, updated);
  return updated;
}

function distribution(values) {
  return Object.fromEntries([...new Set(values)].sort().map((value) => [value, values.filter((candidate) => candidate === value).length]));
}

export async function analyzeBenchmarkCampaign({ instanceRoot, intelligenceRoot, campaignId, now = () => new Date().toISOString() }) {
  const campaignPaths = paths(instanceRoot, campaignId);
  const campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.status === 'ANALYZED') {
    return parseJson(campaignPaths.report, BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `analysis for '${campaignId}'`);
  }
  if (campaign.status !== 'READY_FOR_ANALYSIS') {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID_STATE, `campaign '${campaignId}' is not ready for analysis`);
  }
  const runEvidence = [];
  for (const item of campaign.plan) {
    const run = await getEvaluationRun(instanceRoot, item.runId);
    if (run.status !== 'COMPLETE') {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INCOMPLETE, `run '${item.runId}' is not complete`);
    }
    const aggregation = await finalizeEvaluationRun({ instanceRoot, runId: item.runId, now });
    const results = await listEvaluationResults(instanceRoot, item.runId);
    runEvidence.push({ item, aggregation, results });
  }
  const tasks = [];
  const disagreementCandidates = [];
  for (const taskId of [...new Set(campaign.plan.map(({ taskId }) => taskId))]) {
    const evidence = runEvidence.filter(({ item }) => item.taskId === taskId);
    const aggregateVerdicts = evidence.map(({ aggregation }) => aggregation.aggregateVerdict);
    const graderIds = [...new Set(evidence.flatMap(({ results }) => results.map(({ grader_id }) => grader_id)))];
    const graderStability = graderIds.map((graderId) => {
      const verdicts = evidence.flatMap(({ results }) => results.filter(({ grader_id }) => grader_id === graderId).map(({ verdict }) => verdict));
      const stable = new Set(verdicts).size <= 1;
      if (!stable) disagreementCandidates.push({ scope: 'grader-verdict', taskId, graderId, observedVerdicts: distribution(verdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
      return { graderId, verdictDistribution: distribution(verdicts), stable };
    });
    const dimensionKeys = [...new Set(evidence.flatMap(({ results }) => results.flatMap((result) =>
      result.dimension_results.map(({ dimension_id }) => `${result.grader_id}:${dimension_id}`))))];
    const dimensionStability = dimensionKeys.map((key) => {
      const [graderId, dimensionId] = key.split(':');
      const verdicts = evidence.flatMap(({ results }) => results
        .filter(({ grader_id }) => grader_id === graderId)
        .flatMap(({ dimension_results }) => dimension_results
          .filter(({ dimension_id }) => dimension_id === dimensionId)
          .map(({ verdict }) => verdict)));
      const stable = new Set(verdicts).size <= 1;
      if (!stable) disagreementCandidates.push({ scope: 'dimension-verdict', taskId, graderId, dimensionId, observedVerdicts: distribution(verdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
      return { graderId, dimensionId, verdictDistribution: distribution(verdicts), stable };
    });
    const gateKeys = [...new Set(evidence.flatMap(({ results }) => results.flatMap((result) =>
      result.gate_results.map(({ gate_id }) => `${result.grader_id}:${gate_id}`))))];
    const gateStability = gateKeys.map((key) => {
      const [graderId, gateId] = key.split(':');
      const verdicts = evidence.flatMap(({ results }) => results
        .filter(({ grader_id }) => grader_id === graderId)
        .flatMap(({ gate_results }) => gate_results
          .filter(({ gate_id }) => gate_id === gateId)
          .map(({ verdict }) => verdict)));
      const stable = new Set(verdicts).size <= 1;
      if (!stable) disagreementCandidates.push({ scope: 'gate-verdict', taskId, graderId, gateId, observedVerdicts: distribution(verdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
      return { graderId, gateId, verdictDistribution: distribution(verdicts), stable };
    });
    const aggregateStable = new Set(aggregateVerdicts).size <= 1;
    if (!aggregateStable) disagreementCandidates.push({ scope: 'aggregate-verdict', taskId, observedVerdicts: distribution(aggregateVerdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
    tasks.push({
      taskId,
      plannedRuns: campaign.minimumRunsPerTask,
      completedRuns: evidence.length,
      aggregateVerdictDistribution: distribution(aggregateVerdicts),
      aggregateStable,
      graderStability,
      dimensionStability,
      gateStability,
      notEvaluatedResults: evidence.flatMap(({ results }) => results).filter(({ verdict }) => verdict === 'NOT_EVALUATED').length,
      blockingFindingCount: evidence.reduce((sum, { aggregation }) => sum + aggregation.blockingFindingRefs.length, 0),
    });
  }
  const definitions = await Promise.all(tasks.map(({ taskId }) => loadEvaluationDefinition(intelligenceRoot, taskId)));
  const unreviewedTasks = definitions.filter(({ taskRegistration }) => !taskRegistration.human_review.reviewed).map(({ task }) => task.task_id);
  const report = {
    schemaVersion: 1,
    campaignId,
    suiteId: campaign.suiteId,
    status: 'DRAFT_DISAGREEMENT_REPORT',
    coverage: { planned: campaign.plan.length, completed: runEvidence.length, complete: runEvidence.length === campaign.plan.length },
    tasks,
    disagreementCandidates,
    humanAdjudicationRequired: disagreementCandidates.length > 0,
    unreviewedGoldenTasks: unreviewedTasks,
    calibrationEligible: false,
    calibrationBlockers: [
      ...(unreviewedTasks.length > 0 ? ['golden-tasks-not-human-reviewed'] : []),
      ...(disagreementCandidates.length > 0 ? ['disagreements-not-adjudicated'] : []),
      'human-calibration-record-not-approved',
    ],
    generatedAt: now(),
  };
  try {
    await writeFile(campaignPaths.report, `${JSON.stringify(report, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.ALREADY_EXISTS, `analysis for '${campaignId}' already exists`);
    throw cause;
  }
  await replaceJson(campaignPaths.manifest, {
    ...campaign,
    status: 'ANALYZED',
    analysisRef: `${BENCHMARK_CAMPAIGN_STORAGE_DIR}/${campaignId}/analysis.json`,
    calibrationEligible: false,
    analyzedAt: report.generatedAt,
  });
  return report;
}
