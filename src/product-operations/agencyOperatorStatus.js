import { readFile, readdir } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

import { getEffectiveProfileStatus } from './agencyProfilePromotion.js';

export const AGENCY_OPERATOR_PHASES = Object.freeze([
  'PHASE_2_CALIBRATION_PENDING',
  'PHASE_2_CLOSED',
  'PHASE_3_EXPANSION_ACTIVE',
]);

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw new Error('invalid agency operator status path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) throw new Error('agency operator status path escapes its root');
  return target;
}

async function loadYaml(root, ref) {
  return yaml.load(await readFile(safePath(root, ref), 'utf8'));
}

async function recordFiles(root, relativeDir, fileName) {
  const dir = safePath(root, relativeDir);
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (cause) {
    if (cause?.code === 'ENOENT') return [];
    throw cause;
  }
  const records = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    try {
      records.push(JSON.parse(await readFile(safePath(dir, entry.name, fileName), 'utf8')));
    } catch (cause) {
      if (cause?.code !== 'ENOENT') throw cause;
    }
  }
  return records;
}

function unique(values) {
  return [...new Set(values)];
}

/**
 * Read-only composition for the Studio operator. It reports declared Studio
 * authority and instance evidence side by side; it never promotes or edits it.
 */
export async function getAgencyOperatorStatus({ instanceRoot, intelligenceRoot, now = () => new Date().toISOString() }) {
  const [workflowRegistry, evaluationRegistry, benchmarkRegistry, goldenRegistry, campaigns, calibrationDrafts, calibrationDecisions, promotionCandidates, promotionApplications] = await Promise.all([
    loadYaml(intelligenceRoot, 'registry/agency-service-workflow-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-evaluation-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-benchmark-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-golden-task-registry.yaml'),
    recordFiles(instanceRoot, 'records/evaluations/benchmarks', 'campaign.json'),
    recordFiles(instanceRoot, 'records/evaluations/calibrations', 'draft.json'),
    recordFiles(instanceRoot, 'records/evaluations/calibrations', 'decision.json'),
    recordFiles(instanceRoot, 'records/evaluations/profile-promotions', 'candidate.json'),
    recordFiles(instanceRoot, 'records/evaluations/profile-promotions', 'application.json'),
  ]);

  const services = [];
  const pendingHumanActions = [];
  for (const workflow of workflowRegistry.workflows || []) {
    const profile = evaluationRegistry.profiles?.find(({ service_id }) => service_id === workflow.service_id) || null;
    const suite = profile
      ? benchmarkRegistry.suites?.find(({ suite_id }) => suite_id === profile.benchmark_suite?.suite_ref) || null
      : null;
    const tasks = (suite?.task_refs || []).map((taskId) => goldenRegistry.tasks?.find(({ task_id }) => task_id === taskId)).filter(Boolean);
    const serviceCampaigns = campaigns.filter(({ serviceId }) => serviceId === workflow.service_id);
    const latestCampaign = serviceCampaigns.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')).at(-1) || null;
    const serviceCalibrations = calibrationDrafts.filter(({ serviceId }) => serviceId === workflow.service_id);
    const approvedCalibrationIds = new Set(calibrationDecisions.filter(({ verdict }) => verdict === 'APPROVE').map(({ calibrationId }) => calibrationId));
    const effective = profile
      ? await getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId: workflow.service_id })
      : null;
    const blockers = [];
    if (workflow.status === 'candidate') {
      blockers.push('evaluation-profile-missing');
    } else {
      for (const task of tasks.filter(({ status }) => !['human-reviewed', 'calibration-approved'].includes(status))) {
        blockers.push(`golden-task-human-review-pending:${task.task_id}`);
        pendingHumanActions.push({
          action: 'REVIEW_GOLDEN_TASK',
          serviceId: workflow.service_id,
          subjectRef: task.task_id,
          blocking: true,
        });
      }
      if (!suite || !['review-ready', 'calibrating', 'calibrated'].includes(suite.status)) blockers.push(`benchmark-suite-not-ready:${suite?.status || 'missing'}`);
      if (!serviceCampaigns.some(({ status }) => status === 'ANALYZED')) {
        blockers.push('analyzed-benchmark-campaign-missing');
        if (latestCampaign?.status === 'AWAITING_HUMAN_REVIEW') {
          pendingHumanActions.push({ action: 'REVIEW_BENCHMARK_RUNS', serviceId: workflow.service_id, subjectRef: latestCampaign.campaignId, blocking: true });
        } else if (latestCampaign?.status === 'READY_FOR_ANALYSIS') {
          pendingHumanActions.push({ action: 'ANALYZE_BENCHMARK_CAMPAIGN', serviceId: workflow.service_id, subjectRef: latestCampaign.campaignId, blocking: true });
        } else if (suite?.status === 'review-ready') {
          pendingHumanActions.push({ action: 'SCHEDULE_BENCHMARK_CAMPAIGN', serviceId: workflow.service_id, subjectRef: suite.suite_id, blocking: true });
        }
      }
      const approvedCalibration = serviceCalibrations.find(({ calibrationId }) => approvedCalibrationIds.has(calibrationId));
      if (!approvedCalibration) blockers.push('approved-calibration-missing');
      if (serviceCalibrations.some(({ calibrationId }) => !approvedCalibrationIds.has(calibrationId))) {
        for (const draft of serviceCalibrations.filter(({ calibrationId }) => !approvedCalibrationIds.has(calibrationId))) {
          pendingHumanActions.push({ action: 'DECIDE_CALIBRATION', serviceId: workflow.service_id, subjectRef: draft.calibrationId, blocking: true });
        }
      }
      if (effective?.effectiveStatus !== 'calibrated') blockers.push(`profile-not-calibrated:${effective?.effectiveStatus || 'missing'}`);
    }
    const latestCalibration = serviceCalibrations.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')).at(-1) || null;
    services.push({
      serviceId: workflow.service_id,
      workflowId: workflow.workflow_id,
      workflowStatus: workflow.status,
      evaluation: profile ? {
        declaredProfileStatus: profile.status,
        effectiveProfileStatus: effective.effectiveStatus,
        suiteId: suite?.suite_id || null,
        suiteStatus: suite?.status || null,
        goldenTasks: tasks.map(({ task_id, status, human_review }) => ({ taskId: task_id, status, humanReviewed: human_review?.reviewed === true })),
      } : null,
      campaign: latestCampaign ? { campaignId: latestCampaign.campaignId, status: latestCampaign.status, coverage: latestCampaign.coverage } : null,
      calibration: latestCalibration ? {
        calibrationId: latestCalibration.calibrationId,
        approved: approvedCalibrationIds.has(latestCalibration.calibrationId),
        readyForApproval: latestCalibration.validation?.readyForApproval === true,
        blockers: latestCalibration.validation?.blockers || [],
      } : null,
      promotion: {
        candidateCount: promotionCandidates.filter(({ serviceId }) => serviceId === workflow.service_id).length,
        appliedCount: promotionApplications.filter(({ serviceId }) => serviceId === workflow.service_id).length,
      },
      blockers: unique(blockers),
      ready: blockers.length === 0,
    });
  }
  const phase2ServiceIds = new Set(workflowRegistry.phase_2_closure_service_ids || []);
  const phase2Services = services.filter(({ serviceId }) => phase2ServiceIds.has(serviceId));
  const phase2Closed = phase2Services.length > 0 && phase2Services.every(({ ready }) => ready);
  const expansionServices = services.filter(({ serviceId, workflowStatus }) => workflowStatus === 'operational' && !phase2ServiceIds.has(serviceId));
  const phase = !phase2Closed
    ? 'PHASE_2_CALIBRATION_PENDING'
    : expansionServices.some(({ ready }) => !ready)
      ? 'PHASE_3_EXPANSION_ACTIVE'
      : 'PHASE_2_CLOSED';
  if (!phase2Closed) {
    for (const service of services.filter(({ workflowStatus }) => workflowStatus === 'candidate')) {
      service.blockers.unshift('phase-2-closure-required');
    }
  }
  return {
    schemaVersion: 1,
    phase,
    phase2Closed,
    services,
    pendingHumanActions,
    limitations: [
      'Structural operational status does not certify professional quality.',
      'Evaluation evidence cannot replace direction, taste, commitment, risk, publication, or canonical-promotion decisions.',
      'Campaign Development and Digital Experience are structurally operational but remain uncalibrated until their governed review and benchmark evidence is complete.',
    ],
    generatedAt: now(),
  };
}
