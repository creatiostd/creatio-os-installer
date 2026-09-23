import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';

import { preflightCalibration } from './agencyCalibration.js';
import { getBenchmarkCampaign } from './agencyBenchmarkCampaign.js';
import { listEvaluationResults, loadEvaluationDefinition } from './agencyEvaluationHarness.js';

export const CALIBRATION_STORAGE_DIR = 'records/evaluations/calibrations';
export const CALIBRATION_DECISIONS = Object.freeze(['APPROVE', 'REVISE', 'REJECT']);
export const CALIBRATION_LIFECYCLE_STATUSES = Object.freeze([
  'PENDING_HUMAN_CALIBRATION',
  'APPROVED',
  'REVISION_REQUIRED',
  'REJECTED',
]);
export const CALIBRATION_LIFECYCLE_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_CALIBRATION_INVALID',
  NOT_FOUND: 'CREATIO_OS_CALIBRATION_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_CALIBRATION_ALREADY_EXISTS',
  INVALID_STATE: 'CREATIO_OS_CALIBRATION_INVALID_STATE',
  STALE_EVIDENCE: 'CREATIO_OS_CALIBRATION_STALE_EVIDENCE',
  CORRUPT: 'CREATIO_OS_CALIBRATION_CORRUPT',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;

function lifecycleError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID, 'invalid calibration lifecycle path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID, 'calibration lifecycle path escapes its root');
  }
  return target;
}

function recordPaths(instanceRoot, calibrationId) {
  requireId(calibrationId, 'calibrationId');
  const dir = safePath(instanceRoot, CALIBRATION_STORAGE_DIR, calibrationId);
  return {
    dir,
    draft: safePath(dir, 'draft.json'),
    decision: safePath(dir, 'decision.json'),
  };
}

async function loadJson(path, label, notFoundCode = CALIBRATION_LIFECYCLE_ERROR_CODES.NOT_FOUND) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw lifecycleError(notFoundCode, `${label} not found`);
    throw cause;
  }
  try {
    return JSON.parse(source);
  } catch {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.CORRUPT, `${label} is corrupt`);
  }
}

function fingerprint(parts) {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return `sha256:${hash.digest('hex')}`;
}

async function loadBoundCampaignEvidence(instanceRoot, campaign) {
  const campaignPath = safePath(instanceRoot, 'records/evaluations/benchmarks', campaign.campaignId, 'campaign.json');
  const analysisPath = campaign.analysisRef
    ? safePath(instanceRoot, campaign.analysisRef)
    : safePath(instanceRoot, 'records/evaluations/benchmarks', campaign.campaignId, 'analysis.json');
  const [campaignSource, analysisSource] = await Promise.all([
    readFile(campaignPath, 'utf8'),
    readFile(analysisPath, 'utf8'),
  ]);
  let analysis;
  try {
    analysis = JSON.parse(analysisSource);
  } catch {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.CORRUPT, `analysis for '${campaign.campaignId}' is corrupt`);
  }
  return {
    analysis,
    evidenceFingerprint: fingerprint([campaignSource, analysisSource]),
    campaignRef: `records/evaluations/benchmarks/${campaign.campaignId}/campaign.json`,
    analysisRef: campaign.analysisRef || `records/evaluations/benchmarks/${campaign.campaignId}/analysis.json`,
  };
}

function requireArray(value, field) {
  if (!Array.isArray(value)) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID, `${field} must be an array`);
  }
  return value;
}

function normalizeAnalysisInput(input = {}) {
  return {
    failureModeDetection: requireArray(input.failureModeDetection || [], 'failureModeDetection'),
    falsePasses: requireArray(input.falsePasses || [], 'falsePasses'),
    falseBlocks: requireArray(input.falseBlocks || [], 'falseBlocks'),
    limitations: requireArray(input.limitations || [], 'limitations'),
    proposedChanges: requireArray(input.proposedChanges || [], 'proposedChanges'),
    unresolvedCriticalFalsePasses: requireArray(input.unresolvedCriticalFalsePasses || [], 'unresolvedCriticalFalsePasses'),
    disagreementAdjudications: input.disagreementAdjudications && typeof input.disagreementAdjudications === 'object'
      ? input.disagreementAdjudications
      : {},
  };
}

