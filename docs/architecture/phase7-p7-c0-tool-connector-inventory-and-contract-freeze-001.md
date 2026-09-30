# P7-C0 — Tool and Connector Plane inventory + C1 contract proposal (001)

Status: **C0 COMPLETE — C1 FROZEN — A1-A8 APPROVED**

```yaml
phase: 7
checkpoint: P7-C0 inventory -> P7-C1 contract proposal
owner: claude-code
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
production_code_changed: false
human_approval:
  actor: workspace-owner
  status: approved
  approved_at: "2026-09-24"
  rulings: [A1, A2, A3, A4, A5, A6, A7, A8]
entry_handoff: docs/architecture/handoffs/HANDOFF-6-TO-7-001.md
```

## 1. Phase 7 objective

Phase 7 turns the existing adapter, binding and execution seams into a governed
Tool and Connector Plane that can bind real external capabilities without
moving business authority into providers or storing secrets in canonical
records.

The phase must support exact connector selection, client-scoped credential
references, provider-neutral request/result/error contracts, inspectable side
effects, deterministic retry/idempotency behavior, provenance, health and
lifecycle state. It must preserve the Phase 5 execution-control boundary and
the Phase 6 context/memory boundary.

## 2. P7-C0 live inventory

### Existing foundations — reuse, do not rebuild

| Concern | Existing authority / implementation | Phase 7 treatment |
| --- | --- | --- |
| Generic adapter interface | `platform-core/public/interfaces/adapter.js` | preserve; connector contracts may reference adapters but do not replace the adapter abstraction |
| Concrete adapters | `adapters/local-fs/`, `adapters/opensquad/` | preserve as concrete implementations outside Platform Core |
| Adaptive bindings | `src/product-operations/agencyAdaptiveBinding.js` | reuse opaque tool/adapter/connector refs and append-only verification/revocation lifecycle |
| Operational capability binding | `src/product-operations/operationalBinding.js` | preserve Work-to-capability/Vertical authority; do not overload it with provider credentials |
| Explicit executor/adapter admission | `src/execution-control/admission/admission-composer.js` | preserve exact binding and anti-inference behavior |
| Runtime adapter consumption | `src/runtime/execution-runtime.js` | remain consumer of admitted explicit bindings; no provider selection in Runtime |
| Execution idempotency | `src/runtime/execution-journal.js` | reuse deterministic idempotency, durable side-effect claim/receipt and ambiguous-replay refusal |
| Context and memory | Phase 6 `ContextRequest`, `ResolvedContext`, Institutional Memory and Execution Context Binding | connector/provider data never becomes canonical context without governed promotion |
| Distribution/composition registry principles | CORE-02 / CORE-03 | reuse deterministic declared references; do not create a shadow package/plugin registry |

### Gaps Phase 7 must close

1. There is no canonical connector contract covering request, normalized
   result, error, capability, binding, health, side-effect class and provenance.
2. `agencyAdaptiveBinding` can store an opaque `connectorRef`, but there is no
   connector registry that resolves that reference to one declared concrete
   connector without inference.
3. There is no canonical credential-reference resolver boundary binding one
   opaque credential reference to client, connector, environment and allowed
   capability.
4. Side effects are protected operationally by Runtime, but there is no closed
   pre-execution connector side-effect classification surface.
5. Evaluation/benchmark executors still use injected functions and have no
   production provider/model adapter registry.
6. Performance Learning has no live measurement connector.
7. Competitive Intelligence has governed manual capture, but no certified live
   research/source-acquisition connector.
8. Connector install/update/disable/rollback maturity and health are not yet a
   single inspectable lifecycle.

## 3. Frozen P7-C1 rulings (A1-A8)

These rulings were approved by the workspace owner on 2026-09-24 and are the
frozen implementation boundary for P7-WU1 through P7-WU6 unless a later
explicit human decision revises scope or authority.

### A1 — Connector and Adapter remain distinct

A Connector is the governed external-capability binding surface. An Adapter is
the concrete translation/invocation mechanism. Phase 7 extends the existing
adapter foundation rather than replacing it. The connector registry may point
to an `adapter_ref`, but adapter code does not become registry, routing,
governance or credential authority.

### A2 — Connector selection is explicit and fail-closed

No provider or connector may be inferred from Vertical, service, artifact,
filename, capability wording or provider availability. One admitted operation
must name an explicit binding/connector reference. Missing, ambiguous,
revoked, unavailable or capability-incompatible bindings fail before provider
invocation. Automatic provider fallback remains prohibited.

### A3 — Public connector contracts are provider-neutral and inspectable

P7-WU1 defines minimum validated `ConnectorRequest`, `ConnectorResult`,
`ConnectorError`, `ConnectorCapability`, `ConnectorBinding`, `ConnectorHealth`
and connector provenance shapes. Public semantic records may carry opaque
provider/adapter references and normalized execution metadata, but never
provider-local secrets, physical credential locators, canonical-context paths
or provider output presented as approved truth.

### A4 — Side-effect class is closed and known before invocation

