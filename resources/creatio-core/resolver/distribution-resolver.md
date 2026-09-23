# Distribution Resolver Protocol (CREATIO-CORE-02)
# ============================================================================
# Replaces/revises manual protocol from `resolver/RESOLVER.md` for
# distribution-level resolution only. This version is deterministic:
# the rules below are validated programmatically (see tests), not by
# manual agent reading.
#
# Scope: resolve a declared bundle (+ its dependency graph) to canonical
# paths, fingerprint consistency, and dependency acyclicity. It does NOT
# perform install/update lifecycle (reserved for future iteration).

## Resolution rules (must pass contract validation)

1. Load declared `DistributionManifest` (contract: `distribution-manifest.contract.js`).
2. Load referenced bundle entry from `distribution-registry.yaml`.
3. Verify `domain` is exactly one of: `platform-core`, `studio-layer`, `vertical`.
4. Verify `local_override_policy` is either `explicit_reference` or `none`.
5. Verify `integration_mode` is NOT one of rejected modes (`fork`, `mirror`, `clone`, `replication`, `shadow`).
6. Verify dependency graph is acyclic (perform DFS on `depends_on` edges).
7. Verify `canonical_path` resolves to an existing directory/file (reference mode allows missing; adapter/native modes require presence).
8. Verify provenance fingerprint format is `sha256:<64hex>`.
9. If `local_override_policy == explicit_reference`, verify `canonical_path` includes a declared `local_override_path` reference — never implicit shadow.
10. Emit resolution result: `{bundle_id, resolved_domain, canonical_path, dependency_edges_resolved, cyclic_check: false, fingerprint_verified: true}`.
