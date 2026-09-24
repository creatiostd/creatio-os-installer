# Claude Phase 5 — Gap Map and Test Plan (Preparatory)

Status: **PREPARATORY — NO AUTHORITY**
Author: Claude (Shadow Reviewer during Phase 4)
Date: 2026-09-24
Base commit: `4eb532f` (`feat/agency-phase3`)
Branch: `claude/phase-05-prep`

## 0. Authority statement

This document is green-parallel preparation permitted to Claude while Phase 4
(owner: Codex) is at checkpoint C2,
`awaiting-explicit-human-calibration-decisions`.

It does NOT:

- open Phase 5, or claim that the Phase 5 entry gate is satisfied;
- record, imply, or substitute for any human calibration decision;
- authorize production code changes, file moves, or architecture changes;
- replace the governed Phase 4 → Phase 5 handoff.

It must be reconciled with the future
`docs/architecture/handoffs/HANDOFF-CODEX-TO-CLAUDE-<NNN>` record before
P5-WU1 begins. Where they conflict, the handoff and the live repository win.

Note: at the base commit, `creatio-implementation-control.yaml`,
`creatio-implementation-continuity-v1.md`, `AGENTS.md`, and `CLAUDE.md` exist
only as untracked files in the main checkout. They were read there and are not
part of this branch.

## 1. Sources inspected (read-only)

Architecture:

- `docs/architecture/claude-code-phases-5-7-9-implementation-protocol.md`
- `docs/architecture/creatio-arch-10-post-build-baseline.md`
- `docs/architecture/creatio-runtime-boundary-contract-v1.md`
- `docs/architecture/creatio-execution-control-runtime-interface-v1.md`
- `docs/architecture/creatio-execution-authorization-boundary-v1.md`
- `docs/architecture/creatio-product-operations-boundary-v1.md` (sections 1–3)

Code:

- `src/runtime/execution-runtime.js`
- `src/runtime/build-reference.js`
- `src/runtime/materializer.js` (exports)
- `src/execution-control/routing/{engine-resolver,anti-fallback}.js`
- `src/execution-control/context/creator-critic-isolation.js` (location)
- `src/product-operations/fast1-gate.js` (exports)
- `src/product-operations/exec-context/exec-context-builder.js` (exports)
- `src/product-operations/deliverableModel.js` (build-reference import)
- `bin/creatio-os.js`, `src/lib/loopExecution.js` (entry points)

## 2. Headline finding

**No production path reaches `executeAdmittedRequest`.** The request path
Product Operations → Execution Control → Runtime exists only as contracts and
tests.

Evidence at `4eb532f`:

| Surface | Production callers in `src/` or `bin/` | Test callers |
| --- | --- | --- |
| `executeAdmittedRequest` | none | `tests/runtime/executionRuntime.test.js`, `tests/runtime/adapterBinding.test.js`, `tests/regression/w14*`, `w16*`, `w18*` |
| `resolveEngine` / `preventSilentHtmlFallback` | none | `tests/studio/fast5b/integration.test.js`, architecture/invariant tests |
| `enforceOperationAuthorization` | only `fast3-gate.js` (import) | `tests/studio/fast1-*`, `fast3-*` |
| `buildExecutionContext` | none outside its module | tests |
| `resolveResolution` | none | tests |
| `lookupRuntimeBuildReference` | `deliverableModel.js` | tests |

The only CLI execution path, `bin/creatio-os.js` → `runExecutionBridge`
(`src/lib/loopExecution.js`), drives the AI-Loop orchestrator. It is not the
agency execution plane and does not cross the Runtime facade.

Consequence: P5-WU2 is net-new orchestration, not a rewiring. Nothing in the
current tree assembles an `ADMITTED_EXECUTION_REQUEST_V1`.

## 3. Gap map by work unit

### P5-WU1 — Inventory and contract freeze

