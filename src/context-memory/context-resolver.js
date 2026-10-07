// Phase 6 / P6-WU1 — Context Resolution Engine.
//
// Resolves only explicitly declared context sources. The retriever is an
// injected, provider-neutral read boundary; this module neither scans the
// filesystem for context nor writes authority, readiness, Work, or memory.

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
  WRONG_CLIENT: 'CREATIO_OS_CONTEXT_WRONG_CLIENT',
  RETRIEVER_INVALID: 'CREATIO_OS_CONTEXT_RETRIEVER_INVALID',
  RESOLUTION_INVALID: 'CREATIO_OS_CONTEXT_RESOLUTION_INVALID',
});

const CLIENT_SCOPED_LAYERS = new Set(['client-workspace', 'project', 'task']);

function resolverError(code, message, detail = undefined) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  return error;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

function stableStringify(value) {
  return JSON.stringify(canonicalize(value));
}

function sameValue(a, b) {
  return stableStringify(a) === stableStringify(b);
}

function sourceOrder(a, b) {
  const layerDelta = CONTEXT_LAYER_ORDER.indexOf(a.layer_id) - CONTEXT_LAYER_ORDER.indexOf(b.layer_id);
  if (layerDelta !== 0) return layerDelta;
  return a.source_ref.localeCompare(b.source_ref);
}

function copyProvenance(provenance) {
  return canonicalize(structuredClone(provenance));
}

function publicItem(source, retrieved) {
  const content = retrieved.content;
  return {
    layer_id: source.layer_id,
    source_ref: source.source_ref,
    version_ref: source.version_ref,
    semantic_key: source.semantic_key ?? null,
    content_identity: contentAddress(content),
    content,
    provenance: copyProvenance(source.provenance),
  };
}

function rejection(source, rejectionReason, policyRef) {
  return {
    layer_id: source.layer_id,
    source_ref: source.source_ref,
    rejection_reason: rejectionReason,
    policy_ref: policyRef,
  };
}

function excluded(source, reason) {
  return {
    layer_id: source.layer_id,
    source_ref: source.source_ref,
    reason_excluded: reason,
  };
}

function lifecycleOf(source, retrieved) {
  return retrieved.lifecycle ?? source.lifecycle ?? 'current';
}

function validateRetrievedSource({ source, retrieved, clientSlug }) {
  if (!retrieved || typeof retrieved !== 'object' || Array.isArray(retrieved)) {
    return rejection(source, 'retrieval returned a non-object value', 'context-retrieval-shape');
  }
  if (typeof retrieved.content !== 'string') {
    return rejection(source, 'retrieval did not return string content', 'context-retrieval-shape');
  }
  for (const field of ['layer_id', 'source_ref', 'version_ref']) {
    if (retrieved[field] !== source[field]) {
      return rejection(source, `retrieved ${field} does not match declared source`, 'context-source-identity');
    }
  }
  if (retrieved.client_slug != null && retrieved.client_slug !== clientSlug) {
    return rejection(source, 'retrieved source belongs to another client', 'context-client-isolation');
  }
  if (CLIENT_SCOPED_LAYERS.has(source.layer_id) && retrieved.client_slug !== clientSlug) {
    return rejection(source, 'client-scoped source is not bound to the requested client', 'context-client-isolation');
  }
  if (retrieved.provenance != null && !sameValue(retrieved.provenance, source.provenance)) {
    return rejection(source, 'retrieved provenance differs from declared provenance', 'context-provenance-preservation');
  }
  const computedIdentity = contentAddress(retrieved.content);
  if (source.content_identity != null && source.content_identity !== computedIdentity) {
    return rejection(source, 'retrieved content does not match declared content identity', 'context-content-identity');
  }
  if (retrieved.content_identity != null && retrieved.content_identity !== computedIdentity) {
    return rejection(source, 'retrieved content identity does not match content', 'context-content-identity');
  }
  const lifecycle = lifecycleOf(source, retrieved);
  if (!['current', 'stale', 'superseded'].includes(lifecycle)) {
    return rejection(source, 'retrieved lifecycle is invalid', 'context-freshness');
  }
  return null;
}

