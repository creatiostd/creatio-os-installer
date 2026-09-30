// Phase 6 / P6-WU2 — deterministic, client-isolated context resolution.
//
// This module is deliberately read-only. It retrieves only sources explicitly
// named by a validated ContextRequest and mapped by the caller-supplied source
// catalog. It never scans the client workspace and never writes canonical
// context or governance records.

import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

import {
  CONTEXT_LAYER_ORDER,
  CONTEXT_MEMORY_ERROR_CODES,
  CONTEXT_RESOLUTION_STATUS,
  validateContextRequest,
  validateResolvedContext,
} from '../../platform-core/public/contracts/context-memory.contract.js';
import { contentAddress } from '../../platform-core/public/types/identity.js';
import { readClientIdentity } from '../lib/clientIdentity.js';

export const CONTEXT_RESOLVER_ERROR_CODES = Object.freeze({
  ...CONTEXT_MEMORY_ERROR_CODES,
  CLIENT_IDENTITY_MISSING: 'CREATIO_OS_CONTEXT_CLIENT_IDENTITY_MISSING',
  CLIENT_IDENTITY_MISMATCH: 'CREATIO_OS_CONTEXT_CLIENT_IDENTITY_MISMATCH',
  PATH_ESCAPE: 'CREATIO_OS_CONTEXT_PATH_ESCAPE',
  SOURCE_CATALOG_INVALID: 'CREATIO_OS_CONTEXT_SOURCE_CATALOG_INVALID',
  SOURCE_UNREADABLE: 'CREATIO_OS_CONTEXT_SOURCE_UNREADABLE',
  RESULT_INVALID: 'CREATIO_OS_CONTEXT_RESULT_INVALID',
});

function resolverError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function layerRank(layerId) {
  return CONTEXT_LAYER_ORDER.indexOf(layerId);
}

function compareSources(a, b) {
  return (
    layerRank(a.layer_id) - layerRank(b.layer_id)
    || a.source_ref.localeCompare(b.source_ref)
    || String(a.version_ref ?? '').localeCompare(String(b.version_ref ?? ''))
  );
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalize(value[key]);
    }
    return out;
  }
  return value;
}

function stableStringify(value) {
  return JSON.stringify(canonicalize(value));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function normalizeSourceCatalog(sourceCatalog) {
  const map = new Map();
  const entries = Array.isArray(sourceCatalog)
    ? sourceCatalog
    : Object.entries(sourceCatalog ?? {}).map(([source_ref, descriptor]) => ({
        source_ref,
        ...(descriptor ?? {}),
      }));

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      throw resolverError(
        CONTEXT_RESOLVER_ERROR_CODES.SOURCE_CATALOG_INVALID,
        'sourceCatalog entries must be objects',
      );
    }
    if (typeof entry.source_ref !== 'string' || entry.source_ref.length === 0) {
      throw resolverError(
        CONTEXT_RESOLVER_ERROR_CODES.SOURCE_CATALOG_INVALID,
        'sourceCatalog entry requires source_ref',
      );
    }
    if (typeof entry.relative_path !== 'string' || entry.relative_path.length === 0) {
      throw resolverError(
        CONTEXT_RESOLVER_ERROR_CODES.SOURCE_CATALOG_INVALID,
        'sourceCatalog entry requires relative_path',
        { source_ref: entry.source_ref },
      );
    }
    if (map.has(entry.source_ref)) {
      throw resolverError(
        CONTEXT_RESOLVER_ERROR_CODES.SOURCE_CATALOG_INVALID,
        'sourceCatalog contains duplicate source_ref',
        { source_ref: entry.source_ref },
      );
    }
    map.set(entry.source_ref, Object.freeze({ ...entry }));
  }
  return map;
}

function isOutsideRoot(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '..' || rel.startsWith('../') || isAbsolute(rel);
}

