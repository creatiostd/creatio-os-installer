import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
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

function fingerprint(entries) {
  const hash = createHash('sha256');
  for (const { ref, source } of [...entries].sort((a, b) => a.ref.localeCompare(b.ref))) {
    hash.update(`${ref.length}:${ref}${source.length}:${source}`);
  }
  return `sha256:${hash.digest('hex')}`;
}

async function optionalSource(path) {
  try {
    return await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') return null;
    throw cause;
  }
}

async function loadBoundCampaignEvidence(instanceRoot, campaign, { intelligenceRoot, definitions }) {
  const campaignPath = safePath(instanceRoot, 'records/evaluations/benchmarks', campaign.campaignId, 'campaign.json');
  const analysisPath = campaign.analysisRef
    ? safePath(instanceRoot, campaign.analysisRef)
    : safePath(instanceRoot, 'records/evaluations/benchmarks', campaign.campaignId, 'analysis.json');
  const [campaignSource, analysisSource] = await Promise.all([
    readFile(campaignPath, 'utf8'),
    readFile(analysisPath, 'utf8'),
  ]);
  const entries = [
    { ref: `records/evaluations/benchmarks/${campaign.campaignId}/campaign.json`, source: campaignSource },
    { ref: campaign.analysisRef || `records/evaluations/benchmarks/${campaign.campaignId}/analysis.json`, source: analysisSource },
  ];
  for (const { runId } of campaign.plan || []) {
    const runBase = `records/evaluations/runs/${runId}`;
    for (const name of ['run.json', 'artifact-snapshot.json', 'aggregation.json']) {
      const source = await optionalSource(safePath(instanceRoot, runBase, name));
      if (source != null) entries.push({ ref: `${runBase}/${name}`, source });
    }
    const resultsPath = safePath(instanceRoot, runBase, 'results');
    let resultNames = [];
    try {
      resultNames = (await readdir(resultsPath)).filter((name) => name.endsWith('.json')).sort();
    } catch (cause) {
      if (cause?.code !== 'ENOENT') throw cause;
    }
    for (const name of resultNames) {
      entries.push({ ref: `${runBase}/results/${name}`, source: await readFile(safePath(resultsPath, name), 'utf8') });
    }
  }
  const subjectTypes = [...new Set(definitions.map(({ subjectType }) => subjectType))];
  if (subjectTypes.length !== 1) {
    throw lifecycleError(
      CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID,
      'calibration evidence cannot mix service and adaptive-loop definitions',
    );
  }
  const registryRefs = subjectTypes[0] === 'adaptive-loop'
    ? [
        'registry/agency-adaptive-intelligence-registry.yaml',
        'registry/agency-adaptive-evaluation-registry.yaml',
        'registry/agency-adaptive-golden-task-registry.yaml',
      ]
    : [
        'registry/agency-benchmark-registry.yaml',
        'registry/agency-evaluation-registry.yaml',
        'registry/agency-golden-task-registry.yaml',
      ];
  for (const ref of registryRefs) {
    entries.push({ ref: `studio-intelligence/${ref}`, source: await readFile(safePath(intelligenceRoot, ref), 'utf8') });
  }
  for (const definition of definitions) {
    entries.push({
      ref: `studio-intelligence/${definition.taskRegistration.case_ref}`,
      source: await readFile(safePath(intelligenceRoot, definition.taskRegistration.case_ref), 'utf8'),
    });
  }
  let analysis;
  try {
    analysis = JSON.parse(analysisSource);
  } catch {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.CORRUPT, `analysis for '${campaign.campaignId}' is corrupt`);
  }
  return {
    analysis,
    evidenceFingerprint: fingerprint(entries),
    evidenceRefs: entries.map(({ ref }) => ref).sort(),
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

function validationFor({ humanReviewerRefs, failureModeDetection, discrimination, disagreements, limitations, unresolvedCriticalFalsePasses }) {
  const blockers = [];
  if (humanReviewerRefs.length === 0) blockers.push('human-reviewer-evidence-missing');
  if (failureModeDetection.length === 0) blockers.push('failure-mode-detection-not-documented');
  else if (!failureModeDetection.some(({ detected }) => detected === true)) blockers.push('failure-mode-detection-not-demonstrated');
  if (discrimination?.required === true && discrimination.demonstrated !== true) blockers.push('verdict-discrimination-not-demonstrated');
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
  const definitions = await Promise.all(preflight.taskChecks.map(({ taskId }) => loadEvaluationDefinition(intelligenceRoot, taskId)));
  const bound = await loadBoundCampaignEvidence(instanceRoot, campaign, { intelligenceRoot, definitions });
  const normalized = normalizeAnalysisInput(analysisInput);
  const humanReviewerRefs = await humanReviewerRefsForCampaign(instanceRoot, campaign);
  const disagreements = buildDisagreements(bound.analysis, normalized.disagreementAdjudications);
  const discrimination = bound.analysis.discrimination || null;
  const derivedFailureModeDetection = discrimination?.required === true
    ? (discrimination.failureModeDetection || []).map(({ failureMode, detected, controlRefs, runRefs }) => ({
        failure_mode: failureMode,
        detected,
        control_refs: controlRefs,
        evidence_refs: runRefs,
        source: 'derived-control-evidence',
      }))
    : normalized.failureModeDetection;
  const falsePasses = discrimination?.required === true ? discrimination.falsePasses || [] : normalized.falsePasses;
  const falseBlocks = discrimination?.required === true ? discrimination.falseBlocks || [] : normalized.falseBlocks;
  const validation = validationFor({
    humanReviewerRefs,
    failureModeDetection: derivedFailureModeDetection,
    discrimination,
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
    subjectType: preflight.subjectType,
    subjectId: preflight.subjectId,
    serviceId: preflight.serviceId,
    loopId: preflight.loopId,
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
    discrimination,
    failureModeDetection: derivedFailureModeDetection,
    falsePasses,
    falseBlocks,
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
    evidenceRefs: bound.evidenceRefs,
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

export async function recordCalibrationDecision({ instanceRoot, intelligenceRoot, calibrationId, decision }) {
  const paths = recordPaths(instanceRoot, calibrationId);
  const draft = await getCalibrationDraft(instanceRoot, calibrationId);
  try {
    await readFile(paths.decision, 'utf8');
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID_STATE, `calibration '${calibrationId}' already has a decision`);
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const campaign = await getBenchmarkCampaign(instanceRoot, draft.campaignRef.split('/').at(-2));
  if (typeof intelligenceRoot !== 'string' || intelligenceRoot.length === 0) {
    throw lifecycleError(CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID, 'intelligenceRoot is required to verify calibration authority');
  }
  const definitions = await Promise.all(draft.goldenTaskRefs.map((taskId) => loadEvaluationDefinition(intelligenceRoot, taskId)));
  const currentEvidence = await loadBoundCampaignEvidence(instanceRoot, campaign, { intelligenceRoot, definitions });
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
    subjectType: draft.subjectType || 'service',
    subjectId: draft.subjectId || draft.serviceId,
    serviceId: draft.serviceId,
    loopId: draft.loopId || null,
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