function applyBudget(candidates, budget) {
  const included = [];
  const excludedItems = [];
  const layerCounts = new Map();
  const selectedLayers = new Set();
  let selectedBytes = 0;
  let excludedByBudget = 0;

  for (const item of candidates) {
    const itemBytes = Buffer.byteLength(item.content, 'utf8');
    const layerCount = layerCounts.get(item.layer_id) ?? 0;
    let reason = null;

    if (!selectedLayers.has(item.layer_id) && selectedLayers.size >= budget.max_layers) {
      reason = 'budget:max_layers';
    } else if (layerCount >= budget.max_items_per_layer) {
      reason = 'budget:max_items_per_layer';
    } else if (included.length >= budget.max_total_items) {
      reason = 'budget:max_total_items';
    } else if (selectedBytes + itemBytes > budget.max_total_bytes) {
      reason = 'budget:max_total_bytes';
    }

    if (reason) {
      excludedItems.push(excluded(item, reason));
      excludedByBudget += 1;
      continue;
    }

    selectedLayers.add(item.layer_id);
    layerCounts.set(item.layer_id, layerCount + 1);
    selectedBytes += itemBytes;
    included.push({ ...item, reason_included: 'declared_source_within_budget' });
  }

  return {
    included,
    excluded: excludedItems,
    accounting: {
      selected_layers: selectedLayers.size,
      selected_items: included.length,
      selected_bytes: selectedBytes,
      excluded_by_budget: excludedByBudget,
      limits: { ...budget },
    },
  };
}

