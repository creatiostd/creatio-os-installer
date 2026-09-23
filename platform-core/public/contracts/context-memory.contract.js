// CREATIO-CORE-05 — Context + Memory Contract (Platform Core)
// ============================================================================
// Defines how context is requested, resolved from hierarchical sources,
// and how memory lifecycle stages are represented — without becoming a
// storage engine, database schema, or provider-specific persistence.
// Neutral to implementation adapter; preserves CORE-02 provenance + CORE-03
// precedence/isolation; consumes CORE-04 agent result contract.
// ============================================================================

const ContextMemoryContract = {
  contract_id: 'creatio-core-05-context-memory',
  version: '0.1.0-experimental',
  status: 'experimental',

  // === 1. Context request (task/agent declares needs) ===
  context_request: {
    required: true,
    identity: 'request_id + task_ref + agent_ref + declared_at',
    fields: {
      task_ref: { required: true, description: 'opaque task reference (declarative only)' },
      agent_ref: { required: false, description: 'agent consuming (context-memory.agent.yaml)' },
      declared_layers: {
        required: true,
        description: 'ordered layer references selected: platform-core, studio-intelligence, vertical, client-workspace, project, task',
      },
      declared_capabilities: { required: false, description: 'capability identifiers requested (neutral)' },
      budget_ref: { required: true, description: 'reference to ContextBudget (selectivity guard)' },
      provenance_ref: { required: true, description: 'reference to source evidence (not embedded)' },
    },
  },

  // === 2. Context source identity (layer + version + provenance) ===
  source_identity: {
    identity: 'layer_id + source_ref + version_ref + provenance_tuple',
    layer_order: ['platform-core', 'studio-intelligence', 'vertical', 'client-workspace', 'project', 'task'],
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
      client_workspace_ref: {
        required: true,
        description: 'path reference to independent client workspace (string only; NEVER content)',
        invariant: 'must be path only; must not contain clients/ content; must refer to exactly one client',
      },
      project_ref: { required: false, description: 'declarative project reference (path string)' },
      task_ref: { required: true, description: 'declarative task reference (path/string)' },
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
      'client_workspace_ref_is_string_path_only',
      'clients/ content never embedded in resolved_context',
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
