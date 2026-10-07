# P5-WU1 — Production orchestration inventory and contract freeze (001)

Status: **C1 FROZEN — D1–D5 approved 2026-09-24 by the workspace owner ("Aprovado", Claude Desktop, native)**

```yaml
work_unit: P5-WU1
phase: 5
checkpoint: C0 baseline -> C1 contract freeze (frozen 2026-09-24)
owner: claude-code
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
base_commit: e07675f
production_code_changed: false
tests_added:
  - tests/architecture/phase5ExecutionContractFreeze.test.js
canonical_inputs:
  - docs/architecture/claude-code-phases-5-7-9-implementation-protocol.md (§6.2–§6.4)
  - docs/architecture/creatio-execution-control-runtime-interface-v1.md
  - docs/architecture/agency-phase5-entry-pl-connector-decision-001.md
  - docs/architecture/handoffs/HANDOFF-4-TO-5-001.md
```

## 1. C0 baseline: live trace

We traced one Product Operations request toward `executeAdmittedRequest`
through the source. The main finding: **no production path reaches the Runtime
facade.** Every stage exists and is certified in isolation. No code composes
them.

| Stage | Module (certified, §6.3 do-not-rebuild) | Called by production code? |
|---|---|---|
| Work readiness | `src/product-operations/readiness.js` `evaluateWorkReadiness` | yes (Product Operations) |
| Strategic readiness / authorization | `src/product-operations/fast1-gate.js` | tests only |
| Context projection | `src/product-operations/exec-context/exec-context-builder.js` | tests only |
| Resolution | `src/resolution/coordinator.js` `resolveResolution` | **no caller** |
| Routing | `src/execution-control/routing/engine-resolver.js` | tests only |
| Anti-fallback | `src/execution-control/routing/anti-fallback.js` | tests only |
| Admission composition | — | **does not exist** |
| Runtime facade | `src/runtime/execution-runtime.js` `executeAdmittedRequest` | **no caller** |
| Materialization | `src/runtime/materializer.js` | facade only |
| Deliverable registration | `src/product-operations/deliverableModel.js` (`RUNTIME_BUILD` origin) | manual, not wired to results |
| Adaptive binding status | `src/product-operations/agencyAdaptiveBinding.js` | Phase 4 tooling only |

P5-WU2 is therefore **net-new orchestration** in Execution Control, built on top
of these modules. None of them needs to be rebuilt.

## 2. Missing transitions

| ID | Missing transition | Consequence |
|---|---|---|
| G1.1 | No admission composer builds `ADMITTED_EXECUTION_REQUEST_V1` | nothing can call the facade legitimately |
| G1.2 | No producer of `execution_id` / `correlation_key` | identifiers exist only in test fixtures |
| G1.3 | No caller of `resolveResolution` | `resolver_result_ref` has no production source |
| G1.6 | No Work → `ResolverRequest` mapper (artifact_targets, context_requirements) | Resolver input cannot be derived from a Work |
| G1.7 | No canonical Review decision → human-decision record | FAST-1 `createHumanDecisionRecord` is synthetic |
| G1.8 | No routing output → `execution_binding` mapping | executor/adapter would have to be hand-set |
| G1.9 | Runtime result → Deliverable registration not wired | `RUNTIME_BUILD` origin exists but has no producer |

## 3. Implicit fields

| ID | Field | Current behavior |
|---|---|---|
| G1.5 | client identity | only implicit via `options.instanceRoot`; no request field |
| G1.5 | authorization evidence | only booleans in `admission_path`; no evidence reference |
| G1.5 | binding reference (adaptive loops) | absent; PL connector decision requires it |
| I1 | `session_requirement.session_correlation` | validated as present by fixtures, ignored by facade |
| I2 | `retry_correlation.idempotency_key` | ignored by facade (no idempotent replay) |
| I3 | `materialization_input.effective_context_refs` | ignored by facade |
| I4 | `resolver_result_ref` typed `string|object` in the contract | materializer requires a Core `ResolverResult` object |
| I5 | `admission_path` flags | facade checks they are booleans, never that they are `true` |
| I6 | `adapter === 'opensquad'` | facade special-cases the explicit adapter to wire the derived-output emitter (explicit, not inferred; acceptable) |

## 4. Duplicate decisions

| ID | Decision | Duplicates |
|---|---|---|
| DD1 | Readiness | FAST-1 `evaluateStrategicReadiness` vs canonical `evaluateWorkReadiness` (`readiness.js:455`) |
| DD2 | Visual block / no suitable executor | `engine-resolver.resolveEngine` vs `anti-fallback.preventSilentHtmlFallback` |

The P5-WU2 composer must call **one** of each. The proposal is the canonical
`evaluateWorkReadiness`, and `resolveEngine` as the routing decision.
Anti-fallback runs as a guard on the result, not as a second router.

## 5. Result-shape divergence (G1.4)

The certified facade result differs from interface contract §10. The
characterization test pins the facade result as it is today.

