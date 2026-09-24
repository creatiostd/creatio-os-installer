import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import yaml from 'js-yaml';

export const ADAPTIVE_BINDING_STORAGE_DIR = 'records/agency/adaptive-bindings';
export const ADAPTIVE_BINDING_KINDS = Object.freeze(['research', 'measure', 'destination', 'ledger', 'manual-capture']);
export const ADAPTIVE_BINDING_MODES = Object.freeze(['connector', 'filesystem', 'manual']);
export const ADAPTIVE_BINDING_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_ADAPTIVE_BINDING_INVALID',
  NOT_FOUND: 'CREATIO_OS_ADAPTIVE_BINDING_NOT_FOUND',
  ALREADY_EXISTS: 'CREATIO_OS_ADAPTIVE_BINDING_ALREADY_EXISTS',
  REVOKED: 'CREATIO_OS_ADAPTIVE_BINDING_REVOKED',
  CORRUPT: 'CREATIO_OS_ADAPTIVE_BINDING_CORRUPT',
});

const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,126}[a-z0-9])?$/;
const REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const SCOPE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const SENSITIVE_KEY = /(secret|password|passwd|token|api[_-]?key|credential|private[_-]?key|access[_-]?key)/i;
const ALLOWED_CREATE_KEYS = new Set([
  'instanceRoot', 'intelligenceRoot', 'bindingId', 'loopId', 'requirementRefs',
  'bindingKind', 'mode', 'toolRef', 'adapterRef', 'connectorRef', 'scope',
  'destinationRef', 'createdBy', 'now',
]);
const REQUIREMENT_BINDING_COMPATIBILITY = Object.freeze({
  'research-tool-binding-or-manual-capture-path': Object.freeze([
    Object.freeze({ bindingKind: 'research', mode: 'connector' }),
    Object.freeze({ bindingKind: 'manual-capture', mode: 'manual' }),
  ]),
  'measure-tool-binding': Object.freeze([
    Object.freeze({ bindingKind: 'measure', mode: 'connector' }),
  ]),
  'publication-ledger': Object.freeze([
    Object.freeze({ bindingKind: 'ledger', mode: 'filesystem' }),
  ]),
  'client-instance-write-destination': Object.freeze([
    Object.freeze({ bindingKind: 'destination', mode: 'filesystem' }),
  ]),
});

function bindingError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function requireId(value, field) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, `${field} must be a safe kebab-case identity`);
  }
}

function safePath(root, ...parts) {
  if (typeof root !== 'string' || root.length === 0 || parts.some((part) => typeof part !== 'string' || isAbsolute(part))) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'invalid adaptive binding path');
  }
  const resolvedRoot = resolve(root);
  const target = resolve(resolvedRoot, ...parts);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : `${resolvedRoot}${sep}`;
  if (target !== resolvedRoot && !target.startsWith(prefix)) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'adaptive binding path escapes its root');
  }
  return target;
}

function paths(instanceRoot, bindingId) {
  requireId(bindingId, 'bindingId');
  const dir = safePath(instanceRoot, ADAPTIVE_BINDING_STORAGE_DIR, bindingId);
  return {
    dir,
    binding: safePath(dir, 'binding.json'),
    verifications: safePath(dir, 'verifications'),
    revocation: safePath(dir, 'revocation.json'),
  };
}

async function loadJson(path, label) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (cause) {
    if (cause?.code === 'ENOENT') throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.NOT_FOUND, `${label} not found`);
    if (cause instanceof SyntaxError) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.CORRUPT, `${label} is corrupt`);
    throw cause;
  }
}

async function optionalJson(path, label) {
  try {
    return await loadJson(path, label);
  } catch (cause) {
    if (cause?.code === ADAPTIVE_BINDING_ERROR_CODES.NOT_FOUND) return null;
    throw cause;
  }
}

async function loadLoop(intelligenceRoot, loopId) {
  const path = safePath(intelligenceRoot, 'registry/agency-adaptive-intelligence-registry.yaml');
  const registry = yaml.load(await readFile(path, 'utf8'));
  const loop = registry.loops?.find(({ loop_id }) => loop_id === loopId);
  if (!loop) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.NOT_FOUND, `adaptive loop '${loopId}' not found`);
  return loop;
}

