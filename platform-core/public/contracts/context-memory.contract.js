// CREATIO-CORE-05 — Context + Memory Contract (Platform Core)
// ============================================================================
// Defines how context is requested, resolved from hierarchical sources,
// and how memory lifecycle stages are represented — without becoming a
// storage engine, database schema, or provider-specific persistence.
// Neutral to implementation adapter; preserves CORE-02 provenance + CORE-03
// precedence/isolation; consumes CORE-04 agent result contract.
// ============================================================================

export const CONTEXT_LAYER_ORDER = Object.freeze([
  'platform-core',
  'studio-intelligence',
  'vertical',
  'client-workspace',
  'project',
  'task',
]);

export const CONTEXT_RESOLUTION_STATUS = Object.freeze({
  READY: 'ready',
  BLOCKED: 'blocked',
});

export const CONTEXT_MEMORY_ERROR_CODES = Object.freeze({
  REQUEST_INVALID: 'CREATIO_OS_CONTEXT_REQUEST_INVALID',
  RESOLVED_CONTEXT_INVALID: 'CREATIO_OS_RESOLVED_CONTEXT_INVALID',
  MEMORY_REQUEST_INVALID: 'CREATIO_OS_MEMORY_REQUEST_INVALID',
  MEMORY_VIEW_INVALID: 'CREATIO_OS_MEMORY_VIEW_INVALID',
  EXECUTION_BINDING_INVALID: 'CREATIO_OS_EXECUTION_CONTEXT_BINDING_INVALID',
});

export const INSTITUTIONAL_MEMORY_STATUS = Object.freeze({
  READY: 'ready',
  ATTENTION: 'attention',
});

const isPlainObject = (value) => (
  value !== null
  && typeof value === 'object'
  && !Array.isArray(value)
);

const isNonEmptyString = (value) => (
  typeof value === 'string' && value.trim().length > 0
);

const isPositiveInteger = (value) => (
  Number.isInteger(value) && value > 0
);

const fail = (reason) => ({ ok: false, reason });

function isSemanticTarget(value) {
  if (!isNonEmptyString(value)) return false;
  if (value.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(value)) return false;
  const parts = value.replace(/\\/g, '/').split('/');
  return !parts.some((part) => part === '' || part === '.' || part === '..');
}

