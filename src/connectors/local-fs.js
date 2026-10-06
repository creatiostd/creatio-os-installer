// Phase 10 — minimum real connector chain / local-fs declaration
// ---------------------------------------------------------------------------
// This module adapts the existing concrete read-only adapter to the Phase 7
// connector contracts. It does not resolve credentials or execute filesystem
// operations at this stage.

import {
  lstat,
  mkdir,
  readFile as fsReadFile,
  realpath,
  writeFile as fsWriteFile,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, join, resolve, sep } from 'node:path';

import {
  ERROR_CODES as LOCAL_FS_ADAPTER_ERROR_CODES,
  listDir as adapterListDir,
  readFile as adapterReadFile,
  stat as adapterStat,
} from '../../adapters/local-fs/local-fs.js';
import {
  CONNECTOR_OUTPUT_TRUST,
  serializePublicConnectorRecord,
  validateConnectorError,
  validateConnectorRequest,
  validateConnectorResult,
} from '../../platform-core/public/contracts/connector.contract.js';
import { admitAndExecute } from '../execution-control/admission/admission-composer.js';
import { listAutonomyAuditRecordsForJob } from '../governed-autonomy/autonomy-audit-store.js';
import { createCredentialReferenceBoundary } from './credential-reference-boundary.js';

export const LOCAL_FS_CONNECTOR_ID = 'local-fs';
export const LOCAL_FS_CONNECTOR_VERSION = '0.1.0';
export const LOCAL_FS_CAPABILITIES = Object.freeze(['fs.read', 'fs.stat', 'fs.list']);
export const LOCAL_FS_PILOT_ENVIRONMENT = 'pilot';

export const LOCAL_FS_BINDING_ERROR_CODES = Object.freeze({
  BINDING_INVALID: 'CREATIO_LOCAL_FS_BINDING_INVALID',
  CONNECTOR_NOT_REGISTERED: 'CREATIO_LOCAL_FS_CONNECTOR_NOT_REGISTERED',
  CONNECTOR_MISMATCH: 'CREATIO_LOCAL_FS_CONNECTOR_MISMATCH',
  SCOPE_MISMATCH: 'CREATIO_LOCAL_FS_BINDING_SCOPE_MISMATCH',
  VERSION_MISMATCH: 'CREATIO_LOCAL_FS_BINDING_VERSION_MISMATCH',
  CAPABILITY_MISMATCH: 'CREATIO_LOCAL_FS_BINDING_CAPABILITY_MISMATCH',
});

export const LOCAL_FS_CREDENTIAL_ERROR_CODES = Object.freeze({
  NOT_FOUND: 'CREATIO_LOCAL_FS_CREDENTIAL_NOT_FOUND',
  REVOKED: 'CREATIO_LOCAL_FS_CREDENTIAL_REVOKED',
  SCOPE_MISMATCH: 'CREATIO_LOCAL_FS_CREDENTIAL_SCOPE_MISMATCH',
  CAPABILITY_MISMATCH: 'CREATIO_LOCAL_FS_CREDENTIAL_CAPABILITY_MISMATCH',
});

export const LOCAL_FS_HEALTH_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_LOCAL_FS_HEALTH_INVALID',
  UNVERIFIED: 'CREATIO_LOCAL_FS_HEALTH_UNVERIFIED',
  SCOPE_MISMATCH: 'CREATIO_LOCAL_FS_HEALTH_SCOPE_MISMATCH',
  ROOT_REF_MISMATCH: 'CREATIO_LOCAL_FS_HEALTH_ROOT_REF_MISMATCH',
  VERSION_MISMATCH: 'CREATIO_LOCAL_FS_HEALTH_VERSION_MISMATCH',
  CAPABILITY_MISMATCH: 'CREATIO_LOCAL_FS_HEALTH_CAPABILITY_MISMATCH',
  STALE: 'CREATIO_LOCAL_FS_HEALTH_STALE',
  UNAVAILABLE: 'CREATIO_LOCAL_FS_HEALTH_UNAVAILABLE',
});

export const LOCAL_FS_PATH_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_LOCAL_FS_PATH_INVALID',
  ROOT_ESCAPE: 'CREATIO_LOCAL_FS_PATH_ROOT_ESCAPE',
  UNAVAILABLE: 'CREATIO_LOCAL_FS_PATH_UNAVAILABLE',
});

export const LOCAL_FS_EVIDENCE_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_LOCAL_FS_EVIDENCE_INVALID',
  ALREADY_EXISTS: 'CREATIO_LOCAL_FS_EVIDENCE_ALREADY_EXISTS',
  NOT_FOUND: 'CREATIO_LOCAL_FS_EVIDENCE_NOT_FOUND',
});

export const LOCAL_FS_GOVERNED_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_LOCAL_FS_GOVERNED_INVALID',
  CLIENT_MISMATCH: 'CREATIO_LOCAL_FS_GOVERNED_CLIENT_MISMATCH',
  RUNTIME_BLOCKED: 'CREATIO_LOCAL_FS_GOVERNED_RUNTIME_BLOCKED',
  AUDIT_CORRELATION_MISSING: 'CREATIO_LOCAL_FS_GOVERNED_AUDIT_CORRELATION_MISSING',
  AUDIT_CORRELATION_MISMATCH: 'CREATIO_LOCAL_FS_GOVERNED_AUDIT_CORRELATION_MISMATCH',
  DIRECT_EXECUTION_BLOCKED: 'CREATIO_LOCAL_FS_GOVERNED_DIRECT_EXECUTION_BLOCKED',
});

const LOCAL_FS_HEALTH_FIELDS = Object.freeze(new Set([
  'client_id',
  'connector_id',
  'connector_version',
  'environment',
  'root_ref',
  'capability_id',
  'state',
  'observed_at',
  'evidence_ref',
]));

