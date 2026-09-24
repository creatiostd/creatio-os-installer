import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import yaml from 'js-yaml';

import { listEvaluationResults, loadEvaluationDefinition, startEvaluationDryRun } from './agencyEvaluationHarness.js';
import { bindEvaluationRunCreatorIdentity, EVALUATION_RUN_ERROR_CODES, finalizeEvaluationRun, getEvaluationRun } from './agencyEvaluationRun.js';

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
  IDENTITY_COLLISION: 'CREATIO_OS_BENCHMARK_CAMPAIGN_IDENTITY_COLLISION',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])?$/;
const CONTROL_VERDICTS = Object.freeze(['PASS', 'REVISE', 'BLOCK']);
const VERDICT_SEVERITY = Object.freeze({ PASS: 0, NOT_EVALUATED: 1, REVISE: 2, BLOCK: 3 });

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

async function optionalJson(path, label) {
  try {
    return await parseJson(path, BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, label);
  } catch (cause) {
    if (cause?.code === BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND) return null;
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
  const serviceSuites = registry.suites?.filter(({ suite_id }) => suite_id === suiteId) || [];
  const adaptivePath = safePath(intelligenceRoot, 'registry', 'agency-adaptive-evaluation-registry.yaml');
  let adaptive;
  try {
    adaptive = yaml.load(await readFile(adaptivePath, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, `benchmark suite '${suiteId}' not found`);
    throw cause;
  }
  const adaptiveProfiles = adaptive.profiles?.filter(({ benchmark_suite }) => benchmark_suite?.suite_id === suiteId) || [];
  if (serviceSuites.length + adaptiveProfiles.length > 1) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.IDENTITY_COLLISION, `benchmark suite identity '${suiteId}' is not unique across registries`);
  }
  const suite = serviceSuites[0];
  if (suite) return { ...suite, subjectType: 'service', subjectId: suite.service_id };
  const profile = adaptiveProfiles[0];
  if (!profile) throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, `benchmark suite '${suiteId}' not found`);
  return {
    ...profile.benchmark_suite,
    task_refs: [...profile.benchmark_suite.golden_task_refs],
    loop_id: profile.loop_id,
    subjectType: 'adaptive-loop',
    subjectId: profile.loop_id,
  };
}

function calibrationControlsForSuite(suite) {
  const controls = suite.calibration_controls;
  if (controls == null) return new Map();
  if (!Array.isArray(controls) || controls.length !== suite.minimum_runs_per_task) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' must define one calibration control per repetition`);
  }
  const byRepetition = new Map();
  for (const control of controls) {
    if (!control || typeof control !== 'object') {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' contains an invalid calibration control`);
    }
    requireId(control.control_id, 'calibration control id');
    if (!Number.isInteger(control.repetition) || control.repetition < 1 || control.repetition > suite.minimum_runs_per_task) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' contains an invalid control repetition`);
    }
    if (byRepetition.has(control.repetition)) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' contains duplicate control repetition '${control.repetition}'`);
    }
    if (!CONTROL_VERDICTS.includes(control.expected_verdict)) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' contains an invalid expected control verdict`);
    }
    if (!Array.isArray(control.failure_mode_refs)
      || control.failure_mode_refs.some((ref) => typeof ref !== 'string' || !ID_PATTERN.test(ref))) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' contains invalid control failure modes`);
    }
    if (control.expected_verdict !== 'PASS' && control.failure_mode_refs.length === 0) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' non-PASS controls require failure modes`);
    }
    byRepetition.set(control.repetition, {
      controlId: control.control_id,
      expectedVerdict: control.expected_verdict,
      failureModeRefs: [...control.failure_mode_refs],
    });
  }
  if (byRepetition.size !== suite.minimum_runs_per_task) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' calibration control coverage is incomplete`);
  }
  const expected = new Set([...byRepetition.values()].map(({ expectedVerdict }) => expectedVerdict));
  if (CONTROL_VERDICTS.some((verdict) => !expected.has(verdict))) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suite.suite_id}' controls must cover PASS, REVISE, and BLOCK`);
  }
  return byRepetition;
}