export function validateContextRequest(request) {
  if (!isPlainObject(request)) return fail('request must be an object');
  for (const field of ['request_id', 'client_slug', 'task_ref', 'declared_at', 'provenance_ref']) {
    if (!isNonEmptyString(request[field])) return fail(field + ' must be a non-empty string');
  }
  if (request.client_slug.startsWith('/') || request.client_slug.includes('..')) {
    return fail('client_slug must be semantic and must not be a path');
  }
  if (request.project_ref != null && !isNonEmptyString(request.project_ref)) {
    return fail('project_ref must be a non-empty string when provided');
  }
  if (request.agent_ref != null && !isNonEmptyString(request.agent_ref)) {
    return fail('agent_ref must be a non-empty string when provided');
  }
  if (!Array.isArray(request.declared_layers) || request.declared_layers.length === 0) {
    return fail('declared_layers must be a non-empty array');
  }
  const layerSet = new Set();
  for (const layer of request.declared_layers) {
    if (!CONTEXT_LAYER_ORDER.includes(layer)) return fail('unknown declared layer: ' + layer);
    if (layerSet.has(layer)) return fail('duplicate declared layer: ' + layer);
    layerSet.add(layer);
  }
  if (!Array.isArray(request.sources)) return fail('sources must be an array');
  const sourceRefs = new Set();
  for (const [index, source] of request.sources.entries()) {
    if (!isPlainObject(source)) return fail('sources[' + index + '] must be an object');
    for (const forbiddenField of [
      'path',
      'relative_path',
      'absolute_path',
      'file_path',
      'fs_path',
      'instanceRoot',
      'instance_root',
      'provider_local_id',
    ]) {
      if (Object.prototype.hasOwnProperty.call(source, forbiddenField)) {
        return fail('sources[' + index + '] must not contain physical/provider locator field ' + forbiddenField);
      }
    }
    if (!CONTEXT_LAYER_ORDER.includes(source.layer_id)) {
      return fail('sources[' + index + '].layer_id is invalid');
    }
    if (!layerSet.has(source.layer_id)) {
      return fail('sources[' + index + '] references undeclared layer ' + source.layer_id);
    }
    if (!isNonEmptyString(source.source_ref)) return fail('sources[' + index + '].source_ref is required');
    if (sourceRefs.has(source.source_ref)) return fail('duplicate source_ref: ' + source.source_ref);
    sourceRefs.add(source.source_ref);
    if (!isNonEmptyString(source.version_ref)) return fail('sources[' + index + '].version_ref is required');
    if (!isPlainObject(source.provenance)) return fail('sources[' + index + '].provenance is required');
    for (const field of ['observed_at', 'observer', 'evidence_ref']) {
      if (!isNonEmptyString(source.provenance[field])) {
        return fail('sources[' + index + '].provenance.' + field + ' is required');
      }
    }
    if (source.semantic_key != null && !isNonEmptyString(source.semantic_key)) {
      return fail('sources[' + index + '].semantic_key must be a non-empty string when provided');
    }
    if (source.lifecycle != null && !['current', 'stale', 'superseded'].includes(source.lifecycle)) {
      return fail('sources[' + index + '].lifecycle must be current, stale, or superseded');
    }
    if (source.specializes != null) {
      if (!isPlainObject(source.specializes)) return fail('sources[' + index + '].specializes must be an object');
      if (!CONTEXT_LAYER_ORDER.includes(source.specializes.target_layer)) {
        return fail('sources[' + index + '].specializes.target_layer is invalid');
      }
      if (!isNonEmptyString(source.specializes.target_source_ref) || !isNonEmptyString(source.specializes.reason)) {
        return fail('sources[' + index + '].specializes requires target_source_ref and reason');
      }
    }
  }
  if (!isPlainObject(request.context_requirements)) {
    return fail('context_requirements must be an object');
  }
  if (!isPlainObject(request.budget)) return fail('budget must be an object');
  for (const field of ['max_layers', 'max_items_per_layer', 'max_total_items', 'max_total_bytes']) {
    if (!isPositiveInteger(request.budget[field])) return fail('budget.' + field + ' must be a positive integer');
  }
  return { ok: true };
}

export function validateResolvedContext(resolved) {
  if (!isPlainObject(resolved)) return fail('resolved context must be an object');
  if (!isNonEmptyString(resolved.resolution_id)) return fail('resolution_id is required');
  if (!Object.values(CONTEXT_RESOLUTION_STATUS).includes(resolved.status)) {
    return fail('status must be ready or blocked');
  }
  if (!isNonEmptyString(resolved.client_slug)) return fail('client_slug is required');
  if (!isNonEmptyString(resolved.task_ref)) return fail('task_ref is required');
  for (const field of ['included', 'excluded', 'stale', 'superseded', 'conflicts', 'rejected', 'precedence_log']) {
    if (!Array.isArray(resolved[field])) return fail(field + ' must be an array');
  }
  if (!isPlainObject(resolved.provenance)) return fail('provenance must be an object');
  if (!isPlainObject(resolved.budget)) return fail('budget must be an object');
  if (!isPlainObject(resolved.budget.accounting)) return fail('budget.accounting must be an object');
  return { ok: true };
}

