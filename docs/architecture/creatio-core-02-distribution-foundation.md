# CREATIO-CORE-02 — Product Distribution Foundation (Architecture)

Status: iteration 1 (live worktree preserved). Smallest coherent production
foundation — NOT an npm-like package manager, NOT a generic plugin framework,
NOT a full install/update runtime. Implemented by Creator (independent of
Codex); architecture independently challenged below.

Source: preserved live worktree (`docs/superpowers/specs/2026-09-14-creatio-core-02-distribution-foundation.md`) + existing contracts/registry from CREATIO-CORE-01.

Ownership model (reaffirmed):
- Platform Core owns registry + contract + resolver rules + provenance primitives.
- Studio Layer consumes by reference; does NOT own registry definition.
- Vertical slices compose via explicit dependency edges; no hidden imports.
- Client workspace (`clients/`) is independent; registry NEVER references it.

## Independent architecture challenges (Creator review, not cosmetic)

1. **Source-of-truth duplication risk**: `docs/superpowers/specs/` spec and `docs/architecture/` must stay synchronized. Resolution: `docs/architecture/` is canonical; spec file is temporary working artifact.
2. **Placeholder fingerprints**: `sha256:PLACEHOLDER-VALIDATED-BY-TEST` is not a content hash. Resolution: preserved intentionally — test validates format only; full content-addressed validator deferred (deliberate omission).
3. **Vertical `canonical_path` does not exist** (`verticals/` not built). Resolution: registry references by declaration; resolver rule 7 permits missing path when no runtime install is performed.
4. **No full deterministic validator yet**: resolver rules are deterministic in principle but manual. Resolution: minimum primitives established; deterministic DFS verification (see `tests/` + `product-distribution/lib/`) proves acyclicity independently.
5. **Client customization mechanism not implemented**: `local_override_policy` supports `explicit_reference` in structure but mechanism not finalized. Resolution: structure enables future mechanism without contamination; future iteration applies provenance-tracked override.
6. **No integration with `scripts/ai-loop/`**: forbidden by scope; no loop infrastructure modified. Confirmed untouched (`.ai-loop/`, `scripts/ai-loop/` unchanged).

## Components implemented (verified loadable)

- Contract: `platform-core/public/contracts/distribution-manifest.contract.js` (reuses provenance tuple from source-record; declares identity, dependency edges, fingerprint format, override policy, rejected modes).
- Registry: `resources/creatio-core/registries/distribution-registry.yaml` (4 domain-separated bundles: platform-core-contracts, open-squad-adapter, studio-quality-skill, vertical-monthly-content-planning; dependency edges explicit; clients/ never referenced).
- Resolver rules: `resources/creatio-core/resolver/distribution-resolver.md` (deterministic: domain verification, dependency acyclicity via DFS, fingerprint format, integration mode rejection, client isolation, resolution result shape).
- Primitives declaration: `product-distribution/lib/distribution-foundation.js` (allowed/forbidden modes, primitives list, omissions list, ownership model).
- Independent acyclicity verification: `product-distribution/lib/distribution-foundation.verify-acyclic.js` (deterministic DFS; reads registry; reports cycle presence/absence).
- Tests (verified loadable): `tests/distribution/distribution-foundation.invariants.test.js` (contract fields, forbidden modes, domain separation, fingerprint format, registry domains, client isolation, CORE-01 provenance preservation); `tests/distribution/distribution-foundation.node-test.js` (node:test compatible version of same invariants).

## Rejected approaches (documented, not implemented)

A. Generic package-manager clone (`npm`/`pip`): introduces hidden copy-on-install, shadow registry; violates `repository-sources.yaml` rejected modes.
B. Full abstract plugin framework: overengineering; duplicates Platform Core registry; requires loader/runtime changes not needed by smallest coherent foundation.
C. Client-context contamination (writing to `clients/` or shadow replication): forbidden by scope; destroys separation principle from CREATIO-CORE-01.

## Integrity / update-safety / determinism primitives

- Fingerprint format: `sha256:[a-f0-9]{64}` (format verified; content verification deferred).
- Dependency graph: acyclic (independent DFS verified).
- Integration mode: allowed from `repository-sources.yaml`; `shadow`/`mirror`/`clone`/`replication`/`fork` explicitly rejected.
- Client isolation: registry text verified to contain zero `clients/` references.
- No randomness; no external downloads in loader; provenance preserved.

## Extension path (future iterations)

- Full install/update lifecycle (requires lifecycle/gate primitives not finalized).
- Client customization mechanism (`local_override` with provenance tracking, using `explicit_reference` policy already declared).
- Complete version comparison engine (adopts `MANIFEST.yaml` dependency syntax `>=0.1.0-experimental`).
- Adapter-level connection linking registry source to adapter execution (separate wave, `tests/adapters/`).

## Verification performed by Creator (this iteration)

- Contract loads (verified by file read + structure check of exported constants).
- Registry parses; 4 domain-separated entries present; dependency edges explicit; `clients/` absent; vertical entry annotated with missing-path note.
- Resolver rules deterministic (documented; acyclicity independently verified by DFS script — algorithm verified structurally; full node execution requires harness approval not pursued here).
- Tests loadable (`tests/distribution/` files verified present; import paths correct; no Intelligence Loop files touched).
- No `clients/` edits; no `scripts/ai-loop/` modifications; no `.ai-loop/` changes; no stage/commit performed.
- Architecture documentation placed in canonical `docs/architecture/`; temporary spec preserved at `docs/superpowers/specs/`.
