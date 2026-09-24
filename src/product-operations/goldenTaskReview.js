import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

import { loadEvaluationDefinition } from './agencyEvaluationHarness.js';

export const GOLDEN_TASK_REVIEW_STORAGE_DIR = 'records/evaluations/golden-task-reviews';
export const GOLDEN_TASK_REVIEW_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_GOLDEN_TASK_REVIEW_INVALID',
  NOT_FOUND: 'CREATIO_OS_GOLDEN_TASK_REVIEW_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_GOLDEN_TASK_REVIEW_ALREADY_EXISTS',
  INVALID_STATE: 'CREATIO_OS_GOLDEN_TASK_REVIEW_INVALID_STATE',
  STALE_TASK: 'CREATIO_OS_GOLDEN_TASK_REVIEW_STALE_TASK',
  CORRUPT: 'CREATIO_OS_GOLDEN_TASK_REVIEW_CORRUPT',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;

function reviewError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID, 'invalid Golden Task review path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID, 'Golden Task review path escapes its root');
  }
  return target;
}

function reviewPaths(instanceRoot, reviewId) {
  requireId(reviewId, 'reviewId');
  const dir = safePath(instanceRoot, GOLDEN_TASK_REVIEW_STORAGE_DIR, reviewId);
  return { dir, request: safePath(dir, 'request.json'), decision: safePath(dir, 'decision.json') };
}

function fingerprint(source) {
  return `sha256:${createHash('sha256').update(source).digest('hex')}`;
}

async function readJson(path, code, label) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw reviewError(code, `${label} not found`);
    if (cause instanceof SyntaxError) throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.CORRUPT, `${label} is corrupt`);
    throw cause;
  }
}

async function replaceJson(path, value) {
  const temporary = join(dirname(path), `.${randomUUID()}.tmp`);
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await rename(temporary, path);
}

async function loadReviewAuthority(intelligenceRoot, taskId) {
  let definition;
  let subjectType = 'service';
  try {
    definition = await loadEvaluationDefinition(intelligenceRoot, taskId);
    subjectType = definition.subjectType || (definition.task.loop_id ? 'adaptive-loop' : 'service');
  } catch (cause) {
    if (cause?.code !== 'CREATIO_OS_EVALUATION_NOT_FOUND') throw cause;
    const registryRoot = safePath(intelligenceRoot, 'registry');
    const [golden, evaluations] = await Promise.all([
      readFile(safePath(registryRoot, 'agency-adaptive-golden-task-registry.yaml'), 'utf8').then((source) => yaml.load(source)),
      readFile(safePath(registryRoot, 'agency-adaptive-evaluation-registry.yaml'), 'utf8').then((source) => yaml.load(source)),
    ]);
    const taskRegistration = golden.tasks?.find(({ task_id }) => task_id === taskId);
    if (!taskRegistration) throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.NOT_FOUND, `Golden Task '${taskId}' not found`);
    const profile = evaluations.profiles?.find(({ loop_id }) => loop_id === taskRegistration.loop_id);
    const suite = profile?.benchmark_suite;
    if (!profile || !suite?.golden_task_refs?.includes(taskId)) {
      throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.CORRUPT, `Adaptive evaluation definition for '${taskId}' is inconsistent`);
    }
    const task = yaml.load(await readFile(safePath(intelligenceRoot, taskRegistration.case_ref), 'utf8'));
    if (task.task_id !== taskId || task.loop_id !== profile.loop_id) {
      throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.CORRUPT, `Adaptive Golden Task '${taskId}' identity is inconsistent`);
    }
    definition = { taskRegistration, task, profile, suite };
    subjectType = 'adaptive-loop';
  }
  const registry = yaml.load(await readFile(safePath(intelligenceRoot, 'registry', 'agency-golden-task-review-registry.yaml'), 'utf8'));
  const packageRegistration = registry.packages?.find(({ task_id }) => task_id === taskId);
  if (!packageRegistration) throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.NOT_FOUND, `review package for '${taskId}' not found`);
  const taskPath = safePath(intelligenceRoot, definition.taskRegistration.case_ref);
  const taskSource = await readFile(taskPath, 'utf8');
  const packagePath = safePath(intelligenceRoot, packageRegistration.package_ref);
  await readFile(packagePath, 'utf8');
  return { definition, registry, packageRegistration, subjectType, taskSource, taskFingerprint: fingerprint(taskSource) };
}

export async function getGoldenTaskReview(instanceRoot, reviewId) {
  return readJson(reviewPaths(instanceRoot, reviewId).request, GOLDEN_TASK_REVIEW_ERROR_CODES.NOT_FOUND, `review '${reviewId}'`);
}

