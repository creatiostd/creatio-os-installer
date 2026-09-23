// CREATIO-CORE-02 — Distribution Foundation (Production primitives)
// ============================================================================
// Only foundational primitives required for future resolution/composition.
// Not a package manager; not a full install/update runtime; not a plugin framework.
// Reuses provenance tuple from source-record.contract.js / repository-sources.yaml.

const DistributionFoundation = {
  identity: 'creatio-core-02-distribution-foundation',
  version_ref: '0.1.0-experimental',
  status: 'experimental',

  // Source of truth for bundle identity / dependency / provenance
  registry_path: 'resources/creatio-core/registries/distribution-registry.yaml',
  // Source of truth for resolution rules (deterministic, not full runtime)
  resolver_path: 'resources/creatio-core/resolver/distribution-resolver.md',
  // Contract declaring required fields and constraints
  contract_path: 'platform-core/public/contracts/distribution-manifest.contract.js',

  ownership: {
    platform_core: 'registry + contract + resolver rules + provenance primitives',
    studio_layer: 'consumes by reference; does not own registry',
    vertical: 'composes by explicit dependency edges',
    client_workspace: 'independent; never overwritten by registry resolution',
  },

  // Integration semantics (from repository-sources.yaml, preserved)
  allowed_integration_modes: ['reference-only', 'adapter', 'vendored', 'native-reimplementation', 'extracted-pattern'],
  forbidden_integration_modes: ['fork', 'mirror', 'clone', 'replication', 'shadow'],

  // Minimal primitives implemented now
  primitives: [
    'bundle_identity_declaration',      // manifest contract fields
    'domain_separation',                // platform-core | studio-layer | vertical
    'explicit_dependency_edges',        // structured, named, acyclic
    'provenance_fingerprint_format',    // sha256:<64hex>
    'override_policy_explicit_only',    // explicit_reference | none; never shadow
    'deterministic_resolution_rules',   // resolver.md (10 rules)
    'client_isolation_invariant',       // registry never references clients/
  ],

  // Deliberate omissions (not overengineering)
  omissions: [
    'full_install_update_runtime',
    'client_customization_mechanism',
    'generic_plugin_framework_layer',
    'shadow_replication_mode',
    'complete_version_comparison_engine',
  ],
};

module.exports = DistributionFoundation;