function requireOpaqueRef(value, field, { optional = false } = {}) {
  if (optional && (value === null || value === undefined)) return;
  if (typeof value !== 'string' || !REF_PATTERN.test(value)) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, `${field} must be an opaque URI reference`);
  }
}

function validateNoSensitiveInput(input) {
  for (const key of Object.keys(input)) {
    if (!ALLOWED_CREATE_KEYS.has(key)) {
      const reason = SENSITIVE_KEY.test(key) ? 'credential material is forbidden' : `unsupported field '${key}'`;
      throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, reason);
    }
  }
}

export async function createAdaptiveBinding(input = {}) {
  validateNoSensitiveInput(input);
  const {
    instanceRoot, intelligenceRoot, bindingId, loopId, requirementRefs,
    bindingKind, mode, toolRef = null, adapterRef = null, connectorRef = null,
    scope = [], destinationRef = null, createdBy, now = () => new Date().toISOString(),
  } = input;
  requireId(bindingId, 'bindingId');
  requireId(loopId, 'loopId');
  if (!ADAPTIVE_BINDING_KINDS.includes(bindingKind)) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'bindingKind is invalid');
  if (!ADAPTIVE_BINDING_MODES.includes(mode)) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'mode is invalid');
  if (!Array.isArray(requirementRefs) || requirementRefs.length === 0 || new Set(requirementRefs).size !== requirementRefs.length) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'requirementRefs must be a non-empty unique array');
  }
  if (!Array.isArray(scope) || scope.some((item) => typeof item !== 'string' || !SCOPE_PATTERN.test(item))) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'scope must contain safe kebab-case identities');
  }
  if (typeof createdBy !== 'string' || createdBy.length === 0) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'createdBy is required');
  requireOpaqueRef(toolRef, 'toolRef', { optional: true });
  requireOpaqueRef(adapterRef, 'adapterRef', { optional: true });
  requireOpaqueRef(connectorRef, 'connectorRef', { optional: true });
  requireOpaqueRef(destinationRef, 'destinationRef', { optional: true });
  if (mode === 'connector' && (!toolRef || !adapterRef || !connectorRef)) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'connector mode requires toolRef, adapterRef, and connectorRef');
  }
  if (['filesystem', 'manual'].includes(mode) && !destinationRef) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, `${mode} mode requires destinationRef`);
  }
  const loop = await loadLoop(intelligenceRoot, loopId);
  const unknownRequirements = requirementRefs.filter((requirement) => !loop.binding_requirements.includes(requirement));
  if (unknownRequirements.length > 0) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'binding references unknown loop requirements', unknownRequirements);
  }
  const incompatibleRequirements = requirementRefs.filter((requirement) =>
    !(REQUIREMENT_BINDING_COMPATIBILITY[requirement] || []).some((allowed) =>
      allowed.bindingKind === bindingKind && allowed.mode === mode));
  if (incompatibleRequirements.length > 0) {
    throw bindingError(
      ADAPTIVE_BINDING_ERROR_CODES.INVALID,
      'binding kind and mode cannot satisfy one or more requirements',
      incompatibleRequirements,
    );
  }
  const record = {
    schemaVersion: 1,
    bindingId,
    loopId,
    requirementRefs,
    bindingKind,
    mode,
    toolRef,
    adapterRef,
    connectorRef,
    scope,
    destinationRef,
    credentialMaterialStored: false,
    createdBy,
    createdAt: now(),
  };
  const recordPaths = paths(instanceRoot, bindingId);
  await mkdir(recordPaths.dir, { recursive: true });
  try {
    await writeFile(recordPaths.binding, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.ALREADY_EXISTS, `binding '${bindingId}' already exists`);
    throw cause;
  }
  return record;
}

