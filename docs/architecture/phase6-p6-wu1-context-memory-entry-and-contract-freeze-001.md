# P6-WU1 — Institutional context + governed memory entry and contract freeze (001)

Status: **C1 FROZEN — A1-A8 approved by workspace owner on 2026-09-24; P6-WU2 authorized**

```yaml
work_unit: P6-WU1
phase: 6
checkpoint: C0 inventory -> C1 contract freeze FROZEN
owner: codex
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
production_code_changed: false
human_approval:
  actor: workspace-owner
  approved_at: 2026-09-24
  rulings: [A1, A2, A3, A4, A5, A6, A7, A8]
  verdict: approved
entry_handoff: docs/architecture/handoffs/HANDOFF-5-TO-6-001.md
canonical_inputs:
  - docs/architecture/creatio-core-05-context-memory.md
  - docs/architecture/creatio-client-project-context-v1.md
  - platform-core/public/contracts/context-memory.contract.js
  - resources/creatio-core/registries/context-memory-registry.yaml
  - src/governance/canonicalContextPromotion.js
  - src/lib/clientIdentity.js
  - src/product-operations/exec-context/exec-context-builder.js
  - docs/architecture/creatio-implementation-control.yaml
```

## 1. Phase 6 objective

Phase 6 turns the existing experimental Context + Memory foundation into a
production-capable, inspectable and client-isolated institutional context
plane. It must let Creatio OS retrieve the right client/studio/project/task
knowledge for an execution without loading arbitrary history, crossing client
boundaries, silently resolving conflicts, or converting model output into
canonical memory.

The phase does **not** create a second governance system. Existing approval and
canonical-context promotion remain authoritative.

## 2. C0 live inventory

### Existing certified foundations — reuse, do not rebuild

| Concern | Existing authority / implementation | Phase 6 treatment |
| --- | --- | --- |
| Client identity | `src/lib/clientIdentity.js` + `client-identity.json` | reuse as business-identity check |
| Client isolation model | one `instanceRoot` = one client | freeze and test with two real tmp instances |
| Context architecture | `creatio-core-05-context-memory.md` | promote from experimental architecture to executable contract |
| Context hierarchy | platform-core -> studio-intelligence -> vertical -> client-workspace -> project -> task | preserve ordering |
| Canonical memory promotion | `src/governance/canonicalContextPromotion.js` | exclusive canonical write path; do not duplicate |
| Candidate / approval / promotion records | Platform Core contracts + `records/` | preserve authority and provenance |
| Product execution context projection | `exec-context-builder.js` | later consume resolved context; do not replace Work authority |
| Runtime journal | `src/runtime/execution-journal.js` | operational provenance only; never canonical memory |

### Gaps that Phase 6 must close

1. The current Context + Memory contract is experimental metadata, not an
   executable validation/resolution boundary.
2. Current `tests/context-memory/context-memory.invariants.test.js` proves only
   declarations; it does not create two clients and attempt cross-client access.
3. No production context resolver selects and composes institutional context
   from the six declared layers.
4. No executable budget enforces selective retrieval.
5. Freshness, supersession, conflicts, rejection reasons, and precedence are
   documented but not resolved into a deterministic production result.
6. There is no production read model joining canonical context and governed
   memory history without granting Runtime or agents persistence authority.
7. Execution Control does not yet consume a governed `ResolvedContext`.

## 3. Frozen C1 rulings (A1-A8)

These rulings define the Phase 6 production boundary. A1-A8 were explicitly
approved by the workspace owner on 2026-09-24 and are frozen for P6-WU2.

### A1 — Client identity and isolation

`instanceRoot` remains the physical isolation boundary and is supplied only to
the internal resolver call. The semantic `ContextRequest` carries the expected
`client_slug`, never an absolute filesystem path. Resolution must verify that
`client-identity.json` in the supplied instance matches that slug. A mismatch,
missing identity, path escape, or attempt to read another instance fails closed.

### A2 — ContextRequest V1 is explicit; scanning is forbidden

One validated request declares the task, optional project/agent, requested
layers, semantic context requirements, budget, and provenance reference.
Resolution may retrieve only sources explicitly declared by the request and the
canonical layer registry. Recursive discovery of arbitrary client files is not
allowed.

### A3 — ResolvedContext V1 is immutable and inspectable

Resolution returns a new immutable result with a deterministic
`resolution_id`, `ready | blocked` status, selected items, excluded items,
stale/superseded/conflicting/rejected entries, precedence log, provenance, and
budget accounting. Selected items may carry approved context content, but may
not expose physical paths, `instanceRoot`, Runtime `fs_key`, or provider-local
identifiers.

### A4 — Retrieval/persistence boundary stays provider-neutral

