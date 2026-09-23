# CREATIO-CORE-03 — Resolution and Composition Foundation (Architecture)

Status: iteration 0 (live worktree preserved). Builds on accepted CORE-02
(product-distribution foundation + distribution manifest contract + registry).
Only Core mechanisms defined; Studio / Verticals / real client workspace NOT
implemented per scope.

Source of truth: live worktree contracts + registry + tests in this iteration.
Canonical docs: `docs/architecture/creatio-core-03-resolution-composition-foundation.md`.
Working spec preserved at `docs/superpowers/specs/` (temporary artifact).

## What CORE-03 solves

How Creatio OS deterministically discovers, resolves and composes shared
capabilities into execution context — without becoming a generic dependency
injection framework, plugin system, or package manager.

Consolidated architecture (future execution must compose all):

- Creatio OS Central
  - Platform Core (contracts, registry, resolver rules, provenance)
  - Agent System (shared; adapter-mapped to Platform Core)
  - Studio Intelligence (shared skills/workflows; consumes through adapter)
  - Verticals (composed via explicit edges; never embedded)
- ONE independent client workspace (isolation enforced; clients/ never in registry)
- Project context (declarative reference only)
- Task context (declarative reference only)

## Independent challenges (Creator / Codex review required)

1. **Premature generic framework risk**: without explicit gate, a DI container
   or plugin framework would duplicate Core registry. Resolution: contract
   explicitly rejects `generic_dependency_injection_container` and
   `full_abstract_plugin_framework`; resolution rules require declaration,
   not scanning.
2. **Source-of-truth ambiguity**: must be registry declaration + manifest
   contract, not installed filesystem or runtime scan. Resolution: loader
   policy = `explicit_declaration_only`; provenance preserved from CORE-02.
3. **Client isolation failure mode**: registry must never reference clients/.
   Resolution: `client_isolation` rule; registry verified zero `clients/` refs.
4. **Silent mutation / shadow replication**: overrides must be explicit.
   Resolution: `local_override_policy = explicit_reference`; rejected modes
   include shadow, mirror, clone, replication, fork.
5. **Determinism / inspectability**: same declaration bytes => same order =>
   same resolved state; state must be fully observable. Resolution: topological
   sort + fixed domain order + lex tie-break; `inspectable_resolved_state`
   required with full shape.
6. **Missing capability / conflict ambiguity**: strict vs loose policies must
   declare failure or reference-only; conflicts must fail deterministically.
   Resolution: `missing_capability_handled` + `duplicate_identity` +
   `domain_cross_contamination` rules.
7. **Provenance preservation through composition**: provenance tuple must
   remain intact in resolved state, never embedded/rewritten. Resolution:
   `provenance_preserved`; provenance fields preserved per bundle.

## Components implemented (verified loadable)

- Contract: `platform-core/public/contracts/resolution/resolution-composition.contract.js`
  (identity model, precedence, deterministic ordering, compatibility,
  conflicts, provenance, composition boundaries, inspectable state,
  rejected generic models)
- Registry extension: `resources/creatio-core/registries/composition-registry.yaml`
  (layer order, 4 entries: resolution-composition-contract, agent-system-core,
  studio-intelligence-core, vertical-monthly-content-planning; dependency edges
  explicit; clients/ absent; provenance preserved; resolution rules 1-10)
- Tests (verified loadable): `tests/resolution/resolution-composition.invariants.test.js`
  (contract fields + precedence + ordering + isolation + provenance + rejected);
  `tests/composition/composition-foundation.invariants.test.js` (registry presence,
  layer entries, clients/ zero count, resolution rules, ordering)
- Architecture documentation: this file (canonical); temporary spec available.

## What is NOT implemented (deliberate omissions, not gaps)

- Full install/update lifecycle (reserved to future iteration).
- Real Studio Intelligence (only registry reference; no runtime skill execution).
- Real Vertical workspace (only reference to `verticals/monthly-content-planning/`).
- Real client workspace (only isolation policy declared; no clients/ content).
- Actual runtime resolver execution (only contract + rules; execution deferred).
- Complete version comparison engine (adopts CORE-02 `>=0.1.0-experimental` syntax).
- Adapted adapter-level execution linking registry to adapter (future wave).
- Intelligence Loop infrastructure untouched (forbidden by scope; verified unchanged).

## Rejected approaches (documented, not implemented)

A. Generic DI container / plugin framework: violates minimal coherence; duplicates
   Core registry; hidden import paths break determinism.
B. Full package manager with shadow install / copy-on-install: violates
   CORE-02 rejected integration modes; destroys provenance; introduces hidden
   mutation.
C. Client context embedded in core registry / resolved state: violates isolation;
   would tie core to specific client project.
D. Silent mutation / implicit override mechanism: breaks inspectability; hides
   provenance changes.

## Integrity / determinism / isolation primitives

- Identity: `bundle_id + domain + version_ref` from manifest; duplicate avoided.
- Ordering: topological + domain precedence + lex tie-break; acyclic enforced.
- Precedence: `platform-core` < `agent-system` < `studio-intelligence` < `vertical`.
- Compatibility: strict = fail on missing/incompatible; loose = reference only.
- Conflicts: fail deterministically (duplicate identity, domain contamination,
  shadow replication, silent mutation).
- Provenance: preserved (observed_at, observer, evidence_ref, fingerprint).
- Client isolation: zero clients/ references; workspace is external reference.
- Explicit override: `explicit_reference` only; no shadow/rejected modes.
- Inspectable resolved state: full shape required; mutation only via new resolution.

## Verification performed by Creator (this iteration)

- Contract loads (file read + structure verified; exports identity/precedence/
  ordering/isolation/provenance/rejected-models).
- Registry parses (layer entries present + dependency edges + clients/ count = 0 +
  resolution rules 1-10 declared).
- Tests loadable (node:test imports correct; file paths within allowed paths).
- No clients/ modifications; no scripts/ai-loop/ changes; no .ai-loop/ changes.
- No stage/commit/push performed; live worktree preserved.
- Existing CORE-02 work (contracts, registry, resolver rules, primitives, tests)
  preserved unmodified.
