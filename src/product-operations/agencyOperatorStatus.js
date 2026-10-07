import { readFile, readdir } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

import { getAdaptiveLoopBindingStatus } from './agencyAdaptiveBinding.js';
import { getEffectiveAdaptiveProfileStatus } from './agencyAdaptiveProfilePromotion.js';
import { getEffectiveProfileStatus } from './agencyProfilePromotion.js';

export const AGENCY_OPERATOR_PHASES = Object.freeze([
  'PHASE_2_CALIBRATION_PENDING',
  'PHASE_2_CLOSED',
  'PHASE_3_EXPANSION_ACTIVE',
  'PHASE_3_CALIBRATED',
  'PHASE_4_ADAPTIVE_INTELLIGENCE_ACTIVE',
  'PHASE_4_ADAPTIVE_INTELLIGENCE_CALIBRATED',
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
  const [workflowRegistry, evaluationRegistry, benchmarkRegistry, goldenRegistry, adaptiveRegistry, adaptiveGoldenRegistry, campaigns, calibrationDrafts, calibrationDecisions, promotionCandidates, promotionApplications, goldenReviewRequests] = await Promise.all([
    loadYaml(intelligenceRoot, 'registry/agency-service-workflow-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-evaluation-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-benchmark-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-golden-task-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-adaptive-intelligence-registry.yaml'),
    loadYaml(intelligenceRoot, 'registry/agency-adaptive-golden-task-registry.yaml'),
    recordFiles(instanceRoot, 'records/evaluations/benchmarks', 'campaign.json'),
    recordFiles(instanceRoot, 'records/evaluations/calibrations', 'draft.json'),
    recordFiles(instanceRoot, 'records/evaluations/calibrations', 'decision.json'),
    recordFiles(instanceRoot, 'records/evaluations/profile-promotions', 'candidate.json'),
    recordFiles(instanceRoot, 'records/evaluations/profile-promotions', 'application.json'),
    recordFiles(instanceRoot, 'records/evaluations/golden-task-reviews', 'request.json'),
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
  const expansionCalibrated = expansionServices.length > 0 && expansionServices.every(({ ready }) => ready);
  const phase = !phase2Closed
    ? 'PHASE_2_CALIBRATION_PENDING'
    : !expansionCalibrated
      ? 'PHASE_3_EXPANSION_ACTIVE'
      : 'PHASE_3_CALIBRATED';
  if (!phase2Closed) {
    for (const service of services.filter(({ workflowStatus }) => workflowStatus === 'candidate')) {
      service.blockers.unshift('phase-2-closure-required');
    }
  }
  const adaptiveLoops = await Promise.all((adaptiveRegistry.loops || []).map(async (loop) => {
    const [binding, effectiveProfile] = await Promise.all([
      getAdaptiveLoopBindingStatus({ instanceRoot, intelligenceRoot, loopId: loop.loop_id }),
      getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId: loop.loop_id }),
    ]);
    const loopCampaigns = campaigns
      .filter(({ subjectType, loopId }) => subjectType === 'adaptive-loop' && loopId === loop.loop_id)
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    const latestCampaign = loopCampaigns.at(-1) || null;
    const loopCalibrations = calibrationDrafts
      .filter(({ subjectType, loopId }) => subjectType === 'adaptive-loop' && loopId === loop.loop_id)
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    const latestCalibration = loopCalibrations.at(-1) || null;
    const approvedCalibrationIds = new Set(calibrationDecisions
      .filter(({ verdict }) => verdict === 'APPROVE')
      .map(({ calibrationId }) => calibrationId));
    const approvedCalibration = latestCalibration ? approvedCalibrationIds.has(latestCalibration.calibrationId) : false;
    const goldenTasks = (loop.golden_task_refs || []).map((taskId) => {
      const task = adaptiveGoldenRegistry.tasks?.find(({ task_id }) => task_id === taskId) || null;
      const request = goldenReviewRequests
        .filter(({ taskId: requestedTaskId }) => requestedTaskId === taskId)
        .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
        .at(-1) || null;
      return {
        taskId,
        declaredStatus: task?.status || 'missing',
        reviewId: request?.reviewId || null,
        reviewStatus: request?.status || 'NOT_REQUESTED',
      };
    });
    const effectiveStatus = effectiveProfile.effectiveStatus === 'calibrated' && binding.bound
      ? 'calibrated'
      : effectiveProfile.effectiveStatus === 'calibrating'
        ? 'calibrating'
      : binding.bound
        ? 'bound'
        : 'structurally-ready';
    return {
      loopId: loop.loop_id,
      declaredStatus: loop.status,
      status: effectiveStatus,
      evaluationProfile: {
        declaredStatus: effectiveProfile.declaredStatus,
        effectiveStatus: effectiveProfile.effectiveStatus,
        latestApplication: effectiveProfile.latestApplication,
      },
      appliesToServices: loop.applies_to_services,
      bindingRequirements: loop.binding_requirements,
      binding,
      campaign: latestCampaign ? {
        campaignId: latestCampaign.campaignId,
        status: latestCampaign.status,
        coverage: latestCampaign.coverage,
      } : null,
      calibration: latestCalibration ? {
        calibrationId: latestCalibration.calibrationId,
        readyForApproval: latestCalibration.validation?.readyForApproval === true,
        approved: approvedCalibration,
        blockers: latestCalibration.validation?.blockers || [],
      } : null,
      goldenTasks,
      calibrationRequirements: loop.calibration_requirements,
      blockers: [
        ...binding.unsatisfiedRequirements.map((requirement) => `binding-pending:${requirement}`),
        ...goldenTasks
          .filter(({ declaredStatus }) => !['human-reviewed', 'calibration-approved'].includes(declaredStatus))
          .map(({ taskId }) => `golden-task-human-review-pending:${taskId}`),
        ...(effectiveProfile.effectiveStatus === 'calibrated' ? [] : loop.calibration_requirements
          .filter((requirement) => {
            if (requirement === 'golden-task') return false;
            if (requirement === 'repeated-benchmark-runs') return latestCampaign?.status !== 'ANALYZED';
            if (requirement === 'human-verdicts') return latestCampaign?.status !== 'ANALYZED';
            if (requirement === 'approved-calibration') return !approvedCalibration;
            return true;
          })
          .map((requirement) => `calibration-pending:${requirement}`)),
        ...(effectiveProfile.effectiveStatus === 'calibrated' ? [] : [`adaptive-profile-not-calibrated:${effectiveProfile.effectiveStatus}`]),
      ],
      promotion: {
        candidateCount: promotionCandidates.filter(({ subjectType, loopId }) => subjectType === 'adaptive-loop' && loopId === loop.loop_id).length,
        appliedCount: promotionApplications.filter(({ subjectType, loopId }) => subjectType === 'adaptive-loop' && loopId === loop.loop_id).length,
      },
      ready: effectiveStatus === 'calibrated',
    };
  }));
  const adaptiveIntelligence = { loops: adaptiveLoops };
  for (const loop of adaptiveLoops) {
    for (const task of loop.goldenTasks.filter(({ declaredStatus }) => !['human-reviewed', 'calibration-approved'].includes(declaredStatus))) {
      pendingHumanActions.push({
        action: task.reviewStatus === 'PENDING' ? 'REVIEW_GOLDEN_TASK' : 'PREPARE_GOLDEN_TASK_REVIEW',
        loopId: loop.loopId,
        subjectRef: task.reviewId || task.taskId,
        blocking: true,
      });
    }
    if (loop.campaign?.status === 'AWAITING_HUMAN_REVIEW') {
      pendingHumanActions.push({
        action: 'REVIEW_BENCHMARK_RUNS',
        loopId: loop.loopId,
        subjectRef: loop.campaign.campaignId,
        blocking: true,
      });
    } else if (loop.campaign?.status === 'READY_FOR_ANALYSIS') {
      pendingHumanActions.push({
        action: 'ANALYZE_BENCHMARK_CAMPAIGN',
        loopId: loop.loopId,
        subjectRef: loop.campaign.campaignId,
        blocking: true,
      });
    }
    if (loop.calibration?.readyForApproval && !loop.calibration.approved) {
      pendingHumanActions.push({
        action: 'DECIDE_CALIBRATION',
        loopId: loop.loopId,
        subjectRef: loop.calibration.calibrationId,
        blocking: true,
      });
    }
    if (loop.calibration?.approved && loop.evaluationProfile.effectiveStatus !== 'calibrated') {
      pendingHumanActions.push({
        action: 'PROMOTE_ADAPTIVE_PROFILE',
        loopId: loop.loopId,
        subjectRef: loop.calibration.calibrationId,
        blocking: true,
      });
    }
  }
  const operatorPhase = phase === 'PHASE_3_CALIBRATED'
    ? adaptiveIntelligence.loops.every(({ ready }) => ready)
      ? 'PHASE_4_ADAPTIVE_INTELLIGENCE_CALIBRATED'
      : 'PHASE_4_ADAPTIVE_INTELLIGENCE_ACTIVE'
    : phase;
  return {
    schemaVersion: 1,
    phase: operatorPhase,
    phase2Closed,
    services,
    adaptiveIntelligence,
    pendingHumanActions,
    limitations: [
      'Structural operational status does not certify professional quality.',
      'Evaluation evidence cannot replace direction, taste, commitment, risk, publication, or canonical-promotion decisions.',
      'Campaign Development and Digital Experience are structurally operational but remain uncalibrated until their governed review and benchmark evidence is complete.',
    ],
    generatedAt: now(),
  };
}