function buildDisagreements(analysis, adjudications) {
  return (analysis.disagreementCandidates || []).map((candidate, index) => {
    const disagreementId = `disagreement-${String(index + 1).padStart(3, '0')}`;
    const adjudication = adjudications[disagreementId] || null;
    return {
      disagreement_id: disagreementId,
      class: adjudication?.class || 'PENDING_CLASSIFICATION',
      evidence_refs: [candidate],
      adjudication: adjudication?.adjudication || 'PENDING',
      rationale: adjudication?.rationale || null,
    };
  });
}

function validationFor({ humanReviewerRefs, failureModeDetection, disagreements, limitations, unresolvedCriticalFalsePasses }) {
  const blockers = [];
  if (humanReviewerRefs.length === 0) blockers.push('human-reviewer-evidence-missing');
  if (failureModeDetection.length === 0) blockers.push('failure-mode-detection-not-documented');
  if (disagreements.some(({ class: disagreementClass, adjudication }) => disagreementClass === 'PENDING_CLASSIFICATION' || adjudication === 'PENDING')) {
    blockers.push('disagreements-not-adjudicated');
  }
  if (limitations.length === 0) blockers.push('limitations-not-documented');
  if (unresolvedCriticalFalsePasses.length > 0) blockers.push('critical-false-passes-unresolved');
  return { readyForApproval: blockers.length === 0, blockers };
}

async function humanReviewerRefsForCampaign(instanceRoot, campaign) {
  const refs = [];
  for (const { runId } of campaign.plan || []) {
    const results = await listEvaluationResults(instanceRoot, runId);
    for (const result of results.filter(({ grader_type }) => grader_type === 'human')) {
      const ref = result.human_review_attestation?.reviewer_ref;
      if (typeof ref === 'string' && ref.length > 0) refs.push(ref);
    }
  }
  return [...new Set(refs)].sort();
}

export async function getCalibrationDraft(instanceRoot, calibrationId) {
  return loadJson(recordPaths(instanceRoot, calibrationId).draft, `calibration '${calibrationId}'`);
}

export async function getCalibrationLifecycle(instanceRoot, calibrationId) {
  const paths = recordPaths(instanceRoot, calibrationId);
  const draft = await loadJson(paths.draft, `calibration '${calibrationId}'`);
  let decision = null;
  try {
    decision = await loadJson(paths.decision, `decision for calibration '${calibrationId}'`);
  } catch (cause) {
    if (cause?.code !== CALIBRATION_LIFECYCLE_ERROR_CODES.NOT_FOUND) throw cause;
  }
  const status = decision
    ? { APPROVE: 'APPROVED', REVISE: 'REVISION_REQUIRED', REJECT: 'REJECTED' }[decision.verdict]
    : 'PENDING_HUMAN_CALIBRATION';
  return { draft, decision, status };
}