The public contract defines neutral read/persist capabilities. The first Phase
6 implementation may use the repository/client filesystem adapter because it is
the existing durable surface, but no database, vector database, embedding
engine, cloud service, or model provider becomes part of the contract. Phase 7
owns external connector bindings.

### A5 — Precedence, freshness, and conflicts never resolve silently

Specialization remains `explicit_reference_only`. Same-precedence incompatible
facts are represented and block readiness until explicitly resolved. Older or
replaced facts remain visible through `stale[]` / `superseded[]`; deterministic
ordering is allowed, silent semantic winner selection is not.

### A6 — ContextBudget is a hard pre-execution boundary

V1 keeps `max_layers` and `max_items_per_layer` and adds provider-neutral hard
caps for `max_total_items` and `max_total_bytes`. Selection is deterministic;
items outside budget are recorded in `excluded[]`. Token counting remains an
execution-provider concern and does not enter the canonical contract.

### A7 — Governed memory reuses the existing promotion authority

`src/governance/canonicalContextPromotion.js` remains the only Phase 6 path
authorized to write `domain/canonical-context/`. Agent output, Work,
Deliverables, Runtime journals, benchmark results, or retrieved content never
auto-promote. Durable institutional memory follows the existing
evidence -> decision -> candidate -> approval -> promotion chain.

### A8 — Execution consumes context without gaining new authority

P6-WU4 may bind a validated `ResolvedContext` into the existing execution
context/admission flow through semantic references and selected content only.
It may not authorize execution, choose providers/adapters, change Work state,
promote memory, publish, spend, or create Phase 7 connectors.

## 4. Phase 6 work-unit sequence

### P6-WU1 — Entry inventory + contract freeze

- complete the C0 architecture trace;
- freeze A1-A8 after human approval;
- add executable contract characterization tests before production mutation.

### P6-WU2 — Client-isolated deterministic Context Resolver

- executable `ContextRequest` / `ResolvedContext` validators;
- explicit source retrieval with path containment checks;
- deterministic selection, precedence, conflict/freshness representation;
- hard context-budget enforcement;
- two-client adversarial isolation tests.

### P6-WU3 — Governed Institutional Memory read/lifecycle integration

- read canonical context, promotion history, evidence/candidate metadata through
  a bounded memory read model;
- preserve provenance and freshness;
- reuse the existing promotion orchestrator for writes;
- prove no agent/runtime/Work output can become durable memory automatically.

### P6-WU4 — Execution Context binding

- connect valid `ResolvedContext` to Product Operations / Execution Control as a
  read-only execution input;
- carry semantic context identities, content identities and selected payloads;
- block stale/conflicting/invalid context according to the frozen contract;
- preserve every Phase 5 authorization, provider and Runtime boundary.

### P6-WU5 — Adversarial validation + Phase 6 closure

- cross-client leakage regression matrix;
- traversal, stale, conflict, budget, deterministic replay and provenance tests;
- full repository regression;
- record known limitations;
- create `HANDOFF-6-TO-7-001.md` without implementing Phase 7 connectors.

## 5. Phase 6 invariants

1. One client instance never reads another client's business content.
2. Public context results never expose physical client/Runtime paths.
3. Context is selected; history is never dumped wholesale.
4. Same inputs and same source identities produce the same ordered resolution.
5. Conflict/freshness evidence is represented, not silently erased.
6. Canonical institutional memory requires the existing explicit human-governed
   promotion path.
7. Runtime durability is not institutional-memory authority.
8. Phase 6 adds no external connector and no automatic provider fallback.

## 6. Baseline evidence

Baseline run before Phase 6 production edits:

```text
node --test --test-concurrency=1 \
  tests/context-memory/context-memory.invariants.test.js \
  tests/governance/canonicalContextPromotion.test.js \
  tests/lib/clientIdentity.test.js \
  tests/architecture/implementationContinuity.test.js

46 tests, 46 pass, 0 fail
```

The baseline also exposes the main weakness intentionally targeted by P6-WU2:
the current cross-client test asserts only that isolation is declared; it does
not yet attempt a real cross-instance read.

## 7. Explicit non-scope

- no Phase 7 connector implementation;
- no live Performance Learning measurement binding;
- no database/vector/embedding platform decision;
- no global Client, Project, Campaign, or Engagement registry/model;
- no new governance/promotion authority;
- no provider auto-fallback;
- no reinterpretation of Runtime journal state as canonical memory.

## 8. Next gate

C1 is frozen. P6-WU2 is authorized to implement the client-isolated,
deterministic Context Resolver and its adversarial acceptance suite. No further
human approval is required inside the already-approved A1-A8 boundary; any
scope expansion or authority change requires a new gate.