const LOCAL_FS_HEALTH_STATES = Object.freeze(new Set(['available', 'degraded', 'unavailable']));
const OPAQUE_REF_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const SHA256_SEMANTIC_PATTERN = /^sha256-[a-f0-9]{64}$/;
const LOCAL_FS_ADAPTER_ERROR_CODE_SET = Object.freeze(new Set(Object.values(LOCAL_FS_ADAPTER_ERROR_CODES)));
const LOCAL_FS_EVIDENCE_KIND = 'local-fs-execution-evidence';
const LOCAL_FS_EVIDENCE_SCHEMA_VERSION = 1;
const LOCAL_FS_GOVERNED_EVIDENCE_PATH = Object.freeze(['records', 'evidence', 'connectors', LOCAL_FS_CONNECTOR_ID]);
const LOCAL_FS_IN_FLIGHT_EXECUTIONS = new Map();
const LOCAL_FS_INVOCATION_PROVENANCE_FIELDS = Object.freeze(new Set([
  'request_id',
  'request_fingerprint',
  'requested_path_fingerprint',
  'request_evidence_ref',
  'binding_id',
  'binding_fingerprint',
  'connector_id',
  'connector_version',
  'credential_ref_fingerprint',
  'health_evidence_ref',
  'result_evidence_ref',
  'invocation_ref',
  'result_fingerprint',
  'chain_fingerprint',
]));

const DECLARATION_PROVENANCE = Object.freeze({
  observed_at: '2026-09-29T00:00:00.000Z',
  observer_ref: 'architecture://phase-10/local-fs',
  evidence_ref: 'evidence://phase-10/local-fs-manifest',
  correlation_ref: 'correlation://phase-10/local-fs-registry',
});

function capability(capabilityId) {
  const refName = capabilityId.replace('.', '-');
  return Object.freeze({
    capability_id: capabilityId,
    side_effect_class: 'read-only',
    input_contract_ref: `contract://local-fs/${refName}-input`,
    output_contract_ref: `contract://local-fs/${refName}-output`,
    authorization_required: false,
  });
}

function bindingError(code, message) {
  const error = new Error(message);
  error.name = 'LocalFsBindingError';
  error.code = code;
  return error;
}

function credentialError(code, message) {
  const error = new Error(message);
  error.name = 'LocalFsCredentialError';
  error.code = code;
  return error;
}

function healthError(code, message) {
  const error = new Error(message);
  error.name = 'LocalFsHealthError';
  error.code = code;
  return error;
}

function pathError(code, message) {
  const error = new Error(message);
  error.name = 'LocalFsPathError';
  error.code = code;
  return error;
}

function evidenceError(code, message) {
  const error = new Error(message);
  error.name = 'LocalFsEvidenceError';
  error.code = code;
  return error;
}

function governedError(code, message) {
  const error = new Error(message);
  error.name = 'LocalFsGovernedExecutionError';
  error.code = code;
  return error;
}

function immutableCopy(value) {
  const copy = structuredClone(value);
  const freeze = (candidate) => {
    if (candidate && typeof candidate === 'object' && !Object.isFrozen(candidate)) {
      Object.freeze(candidate);
      for (const nested of Object.values(candidate)) freeze(nested);
    }
    return candidate;
  };
  return freeze(copy);
}

function hasExactCapabilities(capabilityIds) {
  return Array.isArray(capabilityIds)
    && capabilityIds.length === LOCAL_FS_CAPABILITIES.length
    && new Set(capabilityIds).size === LOCAL_FS_CAPABILITIES.length
    && LOCAL_FS_CAPABILITIES.every((capabilityId) => capabilityIds.includes(capabilityId));
}

function isOpaqueRef(value) {
  return typeof value === 'string'
    && OPAQUE_REF_PATTERN.test(value)
    && !value.toLowerCase().startsWith('file://');
}

function assertRequestId(requestId) {
  if (typeof requestId !== 'string' || !SAFE_REQUEST_ID_PATTERN.test(requestId)) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: request_id must be a safe semantic identifier',
    );
  }
}

function evidenceRefFor(requestId) {
  assertRequestId(requestId);
  return `evidence://local-fs/execution/${requestId}`;
}

function outputRefFor(requestId) {
  assertRequestId(requestId);
  return `output://local-fs/execution/${requestId}`;
}

function detailRefFor(requestId) {
  assertRequestId(requestId);
  return `detail://local-fs/execution/${requestId}`;
}

function semanticFingerprint(value) {
  return `sha256-${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
}

function inFlightExecutionKey(evidenceRoot, requestId) {
  return `${resolve(evidenceRoot)}\u0000${requestId}`;
}

function assertGovernedEvidenceScopeSegment(value, field) {
  if (typeof value !== 'string' || !SAFE_REQUEST_ID_PATTERN.test(value)) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
      `executeGovernedLocalFsRead requires a safe ${field} for canonical evidence storage`,
    );
  }
  return value;
}

async function ensureGovernedEvidenceRoot({ instanceRoot, clientId, workId }) {
  const safeClientId = assertGovernedEvidenceScopeSegment(clientId, 'client_id');
  const safeWorkId = assertGovernedEvidenceScopeSegment(workId, 'work_id');
  let canonicalInstanceRoot;
  try {
    canonicalInstanceRoot = await realpath(resolve(instanceRoot));
  } catch {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
      'executeGovernedLocalFsRead requires an available canonical instance root',
    );
  }

  let current = canonicalInstanceRoot;
  for (const segment of [...LOCAL_FS_GOVERNED_EVIDENCE_PATH, safeClientId, safeWorkId]) {
    current = join(current, segment);
    let state;
    try {
      state = await lstat(current);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      try {
        await mkdir(current);
      } catch (mkdirError) {
        if (mkdirError?.code !== 'EEXIST') throw mkdirError;
      }
      state = await lstat(current);
    }
    if (!state.isDirectory() || state.isSymbolicLink()) {
      throw governedError(
        LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
        'executeGovernedLocalFsRead canonical evidence path contains a non-directory or symlink',
      );
    }
    const canonicalCurrent = await realpath(current);
    if (!isContainedPath(canonicalInstanceRoot, canonicalCurrent)) {
      throw governedError(
        LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
        'executeGovernedLocalFsRead canonical evidence path escapes the instance root',
      );
    }
  }
  return current;
}

function invocationIdentityFingerprint({ request, requestedPath, binding, credentialRef, health }) {
  return semanticFingerprint({
    request,
    requested_path: requestedPath,
    binding,
    credential_ref_fingerprint: semanticFingerprint(credentialRef),
    health_evidence_ref: health.evidence_ref,
    connector_id: LOCAL_FS_CONNECTOR_ID,
    connector_version: LOCAL_FS_CONNECTOR_VERSION,
  });
}

function evidencePath(evidenceRoot, requestId) {
  if (typeof evidenceRoot !== 'string' || evidenceRoot.length === 0) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: evidence_root is required',
    );
  }
  assertRequestId(requestId);
  return join(evidenceRoot, `${requestId}.json`);
}

function executionProvenance(request, observedAt) {
  return Object.freeze({
    observed_at: observedAt,
    observer_ref: 'connector://local-fs/read-only-execution',
    evidence_ref: evidenceRefFor(request.request_id),
    correlation_ref: request.provenance.correlation_ref,
    connector_id: LOCAL_FS_CONNECTOR_ID,
    connector_version: LOCAL_FS_CONNECTOR_VERSION,
    binding_id: request.binding_id,
    invocation_ref: `invocation://local-fs/${request.request_id}`,
  });
}