export async function getBenchmarkCampaign(instanceRoot, campaignId) {
  return parseJson(paths(instanceRoot, campaignId).manifest, BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND, `campaign '${campaignId}'`);
}

export async function bindBenchmarkCreatorIdentity({ instanceRoot, campaignId, creatorIdentityRef, now = () => new Date().toISOString() }) {
  if (typeof creatorIdentityRef !== 'string' || creatorIdentityRef.length === 0) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, 'creatorIdentityRef is required');
  }
  const campaignPaths = paths(instanceRoot, campaignId);
  const campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.status !== 'PLANNED') {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID_STATE, `campaign '${campaignId}' creator identity cannot change from ${campaign.status}`);
  }
  const runs = await Promise.all(campaign.plan.map(({ runId }) => getEvaluationRun(instanceRoot, runId)));
  if (runs.some(({ status, resultCount }) => status !== 'STRUCTURE_VALIDATED' || resultCount !== 0)) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID_STATE, `campaign '${campaignId}' contains a run that already started`);
  }
  for (const { runId } of campaign.plan) {
    await bindEvaluationRunCreatorIdentity({ instanceRoot, runId, creatorIdentityRef, now });
  }
  const updated = {
    ...campaign,
    creatorRoleRef: campaign.creatorRoleRef || campaign.creatorIdentityRef,
    creatorIdentityRef,
    creatorIdentityBoundAt: now(),
  };
  await replaceJson(campaignPaths.manifest, updated);
  return updated;
}

async function ensureCampaignRuns({ instanceRoot, intelligenceRoot, campaign, now }) {
  const createdRunIds = [];
  const existingRunIds = [];
  for (const item of campaign.plan) {
    let run = null;
    try {
      run = await getEvaluationRun(instanceRoot, item.runId);
    } catch (cause) {
      if (cause?.code !== EVALUATION_RUN_ERROR_CODES.NOT_FOUND) throw cause;
    }
    if (run) {
      const expectedCreator = campaign.creatorRoleRef || campaign.creatorIdentityRef;
      const actualCreator = run.creatorRoleRef || run.creatorIdentityRef;
      if (run.taskId !== item.taskId || run.suiteId !== campaign.suiteId || actualCreator !== expectedCreator) {
        throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `run '${item.runId}' does not match campaign '${campaign.campaignId}'`);
      }
      existingRunIds.push(item.runId);
      continue;
    }
    await startEvaluationDryRun({
      instanceRoot,
      intelligenceRoot,
      taskId: item.taskId,
      runId: item.runId,
      creatorIdentityRef: campaign.creatorRoleRef || campaign.creatorIdentityRef,
      now,
    });
    createdRunIds.push(item.runId);
  }
  return { createdRunIds, existingRunIds };
}

