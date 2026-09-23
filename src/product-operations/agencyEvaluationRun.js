import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

import {
  appendEvaluationResult,
  EVALUATION_RUN_STORAGE_DIR,
  listEvaluationResults,
  loadEvaluationDefinition,
} from './agencyEvaluationHarness.js';

export const EVALUATION_RUN_STATES = Object.freeze([
  'STRUCTURE_VALIDATED',
  'COLLECTING',
  'COMPLETE',
]);

export const EVALUATION_RUN_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_EVALUATION_RUN_INVALID',
  NOT_FOUND: 'CREATIO_OS_EVALUATION_RUN_NOT_FOUND',
  INVALID_STATE: 'CREATIO_OS_EVALUATION_RUN_INVALID_STATE',
  UNEXPECTED_GRADER: 'CREATIO_OS_EVALUATION_RUN_UNEXPECTED_GRADER',
  DUPLICATE_GRADER: 'CREATIO_OS_EVALUATION_RUN_DUPLICATE_GRADER',
  INCOMPLETE: 'CREATIO_OS_EVALUATION_RUN_INCOMPLETE',
  CORRUPT: 'CREATIO_OS_EVALUATION_RUN_CORRUPT',
  AGGREGATION_EXISTS: 'CREATIO_OS_EVALUATION_RUN_AGGREGATION_EXISTS',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;
const VERDICT_PRIORITY = Object.freeze({ PASS: 0, NOT_EVALUATED: 1, REVISE: 2, BLOCK: 3 });

function runError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID, 'invalid evaluation run path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID, 'evaluation run path escapes instance root');
  }
  return target;
}

function runPaths(instanceRoot, runId) {
  requireId(runId, 'runId');
  const runDir = safePath(instanceRoot, EVALUATION_RUN_STORAGE_DIR, runId);
  return {
    runDir,
    manifest: safePath(runDir, 'run.json'),
    aggregation: safePath(runDir, 'aggregation.json'),
  };
}

async function readJson(path, notFoundCode, label) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw runError(notFoundCode, `${label} not found`);
    if (cause instanceof SyntaxError) throw runError(EVALUATION_RUN_ERROR_CODES.CORRUPT, `${label} is corrupt`);
    throw cause;
  }
}

async function replaceJson(path, value) {
  const temporary = join(dirname(path), `.${randomUUID()}.tmp`);
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await rename(temporary, path);
}

export async function getEvaluationRun(instanceRoot, runId) {
  const paths = runPaths(instanceRoot, runId);
  return readJson(paths.manifest, EVALUATION_RUN_ERROR_CODES.NOT_FOUND, `run '${runId}'`);
}

export async function openEvaluationRun({ instanceRoot, intelligenceRoot, runId, now = () => new Date().toISOString() }) {
  const paths = runPaths(instanceRoot, runId);
  const manifest = await getEvaluationRun(instanceRoot, runId);
  if (manifest.status !== 'STRUCTURE_VALIDATED') {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID_STATE, `run '${runId}' cannot open from ${manifest.status}`);
  }
  const definition = await loadEvaluationDefinition(intelligenceRoot, manifest.taskId);
  if (definition.suite.suite_id !== manifest.suiteId || definition.profile.service_id !== manifest.serviceId) {
    throw runError(EVALUATION_RUN_ERROR_CODES.CORRUPT, `run '${runId}' no longer matches its Studio definition`);
  }
  const opened = {
    ...manifest,
    status: 'COLLECTING',
    expectedGraders: definition.profile.graders.map((grader) => ({
      graderId: grader.id,
      graderType: grader.type,
      roleId: grader.role_id,
      status: 'PENDING',
      resultId: null,
    })),
    openedAt: now(),
  };
  await replaceJson(paths.manifest, opened);
  return opened;
}

