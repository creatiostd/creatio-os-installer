import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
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
  assert.equal(brand.evaluation.effectiveProfileStatus, 'uncalibrated');
  assert.ok(brand.blockers.includes('analyzed-benchmark-campaign-missing'));
  assert.ok(status.pendingHumanActions.some(({ action, serviceId }) => action === 'SCHEDULE_BENCHMARK_CAMPAIGN' && serviceId === 'brand-strategy'));

  const recurring = status.services.find(({ serviceId }) => serviceId === 'recurring-content-operation');
  assert.ok(recurring.blockers.includes('golden-task-human-review-pending:gt-recurring-content-001'));
  assert.ok(status.pendingHumanActions.some(({ action, serviceId }) => action === 'REVIEW_GOLDEN_TASK' && serviceId === 'recurring-content-operation'));

  for (const serviceId of ['campaign-development', 'digital-experience']) {
    const candidate = status.services.find((service) => service.serviceId === serviceId);
    assert.equal(candidate.workflowStatus, 'candidate');
    assert.ok(candidate.blockers.includes('phase-2-closure-required'));
  }
});
