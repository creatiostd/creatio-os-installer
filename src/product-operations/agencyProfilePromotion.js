import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

import { getCalibrationLifecycle } from './agencyCalibrationLifecycle.js';

export const PROFILE_PROMOTION_STORAGE_DIR = 'records/evaluations/profile-promotions';
export const PROFILE_STATUSES = Object.freeze(['uncalibrated', 'calibrating', 'calibrated']);
export const PROFILE_PROMOTION_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_PROFILE_PROMOTION_INVALID',
  NOT_FOUND: 'CREATIO_OS_PROFILE_PROMOTION_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_PROFILE_PROMOTION_ALREADY_EXISTS',
  INVALID_STATE: 'CREATIO_OS_PROFILE_PROMOTION_INVALID_STATE',
  STALE_AUTHORITY: 'CREATIO_OS_PROFILE_PROMOTION_STALE_AUTHORITY',
  CORRUPT: 'CREATIO_OS_PROFILE_PROMOTION_CORRUPT',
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
    throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'invalid profile promotion path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'profile promotion path escapes its root');
  }
  return target;
}

function paths(instanceRoot, promotionId) {
  requireId(promotionId, 'promotionId');
  const dir = safePath(instanceRoot, PROFILE_PROMOTION_STORAGE_DIR, promotionId);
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
    if (cause?.code === 'ENOENT') throw promotionError(PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND, `${label} not found`);
    if (cause instanceof SyntaxError) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `${label} is corrupt`);
    throw cause;
  }
}

async function loadYamlSource(path, label) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw promotionError(PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND, `${label} not found`);
    throw cause;
  }
  try {
    return { source, value: yaml.load(source) };
  } catch {
    throw promotionError(PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `${label} is corrupt`);
  }
}

async function authoritySnapshot(intelligenceRoot, serviceId) {
  const refs = [
    'registry/agency-evaluation-registry.yaml',
    'registry/agency-benchmark-registry.yaml',
    'registry/agency-golden-task-registry.yaml',
  ];
  const loaded = await Promise.all(refs.map((ref) => loadYamlSource(safePath(intelligenceRoot, ref), ref)));
  const evaluation = loaded[0].value;
  const benchmarks = loaded[1].value;
  const golden = loaded[2].value;
  const profile = evaluation.profiles?.find((item) => item.service_id === serviceId);
  if (!profile) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND, `evaluation profile '${serviceId}' not found`);
  const suite = benchmarks.suites?.find((item) => item.suite_id === profile.benchmark_suite?.suite_ref);
  if (!suite) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `benchmark suite for '${serviceId}' is inconsistent`);
  const tasks = suite.task_refs.map((taskId) => golden.tasks?.find((item) => item.task_id === taskId));
  if (tasks.some((task) => !task)) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.CORRUPT, `Golden Task registration for '${serviceId}' is inconsistent`);
  const hash = createHash('sha256');
  for (const item of loaded) hash.update(item.source);
  return {
    fingerprint: `sha256:${hash.digest('hex')}`,
    refs,
    profile,
    suite,
    tasks,
  };
}

async function optionalJson(path, label) {
  try {
    return await loadJson(path, label);
  } catch (cause) {
    if (cause?.code === PROFILE_PROMOTION_ERROR_CODES.NOT_FOUND) return null;
    throw cause;
  }
}

export async function getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId }) {
  requireId(serviceId, 'serviceId');
  const authority = await authoritySnapshot(intelligenceRoot, serviceId);
  let names = [];
  try {
    names = await readdir(safePath(instanceRoot, PROFILE_PROMOTION_STORAGE_DIR));
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const applications = [];
  for (const name of names.sort()) {
    if (!ID_PATTERN.test(name)) continue;
    const application = await optionalJson(paths(instanceRoot, name).application, `application '${name}'`);
    if (application?.serviceId === serviceId) applications.push(application);
  }
  applications.sort((a, b) => a.appliedAt.localeCompare(b.appliedAt) || a.promotionId.localeCompare(b.promotionId));
  return {
    serviceId,
    declaredStatus: authority.profile.status,
    effectiveStatus: applications.at(-1)?.toStatus || authority.profile.status,
    latestApplication: applications.at(-1) || null,
  };
}

function transitionBlockers({ fromStatus, toStatus, lifecycle, authority, invalidation }) {
  const blockers = [];
  const allowed = (fromStatus === 'uncalibrated' && toStatus === 'calibrating')
    || (fromStatus === 'calibrating' && toStatus === 'calibrated')
    || (fromStatus === 'calibrated' && toStatus === 'calibrating' && invalidation === true);
  if (!allowed) blockers.push(`transition-not-allowed:${fromStatus}->${toStatus}`);
  if (fromStatus === 'uncalibrated' && toStatus === 'calibrating' && !['PENDING_HUMAN_CALIBRATION', 'APPROVED'].includes(lifecycle.status)) {
    blockers.push(`calibration-lifecycle-not-ready:${lifecycle.status}`);
  }
  if (toStatus === 'calibrated') {
    if (lifecycle.status !== 'APPROVED') blockers.push(`calibration-not-approved:${lifecycle.status}`);
    for (const task of authority.tasks.filter(({ status }) => status !== 'calibration-approved')) {
      blockers.push(`golden-task-not-calibration-approved:${task.task_id}`);
    }
  }
  if (invalidation === true && toStatus === 'calibrating' && fromStatus === 'calibrated') {
    // An explicit reason/change reference is validated by the caller.
  }
  return blockers;
}

export async function createProfilePromotionCandidate({
  instanceRoot,
  intelligenceRoot,
  promotionId,
  serviceId,
  calibrationId,
  toStatus,
  rationale,
  invalidation = false,
  changeRefs = [],
  now = () => new Date().toISOString(),
}) {
  requireId(promotionId, 'promotionId');
  requireId(serviceId, 'serviceId');
  requireId(calibrationId, 'calibrationId');
  if (!PROFILE_STATUSES.includes(toStatus)) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'target profile status is invalid');
  if (typeof rationale !== 'string' || rationale.length === 0) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'rationale is required');
  if (!Array.isArray(changeRefs)) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'changeRefs must be an array');
  if (invalidation && changeRefs.length === 0) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'invalidation requires material change references');
  const [authority, current, lifecycle] = await Promise.all([
    authoritySnapshot(intelligenceRoot, serviceId),
    getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId }),
    getCalibrationLifecycle(instanceRoot, calibrationId),
  ]);
  if (lifecycle.draft.serviceId !== serviceId) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, 'calibration service does not match promotion service');
  const blockers = transitionBlockers({ fromStatus: current.effectiveStatus, toStatus, lifecycle, authority, invalidation });
  if (blockers.length > 0) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, 'profile promotion candidate is blocked', blockers);
  const record = {
    schemaVersion: 1,
    promotionId,
    serviceId,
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
    if (cause?.code === 'EEXIST') throw promotionError(PROFILE_PROMOTION_ERROR_CODES.ALREADY_EXISTS, `promotion '${promotionId}' already exists`);
    throw cause;
  }
  return record;
}

