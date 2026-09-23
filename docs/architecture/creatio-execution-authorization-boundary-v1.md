# Creatio Execution Authorization Boundary v1

CREATIO_EXECUTION_AUTHORIZATION_BOUNDARY_V1

Status: ARCHITECTURE DECISION ONLY — CANDIDATE-04 RESOLVED
Phase: C04 — EXECUTION AUTHORIZATION BOUNDARY DECISION (post ARCH-10 / ARCH-10G)
Author: CREATOR (Claude) — decision document only
No production edit: yes
No file move: yes
No new persistence: yes
No build-unit created: yes

---

## Decision

C04_DECISION=DEFER

Authorization behavior embedded in FAST-1 (`enforceOperationAuthorization`, `denyAgentAutoApproval`) and referenced by FAST-3 (`enforceOperationAuthorization`, `denyAgentAutoApproval`, `HUMAN_DECISION_STATES`) CANNOT be separated into Execution Control without either:

- duplicating Readiness authority (FAST-1 consumes `evaluateWorkReadiness` from `readiness.js` which is a Product Operations derivation, not an authorization projection);
- duplicating Review / human-decision evidence semantics (FAST-1 defines synthetic `createHumanDecisionRecord` / `HUMAN_DECISION_STATES` that overlap with canonical `reviewModel.js` without being the same record family);
- creating a second human-decision authority (FAST-1's synthetic prototype is not the canonical review decision; extracting it into Execution Control would invent a second decision surface);
- moving FAST-1 wholesale into Execution Control (forbidden by `FAST1_FAST3_WHOLESALE_MOVE_FORBIDDEN`);
- turning Runtime into an authorization source (Runtime owns admission validation only; `executeAdmittedRequest` requires `admission_marker: EXECUTION_CONTROL_ADMITTED_V1` but does NOT evaluate readiness or human decisions — it validates admission proof only).

The exact blocker is that FAST-1 mixes four distinct concerns inside a single enforcement file (`fast1-gate.js`, 169 lines):

1. **Product Operations authority** — strategic readiness evaluation (`evaluateStrategicReadiness`) which consumes `readiness.js` derivation.
2. **Human / Governance evidence consumption** — synthetic `HUMAN_DECISION_STATES` and `createHumanDecisionRecord` (prototype, not canonical `reviewModel.js`).
3. **Execution authorization enforcement** — `enforceOperationAuthorization` which combines readiness + synthetic decision into an authorization result.
4. **Orchestration / composition** — `STRATEGIC_READINESS_ERROR_CODES` and anti-self-approval (`denyAgentAutoApproval`) which bind enforcement rules.

Because the authorization enforcement (`enforceOperationAuthorization`) is embedded in the same module that produces the readiness evaluation and holds the synthetic decision prototype, any extraction of authorization behavior out of FAST-1 requires first separating readiness derivation from authorization evaluation and replacing the synthetic decision prototype with canonical review evidence consumption. Both prerequisites are deferred (FAST-1 decomposition deferred to ARCH-10 / ARCH-09G1; FAST-3 checkpoint portion deferred; no authoritative `HumanDecision` canonical model exists outside `reviewModel.js`).

Therefore authorization extraction remains deferred until:
- FAST-1 is decomposed (readiness evaluation stays Product Operations; authorization enforcement separates);
- canonical human-decision evidence is consumed from `reviewModel.js` rather than synthetic prototype;
- Execution Control family (`src/execution-control/authorization/`) is designed with a bounded input contract that projects (not duplicates) existing authoritative state.

This decision does NOT move FAST-1 wholesale, does NOT move FAST-3 wholesale, does NOT duplicate any authority, and does NOT invent new persistence or new models. No production edits performed. Only this document is created.

---

## Current FAST Responsibility Map

### FAST-1 (`src/product-operations/fast1-gate.js`)

| Behavior | Classification | Evidence from live file |
|---|---|---|
| `evaluateStrategicReadiness` (readiness consumption) | **A — Product Operations authority** | Consumes `readiness.js` (`evaluateWorkReadiness`); produces `ready`, `status`, `missing`; does not persist new canonical state but derives from Work/state. |
| `FAST1_STRATEGIC_REQUIREMENTS` | **A — Product Operations authority** | Declares required context per Work; is a coordination declaration, not authorization policy. |
| `enforceOperationAuthorization` (readiness + decision combo) | **C — Execution authorization enforcement (mixed)** | Returns `{ allowed: true/false, deniedReason }`. Combines `strategicReadinessResult` (Product Operations derivation) + `humanDecisionRecord` (synthetic prototype, not canonical review). This is the authorization behavior that needs separation, but it is embedded with A and B. |
| `createHumanDecisionRecord` / `HUMAN_DECISION_STATES` | **B — Human / Governance evidence consumption (synthetic)** | Prototype only (`PENDING`, `ACCEPTED`). Not `reviewModel.js`. Creates a synthetic record rather than consuming the canonical Review authority. Extracting authorization without resolving this prototype creates a second decision authority. |
| `denyAgentAutoApproval` | **C — Execution authorization enforcement** | Guards against agent self-approval of required decision. This is genuinely authorization behavior, but it depends on the synthetic `decisionRecord` from B. |
| `STRATEGIC_READINESS_ERROR_CODES` | **D — Orchestration / composition** | Error vocabulary used by enforcement. Bound to FAST-1 implementation; not a separate authority. |

Mix confirmed: `enforceOperationAuthorization` (line ~90-150) takes both readiness result (A) and synthetic decision (B) and produces authorization (C). It does not separate inputs by authority or use projections; it consumes derived state directly from the same module.

### FAST-3 (`src/product-operations/fast3-gate.js`)

| Behavior | Classification | Evidence from live file |
|---|---|---|
| Creative quality judgment (`evaluateCritique`, `evaluateQualityDimensions`) | **A — Product Operations authority / Studio-linked** | Evaluates artifact against Studio criteria; produces `passed`, `failures`, `triggers`. Not authorization. |
| Concept / route integrity enforcement (`CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION`) | **C — Execution authorization (partial)** | Checks whether selected direction changed without decision evidence. References FAST-1 authorization semantics via import. |
| `enforceOperationAuthorization` import from FAST-1 | **C — Execution authorization enforcement (consumed)** | FAST-3 does NOT redefine authorization logic; it consumes it. This proves authorization behavior is centralized in FAST-1, not duplicated in FAST-3. |
| `denyAgentAutoApproval` import from FAST-1 | **C — Execution authorization enforcement (consumed)** | Same — imported, not redefined. |
| `reviewType: 'CREATIVE_REVIEW'` / prototype QA (`evaluateQA`) | **A / B — Product Operations / prototype evidence** | References canonical concepts but implements prototype behavior in the gate itself. Not a duplicate Review authority (references `reviewModel.js` concepts only). |
| Agent self-approval guard (`denyAgentQualitySelfApproval`) | **C — Execution authorization enforcement** | Guards agent from declaring final quality. Authorization behavior specific to FAST-3 enforcement. |

Key finding: FAST-3 uses FAST-1 exports (`enforceOperationAuthorization`, `denyAgentAutoApproval`, `HUMAN_DECISION_STATES`) directly (line 7). This confirms:
- FAST-3 does NOT duplicate authorization logic; it depends on FAST-1.
- Extracting authorization from FAST-1 without resolving FAST-3's dependency on FAST-1 authorization exports would break FAST-3.
- FAST-3's creative quality judgment (`evaluateCritique`) is independent of authorization and must NOT move into Execution Control.
- FAST-3's prototype review/QA references are bounded to the gate; they are not duplicate canonical authorities (`reviewModel.js` / `qaModel.js` remain the authoritative surfaces).

---

## Product Operations Authority Preserved

AUTHORITY_PRESERVATION_PROVEN

No authority is transferred out of Product Operations by this deferred decision. Explicit preservation:

- **Work** — remains `workModel.js` authority; authorization does NOT approve/reject Work (`workStatus` unchanged by authorization; see `docs/architecture/creatio-runtime-boundary-contract-v1.md` §10).
- **Requirements** — remains `requirementModel.js` / readiness derivation; authorization consumes (does not create) requirements.
- **Readiness** — remains `readiness.js` (`evaluateWorkReadiness`) derivation; authorization evaluates based on readiness result but does NOT mutate or duplicate readiness derivation logic.
- **Deliverable** — remains `deliverableModel.js`; authorization does NOT select, create, or mutate Deliverable lifecycle.
- **Review** — remains `reviewModel.js` (immutable, append-only, `REVIEW_STATES`, `recordReviewDecision`); authorization references review decision evidence but does NOT create Review records or become Review authority.
- **QA** — remains `qaModel.js`; authorization does not evaluate QA outcomes or create QA records.
- **Governance** — remains Governance authority (`governanceBoundaries`); authorization may reference Governance evidence but does NOT create Governance decisions or become Governance.
- **Operational Feedback** — remains Product Operations bounded state; authorization does not create or modify feedback records.
- **Context promotion** — authorization does NOT promote/demote Context; `readiness.js` explicitly prohibits this (`readiness.js` lines confirming no promotion/demotion).

Evidence from architecture contracts:
- `creatio-product-operations-boundary-v1.md` §2 defines Product Operations authority surfaces.
- `creatio-execution-control-boundary-v1.md` §2: Execution Control does NOT become Product Operations operational authority.
- `creatio-runtime-boundary-contract-v1.md` §7: Runtime must NOT change business state; authorization evaluation must stay separate from business mutation.

No new persistence family created. No `ExecutionControlModel`, no `HumanDecisionModel`, no second Review/QA authority introduced (`creatio-execution-control-boundary-v1.md` §13.12 — deferred family design; `creatio-product-operations-build-decision-v1.md` — no new persistence authorized).

---

## Execution Control Authorization Responsibility

AUTHORIZATION_BOUNDARY_DEFINED

Execution Control authorization evaluates ONLY:

> **WHETHER protected execution may proceed**, based on already-authoritative inputs.

It does NOT:
- approve Work (`workStatus` unchanged);
- create Review (`reviewModel.js` unchanged);
- create QA (`qaModel.js` unchanged);
- create Governance decisions (Governance authority preserved);
- decide canonical business truth (truth remains Product Operations / Governance);
- select or mutate Deliverable lifecycle (Deliverable remains Product Operations);
- promote/demote Context (Context mutation prohibited);
- become a persistence authority (Execution Control remains non-persistent per `creatio-execution-control-boundary-v1.md` §5).

Boundary definition:

```
Product Operations  -> authoritative facts / readiness result / review evidence / governance evidence / work identity
Execution Control     -> authorization evaluation (whether protected execution permitted)
Runtime               -> admitted execution only (executeAdmittedRequest validates admission proof, not readiness/decision)
```

This separation is logical only at this deferred phase. Physical separation (`src/execution-control/authorization/`) is deferred (see Physical Placement Decision). The authorization behavior currently embedded in `fast1-gate.js` (`enforceOperationAuthorization`) is the exact behavior that must be extracted, but its extraction requires resolving FAST-1's internal mix first.

---

## FAST-1 Boundary

FAST1_FAST3_WHOLESALE_MOVE_FORBIDDEN

FAST-1 (`src/product-operations/fast1-gate.js`) remains intact. What stays inside FAST-1:

- `evaluateStrategicReadiness` — Product Operations readiness derivation (consumes `readiness.js`).
- `FAST1_STRATEGIC_REQUIREMENTS` — strategic context requirements declaration.
- `createHumanDecisionRecord` / `HUMAN_DECISION_STATES` — synthetic prototype (remains bounded to FAST-1; is NOT promoted to canonical model; does NOT become second Governance authority).
- `STRATEGIC_READINESS_ERROR_CODES` — enforcement vocabulary bound to FAST-1.
- `denyAgentAutoApproval` — authorization enforcement that depends on synthetic decision prototype. Remains in FAST-1 until prototype is resolved against canonical `reviewModel.js` evidence.
- `enforceOperationAuthorization` — authorization evaluation that mixes readiness (A) + synthetic decision (B). Remains in FAST-1; its extraction is deferred because it requires separating A from B first.

Only genuinely Execution-Control-owned authorization behavior may be extracted in the future. At present, the authorization behavior (`enforceOperationAuthorization`) is embedded with Product Operations derivation (`evaluateStrategicReadiness`) and synthetic evidence (`createHumanDecisionRecord`). Separating C from A+B requires a decomposition step that is deferred.

No edit to `fast1-gate.js` performed.

---

## FAST-3 Boundary

FAST-3 (`src/product-operations/fast3-gate.js`) remains intact.

What stays inside FAST-3:

- Creative quality judgment (`evaluateCritique`, `evaluateQualityDimensions`, `FAST3_ERROR_CODES`) — must NOT move into Execution Control. This is a Studio-linked evaluation, not authorization.
- Concept / route integrity enforcement (`CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION`) — enforcement behavior that uses authorization evidence; remains in FAST-3 because FAST-3 is the creative-quality gate that requires it.
- Prototype Review / QA references (`reviewType: 'CREATIVE_REVIEW'`, `evaluateQA`) — bounded prototype references, not duplicate canonical authorities.
- `denyAgentQualitySelfApproval` — authorization guard specific to creative quality self-approval; remains with FAST-3 enforcement.

FAST-3 imports authorization behavior from FAST-1 (`enforceOperationAuthorization`, `denyAgentAutoApproval`, `HUMAN_DECISION_STATES`). This dependency confirms authorization is centralized in FAST-1, not duplicated. Extracting authorization requires either:
- keeping the FAST-1 export available (so FAST-3 can continue importing it), or
- redesigning FAST-3 to consume a new Execution Control authorization projection (requires authorization family design — deferred).

No wholesale move of FAST-3 performed. No edit to `fast3-gate.js` performed.

---

## Authorization Input Contract

If authorization were extracted (future, after FAST-1 decomposition), the minimum input contract must be projections/references of existing authoritative state — NOT duplicated authority:

- **Work identity / state projection** (`workId` / work state reference from `workModel.js`) — projection only; authorization does not create or change Work.
- **Readiness result** (projection of `evaluateWorkReadiness` result from `readiness.js`) — reference, not derivation; authorization consumes the result, does not re-run readiness logic.
- **Human-decision evidence** (canonical `reviewModel.js` reference — `REVIEW_STATES`, `required`, `status` fields) — must consume canonical review evidence, not synthetic prototype (`createHumanDecisionRecord`). This is the blocker: canonical review model does not currently expose a decision-state projection designed for authorization consumption; FAST-1's synthetic prototype fills this gap but is not authoritative.
- **Governance evidence** (reference projection of Governance decision/state where applicable) — authorization may reference governance evidence but does not become Governance.
- **Operational binding** (`operationalBinding.js` reference — work binding state) — authorization may verify binding but does not create/modify binding.
- **Protected-operation identity** (operation identifier / scope reference) — authorization evaluates whether the operation is protected; does not define work or operation scope.
- **Existing routing / anti-fallback evidence** (`engine-resolver.js` / `anti-fallback.js` results) — authorization is separate from routing; authorization answers WHETHER, routing answers HOW. Authorization may reference routing evidence but does not select executors.

No new input family invented. All inputs reference existing surfaces already verified in architecture contracts (`creatio-execution-control-boundary-v1.md`, `creatio-execution-control-runtime-interface-v1.md`, `creatio-runtime-boundary-contract-v1.md`).

---

## Authorization Result Contract

Future authorization result (if authorization family designed) must be:

- **Non-persistent** — Execution Control remains non-persistent (`creatio-execution-control-boundary-v1.md` §5; `creatio-execution-composition-contract-v1.md` §4 — C4 preserved). No new canonical record family.
- **Bounded execution evidence / projection** — passes authorization status and minimal evidence downstream; is NOT Work, NOT Review, NOT QA, NOT Governance, NOT Deliverable, NOT Runtime build, NOT Context.
- **Fail-closed by default** — any missing input, ambiguous evidence, or unverified state results in `allowed: false` (denied). Authorization does not default to open.
- **Does NOT authorize Runtime by itself** — Runtime validates admission proof (`admission_marker: EXECUTION_CONTROL_ADMITTED_V1`) independently; authorization evaluation and runtime admission validation are separate steps (see `src/runtime/execution-runtime.js` lines validating admission proof; `docs/architecture/creatio-execution-control-runtime-interface-v1.md` §2 — admission marker required).

Result shape (conceptual only; no implementation):

```
{
  authorization_version: 'v1',   // future family version
  allowed: boolean,              // fail-closed: false by default
  deniedReason?: string,         // structured denial reason (reference to input failure)
  evidence_refs: {
    readiness_ref?: string,       // reference (not copy) of readiness evaluation
    human_decision_ref?: string,  // reference to canonical review decision (not synthetic prototype)
    governance_ref?: string       // reference to governance evidence where applicable
  },
  protected_operation_ref: string // operation identity being evaluated
}
```

No persistence. No mutation of authoritative surfaces. No promotion. No second decision authority.

---

## Routing Separation

Authorization and routing are separate concerns (confirmed by live architecture):

- **Routing** (`engine-resolver.js`, `anti-fallback.js`) answers **HOW / WHICH** execution capability is selected. It selects executors and prevents silent HTML fallback. It does NOT evaluate readiness or human decisions.
- **Authorization** (embedded in FAST-1: `enforceOperationAuthorization`) answers **WHETHER** protected execution is permitted. It evaluates readiness and decision evidence. It does NOT select executors.

Evidence from live architecture:
- `engine-resolver.js` selects `CLAUDE_CODE` / `HTML_CSS` / `BLOCKED` based on `visualJudgmentRequired` and available executors. No readiness or decision input.
- `anti-fallback.js` prevents silent HTML fallback. No readiness or decision input.
- `creator-critic-isolation.js` separates contexts (Creator receives execution chain; Critic does not). Authorization isolation is separate from routing isolation.

No new executor-selection authority introduced. No merge of authorization into `engine-resolver.js` or `anti-fallback.js` performed or proposed. If authorization family is designed in the future, it must reference (not merge into) routing results.

---

## Runtime Separation

Runtime (`src/runtime/execution-runtime.js`) owns execution materialization AFTER admission. It does NOT authorize business decisions.

Evidence from live code:
- `executeAdmittedRequest` validates admission proof (`admission_marker`, `execution_identity`, `execution_binding`) but does NOT evaluate readiness (`evaluateWorkReadiness` not called) or review state (`reviewModel.js` not read).
- Runtime result (`RUNTIME_EXECUTION_RESULT_V1`) is operational provenance (`status`, `build_ref`, `session_id`, `execution_id`) — not authorization evidence (`docs/architecture/creatio-execution-control-runtime-interface-v1.md` §9-10).
- Runtime failure (`runtime_failure_code`, `stage`) is operational, not business rejection (`docs/architecture/creatio-runtime-boundary-contract-v1.md` §6-7).
- `fs_key` remains Runtime-internal; authorization does not expose or derive it (`docs/architecture/creatio-runtime-boundary-contract-v1.md` §3).

Authorization remains upstream of Runtime. Runtime validates admission; authorization evaluates permission. These are sequential, not overlapping.

---

## Governance and Human Decision Boundary

Authorization consumes Governance / human-decision evidence but does NOT become Governance or human-decision authority.

Evidence:
- `fast1-gate.js` defines synthetic `createHumanDecisionRecord` / `HUMAN_DECISION_STATES` — prototype only, not `reviewModel.js`. Canonical review authority remains `reviewModel.js` (`createReview`, `recordReviewDecision`, `REVIEW_STATES`).
- `fast3-gate.js` uses `denyAgentQualitySelfApproval` — authorization guard, not quality judgment. Quality judgment (`evaluateCritique`) remains independent.
- `docs/architecture/creatio-execution-control-boundary-v1.md` §2: Execution Control is NOT Governance; does NOT become Studio methodology; does NOT become Client Context.
- `docs/architecture/creatio-runtime-boundary-contract-v1.md` §6-7: Runtime failure does NOT become Governance decision; Runtime does NOT revoke approval.

Future authorization input must reference canonical review / governance evidence (`reviewModel.js`, Governance records), not synthetic prototypes. Until FAST-1's synthetic prototype is resolved against canonical sources, authorization extraction is blocked.

No agent may self-authorize:
- `denyAgentAutoApproval` (FAST-1) and `denyAgentQualitySelfApproval` (FAST-3) enforce that agents cannot declare authorization or quality finality.
- `creatio-execution-control-context/creator-critic-isolation.js` ensures Creator cannot approve Creator; Critic cannot become Governance.
- `docs/architecture/creatio-execution-composition-contract-v1.md` §14 confirms agent boundary preserved.

---

## Persistence Boundary

Execution Control remains non-persistent. Authorization evidence, if passed downstream, is bounded execution evidence / projection — not a new canonical record family.

Evidence from architecture contracts:
- `creatio-execution-control-boundary-v1.md` §5 — Execution Control is non-persistent control subsystem.
- `creatio-execution-composition-contract-v1.md` §4 (C4) — Execution Control remains non-persistent; no `ExecutionControlModel`; no global registry; no persistence authority.
- `creatio-runtime-boundary-contract-v1.md` — Runtime owns derived session/build state; Product Operations owns Deliverable/Review; no new persistence between them.

No new storage root (`src/execution-control/` authorization/ directory is a CANDIDATE for future design, not created now; see Physical Placement Decision). No `authorization_records/` or similar invented.

---

## Agent Boundary

Agents remain actors. They cannot self-authorize. No agent output may automatically become canonical authorization evidence.

Evidence:
- `denyAgentAutoApproval` (FAST-1) denies agent attempts to approve required human decisions (`PENDING` → `ACCEPTED`).
- `denyAgentQualitySelfApproval` (FAST-3) denies agent attempts to declare final quality (`AGENT_CAN_AUTOAPPROVE = NO`).
- `creator-critic-isolation.js` ensures isolation: Creator context does not expose execution chain / defensive justification to Critic; Critic receives artifact + brief + direction only.
- `docs/architecture/creatio-execution-composition-contract-v1.md` §14 — agent boundary preserved; no agent authorization cycle.

Future authorization family must maintain this boundary: authorization evaluation may reference agent output as evidence input, but agent output does not automatically become authorization evidence (agent output requires authoritative review / governance confirmation).

---

## Physical Placement Decision

`Src/execution-control/authorization/` is the CANDIDATE physical target for future authorization family, supported by existing architecture contracts (`creatio-product-operations-build-decision-v1.md` — Candidate A deferral notes authorization family deferred to ARCH-10; `creatio-execution-control-physical-separation-v1.md` §2 — `src/execution-control/` future semantic target includes `authorization/`).

However, it is NOT created in this decision. Evidence:
- No `src/execution-control/` directory exists today (verified by repository structure inspection).
- Authorization behavior (`enforceOperationAuthorization`) is embedded in FAST-1 (`src/product-operations/fast1-gate.js`), not in a separate control module.
- FAST-1 decomposition (required before authorization extraction) is deferred (`creatio-product-operations-build-decision-v1.md` — Candidate C deferred to ARCH-10).
- Creating `authorization/` without first resolving FAST-1's mix (A, B, C embedded) risks speculative abstraction (`creatio-product-operations-build-decision-v1.md` §3 Candidate A rationale — speculative abstraction risk; no consumer demands stable import surface today).

Alternative placement considered: keep authorization behavior within FAST-1 family (since FAST-1 is the enforcement layer) but separate it into an authorization projection module within Product Operations (e.g., `src/product-operations/authorization/`). This is NOT supported by existing physical separation target (`creatio-execution-control-physical-separation-v1.md` defines `src/execution-control/` as the control subsystem root). Creating `src/product-operations/authorization/` would create false ownership — authorization evaluation is Execution Control responsibility, not Product Operations authority.

Therefore: `src/execution-control/authorization/` remains the future target; no directory created; no files added; no `index.js` barrel created (`creatio-product-operations-build-decision-v1.md` — Candidate F = NO_BUILD confirms no facade/index created); `src/runtime/index.js` not created.

---

## Test and Regression Contract

No tests modified. No production files edited. Only this document created (`docs/architecture/creatio-execution-authorization-boundary-v1.md`).

Frozen files (must not change in future authorization extraction without regression):
- `tests/studio/fast1-strategic-control.test.js` — validates FAST-1 behavior including authorization enforcement (`enforceOperationAuthorization`, `denyAgentAutoApproval`). Any future authorization extraction must preserve these tests (either by migrating behavior or by confirming FAST-1 behavior remains intact).
- `tests/studio/fast3-creative-quality.test.js` — validates FAST-3 behavior including authorization imports from FAST-1. Must remain intact.
- `tests/studio/fast5b/integration.test.js` — validates cross-domain integration; authorization boundary must not break integration.
- `tests/runtime/executionRuntime.test.js` — validates Runtime admission; authorization must not change admission contract.
- `tests/governance/governanceBoundaries.test.js` — validates Governance boundary; authorization must not duplicate Governance authority.

Regression invariants for future C04 authorization implementation:
- `fast1-gate.js` exports preserved (or explicitly migrated); FAST-3 must continue functioning.
- `enforceOperationAuthorization` behavior preserved (fail-closed, readiness + decision evaluation); no change to allowed/denied semantics unless explicitly redesigned.
- No new persistence authority introduced; no `ExecutionControlModel`; no `index.js` barrel created prematurely.
- Runtime admission contract (`executeAdmittedRequest`) unchanged; authorization evaluation stays upstream of Runtime.
- Readiness derivation (`readiness.js`) unchanged; authorization consumes, does not duplicate.
- Review authority (`reviewModel.js`) unchanged; authorization references canonical review, does not invent synthetic prototype as authoritative.

Rollback boundary (future C04 authorization implementation): revert authorization module/files; restore FAST-1 as authorization enforcement layer; no architectural redesign required (defer decision does not break accepted architecture).

---

## C04 Implementation Readiness

C04 AUTHORIZATION IMPLEMENTATION UNIT (future, after FAST-1 decomposition and canonical evidence contract resolution):

If C04 moves to READY in a future decision, the smallest possible implementation unit would be:

- **New files (future, not created now)**:
  - `src/execution-control/authorization/authorization-evaluator.js` — bounded authorization evaluation (consumes projections: readiness result reference, canonical review reference, operation identity).
  - `src/execution-control/authorization/authorization-contract.js` — input/output contract definitions (non-persistent projection shape).
  - Note: `src/execution-control/authorization/index.js` explicitly NOT created (matches `creatio-product-operations-build-decision-v1.md` — no facade/index; `creatio-execution-control-physical-separation-v1.md` §15 — no index.js or public facade).

- **Files requiring minimal migration (future, not edited now)**:
  - `src/product-operations/fast1-gate.js` — extract `enforceOperationAuthorization` authorization logic to reference new authorization evaluator; preserve `evaluateStrategicReadiness`, synthetic prototype, error codes. No wholesale file move.
  - `src/product-operations/fast3-gate.js` — update authorization imports to reference new authorization evaluator (if family provides stable reference) or keep FAST-1 import; no wholesale file move; creative quality judgment (`evaluateCritique`) untouched.

- **Tests requiring updates (future)**:
  - `tests/studio/fast1-strategic-control.test.js` — verify authorization evaluation preserved (either through FAST-1 wrapper or direct authorization module reference).
  - Any new authorization contract tests (not invented now; future design only).

- **Frozen files (no change)**:
  - `src/product-operations/fast3-gate.js` — except import reference update; creative quality judgment frozen.
  - `src/product-operations/fast1-gate.js` — readiness evaluation frozen; authorization logic extracted only, not deleted.
  - `src/product-operations/readiness.js` — readiness derivation frozen; authorization consumes it, does not change it.
  - `src/product-operations/reviewModel.js` — canonical review frozen; authorization references it.
  - `src/execution-control/routing/engine-resolver.js` — routing frozen; authorization separate from routing.
  - `src/execution-control/routing/anti-fallback.js` — anti-fallback frozen.
  - `src/execution-control/context/creator-critic-isolation.js` — isolation frozen.
  - `src/runtime/execution-runtime.js` — admission contract frozen; no authorization logic added to Runtime.
  - `tests/runtime/executionRuntime.test.js` — frozen.
  - `tests/governance/governanceBoundaries.test.js` — frozen.

- **Acceptance invariants (future)**:
  - `AUTHORIZATION_BOUNDARY_DEFINED` preserved: Product Operations → facts; Execution Control → authorization evaluation; Runtime → admitted execution.
  - `AUTHORITY_PRESERVATION_PROVEN` preserved: no duplication of Work, Readiness, Deliverable, Review, QA, Governance, Context promotion.
  - `FAST1_FAST3_WHOLESALE_MOVE_FORBIDDEN` preserved: FAST-1 and FAST-3 files stay in place; only authorization behavior extracted.
  - `NO_BUILD_UNIT_04` preserved: no BUILD-UNIT-04 created; this is architecture decision only.
  - Non-persistent authorization result (no new persistence family).
  - Fail-closed authorization semantics preserved.
  - No agent self-authorization enabled.

- **Rollback boundary**: revert authorization module; restore FAST-1 authorization enforcement; restore FAST-3 authorization imports; no architectural redesign; no persistence removal required (no persistence added).

---

## Remaining Blockers

Exact blocker preventing C04_DECISION=READY:

1. **FAST-1 internal mix not decomposed** (`creatio-product-operations-build-decision-v1.md` — Candidate C deferred to ARCH-10). Authorization enforcement (`enforceOperationAuthorization`) is embedded with readiness derivation (`evaluateStrategicReadiness`) and synthetic human-decision prototype (`createHumanDecisionRecord`). Separating authorization requires first separating A (readiness) from B (synthetic decision evidence) from C (authorization evaluation) within FAST-1.

2. **Synthetic human-decision prototype not resolved against canonical review authority** (`fast1-gate.js` — `createHumanDecisionRecord` / `HUMAN_DECISION_STATES` vs. `reviewModel.js` — `REVIEW_STATES` / `recordReviewDecision`). Authorization input contract requires canonical review evidence reference; FAST-1's prototype is not the authoritative surface. Until FAST-1's prototype either consumes canonical review or is explicitly deferred/replaced, authorization cannot reference authoritative human-decision evidence.

3. **Execution Control authorization family not designed** (`creatio-execution-control-physical-separation-v1.md` §17 — deferred to ARCH-10 / ARCH-09G; `creatio-product-operations-build-decision-v1.md` — Candidate A deferred). No `authorization/` module exists; no bounded authorization evaluator; no authorization contract. Creating it without FAST-1 decomposition would duplicate or split authority incorrectly.

4. **FAST-3 dependency on FAST-1 authorization exports** (`fast3-gate.js` line 7 imports `enforceOperationAuthorization`, `denyAgentAutoApproval`, `HUMAN_DECISION_STATES`). Any authorization extraction must either preserve FAST-1 exports (for FAST-3 consumption) or redesign FAST-3 authorization dependency — both require FAST-1 decomposition first.

These blockers are architectural, not implementation. They confirm C04_DECISION=DEFER is correct.

---

## Final Decision

C04_DECISION=DEFER

FAST1_FAST3_WHOLESALE_MOVE_FORBIDDEN
AUTHORITY_PRESERVATION_PROVEN
AUTHORIZATION_BOUNDARY_DEFINED
NO_BUILD_UNIT_04
CREATIO_EXECUTION_AUTHORIZATION_BOUNDARY_V1

This document is architecture-only. No production file edited. No test edited. No file moved. Only `docs/architecture/creatio-execution-authorization-boundary-v1.md` created. No `Src/` modification. No `package.json` or `package-lock.json` change.

READY_FOR_INDEPENDENT_REVIEW
