import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

import { loadEvaluationDefinition } from './agencyEvaluationHarness.js';
import { getBenchmarkCampaign, BENCHMARK_CAMPAIGN_ERROR_CODES } from './agencyBenchmarkCampaign.js';

export const CALIBRATION_PREFLIGHT_STATES = Object.freeze([
  'BLOCKED',
  'READY_TO_CALIBRATE',
  'READY_TO_PROMOTE',
]);

export const CALIBRATION_PREFLIGHT_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_CALIBRATION_PREFLIGHT_INVALID',
  NOT_FOUND: 'CREATIO_OS_CALIBRATION_PREFLIGHT_NOT_FOUND',
  CORRUPT: 'CREATIO_OS_CALIBRATION_PREFLIGHT_CORRUPT',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;

function calibrationError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.INVALID, 'invalid calibration preflight path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.INVALID, 'calibration preflight path escapes its root');
  }
  return target;
}

async function loadYaml(path, label) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.NOT_FOUND, `${label} not found`);
    throw cause;
  }
  try {
    return yaml.load(source);
  } catch {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.CORRUPT, `${label} is not valid YAML`);
  }
}

async function loadJson(path, label) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.NOT_FOUND, `${label} not found`);
    throw cause;
  }
  try {
    return JSON.parse(source);
  } catch {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.CORRUPT, `${label} is not valid JSON`);
  }
}

function uniqueSorted(values) {
  return [...new Set(values)].sort();
}

function addBlocker(list, value) {
  if (!list.includes(value)) list.push(value);
}

function hasApprovedCalibrationRecord(record) {
  if (!record || typeof record !== 'object') return false;
  if (record.human_calibration_decision?.status !== 'APPROVED') return false;
  if (!record.human_calibration_decision?.owner_ref || !record.human_calibration_decision?.decided_at) return false;
  if ((record.unresolved_critical_false_passes || []).length > 0) return false;
  return (record.disagreements || []).every(({ adjudication }) => adjudication && adjudication !== 'PENDING');
}

function analyzeTaskCoverage(definition, analysis) {
  const taskAnalysis = analysis.tasks?.find(({ taskId }) => taskId === definition.task.task_id);
  const blockers = [];
  if (!taskAnalysis) {
    addBlocker(blockers, `campaign-task-coverage-missing:${definition.task.task_id}`);
    return { taskId: definition.task.task_id, completedRuns: 0, requiredRuns: definition.suite.minimum_runs_per_task, requiredGraders: [], blockers };
  }
  if (taskAnalysis.completedRuns < definition.suite.minimum_runs_per_task) {
    addBlocker(blockers, `repeated-runs-incomplete:${definition.task.task_id}`);
  }
  const observedGraders = new Set((taskAnalysis.graderStability || []).map(({ graderId }) => graderId));
  const missingGraders = definition.profile.graders
    .map(({ id }) => id)
    .filter((graderId) => !observedGraders.has(graderId));
  for (const graderId of missingGraders) addBlocker(blockers, `required-grader-coverage-missing:${definition.task.task_id}:${graderId}`);
  return {
    taskId: definition.task.task_id,
    completedRuns: taskAnalysis.completedRuns,
    requiredRuns: definition.suite.minimum_runs_per_task,
    requiredGraders: definition.profile.graders.map(({ id, type }) => ({ id, type })),
    missingGraders,
    blockers,
  };
}

/**
 * Read-only calibration gate. It never changes a profile, suite, Golden Task,
 * campaign, or calibration record. READY_TO_CALIBRATE means the evidence is
 * sufficient to draft and review a calibration record; READY_TO_PROMOTE also
 * requires an approved, complete human calibration record.
 */