function detectConflicts(candidates) {
  const groups = new Map();
  for (const item of candidates) {
    if (!item.semantic_key) continue;
    const key = `${item.layer_id}\u0000${item.semantic_key}`;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  const conflictedRefs = new Set();
  const conflicts = [];
  for (const group of groups.values()) {
    const identities = new Set(group.map((item) => item.content_identity));
    if (group.length < 2 || identities.size < 2) continue;
    const sorted = [...group].sort(sourceOrder);
    for (const item of sorted) conflictedRefs.add(item.source_ref);
    for (let index = 1; index < sorted.length; index += 1) {
      conflicts.push({
        layer_id: sorted[0].layer_id,
        source_ref_a: sorted[0].source_ref,
        source_ref_b: sorted[index].source_ref,
        conflict_type: 'same_semantic_key_different_content',
        reason: `semantic_key ${sorted[0].semantic_key} has incompatible current content`,
      });
    }
  }
  return { conflictedRefs, conflicts };
}

function buildPrecedenceLog(included, declaredSources, declaredAt) {
  const includedRefs = new Set(included.map((item) => item.source_ref));
  const declaredRefs = new Set(declaredSources.map((source) => source.source_ref));
  const precedenceLog = [];
  for (const source of declaredSources.sort(sourceOrder)) {
    if (!source.specializes || !includedRefs.has(source.source_ref)) continue;
    if (!declaredRefs.has(source.specializes.target_source_ref)) continue;
    precedenceLog.push({
      target_layer: source.specializes.target_layer,
      target_source_ref: source.specializes.target_source_ref,
      override_source_ref: source.source_ref,
      reason: source.specializes.reason,
      applied_at: declaredAt,
    });
  }
  return precedenceLog;
}

export async function resolveContext({ request, instanceRoot, retrieve }) {
  const requestCheck = validateContextRequest(request);
  if (!requestCheck.ok) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.REQUEST_INVALID,
      `invalid ContextRequest: ${requestCheck.reason}`,
    );
  }
  if (typeof instanceRoot !== 'string' || instanceRoot.length === 0) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'instanceRoot is required to verify client isolation',
    );
  }
  if (typeof retrieve !== 'function') {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.RETRIEVER_INVALID,
      'retrieve must be a function',
    );
  }

  const clientIdentity = await readClientIdentity(instanceRoot);
  if (!clientIdentity?.slug) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.CLIENT_IDENTITY_MISSING,
      'client-identity.json is required for context resolution',
    );
  }
  if (clientIdentity.slug !== request.client_slug) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.WRONG_CLIENT,
      'ContextRequest client_slug does not match the workspace client identity',
      { expected: clientIdentity.slug, provided: request.client_slug },
    );
  }

  const excludedItems = [];
  const stale = [];
  const superseded = [];
  const rejected = [];
  const currentCandidates = [];

  const declaredSources = [...request.sources].sort(sourceOrder);
  for (const source of declaredSources) {
    let retrieved;
    try {
      retrieved = await retrieve({
        clientSlug: request.client_slug,
        layerId: source.layer_id,
        sourceRef: source.source_ref,
        versionRef: source.version_ref,
        contextRequirements: structuredClone(request.context_requirements),
        budget: { ...request.budget },
      });
    } catch {
      rejected.push(rejection(source, 'retrieval failed', 'context-retrieval-failed'));
      continue;
    }

    if (retrieved == null) {
      excludedItems.push(excluded(source, 'retrieval:not_found'));
      continue;
    }

    const retrievalRejection = validateRetrievedSource({
      source,
      retrieved,
      clientSlug: request.client_slug,
    });
    if (retrievalRejection) {
      rejected.push(retrievalRejection);
      continue;
    }

    const item = publicItem(source, retrieved);
    const lifecycle = lifecycleOf(source, retrieved);
    if (lifecycle === 'stale') {
      stale.push({
        layer_id: source.layer_id,
        source_ref: source.source_ref,
        version_ref: source.version_ref,
        content_identity: item.content_identity,
        newer_version_ref: retrieved.newer_version_ref ?? null,
        reason: retrieved.freshness_reason ?? 'source lifecycle is stale',
        provenance: item.provenance,
      });
      continue;
    }
    if (lifecycle === 'superseded') {
      superseded.push({
        layer_id: source.layer_id,
        source_ref: source.source_ref,
        version_ref: source.version_ref,
        content_identity: item.content_identity,
        superseded_by_ref: retrieved.superseded_by_ref ?? null,
        reason: retrieved.freshness_reason ?? 'source lifecycle is superseded',
        provenance: item.provenance,
      });
      continue;
    }
    currentCandidates.push(item);
  }

  const { conflictedRefs, conflicts } = detectConflicts(currentCandidates);
  const conflictFreeCandidates = currentCandidates.filter((item) => !conflictedRefs.has(item.source_ref));
  const budgeted = applyBudget(conflictFreeCandidates, request.budget);
  const included = budgeted.included;
  const precedenceLog = buildPrecedenceLog(included, declaredSources, request.declared_at);
  const status = (
    stale.length > 0
    || superseded.length > 0
    || conflicts.length > 0
    || rejected.length > 0
  ) ? CONTEXT_RESOLUTION_STATUS.BLOCKED : CONTEXT_RESOLUTION_STATUS.READY;

  const core = {
    status,
    client_slug: request.client_slug,
    task_ref: request.task_ref,
    project_ref: request.project_ref ?? null,
    agent_ref: request.agent_ref ?? null,
    included,
    excluded: [...excludedItems, ...budgeted.excluded],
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
      source_identities: included.map((item) => ({
        layer_id: item.layer_id,
        source_ref: item.source_ref,
        version_ref: item.version_ref,
        content_identity: item.content_identity,
        provenance: copyProvenance(item.provenance),
      })),
    },
    budget: {
      requested: { ...request.budget },
      accounting: budgeted.accounting,
    },
    constraints: {
      read_only: true,
      does_not_authorize: true,
      does_not_change_readiness: true,
      does_not_change_work_state: true,
      does_not_promote_memory: true,
    },
  };
  const resolutionHash = contentAddress(stableStringify(core));
  const resolved = {
    resolution_id: `context-resolution-${resolutionHash.slice('sha256:'.length)}`,
    ...core,
  };
  const resolutionCheck = validateResolvedContext(resolved);
  if (!resolutionCheck.ok) {
    throw resolverError(
      CONTEXT_RESOLVER_ERROR_CODES.RESOLUTION_INVALID,
      `ResolvedContext failed contract validation: ${resolutionCheck.reason}`,
    );
  }
  return resolved;
}
