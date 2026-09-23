# Repository Source Intake — Architecture Record (CREATIO-CORE-01)

Status: first construction wave completed (not speculative redesign).
Location: docs/architecture/repository-source-intake.md

## Where repository sources live

Canonical declaration: `resources/creatio-core/registries/repository-sources.yaml`
Platform Core owns:
- Contract: `platform-core/public/contracts/repository-source.contract.js`
- Registry loader: `src/intake/repositorySourceLoader.js`
- Existing registry mechanism reused: `platform-core/internal/registry/in-memory-registry.js` (interface pattern: register / lookup / compatibility / list — used indirectly via loader contract, not replaced)
- Existing intake framework reused: `src/intake/sourceDeclaration.js` (contract structure, identity patterns, adapter reference patterns)

This is NOT a second competing registry. It extends Platform Core's contract + registry surface to support framework/repository-level intake alongside the existing vertical-manifest and source-declaration flows.

## Why they belong in Platform Core (not Studio / Vertical)

Platform Core responsibilities (per MANIFEST.yaml and architecture):
- contracts
- identity / identity types
- registries (channel, format, adapter mappings)
- resolvers / loader patterns
- adapters
- lifecycle / gates / provenance / evidence
- generic QA (no real external calls in core infrastructure)

Studio Layer owns: methodology, shared skills/workflows/templates, standards. It consumes external framework sources; it does not declare them. Source intake is identity + adapter resolution + provenance — core functions.

Verticals compose: blueprints + context + agents + contracts + QA. They reference registry sources through adapter mappings (e.g., opensquad adapter); they do not own the registry definition.

## How external frameworks are studied / used without becoming competing runtimes

Integration modes (deterministic, contract-validated):
- `reference-only` — study/reference (no download, provenance preserved)
- `adapter` — mapped to platform adapter interface (reuses adapter contracts; original framework remains reference)
- `vendored` — vendored materialization (local path declared; original provenance preserved; no shadowing)
- `extracted-pattern` — pattern extracted; original reference preserved separately
- `native-reimplementation` — rebuilt natively; provenance reference preserved (evidence_ref points to original)

Rejected concepts that would create competing runtimes: shadow, mirror without provenance, replication without reference, clone without evidence. These are rejected at contract validation time.

Loader behavior (binding):
- Reads registry YAML/JSON, validates each entry deterministically, returns structured result.
- `noDownloadsPerformed: true` (loader does not fetch upstream repositories).
- `provenancePreserved: true` — provenance fields are preserved as-is, never rewritten.
- No file-system scanning of external repositories; no adapter execution within loader.

## How Platform Core / Studio Layer / Verticals consume them

Consumption flow (smallest coherent path):
1. Registry declaration (YAML) -> loader reads + validates.
2. Contract validates identity + integration mode + provenance + safe path.
3. Enabled sources are available for adapter mapping; disabled sources remain as provenance-only references (e.g., `enabled: false` with `reference-only`).
4. Vertical blueprint references adapter mappings (e.g., opensquad adapter in `resources/creatio-core/adapters/opensquad/`) that point to framework sources.
5. Studio Layer uses adapter contracts to apply methodology; framework source identity remains intact.

Example mapping preserved in MANIFEST.yaml:
```
registries:
  - id: channels (vendor-agnostic core registry)
  - id: formats (vendor-agnostic core registry)
adapters:
  - id: opensquad (maps core registries to framework)
```

This pattern (core registry + adapter mapping) is preserved; the repository-source registry is an additional layer above adapter mapping for external framework/intake tracking.

## How provenance is preserved

Every registry entry carries:
- `provenance.observed_at` (required, non-empty string)
- `provenance.observer` (required, non-empty string)
- `provenance.evidence_ref` (required unless `enabled: false` + `reference-only`)

Loader contract guarantees:
- `provenancePreserved: true`
- Provenance never rewritten or embedded into source record; it is preserved as declaration-level metadata.
- Evidence observations (evidence-observation.contract) remain separate authoritative records; registry points to them via `evidence_ref`.
- Registry does not embed content; reference only.

## Validation behavior (binding)

Contract `platform-core/public/contracts/repository-source.contract.js` rejects deterministically:
- missing identity (id, name, sourceType, upstreamUrl, integrationMode, targetLayer)
- unsafe `localMaterializationPath` (traversal `..`, absolute paths, invalid segments)
- unsupported `integrationMode`
- unsupported `sourceType` or `targetLayer`
- missing or malformed `provenance` block
- duplicate `id` within a batch

Loader (`src/intake/repositorySourceLoader.js`) applies this contract; does not add new rules.

## Known gaps (remaining, not addressed in this wave)

- No actual YAML parser dependency installed (loader uses JSON-string fallback for tests; production YAML parsing requires adding yaml package or using an existing parser in the platform core).
- Registry file (`repository-sources.yaml`) is manual; no automated upstream-ref update mechanism.
- No adapter-level integration test linking registry source to adapter mapping execution (adapter-level tests are separate — existing `tests/adapters/w8-opensquad.test.js` covers adapter; new adapter-level integration is future work).
- No automated discovery mechanism (intentionally excluded — sources are explicitly declared, per W9 invariant).
- Registry loader does not yet connect to `in-memory-registry.js` register/lookup mechanism directly; interface is compatible (register/lookup patterns preserved) but integration is next wave.
- Architecture record is implementation documentation, not a redesign spec; it records current state after construction, not future plans.

This is the end of the first real construction wave. NO AI-LOOP artifacts modified. NO clients/ or verdict.txt touched. NO commit / push / stage performed.