| ID | Gap | Evidence | Proposed treatment |
| --- | --- | --- | --- |
| G1.1 | No Execution Control admission composer exists. Readiness, authorization, routing, anti-fallback, and binding are separate functions with no caller that combines them. | §2 table | Freeze a single composer contract (input: Product Operations projection plus authoritative references; output: admitted request or structured denial). |
| G1.2 | No producer of `execution_id` or `admission_proof.correlation_key`. | Interface §4 assigns both to Execution Control; no code creates them. | Decide the generation rule (opaque UUID vs. derived) and whether the identity is logged anywhere, given that Execution Control is non-persistent. |
| G1.3 | No producer of `materialization_input.resolver_result_ref`. `resolveResolution` has no production caller. | `src/resolution/coordinator.js` | Freeze who calls the Resolver: Execution Control before admission, or Product Operations as a projection input. This is an ownership question and must be settled before WU2. |
| G1.4 | The result shape differs from `RUNTIME_EXECUTION_RESULT_V1`. | `execution-runtime.js` returns `status: completed/failed`, `executor_bound`, `adapter_bound`, and `failure.{failure_code, detail}`. Interface §10 specifies `successful/failed`, `materialization_status`, `allowed_output_references`, `provenance`, and `failure.{runtime_failure_code, non_authoritative_operational_detail}`. | Record the divergence explicitly. Either amend the contract to match the certified facade, or plan a versioned facade change. Do not reconcile silently. |
| G1.5 | Client identity and binding reference have no field in the admitted request. | Interface §3; the protocol requires them to stay separate from `execution_id` and `build_ref`. | Decide whether they travel only as `instanceRoot` (an invocation option) plus `work_id`, or need an explicit field. |
| G1.6 | `exec-context-builder.js` is documented as malformed or partial. | Interface §14 | Before WU2 consumes it, run a read-only audit of its projection fields. |

### P5-WU2 — Production wiring

| ID | Gap | Treatment |
| --- | --- | --- |
| G2.1 | No orchestration entry point, whether a CLI command or a Product Operations handoff. | Add one bounded Execution Control entry point under `src/execution-control/`, with no barrel `index.js`. |
| G2.2 | Routing output (`CLAUDE_CODE`, `HTML_CSS`, `BLOCKED`) is not mapped to `execution_binding.executor` or `adapter`. | Write an explicit mapping table owned by Execution Control. It must not infer anything from the vertical, artifact kind, or `build_ref` (interface §6). |
| G2.3 | `admission_path` booleans are validated as booleans but never required to be `true`. A request with every flag `false` passes Runtime validation. | Decide whether Execution Control must refuse to emit a request with any `false` flag. The Runtime check stays structural. |
| G2.4 | The Runtime facade imports `adapters/opensquad/opensquad.js` directly and hard-codes `adapter === 'opensquad'`. | This is accepted by the ARCH-10 baseline §4 and is not a WU2 defect. Adapter dispatch generalization stays deferred until a second real adapter exists. |
| G2.5 | Product Operations consumption of the Runtime result, such as Deliverable registration from `execution_id`, `build_ref`, and `session_id`, is not wired. | Keep it outside Runtime. Product Operations updates its own records through its own boundary (interface §10). |

### P5-WU3 — Authorization decomposition (C04)

| ID | Gap | Treatment |
| --- | --- | --- |
| G3.1 | `C04_DECISION=DEFER` is still in force. FAST-1 mixes readiness (A), a synthetic human-decision prototype (B), and authorization (C). | **Blocked on human architecture approval.** Phase 5 may prepare a decomposition proposal but must not execute it. |
| G3.2 | `createHumanDecisionRecord` is synthetic and not tied to `reviewModel.js`. | The prerequisite is a projection of canonical review decisions designed for authorization consumption. |
| G3.3 | FAST-3 imports three FAST-1 exports. | Any extraction must keep those exports stable or migrate FAST-3 in the same unit. |
| G3.4 | Interim wiring. | Until C04 is approved, the WU2 composer may call `enforceOperationAuthorization` from FAST-1 in place. This is consumption, not a move, and must be documented as interim. |

### P5-WU4 — Idempotency and recovery

| ID | Gap | Evidence | Treatment |
| --- | --- | --- | --- |
| G4.1 | Retrying the same `execution_id` with `session_needed: true` creates a new session every time. The contract prohibits ambiguous duplicate sessions. | `materializeResolution(..., { session: true })` runs on every call, and `session_correlation` is never read. | Define and implement session reuse keyed on `session_correlation`, or make a new session per retry explicit in the result provenance. |
| G4.2 | `retry_correlation.idempotency_key` is accepted but unused. | facade | Decide whether it is required in V1 or stays inert. |
| G4.3 | The failure path can open a session only to record a failure. | facade `catch` branch | Confirm against interface §8. The current code gates this on `session_needed`, which appears compliant. Add a test. |
| G4.4 | Materialization is idempotent per `build_ref` with divergence rejection. | materializer `readExistingBuildRecord` | Already covered by the W14 regression. Keep it in the WU4 suite. |
| G4.5 | Failure provenance is best-effort, and errors inside it are swallowed silently. | facade | Decide whether a failure to write provenance must surface in the result, for example as `provenance_recorded: false`. |

