import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getAgencyOperatorStatus } from '../../src/product-operations/agencyOperatorStatus.js';
import { createAdaptiveBinding, verifyAdaptiveBinding } from '../../src/product-operations/agencyAdaptiveBinding.js';

const here = dirname(fileURLToPath(import.meta.url));
const intelligenceRoot = join(here, '..', '..', 'studio', 'studio-intelligence');

test('operator status exposes all services, gates, and human pendencies without mutation', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-agency-status-'));
  const status = await getAgencyOperatorStatus({
    instanceRoot,
    intelligenceRoot,
    now: () => '2026-09-23T10:00:00.000Z',
  });
  assert.equal(status.phase, 'PHASE_2_CALIBRATION_PENDING');
  assert.equal(status.phase2Closed, false);
  assert.equal(status.services.length, 4);
  assert.equal(status.adaptiveIntelligence.loops.length, 2);
  assert.ok(status.adaptiveIntelligence.loops.every(({ status: loopStatus }) => loopStatus === 'structurally-ready'));
  assert.ok(status.adaptiveIntelligence.loops.every(({ ready }) => ready === false));
  assert.ok(status.adaptiveIntelligence.loops.every(({ blockers }) => blockers.length > 0));

  const brand = status.services.find(({ serviceId }) => serviceId === 'brand-strategy');
  assert.equal(brand.workflowStatus, 'operational');
  assert.equal(brand.evaluation.effectiveProfileStatus, 'calibrated');
  assert.ok(brand.blockers.includes('analyzed-benchmark-campaign-missing'));
  assert.equal(status.pendingHumanActions.some(({ serviceId }) => serviceId === 'brand-strategy'), false);

  const recurring = status.services.find(({ serviceId }) => serviceId === 'recurring-content-operation');
  assert.equal(recurring.evaluation.goldenTasks[0].humanReviewed, true);
  assert.ok(recurring.blockers.includes('analyzed-benchmark-campaign-missing'));
  assert.equal(status.pendingHumanActions.some(({ serviceId }) => serviceId === 'recurring-content-operation'), false);

  for (const serviceId of ['campaign-development', 'digital-experience']) {
    const expansion = status.services.find((service) => service.serviceId === serviceId);
    assert.equal(expansion.workflowStatus, 'operational');
    assert.equal(expansion.evaluation.goldenTasks[0].humanReviewed, true);
    assert.equal(expansion.evaluation.suiteStatus, 'calibrated');
    assert.equal(expansion.blockers.some((blocker) => blocker.startsWith('golden-task-human-review-pending:')), false);
    assert.ok(expansion.blockers.includes('analyzed-benchmark-campaign-missing'));
    assert.equal(status.pendingHumanActions.some(({ action, serviceId: actionService }) => action === 'SCHEDULE_BENCHMARK_CAMPAIGN' && actionService === serviceId), false);
  }
});

test('operator status reads populated campaign directories and routes the human review action', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-agency-status-'));
  const campaignDir = join(instanceRoot, 'records/evaluations/benchmarks/campaign-brand-status-001');
  await mkdir(campaignDir, { recursive: true });
  await writeFile(join(campaignDir, 'campaign.json'), `${JSON.stringify({
    campaignId: 'campaign-brand-status-001',
    serviceId: 'brand-strategy',
    status: 'AWAITING_HUMAN_REVIEW',
    coverage: { planned: 3, started: 3, completed: 0 },
    createdAt: '2026-09-23T10:00:00.000Z',
  })}\n`);
  const status = await getAgencyOperatorStatus({ instanceRoot, intelligenceRoot });
  const brand = status.services.find(({ serviceId }) => serviceId === 'brand-strategy');
  assert.equal(brand.campaign.status, 'AWAITING_HUMAN_REVIEW');
  assert.ok(status.pendingHumanActions.some(({ action, subjectRef }) => action === 'REVIEW_BENCHMARK_RUNS' && subjectRef === 'campaign-brand-status-001'));
  assert.equal(status.pendingHumanActions.some(({ action, serviceId }) => action === 'SCHEDULE_BENCHMARK_CAMPAIGN' && serviceId === 'brand-strategy'), false);
});

