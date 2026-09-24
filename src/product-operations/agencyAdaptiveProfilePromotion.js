import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

import { getCalibrationLifecycle } from './agencyCalibrationLifecycle.js';

export const ADAPTIVE_PROFILE_PROMOTION_STORAGE_DIR = 'records/evaluations/profile-promotions';
export const ADAPTIVE_PROFILE_STATUSES = Object.freeze(['drafted', 'human-reviewed', 'calibrating', 'calibrated']);
export const ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_ADAPTIVE_PROFILE_PROMOTION_INVALID',
  NOT_FOUND: 'CREATIO_OS_ADAPTIVE_PROFILE_PROMOTION_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_ADAPTIVE_PROFILE_PROMOTION_ALREADY_EXISTS',
  INVALID_STATE: 'CREATIO_OS_ADAPTIVE_PROFILE_PROMOTION_INVALID_STATE',
  STALE_AUTHORITY: 'CREATIO_OS_ADAPTIVE_PROFILE_PROMOTION_STALE_AUTHORITY',
  CORRUPT: 'CREATIO_OS_ADAPTIVE_PROFILE_PROMOTION_CORRUPT',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;

function promotionError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'invalid adaptive profile promotion path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'adaptive profile promotion path escapes its root');
  }
  return target;
}

function paths(instanceRoot, promotionId) {
  requireId(promotionId, 'promotionId');
  const dir = safePath(instanceRoot, ADAPTIVE_PROFILE_PROMOTION_STORAGE_DIR, promotionId);
  return {
    dir,
    candidate: safePath(dir, 'candidate.json'),
    decision: safePath(dir, 'decision.json'),
    application: safePath(dir, 'application.json'),
  };
}

async function loadJson(path, label) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND, `${label} not found`);
    if (cause instanceof SyntaxError) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `${label} is corrupt`);
    throw cause;
  }
}

async function optionalJson(path, label) {
  try {
    return await loadJson(path, label);
  } catch (cause) {
    if (cause?.code === ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND) return null;
    throw cause;
  }
}

async function loadYamlSource(path, label) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND, `${label} not found`);
    throw cause;
  }
  try {
    return { source, value: yaml.load(source) };
  } catch {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `${label} is corrupt`);
  }
}

async function authoritySnapshot(intelligenceRoot, loopId) {
  const refs = [
    'registry/agency-adaptive-intelligence-registry.yaml',
    'registry/agency-adaptive-evaluation-registry.yaml',
    'registry/agency-adaptive-golden-task-registry.yaml',
  ];
  const loaded = await Promise.all(refs.map((ref) => loadYamlSource(safePath(intelligenceRoot, ref), ref)));
  const loop = loaded[0].value.loops?.find((item) => item.loop_id === loopId);
  const profile = loaded[1].value.profiles?.find((item) => item.loop_id === loopId);
  if (!loop || !profile) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND, `adaptive profile '${loopId}' not found`);
  const suite = profile.benchmark_suite;
  if (!suite || !Array.isArray(suite.golden_task_refs)) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `adaptive benchmark suite for '${loopId}' is inconsistent`);
  }
  const tasks = suite.golden_task_refs.map((taskId) => loaded[2].value.tasks?.find((item) => item.task_id === taskId));
  if (tasks.some((task) => !task || task.loop_id !== loopId)) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `adaptive Golden Task registration for '${loopId}' is inconsistent`);
  }
  const hash = createHash('sha256');
  for (const { source } of loaded) hash.update(source);
  return { fingerprint: `sha256:${hash.digest('hex')}`, refs, loop, profile, suite, tasks };
}