export async function preflightCalibration({ instanceRoot, intelligenceRoot, suiteId, campaignId, now = () => new Date().toISOString() }) {
  requireId(suiteId, 'suiteId');
  requireId(campaignId, 'campaignId');
  if (typeof intelligenceRoot !== 'string' || intelligenceRoot.length === 0) {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.INVALID, 'intelligenceRoot is required');
  }
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.INVALID, 'instanceRoot is required');
  }

  const [registry, adaptiveRegistry] = await Promise.all([
    loadYaml(safePath(intelligenceRoot, 'registry', 'agency-benchmark-registry.yaml'), 'benchmark registry'),
    loadYaml(safePath(intelligenceRoot, 'registry', 'agency-adaptive-evaluation-registry.yaml'), 'adaptive evaluation registry'),
  ]);
  const serviceSuites = registry.suites?.filter(({ suite_id }) => suite_id === suiteId) || [];
  const adaptiveProfiles = adaptiveRegistry.profiles?.filter(({ benchmark_suite }) => benchmark_suite?.suite_id === suiteId) || [];
  if (serviceSuites.length + adaptiveProfiles.length > 1) {
    throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.CORRUPT, `benchmark suite identity '${suiteId}' is not unique`);
  }
  const adaptiveProfile = adaptiveProfiles[0] || null;
  const suite = serviceSuites[0]
    ? { ...serviceSuites[0], subject_type: 'service', subject_id: serviceSuites[0].service_id }
    : adaptiveProfile
      ? {
          ...adaptiveProfile.benchmark_suite,
          task_refs: [...adaptiveProfile.benchmark_suite.golden_task_refs],
          subject_type: 'adaptive-loop',
          subject_id: adaptiveProfile.loop_id,
          service_id: null,
          loop_id: adaptiveProfile.loop_id,
        }
      : null;
  if (!suite) throw calibrationError(CALIBRATION_PREFLIGHT_ERROR_CODES.NOT_FOUND, `benchmark suite '${suiteId}' not found`);

  const preparationBlockers = [];
  if (!['review-ready', 'calibrating', 'calibrated'].includes(suite.status)) {
    addBlocker(preparationBlockers, `suite-not-review-ready:${suite.status}`);
  }

  const definitions = await Promise.all(suite.task_refs.map((taskId) => loadEvaluationDefinition(intelligenceRoot, taskId)));
  const taskChecks = definitions.map((definition) => {
    const humanReviewed = definition.taskRegistration.human_review?.reviewed === true
      && ['human-reviewed', 'calibration-approved'].includes(definition.taskRegistration.status);
    if (!humanReviewed) addBlocker(preparationBlockers, `golden-task-not-human-reviewed:${definition.task.task_id}`);
    return {
      taskId: definition.task.task_id,
      status: definition.taskRegistration.status,
      humanReviewed,
    };
  });

  let campaign = null;
  let analysis = null;
  try {
    campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  } catch (cause) {
    if (cause?.code === BENCHMARK_CAMPAIGN_ERROR_CODES.NOT_FOUND) {
      addBlocker(preparationBlockers, 'campaign-not-found');
    } else {
      throw cause;
    }
  }
  if (campaign) {
    if (campaign.suiteId !== suiteId) addBlocker(preparationBlockers, 'campaign-suite-mismatch');
    if ((campaign.subjectType || 'service') !== suite.subject_type || (campaign.subjectId || campaign.serviceId) !== suite.subject_id) {
      addBlocker(preparationBlockers, 'campaign-subject-mismatch');
    }
    if (campaign.status !== 'ANALYZED') addBlocker(preparationBlockers, `campaign-not-analyzed:${campaign.status}`);
    if (campaign.status === 'ANALYZED') {
      try {
        analysis = await loadJson(safePath(instanceRoot, campaign.analysisRef || 'records/evaluations/benchmarks', campaign.analysisRef ? '' : `${campaignId}/analysis.json`), `analysis for '${campaignId}'`);
      } catch (cause) {
        if (cause?.code === CALIBRATION_PREFLIGHT_ERROR_CODES.NOT_FOUND) addBlocker(preparationBlockers, 'campaign-analysis-missing');
        else throw cause;
      }
      if (analysis) {
        if (analysis.coverage?.complete !== true) addBlocker(preparationBlockers, 'campaign-coverage-incomplete');
        if (suite.subject_type === 'adaptive-loop') {
          if (analysis.discrimination?.required !== true) {
            addBlocker(preparationBlockers, 'adaptive-negative-controls-missing');
          } else if (analysis.discrimination?.demonstrated !== true) {
            addBlocker(preparationBlockers, 'adaptive-verdict-discrimination-not-demonstrated');
          }
        }
        // Disagreement candidates are inputs to human calibration, not a reason
        // to prevent the calibration draft from being created. The durable
        // lifecycle blocks APPROVE until every candidate is classified and
        // adjudicated.
        for (const task of definitions.map((definition) => analyzeTaskCoverage(definition, analysis))) {
          for (const blocker of task.blockers) addBlocker(preparationBlockers, blocker);
        }
      }
    }
  }

  const promotionBlockers = [];
  let calibrationRecord = null;
  if (!suite.calibration_record_ref) {
    addBlocker(promotionBlockers, 'calibration-record-not-approved');
  } else {
    try {
      calibrationRecord = await loadYaml(safePath(intelligenceRoot, suite.calibration_record_ref), 'calibration record');
      if (!hasApprovedCalibrationRecord(calibrationRecord)) addBlocker(promotionBlockers, 'calibration-record-not-approved');
    } catch (cause) {
      if (cause?.code === CALIBRATION_PREFLIGHT_ERROR_CODES.NOT_FOUND) addBlocker(promotionBlockers, 'calibration-record-missing');
      else throw cause;
    }
  }

  const blockers = uniqueSorted([...preparationBlockers, ...promotionBlockers]);
  const state = preparationBlockers.length > 0
    ? 'BLOCKED'
    : promotionBlockers.length > 0
      ? 'READY_TO_CALIBRATE'
      : 'READY_TO_PROMOTE';
  return {
    schemaVersion: 1,
    suiteId,
    subjectType: suite.subject_type,
    subjectId: suite.subject_id,
    serviceId: suite.service_id,
    loopId: suite.loop_id || null,
    campaignId,
    state,
    profilePromotionEligible: state === 'READY_TO_PROMOTE',
    preparationBlockers: uniqueSorted(preparationBlockers),
    promotionBlockers: uniqueSorted(promotionBlockers),
    blockers,
    taskChecks,
    campaign: campaign ? {
      campaignId: campaign.campaignId,
      status: campaign.status,
      analysisRef: campaign.analysisRef || null,
      coverage: campaign.coverage,
    } : null,
    analysis: analysis ? {
      coverage: analysis.coverage,
      disagreementCount: (analysis.disagreementCandidates || []).length,
      humanAdjudicationRequired: analysis.humanAdjudicationRequired === true,
      discrimination: analysis.discrimination || null,
    } : null,
    calibrationRecord: calibrationRecord ? {
      ref: suite.calibration_record_ref,
      approved: hasApprovedCalibrationRecord(calibrationRecord),
    } : null,
    generatedAt: now(),
  };
}
