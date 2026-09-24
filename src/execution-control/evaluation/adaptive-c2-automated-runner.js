import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';

import yaml from 'js-yaml';

import { getBenchmarkCampaign } from '../../product-operations/agencyBenchmarkCampaign.js';
import { executeAdaptiveDeterministicGrader } from './adaptive-deterministic-grader.js';
import { coordinateBenchmarkAutomatedPhase } from './benchmark-coordinator.js';
import { normalizeExternalGraderResponse } from './external-grader-response.js';

export const ADAPTIVE_C2_AUTOMATED_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_ADAPTIVE_C2_AUTOMATED_INVALID',
  INCOMPLETE: 'CREATIO_OS_ADAPTIVE_C2_AUTOMATED_INCOMPLETE',
});

function runnerError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function safePath(root, relativeRef) {
  if (typeof root !== 'string' || root.length === 0 || typeof relativeRef !== 'string' || relativeRef.length === 0 || isAbsolute(relativeRef)) {
    throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, 'instanceRoot and relative artifact reference are required');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, relativeRef);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (!target.startsWith(prefix)) {
    throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, 'artifact reference escapes the instance root');
  }
  return target;
}

function validateManifest(manifest, campaign) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) || manifest.schemaVersion !== 1) {
    throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, 'external grader response manifest schemaVersion 1 is required');
  }
  if (manifest.campaignId !== campaign.campaignId || !manifest.responsesByRun || typeof manifest.responsesByRun !== 'object') {
    throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, 'external grader response manifest does not match the campaign');
  }
  for (const { runId } of campaign.plan) {
    const responses = manifest.responsesByRun[runId];
    if (!responses || typeof responses !== 'object') {
      throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INCOMPLETE, `external responses are missing for '${runId}'`);
    }
  }
}

function externalExecutor(manifest) {
  return async (envelope) => {
    const entry = manifest.responsesByRun?.[envelope.runId]?.[envelope.grader.id];
    if (!entry?.response) {
      throw runnerError(
        ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INCOMPLETE,
        `external response is missing for '${envelope.runId}:${envelope.grader.id}'`,
      );
    }
    if (envelope.artifacts.length !== 1) {
      throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, 'adaptive C2 graders require exactly one immutable candidate artifact');
    }
    return normalizeExternalGraderResponse({ response: entry.response, artifactRef: envelope.artifacts[0].ref });
  };
}

export async function runAdaptiveC2AutomatedPhase({
  instanceRoot,
  intelligenceRoot,
  campaignId,
  responseManifestPath,
  timeoutMs = 30000,
  now = () => new Date().toISOString(),
}) {
  if (![instanceRoot, intelligenceRoot, campaignId, responseManifestPath].every((value) => typeof value === 'string' && value.length > 0)) {
    throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, 'instanceRoot, intelligenceRoot, campaignId, and responseManifestPath are required');
  }
  const campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  if (campaign.subjectType !== 'adaptive-loop') {
    throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INVALID, `campaign '${campaignId}' is not an adaptive-loop campaign`);
  }
  // YAML is a JSON superset: accepts both manifest formats.
  const manifest = yaml.load(await readFile(responseManifestPath, 'utf8'));
  validateManifest(manifest, campaign);
  const executeExternal = externalExecutor(manifest);
  const artifactRefs = Object.fromEntries(campaign.plan.map(({ runId, repetition }) => [
    runId,
    [`records/evaluations/benchmarks/${campaignId}/candidates/run-${String(repetition).padStart(2, '0')}.md`],
  ]));
  const graderIdentityFactory = (runId, graderId) => {
    if (graderId.endsWith('-contract-check')) return `adaptive-deterministic-grader:${graderId}:v1`;
    const identity = manifest.responsesByRun?.[runId]?.[graderId]?.graderIdentityRef;
    if (typeof identity !== 'string' || identity.length === 0) {
      throw runnerError(ADAPTIVE_C2_AUTOMATED_ERROR_CODES.INCOMPLETE, `grader identity is missing for '${runId}:${graderId}'`);
    }
    return identity;
  };
  return coordinateBenchmarkAutomatedPhase({
    instanceRoot,
    intelligenceRoot,
    campaignId,
    artifactRefsFor: async (_, runId) => artifactRefs[runId],
    artifactReader: async (relativeRef) => readFile(safePath(instanceRoot, relativeRef), 'utf8'),
    executors: {
      byType: {
        deterministic: executeAdaptiveDeterministicGrader,
        evidence: executeExternal,
        'specialist-critic': executeExternal,
      },
    },
    resultIdFactory: (runId, graderId) => `${graderId}-${runId}`,
    graderIdentityFactory,
    timeoutMs,
    now,
  });
}