### P5-WU5 — Validation and handoff

| ID | Gap | Treatment |
| --- | --- | --- |
| G5.1 | Import-direction rules exist only in documents. | Add a static test: Runtime must not import `execution-control/`; Product Operations must not import `execution-runtime.js`; adapters must not import policy modules. |
| G5.2 | The Performance Learning connector is unbound. | This is a Phase 5 entry-gate item. Its treatment (bind it, or record an accepted limitation) must come from the human decision and must not be decided in Phase 5. |
| G5.3 | Handoff record. | Produce `HANDOFF-CLAUDE-TO-CODEX-<NNN>` in the continuity-protocol §7 schema. |

## 4. Test plan

All tests use temporary `instanceRoot` directories and never write
repository-root Runtime state.

### 4.1 Contract tests (WU1)

1. Composer rejects a missing or empty `work_id` projection with a structured denial and no Runtime call.
2. Composer never emits `fs_key` anywhere in the admitted request, checked by deep key scan.
3. Composer output passes every structural check in `executeAdmittedRequest`, using a fixture resolver result.
4. `execution_id` ≠ `build_ref` ≠ `correlation_key`, and each is non-empty.
5. Result-shape conformance: a snapshot of the facade result keys against whichever contract version is frozen (G1.4).

### 4.2 Wiring tests (WU2)

1. End-to-end happy path: projection → composer → `executeAdmittedRequest` → `status` success, `build_ref` preserved, no Deliverable/Review/QA files written.
2. Readiness not satisfied → denial before Runtime. Spy on the Runtime facade and assert it is not called.
3. Human decision `PENDING` → denial. Agent self-approval → denial through `denyAgentAutoApproval`.
4. Routing `BLOCKED` → denial, with no silent fallback to `HTML_CSS`.
5. Binding is explicit: the same projection with different verticals yields the same binding unless the routing inputs differ. This is a no-inference property test.
6. `adapter: "opensquad"` emits compatibility output only when explicitly bound. This is a regression of BUILD-UNIT-03.
7. Any `admission_path` flag `false` → composer refuses (G2.3), if that rule is adopted.

### 4.3 Authorization tests (WU3, only if C04 is approved)

1. The FAST-1 test suites (`tests/studio/fast1-strategic-control.test.js`, `tests/studio/fast3-creative-quality.test.js`) pass unchanged.
2. The extracted evaluator fails closed on every missing input.
3. The evaluator consumes canonical review evidence, not `createHumanDecisionRecord`.

### 4.4 Idempotency and recovery tests (WU4)

1. The same `execution_id` retried twice with `session_needed: true` and the same `session_correlation` yields one session, or two sessions explicitly correlated in the result, depending on the G4.1 ruling.
2. The same `build_ref` with divergent resolution is rejected. This comes from the existing W14 test.
3. Materialization failure with `session_needed: false` produces no session directory.
4. Materialization failure produces a `failure` object with `execution_id` and `stage` and does not change Work, Review, or Deliverable state.
5. A mismatched retry `execution_id` throws structurally before any filesystem write.

### 4.5 Boundary and regression gate (WU5)

1. Static import-direction test (G5.1).
2. The facade-uniqueness test (`tests/runtime/executionRuntime.test.js` C10) stays green.
3. The full repository regression passes against the baseline recorded in the Phase 4 → 5 handoff.
4. `git diff --check` passes, and no repository-root `runtime/` directory appears after the suite.

## 5. Decisions required before or at P5-WU1

These are listed for whoever holds authority. Claude does not decide them here.

1. Ownership of the Resolver call (G1.3).
2. Contract amendment vs. facade change for the result shape (G1.4).
3. Session-reuse semantics on retry (G4.1).
4. Whether a `false` `admission_path` flag is a composer refusal (G2.3).
5. C04 authorization decomposition: human architecture approval (G3.1).
6. Performance Learning connector treatment at Phase 5 entry (G5.2).

## 6. Pending human gate (unchanged by this document)

Phase 4 C2 still requires an explicit human decision on:

- `calibration-competitive-intelligence-discrimination-001`
- `calibration-performance-learning-discrimination-001` (with its connector limitation)

Nothing in this document records or implies either decision.