export async function recordProfilePromotionDecision({ instanceRoot, intelligenceRoot, promotionId, decision }) {
  const recordPaths = paths(instanceRoot, promotionId);
  const candidate = await loadJson(recordPaths.candidate, `promotion candidate '${promotionId}'`);
  if (await optionalJson(recordPaths.decision, `promotion decision '${promotionId}'`)) {
    throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `promotion '${promotionId}' already has a decision`);
  }
  if (!decision || !['APPROVE', 'REJECT'].includes(decision.verdict)) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'promotion decision verdict is invalid');
  for (const field of ['ownerRef', 'decidedAt', 'rationale']) {
    if (typeof decision[field] !== 'string' || decision[field].length === 0) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, `${field} is required`);
  }
  const authority = await authoritySnapshot(intelligenceRoot, candidate.serviceId);
  if (authority.fingerprint !== candidate.authorityFingerprint) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.STALE_AUTHORITY, `promotion '${promotionId}' authority changed`);
  const record = {
    schemaVersion: 1,
    decisionId: `profile-promotion-decision-${randomUUID()}`,
    promotionId,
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

export async function applyApprovedProfilePromotion({ instanceRoot, intelligenceRoot, promotionId, executorRef, appliedAt = new Date().toISOString() }) {
  const recordPaths = paths(instanceRoot, promotionId);
  const [candidate, decision] = await Promise.all([
    loadJson(recordPaths.candidate, `promotion candidate '${promotionId}'`),
    loadJson(recordPaths.decision, `promotion decision '${promotionId}'`),
  ]);
  if (decision.verdict !== 'APPROVE') throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `promotion '${promotionId}' is not approved`);
  if (typeof executorRef !== 'string' || executorRef.length === 0) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID, 'executorRef is required');
  if (await optionalJson(recordPaths.application, `promotion application '${promotionId}'`)) {
    throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `promotion '${promotionId}' is already applied`);
  }
  const authority = await authoritySnapshot(intelligenceRoot, candidate.serviceId);
  if (authority.fingerprint !== candidate.authorityFingerprint) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.STALE_AUTHORITY, `promotion '${promotionId}' authority changed`);
  const current = await getEffectiveProfileStatus({ instanceRoot, intelligenceRoot, serviceId: candidate.serviceId });
  if (current.effectiveStatus !== candidate.fromStatus) throw promotionError(PROFILE_PROMOTION_ERROR_CODES.INVALID_STATE, `profile status changed after candidate creation`);
  const record = {
    schemaVersion: 1,
    applicationId: `profile-promotion-application-${randomUUID()}`,
    promotionId,
    decisionId: decision.decisionId,
    serviceId: candidate.serviceId,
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

export async function getProfilePromotionLifecycle(instanceRoot, promotionId) {
  const recordPaths = paths(instanceRoot, promotionId);
  const candidate = await loadJson(recordPaths.candidate, `promotion candidate '${promotionId}'`);
  const decision = await optionalJson(recordPaths.decision, `promotion decision '${promotionId}'`);
  const application = await optionalJson(recordPaths.application, `promotion application '${promotionId}'`);
  const status = application ? 'APPLIED' : decision?.verdict === 'APPROVE' ? 'APPROVED' : decision?.verdict === 'REJECT' ? 'REJECTED' : 'PENDING_HUMAN_DECISION';
  return { candidate, decision, application, status };
}