test('operator status derives bound adaptive maturity from verified instance bindings', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-agency-bound-status-'));
  const definitions = [
    {
      bindingId: 'operator-research-binding-001',
      requirementRefs: ['research-tool-binding-or-manual-capture-path'],
      bindingKind: 'manual-capture',
      mode: 'manual',
      destinationRef: 'instance://records/manual-competitive-captures',
    },
    {
      bindingId: 'operator-destination-binding-001',
      requirementRefs: ['client-instance-write-destination'],
      bindingKind: 'destination',
      mode: 'filesystem',
      destinationRef: 'instance://domain/project-intelligence/competitive',
    },
  ];
  for (const definition of definitions) {
    await createAdaptiveBinding({
      instanceRoot,
      intelligenceRoot,
      loopId: 'competitive-intelligence-loop-v1',
      scope: ['competitive-intelligence'],
      createdBy: 'operator:test',
      ...definition,
    });
    await verifyAdaptiveBinding({
      instanceRoot,
      bindingId: definition.bindingId,
      verdict: 'AVAILABLE',
      checkedBy: 'operator:test',
      evidenceRef: definition.destinationRef,
    });
  }
  const status = await getAgencyOperatorStatus({ instanceRoot, intelligenceRoot });
  const competitive = status.adaptiveIntelligence.loops.find(({ loopId }) => loopId === 'competitive-intelligence-loop-v1');
  assert.equal(competitive.status, 'bound');
  assert.equal(competitive.binding.bound, true);
  assert.equal(competitive.blockers.some((blocker) => blocker.startsWith('binding-pending:')), false);
  assert.ok(competitive.blockers.some((blocker) => blocker.startsWith('calibration-pending:')));
  assert.equal(competitive.ready, false);
});

test('operator status exposes an adaptive benchmark campaign without treating it as a service campaign', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-agency-adaptive-campaign-status-'));
  const campaignDir = join(instanceRoot, 'records/evaluations/benchmarks/campaign-competitive-status-001');
  await mkdir(campaignDir, { recursive: true });
  await writeFile(join(campaignDir, 'campaign.json'), `${JSON.stringify({
    campaignId: 'campaign-competitive-status-001',
    subjectType: 'adaptive-loop',
    subjectId: 'competitive-intelligence-loop-v1',
    serviceId: null,
    loopId: 'competitive-intelligence-loop-v1',
    status: 'AWAITING_HUMAN_REVIEW',
    coverage: { planned: 3, started: 3, completed: 0 },
    createdAt: '2026-09-23T17:00:00.000Z',
  })}\n`);
  const status = await getAgencyOperatorStatus({ instanceRoot, intelligenceRoot });
  const competitive = status.adaptiveIntelligence.loops.find(({ loopId }) => loopId === 'competitive-intelligence-loop-v1');
  assert.equal(competitive.campaign.campaignId, 'campaign-competitive-status-001');
  assert.equal(competitive.campaign.status, 'AWAITING_HUMAN_REVIEW');
  assert.ok(status.pendingHumanActions.some(({ action, loopId }) => action === 'REVIEW_BENCHMARK_RUNS' && loopId === competitive.loopId));
});

test('operator status exposes a blocked adaptive calibration without requesting premature approval', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-agency-adaptive-calibration-status-'));
  const calibrationDir = join(instanceRoot, 'records/evaluations/calibrations/calibration-competitive-status-001');
  await mkdir(calibrationDir, { recursive: true });
  await writeFile(join(calibrationDir, 'draft.json'), `${JSON.stringify({
    calibrationId: 'calibration-competitive-status-001',
    subjectType: 'adaptive-loop',
    subjectId: 'competitive-intelligence-loop-v1',
    serviceId: null,
    loopId: 'competitive-intelligence-loop-v1',
    validation: { readyForApproval: false, blockers: ['failure-mode-detection-not-demonstrated'] },
    createdAt: '2026-09-23T18:00:00.000Z',
  })}\n`);
  const status = await getAgencyOperatorStatus({ instanceRoot, intelligenceRoot });
  const competitive = status.adaptiveIntelligence.loops.find(({ loopId }) => loopId === 'competitive-intelligence-loop-v1');
  assert.equal(competitive.calibration.calibrationId, 'calibration-competitive-status-001');
  assert.equal(competitive.calibration.readyForApproval, false);
  assert.deepEqual(competitive.calibration.blockers, ['failure-mode-detection-not-demonstrated']);
  assert.equal(status.pendingHumanActions.some(({ action, loopId }) => action === 'DECIDE_CALIBRATION' && loopId === competitive.loopId), false);
});