export async function getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId }) {
  requireId(loopId, 'loopId');
  const authority = await authoritySnapshot(intelligenceRoot, loopId);
  let names = [];
  try {
    names = await readdir(safePath(instanceRoot, ADAPTIVE_PROFILE_PROMOTION_STORAGE_DIR));
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const applications = [];
  for (const name of names.sort()) {
    if (!ID_PATTERN.test(name)) continue;
    const application = await optionalJson(paths(instanceRoot, name).application, `adaptive application '${name}'`);
    if (application?.subjectType === 'adaptive-loop' && application.loopId === loopId) applications.push(application);
  }
  applications.sort((a, b) => a.appliedAt.localeCompare(b.appliedAt) || a.promotionId.localeCompare(b.promotionId));
  return {
    loopId,
    declaredStatus: authority.profile.status,
    effectiveStatus: applications.at(-1)?.toStatus || (authority.profile.status === 'drafted' ? 'drafted' : 'human-reviewed'),
    latestApplication: applications.at(-1) || null,
  };
}

function transitionBlockers({ fromStatus, toStatus, lifecycle, authority, invalidation }) {
  const blockers = [];
  const allowed = (fromStatus === 'human-reviewed' && toStatus === 'calibrating')
    || (fromStatus === 'calibrating' && toStatus === 'calibrated')
    || (fromStatus === 'calibrated' && toStatus === 'calibrating' && invalidation === true);
  if (!allowed) blockers.push(`transition-not-allowed:${fromStatus}->${toStatus}`);
  if (fromStatus === 'human-reviewed' && toStatus === 'calibrating'
    && !['PENDING_HUMAN_CALIBRATION', 'APPROVED'].includes(lifecycle.status)) {
    blockers.push(`calibration-lifecycle-not-ready:${lifecycle.status}`);
  }
  if (toStatus === 'calibrated') {
    if (lifecycle.status !== 'APPROVED') blockers.push(`calibration-not-approved:${lifecycle.status}`);
    for (const task of authority.tasks.filter(({ status }) => status !== 'calibration-approved')) {
      blockers.push(`golden-task-not-calibration-approved:${task.task_id}`);
    }
  }
  return blockers;
}

export async function createAdaptiveProfilePromotionCandidate({
  instanceRoot,
  intelligenceRoot,
  promotionId,
  loopId,
  calibrationId,
  toStatus,
  rationale,
  invalidation = false,
  changeRefs = [],
  now = () => new Date().toISOString(),
}) {
  requireId(promotionId, 'promotionId');
  requireId(loopId, 'loopId');
  requireId(calibrationId, 'calibrationId');
  if (!ADAPTIVE_PROFILE_STATUSES.includes(toStatus)) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'target adaptive profile status is invalid');
  if (typeof rationale !== 'string' || rationale.length === 0) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'rationale is required');
  if (!Array.isArray(changeRefs)) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'changeRefs must be an array');
  if (invalidation && changeRefs.length === 0) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'invalidation requires material change references');
  const [authority, current, lifecycle] = await Promise.all([
    authoritySnapshot(intelligenceRoot, loopId),
    getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId }),
    getCalibrationLifecycle(instanceRoot, calibrationId),
  ]);
  if (lifecycle.draft.subjectType !== 'adaptive-loop' || lifecycle.draft.loopId !== loopId) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, 'calibration loop does not match adaptive promotion loop');
  }
  const blockers = transitionBlockers({ fromStatus: current.effectiveStatus, toStatus, lifecycle, authority, invalidation });
  if (blockers.length > 0) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, 'adaptive profile promotion candidate is blocked', blockers);
  const record = {
    schemaVersion: 1,
    promotionId,
    subjectType: 'adaptive-loop',
    subjectId: loopId,
    loopId,
    serviceId: null,
    calibrationId,
    calibrationEvidenceFingerprint: lifecycle.draft.evidenceFingerprint,
    fromStatus: current.effectiveStatus,
    toStatus,
    transitionType: invalidation ? 'MATERIAL_CHANGE_INVALIDATION' : 'PROMOTION',
    rationale,
    changeRefs,
    authorityRefs: authority.refs,
    authorityFingerprint: authority.fingerprint,
    humanDecisionStatus: 'PENDING',
    automaticApplicationPerformed: false,
    createdAt: now(),
  };
  const recordPaths = paths(instanceRoot, promotionId);
  await mkdir(recordPaths.dir, { recursive: true });
  try {
    await writeFile(recordPaths.candidate, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.ALREADY_EXISTS, `adaptive promotion '${promotionId}' already exists`);
    throw cause;
  }
  return record;
}