export async function createBenchmarkCampaign({ instanceRoot, intelligenceRoot, suiteId, campaignId, creatorIdentityRef, now = () => new Date().toISOString() }) {
  const campaignPaths = paths(instanceRoot, campaignId);
  const suite = await loadSuite(intelligenceRoot, suiteId);
  if (!Number.isInteger(suite.minimum_runs_per_task) || suite.minimum_runs_per_task < 2) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `suite '${suiteId}' has invalid repetition requirements`);
  }
  const calibrationControls = calibrationControlsForSuite(suite);
  const plan = [];
  let sequence = 1;
  for (const taskId of suite.task_refs) {
    const definition = await loadEvaluationDefinition(intelligenceRoot, taskId);
    if (definition.suite.suite_id !== suiteId || definition.subjectType !== suite.subjectType || definition.subjectId !== suite.subjectId) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `task '${taskId}' does not belong to suite '${suiteId}'`);
    }
    for (let repetition = 1; repetition <= suite.minimum_runs_per_task; repetition += 1) {
      plan.push({
        runId: `${campaignId}-run-${String(sequence).padStart(2, '0')}`,
        taskId,
        repetition,
        calibrationControl: calibrationControls.get(repetition) || null,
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
    subjectType: suite.subjectType,
    subjectId: suite.subjectId,
    serviceId: suite.subjectType === 'service' ? suite.subjectId : null,
    loopId: suite.subjectType === 'adaptive-loop' ? suite.subjectId : null,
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
  let manifestCreated = false;
  try {
    await writeFile(campaignPaths.manifest, `${JSON.stringify(campaign, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    manifestCreated = true;
  } catch (cause) {
    if (cause?.code === 'EEXIST') {
      const existing = await getBenchmarkCampaign(instanceRoot, campaignId);
      const comparablePlan = (value) => value.plan.map(({ runId, taskId, repetition, calibrationControl }) => ({ runId, taskId, repetition, calibrationControl: calibrationControl || null }));
      if (existing.suiteId !== suiteId
        || existing.status !== 'PLANNED'
        || JSON.stringify(comparablePlan(existing)) !== JSON.stringify(comparablePlan(campaign))) {
        throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.ALREADY_EXISTS, `campaign '${campaignId}' already exists with different or started state`);
      }
      await ensureCampaignRuns({ instanceRoot, intelligenceRoot, campaign: existing, now });
      return { ...existing, creationReconciled: true };
    }
    throw cause;
  }
  const recovery = await ensureCampaignRuns({ instanceRoot, intelligenceRoot, campaign, now });
  return { ...campaign, manifestCreated, recovery };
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
  const allowedTransitions = {
    PLANNED: ['RUNNING'],
    RUNNING: ['AWAITING_HUMAN_REVIEW'],
    AWAITING_HUMAN_REVIEW: ['READY_FOR_ANALYSIS'],
  };
  if (!allowedTransitions[campaign.status]?.includes(nextStatus)) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID_STATE, `campaign '${campaignId}' cannot transition from ${campaign.status} to ${nextStatus}`);
  }
  const statuses = planStatuses || new Map();
  if (!(statuses instanceof Map)) throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, 'planStatuses must be a Map');
  const plannedRunIds = new Set(campaign.plan.map(({ runId }) => runId));
  for (const [runId, status] of statuses) {
    if (!plannedRunIds.has(runId)) throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, `unknown campaign run '${runId}'`);
    if (!['PLANNED', 'AWAITING_HUMAN_REVIEW', 'COMPLETE'].includes(status)) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID, `invalid campaign run status '${status}'`);
    }
  }
  const plan = campaign.plan.map((item) => statuses.has(item.runId) ? { ...item, status: statuses.get(item.runId) } : item);
  if (nextStatus === 'AWAITING_HUMAN_REVIEW'
    && plan.some(({ status }) => !['AWAITING_HUMAN_REVIEW', 'COMPLETE'].includes(status))) {
    throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INCOMPLETE, `campaign '${campaignId}' has runs that did not reach human review`);
  }
  if (nextStatus === 'AWAITING_HUMAN_REVIEW') {
    for (const { runId, status } of plan) {
      const run = await getEvaluationRun(instanceRoot, runId);
      const automatedPending = run.expectedGraders?.filter(({ graderType, status: graderStatus }) =>
        graderType !== 'human' && graderStatus !== 'SUBMITTED') || [];
      const humanPending = run.expectedGraders?.some(({ graderType, status: graderStatus }) =>
        graderType === 'human' && graderStatus === 'PENDING');
      const reachedBoundary = status === 'COMPLETE'
        ? run.status === 'COMPLETE'
        : run.status === 'COLLECTING' && automatedPending.length === 0 && humanPending;
      if (!reachedBoundary) {
        throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INCOMPLETE, `run '${runId}' did not durably reach human review`);
      }
    }
  }
  if (nextStatus === 'READY_FOR_ANALYSIS') {
    if (plan.some(({ status }) => status !== 'COMPLETE')) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INCOMPLETE, `campaign '${campaignId}' has incomplete plan entries`);
    }
    for (const { runId } of plan) {
      const run = await getEvaluationRun(instanceRoot, runId);
      if (run.status !== 'COMPLETE') {
        throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.INCOMPLETE, `run '${runId}' is not complete`);
      }
    }
  }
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

function controlAnalysis(runEvidence) {
  const controlled = runEvidence.filter(({ item }) => item.calibrationControl);
  if (controlled.length === 0) {
    return {
      required: false,
      demonstrated: false,
      expectedVerdictCoverage: {},
      observedVerdictCoverage: {},
      confusionMatrix: {},
      controls: [],
      failureModeDetection: [],
      falsePasses: [],
      falseBlocks: [],
    };
  }
  const controls = controlled.map(({ item, aggregation }) => {
    const expectedVerdict = item.calibrationControl.expectedVerdict;
    const observedVerdict = aggregation.aggregateVerdict;
    const matched = expectedVerdict === observedVerdict;
    const expectedSeverity = VERDICT_SEVERITY[expectedVerdict];
    const observedSeverity = VERDICT_SEVERITY[observedVerdict];
    return {
      controlId: item.calibrationControl.controlId,
      runId: item.runId,
      taskId: item.taskId,
      repetition: item.repetition,
      expectedVerdict,
      observedVerdict,
      failureModeRefs: item.calibrationControl.failureModeRefs,
      matched,
      falsePass: observedSeverity < expectedSeverity,
      falseBlock: observedSeverity > expectedSeverity,
    };
  });
  const expectedVerdicts = controls.map(({ expectedVerdict }) => expectedVerdict);
  const observedVerdicts = controls.map(({ observedVerdict }) => observedVerdict);
  const confusionMatrix = {};
  for (const control of controls) {
    confusionMatrix[control.expectedVerdict] ||= {};
    confusionMatrix[control.expectedVerdict][control.observedVerdict] = (confusionMatrix[control.expectedVerdict][control.observedVerdict] || 0) + 1;
  }
  const failureModes = [...new Set(controls.flatMap(({ failureModeRefs }) => failureModeRefs))].sort();
  const failureModeDetection = failureModes.map((failureMode) => {
    const evidence = controls.filter(({ failureModeRefs }) => failureModeRefs.includes(failureMode));
    return {
      failureMode,
      detected: evidence.length > 0 && evidence.every(({ matched }) => matched),
      controlRefs: evidence.map(({ controlId }) => controlId),
      runRefs: evidence.map(({ runId }) => runId),
    };
  });
  const requiredVerdictsCovered = CONTROL_VERDICTS.every((verdict) => expectedVerdicts.includes(verdict));
  return {
    required: true,
    demonstrated: requiredVerdictsCovered
      && controls.every(({ matched }) => matched)
      && observedVerdicts.every((verdict) => verdict !== 'NOT_EVALUATED'),
    expectedVerdictCoverage: distribution(expectedVerdicts),
    observedVerdictCoverage: distribution(observedVerdicts),
    confusionMatrix,
    controls,
    failureModeDetection,
    falsePasses: controls.filter(({ falsePass }) => falsePass),
    falseBlocks: controls.filter(({ falseBlock }) => falseBlock),
  };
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
  const existingReport = await optionalJson(campaignPaths.report, `analysis for '${campaignId}'`);
  if (existingReport) {
    if (existingReport.campaignId !== campaignId || existingReport.suiteId !== campaign.suiteId || existingReport.coverage?.complete !== true) {
      throw campaignError(BENCHMARK_CAMPAIGN_ERROR_CODES.CORRUPT, `analysis for '${campaignId}' does not match its campaign`);
    }
    await replaceJson(campaignPaths.manifest, {
      ...campaign,
      status: 'ANALYZED',
      analysisRef: `${BENCHMARK_CAMPAIGN_STORAGE_DIR}/${campaignId}/analysis.json`,
      calibrationEligible: false,
      analyzedAt: existingReport.generatedAt,
    });
    return existingReport;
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
    const controlDiscriminationMode = evidence.length > 0 && evidence.every(({ item }) => item.calibrationControl);
    const aggregateVerdicts = evidence.map(({ aggregation }) => aggregation.aggregateVerdict);
    const graderIds = [...new Set(evidence.flatMap(({ results }) => results.map(({ grader_id }) => grader_id)))];
    const graderStability = graderIds.map((graderId) => {
      const verdicts = evidence.flatMap(({ results }) => results.filter(({ grader_id }) => grader_id === graderId).map(({ verdict }) => verdict));
      const expectedVariation = controlDiscriminationMode && new Set(verdicts).size > 1;
      const stable = expectedVariation || new Set(verdicts).size <= 1;
      if (!stable) disagreementCandidates.push({ scope: 'grader-verdict', taskId, graderId, observedVerdicts: distribution(verdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
      return { graderId, verdictDistribution: distribution(verdicts), stable, expectedVariation };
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
      const expectedVariation = controlDiscriminationMode && new Set(verdicts).size > 1;
      const stable = expectedVariation || new Set(verdicts).size <= 1;
      if (!stable) disagreementCandidates.push({ scope: 'dimension-verdict', taskId, graderId, dimensionId, observedVerdicts: distribution(verdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
      return { graderId, dimensionId, verdictDistribution: distribution(verdicts), stable, expectedVariation };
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
      const expectedVariation = controlDiscriminationMode && new Set(verdicts).size > 1;
      const stable = expectedVariation || new Set(verdicts).size <= 1;
      if (!stable) disagreementCandidates.push({ scope: 'gate-verdict', taskId, graderId, gateId, observedVerdicts: distribution(verdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
      return { graderId, gateId, verdictDistribution: distribution(verdicts), stable, expectedVariation };
    });
    const aggregateExpectedVariation = controlDiscriminationMode && new Set(aggregateVerdicts).size > 1;
    const aggregateStable = aggregateExpectedVariation || new Set(aggregateVerdicts).size <= 1;
    if (!aggregateStable) disagreementCandidates.push({ scope: 'aggregate-verdict', taskId, observedVerdicts: distribution(aggregateVerdicts), classification: 'PENDING_HUMAN_ADJUDICATION' });
    tasks.push({
      taskId,
      comparisonMode: controlDiscriminationMode ? 'CONTROL_DISCRIMINATION' : 'REPETITION_STABILITY',
      plannedRuns: campaign.minimumRunsPerTask,
      completedRuns: evidence.length,
      aggregateVerdictDistribution: distribution(aggregateVerdicts),
      aggregateStable,
      aggregateExpectedVariation,
      graderStability,
      dimensionStability,
      gateStability,
      notEvaluatedResults: evidence.flatMap(({ results }) => results).filter(({ verdict }) => verdict === 'NOT_EVALUATED').length,
      blockingFindingCount: evidence.reduce((sum, { aggregation }) => sum + aggregation.blockingFindingRefs.length, 0),
    });
  }
  const definitions = await Promise.all(tasks.map(({ taskId }) => loadEvaluationDefinition(intelligenceRoot, taskId)));
  const unreviewedTasks = definitions.filter(({ taskRegistration }) => !taskRegistration.human_review.reviewed).map(({ task }) => task.task_id);
  const discrimination = controlAnalysis(runEvidence);
  const report = {
    schemaVersion: 1,
    campaignId,
    suiteId: campaign.suiteId,
    status: 'DRAFT_DISAGREEMENT_REPORT',
    coverage: { planned: campaign.plan.length, completed: runEvidence.length, complete: runEvidence.length === campaign.plan.length },
    tasks,
    discrimination,
    disagreementCandidates,
    humanAdjudicationRequired: disagreementCandidates.length > 0,
    unreviewedGoldenTasks: unreviewedTasks,
    calibrationEligible: false,
    calibrationBlockers: [
      ...(unreviewedTasks.length > 0 ? ['golden-tasks-not-human-reviewed'] : []),
      ...(disagreementCandidates.length > 0 ? ['disagreements-not-adjudicated'] : []),
      ...(discrimination.required && !discrimination.demonstrated ? ['failure-mode-discrimination-not-demonstrated'] : []),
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