function validateExecutionRecord(record) {
  const recordType = Object.hasOwn(record, 'status') ? 'result' : 'error';
  const validation = recordType === 'result'
    ? validateConnectorResult(record)
    : validateConnectorError(record);
  if (!validation.ok) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      `LocalFsExecutionEvidence: invalid normalized ${recordType} record`,
    );
  }
  if (record.provenance.evidence_ref !== evidenceRefFor(record.request_id)) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: record evidence reference does not match request identity',
    );
  }
  return recordType;
}

function invocationProvenanceEvidence({
  request,
  requestedPath,
  binding,
  credentialRef,
  health,
  safeRecord,
  output,
}) {
  const provenance = {
    request_id: request.request_id,
    request_fingerprint: semanticFingerprint(request),
    requested_path_fingerprint: semanticFingerprint(requestedPath),
    request_evidence_ref: request.provenance.evidence_ref,
    binding_id: binding.binding_id,
    binding_fingerprint: semanticFingerprint(binding),
    connector_id: LOCAL_FS_CONNECTOR_ID,
    connector_version: LOCAL_FS_CONNECTOR_VERSION,
    credential_ref_fingerprint: semanticFingerprint(credentialRef),
    health_evidence_ref: health.evidence_ref,
    result_evidence_ref: safeRecord.provenance.evidence_ref,
    invocation_ref: safeRecord.provenance.invocation_ref,
    result_fingerprint: semanticFingerprint({ record: safeRecord, output }),
  };
  return Object.freeze({
    ...provenance,
    chain_fingerprint: semanticFingerprint(provenance),
  });
}

function assertInvocationProvenance(envelope, requestId) {
  const invocation = envelope.invocation_provenance;
  if (!invocation || typeof invocation !== 'object' || Array.isArray(invocation)) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: invocation provenance is missing or malformed',
    );
  }
  const fields = Object.keys(invocation);
  if (
    fields.length !== LOCAL_FS_INVOCATION_PROVENANCE_FIELDS.size
    || fields.some((field) => !LOCAL_FS_INVOCATION_PROVENANCE_FIELDS.has(field))
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: invocation provenance shape is invalid',
    );
  }
  for (const field of [
    'request_fingerprint',
    'requested_path_fingerprint',
    'binding_fingerprint',
    'credential_ref_fingerprint',
    'result_fingerprint',
    'chain_fingerprint',
  ]) {
    if (!SHA256_SEMANTIC_PATTERN.test(invocation[field])) {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
        'LocalFsExecutionEvidence: invocation provenance fingerprint is invalid',
      );
    }
  }
  for (const field of [
    'request_evidence_ref',
    'health_evidence_ref',
    'result_evidence_ref',
    'invocation_ref',
  ]) {
    if (!isOpaqueRef(invocation[field])) {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
        'LocalFsExecutionEvidence: invocation provenance reference is invalid',
      );
    }
  }
  if (
    invocation.request_id !== requestId
    || invocation.request_id !== envelope.record.request_id
    || invocation.binding_id !== envelope.record.binding_id
    || invocation.connector_id !== envelope.record.connector_id
    || invocation.connector_version !== envelope.record.connector_version
    || invocation.result_evidence_ref !== envelope.evidence_ref
    || invocation.result_evidence_ref !== envelope.record.provenance.evidence_ref
    || invocation.invocation_ref !== envelope.record.provenance.invocation_ref
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: invocation provenance does not match durable result evidence',
    );
  }
  if (
    invocation.result_fingerprint
    !== semanticFingerprint({ record: envelope.record, output: envelope.output })
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: durable result evidence fingerprint mismatch',
    );
  }
  const {
    chain_fingerprint: chainFingerprint,
    ...chainMaterial
  } = invocation;
  if (chainFingerprint !== semanticFingerprint(chainMaterial)) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: invocation provenance chain fingerprint mismatch',
    );
  }
}

function assertIdempotentInvocation(envelope, {
  request,
  requestedPath,
  binding,
  credentialRef,
  health,
}) {
  const invocation = envelope.invocation_provenance;
  if (
    invocation.request_fingerprint !== semanticFingerprint(request)
    || invocation.requested_path_fingerprint !== semanticFingerprint(requestedPath)
    || invocation.binding_fingerprint !== semanticFingerprint(binding)
    || invocation.credential_ref_fingerprint !== semanticFingerprint(credentialRef)
    || invocation.health_evidence_ref !== health.evidence_ref
    || invocation.connector_id !== LOCAL_FS_CONNECTOR_ID
    || invocation.connector_version !== LOCAL_FS_CONNECTOR_VERSION
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.ALREADY_EXISTS,
      'LocalFsExecutionEvidence: request_id is already bound to a different canonical invocation',
    );
  }
  return immutableCopy(envelope.record);
}