| Contract §10 (`RUNTIME_EXECUTION_RESULT_V1`) | Certified facade |
|---|---|
| `status: successful \| failed` | `status: completed \| failed` |
| `failure.runtime_failure_code` | `failure.failure_code` |
| `failure.non_authoritative_operational_detail` | `failure.detail` |
| `failure.stage` | `failure.stage` (`materialize`) |
| `failure.admission_reference?` | `failure.execution_id` |
| `materialization_status` | — (absent) |
| `allowed_output_references` | — (absent) |
| `provenance` | — (absent) |
| — | `executor_bound`, `adapter_bound` (extra) |

## 6. Frozen minimum contracts (proposed)

### 6.1 Admitted request (input)

The eight V1 blocks stay as they are and are all mandatory at the facade (under
test). The fields below are added. `interface_version` stays `v1` because the
facade ignores unknown keys, so the additions are backward compatible.

```yaml
client_identity:                      # NEW (D3) — from <instanceRoot>/client-identity.json
  client_slug: string                 # stable slug, never derived from instance.json
admission_proof:
  authorization_evidence_ref: string  # NEW (D3) — reference to the human decision record; != correlation_key
  binding_status:                     # NEW (D3) — REQUIRED for adaptive loops, absent otherwise
    loop_id: string
    status: BOUND | UNBOUND
    binding_ids: [string]
```

Identifier ownership stays separated. Each is produced by exactly one owner:

| Identifier | Owner | Crosses the boundary? |
|---|---|---|
| `work_id` | Product Operations | optional, in `execution_identity` |
| `deliverable_id` | Product Operations | optional, in `execution_identity` |
| `execution_id` | Execution Control (composer) | yes |
| `correlation_key` | Execution Control (composer) | yes, distinct from `execution_id` |
| `authorization_evidence_ref` | Product Operations (review record) | yes, distinct from `correlation_key` |
| `build_ref` | Resolver (`sha256:<64hex>`) | yes |
| `session_id` | Runtime | result only |
| `fs_key` | Runtime-internal | **never** (rejected, under test) |

### 6.2 Runtime result (output)

The certified facade is not rebuilt. Instead:

- **the contract adopts the facade names** via the mapping table in §5 (D2);
- in P5-WU2, three fields are added to the facade result without touching the
  existing keys: `materialization_status`, `allowed_output_references` and
  `provenance`.

## 7. Rulings at C1 (human gate — approved 2026-09-24)

| ID | Proposed ruling | Rationale | Cost if wrong |
|---|---|---|---|
| D1 | The Execution Control composer calls `resolveResolution` at admission time. Product Operations only projects the inputs. | fresh evidence; no authority moves to Runtime or Product Operations | resolution runs twice if Product Operations later needs it earlier |
| D2 | Amend contract §10 to the certified facade names (mapping table). Add the three missing result fields additively in WU2. | §6.3 forbids rebuilding the facade | one contract amendment |
| D3 | Additive V1 fields: `client_identity`, `admission_proof.authorization_evidence_ref`, `admission_proof.binding_status` (mandatory for adaptive loops) | closes G1.5; satisfies the PL connector decision's P5-WU1 obligation | a later V2 bump if the reviewers require a version change |
| D4 | The composer refuses to emit a request unless **all** `admission_path` flags are `true`. Runtime stays structural-only. | keeps authority in Execution Control; the facade is unchanged | none at Runtime; composer tests carry the guarantee |
| D5 | The composer generates `execution_id = exec-<uuid>` and `correlation_key = adm-<uuid>`, always distinct. | closes G1.2 | cosmetic, if another format is preferred |

The following stay deferred:

- session reuse and `session_correlation` semantics (I1) and idempotent replay
  (I2) — P5-WU4;
- `effective_context_refs` (I3) — WU3;
- C04 authorization decomposition — blocked on a separate human approval;
- the FAST-1 synthetic human-decision record (G1.7) is **not** used as
  authorization evidence until a canonical Review mapping exists.

## 8. Acceptance evidence (protocol §6.4)

| Criterion | Evidence |
|---|---|
| No physical Runtime path crosses the boundary | test `[request] physical Runtime key never crosses the boundary`, `[result] ... characterized` (no `fs_key`, no path) |
| No implicit adapter inference | test `[request] adapter is never inferred ...` plus the existing C09 tests |
| No execution without client identity and admission evidence | frozen here as D3/D4; enforced by the composer in WU2 (the facade alone cannot enforce it: I5) |
| Deterministic contract tests | `tests/architecture/phase5ExecutionContractFreeze.test.js` (9 tests: tmpdir only, no network, no instance data) |
| Import-direction boundary | tests `[boundary]` ×3: Runtime/Resolver do not import upward; Product Operations does not import the facade or materializer; only Execution Control may call the facade |

Validation on 2026-09-24: `node --test tests/architecture/*.test.js tests/runtime/*.test.js` → 81/81 pass.

## 9. Next safe action

D1–D5 were approved on 2026-09-24 and the C1 freeze is recorded in the control
YAML. Next is P5-WU2, the Execution Control admission composer, including the
missing-binding fail-closed test required by the PL connector decision. Its
design is presented to the workspace owner before production code is written,
because the authorization-evidence input touches the P5-WU3 boundary.