async function resolveContainedSourcePath(instanceRootReal, relativePath, sourceRef) {
  if (isAbsolute(relativePath)) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.PATH_ESCAPE,
      'context source locator must be relative to instanceRoot',
      { source_ref: sourceRef },
    );
  }

  const lexicalCandidate = resolve(instanceRootReal, relativePath);
  if (isOutsideRoot(instanceRootReal, lexicalCandidate)) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.PATH_ESCAPE,
      'context source locator escapes instanceRoot',
      { source_ref: sourceRef },
    );
  }

  let physicalCandidate;
  try {
    physicalCandidate = await realpath(lexicalCandidate);
  } catch (cause) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.SOURCE_UNREADABLE,
      'declared context source cannot be resolved',
      { source_ref: sourceRef, cause_code: cause?.code ?? null },
    );
  }

  if (isOutsideRoot(instanceRootReal, physicalCandidate)) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.PATH_ESCAPE,
      'context source resolves outside instanceRoot',
      { source_ref: sourceRef },
    );
  }
  return physicalCandidate;
}

function publicItem(item, reasonIncluded = 'explicit_source_within_budget') {
  return {
    layer_id: item.layer_id,
    source_ref: item.source_ref,
    version_ref: item.version_ref,
    content_identity: item.content_identity,
    semantic_key: item.semantic_key ?? null,
    provenance: { ...item.provenance },
    content: item.content,
    byte_length: item.byte_length,
    reason_included: reasonIncluded,
  };
}

function excludedItem(source, reason) {
  return {
    layer_id: source.layer_id,
    source_ref: source.source_ref,
    reason_excluded: reason,
  };
}

function normalizeRequestForIdentity(request) {
  return {
    request_id: request.request_id,
    client_slug: request.client_slug,
    task_ref: request.task_ref,
    project_ref: request.project_ref ?? null,
    agent_ref: request.agent_ref ?? null,
    declared_at: request.declared_at,
    provenance_ref: request.provenance_ref,
    declared_layers: [...request.declared_layers].sort((a, b) => layerRank(a) - layerRank(b)),
    context_requirements: canonicalize(request.context_requirements),
    budget: canonicalize(request.budget),
    sources: [...request.sources].sort(compareSources).map((source) => canonicalize(source)),
  };
}