export async function verifyAdaptiveBinding({ instanceRoot, bindingId, verdict, checkedBy, evidenceRef, checkedAt = new Date().toISOString() }) {
  const recordPaths = paths(instanceRoot, bindingId);
  await loadJson(recordPaths.binding, `binding '${bindingId}'`);
  if (await optionalJson(recordPaths.revocation, `revocation '${bindingId}'`)) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.REVOKED, `binding '${bindingId}' is revoked`);
  }
  if (!['AVAILABLE', 'UNAVAILABLE'].includes(verdict)) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'verification verdict is invalid');
  if (typeof checkedBy !== 'string' || checkedBy.length === 0) throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'checkedBy is required');
  requireOpaqueRef(evidenceRef, 'evidenceRef');
  const record = {
    schemaVersion: 1,
    verificationId: `adaptive-binding-verification-${randomUUID()}`,
    bindingId,
    verdict,
    checkedBy,
    evidenceRef,
    checkedAt,
    credentialMaterialStored: false,
  };
  await mkdir(recordPaths.verifications, { recursive: true });
  await writeFile(safePath(recordPaths.verifications, `${record.verificationId}.json`), `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  return record;
}

export async function revokeAdaptiveBinding({ instanceRoot, bindingId, revokedBy, reason, revokedAt = new Date().toISOString() }) {
  const recordPaths = paths(instanceRoot, bindingId);
  await loadJson(recordPaths.binding, `binding '${bindingId}'`);
  if (typeof revokedBy !== 'string' || revokedBy.length === 0 || typeof reason !== 'string' || reason.length === 0) {
    throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.INVALID, 'revokedBy and reason are required');
  }
  const record = { schemaVersion: 1, bindingId, revokedBy, reason, revokedAt };
  try {
    await writeFile(recordPaths.revocation, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  } catch (cause) {
    if (cause?.code === 'EEXIST') throw bindingError(ADAPTIVE_BINDING_ERROR_CODES.ALREADY_EXISTS, `binding '${bindingId}' is already revoked`);
    throw cause;
  }
  return record;
}

export async function getAdaptiveBindingLifecycle(instanceRoot, bindingId) {
  const recordPaths = paths(instanceRoot, bindingId);
  const binding = await loadJson(recordPaths.binding, `binding '${bindingId}'`);
  const revocation = await optionalJson(recordPaths.revocation, `revocation '${bindingId}'`);
  let verificationNames = [];
  try {
    verificationNames = await readdir(recordPaths.verifications);
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const verifications = [];
  for (const name of verificationNames.filter((item) => item.endsWith('.json')).sort()) {
    verifications.push(await loadJson(safePath(recordPaths.verifications, name), `verification '${name}'`));
  }
  verifications.sort((a, b) => a.checkedAt.localeCompare(b.checkedAt) || a.verificationId.localeCompare(b.verificationId));
  const latestVerification = verifications.at(-1) || null;
  const status = revocation ? 'REVOKED' : latestVerification?.verdict === 'AVAILABLE' ? 'AVAILABLE' : latestVerification ? 'UNAVAILABLE' : 'UNVERIFIED';
  return { binding, verifications, latestVerification, revocation, status };
}

export async function getAdaptiveLoopBindingStatus({ instanceRoot, intelligenceRoot, loopId }) {
  requireId(loopId, 'loopId');
  const loop = await loadLoop(intelligenceRoot, loopId);
  const root = safePath(instanceRoot, ADAPTIVE_BINDING_STORAGE_DIR);
  let names = [];
  try {
    names = await readdir(root, { withFileTypes: true });
  } catch (cause) {
    if (cause?.code !== 'ENOENT') throw cause;
  }
  const lifecycles = [];
  for (const entry of names.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!ID_PATTERN.test(entry.name)) continue;
    const lifecycle = await getAdaptiveBindingLifecycle(instanceRoot, entry.name);
    if (lifecycle.binding.loopId === loopId) lifecycles.push(lifecycle);
  }
  const satisfied = new Set();
  for (const lifecycle of lifecycles.filter(({ status }) => status === 'AVAILABLE')) {
    lifecycle.binding.requirementRefs.forEach((requirement) => satisfied.add(requirement));
  }
  const unsatisfiedRequirements = loop.binding_requirements.filter((requirement) => !satisfied.has(requirement));
  return {
    loopId,
    status: unsatisfiedRequirements.length === 0 ? 'BOUND' : 'UNBOUND',
    bound: unsatisfiedRequirements.length === 0,
    requiredRequirements: loop.binding_requirements,
    satisfiedRequirements: loop.binding_requirements.filter((requirement) => satisfied.has(requirement)),
    unsatisfiedRequirements,
    bindings: lifecycles.map(({ binding, status, latestVerification, revocation }) => ({
      bindingId: binding.bindingId,
      requirementRefs: binding.requirementRefs,
      status,
      latestVerificationId: latestVerification?.verificationId || null,
      revokedAt: revocation?.revokedAt || null,
    })),
  };
}