async function persistLocalFsEvidence(evidenceRoot, record, output, invocationContext) {
  const recordType = validateExecutionRecord(record);
  const safeRecord = JSON.parse(serializePublicConnectorRecord(recordType, record));
  const envelope = {
    schema_version: LOCAL_FS_EVIDENCE_SCHEMA_VERSION,
    kind: LOCAL_FS_EVIDENCE_KIND,
    evidence_ref: evidenceRefFor(record.request_id),
    record_type: recordType,
    record: safeRecord,
    output: recordType === 'result' ? output : null,
    ...(invocationContext.governanceCorrelation
      ? { governance_correlation: invocationContext.governanceCorrelation }
      : {}),
    invocation_provenance: invocationProvenanceEvidence({
      ...invocationContext,
      safeRecord,
      output: recordType === 'result' ? output : null,
    }),
  };

  await mkdir(evidenceRoot, { recursive: true });
  try {
    await fsWriteFile(
      evidencePath(evidenceRoot, record.request_id),
      `${JSON.stringify(envelope, null, 2)}\n`,
      { encoding: 'utf8', flag: 'wx' },
    );
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.ALREADY_EXISTS,
      'LocalFsExecutionEvidence: durable evidence already exists for request_id',
    );
  }
  return immutableCopy(record);
}

function assertEvidenceEnvelope(envelope, requestId) {
  if (
    !envelope
    || typeof envelope !== 'object'
    || Array.isArray(envelope)
    || envelope.schema_version !== LOCAL_FS_EVIDENCE_SCHEMA_VERSION
    || envelope.kind !== LOCAL_FS_EVIDENCE_KIND
    || envelope.evidence_ref !== evidenceRefFor(requestId)
    || !['result', 'error'].includes(envelope.record_type)
    || !envelope.record
    || envelope.record.request_id !== requestId
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: durable evidence is malformed',
    );
  }
  const recordType = validateExecutionRecord(envelope.record);
  if (recordType !== envelope.record_type) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'LocalFsExecutionEvidence: durable evidence record type mismatch',
    );
  }
  assertInvocationProvenance(envelope, requestId);
  if (envelope.governance_correlation !== undefined) {
    const correlation = envelope.governance_correlation;
    if (
      !correlation
      || typeof correlation !== 'object'
      || Array.isArray(correlation)
      || typeof correlation.runtime_execution_id !== 'string'
      || typeof correlation.audit_record_id !== 'string'
      || typeof correlation.job_id !== 'string'
      || typeof correlation.work_id !== 'string'
      || !isOpaqueRef(correlation.connector_correlation_ref)
      || !SHA256_SEMANTIC_PATTERN.test(correlation.fingerprint)
      || correlation.connector_correlation_ref !== envelope.record.provenance.correlation_ref
    ) {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
        'LocalFsExecutionEvidence: governance correlation is invalid',
      );
    }
    const { fingerprint, ...material } = correlation;
    if (fingerprint !== semanticFingerprint(material)) {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
        'LocalFsExecutionEvidence: governance correlation fingerprint mismatch',
      );
    }
  }
}

function governanceCorrelationEvidence({ runtimeExecutionId, auditRecord, request }) {
  const material = {
    runtime_execution_id: runtimeExecutionId,
    audit_record_id: auditRecord.record_id,
    job_id: auditRecord.correlations.job_id,
    work_id: auditRecord.correlations.work_id,
    connector_correlation_ref: request.provenance.correlation_ref,
  };
  return Object.freeze({
    ...material,
    fingerprint: semanticFingerprint(material),
  });
}

function governanceCorrelationScopeMatches(actual, expected) {
  return Boolean(
    actual
    && expected
    && actual.work_id === expected.work_id
    && actual.connector_correlation_ref === expected.connector_correlation_ref
  );
}

function assertExecutionScope({ registry, credentialStore, healthStore, request, credentialRef, now }) {
  if (
    !registry
    || typeof registry.lookupBinding !== 'function'
    || typeof registry.lookupConnector !== 'function'
    || typeof registry.inspectCapability !== 'function'
  ) {
    throw new TypeError('executeLocalFsRead requires a Phase 7 connector registry');
  }
  if (!credentialStore || typeof credentialStore.withContainedPath !== 'function') {
    throw new TypeError('executeLocalFsRead requires a local-fs credential store');
  }
  if (!healthStore || typeof healthStore.requireFresh !== 'function') {
    throw new TypeError('executeLocalFsRead requires a local-fs health store');
  }
  const requestValidation = validateConnectorRequest(request);
  if (!requestValidation.ok) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'executeLocalFsRead requires a valid Phase 7 connector request',
    );
  }
  if (
    request.connector_id !== LOCAL_FS_CONNECTOR_ID
    || !LOCAL_FS_CAPABILITIES.includes(request.capability_id)
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'executeLocalFsRead request is outside the canonical local-fs read-only scope',
    );
  }
  if (!isOpaqueRef(credentialRef)) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'executeLocalFsRead requires an opaque credential reference',
    );
  }
  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'executeLocalFsRead requires an ISO-8601 observation time',
    );
  }

  const binding = registry.lookupBinding(request.binding_id);
  if (
    !binding
    || binding.client_id !== request.client_id
    || binding.connector_id !== LOCAL_FS_CONNECTOR_ID
    || binding.environment !== LOCAL_FS_PILOT_ENVIRONMENT
    || !binding.capability_ids.includes(request.capability_id)
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'executeLocalFsRead request does not match the explicit local-fs pilot binding',
    );
  }
  const connector = registry.lookupConnector(LOCAL_FS_CONNECTOR_ID);
  if (
    !connector
    || connector.connector_version !== LOCAL_FS_CONNECTOR_VERSION
    || !hasExactCapabilities(connector.capabilities.map(({ capability_id: capabilityId }) => capabilityId))
  ) {
    throw evidenceError(
      LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
      'executeLocalFsRead connector declaration does not match the canonical local-fs scope',
    );
  }
  registry.inspectCapability(binding.binding_id, request.capability_id);

  const health = healthStore.requireFresh({
    client_id: request.client_id,
    connector_id: LOCAL_FS_CONNECTOR_ID,
    connector_version: LOCAL_FS_CONNECTOR_VERSION,
    environment: binding.environment,
    root_ref: credentialRef,
    capability_id: request.capability_id,
  }, { now });

  return Object.freeze({ binding, health });
}

