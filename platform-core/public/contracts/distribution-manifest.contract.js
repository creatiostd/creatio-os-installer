// W10 — Distribution Manifest Contract (CREATIO-CORE-02)
// ============================================================================
// Defines identity and composition rules for a distributable bundle within
// Creatio OS (platform core / studio layer / vertical slices). Reuses
// provenance tuple (adapter_id, source_ref, sha256 fingerprint) from
// source-record.contract.js and dependency declaration from repository-source.
// Intentionally minimal: does NOT define install/update runtime (reserved
// for future iteration); does NOT define shadow/replication modes (forbidden
// per repository-sources.yaml).
//
// Source of truth: resources/creatio-core/registries/distribution-registry.yaml
// Integrity: content-addressed fingerprint of canonical body must match.

const DistributionManifest = {
  contract_id: 'creatio-core-02-distribution-manifest',
  version: '0.1.0-experimental',
  status: 'experimental',

  required_fields: {
    bundle_id: 'opaque id of this distributable bundle (e.g., "open-squad-adapter")',
    domain: '"platform-core" | "studio-layer" | "vertical" — ownership boundary',
    version_ref: 'version syntax matching MANIFEST.yaml (e.g., "0.1.0-experimental")',
    canonical_source_ref: 'adapter_ref + source_ref tuple matching provenance rules',
    provenance_fingerprint: 'sha256:<64hex> of canonical bundle body at time of declaration',
    depends_on: 'structured dependency list: [{bundle_id, domain, version_constraint}] — explicit, named, no hidden imports',
    dependency_resolution_policy: '"strict" (fail on missing/stale) | "loose" (reference only) — must be declared',
    local_override_policy: '"explicit_reference" (must declare override path + provenance) | "none" — shadow/replication forbidden',
    content_identity: 'string describing bundle kind (contracts | skills | blueprints | adapters | workflows) — opaque to Core',
  },

  constraints: {
    domain_separation: true, // a bundle is declared for exactly one domain; cross-domain reference requires explicit dependency edge
    no_shadow_mode: true,    // local_override_policy must never be implicit; shadow/replication/rewrite rejected
    fingerprint_determinism: true, // provenance_fingerprint MUST match canonical body content hash
    cyclic_dependency_forbidden: true, // dependency graph must be acyclic
  },

  // Rejected modes (must fail contract validation if attempted):
  rejected_integration_modes: ['fork', 'mirror', 'clone', 'replication', 'shadow'],
};

export default DistributionManifest;
