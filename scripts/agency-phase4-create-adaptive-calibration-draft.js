#!/usr/bin/env node

import { resolve } from 'node:path';

import { createCalibrationDraft } from '../src/product-operations/agencyCalibrationLifecycle.js';

function valueFor(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

const instanceRoot = valueFor('--instance-root');
const suiteId = valueFor('--suite-id');
const campaignId = valueFor('--campaign-id');
const calibrationId = valueFor('--calibration-id');
const limitation = valueFor('--limitation');
if (!instanceRoot || !suiteId || !campaignId || !calibrationId || !limitation) {
  process.stderr.write('usage: agency-phase4-create-adaptive-calibration-draft --instance-root <path> --suite-id <id> --campaign-id <id> --calibration-id <id> --limitation <text>\n');
  process.exitCode = 2;
} else {
  const draft = await createCalibrationDraft({
    instanceRoot: resolve(instanceRoot),
    intelligenceRoot: resolve('studio/studio-intelligence'),
    suiteId,
    campaignId,
    calibrationId,
    analysisInput: {
      limitations: [limitation],
      proposedChanges: [],
      unresolvedCriticalFalsePasses: [],
    },
  });
  process.stdout.write(`${JSON.stringify({
    calibrationId: draft.calibrationId,
    subjectType: draft.subjectType,
    loopId: draft.loopId,
    evidenceFingerprint: draft.evidenceFingerprint,
    discrimination: draft.discrimination,
    validation: draft.validation,
    humanCalibrationDecision: draft.humanCalibrationDecision,
    automaticProfilePromotionPerformed: draft.automaticProfilePromotionPerformed,
  }, null, 2)}\n`);
}
