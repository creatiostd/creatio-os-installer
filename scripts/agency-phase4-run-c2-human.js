#!/usr/bin/env node

import { resolve } from 'node:path';

import { runAdaptiveC2HumanPhase } from '../src/execution-control/evaluation/adaptive-c2-human-runner.js';

function valueFor(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

const instanceRoot = valueFor('--instance-root');
const campaignId = valueFor('--campaign-id');
const reviewManifestPath = valueFor('--reviews');
if (!instanceRoot || !campaignId || !reviewManifestPath) {
  process.stderr.write('usage: agency-phase4-run-c2-human --instance-root <path> --campaign-id <id> --reviews <path>\n');
  process.exitCode = 2;
} else {
  const outcome = await runAdaptiveC2HumanPhase({
    instanceRoot: resolve(instanceRoot),
    intelligenceRoot: resolve('studio/studio-intelligence'),
    campaignId,
    reviewManifestPath: resolve(reviewManifestPath),
  });
  process.stdout.write(`${JSON.stringify({
    campaignId,
    humanOutcome: outcome.human.outcome,
    status: outcome.analysis?.campaign.status || outcome.human.campaign.status,
    coverage: outcome.analysis?.report.coverage || outcome.human.campaign.coverage,
    discrimination: outcome.analysis?.report.discrimination || null,
    calibrationEligible: outcome.analysis?.report.calibrationEligible || false,
    calibrationBlockers: outcome.analysis?.report.calibrationBlockers || [],
  }, null, 2)}\n`);
}
