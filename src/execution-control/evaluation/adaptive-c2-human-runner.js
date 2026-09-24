import { readFile } from 'node:fs/promises';

import yaml from 'js-yaml';

import { getBenchmarkCampaign } from '../../product-operations/agencyBenchmarkCampaign.js';
import { analyzeCoordinatedBenchmark, continueBenchmarkHumanPhase } from './benchmark-coordinator.js';

export const ADAPTIVE_C2_HUMAN_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_ADAPTIVE_C2_HUMAN_INVALID',
  INCOMPLETE: 'CREATIO_OS_ADAPTIVE_C2_HUMAN_INCOMPLETE',
});

function humanError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function validateManifest(manifest, campaign) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) || manifest.schemaVersion !== 1) {
    throw humanError(ADAPTIVE_C2_HUMAN_ERROR_CODES.INVALID, 'human review manifest schemaVersion 1 is required');
  }
  if (manifest.campaignId !== campaign.campaignId || !manifest.reviewsByRun || typeof manifest.reviewsByRun !== 'object') {
    throw humanError(ADAPTIVE_C2_HUMAN_ERROR_CODES.INVALID, 'human review manifest does not match the campaign');
  }
  const planned = new Set(campaign.plan.map(({ runId }) => runId));
  const supplied = Object.keys(manifest.reviewsByRun);
  for (const runId of planned) {
    const review = manifest.reviewsByRun[runId];
    if (!review || !['PASS', 'REVISE', 'BLOCK'].includes(review.verdict)) {
      throw humanError(ADAPTIVE_C2_HUMAN_ERROR_CODES.INCOMPLETE, `explicit human verdict is missing for '${runId}'`);
    }
  }
  const unexpected = supplied.filter((runId) => !planned.has(runId));
  if (unexpected.length > 0) {
    throw humanError(ADAPTIVE_C2_HUMAN_ERROR_CODES.INVALID, 'human review manifest contains runs outside the campaign', unexpected);
  }
}

export async function runAdaptiveC2HumanPhase({
  instanceRoot,
  intelligenceRoot,
  campaignId,
  reviewManifestPath,
  now = () => new Date().toISOString(),
}) {
  if (![instanceRoot, intelligenceRoot, campaignId, reviewManifestPath].every((value) => typeof value === 'string' && value.length > 0)) {
    throw humanError(ADAPTIVE_C2_HUMAN_ERROR_CODES.INVALID, 'instanceRoot, intelligenceRoot, campaignId, and reviewManifestPath are required');
  }
  const campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.subjectType !== 'adaptive-loop') {
    throw humanError(ADAPTIVE_C2_HUMAN_ERROR_CODES.INVALID, `campaign '${campaignId}' is not an adaptive-loop campaign`);
  }
  // YAML is a JSON superset: accepts both manifest formats.
  const manifest = yaml.load(await readFile(reviewManifestPath, 'utf8'));
  validateManifest(manifest, campaign);
  const human = await continueBenchmarkHumanPhase({
    instanceRoot,
    intelligenceRoot,
    campaignId,
    reviewsByRun: manifest.reviewsByRun,
    now,
  });
  if (human.outcome !== 'READY_FOR_ANALYSIS') return { human, analysis: null };
  const analysis = await analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId, now });
  return { human, analysis };
}