async function dispatchLocalFsCapability(capabilityId, { authorized_root: authorizedRoot, target_path: targetPath }) {
  if (capabilityId === 'fs.read') {
    return adapterReadFile(authorizedRoot, targetPath);
  }
  if (capabilityId === 'fs.stat') {
    const { kind, size, mtimeMs } = await adapterStat(authorizedRoot, targetPath);
    return Object.freeze({ kind, size, mtimeMs });
  }
  if (capabilityId === 'fs.list') {
    return adapterListDir(authorizedRoot, targetPath);
  }
  throw evidenceError(
    LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
    'executeLocalFsRead capability is outside the canonical local-fs read-only scope',
  );
}

function normalizedAdapterError(error, request, observedAt) {
  const code = LOCAL_FS_ADAPTER_ERROR_CODE_SET.has(error?.code)
    ? error.code
    : 'local_fs.execution_failed';
  return Object.freeze({
    request_id: request.request_id,
    binding_id: request.binding_id,
    client_id: request.client_id,
    connector_id: LOCAL_FS_CONNECTOR_ID,
    connector_version: LOCAL_FS_CONNECTOR_VERSION,
    capability_id: request.capability_id,
    code,
    category: 'filesystem',
    retryable: false,
    detail_ref: detailRefFor(request.request_id),
    provenance: executionProvenance(request, observedAt),
  });
}

function isContainedPath(root, target) {
  return target === root || target.startsWith(`${root}${sep}`);
}

async function resolveContainedPath(authorizedRoot, requestedPath) {
  if (typeof requestedPath !== 'string' || requestedPath.length === 0) {
    throw pathError(
      LOCAL_FS_PATH_ERROR_CODES.INVALID,
      'LocalFsCredentialStore: path must be a non-empty string',
    );
  }

  const lexicalRoot = resolve(authorizedRoot);
  const lexicalTarget = isAbsolute(requestedPath)
    ? resolve(requestedPath)
    : resolve(lexicalRoot, requestedPath);
  if (!isContainedPath(lexicalRoot, lexicalTarget)) {
    throw pathError(
      LOCAL_FS_PATH_ERROR_CODES.ROOT_ESCAPE,
      'LocalFsCredentialStore: requested path escapes the authorized root',
    );
  }

  let canonicalRoot;
  let canonicalTarget;
  try {
    canonicalRoot = await realpath(lexicalRoot);
    canonicalTarget = await realpath(lexicalTarget);
  } catch {
    throw pathError(
      LOCAL_FS_PATH_ERROR_CODES.UNAVAILABLE,
      'LocalFsCredentialStore: requested path is unavailable',
    );
  }

  if (!isContainedPath(canonicalRoot, canonicalTarget)) {
    throw pathError(
      LOCAL_FS_PATH_ERROR_CODES.ROOT_ESCAPE,
      'LocalFsCredentialStore: requested path escapes the authorized root',
    );
  }

  return { authorized_root: canonicalRoot, target_path: canonicalTarget };
}

function assertLocalFsHealthShape(health) {
  if (!health || typeof health !== 'object' || Array.isArray(health)) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.INVALID,
      'LocalFsHealthStore: health evidence must be an object',
    );
  }
  for (const field of Object.keys(health)) {
    if (!LOCAL_FS_HEALTH_FIELDS.has(field)) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.INVALID,
        'LocalFsHealthStore: health evidence contains an unsupported field',
      );
    }
  }
  for (const field of [
    'client_id',
    'connector_id',
    'connector_version',
    'environment',
    'capability_id',
  ]) {
    if (typeof health[field] !== 'string' || health[field].length === 0) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.INVALID,
        `LocalFsHealthStore: ${field} is required`,
      );
    }
  }
  if (!isOpaqueRef(health.root_ref) || !isOpaqueRef(health.evidence_ref)) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.INVALID,
      'LocalFsHealthStore: root_ref and evidence_ref must be opaque references',
    );
  }
  if (!LOCAL_FS_HEALTH_STATES.has(health.state)) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.INVALID,
      'LocalFsHealthStore: state is invalid',
    );
  }
  if (typeof health.observed_at !== 'string' || Number.isNaN(Date.parse(health.observed_at))) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.INVALID,
      'LocalFsHealthStore: observed_at must be an ISO-8601 timestamp',
    );
  }
}

function assertCanonicalHealthScope(health) {
  if (
    health.connector_id !== LOCAL_FS_CONNECTOR_ID
    || health.environment !== LOCAL_FS_PILOT_ENVIRONMENT
  ) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.SCOPE_MISMATCH,
      'LocalFsHealthStore: health evidence is outside the local-fs pilot scope',
    );
  }
  if (health.connector_version !== LOCAL_FS_CONNECTOR_VERSION) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.VERSION_MISMATCH,
      'LocalFsHealthStore: connector version does not match the canonical local-fs version',
    );
  }
  if (!LOCAL_FS_CAPABILITIES.includes(health.capability_id)) {
    throw healthError(
      LOCAL_FS_HEALTH_ERROR_CODES.CAPABILITY_MISMATCH,
      'LocalFsHealthStore: capability is outside the canonical read-only scope',
    );
  }
}

