import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getAgencyOperatorStatus } from '../../src/product-operations/agencyOperatorStatus.js';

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
    assert.ok(expansion.blockers.some((blocker) => blocker.startsWith('golden-task-human-review-pending:')));
    assert.ok(expansion.blockers.includes('benchmark-suite-not-ready:drafted'));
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
