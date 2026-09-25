import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, join, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

export const EVALUATION_RUN_STORAGE_DIR = 'records/evaluations/runs';
export const EVALUATION_RESULT_SCHEMA_VERSION = 1;
export const EVALUATION_VERDICTS = Object.freeze(['PASS', 'REVISE', 'BLOCK', 'NOT_EVALUATED']);
export const EVALUATION_GRADER_TYPES = Object.freeze(['deterministic', 'evidence', 'specialist-critic', 'human']);
export const DRY_RUN_STATUS = 'STRUCTURE_VALIDATED';
export const EVALUATION_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_EVALUATION_INVALID',
  NOT_FOUND: 'CREATIO_OS_EVALUATION_NOT_FOUND',
  IDENTITY_COLLISION: 'CREATIO_OS_EVALUATION_IDENTITY_COLLISION',
  ALREADY_EXISTS: 'CREATIO_OS_EVALUATION_ALREADY_EXISTS',
  PATH_ESCAPE: 'CREATIO_OS_EVALUATION_PATH_ESCAPE',
  CORRUPT_RECORD: 'CREATIO_OS_EVALUATION_CORRUPT_RECORD',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;

function evaluationError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw evaluationError(EVALUATION_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`, { field });
  }
  return value;
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0) {
    throw evaluationError(EVALUATION_ERROR_CODES.INVALID, 'root must be a non-empty path');
  }
  if (parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw evaluationError(EVALUATION_ERROR_CODES.PATH_ESCAPE, 'path components must be relative strings');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw evaluationError(EVALUATION_ERROR_CODES.PATH_ESCAPE, 'evaluation path escapes its root');
  }
  return target;
}

async function loadYaml(path, label) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw evaluationError(EVALUATION_ERROR_CODES.NOT_FOUND, `${label} not found`);
    throw cause;
  }
  try {
    return yaml.load(source);
  } catch {
    throw evaluationError(EVALUATION_ERROR_CODES.CORRUPT_RECORD, `${label} is not valid YAML`);
  }
}

export async function loadEvaluationDefinition(intelligenceRoot, taskId) {
  requireId(taskId, 'taskId');
  const registryRoot = safePath(intelligenceRoot, 'registry');
  const [golden, evaluations, benchmarks, adaptiveGolden, adaptiveEvaluations] = await Promise.all([
    loadYaml(safePath(registryRoot, 'agency-golden-task-registry.yaml'), 'Golden Task registry'),
    loadYaml(safePath(registryRoot, 'agency-evaluation-registry.yaml'), 'evaluation registry'),
    loadYaml(safePath(registryRoot, 'agency-benchmark-registry.yaml'), 'benchmark registry'),
    loadYaml(safePath(registryRoot, 'agency-adaptive-golden-task-registry.yaml'), 'adaptive Golden Task registry'),
    loadYaml(safePath(registryRoot, 'agency-adaptive-evaluation-registry.yaml'), 'adaptive evaluation registry'),
  ]);
  const serviceRegistrations = golden.tasks?.filter((task) => task.task_id === taskId) || [];
  const adaptiveRegistrations = adaptiveGolden.tasks?.filter((task) => task.task_id === taskId) || [];
  if (serviceRegistrations.length + adaptiveRegistrations.length > 1) {
    throw evaluationError(EVALUATION_ERROR_CODES.IDENTITY_COLLISION, `Golden Task identity '${taskId}' is not unique across registries`);
  }
  const taskRegistration = serviceRegistrations[0];
  if (taskRegistration) {
    const profiles = evaluations.profiles?.filter((entry) => entry.service_id === taskRegistration.service_id) || [];
    const profile = profiles[0];
    const suites = benchmarks.suites?.filter((entry) => entry.suite_id === profile?.benchmark_suite?.suite_ref) || [];
    const suite = suites[0];
    if (profiles.length > 1 || suites.length > 1) {
      throw evaluationError(EVALUATION_ERROR_CODES.IDENTITY_COLLISION, `Evaluation identities for '${taskId}' are not unique`);
    }
    if (!profile || !suite || !suite.task_refs.includes(taskId)) {
      throw evaluationError(EVALUATION_ERROR_CODES.CORRUPT_RECORD, `Evaluation definition for '${taskId}' is inconsistent`);
    }
    const task = await loadYaml(safePath(intelligenceRoot, taskRegistration.case_ref), `Golden Task '${taskId}'`);
    if (task.task_id !== taskId || task.service_id !== profile.service_id) {
      throw evaluationError(EVALUATION_ERROR_CODES.CORRUPT_RECORD, `Golden Task '${taskId}' identity does not match its registration`);
    }
    return { taskRegistration, task, profile, suite, profileVersion: `schema-${evaluations.schema_version || 1}`, subjectType: 'service', subjectId: profile.service_id };
  }

  const adaptiveRegistration = adaptiveRegistrations[0];
  if (!adaptiveRegistration) throw evaluationError(EVALUATION_ERROR_CODES.NOT_FOUND, `Golden Task '${taskId}' not found`);
  const profiles = adaptiveEvaluations.profiles?.filter((entry) => entry.loop_id === adaptiveRegistration.loop_id) || [];
  const profile = profiles[0];
  if (profiles.length > 1) {
    throw evaluationError(EVALUATION_ERROR_CODES.IDENTITY_COLLISION, `Adaptive evaluation identity for '${taskId}' is not unique`);
  }
  const embeddedSuite = profile?.benchmark_suite;
  if (!profile || !embeddedSuite?.golden_task_refs?.includes(taskId)) {
    throw evaluationError(EVALUATION_ERROR_CODES.CORRUPT_RECORD, `Adaptive evaluation definition for '${taskId}' is inconsistent`);
  }
  const task = await loadYaml(safePath(intelligenceRoot, adaptiveRegistration.case_ref), `Adaptive Golden Task '${taskId}'`);
  if (task.task_id !== taskId || task.loop_id !== profile.loop_id) {
    throw evaluationError(EVALUATION_ERROR_CODES.CORRUPT_RECORD, `Adaptive Golden Task '${taskId}' identity does not match its registration`);
  }
  const suite = { ...embeddedSuite, task_refs: [...embeddedSuite.golden_task_refs] };
  return { taskRegistration: adaptiveRegistration, task, profile, suite, profileVersion: `schema-${adaptiveEvaluations.schema_version || 1}`, subjectType: 'adaptive-loop', subjectId: profile.loop_id };
}

export function validateEvaluationResult(result, definition) {
  const errors = [];
  if (!result || typeof result !== 'object' || Array.isArray(result)) return { valid: false, errors: ['result must be an object'] };
  for (const field of ['result_id', 'run_id', 'task_id', 'subject_type', 'profile_version', 'grader_id', 'grader_type', 'creator_identity_ref', 'grader_identity_ref', 'started_at', 'completed_at']) {
    if (typeof result[field] !== 'string' || result[field].length === 0) errors.push(`${field} is required`);
  }
  if (!EVALUATION_VERDICTS.includes(result.verdict)) errors.push('verdict is invalid');
  if (!EVALUATION_GRADER_TYPES.includes(result.grader_type)) errors.push('grader_type is invalid');
  for (const field of ['evaluated_artifact_refs', 'dimension_results', 'findings', 'gate_results', 'limitations', 'human_decision_refs']) {
    if (!Array.isArray(result[field])) errors.push(`${field} must be an array`);
  }
  if (Array.isArray(result.evaluated_artifact_refs) && result.evaluated_artifact_refs.length === 0) {
    errors.push('evaluated_artifact_refs must identify at least one artifact');
  }
  if (result.grader_type === 'specialist-critic' && result.creator_identity_ref === result.grader_identity_ref) {
    errors.push('specialist critic identity must differ from creator identity');
  }
  if (result.grader_type === 'human') {
    const attestation = result.human_review_attestation;
    if (!attestation || typeof attestation !== 'object') errors.push('human_review_attestation is required for human grader');
    else {
      if (typeof attestation.reviewer_ref !== 'string' || attestation.reviewer_ref.length === 0) errors.push('human reviewer_ref is required');
      if (typeof attestation.reviewed_at !== 'string' || attestation.reviewed_at.length === 0) errors.push('human reviewed_at is required');
      if (typeof attestation.rationale !== 'string' || attestation.rationale.length === 0) errors.push('human rationale is required');
    }
  } else if (result.human_review_attestation != null) {
    errors.push('non-human grader cannot provide human_review_attestation');
  }
  if (definition) {
    if (result.task_id !== definition.task.task_id) errors.push('task_id does not match definition');
    if (result.subject_type !== definition.subjectType) errors.push('subject_type does not match definition');
    if (result.profile_version !== definition.profileVersion) errors.push('profile_version does not match definition');
    if (definition.subjectType === 'adaptive-loop') {
      if (result.loop_id !== definition.subjectId) errors.push('loop_id does not match definition');
      if (result.service_id != null) errors.push('service_id must be null for adaptive-loop evaluation');
    } else {
      if (result.service_id !== definition.subjectId) errors.push('service_id does not match definition');
      if (result.loop_id != null) errors.push('loop_id must be null for service evaluation');
    }
    const grader = definition.profile.graders.find(({ id }) => id === result.grader_id);
    if (!grader || grader.type !== result.grader_type) errors.push('grader does not match evaluation profile');
    const dimensions = new Set(definition.profile.dimensions.map(({ id }) => id));
    const observedDimensions = new Set();
    for (const item of result.dimension_results || []) {
      if (!dimensions.has(item.dimension_id)) errors.push(`unknown dimension: ${item.dimension_id}`);
      if (observedDimensions.has(item.dimension_id)) errors.push(`duplicate dimension: ${item.dimension_id}`);
      observedDimensions.add(item.dimension_id);
      if (!EVALUATION_VERDICTS.includes(item.verdict)) errors.push(`invalid dimension verdict: ${item.dimension_id}`);
      if (!Array.isArray(item.evidence_refs) || item.evidence_refs.length === 0) errors.push(`dimension evidence is required: ${item.dimension_id}`);
    }
    if (grader) {
      const assignedDimensions = definition.profile.dimensions
        .filter(({ method }) => method === grader.type)
        .map(({ id }) => id);
      for (const dimensionId of assignedDimensions) {
        if (!observedDimensions.has(dimensionId)) errors.push(`assigned dimension is missing: ${dimensionId}`);
      }
      for (const dimensionId of observedDimensions) {
        if (!assignedDimensions.includes(dimensionId)) errors.push(`dimension is not assigned to grader: ${dimensionId}`);
      }
    }
    const gates = new Set(definition.profile.gates.map(({ id }) => id));
    const observedGates = new Set();
    for (const item of result.gate_results || []) {
      if (!gates.has(item.gate_id)) errors.push(`unknown gate: ${item.gate_id}`);
      if (observedGates.has(item.gate_id)) errors.push(`duplicate gate: ${item.gate_id}`);
      observedGates.add(item.gate_id);
      if (!EVALUATION_VERDICTS.includes(item.verdict)) errors.push(`invalid gate verdict: ${item.gate_id}`);
    }
    for (const gateId of gates) {
      if (!observedGates.has(gateId)) errors.push(`gate result is missing: ${gateId}`);
    }
    const verdictPriority = { PASS: 0, NOT_EVALUATED: 1, REVISE: 2, BLOCK: 3 };
    const requiredVerdicts = [...(result.dimension_results || []).map(({ verdict }) => verdict)];
    for (const gateResult of result.gate_results || []) {
      requiredVerdicts.push(gateResult.verdict);
    }
    const requiredVerdict = requiredVerdicts.reduce((worst, verdict) =>
      verdictPriority[verdict] > verdictPriority[worst] ? verdict : worst, 'PASS');
    if (EVALUATION_VERDICTS.includes(result.verdict) && verdictPriority[result.verdict] < verdictPriority[requiredVerdict]) {
      errors.push(`verdict is less severe than observed evaluation evidence: ${requiredVerdict}`);
    }
    for (const decision of result.human_decision_refs || []) {
      if (!definition.profile.human_acceptance.includes(decision)) errors.push(`unknown human decision: ${decision}`);
    }
  }
  for (const finding of result.findings || []) {
    if (typeof finding.finding_id !== 'string' || finding.finding_id.length === 0) errors.push('finding_id is required');
    if (typeof finding.description !== 'string' || finding.description.length === 0) errors.push('finding description is required');
    if (!Array.isArray(finding.evidence_refs) || finding.evidence_refs.length === 0) errors.push(`finding evidence is required: ${finding.finding_id || 'unknown'}`);
    if (typeof finding.revision_guidance !== 'string' || finding.revision_guidance.length === 0) errors.push(`finding revision guidance is required: ${finding.finding_id || 'unknown'}`);
  }
  return { valid: errors.length === 0, errors };
}

export async function appendEvaluationResult(instanceRoot, result, definition) {
  const validation = validateEvaluationResult(result, definition);
  if (!validation.valid) throw evaluationError(EVALUATION_ERROR_CODES.INVALID, 'evaluation result is invalid', validation.errors);
  requireId(result.run_id, 'run_id');
  requireId(result.result_id, 'result_id');
  const resultsDir = safePath(instanceRoot, EVALUATION_RUN_STORAGE_DIR, result.run_id, 'results');
  await mkdir(resultsDir, { recursive: true });
  const path = safePath(resultsDir, `${result.result_id}.json`);
  try {
    await writeFile(path, `${JSON.stringify({ schemaVersion: EVALUATION_RESULT_SCHEMA_VERSION, ...result }, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw evaluationError(EVALUATION_ERROR_CODES.ALREADY_EXISTS, `result '${result.result_id}' already exists`);
    throw cause;
  }
  return path;
}

export async function startEvaluationDryRun({ instanceRoot, intelligenceRoot, taskId, runId, creatorIdentityRef, now = () => new Date().toISOString() }) {
  requireId(runId, 'runId');
  if (typeof creatorIdentityRef !== 'string' || creatorIdentityRef.length === 0) {
    throw evaluationError(EVALUATION_ERROR_CODES.INVALID, 'creatorIdentityRef is required');
  }
  const definition = await loadEvaluationDefinition(intelligenceRoot, taskId);
  const runDir = safePath(instanceRoot, EVALUATION_RUN_STORAGE_DIR, runId);
  await mkdir(runDir, { recursive: true });
  const manifestPath = safePath(runDir, 'run.json');
  const manifest = {
    schemaVersion: 1,
    runId,
    taskId,
    subjectType: definition.subjectType,
    subjectId: definition.subjectId,
    serviceId: definition.subjectType === 'service' ? definition.subjectId : null,
    loopId: definition.subjectType === 'adaptive-loop' ? definition.subjectId : null,
    suiteId: definition.suite.suite_id,
    profileVersion: definition.profileVersion,
    creatorIdentityRef,
    status: DRY_RUN_STATUS,
    professionalEvaluationPerformed: false,
    humanDecisionPerformed: false,
    resultCount: 0,
    createdAt: now(),
  };
  try {
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw evaluationError(EVALUATION_ERROR_CODES.ALREADY_EXISTS, `run '${runId}' already exists`);
    throw cause;
  }
  return { manifest, definition, manifestPath };
}

export async function snapshotEvaluationArtifacts({ instanceRoot, runId, artifactRefs, artifactReader, now = () => new Date().toISOString() }) {
  requireId(runId, 'runId');
  if (!Array.isArray(artifactRefs) || artifactRefs.length === 0
    || !artifactRefs.every((ref) => typeof ref === 'string' && ref.length > 0)
    || new Set(artifactRefs).size !== artifactRefs.length) {
    throw evaluationError(EVALUATION_ERROR_CODES.INVALID, 'artifactRefs must be a non-empty unique string array');
  }
  if (typeof artifactReader !== 'function') throw evaluationError(EVALUATION_ERROR_CODES.INVALID, 'artifactReader is required');
  const runDir = safePath(instanceRoot, EVALUATION_RUN_STORAGE_DIR, runId);
  const snapshotPath = safePath(runDir, 'artifact-snapshot.json');
  try {
    const existing = JSON.parse(await readFile(snapshotPath, 'utf8'));
    if (JSON.stringify(existing.artifacts.map(({ ref }) => ref)) !== JSON.stringify(artifactRefs)) {
      throw evaluationError(EVALUATION_ERROR_CODES.IDENTITY_COLLISION, `artifact snapshot for '${runId}' is already bound to different references`);
    }
    return existing;
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const artifacts = [];
  for (const ref of artifactRefs) {
    const content = await artifactReader(ref);
    if (typeof content !== 'string') throw evaluationError(EVALUATION_ERROR_CODES.INVALID, `artifact '${ref}' did not resolve to text`);
    artifacts.push({ ref, sha256: createHash('sha256').update(content).digest('hex'), content });
  }
  const snapshot = { schemaVersion: 1, runId, artifacts, capturedAt: now() };
  try {
    await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw evaluationError(EVALUATION_ERROR_CODES.ALREADY_EXISTS, `artifact snapshot for '${runId}' already exists`);
    throw cause;
  }
  return snapshot;
}

export async function listEvaluationResults(instanceRoot, runId) {
  requireId(runId, 'runId');
  const resultsDir = safePath(instanceRoot, EVALUATION_RUN_STORAGE_DIR, runId, 'results');
  try {
    await access(resultsDir, fsConstants.R_OK);
  } catch (cause) {
    if (cause?.code === 'ENOENT') return [];
    throw cause;
  }
  const files = (await readdir(resultsDir)).filter((name) => name.endsWith('.json')).sort();
  return Promise.all(files.map(async (name) => {
    try {
      return JSON.parse(await readFile(safePath(resultsDir, name), 'utf8'));
    } catch {
      throw evaluationError(EVALUATION_ERROR_CODES.CORRUPT_RECORD, `evaluation result '${name}' is corrupt`);
    }
  }));
}
