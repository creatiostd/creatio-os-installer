import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import {
  ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES,
  applyApprovedAdaptiveProfilePromotion,
  createAdaptiveProfilePromotionCandidate,
  getAdaptiveProfilePromotionLifecycle,
  getEffectiveAdaptiveProfileStatus,
  recordAdaptiveProfilePromotionDecision,
} from '../../src/product-operations/agencyAdaptiveProfilePromotion.js';

const here = dirname(fileURLToPath(import.meta.url));
const sourceIntelligenceRoot = join(here, '..', '..', 'studio', 'studio-intelligence');

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function calibration(instanceRoot, calibrationId, { approved = false } = {}) {
  const dir = join(instanceRoot, 'records/evaluations/calibrations', calibrationId);
  await writeJson(join(dir, 'draft.json'), {
    schemaVersion: 1,
    calibrationId,
    subjectType: 'adaptive-loop',
    subjectId: 'competitive-intelligence-loop-v1',
    serviceId: null,
    loopId: 'competitive-intelligence-loop-v1',
    evidenceFingerprint: `sha256:${'a'.repeat(64)}`,
    validation: { readyForApproval: approved, blockers: approved ? [] : ['human-calibration-pending'] },
  });
  if (approved) {
    await writeJson(join(dir, 'decision.json'), {
      schemaVersion: 1,
      calibrationId,
      subjectType: 'adaptive-loop',
      loopId: 'competitive-intelligence-loop-v1',
      verdict: 'APPROVE',
      ownerRef: 'human-calibration-owner-001',
      decidedAt: '2026-09-23T20:00:00.000Z',
    });
  }
}

async function approveAndApply({ instanceRoot, intelligenceRoot, promotionId, appliedAt = '2026-09-23T21:05:00.000Z' }) {
  await recordAdaptiveProfilePromotionDecision({
    instanceRoot,
    intelligenceRoot,
    promotionId,
    decision: {
      verdict: 'APPROVE',
      ownerRef: 'human-evaluation-owner-001',
      decidedAt: '2026-09-23T21:00:00.000Z',
      rationale: 'Apply only this bounded instance transition.',
    },
  });
  return applyApprovedAdaptiveProfilePromotion({
    instanceRoot,
    intelligenceRoot,
    promotionId,
    executorRef: 'human-evaluation-owner-001',
    appliedAt,
  });
}

test('adaptive profile promotion is instance-qualified and requires separate decision and application', async () => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-promotion-'));
  const instanceRoot = join(temporaryRoot, 'instance');
  const intelligenceRoot = join(temporaryRoot, 'studio-intelligence');
  try {
    await cp(sourceIntelligenceRoot, intelligenceRoot, { recursive: true });
    await calibration(instanceRoot, 'calibration-competitive-pending-001');
    const candidate = await createAdaptiveProfilePromotionCandidate({
      instanceRoot,
      intelligenceRoot,
      promotionId: 'promotion-competitive-calibrating-001',
      loopId: 'competitive-intelligence-loop-v1',
      calibrationId: 'calibration-competitive-pending-001',
      toStatus: 'calibrating',
      rationale: 'Enter governed calibration after controlled evidence exists.',
      now: () => '2026-09-23T20:30:00.000Z',
    });
    assert.equal(candidate.subjectType, 'adaptive-loop');
    assert.equal(candidate.fromStatus, 'human-reviewed');
    assert.equal(candidate.automaticApplicationPerformed, false);
    assert.equal((await getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId: candidate.loopId })).effectiveStatus, 'human-reviewed');
    const application = await approveAndApply({ instanceRoot, intelligenceRoot, promotionId: candidate.promotionId });
    assert.equal(application.centralStudioRegistryMutated, false);
    assert.equal((await getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId: candidate.loopId })).effectiveStatus, 'calibrating');
    assert.equal((await getAdaptiveProfilePromotionLifecycle(instanceRoot, candidate.promotionId)).status, 'APPLIED');
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});