export function validateInstitutionalMemoryRequest(request) {
  if (!isPlainObject(request)) return fail('memory request must be an object');
  for (const field of ['request_id', 'client_slug', 'task_ref', 'declared_at', 'provenance_ref']) {
    if (!isNonEmptyString(request[field])) return fail(field + ' must be a non-empty string');
  }
  if (request.client_slug.startsWith('/') || request.client_slug.includes('..')) {
    return fail('client_slug must be semantic and must not be a path');
  }
  if (!Array.isArray(request.semantic_targets) || request.semantic_targets.length === 0) {
    return fail('semantic_targets must be a non-empty array');
  }
  const targets = new Set();
  for (const [index, target] of request.semantic_targets.entries()) {
    if (!isSemanticTarget(target)) return fail('semantic_targets[' + index + '] is invalid');
    if (targets.has(target)) return fail('duplicate semantic_target: ' + target);
    targets.add(target);
  }
  if (!Array.isArray(request.candidate_refs)) return fail('candidate_refs must be an array');
  const candidateRefs = new Set();
  for (const [index, candidateRef] of request.candidate_refs.entries()) {
    if (!isNonEmptyString(candidateRef)) return fail('candidate_refs[' + index + '] must be a non-empty string');
    if (candidateRefs.has(candidateRef)) return fail('duplicate candidate_ref: ' + candidateRef);
    candidateRefs.add(candidateRef);
  }
  if (!isPlainObject(request.budget)) return fail('budget must be an object');
  for (const field of [
    'max_targets',
    'max_candidates',
    'max_records_per_target',
    'max_total_records',
    'max_total_bytes',
    'max_scan_records',
  ]) {
    if (!isPositiveInteger(request.budget[field])) return fail('budget.' + field + ' must be a positive integer');
  }
  if (request.semantic_targets.length > request.budget.max_targets) {
    return fail('semantic_targets exceeds budget.max_targets');
  }
  if (request.candidate_refs.length > request.budget.max_candidates) {
    return fail('candidate_refs exceeds budget.max_candidates');
  }
  return { ok: true };
}

export function validateInstitutionalMemoryView(view) {
  if (!isPlainObject(view)) return fail('institutional memory view must be an object');
  if (!isNonEmptyString(view.view_id)) return fail('view_id is required');
  if (!Object.values(INSTITUTIONAL_MEMORY_STATUS).includes(view.status)) {
    return fail('status must be ready or attention');
  }
  if (!isNonEmptyString(view.client_slug)) return fail('client_slug is required');
  if (!isNonEmptyString(view.task_ref)) return fail('task_ref is required');
  for (const field of ['targets', 'candidates', 'rejected']) {
    if (!Array.isArray(view[field])) return fail(field + ' must be an array');
  }
  if (!isPlainObject(view.provenance)) return fail('provenance must be an object');
  if (!isPlainObject(view.budget) || !isPlainObject(view.budget.accounting)) {
    return fail('budget.accounting must be an object');
  }
  return { ok: true };
}

export function validateExecutionContextBinding(binding) {
  if (!isPlainObject(binding)) return fail('execution context binding must be an object');
  if (binding.binding_version !== 'p6-wu4/v1') return fail('binding_version must be p6-wu4/v1');
  for (const field of ['binding_id', 'client_slug', 'task_ref', 'resolution_id']) {
    if (!isNonEmptyString(binding[field])) return fail(field + ' must be a non-empty string');
  }
  if (!Array.isArray(binding.selected)) return fail('selected must be an array');
  for (const [index, item] of binding.selected.entries()) {
    if (!isPlainObject(item)) return fail('selected[' + index + '] must be an object');
    for (const field of ['layer_id', 'source_ref', 'version_ref', 'content_identity']) {
      if (!isNonEmptyString(item[field])) return fail('selected[' + index + '].' + field + ' must be a non-empty string');
    }
    if (typeof item.content !== 'string') return fail('selected[' + index + '].content must be a string');
    if (!isPlainObject(item.provenance)) return fail('selected[' + index + '].provenance must be an object');
  }
  if (!isPlainObject(binding.provenance)) return fail('provenance must be an object');
  if (!isPlainObject(binding.constraints)) return fail('constraints must be an object');
  for (const field of [
    'read_only',
    'do_not_authorize',
    'do_not_select_provider',
    'do_not_select_adapter',
    'do_not_change_work_state',
    'do_not_promote_memory',
    'do_not_publish',
    'do_not_spend',
    'do_not_create_connectors',
  ]) {
    if (binding.constraints[field] !== true) return fail('constraints.' + field + ' must be true');
  }
  return { ok: true };
}