export async function submitEvaluationResult({ instanceRoot, intelligenceRoot, result, now = () => new Date().toISOString() }) {
  requireId(result?.run_id, 'result.run_id');
  const paths = runPaths(instanceRoot, result.run_id);
  const manifest = await getEvaluationRun(instanceRoot, result.run_id);
  if (manifest.status !== 'COLLECTING') {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID_STATE, `run '${result.run_id}' is not collecting results`);
  }
  if (result.task_id !== manifest.taskId || result.service_id !== manifest.serviceId) {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID, 'result identity does not match run identity');
  }
  const assignment = manifest.expectedGraders?.find(({ graderId }) => graderId === result.grader_id);
  if (!assignment || assignment.graderType !== result.grader_type) {
    throw runError(EVALUATION_RUN_ERROR_CODES.UNEXPECTED_GRADER, `grader '${result.grader_id}' is not assigned to this run`);
  }
  if (assignment.status !== 'PENDING') {
    throw runError(EVALUATION_RUN_ERROR_CODES.DUPLICATE_GRADER, `grader '${result.grader_id}' already submitted a result`);
  }
  const existing = await listEvaluationResults(instanceRoot, result.run_id);
  if (existing.some(({ grader_id }) => grader_id === result.grader_id)) {
    throw runError(EVALUATION_RUN_ERROR_CODES.DUPLICATE_GRADER, `grader '${result.grader_id}' already has a stored result`);
  }
  const definition = await loadEvaluationDefinition(intelligenceRoot, manifest.taskId);
  const resultPath = await appendEvaluationResult(instanceRoot, result, definition);
  const submitted = {
    ...manifest,
    resultCount: manifest.resultCount + 1,
    expectedGraders: manifest.expectedGraders.map((entry) => entry.graderId === result.grader_id
      ? { ...entry, status: 'SUBMITTED', resultId: result.result_id, submittedAt: now() }
      : entry),
  };
  await replaceJson(paths.manifest, submitted);
  return { manifest: submitted, resultPath };
}

function worstVerdict(verdicts) {
  return verdicts.reduce((worst, verdict) => VERDICT_PRIORITY[verdict] > VERDICT_PRIORITY[worst] ? verdict : worst, 'PASS');
}

export async function finalizeEvaluationRun({ instanceRoot, runId, now = () => new Date().toISOString() }) {
  const paths = runPaths(instanceRoot, runId);
  const manifest = await getEvaluationRun(instanceRoot, runId);
  if (manifest.status === 'COMPLETE') {
    return readJson(paths.aggregation, EVALUATION_RUN_ERROR_CODES.CORRUPT, `aggregation for '${runId}'`);
  }
  if (manifest.status !== 'COLLECTING') {
    throw runError(EVALUATION_RUN_ERROR_CODES.INVALID_STATE, `run '${runId}' cannot finalize from ${manifest.status}`);
  }
  const pending = manifest.expectedGraders.filter(({ status }) => status !== 'SUBMITTED');
  if (pending.length > 0) {
    throw runError(EVALUATION_RUN_ERROR_CODES.INCOMPLETE, `run '${runId}' is missing grader results`, pending.map(({ graderId }) => graderId));
  }
  const results = await listEvaluationResults(instanceRoot, runId);
  if (results.length !== manifest.expectedGraders.length) {
    throw runError(EVALUATION_RUN_ERROR_CODES.CORRUPT, `run '${runId}' result count does not match its assignments`);
  }
  const dimensionVerdicts = {};
  const gateVerdicts = {};
  for (const result of results) {
    for (const dimension of result.dimension_results) {
      (dimensionVerdicts[dimension.dimension_id] ||= []).push({ graderId: result.grader_id, verdict: dimension.verdict });
    }
    for (const gate of result.gate_results) {
      (gateVerdicts[gate.gate_id] ||= []).push({ graderId: result.grader_id, verdict: gate.verdict });
    }
  }
  const aggregation = {
    schemaVersion: 1,
    runId,
    taskId: manifest.taskId,
    serviceId: manifest.serviceId,
    suiteId: manifest.suiteId,
    resultRefs: results.map(({ result_id }) => result_id).sort(),
    graderVerdicts: results.map(({ grader_id, grader_type, verdict }) => ({ graderId: grader_id, graderType: grader_type, verdict })),
    dimensionVerdicts,
    gateVerdicts,
    aggregateVerdict: worstVerdict(results.map(({ verdict }) => verdict)),
    blockingFindingRefs: results.flatMap((result) => result.findings
      .filter(({ severity }) => severity === 'blocking' || severity === 'critical')
      .map(({ finding_id }) => `${result.result_id}:${finding_id}`)),
    humanDecisionRefs: [...new Set(results.flatMap(({ human_decision_refs }) => human_decision_refs))].sort(),
    humanAcceptanceGranted: false,
    completedAt: now(),
  };
  try {
    await writeFile(paths.aggregation, `${JSON.stringify(aggregation, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw runError(EVALUATION_RUN_ERROR_CODES.AGGREGATION_EXISTS, `aggregation for '${runId}' already exists`);
    throw cause;
  }
  await replaceJson(paths.manifest, { ...manifest, status: 'COMPLETE', completedAt: aggregation.completedAt });
  return aggregation;
}

