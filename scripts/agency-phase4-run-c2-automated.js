#!/usr/bin/env node

import { resolve } from 'node:path';

import { runAdaptiveC2AutomatedPhase } from '../src/execution-control/evaluation/adaptive-c2-automated-runner.js';

function valueFor(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

const instanceRoot = valueFor('--instance-root');
const campaignId = valueFor('--campaign-id');
const responseManifestPath = valueFor('--responses');
if (!instanceRoot || !campaignId || !responseManifestPath) {
  process.stderr.write('usage: agency-phase4-run-c2-automated --instance-root <path> --campaign-id <id> --responses <path>\n');
  process.exitCode = 2;
} else {
  const intelligenceRoot = resolve('studio/studio-intelligence');
  const outcome = await runAdaptiveC2AutomatedPhase({
    instanceRoot: resolve(instanceRoot),
    intelligenceRoot,
    campaignId,
    responseManifestPath: resolve(responseManifestPath),
  });
  process.stdout.write(`${JSON.stringify({
    outcome: outcome.outcome,
    campaignId: outcome.campaign.campaignId,
    status: outcome.campaign.status,
    coverage: outcome.campaign.coverage,
    runs: outcome.runs,
  }, null, 2)}\n`);
}