Every connector capability declares exactly one side-effect class from:

`read-only`, `reversible-write`, `publication`, `spending`, `destructive`,
`privileged`.

Protected effects require explicit existing authorization evidence before the
connector call. Classification does not itself authorize the effect and may not
be downgraded dynamically by a provider or adapter.

### A5 — Credentials are opaque references resolved only at runtime boundary

Canonical/public records store credential references, never credential
material. A credential reference is bound to semantic client identity,
connector identity, environment and allowed capability/scope. Wrong-client,
wrong-environment, wrong-connector or wrong-capability resolution fails closed.
Secrets must be redacted from errors, logs, snapshots, fixtures and provenance.

### A6 — Retry and external mutation reuse Phase 5 durability rules

Phase 7 does not invent a second retry engine. Read-only operations may retry
only under an explicit connector retry policy. External mutations reuse the
Runtime durable claim/receipt boundary; an ambiguous claimed effect without a
receipt blocks automatic replay. A retry never switches connector/provider
silently, and a provider change requires a new explicit safe-boundary decision.

### A7 — Health, maturity, binding and authority are separate states

Connector health (`available | degraded | unavailable`) is operational evidence,
not permission or certification. Phase 7 maturity uses the closed labels
`declared`, `structurally-ready`, `bound`, `validated`,
`production-approved`. Mocked/contract tests can establish structural readiness
or validation evidence, but cannot alone establish `production-approved`.
Availability never grants publication, spend, deletion, canonical promotion or
human-decision authority.

### A8 — Domain connectors are introduced in governed priority order

After P7-WU1 and P7-WU2, P7-WU4 introduces domain connectors in this order:

1. measurement/analytics, starting with the first real Performance Learning
   measurement binding;
2. competitive research/source acquisition;
3. asset storage/retrieval;
4. CMS/publication staging;
5. social, e-mail, CRM and media only for a concrete client need plus explicit
   authority contract.

No live integration may be represented as production-ready solely because its
contract tests or test double pass.

## 4. Phase 7 work-unit sequence

### P7-WU1 — Connector contract and registry

- implement the frozen request/result/error/capability/binding/health/provenance
  contracts;
- add exact connector registry lookup from explicit binding;
- implement closed side-effect classification;
- prove no secret values can enter public serialized contracts.

### P7-WU2 — Credential-reference boundary

- implement opaque credential references and runtime-only resolution boundary;
- bind credential scope to client + connector + environment + capability;
- add cross-client/wrong-environment/wrong-capability and redaction tests.

### P7-WU3 — Provider/model execution adapter

- retain deterministic injected executors for tests;
- add bounded production provider/model adapter contract;
- normalize timeout, malformed response, refusal, rate-limit and partial result;
- record provider provenance without business authority.

### P7-WU4 — Domain connectors

- measurement/analytics first;
- competitive research second;
- asset retrieval and publication staging only after their authority surfaces
  are explicit;
- each connector receives its own permission matrix, failure taxonomy, test
  double, provenance mapping and human checkpoint for protected effects.

### P7-WU5 — Connector lifecycle

- install/update/disable/rollback with compatibility validation;
- preserve historical execution evidence when disabling/rolling back;
- never auto-migrate credential scope or authority.

### P7-WU6 — Validation and Phase 7 -> 8 handoff

- connector/security/client-isolation/failure matrices;
- full repository regression and `git diff --check`;
- maturity inventory using the closed labels from A7;
- `HANDOFF-7-TO-8-001.md`.

## 5. Baseline evidence

P7-C0 characterization baseline before production connector changes:

```text
81 tests, 81 pass, 0 fail
```

The focused baseline covers adapter boundaries, local-fs/OpenSquad adapters,
adaptive binding, explicit Runtime adapter binding, Admission, execution
recovery/idempotency and implementation continuity.

## 6. Preserved authority and security invariants

1. Execution Control authorizes and routes; connectors consume admitted intent.
2. Runtime records operational effects; it does not select providers or create
   business authority.
3. Credentials never enter canonical context, Work, Deliverable, Review, QA,
   benchmark or Studio definitions as secret material.
4. Connectors cannot write canonical institutional memory directly.
5. Connector/provider identity is explicit and never inferred from business
   semantics.
6. Cross-client credential or connector use fails closed.
7. No provider fallback or mutation replay occurs silently.
8. Human authority remains required for direction, taste, risk, canonical
   promotion, publication, spending, destructive actions, legal and reputation
   decisions.

## 7. Explicit non-scope at P7-C0/C1

- no live provider authentication;
- no live analytics/research call;
- no connector installation or credential material;
- no dashboard or operator UI;
- no autonomous tool selection;
- no automatic publication/spending;
- no automatic context/memory promotion;
- no claim that mocked tests certify a production connector.

## 8. Next gate

P7-C0 is complete and P7-C1 A1-A8 are frozen by workspace-owner approval.
P7-WU1 may proceed within this boundary, beginning with characterization and
contract tests before production connector-contract or registry changes.
