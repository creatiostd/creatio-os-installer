// Phase 5 / P5-WU4 — accepted read-only execution context binding dependency.
//
// Execution Control may consume a validated ResolvedContext as an execution
// input, but this module grants no authorization, routing, provider, Work,
// publication, spend, connector, or canonical-memory authority.

import {
  CONTEXT_MEMORY_ERROR_CODES,
  CONTEXT_RESOLUTION_STATUS,
  validateExecutionContextBinding,
  validateResolvedContext,
} from '../../platform-core/public/contracts/context-memory.contract.js';
import { contentAddress, isContentAddress } from '../../platform-core/public/types/identity.js';

export const EXECUTION_CONTEXT_BINDING_ERROR_CODES = Object.freeze({
  ...CONTEXT_MEMORY_ERROR_CODES,
  WRONG_CLIENT: 'CREATIO_OS_EXECUTION_CONTEXT_WRONG_CLIENT',
  NOT_READY: 'CREATIO_OS_EXECUTION_CONTEXT_NOT_READY',
  STALE: 'CREATIO_OS_EXECUTION_CONTEXT_STALE',
  SUPERSEDED: 'CREATIO_OS_EXECUTION_CONTEXT_SUPERSEDED',
  CONFLICT: 'CREATIO_OS_EXECUTION_CONTEXT_CONFLICT',
  REJECTED: 'CREATIO_OS_EXECUTION_CONTEXT_REJECTED',
  LOCATOR_LEAK: 'CREATIO_OS_EXECUTION_CONTEXT_LOCATOR_LEAK',
  CONTENT_IDENTITY_MISMATCH: 'CREATIO_OS_EXECUTION_CONTEXT_CONTENT_IDENTITY_MISMATCH',
});

const FORBIDDEN_LOCATOR_FIELDS = new Set([
  'path',
  'relative_path',
  'absolute_path',
  'file_path',
  'fs_path',
  'fs_key',
  'instanceRoot',
  'instance_root',
  'provider_id',
  'provider_local_id',
  'runtime_id',
  'materialized_root',
]);

function bindingError(code, message, detail = undefined) {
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

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

function assertNoLocatorFields(value, path = 'resolved_context') {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      assertNoLocatorFields(value[index], `${path}[${index}]`);
    }
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_LOCATOR_FIELDS.has(key)) {
      throw bindingError(
        EXECUTION_CONTEXT_BINDING_ERROR_CODES.LOCATOR_LEAK,
        'resolved context contains a forbidden physical/provider/runtime locator field',
        { field: key, location: path },
      );
    }
    // Selected payload content is opaque text. Locator-shaped text inside the
    // payload is not caller authority; only structured locator fields are banned.
    if (key !== 'content') assertNoLocatorFields(child, `${path}.${key}`);
  }
}

function assertSelectedItem(item, index) {
  if (!item || typeof item !== 'object') {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
      `resolved context included[${index}] must be an object`,
    );
  }
  for (const field of ['layer_id', 'source_ref', 'version_ref', 'content_identity']) {
    if (typeof item[field] !== 'string' || item[field].length === 0) {
      throw bindingError(
        EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
        `resolved context included[${index}].${field} must be a non-empty string`,
      );
    }
  }
  if (typeof item.content !== 'string') {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
      `resolved context included[${index}].content must be a string`,
    );
  }
  if (!isContentAddress(item.content_identity) || contentAddress(item.content) !== item.content_identity) {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.CONTENT_IDENTITY_MISMATCH,
      'selected context content does not match its content identity',
      { source_ref: item.source_ref },
    );
  }
  if (!item.provenance || typeof item.provenance !== 'object' || Array.isArray(item.provenance)) {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
      `resolved context included[${index}].provenance must be an object`,
    );
  }
}

export function buildExecutionContextBinding({ resolvedContext, clientSlug }) {
  const checked = validateResolvedContext(resolvedContext);
  if (!checked.ok) {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
      'invalid ResolvedContext: ' + checked.reason,
    );
  }
  if (resolvedContext.client_slug !== clientSlug) {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.WRONG_CLIENT,
      'ResolvedContext client_slug does not match the admitted client',
      { expected: clientSlug, provided: resolvedContext.client_slug },
    );
  }
  if (resolvedContext.status !== CONTEXT_RESOLUTION_STATUS.READY) {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.NOT_READY,
      'ResolvedContext is not ready for execution',
      { status: resolvedContext.status },
    );
  }
  if (resolvedContext.stale.length > 0) {
    throw bindingError(EXECUTION_CONTEXT_BINDING_ERROR_CODES.STALE, 'ResolvedContext contains stale context');
  }
  if (resolvedContext.superseded.length > 0) {
    throw bindingError(EXECUTION_CONTEXT_BINDING_ERROR_CODES.SUPERSEDED, 'ResolvedContext contains superseded context');
  }
  if (resolvedContext.conflicts.length > 0) {
    throw bindingError(EXECUTION_CONTEXT_BINDING_ERROR_CODES.CONFLICT, 'ResolvedContext contains unresolved conflicts');
  }
  if (resolvedContext.rejected.length > 0) {
    throw bindingError(EXECUTION_CONTEXT_BINDING_ERROR_CODES.REJECTED, 'ResolvedContext contains rejected context');
  }

  assertNoLocatorFields(resolvedContext);
  resolvedContext.included.forEach(assertSelectedItem);

  const core = {
    binding_version: 'p6-wu4/v1',
    client_slug: resolvedContext.client_slug,
    task_ref: resolvedContext.task_ref,
    project_ref: resolvedContext.project_ref ?? null,
    agent_ref: resolvedContext.agent_ref ?? null,
    resolution_id: resolvedContext.resolution_id,
    selected: resolvedContext.included.map((item) => ({
      layer_id: item.layer_id,
      source_ref: item.source_ref,
      version_ref: item.version_ref,
      content_identity: item.content_identity,
      semantic_key: item.semantic_key ?? null,
      provenance: canonicalize(item.provenance),
      content: item.content,
    })),
    provenance: {
      request_id: resolvedContext.provenance.request_id ?? null,
      provenance_ref: resolvedContext.provenance.provenance_ref ?? null,
      declared_at: resolvedContext.provenance.declared_at ?? null,
      source_identities: canonicalize(resolvedContext.included.map((item) => ({
        layer_id: item.layer_id,
        source_ref: item.source_ref,
        version_ref: item.version_ref,
        content_identity: item.content_identity,
        provenance: item.provenance,
      }))),
    },
    constraints: {
      read_only: true,
      do_not_authorize: true,
      do_not_select_provider: true,
      do_not_select_adapter: true,
      do_not_change_work_state: true,
      do_not_promote_memory: true,
      do_not_publish: true,
      do_not_spend: true,
      do_not_create_connectors: true,
    },
  };
  const bindingId = contentAddress(stableStringify(core));
  const binding = {
    ...core,
    binding_id: `context-binding-${bindingId.slice('sha256:'.length)}`,
  };
  const bindingCheck = validateExecutionContextBinding(binding);
  if (!bindingCheck.ok) {
    throw bindingError(
      EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
      'execution context binding failed contract validation: ' + bindingCheck.reason,
    );
  }
  return deepFreeze(binding);
}