export const LOCAL_FS_CONNECTOR_MANIFEST = Object.freeze({
  connector_id: LOCAL_FS_CONNECTOR_ID,
  connector_version: LOCAL_FS_CONNECTOR_VERSION,
  adapter_ref: 'adapter://local-fs/0.1.0',
  maturity: 'structurally-ready',
  capabilities: Object.freeze(LOCAL_FS_CAPABILITIES.map(capability)),
  provenance: DECLARATION_PROVENANCE,
});

export function registerLocalFsConnector(registry) {
  if (!registry || typeof registry.registerConnector !== 'function') {
    throw new TypeError('registerLocalFsConnector requires a Phase 7 connector registry');
  }
  return registry.registerConnector(LOCAL_FS_CONNECTOR_MANIFEST);
}

export function registerLocalFsPilotBinding(registry, binding) {
  if (
    !registry
    || typeof registry.lookupConnector !== 'function'
    || typeof registry.registerBinding !== 'function'
  ) {
    throw new TypeError('registerLocalFsPilotBinding requires a Phase 7 connector registry');
  }
  if (!binding || typeof binding !== 'object' || Array.isArray(binding)) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.BINDING_INVALID,
      'registerLocalFsPilotBinding requires an explicit binding descriptor',
    );
  }
  if (binding.connector_id !== LOCAL_FS_CONNECTOR_ID) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.CONNECTOR_MISMATCH,
      'local-fs binding connector_id does not match the canonical connector',
    );
  }
  if (binding.environment !== LOCAL_FS_PILOT_ENVIRONMENT) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.SCOPE_MISMATCH,
      'local-fs pilot binding environment does not match the pilot scope',
    );
  }
  if (binding.connector_version !== LOCAL_FS_CONNECTOR_VERSION) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.VERSION_MISMATCH,
      'local-fs binding connector_version does not match the canonical version',
    );
  }
  if (!hasExactCapabilities(binding.capability_ids)) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.CAPABILITY_MISMATCH,
      'local-fs binding capability_ids must exactly match the canonical read-only set',
    );
  }

  const connector = registry.lookupConnector(LOCAL_FS_CONNECTOR_ID);
  if (!connector) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.CONNECTOR_NOT_REGISTERED,
      'local-fs connector must be explicitly registered before its pilot binding',
    );
  }
  if (connector.connector_version !== binding.connector_version) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.VERSION_MISMATCH,
      'registered local-fs connector version does not match the explicit binding',
    );
  }
  if (!hasExactCapabilities(connector.capabilities.map(({ capability_id: id }) => id))) {
    throw bindingError(
      LOCAL_FS_BINDING_ERROR_CODES.CAPABILITY_MISMATCH,
      'registered local-fs connector capabilities do not match the explicit binding',
    );
  }

  const { connector_version: connectorVersion, ...phase7Binding } = binding;
  const registered = registry.registerBinding(phase7Binding);
  return immutableCopy({ ...registered, connector_version: connectorVersion });
}

export class LocalFsCredentialStore {
  #boundary;
  #roots;
  #revoked;

  constructor() {
    this.#boundary = createCredentialReferenceBoundary();
    this.#roots = new Map();
    this.#revoked = new Set();
  }

  register({ descriptor, authorized_root: authorizedRoot } = {}) {
    if (typeof authorizedRoot !== 'string' || authorizedRoot.length === 0) {
      throw new TypeError('LocalFsCredentialStore.register requires an authorized root');
    }
    if (
      descriptor
      && typeof descriptor === 'object'
      && (
        descriptor.connector_id !== LOCAL_FS_CONNECTOR_ID
        || descriptor.environment !== LOCAL_FS_PILOT_ENVIRONMENT
      )
    ) {
      throw credentialError(
        LOCAL_FS_CREDENTIAL_ERROR_CODES.SCOPE_MISMATCH,
        'LocalFsCredentialStore.register: credential scope does not match local-fs pilot scope',
      );
    }
    if (
      descriptor
      && typeof descriptor === 'object'
      && !hasExactCapabilities(descriptor.allowed_capabilities)
    ) {
      throw credentialError(
        LOCAL_FS_CREDENTIAL_ERROR_CODES.CAPABILITY_MISMATCH,
        'LocalFsCredentialStore.register: credential capabilities must match local-fs read-only scope',
      );
    }
    const registered = this.#boundary.register(descriptor);
    this.#roots.set(registered.credential_ref, authorizedRoot);
    return registered;
  }

  resolveReference(request) {
    const resolved = this.#boundary.resolveReference(request);
    if (this.#revoked.has(resolved.credential_ref)) {
      throw credentialError(
        LOCAL_FS_CREDENTIAL_ERROR_CODES.REVOKED,
        'LocalFsCredentialStore.resolveReference: credential reference is revoked',
      );
    }
    if (!this.#roots.has(resolved.credential_ref)) {
      throw credentialError(
        LOCAL_FS_CREDENTIAL_ERROR_CODES.NOT_FOUND,
        'LocalFsCredentialStore.resolveReference: authorized root is unavailable',
      );
    }
    return resolved;
  }

  withAuthorizedRoot(request, consumer) {
    if (typeof consumer !== 'function') {
      throw new TypeError('LocalFsCredentialStore.withAuthorizedRoot requires a consumer');
    }
    const resolved = this.resolveReference(request);
    consumer(this.#roots.get(resolved.credential_ref));
    return resolved;
  }

  async withContainedPath(request, requestedPath, consumer) {
    if (typeof consumer !== 'function') {
      throw new TypeError('LocalFsCredentialStore.withContainedPath requires a consumer');
    }
    const resolved = this.resolveReference(request);
    const contained = await resolveContainedPath(
      this.#roots.get(resolved.credential_ref),
      requestedPath,
    );
    await consumer(contained);
    return resolved;
  }

  revoke(credentialRef) {
    if (!this.#boundary.lookup(credentialRef) || !this.#roots.has(credentialRef)) {
      throw credentialError(
        LOCAL_FS_CREDENTIAL_ERROR_CODES.NOT_FOUND,
        'LocalFsCredentialStore.revoke: credential reference is unavailable',
      );
    }
    this.#roots.delete(credentialRef);
    this.#revoked.add(credentialRef);
    return Object.freeze({ credential_ref: credentialRef });
  }
}

export function createLocalFsCredentialStore() {
  return new LocalFsCredentialStore();
}

export class LocalFsHealthStore {
  #maxAgeMs;
  #recordsByRoot;

