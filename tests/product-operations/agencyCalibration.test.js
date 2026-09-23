import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  CALIBRATION_PREFLIGHT_STATES,
  preflightCalibration,
} from '../../src/product-operations/agencyCalibration.js';

const root = '/Users/eduardogomes/Documents/Projetos/creatio-os-installer';
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

test('calibration preflight blocks a reviewed suite until repeated evidence exists', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-calibration-'));
  try {
    const result = await preflightCalibration({
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-brand-strategy-v1',
      campaignId: 'campaign-brand-strategy-001',
      now: () => '2026-09-23T02:00:00.000Z',
    });
    assert.deepEqual([...CALIBRATION_PREFLIGHT_STATES], ['BLOCKED', 'READY_TO_CALIBRATE', 'READY_TO_PROMOTE']);
    assert.equal(result.state, 'BLOCKED');
    assert.equal(result.profilePromotionEligible, false);
    assert.equal(result.taskChecks[0].humanReviewed, true);
    assert.ok(result.preparationBlockers.includes('campaign-not-found'));
    assert.ok(result.promotionBlockers.includes('calibration-record-not-approved'));
    assert.equal(result.generatedAt, '2026-09-23T02:00:00.000Z');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('calibration preflight keeps the pending recurring task blocked', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-calibration-'));
  try {
    const result = await preflightCalibration({
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-recurring-content-v1',
      campaignId: 'campaign-recurring-content-001',
    });
    assert.equal(result.state, 'BLOCKED');
    assert.ok(result.preparationBlockers.includes('suite-not-review-ready:drafted'));
    assert.ok(result.preparationBlockers.includes('golden-task-not-human-reviewed:gt-recurring-content-001'));
    assert.ok(result.preparationBlockers.includes('campaign-not-found'));
    assert.equal(result.taskChecks[0].humanReviewed, false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('complete analyzed evidence is ready for a human calibration record, never self-promoted', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-calibration-'));
  const campaignId = 'campaign-brand-strategy-ready-001';
  const campaignDir = join(instanceRoot, 'records', 'evaluations', 'benchmarks', campaignId);
  try {
    await mkdir(campaignDir, { recursive: true });
    await writeFile(join(campaignDir, 'campaign.json'), `${JSON.stringify({
      schemaVersion: 1,
      campaignId,
      suiteId: 'benchmark-brand-strategy-v1',
      serviceId: 'brand-strategy',
      status: 'ANALYZED',
      plan: [],
      coverage: { planned: 3, started: 3, completed: 3 },
      analysisRef: `records/evaluations/benchmarks/${campaignId}/analysis.json`,
    })}\n`);
    await writeFile(join(campaignDir, 'analysis.json'), `${JSON.stringify({
      schemaVersion: 1,
      coverage: { planned: 3, completed: 3, complete: true },
      tasks: [{
        taskId: 'gt-brand-strategy-001',
        plannedRuns: 3,
        completedRuns: 3,
        graderStability: [
          { graderId: 'brand-contract-check' },
          { graderId: 'brand-evidence-review' },
          { graderId: 'brand-professional-review' },
          { graderId: 'brand-human-decision' },
        ],
      }],
      disagreementCandidates: [],
      humanAdjudicationRequired: false,
    })}\n`);
    const result = await preflightCalibration({
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-brand-strategy-v1',
      campaignId,
    });
    assert.equal(result.state, 'READY_TO_CALIBRATE');
    assert.deepEqual(result.preparationBlockers, []);
    assert.ok(result.promotionBlockers.includes('calibration-record-not-approved'));
    assert.equal(result.profilePromotionEligible, false);
    assert.equal(result.analysis.disagreementCount, 0);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('disagreement candidates remain eligible for a calibration draft and human adjudication', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-calibration-'));
  const campaignId = 'campaign-brand-strategy-disagreement-001';
  const campaignDir = join(instanceRoot, 'records', 'evaluations', 'benchmarks', campaignId);
  try {
    await mkdir(campaignDir, { recursive: true });
    await writeFile(join(campaignDir, 'campaign.json'), `${JSON.stringify({
      campaignId,
      suiteId: 'benchmark-brand-strategy-v1',
      serviceId: 'brand-strategy',
      status: 'ANALYZED',
      plan: [],
      coverage: { planned: 3, started: 3, completed: 3 },
      analysisRef: `records/evaluations/benchmarks/${campaignId}/analysis.json`,
    })}\n`);
    await writeFile(join(campaignDir, 'analysis.json'), `${JSON.stringify({
      coverage: { planned: 3, completed: 3, complete: true },
      tasks: [{
        taskId: 'gt-brand-strategy-001',
        plannedRuns: 3,
        completedRuns: 3,
        graderStability: [
          { graderId: 'brand-contract-check' },
          { graderId: 'brand-evidence-review' },
          { graderId: 'brand-professional-review' },
          { graderId: 'brand-human-decision' },
        ],
      }],
      disagreementCandidates: [{ scope: 'aggregate-verdict', observedVerdicts: { PASS: 2, REVISE: 1 } }],
      humanAdjudicationRequired: true,
    })}\n`);
    const result = await preflightCalibration({ instanceRoot, intelligenceRoot, suiteId: 'benchmark-brand-strategy-v1', campaignId });
    assert.equal(result.state, 'READY_TO_CALIBRATE');
    assert.equal(result.analysis.disagreementCount, 1);
    assert.equal(result.analysis.humanAdjudicationRequired, true);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