export async function createGoldenTaskReviewRequest({ instanceRoot, intelligenceRoot, taskId, reviewId, now = () => new Date().toISOString() }) {
  const paths = reviewPaths(instanceRoot, reviewId);
  const authority = await loadReviewAuthority(intelligenceRoot, taskId);
  const request = {
    schemaVersion: 1,
    reviewId,
    taskId,
    subjectType: authority.subjectType,
    serviceId: authority.definition.task.service_id || null,
    loopId: authority.definition.task.loop_id || null,
    taskFingerprint: authority.taskFingerprint,
    taskStatusAtRequest: authority.definition.task.status,
    packageRef: authority.packageRegistration.package_ref,
    criteriaSnapshot: [...authority.registry.criteria],
    criterionVerdicts: [...authority.registry.criterion_verdicts],
    reviewVerdicts: [...authority.registry.review_verdicts],
    status: 'PENDING',
    decisionRef: null,
    createdAt: now(),
  };
  await mkdir(paths.dir, { recursive: true });
  try {
    await writeFile(paths.request, `${JSON.stringify(request, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.ALREADY_EXISTS, `review '${reviewId}' already exists`);
    throw cause;
  }
  return request;
}

function validateDecision(request, decision) {
  const errors = [];
  if (!decision || typeof decision !== 'object') return ['decision must be an object'];
  if (!request.reviewVerdicts.includes(decision.verdict)) errors.push('review verdict is invalid');
  for (const field of ['reviewerRef', 'decidedAt', 'rationale']) {
    if (typeof decision[field] !== 'string' || decision[field].length === 0) errors.push(`${field} is required`);
  }
  if (!Array.isArray(decision.criteria)) errors.push('criteria must be an array');
  else {
    const byId = new Map();
    for (const item of decision.criteria) {
      if (byId.has(item.id)) errors.push(`duplicate criterion: ${item.id}`);
      byId.set(item.id, item);
      if (!request.criteriaSnapshot.includes(item.id)) errors.push(`unknown criterion: ${item.id}`);
      if (!request.criterionVerdicts.includes(item.verdict)) errors.push(`invalid criterion verdict: ${item.id}`);
      if (typeof item.rationale !== 'string' || item.rationale.length === 0) errors.push(`criterion rationale is required: ${item.id}`);
    }
    for (const criterion of request.criteriaSnapshot) if (!byId.has(criterion)) errors.push(`missing criterion: ${criterion}`);
    const verdicts = [...byId.values()].map(({ verdict }) => verdict);
    if (decision.verdict === 'APPROVE' && verdicts.some((verdict) => verdict !== 'PASS')) errors.push('APPROVE requires every criterion to PASS');
    if (decision.verdict === 'REVISE' && verdicts.every((verdict) => verdict === 'PASS')) errors.push('REVISE requires at least one non-PASS criterion');
  }
  return errors;
}

export async function recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot, reviewId, decision }) {
  const paths = reviewPaths(instanceRoot, reviewId);
  const request = await getGoldenTaskReview(instanceRoot, reviewId);
  if (request.status !== 'PENDING') {
    throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID_STATE, `review '${reviewId}' is already ${request.status}`);
  }
  const authority = await loadReviewAuthority(intelligenceRoot, request.taskId);
  if (authority.taskFingerprint !== request.taskFingerprint) {
    throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.STALE_TASK, `Golden Task '${request.taskId}' changed after review request creation`);
  }
  const errors = validateDecision(request, decision);
  if (errors.length > 0) throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID, 'Golden Task review decision is invalid', errors);
  const record = {
    schemaVersion: 1,
    reviewId,
    taskId: request.taskId,
    subjectType: request.subjectType,
    serviceId: request.serviceId,
    loopId: request.loopId,
    taskFingerprint: request.taskFingerprint,
    reviewerRef: decision.reviewerRef,
    verdict: decision.verdict,
    criteria: decision.criteria,
    rationale: decision.rationale,
    decidedAt: decision.decidedAt,
    promotionCandidate: decision.verdict === 'APPROVE',
    automaticPromotionPerformed: false,
  };
  try {
    await writeFile(paths.decision, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw reviewError(GOLDEN_TASK_REVIEW_ERROR_CODES.ALREADY_EXISTS, `decision for review '${reviewId}' already exists`);
    throw cause;
  }
  const status = { APPROVE: 'APPROVED', REVISE: 'REVISION_REQUIRED', BLOCK: 'BLOCKED' }[decision.verdict];
  await replaceJson(paths.request, {
    ...request,
    status,
    decisionRef: `${GOLDEN_TASK_REVIEW_STORAGE_DIR}/${reviewId}/decision.json`,
    completedAt: decision.decidedAt,
  });
  return record;
}