const ContextMemoryContract = {
  contract_id: 'creatio-core-05-context-memory',
  version: '0.1.0-experimental',
  status: 'experimental',

  // === 1. Context request (task/agent declares needs) ===
  context_request: {
    required: true,
    identity: 'request_id + task_ref + agent_ref + declared_at',
    fields: {
      client_slug: { required: true, description: 'semantic client identity; never an absolute filesystem path' },
      task_ref: { required: true, description: 'opaque task reference (declarative only)' },
      project_ref: { required: false, description: 'optional semantic project reference' },
      agent_ref: { required: false, description: 'agent consuming (context-memory.agent.yaml)' },
      declared_layers: {
        required: true,
        description: 'ordered layer references selected: platform-core, studio-intelligence, vertical, client-workspace, project, task',
      },
      sources: { required: true, description: 'explicit semantic source declarations; resolver scanning is forbidden' },
      context_requirements: { required: true, description: 'semantic retrieval needs; provider-neutral' },
      budget: { required: true, description: 'inline ContextBudget hard boundary for deterministic selection' },
      provenance_ref: { required: true, description: 'reference to source evidence (not embedded)' },
    },
  },

  // === 2. Context source identity (layer + version + provenance) ===
  source_identity: {
    identity: 'layer_id + source_ref + version_ref + provenance_tuple',
    layer_order: CONTEXT_LAYER_ORDER,
    fields: {
      layer_id: { required: true, enum: ['platform-core', 'studio-intelligence', 'vertical', 'client-workspace', 'project', 'task'] },
      source_ref: { required: true, description: 'opaque reference to registry entry / contract / evidence (NOT embedded content)' },
      version_ref: { required: true, description: 'version identifier (e.g., 0.1.0-experimental)' },
      provenance: {
        required: true,
        preserved_from_core_02: true,
        fields: ['observed_at', 'observer', 'evidence_ref', 'fingerprint'],
        description: 'provenance tuple preserved; never rewritten; points to evidence/source record',
      },
      content_identity: { required: false, description: 'sha256:<64hex> of source content at observation (optional; null for reference sources)' },
    },
  },

  // === 3. Inspectable resolved context (what was included/excluded/superseded/stale/conflict/rejected + why) ===
  resolved_context: {
    required: true,
    identity: 'resolution_id + task_ref + declared_at + layer_order_result',
    mutation_policy: 'read_only_after_resolution; new_resolution_required_for_change',
    fields: {
      resolution_id: { required: true },
      included: {
        required: true,
        description: 'items from declared layers that passed budget + conflict + freshness checks',
        items: [{ layer_id: 'string', source_ref: 'string', version_ref: 'string', reason_included: 'string' }],
      },
      excluded: {
        required: true,
        description: 'items excluded and why (budget exceeded, layer not declared, not relevant)',
        items: [{ layer_id: 'string', source_ref: 'string', reason_excluded: 'string' }],
      },
      superseded: {
        required: true,
        description: 'older versions replaced by newer promoted versions at same identity',
        items: [{ layer_id: 'string', source_ref: 'string', superseded_by_ref: 'string', reason: 'string' }],
      },
      stale: {
        required: true,
        description: 'items whose version is older than a newer reference with same identity',
        items: [{ layer_id: 'string', source_ref: 'string', newer_version_ref: 'string', reason: 'string' }],
      },
      conflicts: {
        required: true,
        description: 'conflicting facts from different sources at same layer; NOT silently resolved',
        items: [{ layer_id: 'string', source_ref_a: 'string', source_ref_b: 'string', conflict_type: 'string', reason: 'string' }],
      },
      rejected: {
        required: true,
        description: 'items rejected by policy (client isolation violation, silent mutation, provider coupling, etc.)',
        items: [{ layer_id: 'string', source_ref: 'string', rejection_reason: 'string', policy_ref: 'string' }],
      },
      precedence_log: {
        required: true,
        description: 'explicit override record (explicit_reference only; silent mutation rejected)',
        items: [{ target_layer: 'string', override_source_ref: 'string', reason: 'string', applied_at: 'ISO-8601' }],
      },
      client_slug: {
        required: true,
        description: 'semantic client identity verified against internal instanceRoot; no physical path exposed',
      },
      project_ref: { required: false, description: 'semantic project reference' },
      task_ref: { required: true, description: 'semantic task reference' },
      dependency_order_valid: { required: true, type: 'boolean', description: 'acyclic layer order verified' },
      provenance_preserved: { required: true, type: 'boolean', description: 'all provenance tuples preserved per source_identity' },
    },
  },

  // === 4. Precedence (explicit override; silent mutation forbidden) ===
  precedence: {
    required: true,
    description: 'higher-layer specialization of shared context must be explicit',
    policy: 'explicit_reference_only',
    rejected: ['silent_mutation', 'implicit_override', 'embedded_client_rewrite', 'shadow_replication'],
    rules: [
      'shared_context_may_be_specialized_by_lower_layer',
      'specialization_requires_explicit_reference_in_precedence_log',
      'same_identity_conflict_fails_deterministically',
      'client_workspace_content_never_overrides_shared_context_silently',
    ],
  },

  // === 5. Client-workspace isolation (one independent workspace = one client) ===
  client_isolation: {
    required: true,
    description: 'resolution for one workspace never silently resolves from another',
    rules: [
      'instance_root_is_internal_only',
      'resolved_context_never_exposes_physical_paths',
      'registry_never_references_clients_content',
      'resolution_for_workspace_A_never_reads_workspace_B_content',
    ],
    invariant: 'client_workspace_ref points to exactly one independent workspace; content never crosses workspace boundary',
  },

  // === 6. Memory lifecycle (5 stages; no automatic persistence) ===
  memory_lifecycle: {
    stages: {
      observation: { description: 'raw capture; not durable; points to source record / adapter', required_fields: ['observed_at', 'observer', 'source_ref', 'evidence_ref'] },
      evidence: { description: 'validated observation tied to source record; immutable', required_fields: ['evidence_ref', 'source_record_id', 'interpretation_id', 'observed_at'] },
      decision: { description: 'human/policy judgment (approve/reject/request-change/supersede); separate from promotion', required_fields: ['subject_ref', 'actor', 'decision_type', 'rationale', 'created_at'] },
      candidate: { description: 'proposed canonical context document; NEVER canonical; promotion requires approval + promotion record', required_fields: ['candidate_id', 'semantic_target', 'content_identity', 'author', 'state', 'evidence_refs', 'created_at'] },
      promoted: { description: 'durable knowledge after explicit gated promotion; immutable promotion record binds', required_fields: ['promotion_id', 'candidate_id', 'content_identity', 'approval_id', 'target', 'prior_content_identity', 'promoted_at'] },
    },
    promotion_gate: {
      required: true,
      description: 'promotion to durable requires approval + promotion record; never automatic',
      fields: ['approval_id', 'candidate_content_identity', 'target_path', 'prior_content_identity', 'promoted_at'],
    },
    auto_persist_rejected: true,
    invariant: 'every agent output is observation/evidence at best; durable promotion requires gate',
  },

  // === 7. Controlled promotion (explicit, inspectable, gated) ===
  promotion_gate: {
    required: true,
    description: 'promotion to durable knowledge must be explicit and inspectable',
    fields: {
      approval_ref: { required: true, description: 'approval binding to exact content_identity' },
      promotion_ref: { required: true, description: 'promotion record (immutable; binds candidate + approval + target + prior)' },
      promotion_policy: { required: true, enum: ['explicit_approval_required', 'promoted_by_owner_only', 'no_silent_promotion'] },
      forbidden: ['auto_promote', 'silent_rewrite', 'embedded_promotion_without_approval'],
    },
  },

  // === 8. Conflict / freshness (represent; never silently choose) ===
  conflict_freshness: {
    required: true,
    fields: {
      conflicts: { required: true, description: 'incompatible facts from different sources at same identity/layer; presented with reason' },
      stale: { required: true, description: 'older version superseded by newer with same identity; presented with newer_ref' },
      superseded: { required: true, description: 'older promotion replaced; presented with new promotion_ref' },
      resolution_policy: { required: true, enum: ['fail_deterministic', 'represent_in_resolved', 'require_explicit_resolution'], description: 'must not silently choose incompatible facts' },
    },
    invariant: 'conflicting or stale facts must appear in conflicts/stale/superseded; resolved_context must not silently eliminate them',
  },

  // === 9. Provenance (preserve existing model) ===
  provenance: {
    required: true,
    preserved_from: 'CORE-02 (source-record + evidence-observation + decision + promotion-record)',
    preserved_fields: ['observed_at', 'observer', 'evidence_ref', 'fingerprint'],
    promotion_binding: 'promotion record binds candidate_id + content_identity + approval_id + target + prior_content_identity + promoted_at; never rewritten',
    invariant: 'provenance tuple intact per source_identity; promotion record immutable; no embedded rewrite',
  },

  // === 10. Selectivity / context budgeting (no dump) ===
  context_budget: {
    required: true,
    fields: {
      max_layers: { required: true, type: 'integer', description: 'max hierarchy layers to include' },
      max_items_per_layer: { required: true, type: 'integer', description: 'max items selected per layer' },
      max_total_items: { required: true, type: 'integer', description: 'max selected items across all layers' },
      max_total_bytes: { required: true, type: 'integer', description: 'max selected UTF-8 payload bytes across all layers' },
      selection_criteria: { required: true, description: 'relevance criteria (neutral; not domain-specific)' },
      selected_items: { required: true, description: 'only selected items present in resolved_context (no full history embed)' },
    },
    invariant: 'resolved_context contains only selected_items within budget; full history never embedded',
  },

  // === 11. Storage boundary (neutral; no DB/vector/embedding prematurely) ===
  storage_boundary: {
    required: true,
    description: 'retrieval/persistence interfaces declared; no engine/vendor named',
    interface: {
      retrieve: { required: true, description: 'neutral retrieval by layer + source_ref + budget' },
      persist: { required: true, description: 'neutral persistence of durable memory records by stage' },
      observe: { required: true, description: 'neutral observation capture' },
    },
    forbidden: ['database_engine_named', 'vector_database', 'embedding_engine', 'provider_specific_storage', 'cloud_specific_persistence'],
    invariant: 'interface neutral; implementation adapter selects engine independently of contract',
  },

  // === 12. Agent relationship (consumes subsystem; not store) ===
  agent_relationship: {
    required: true,
    description: 'Context & Memory Agent consumes this subsystem; not memory store',
    agent_ref: 'context-memory.agent.yaml',
    agent_status: 'declared-not-implemented',
    agent_capabilities: ['knowledge.retrieval', 'knowledge.integration', 'knowledge.provenance-preservation'],
    agent_input_context: ['task_context', 'project_context', 'evidence_context', 'agent_result_evidence'],
    agent_output_contract_ref: 'agents/contracts/agent-result.contract.mjs',
    invariant: 'agent does not own persistence architecture; persistence defined by this contract/registry',
  },

  // === Rejected models (independent challenge embedded) ===
  rejected_models: [
    'generic_di_container',
    'embedded_client_content_in_core',
    'silent_mutation_of_context',
    'auto_promotion_to_durable',
    'full_history_load_without_budget',
    'provider_specific_storage_engine',
    'database_engine_named_in_contract',
    'embedding_engine_named_in_contract',
    'vector_database_coupled',
    'agent_owns_persistence_architecture',
    'non_deterministic_resolution',
    'hidden_precedence_without_log',
  ],
};

export default ContextMemoryContract;
