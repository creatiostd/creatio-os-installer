// CREATIO-CORE-03 — Resolution / Composition Contract (Platform Core)
// ============================================================================
// Defines how shared capabilities are resolved into a deterministic execution
// context without a generic DI container, plugin framework, or package manager.
// Vendor-neutral; minimal; buildable from CORE-02 registry/manifest contracts.
//
// Boundaries (binding):
// - One resolved state is inspectable (no hidden mutation after resolution).
// - Client workspace (clients/) never referenced by registry or resolver.
// - Studio / Vertical / Agent System are declared sources, NOT embedded.
// - Overrides must be explicit (explicit_reference); silent mutation rejected.
// - Source-of-truth is declaration (registry entry + contract), not runtime scan.
// ============================================================================

const ResolutionCompositionContract = {
  contract_id: 'creatio-core-03-resolution-composition',
  version: '0.1.0-experimental',
  status: 'experimental',

  identity_model: {
    resource_identity: 'bundle_id + domain + version_ref (from manifest)',
    duplicate_identity_policy: 'fail_on_duplicate_bundle_id_within_composition',
    provenance_identity: 'adapter_ref + source_ref tuple preserved from CORE-02',
  },

  source_resolution: {
    registry_source: 'resources/creatio-core/registries/composition-registry.yaml (extends CORE-02)',
    contract_reference: 'platform-core/public/contracts/distribution-manifest.contract.js',
    loader_policy: 'explicit_declaration_only; no filesystem_scan; no_network_fetch',
    source_of_truth: 'registry declaration + manifest contract, NOT installed filesystem',
  },

  precedence: {
    domain_order: ['platform-core', 'agent-system', 'studio-intelligence', 'vertical'],
    precedence_rule: 'lower_layer_first; explicit_dependency_edge_overrides_default_order',
    client_context: 'one_client_workspace_only; isolated; never written to clients/ by core',
  },

  deterministic_ordering: {
    method: 'topological_sort_over_explicit_dependency_edges; acyclic enforced',
    tie_break: 'domain_order_fixed; same_domain_by_bundle_id_lex',
    determinism_check: 'same_declaration_bytes => same_order => same_resolved_state',
  },

  compatibility: {
    version_constraint_syntax: '>=X.Y.Z as declared in dependency_edges',
    missing_capability_policy: 'strict => fail; loose => reference_only (no embed)',
    conflict_policy: 'duplicate_identity => fail; incompatible_version => fail_on_strict',
  },

  conflicts: {
    duplicate_identity: 'fail (bundle_id + domain collision within composition)',
    domain_cross_contamination: 'fail (bundle claims wrong domain per contract)',
    shadow_replication: 'fail (rejected integration modes per CORE-02)',
    silent_mutation: 'fail (only explicit_reference allowed; no implicit rewrite; no embedded client mutation)',
  },

  provenance: {
    preserved_fields: ['observed_at', 'observer', 'evidence_ref', 'fingerprint'],
    provenance_in_resolved_state: 'included_per_bundle; never_rewritten',
    client_isolation_provenance: 'client_workspace_path_recorded_separately; not_in_bundle_provenance',
  },

  composition_boundaries: {
    boundary_layers: ['platform-core', 'agent-system', 'studio-intelligence', 'vertical', 'client-workspace', 'project', 'task'],
    isolated_client_workspace: true, // clients/ never inside composition registry; one independent workspace per client
    client_context: 'one_client_workspace_only; isolated; never embedded; declarative_reference_only',
    project_context: 'declarative_reference_only (not embedded)',
    task_context: 'declarative_reference_only (not embedded)',
  },

  inspectable_resolved_state: {
    required: true,
    shape: {
      composition_id: 'string',
      layers_resolved: ['platform-core', 'agent-system', 'studio-intelligence', 'vertical'],
      bundles_in_order: [{bundle_id: 'string', domain: 'string', version_ref: 'string', provenance: 'object'}],
      client_workspace_ref: 'string (path reference, never content)',
      project_ref: 'string',
      task_ref: 'string',
      dependency_order_valid: 'boolean',
      missing_capabilities: ['string'],
      conflicts: ['string'],
      provenance_preserved: 'boolean',
    },
    mutation_policy: 'read_only_after_resolution; override requires new_resolution',
  },

  rejected_models: [
    'generic_dependency_injection_container',
    'full_abstract_plugin_framework',
    'package_manager_with_shadow_install',
    'client_context_contamination_by_core',
    'silent_mutation_of_bundle_content',
  ],
};

export default ResolutionCompositionContract;
