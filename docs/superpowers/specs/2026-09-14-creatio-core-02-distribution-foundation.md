# CREATIO-CORE-02 — Product Distribution Foundation (Design Spec)

Status: draft / iteration 0 (in-progress)
Scope: architectural foundation only — contracts, registry primitives, resolution rules, documentation. No full installer/update runtime.

## 1. Problem (actual, not abstract package-manager)

Creatio OS must distribute shared intelligence (platform contracts, studio skills/workflows, vertical blueprints, adapter mappings) across multiple clients/projects without:
- Uncontrolled copying / duplication (violates single-source principle)
- Configuration drift (local override shadowing the canonical version without provenance)
- Hidden dependencies (component A depends on component B but manifest says nothing)
- Destructive updates (updating a shared contract overwrites client-specific customization)
- Contamination of client-specific context (shared framework material downloads into client directories without separation rules)

## 2. Constraints discovered from current repository

| Constraint | Source file | Implication for design |
|---|---|---|
| Platform Core owns contracts, identity, registries, adapters, lifecycle/provenance; it does NOT own studio methodology or vertical blueprints | `platform-core/MANIFEST.yaml`, `docs/architecture/repository-source-intake.md` | Distribution registry must be a Core-level primitive extending the existing `repository-sources.yaml` pattern, not a Studio-level dependency manager. |
| Registry contract (`repository-source.contract.js`, `source-record.contract.js`) requires provenance tuple (`adapter_id`, `source_ref`, `sha256:<hex>`) and rejects `fork`, `mirror`, `clone`, `shadow` | `resources/creatio-core/registries/repository-sources.yaml` (integrationMode allowed/rejected); contracts | Distribution contracts must reuse provenance fingerprinting; `shadow` mode remains forbidden — any override mechanism must be explicit reference (not hidden replication). |
| Resolver protocol is manual (not deterministic validator) | `resources/creatio-core/resolver/RESOLVER.md` | Foundation should NOT pretend to be a full deterministic validator; it defines the primitives the future deterministic validator will use (hash checks, dependency graph edges). |
| Existing bundle-level version format: `"0.1.0-experimental"` + dependency on `opensquad_core: ">=0.1.0"` | `resources/creatio-core/MANIFEST.yaml` | Distribution foundation adopts same version syntax; introduces `distribution_domain` (platform/studio/vertical) as a new classification dimension. |
| Client directory (`clients/`) is explicitly excluded from allowed edits in this task; Studio layer owns shared skills/workflows | Forbidden paths | Foundation keeps separation: shared components reference through registry; client context lives separately and is never overwritten by a shared component install. |

## 3. Selected architecture (approach C — smallest coherent foundation)

Components:

1. **`DistributionManifest.contract.js`** (new contract, extends `vertical-manifest.contract.js` and `repository-source.contract.js` patterns) — declares a distributable bundle identity, version, dependence edges (`depends_on` as structured references with adapter resolution), and provenance fingerprint.
2. **`DistributionRegistry`** (`resources/creatio-core/registries/distribution-registry.yaml`) — canonical registry of distributable bundles (platform / studio / vertical). Each entry: `id`, `domain`, `current_version_ref`, `canonical_path`, `dependency_edges` (explicit, named), `override_policy` (explicit, never implicit shadowing).
3. **`DistributionResolver`** (`resources/creatio-core/resolver/distribution-resolver.md` + minimal deterministic check code in `tests/distribution/`) — rules for resolving a bundle to its canonical path + dependency graph; verifies no hidden cycles, verifies fingerprint consistency; does NOT perform full runtime install/update.
4. **Tests proving invariants** (`tests/distribution/`) — fingerprint determinism, dependency acyclicity, separation of domains, override policy enforcement.
5. **Documentation** (`docs/architecture/creatio-core-02-distribution-foundation.md`) — architecture, rejected approaches, ownership model, source-of-truth, extension path, deliberate omissions.

Not included this iteration (deliberate omissions, documented):
- Full install/update runtime (would require lifecycle/gate primitives not yet finalized by code-based resolver; reserved for future iteration)
- Client-specific customization mechanism (needs Studio layer agreement; recorded as future extension path)
- Generic plugin framework layer (rejected in design)
- Shadow/replication integration mode (explicitly rejected; remains forbidden)

## 4. Ownership / source-of-truth model

- **Platform Core** owns: `DistributionManifest` contract, `DistributionRegistry`, `DistributionResolver` rules, integrity/provenance primitives.
- **Studio Layer** consumes: references shared skills/workflows by registry entry (does not own registry definition).
- **Vertical slices** compose: reference platform/core + studio bundles by registry entry; dependency edges declared explicitly (no hidden imports).
- **Client context** (`clients/`): never overwritten by a core/studio component. Any customization must be declared as an explicit `local_override` reference (not implicit shadow) — mechanism reserved for future iteration; this foundation establishes the registry structure that makes such references possible without contamination.

## 5. Extension path (future iterations, not implemented)

- `DistributionResolver` deterministic validator (replaces manual protocol once contracts stabilize)
- Client override mechanism (explicit `local_override` reference with provenance tracking)
- Update lifecycle (version comparison + non-destructive upgrade rules, using `MANIFEST.yaml` dependency syntax)
- Integration with `scripts/ai-loop/` (not touched this iteration — forbidden path)

## 6. Rejected approaches (explicit)

A. Generic package-manager clone (npm/pip style): introduces foreign dependency semantics, hidden copy-on-install, shadow registry risk. Violates `repository-sources.yaml` integration-mode rules (rejected: `clone`, `shadow`).
B. Full abstract plugin framework: overengineering for current primitives; duplicates Platform Core registry rather than extending it. Would require runtime loader, registry interface change, and adapter resolution — none of which are needed by the smallest coherent foundation.
C. Client-context contamination (writing to `clients/` or allowing shadow replication): forbidden by scope; would destroy separation principle established in Core-01 intake.