function buildConflictRecords(items) {
  const groups = new Map();
  for (const item of items) {
    if (!item.semantic_key) continue;
    const key = item.layer_id + '\u0000' + item.semantic_key;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const conflicts = [];
  const conflictedRefs = new Set();
  for (const group of groups.values()) {
    group.sort(compareSources);
    const identities = new Set(group.map((item) => item.content_identity));
    if (identities.size <= 1) continue;
    for (const item of group) conflictedRefs.add(item.source_ref);
    for (let left = 0; left < group.length; left += 1) {
      for (let right = left + 1; right < group.length; right += 1) {
        if (group[left].content_identity === group[right].content_identity) continue;
        conflicts.push({
          layer_id: group[left].layer_id,
          semantic_key: group[left].semantic_key,
          source_ref_a: group[left].source_ref,
          source_ref_b: group[right].source_ref,
          conflict_type: 'same_layer_incompatible_content',
          reason: 'same semantic identity at the same precedence layer has different content',
        });
      }
    }
  }
  return { conflicts, conflictedRefs };
}

function buildPrecedenceLog(items, requestSourceByRef, rejected, blocked) {
  const log = [];
  for (const item of items) {
    const specialization = item.specializes;
    if (!specialization) continue;
    const target = requestSourceByRef.get(specialization.target_source_ref);
    const validTarget = target && target.layer_id === specialization.target_layer;
    const validDirection = validTarget && layerRank(item.layer_id) > layerRank(target.layer_id);
    if (!validTarget || !validDirection) {
      rejected.push({
        layer_id: item.layer_id,
        source_ref: item.source_ref,
        rejection_reason: 'invalid_explicit_specialization_reference',
        policy_ref: 'explicit_reference_only',
      });
      blocked.value = true;
      continue;
    }
    log.push({
      target_layer: specialization.target_layer,
      target_source_ref: specialization.target_source_ref,
      override_source_ref: item.source_ref,
      reason: specialization.reason,
      applied_at: item.declared_at,
    });
  }
  return log.sort((a, b) => (
    layerRank(a.target_layer) - layerRank(b.target_layer)
    || a.target_source_ref.localeCompare(b.target_source_ref)
    || a.override_source_ref.localeCompare(b.override_source_ref)
  ));
}

export async function resolveContext({ instanceRoot, request, sourceCatalog }) {
  const requestValidation = validateContextRequest(request);
  if (!requestValidation.ok) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.REQUEST_INVALID,
      'invalid ContextRequest: ' + requestValidation.reason,
    );
  }

  const instanceRootReal = await realpath(instanceRoot);
  const identity = await readClientIdentity(instanceRootReal);
  if (!identity) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'client-identity.json is required for context resolution',
    );
  }
  if (identity.slug !== request.client_slug) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.CLIENT_IDENTITY_MISMATCH,
      'ContextRequest client_slug does not match instance identity',
      { expected: request.client_slug, actual: identity.slug },
    );
  }

  const catalog = normalizeSourceCatalog(sourceCatalog);
  const requestedSources = [...request.sources].sort(compareSources);
  const requestSourceByRef = new Map(requestedSources.map((source) => [source.source_ref, source]));
  const canonicalDeclaredLayers = [...request.declared_layers]
    .sort((a, b) => layerRank(a) - layerRank(b));
  const activeLayers = new Set(canonicalDeclaredLayers.slice(0, request.budget.max_layers));

  const excluded = [];
  const rejected = [];
  const stale = [];
  const superseded = [];
  const loaded = [];
  const blocked = { value: false };

  for (const source of requestedSources) {
    if (!activeLayers.has(source.layer_id)) {
      excluded.push(excludedItem(source, 'budget:max_layers'));
      continue;
    }

    const catalogEntry = catalog.get(source.source_ref);
    if (!catalogEntry || (catalogEntry.layer_id && catalogEntry.layer_id !== source.layer_id)) {
      rejected.push({
        layer_id: source.layer_id,
        source_ref: source.source_ref,
        rejection_reason: 'source_not_declared_by_internal_catalog',
        policy_ref: 'explicit_declaration_only',
      });
      blocked.value = true;
      continue;
    }

    const physicalPath = await resolveContainedSourcePath(
      instanceRootReal,
      catalogEntry.relative_path,
      source.source_ref,
    );
    let content;
    try {
      content = await readFile(physicalPath, 'utf8');
    } catch (cause) {
      throw resolverError(
        CONTEXT_RESOLVER_ERROR_CODES.SOURCE_UNREADABLE,
        'declared context source cannot be read',
        { source_ref: source.source_ref, cause_code: cause?.code ?? null },
      );
    }

    const computedIdentity = contentAddress(content);
    if (source.content_identity && source.content_identity !== computedIdentity) {
      rejected.push({
        layer_id: source.layer_id,
        source_ref: source.source_ref,
        rejection_reason: 'declared_content_identity_mismatch',
        policy_ref: 'content_identity_integrity',
      });
      blocked.value = true;
      continue;
    }

    const item = {
      ...source,
      declared_at: request.declared_at,
      lifecycle: source.lifecycle ?? 'current',
      content_identity: computedIdentity,
      content,
      byte_length: Buffer.byteLength(content, 'utf8'),
    };

    if (item.lifecycle === 'stale') {
      stale.push({
        layer_id: item.layer_id,
        source_ref: item.source_ref,
        version_ref: item.version_ref,
        content_identity: item.content_identity,
        newer_source_ref: item.newer_source_ref ?? null,
        reason: 'declared_source_is_stale',
      });
      continue;
    }
    if (item.lifecycle === 'superseded') {
      superseded.push({
        layer_id: item.layer_id,
        source_ref: item.source_ref,
        version_ref: item.version_ref,
        content_identity: item.content_identity,
        superseded_by_ref: item.superseded_by_ref ?? null,
        reason: 'declared_source_is_superseded',
      });
      continue;
    }
    loaded.push(item);
  }

  const { conflicts, conflictedRefs } = buildConflictRecords(loaded);
  if (conflicts.length > 0) blocked.value = true;

  const precedenceLog = buildPrecedenceLog(
    loaded,
    requestSourceByRef,
    rejected,
    blocked,
  );
  const rejectedRefs = new Set(rejected.map((item) => item.source_ref));

  const included = [];
  const selectedPerLayer = new Map();
  let selectedBytes = 0;
  for (const item of loaded.sort(compareSources)) {
    if (rejectedRefs.has(item.source_ref)) {
      excluded.push(excludedItem(item, 'policy:rejected'));
      continue;
    }
    if (conflictedRefs.has(item.source_ref)) {
      excluded.push(excludedItem(item, 'conflict:same_layer_incompatible_content'));
      continue;
    }
    const perLayerCount = selectedPerLayer.get(item.layer_id) ?? 0;
    if (perLayerCount >= request.budget.max_items_per_layer) {
      excluded.push(excludedItem(item, 'budget:max_items_per_layer'));
      continue;
    }
    if (included.length >= request.budget.max_total_items) {
      excluded.push(excludedItem(item, 'budget:max_total_items'));
      continue;
    }
    if (selectedBytes + item.byte_length > request.budget.max_total_bytes) {
      excluded.push(excludedItem(item, 'budget:max_total_bytes'));
      continue;
    }
    included.push(publicItem(item));
    selectedPerLayer.set(item.layer_id, perLayerCount + 1);
    selectedBytes += item.byte_length;
  }

  excluded.sort((a, b) => (
    layerRank(a.layer_id) - layerRank(b.layer_id)
    || a.source_ref.localeCompare(b.source_ref)
    || a.reason_excluded.localeCompare(b.reason_excluded)
  ));
  stale.sort((a, b) => layerRank(a.layer_id) - layerRank(b.layer_id) || a.source_ref.localeCompare(b.source_ref));
  superseded.sort((a, b) => layerRank(a.layer_id) - layerRank(b.layer_id) || a.source_ref.localeCompare(b.source_ref));
  rejected.sort((a, b) => layerRank(a.layer_id) - layerRank(b.layer_id) || a.source_ref.localeCompare(b.source_ref));

  const observedSourceIdentities = [
    ...loaded.map((item) => ({
      layer_id: item.layer_id,
      source_ref: item.source_ref,
      version_ref: item.version_ref,
      content_identity: item.content_identity,
    })),
    ...stale.map((item) => ({
      layer_id: item.layer_id,
      source_ref: item.source_ref,
      version_ref: item.version_ref,
      content_identity: item.content_identity,
      lifecycle: 'stale',
    })),
    ...superseded.map((item) => ({
      layer_id: item.layer_id,
      source_ref: item.source_ref,
      version_ref: item.version_ref,
      content_identity: item.content_identity,
      lifecycle: 'superseded',
    })),
  ].sort(compareSources);

  const resolutionId = contentAddress(stableStringify({
    request: normalizeRequestForIdentity(request),
    observed_sources: observedSourceIdentities,
    included: included.map(({ layer_id, source_ref, content_identity }) => ({
      layer_id,
      source_ref,
      content_identity,
    })),
    excluded,
    conflicts,
    rejected,
  }));

  const result = {
    resolution_id: resolutionId,
    status: blocked.value ? CONTEXT_RESOLUTION_STATUS.BLOCKED : CONTEXT_RESOLUTION_STATUS.READY,
    client_slug: request.client_slug,
    project_ref: request.project_ref ?? null,
    task_ref: request.task_ref,
    agent_ref: request.agent_ref ?? null,
    declared_layers: canonicalDeclaredLayers,
    included,
    excluded,
    stale,
    superseded,
    conflicts,
    rejected,
    precedence_log: precedenceLog,
    dependency_order_valid: true,
    provenance_preserved: true,
    provenance: {
      request_id: request.request_id,
      provenance_ref: request.provenance_ref,
      declared_at: request.declared_at,
      source_identities: observedSourceIdentities,
    },
    budget: {
      max_layers: request.budget.max_layers,
      max_items_per_layer: request.budget.max_items_per_layer,
      max_total_items: request.budget.max_total_items,
      max_total_bytes: request.budget.max_total_bytes,
      accounting: {
        active_layers: [...activeLayers],
        selected_items: included.length,
        selected_bytes: selectedBytes,
        excluded_items: excluded.length,
      },
    },
  };

  const resultValidation = validateResolvedContext(result);
  if (!resultValidation.ok) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.RESULT_INVALID,
      'resolver produced invalid ResolvedContext: ' + resultValidation.reason,
    );
  }
  return deepFreeze(result);
}
