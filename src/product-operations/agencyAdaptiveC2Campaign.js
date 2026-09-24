import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';

import { createBenchmarkCampaign } from './agencyBenchmarkCampaign.js';
import { prepareAdaptiveCalibrationControls } from './agencyAdaptiveCalibrationControls.js';

export const ADAPTIVE_C2_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_ADAPTIVE_C2_INVALID',
  CONFLICT: 'CREATIO_OS_ADAPTIVE_C2_CONFLICT',
  CORRUPT: 'CREATIO_OS_ADAPTIVE_C2_CORRUPT',
});

function c2Error(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw c2Error(ADAPTIVE_C2_ERROR_CODES.INVALID, 'invalid adaptive C2 path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw c2Error(ADAPTIVE_C2_ERROR_CODES.INVALID, 'adaptive C2 path escapes its instance root');
  }
  return target;
}

async function writeImmutable(path, content, label) {
  try {
    await writeFile(path, content, { encoding: 'utf8', flag: 'wx' });
    return 'CREATED';
  } catch (cause) {
    if (cause?.code !== 'EEXIST') throw cause;
  }
  const existing = await readFile(path, 'utf8');
  if (existing !== content) {
    throw c2Error(ADAPTIVE_C2_ERROR_CODES.CONFLICT, `${label} already exists with different content`);
  }
  return 'REUSED';
}

function validateControlAlignment(campaign, controls) {
  if (campaign.plan.length !== controls.length) {
    throw c2Error(ADAPTIVE_C2_ERROR_CODES.CORRUPT, 'campaign plan and prepared control counts differ');
  }
  for (let index = 0; index < controls.length; index += 1) {
    const planned = campaign.plan[index];
    const prepared = controls[index];
    if (planned.repetition !== prepared.repetition
      || planned.calibrationControl?.controlId !== prepared.controlId
      || planned.calibrationControl?.expectedVerdict !== prepared.expectedVerdict
      || JSON.stringify(planned.calibrationControl?.failureModeRefs || []) !== JSON.stringify(prepared.failureModeRefs)) {
      throw c2Error(ADAPTIVE_C2_ERROR_CODES.CORRUPT, `prepared control '${prepared.controlId}' does not match the immutable campaign plan`);
    }
  }
}

export async function prepareAdaptiveC2Campaign({
  instanceRoot,
  intelligenceRoot,
  suiteId,
  campaignId,
  taskId,
  baselineContent,
  baselineRef,
  creatorIdentityRef,
  now = () => new Date().toISOString(),
}) {
  if (![suiteId, campaignId, taskId, baselineRef, creatorIdentityRef].every((value) => typeof value === 'string' && value.length > 0)) {
    throw c2Error(ADAPTIVE_C2_ERROR_CODES.INVALID, 'suiteId, campaignId, taskId, baselineRef, and creatorIdentityRef are required');
  }
  const controls = prepareAdaptiveCalibrationControls({ taskId, baselineContent });
  const campaign = await createBenchmarkCampaign({
    instanceRoot,
    intelligenceRoot,
    suiteId,
    campaignId,
    creatorIdentityRef,
    now,
  });
  if (campaign.subjectType !== 'adaptive-loop' || campaign.plan.some(({ taskId: plannedTaskId }) => plannedTaskId !== taskId)) {
    throw c2Error(ADAPTIVE_C2_ERROR_CODES.CORRUPT, `campaign '${campaignId}' is not the requested adaptive task`);
  }
  validateControlAlignment(campaign, controls);

  const campaignRelativeRoot = `records/evaluations/benchmarks/${campaignId}`;
  const candidateDir = safePath(instanceRoot, campaignRelativeRoot, 'candidates');
  await mkdir(candidateDir, { recursive: true });
  const candidates = [];
  for (const control of controls) {
    const name = `run-${String(control.repetition).padStart(2, '0')}.md`;
    const relativeRef = `${campaignRelativeRoot}/candidates/${name}`;
    const writeStatus = await writeImmutable(safePath(instanceRoot, relativeRef), control.content, `candidate '${relativeRef}'`);
    candidates.push({
      runId: campaign.plan[control.repetition - 1].runId,
      repetition: control.repetition,
      controlId: control.controlId,
      expectedVerdict: control.expectedVerdict,
      failureModeRefs: control.failureModeRefs,
      mutation: control.mutation,
      baselineFingerprint: control.baselineFingerprint,
      candidateFingerprint: control.candidateFingerprint,
      artifactRef: relativeRef,
      writeStatus,
    });
  }

  const preparedAt = campaign.createdAt || now();
  const preparation = {
    schemaVersion: 1,
    campaignId,
    suiteId,
    taskId,
    baselineRef,
    baselineFingerprint: controls[0].baselineFingerprint,
    candidates: candidates.map(({ writeStatus, ...candidate }) => candidate),
    graderDisclosure: {
      allowed: ['artifactRef', 'candidate content', 'task', 'assigned dimensions', 'gates'],
      forbidden: ['controlId', 'expectedVerdict', 'failureModeRefs', 'mutation', 'baselineFingerprint', 'candidateFingerprint'],
    },
    preparedAt,
  };
  const preparationPath = safePath(instanceRoot, campaignRelativeRoot, 'control-preparation.json');
  const preparationStatus = await writeImmutable(
    preparationPath,
    `${JSON.stringify(preparation, null, 2)}\n`,
    `control preparation for '${campaignId}'`,
  );
  return {
    campaign,
    preparation,
    preparationStatus,
    artifactRefsByRun: Object.fromEntries(candidates.map(({ runId, artifactRef }) => [runId, [artifactRef]])),
  };
}
