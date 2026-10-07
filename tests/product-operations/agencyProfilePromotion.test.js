import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PROFILE_PROMOTION_ERROR_CODES,
  applyApprovedProfilePromotion,
  createProfilePromotionCandidate,
  getEffectiveProfileStatus,
  getProfilePromotionLifecycle,
  recordProfilePromotionDecision,
} from '../../src/product-operations/agencyProfilePromotion.js';

const here = dirname(fileURLToPath(import.meta.url));
const intelligenceRoot = join(here, '..', '..', 'studio', 'studio-intelligence');

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function instanceWithCalibration({ approved = false } = {}) {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-profile-promotion-'));
  const calibrationId = approved ? 'calibration-approved-001' : 'calibration-pending-001';
  const dir = join(instanceRoot, 'records/evaluations/calibrations', calibrationId);
  await writeJson(join(dir, 'draft.json'), {
    schemaVersion: 1,
    calibrationId,
    serviceId: 'brand-strategy',
    evidenceFingerprint: 'sha256:calibration-evidence',
    validation: { readyForApproval: approved, blockers: approved ? [] : ['human-calibration-pending'] },
  });
  if (approved) {
    await writeJson(join(dir, 'decision.json'), {
      schemaVersion: 1,
      calibrationId,
      verdict: 'APPROVE',
      ownerRef: 'human-calibration-owner-001',
      decidedAt: '2026-09-02T12:00:00.000Z',
    });
  }
  return { instanceRoot, calibrationId };
}

test('human-approved material invalidation returns a calibrated profile to calibrating', async () => {
  const { instanceRoot, calibrationId } = await instanceWithCalibration();
  const candidate = await createProfilePromotionCandidate({
    instanceRoot,
    intelligenceRoot,
    promotionId: 'promotion-brand-calibrating-001',
    serviceId: 'brand-strategy',
    calibrationId,
    toStatus: 'calibrating',
    rationale: 'A material rubric change requires accountable recalibration.',
    invalidation: true,
    changeRefs: ['change://rubric/material-001'],
    now: () => '2026-09-02T13:00:00.000Z',
  });
  assert.equal(candidate.fromStatus, 'calibrated');
  assert.equal(candidate.automaticApplicationPerformed, false);

  const decision = await recordProfilePromotionDecision({
    instanceRoot,
    intelligenceRoot,
    promotionId: candidate.promotionId,
    decision: {
      verdict: 'APPROVE',
      ownerRef: 'human-evaluation-owner-001',
      decidedAt: '2026-09-02T14:00:00.000Z',
      rationale: 'Begin controlled calibration; this is not calibrated status.',
    },
  });
  assert.equal(decision.automaticApplicationPerformed, false);
  assert.equal((await getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId: 'brand-strategy' })).effectiveStatus, 'calibrated');

  const application = await applyApprovedProfilePromotion({
    instanceRoot,
    intelligenceRoot,
    promotionId: candidate.promotionId,
    executorRef: 'human-evaluation-owner-001',
    appliedAt: '2026-09-02T15:00:00.000Z',
  });
  assert.equal(application.centralStudioRegistryMutated, false);
  assert.equal((await getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId: 'brand-strategy' })).effectiveStatus, 'calibrating');
  assert.equal((await getProfilePromotionLifecycle(instanceRoot, candidate.promotionId)).status, 'APPLIED');
});

test('a recalibrating profile may return to calibrated with approved evidence and tasks', async () => {
  const { instanceRoot, calibrationId: pendingCalibrationId } = await instanceWithCalibration();
  const first = await createProfilePromotionCandidate({
    instanceRoot,
    intelligenceRoot,
    promotionId: 'promotion-brand-calibrating-002',
    serviceId: 'brand-strategy',
    calibrationId: pendingCalibrationId,
    toStatus: 'calibrating',
    rationale: 'Invalidate for recalibration.',
    invalidation: true,
    changeRefs: ['change://rubric/material-002'],
  });
  await recordProfilePromotionDecision({
    instanceRoot,
    intelligenceRoot,
    promotionId: first.promotionId,
    decision: { verdict: 'APPROVE', ownerRef: 'owner', decidedAt: '2026-09-02T14:00:00.000Z', rationale: 'Approved.' },
  });
  await applyApprovedProfilePromotion({ instanceRoot, intelligenceRoot, promotionId: first.promotionId, executorRef: 'owner' });

  const approvedCalibrationId = 'calibration-approved-002';
  const approvedDir = join(instanceRoot, 'records/evaluations/calibrations', approvedCalibrationId);
  await writeJson(join(approvedDir, 'draft.json'), {
    schemaVersion: 1,
    calibrationId: approvedCalibrationId,
    serviceId: 'brand-strategy',
    evidenceFingerprint: 'sha256:approved-evidence',
    validation: { readyForApproval: true, blockers: [] },
  });
  await writeJson(join(approvedDir, 'decision.json'), {
    schemaVersion: 1,
    calibrationId: approvedCalibrationId,
    verdict: 'APPROVE',
    ownerRef: 'calibration-owner',
    decidedAt: '2026-09-03T10:00:00.000Z',
  });
  const candidate = await createProfilePromotionCandidate({
    instanceRoot,
    intelligenceRoot,
    promotionId: 'promotion-brand-calibrated-001',
    serviceId: 'brand-strategy',
    calibrationId: approvedCalibrationId,
    toStatus: 'calibrated',
    rationale: 'Return to calibrated after approved recalibration.',
  });
  assert.equal(candidate.fromStatus, 'calibrating');
  await recordProfilePromotionDecision({
    instanceRoot,
    intelligenceRoot,
    promotionId: candidate.promotionId,
    decision: { verdict: 'APPROVE', ownerRef: 'owner', decidedAt: '2026-09-03T11:00:00.000Z', rationale: 'Approved recalibration.' },
  });
  await applyApprovedProfilePromotion({ instanceRoot, intelligenceRoot, promotionId: candidate.promotionId, executorRef: 'owner' });
  assert.equal((await getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId: 'brand-strategy' })).effectiveStatus, 'calibrated');
});

test('rejected promotion cannot be applied', async () => {
  const { instanceRoot, calibrationId } = await instanceWithCalibration();
  await createProfilePromotionCandidate({
    instanceRoot,
    intelligenceRoot,
    promotionId: 'promotion-brand-rejected-001',
    serviceId: 'brand-strategy',
    calibrationId,
    toStatus: 'calibrating',
    rationale: 'Candidate for review.',
    invalidation: true,
    changeRefs: ['change://rubric/rejected-001'],
  });
  await recordProfilePromotionDecision({
    instanceRoot,
    intelligenceRoot,
    promotionId: 'promotion-brand-rejected-001',
    decision: { verdict: 'REJECT', ownerRef: 'owner', decidedAt: '2026-09-02T14:00:00.000Z', rationale: 'Evidence needs revision.' },
  });
  await assert.rejects(
    applyApprovedProfilePromotion({ instanceRoot, intelligenceRoot, promotionId: 'promotion-brand-rejected-001', executorRef: 'owner' }),
    (error) => error.code === PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE,
  );
});