  constructor({ max_age_ms: maxAgeMs } = {}) {
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) {
      throw new TypeError('LocalFsHealthStore requires a positive max_age_ms');
    }
    this.#maxAgeMs = maxAgeMs;
    this.#recordsByRoot = new Map();
  }

  record(health) {
    assertLocalFsHealthShape(health);
    assertCanonicalHealthScope(health);

    const stored = immutableCopy(health);
    let byCapability = this.#recordsByRoot.get(stored.root_ref);
    if (!byCapability) {
      byCapability = new Map();
      this.#recordsByRoot.set(stored.root_ref, byCapability);
    }
    byCapability.set(stored.capability_id, stored);
    return stored;
  }

  requireFresh(request, { now } = {}) {
    const normalized = { ...request, state: 'available', observed_at: now, evidence_ref: 'evidence://local-fs/health-request' };
    assertLocalFsHealthShape(normalized);
    assertCanonicalHealthScope(normalized);

    const byCapability = this.#recordsByRoot.get(request.root_ref);
    if (!byCapability) {
      throw healthError(
        this.#recordsByRoot.size === 0
          ? LOCAL_FS_HEALTH_ERROR_CODES.UNVERIFIED
          : LOCAL_FS_HEALTH_ERROR_CODES.ROOT_REF_MISMATCH,
        'LocalFsHealthStore: scoped health evidence is unavailable',
      );
    }
    const health = byCapability.get(request.capability_id);
    if (!health) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.CAPABILITY_MISMATCH,
        'LocalFsHealthStore: health evidence does not match the requested capability',
      );
    }
    if (
      health.client_id !== request.client_id
      || health.connector_id !== request.connector_id
      || health.environment !== request.environment
    ) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.SCOPE_MISMATCH,
        'LocalFsHealthStore: health evidence does not match the requested client scope',
      );
    }
    if (health.connector_version !== request.connector_version) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.VERSION_MISMATCH,
        'LocalFsHealthStore: health evidence does not match the requested connector version',
      );
    }
    if (health.root_ref !== request.root_ref) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.ROOT_REF_MISMATCH,
        'LocalFsHealthStore: health evidence does not match the requested root reference',
      );
    }
    if (health.capability_id !== request.capability_id) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.CAPABILITY_MISMATCH,
        'LocalFsHealthStore: health evidence does not match the requested capability',
      );
    }

    const nowMs = Date.parse(now);
    const observedAtMs = Date.parse(health.observed_at);
    if (nowMs < observedAtMs || nowMs - observedAtMs > this.#maxAgeMs) {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.STALE,
        'LocalFsHealthStore: health evidence is stale',
      );
    }
    if (health.state === 'unavailable') {
      throw healthError(
        LOCAL_FS_HEALTH_ERROR_CODES.UNAVAILABLE,
        'LocalFsHealthStore: connector health is unavailable',
      );
    }
    return immutableCopy(health);
  }
}

export function createLocalFsHealthStore(options) {
  return new LocalFsHealthStore(options);
}

async function executeLocalFsReadInternal({
  registry,
  credential_store: credentialStore,
  health_store: healthStore,
  evidence_root: evidenceRoot,
  request,
  credential_ref: credentialRef,
  requested_path: requestedPath,
  governance_correlation: governanceCorrelation = null,
  now,
} = {}) {
  const { binding, health } = assertExecutionScope({
    registry,
    credentialStore,
    healthStore,
    request,
    credentialRef,
    now,
  });
  evidencePath(evidenceRoot, request.request_id);

  try {
    const existing = await readLocalFsEvidence({
      evidence_root: evidenceRoot,
      request_id: request.request_id,
    });
    return assertIdempotentInvocation(existing, {
      request,
      requestedPath,
      binding,
      credentialRef,
      health,
    });
  } catch (error) {
    if (error?.code !== LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND) throw error;
  }

  const inFlightKey = inFlightExecutionKey(evidenceRoot, request.request_id);
  const invocationFingerprint = invocationIdentityFingerprint({
    request,
    requestedPath,
    binding,
    credentialRef,
    health,
  });
  const existingInFlight = LOCAL_FS_IN_FLIGHT_EXECUTIONS.get(inFlightKey);
  if (existingInFlight) {
    if (existingInFlight.invocation_fingerprint !== invocationFingerprint) {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.ALREADY_EXISTS,
        'LocalFsExecutionEvidence: request_id is already bound to a different in-flight canonical invocation',
      );
    }
    return existingInFlight.promise;
  }

  const executionPromise = Promise.resolve().then(async () => {
    let output;
    let adapterError = null;
    await credentialStore.withContainedPath({
      credential_ref: credentialRef,
      client_id: request.client_id,
      connector_id: LOCAL_FS_CONNECTOR_ID,
      environment: binding.environment,
      capability_id: request.capability_id,
    }, requestedPath, async (contained) => {
      try {
        output = await dispatchLocalFsCapability(request.capability_id, contained);
      } catch (error) {
        adapterError = error;
      }
    });

    if (adapterError) {
      const errorRecord = normalizedAdapterError(adapterError, request, now);
      return persistLocalFsEvidence(evidenceRoot, errorRecord, null, {
        request,
        requestedPath,
        binding,
        credentialRef,
        health,
        governanceCorrelation,
      });
    }

    const result = Object.freeze({
      request_id: request.request_id,
      binding_id: request.binding_id,
      client_id: request.client_id,
      connector_id: LOCAL_FS_CONNECTOR_ID,
      connector_version: LOCAL_FS_CONNECTOR_VERSION,
      capability_id: request.capability_id,
      status: 'success',
      output_ref: outputRefFor(request.request_id),
      trust: CONNECTOR_OUTPUT_TRUST,
      provenance: executionProvenance(request, now),
    });
    return persistLocalFsEvidence(evidenceRoot, result, output, {
      request,
      requestedPath,
      binding,
      credentialRef,
      health,
      governanceCorrelation,
    });
  });

  LOCAL_FS_IN_FLIGHT_EXECUTIONS.set(inFlightKey, Object.freeze({
    invocation_fingerprint: invocationFingerprint,
    promise: executionPromise,
  }));
  try {
    return await executionPromise;
  } finally {
    if (LOCAL_FS_IN_FLIGHT_EXECUTIONS.get(inFlightKey)?.promise === executionPromise) {
      LOCAL_FS_IN_FLIGHT_EXECUTIONS.delete(inFlightKey);
    }
  }
}