export async function recordAdaptiveProfilePromotionDecision({ instanceRoot, intelligenceRoot, promotionId, decision }) {
  const recordPaths = paths(instanceRoot, promotionId);
  const candidate = await loadJson(recordPaths.candidate, `adaptive promotion candidate '${promotionId}'`);
  if (await optionalJson(recordPaths.decision, `adaptive promotion decision '${promotionId}'`)) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `adaptive promotion '${promotionId}' already has a decision`);
  }
  if (!decision || !['APPROVE', 'REJECT'].includes(decision.verdict)) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'adaptive promotion decision verdict is invalid');
  for (const field of ['ownerRef', 'decidedAt', 'rationale']) {
    if (typeof decision[field] !== 'string' || decision[field].length === 0) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, `${field} is required`);
  }
  const authority = await authoritySnapshot(intelligenceRoot, candidate.loopId);
  if (authority.fingerprint !== candidate.authorityFingerprint) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.STALE_AUTHORITY, `adaptive promotion '${promotionId}' authority changed`);
  const record = {
    schemaVersion: 1,
    decisionId: `adaptive-profile-promotion-decision-${randomUUID()}`,
    promotionId,
    subjectType: 'adaptive-loop',
    loopId: candidate.loopId,
    verdict: decision.verdict,
    ownerRef: decision.ownerRef,
    rationale: decision.rationale,
    decidedAt: decision.decidedAt,
    authorityFingerprint: candidate.authorityFingerprint,
    automaticApplicationPerformed: false,
  };
  await writeFile(recordPaths.decision, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  return record;
}

export async function applyApprovedAdaptiveProfilePromotion({ instanceRoot, intelligenceRoot, promotionId, executorRef, appliedAt = new Date().toISOString() }) {
  const recordPaths = paths(instanceRoot, promotionId);
  const [candidate, decision] = await Promise.all([
    loadJson(recordPaths.candidate, `adaptive promotion candidate '${promotionId}'`),
    loadJson(recordPaths.decision, `adaptive promotion decision '${promotionId}'`),
  ]);
  if (decision.verdict !== 'APPROVE') throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `adaptive promotion '${promotionId}' is not approved`);
  if (typeof executorRef !== 'string' || executorRef.length === 0) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'executorRef is required');
  if (await optionalJson(recordPaths.application, `adaptive promotion application '${promotionId}'`)) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `adaptive promotion '${promotionId}' is already applied`);
  }
  const authority = await authoritySnapshot(intelligenceRoot, candidate.loopId);
  if (authority.fingerprint !== candidate.authorityFingerprint) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.STALE_AUTHORITY, `adaptive promotion '${promotionId}' authority changed`);
  const current = await getEffectiveAdaptiveProfileStatus({ instanceRoot, intelligenceRoot, loopId: candidate.loopId });
  if (current.effectiveStatus !== candidate.fromStatus) throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, 'adaptive profile status changed after candidate creation');
  if (current.latestApplication && appliedAt <= current.latestApplication.appliedAt) {
    throw promotionError(ADAPTIVE_PROFILE_PROMOTION_ERROR_CODES.INVALID, 'appliedAt must be later than the previous adaptive profile application');
  }
  const record = {
    schemaVersion: 1,
    applicationId: `adaptive-profile-promotion-application-${randomUUID()}`,
    promotionId,
    decisionId: decision.decisionId,
    subjectType: 'adaptive-loop',
    subjectId: candidate.loopId,
    loopId: candidate.loopId,
    serviceId: null,
    fromStatus: candidate.fromStatus,
    toStatus: candidate.toStatus,
    transitionType: candidate.transitionType,
    executorRef,
    appliedAt,
    authorityFingerprint: candidate.authorityFingerprint,
    centralStudioRegistryMutated: false,
  };
  await writeFile(recordPaths.application, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  return record;
}

export async function getAdaptiveProfilePromotionLifecycle(instanceRoot, promotionId) {
  const recordPaths = paths(instanceRoot, promotionId);
  const candidate = await loadJson(recordPaths.candidate, `adaptive promotion candidate '${promotionId}'`);
  const decision = await optionalJson(recordPaths.decision, `adaptive promotion decision '${promotionId}'`);
  const application = await optionalJson(recordPaths.application, `adaptive promotion application '${promotionId}'`);
  const status = application ? 'APPLIED' : decision?.verdict === 'APPROVE' ? 'APPROVED' : decision?.verdict === 'REJECT' ? 'REJECTED' : 'PENDING_HUMAN_DECISION';
  return { candidate, decision, application, status };
}