export async function createCalibrationDraft({
  instanceRoot,
  intelligenceRoot,
  suiteId,
  campaignId,
  calibrationId,
  analysisInput = {},
  now = () => new Date().toISOString(),
}) {
  requireId(calibrationId, 'calibrationId');
  const preflight = await preflightCalibration({ instanceRoot, intelligenceRoot, suiteId, campaignId, now });
  if (!['READY_TO_CALIBRATE', 'READY_TO_PROMOTE'].includes(preflight.state)) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID_STATE, `suite '${suiteId}' is not ready to calibrate`, preflight.preparationBlockers);
  }
  const campaign = await getBenchmarkCampaign(instanceRoot, campaignId);
  const bound = await loadBoundCampaignEvidence(instanceRoot, campaign);
  const definitions = await Promise.all(preflight.taskChecks.map(({ taskId }) => loadEvaluationDefinition(intelligenceRoot, taskId)));
  const normalized = normalizeAnalysisInput(analysisInput);
  const humanReviewerRefs = await humanReviewerRefsForCampaign(instanceRoot, campaign);
  const disagreements = buildDisagreements(bound.analysis, normalized.disagreementAdjudications);
  const validation = validationFor({
    humanReviewerRefs,
    failureModeDetection: normalized.failureModeDetection,
    disagreements,
    limitations: normalized.limitations,
    unresolvedCriticalFalsePasses: normalized.unresolvedCriticalFalsePasses,
  });
  const graderRefs = [...new Set(definitions.flatMap(({ profile }) => profile.graders.map(({ id }) => id)))].sort();
  const draft = {
    schemaVersion: 1,
    calibrationId,
    suiteId,
    suiteVersion: `schema-${definitions[0]?.suite?.schema_version || 1}`,
    serviceId: preflight.serviceId,
    profileVersion: `schema-${definitions[0]?.profile?.schema_version || 1}`,
    goldenTaskRefs: preflight.taskChecks.map(({ taskId }) => taskId),
    campaignRef: bound.campaignRef,
    analysisRef: bound.analysisRef,
    runRefs: (campaign.plan || []).map(({ runId }) => runId),
    graderRefs,
    humanReviewerRefs,
    window: {
      startedAt: campaign.createdAt || null,
      completedAt: bound.analysis.generatedAt || campaign.analyzedAt || null,
    },
    agreement: {
      verdict: (bound.analysis.tasks || []).every(({ aggregateStable }) => aggregateStable !== false) ? 'STABLE' : 'VARIABLE',
      dimensions: (bound.analysis.tasks || []).flatMap(({ taskId, dimensionStability = [] }) =>
        dimensionStability.map((item) => ({ taskId, ...item }))),
    },
    failureModeDetection: normalized.failureModeDetection,
    falsePasses: normalized.falsePasses,
    falseBlocks: normalized.falseBlocks,
    disagreements,
    stabilityObservations: (bound.analysis.tasks || []).map(({ taskId, aggregateStable, aggregateVerdictDistribution }) => ({
      taskId,
      aggregateStable: aggregateStable !== false,
      aggregateVerdictDistribution: aggregateVerdictDistribution || {},
    })),
    limitations: normalized.limitations,
    proposedChanges: normalized.proposedChanges,
    unresolvedCriticalFalsePasses: normalized.unresolvedCriticalFalsePasses,
    evidenceFingerprint: bound.evidenceFingerprint,
    validation,
    humanCalibrationDecision: {
      status: 'PENDING',
      ownerRef: null,
      decidedAt: null,
      rationale: null,
    },
    automaticProfilePromotionPerformed: false,
    createdAt: now(),
  };
  const paths = recordPaths(instanceRoot, calibrationId);
  await mkdir(paths.dir, { recursive: true });
  try {
    await writeFile(paths.draft, `${JSON.stringify(draft, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.ALREADY_EXISTS, `calibration '${calibrationId}' already exists`);
    throw cause;
  }
  return draft;
}

function validateDecision(draft, decision) {
  const errors = [];
  if (!decision || typeof decision !== 'object') return ['decision must be an object'];
  if (!CALIBRATION_DECISIONS.includes(decision.verdict)) errors.push('calibration verdict is invalid');
  for (const field of ['ownerRef', 'decidedAt', 'rationale']) {
    if (typeof decision[field] !== 'string' || decision[field].length === 0) errors.push(`${field} is required`);
  }
  if (decision.verdict === 'APPROVE' && !draft.validation?.readyForApproval) {
    errors.push('APPROVE requires a calibration draft with no validation blockers');
  }
  return errors;
}

export async function recordCalibrationDecision({ instanceRoot, calibrationId, decision }) {
  const paths = recordPaths(instanceRoot, calibrationId);
  const draft = await getCalibrationDraft(instanceRoot, calibrationId);
  try {
    await readFile(paths.decision, 'utf8');
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID_STATE, `calibration '${calibrationId}' already has a decision`);
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const campaign = await getBenchmarkCampaign(instanceRoot, draft.campaignRef.split('/').at(-2));
  const currentEvidence = await loadBoundCampaignEvidence(instanceRoot, campaign);
  if (currentEvidence.evidenceFingerprint !== draft.evidenceFingerprint) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.STALE_EVIDENCE, `calibration '${calibrationId}' evidence changed after draft creation`);
  }
  const errors = validateDecision(draft, decision);
  if (errors.length > 0) throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID, 'calibration decision is invalid', errors);
  const record = {
    schemaVersion: 1,
    decisionId: `calibration-decision-${randomUUID()}`,
    calibrationId,
    suiteId: draft.suiteId,
    serviceId: draft.serviceId,
    evidenceFingerprint: draft.evidenceFingerprint,
    ownerRef: decision.ownerRef,
    verdict: decision.verdict,
    rationale: decision.rationale,
    decidedAt: decision.decidedAt,
    profilePromotionCandidate: decision.verdict === 'APPROVE',
    automaticProfilePromotionPerformed: false,
  };
  try {
    await writeFile(paths.decision, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.ALREADY_EXISTS, `decision for calibration '${calibrationId}' already exists`);
    throw cause;
  }
  return record;
}