export async function executeLocalFsRead() {
  throw governedError(
    LOCAL_FS_GOVERNED_ERROR_CODES.DIRECT_EXECUTION_BLOCKED,
    'executeLocalFsRead is unavailable; local-fs execution must use the governed entrypoint',
  );
}

export async function executeGovernedLocalFsRead({
  admission,
  connector_execution: connectorExecution,
} = {}) {
  if (!admission || typeof admission !== 'object' || Array.isArray(admission)) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
      'executeGovernedLocalFsRead requires canonical admission input',
    );
  }
  if (
    !admission.governedAutonomy
    || typeof admission.governedAutonomy !== 'object'
    || Array.isArray(admission.governedAutonomy)
  ) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
      'executeGovernedLocalFsRead requires governed autonomy input',
    );
  }
  if (
    !connectorExecution
    || typeof connectorExecution !== 'object'
    || Array.isArray(connectorExecution)
    || !connectorExecution.request
    || typeof connectorExecution.request !== 'object'
  ) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
      'executeGovernedLocalFsRead requires connector execution input',
    );
  }
  if (Object.prototype.hasOwnProperty.call(connectorExecution, 'evidence_root')) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.INVALID,
      'executeGovernedLocalFsRead evidence storage is derived from the admitted instance',
    );
  }
  if (admission.clientSlug !== connectorExecution.request.client_id) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.CLIENT_MISMATCH,
      'executeGovernedLocalFsRead admission client does not match connector client scope',
    );
  }

  const admitted = await admitAndExecute(admission);
  if (admitted?.result?.status !== 'completed') {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.RUNTIME_BLOCKED,
      'executeGovernedLocalFsRead requires completed canonical Runtime execution',
    );
  }

  const audit = await listAutonomyAuditRecordsForJob(
    admission.instanceRoot,
    admission.governedAutonomy.job_id,
    { client_id: connectorExecution.request.client_id },
  );
  const continuationAudit = audit.find((record) => (
    record.event_type === 'CONTINUATION_DECIDED'
    && record.outcome === 'CONTINUE'
    && record.correlations.execution_id === admitted.execution_id
  ));
  if (!continuationAudit) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.AUDIT_CORRELATION_MISSING,
      'executeGovernedLocalFsRead requires canonical audit correlation for the admitted Runtime execution',
    );
  }
  const governanceCorrelation = governanceCorrelationEvidence({
    runtimeExecutionId: admitted.execution_id,
    auditRecord: continuationAudit,
    request: connectorExecution.request,
  });
  const evidenceRoot = await ensureGovernedEvidenceRoot({
    instanceRoot: admission.instanceRoot,
    clientId: connectorExecution.request.client_id,
    workId: admission.workId,
  });
  const connectorRecord = await executeLocalFsReadInternal({
    ...connectorExecution,
    evidence_root: evidenceRoot,
    governance_correlation: governanceCorrelation,
  });
  const durableEvidence = await readLocalFsEvidence({
    evidence_root: evidenceRoot,
    request_id: connectorExecution.request.request_id,
  });
  if (!durableEvidence.governance_correlation) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.AUDIT_CORRELATION_MISSING,
      'executeGovernedLocalFsRead durable connector evidence is missing canonical audit correlation',
    );
  }
  if (!governanceCorrelationScopeMatches(durableEvidence.governance_correlation, governanceCorrelation)) {
    throw governedError(
      LOCAL_FS_GOVERNED_ERROR_CODES.AUDIT_CORRELATION_MISMATCH,
      'executeGovernedLocalFsRead durable connector evidence belongs to a different governed job, work item, or connector correlation',
    );
  }
  return Object.freeze({
    kind: 'creatio-governed-local-fs-execution/v1',
    runtime_execution_id: admitted.execution_id,
    connector_record: connectorRecord,
    governance_correlation: governanceCorrelation,
    durable_governance_correlation: durableEvidence.governance_correlation,
    durable_evidence_ref: durableEvidence.evidence_ref,
    authority_granted: false,
  });
}

export async function readLocalFsEvidence({
  evidence_root: evidenceRoot,
  request_id: requestId,
} = {}) {
  const path = evidencePath(evidenceRoot, requestId);
  let parsed;
  try {
    parsed = JSON.parse(await fsReadFile(path, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.NOT_FOUND,
        'LocalFsExecutionEvidence: durable evidence was not found',
      );
    }
    if (error instanceof SyntaxError) {
      throw evidenceError(
        LOCAL_FS_EVIDENCE_ERROR_CODES.INVALID,
        'LocalFsExecutionEvidence: durable evidence is malformed',
      );
    }
    throw error;
  }
  assertEvidenceEnvelope(parsed, requestId);
  return immutableCopy(parsed);
}
