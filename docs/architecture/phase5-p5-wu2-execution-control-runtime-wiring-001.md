# P5-WU2 — Execution Control to Runtime production wiring (001)

Status: **COMPLETE — implementation and acceptance evidence recorded 2026-09-24**

```yaml
work_unit: P5-WU2
phase: 5
owner: claude-code
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
approval_basis:
  - P5-WU1 C1 contract freeze D1-D5 approved by workspace owner on 2026-09-24
  - P5-WU2 design approved by workspace owner on 2026-09-24
production_modules:
  - src/execution-control/admission/admission-composer.js
  - src/runtime/execution-runtime.js
primary_acceptance_tests:
  - tests/execution-control/admissionComposer.test.js
  - tests/runtime/executionRuntime.test.js
  - tests/runtime/adapterBinding.test.js
  - tests/architecture/phase5ExecutionContractFreeze.test.js
continuity_test:
  - tests/architecture/implementationContinuity.test.js
next_gate: P5-WU3 design only — separate human architecture approval required
```

## 1. Approved contract basis

P5-WU2 implements the D1–D5 rulings frozen in P5-WU1 without changing their
authority boundaries.

| ID | Approved ruling | P5-WU2 implementation |
| --- | --- | --- |
| D1 | Execution Control calls `resolveResolution` during admission. | The admission composer resolves the authoritative materialization input before Runtime invocation and refuses a non-materializable resolution. |
| D2 | Preserve the certified Runtime facade names/status; add `materialization_status`, `allowed_output_references`, and `provenance`. | `executeAdmittedRequest` keeps `completed | failed` and adds only the approved result fields. |
| D3 | Add `client_identity`, `admission_proof.authorization_evidence_ref`, and adaptive-loop `binding_status`. | The composer requires current client identity and authorization evidence and carries explicit binding status for adaptive loops. |
| D4 | Emit `EXECUTION_CONTROL_ADMITTED_V1` only after every `admission_path` boolean is true. | Admission fails closed before Runtime when any required precondition is absent or false. |
| D5 | Execution Control owns distinct `exec-<uuid>` and `adm-<uuid>` identifiers. | The composer generates both identifiers and enforces separation. |

## 2. Production wiring and authority boundaries

`src/execution-control/admission/admission-composer.js` is the bounded
production caller of `executeAdmittedRequest`. It composes an admitted request
only after:

- Work readiness succeeds;
- the supplied client identity matches the canonical instance identity;
- human authorization evidence exists and targets the current Work revision;
- an adaptive-loop request has an explicit acceptable binding state;
- canonical routing and the anti-fallback guard succeed;
- an explicitly supplied executor agrees with the canonical routing result;
- `resolveResolution` returns a materializable result; and
- all admission-path conditions are true.

Runtime remains structural. It does not reauthorize, reroute, infer an adapter,
or make Product Operations decisions. Its public result exposes semantic output
references and provenance, but not `fs_key`, `materialized_root`, the instance
root, or Runtime physical paths. Operational failure records keep full internal
detail while the public failure payload is sanitized when a physical Runtime
path would otherwise leak.

Product Operations receives a `RUNTIME_BUILD` Deliverable only after Runtime
returns `status: completed`. A failed execution creates no Deliverable. P5-WU2
does not derive Runtime filesystem keys or public physical paths.

The small duplicate-build guard in the composer prevents an immediately
duplicate Runtime-build Deliverable. Full retry, idempotency, interruption, and
recovery semantics remain deferred to P5-WU4.

## 3. Acceptance evidence

The P5-WU2 acceptance suite covers the protocol requirements:

| Requirement | Evidence |
| --- | --- |
| Happy-path end-to-end wiring | `admissionComposer.test.js` verifies admission → Runtime → completed `RUNTIME_BUILD` Deliverable. |
| Missing admission | Missing human authorization evidence fails before Runtime. |
| Stale evidence | Authorization targeting a stale Work revision is refused. |
| Wrong client | Client identity mismatch is refused. |
| Missing binding | Canonical `performance-learning-loop-v1` with an unbound live-metrics requirement fails closed before Runtime. |
| Executor/routing mismatch | An explicit executor that contradicts canonical routing is refused. |
| Duplicate execution | A second build already represented by the Work is refused at the bounded P5-WU2 guard. |
| Resolution failure | Non-materializable resolver output is refused before Runtime. |
| Adapter/materialization failure | A real OpenSquad operational failure is returned as `failed` / `not_materialized`, with no Deliverable and no physical-path leakage. |
| Runtime authority boundary | Runtime remains structural; no authorization, routing, or implicit adapter selection moved into the facade. |
| Public boundary hygiene | Runtime/admission tests assert no `fs_key`, `materialized_root`, instance root, or `/runtime/materialized/` path is serialized. |

Targeted verification on 2026-09-24:

```text
node --test --test-concurrency=1 \
  tests/architecture/phase5ExecutionContractFreeze.test.js \
  tests/runtime/executionRuntime.test.js \
  tests/execution-control/admissionComposer.test.js \
  tests/runtime/adapterBinding.test.js

40 tests, 40 pass, 0 fail
```

Continuity verification after allowing automatic execution only for an
already-approved work unit explicitly marked `in-progress`:

```text
node --test --test-concurrency=1 tests/architecture/implementationContinuity.test.js

2 tests, 2 pass, 0 fail
```

Full repository verification:

```text
npm test

2393 tests, 2392 pass, 1 fail
```

The sole failure is the existing `po8RealUseReadiness.test.js` A1 environment
gate, which requires `main` (or the historical CRU1 corrective branch). The
active Phase 5 worktree is intentionally on
`claude/phase-05-production-execution`. This branch gate is documented in the
Phase 4 review/handoff evidence and is not weakened to make a feature worktree
green. No P5-WU2 functional regression was found by the full suite.

## 4. Performance Learning constraint carried forward

`performance-learning-loop-v1` remains **UNBOUND for live measurement through
all of Phase 5** under
`agency-phase5-entry-pl-connector-decision-001.md`.

- Phase 5 must fail closed before Runtime for live metric collection while the
  binding is unavailable.
- No live measurement connector is installed, authenticated, simulated, or
  inferred in Phase 5.
- Only operator-supplied or frozen datasets with provenance are permitted for
  Performance Learning, with `live_measurement: false`.
- Phase 5 must not claim live analytics readiness.
- The first real measurement binding remains deferred to Phase 7 / P7-WU4,
  under the connector and credential boundaries defined there.

## 5. Explicit non-scope and next gate

**P5-WU3 was not implemented.**

P5-WU2 consumes authorization evidence as an input boundary only. It does not
define the canonical Review → execution-authorization projection, does not
create a second human-decision model, and does not move FAST-1/FAST-3 authority
into Execution Control.

The next safe action is **P5-WU3 DESIGN ONLY**:

1. map the canonical `reviewModel.js` evidence needed by execution;
2. define the read-only authorization input projection;
3. prove Product Operations readiness authority is unchanged;
4. prove Review/Governance record authority is unchanged; and
5. present the bounded decomposition for a separate human architecture gate.

No P5-WU3 production implementation is authorized by this closure.