test('adaptive profile cannot become calibrated until calibration and Golden Task are separately approved', async () => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-calibrated-'));
  const instanceRoot = join(temporaryRoot, 'instance');
  const intelligenceRoot = join(temporaryRoot, 'studio-intelligence');
  try {
    await cp(sourceIntelligenceRoot, intelligenceRoot, { recursive: true });
    const goldenPath = join(intelligenceRoot, 'registry/agency-adaptive-golden-task-registry.yaml');
    const pending = yaml.load(await readFile(goldenPath, 'utf8'));
    pending.tasks.find(({ task_id }) => task_id === 'gt-competitive-intelligence-001').status = 'human-reviewed';
    await writeFile(goldenPath, yaml.dump(pending, { lineWidth: -1 }), 'utf8');
    await calibration(instanceRoot, 'calibration-competitive-pending-002');
    const first = await createAdaptiveProfilePromotionCandidate({
      instanceRoot,
      intelligenceRoot,
      promotionId: 'promotion-competitive-calibrating-002',
      loopId: 'competitive-intelligence-loop-v1',
      calibrationId: 'calibration-competitive-pending-002',
      toStatus: 'calibrating',
      rationale: 'Enter calibration.',
    });
    await approveAndApply({ instanceRoot, intelligenceRoot, promotionId: first.promotionId });
    await calibration(instanceRoot, 'calibration-competitive-approved-001', { approved: true });
    await assert.rejects(
      createAdaptiveProfilePromotionCandidate({
        instanceRoot,
        intelligenceRoot,
        promotionId: 'promotion-competitive-calibrated-blocked-001',
        loopId: 'competitive-intelligence-loop-v1',
        calibrationId: 'calibration-competitive-approved-001',
        toStatus: 'calibrated',
        rationale: 'Must remain blocked while the task is not calibration-approved.',
      }),
      (error) => error.code === ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE
        && error.detail.includes('golden-task-not-calibration-approved:gt-competitive-intelligence-001'),
    );
    const golden = yaml.load(await readFile(goldenPath, 'utf8'));
    golden.tasks.find(({ task_id }) => task_id === 'gt-competitive-intelligence-001').status = 'calibration-approved';
    await writeFile(goldenPath, yaml.dump(golden, { lineWidth: -1 }), 'utf8');
    const candidate = await createAdaptiveProfilePromotionCandidate({
      instanceRoot,
      intelligenceRoot,
      promotionId: 'promotion-competitive-calibrated-001',
      loopId: 'competitive-intelligence-loop-v1',
      calibrationId: 'calibration-competitive-approved-001',
      toStatus: 'calibrated',
      rationale: 'Calibration and task promotion are independently approved.',
    });
    await approveAndApply({ instanceRoot, intelligenceRoot, promotionId: candidate.promotionId, appliedAt: '2026-09-23T22:05:00.000Z' });
    assert.equal((await getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId: candidate.loopId })).effectiveStatus, 'calibrated');
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});

test('central adaptive profile status alone cannot calibrate a client instance', async () => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-central-status-'));
  const instanceRoot = join(temporaryRoot, 'instance');
  const intelligenceRoot = join(temporaryRoot, 'studio-intelligence');
  try {
    await cp(sourceIntelligenceRoot, intelligenceRoot, { recursive: true });
    const profilePath = join(intelligenceRoot, 'registry/agency-adaptive-evaluation-registry.yaml');
    const registry = yaml.load(await readFile(profilePath, 'utf8'));
    registry.profiles.find(({ loop_id }) => loop_id === 'competitive-intelligence-loop-v1').status = 'calibrated';
    await writeFile(profilePath, yaml.dump(registry, { lineWidth: -1 }), 'utf8');
    const status = await getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId: 'competitive-intelligence-loop-v1' });
    assert.equal(status.declaredStatus, 'calibrated');
    assert.equal(status.effectiveStatus, 'human-reviewed');
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
