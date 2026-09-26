# CREATIO-ARCH-10D — EXECUTION CONTROL ↔ RUNTIME INTERFACE V1

EC_RUNTIME_INTERFACE_V1

Status: ARCHITECTURE-CONTRACT / V1 FROZEN
Phase: ARCH-10D (logical interface only; no physical separation — ARCH-10E)
Author: CREATOR (Claude) — interface specification only
No-production-edit: yes
No-file-moves: yes
No-compatibility-shim-in-ARCH-10D: yes

---

## 1. PURPOSE AND AUTHORITY

This document defines the canonical V1 semantic interface through which execution already admitted by Execution Control enters Runtime.

Authority preserved from ARCH-09 / ARCH-10C:
- Execution Control owns WHETHER / HOW execution proceeds (admission, authorization, routing, anti-fallback, explicit binding).
- Runtime owns execution / materialization state AFTER admission (session, build, materialized output, operational provenance).
- Product Operations remains authoritative for Work / Deliverable / Review / QA and does NOT directly invoke Runtime execution.

This is a contract-phase document. It freezes the logical boundary. Physical separation, file relocation, adapter implementation, and compatibility-shim decisions are deferred to ARCH-10E (see §15).

This document does NOT repair current implementation debt (OpenSquad inference leak, Product Operations `runtime/builds/<buildRef>.json` integration defect, missing production Execution Control → Runtime invocation, `openSession` optional `fsKey`, engine-resolver / anti-fallback residence under Product Operations). Those remain documented as CURRENT PHYSICAL IMPLEMENTATION vs TARGET (§13) without being legitimized.

---

## 2. THREE OBJECT SEPARATION

THREE_OBJECT_EXECUTION_SEPARATION

Three objects must remain distinct; they MUST NOT be collapsed into a single model.

### A. Product Operations Execution Context (Projection)

What work requires. Projection, not authority.
May contain execution-relevant content explicitly selected: objective, approved direction / concept / route, assets, constraints, execution brief, approved fields only.
It MUST NOT contain or acquire executor-selection authority.
It MUST NOT become Runtime request verbatim.
It is produced / projected by Product Operations and passed to Execution Control as input to admission, not as admission proof.

### B. Execution Control Admission Decision (Authority)

Whether / how execution is permitted.
Execution Control evaluates authorization / routing / anti-fallback / readiness / human-decision (FAST-1 upstream; HUMAN_DECISION states immutable; see fast1-gate evidence — `enforceOperationAuthorization`, `denyAgentAutoApproval`, `READINESS_ERROR_CODES`).
Execution Control selects explicit executor / adapter binding (§5).
This object belongs to Execution Control. It MUST NOT become Product Operations state (no promotion of execution-context to authoritative Work state) and MUST NOT become Runtime policy authority.

Evidence of separation needed in live code (not legitimized): `buildExecutionContext` under `src/product-operations/exec-context/exec-context-builder.js` carries projection fields only (objective, audience, approvedConcept, approvedRoute, creativeDirection, executionBrief, assets, constraints); it does not select an executor. `engine-resolver.js` and `anti-fallback.js` reside under Product Operations but represent admission / routing logic that must migrate to Execution Control in ARCH-10E.

### C. Runtime Execution Request (Admitted Projection Crossing Boundary)

Admitted projection crossing Execution Control → Runtime.
Contains ONLY information Runtime requires after admission (§2.1).
This is not Product Operations Work. It is not Execution Control admission state. It is the admitted request only.

These three objects must never collapse: execution-context projection ≠ admission decision ≠ admitted request.

---

## 3. REQUEST CONTRACT — ADMITTED_EXECUTION_REQUEST_V1

ADMITTED_EXECUTION_REQUEST_V1

Canonical conceptual request from Execution Control to Runtime after admission.

The V1 field structure (exact, authoritative for interface definition):

```
ADMITTED_EXECUTION_REQUEST_V1 = {
  interface_version: "v1",
  execution_identity: {
    execution_id: string,     // Execution Control execution-attempt identity (§3.1)
    build_ref: string,        // semantic resolved build identity (§4)
    work_id?: string,         // Product Operations Work reference (informational only; not Runtime-authoritative)
    deliverable_id?: string,  // Product Operations Deliverable reference (informational only)
  },
  admission_proof: {
    admission_marker: "EXECUTION_CONTROL_ADMITTED_V1",
    admission_path: {         // structural evidence request passed through admission boundary
      readiness_evaluated: boolean,
      authorization_evaluated: boolean,
      anti_fallback_evaluated: boolean,
      routing_decided: boolean,
      binding_explicit: boolean,
    },
    correlation_key: string,  // links execution attempt to admission decision (Execution Control owned)
  },
  materialization_input: {
    build_ref: string,        // semantic only (§4); MUST NOT include fs_key
    resolver_result_ref: string | object, // validated Resolver result/reference required for materialization (W11 resolution reference; build_ref must match; provenance verified by Runtime at materialization, not recomputed)
    effective_context_refs?: string[], // subset of execution-context fields Runtime requires for materialization (explicit projection; not full Work)
  },
  execution_binding: {
    executor: string,         // explicit selected executor — NOT inferred (§5)
    adapter?: string,         // explicit adapter when required (§5); optional only when no adapter boundary needed
  },
  session_requirement: {
    session_needed: boolean,  // Execution Control may request new session
    session_correlation: string // correlation for retry/reuse (execution-level, not session fabrication)
  },
  retry_correlation: {
    execution_id: string,     // same execution attempt correlation across retries (§11)
    idempotency_key?: string, // optional opaque correlation token chosen by Execution Control for retry tracking (not session id; not build_ref)
  },
  provenance_constraints: {
    do_not_reauthorize: true, // Runtime must not independently decide authorization (§6)
    do_not_select_executor: true,
    do_not_select_adapter: true,
    do_not_create_governance: true,
  }
}
```

Constraints on the contract:
- Must identify interface / schema version (`interface_version`).
- Must identify execution identity (`execution_identity.execution_id` — distinct from `build_ref`, `session_id`, `work_id`, `deliverable_id`; see §3.1).
- Must carry semantic `build_ref`; `fs_key` MUST NOT cross from caller (§4).
- Must carry validated Resolver result / reference required for materialization (`materialization_input.resolver_result_ref`); Runtime verifies provenance (build_ref consistency, context identity match per W12 evidence in materializer) but does NOT recompute resolution.
- Must carry execution-context projection required by executor (`materialization_input.effective_context_refs`); this is a projection, not full Product Operations Work.
- Must carry explicit executor / adapter binding (`execution_binding`); must NOT be populated by vertical identity, artifact kind, file type, Work type, `build_ref`, or provider availability discovered at Runtime (§5).
- Must indicate session requirement (`session_requirement`); caller MUST NOT manufacture `session_id` for new Runtime session (§7).
- Must carry retry / idempotency correlation required by this interface (`retry_correlation`) without replacing `session_id` (§11).
- Must NOT reproduce Product Operations Work as the Runtime request.
- Must NOT include `fs_key` as caller input.
- Must NOT require Runtime to re-run readiness, human approval (`FAST-1` / human-decision already upstream), routing (`engine-resolver` / `anti-fallback` already evaluated by Execution Control), or anti-fallback policy (`anti-fallback` already evaluated by Execution Control).

Runtime MAY validate that request is structurally an admitted request (structural check of `admission_proof.admission_marker`, `execution_binding` presence, `build_ref` non-empty, `execution_id` non-empty, `interface_version` recognized). Runtime MUST NOT independently decide whether business execution was authorized.

---

## 4. EXECUTION IDENTITY — EXECUTION_IDENTITY_SEPARATION

EXECUTION_IDENTITY_SEPARATION

At minimum, the interface distinguishes six identifiers. These MUST NOT be treated as aliases.

| Identifier | Owner / Authority | Lifecycle / Meaning |
|---|---|---|
| `work_id` | Product Operations | Work identity; lifecycle of the Work record (`workModel.js`; not Runtime-authoritative) |
| `execution_id` | Execution Control | Execution-attempt identity. Identifies the admitted execution attempt crossing into Runtime. Created / assigned at admission time by Execution Control. MUST NOT replace `build_ref` or `session_id`. Correlated to admission decision via `admission_proof.correlation_key`. |
| `build_ref` | Semantic / Resolver (W11) | Semantic resolved build identity (`sha256:<64hex>` per W11 / materializer evidence, `runtimeKeyFromBuildRef`). Crosses interface as semantic only (§4). Runtime derives `fs_key` from `build_ref`; caller MUST NOT supply `fs_key`. |
| `session_id` | Runtime (W12) | Runtime session identity. Created / owned by Runtime (`openSession` in materializer; `session_id` = UUID, independent of `build_ref`). Caller MUST NOT manufacture `session_id` for a new session (§7). One `build_ref` may have many sessions. |
| `deliverable_id` | Product Operations | Deliverable identity (review / approval / QA record). Not Runtime-authoritative; not part of admission request. Product Operations may consume Runtime provenance and update Deliverable independently (§9). |
| `fs_key` | Runtime internal | Runtime physical storage key (`runtimeKeyFromBuildRef` derivation; `fs_key` = `sha256` hex used in `runtime/builds/<fs_key>.json`, `runtime/manifest/<fs_key>.json`, `runtime/materialized/<fs_key>/`, `runtime/workspaces/<session_id>`). MUST remain Runtime-internal (§8). MUST NOT cross as caller input (§4). |

Ownership rules:
- `execution_id` identifies admitted execution attempt crossing into Runtime. It is Execution Control's. It correlates retry attempts (§11) without becoming session identity.
- `build_ref` is semantic. One `build_ref` may be materialized idempotently (§11.A). One `build_ref` may have many `session_id`s (§7).
- `session_id` is Runtime-owned; one execution attempt relates to its Runtime session clearly: execution attempts may open / reuse / associate with a session, but session creation is Runtime's decision in response to `session_requirement`.
- `execution_id` must NOT replace `build_ref` (they are different semantics: execution is an attempt; build is a resolved state). `execution_id` must NOT replace `session_id` (execution is an attempt; session is Runtime operational workspace).
- `fs_key` must NOT become identity across subsystems (no `fs_key` in `execution_identity`, no `fs_key` in admission proof to Runtime, no `build_ref` → path construction by Execution Control or Product Operations).

---

## 5. BUILD IDENTITY — BUILD_REF_SEMANTIC_ONLY

BUILD_REF_SEMANTIC_ONLY

Preserves ARCH-10C build identity semantics.

- `build_ref` crosses interface as semantic build identity only (`string`; format `sha256:<hex>` per W11; see `runtimeKeyFromBuildRef`).
- `fs_key` does NOT cross as external identity and MUST NOT be caller-supplied.
- Runtime alone owns `build_ref` → `fs_key` derivation (`runtimeKeyFromBuildRef` in materializer; `fs_key` used for `buildRecordPath`, `manifestPath`, `treeRootPath`, `openSession`).
- Execution Control and Product Operations MUST NOT derive Runtime physical storage paths (no `fs_key` derivation; no `runtime/builds/` path construction by Execution Control or Product Operations).
- The current Runtime API allowing `fsKey` parameter (`openSession({ instanceRoot, buildRef, fsKey, ... })`; `materializeResolution` using `fsKey` for build record / manifest / materialized paths) is CURRENT PHYSICAL IMPLEMENTATION, not target interface (§13).
- The Product Operations `runtime/builds/<buildRef>.json` behavior (evidenced by integration patterns and the known integration defect noted in task spec) remains a KNOWN ACTIVE INTEGRATION CONTRACT DEFECT. It is NOT repaired in ARCH-10D.

No change to `build_ref` semantics; no repair of `fsKey` exposure; no derivation rule change. Only freeze that `build_ref` is the crossing identity, `fs_key` is internal.

---

## 6. EXECUTOR / ADAPTER BINDING — EXPLICIT_EXECUTOR_ADAPTER_BINDING

EXPLICIT_EXECUTOR_ADAPTER_BINDING

Admitted request must carry explicit execution binding selected by Execution Control.

Conceptual distinction (mandatory, not optional):

- **Executor**: Actor / engine capable of performing execution (e.g., the engine capable of rendering / composing / delivering the work — the execution-capable component).
- **Adapter**: Translation / integration boundary required to represent or invoke executor / provider when applicable (the boundary that translates between the execution request and the actual provider interface). Adapter is optional only when the selected executor requires no adapter boundary (direct invocation possible without intermediate translation layer).

Binding must be in `execution_binding` (§2):
- `executor`: explicit string identifier.
- `adapter`: optional explicit string identifier.

Vertical selection MUST NOT populate this binding implicitly:
- Vertical identity must NOT determine `executor` or `adapter`.
- Artifact kind must NOT determine `executor` or `adapter`.
- File type must NOT determine `executor` or `adapter`.
- Work type must NOT determine `executor` or `adapter`.
- `build_ref` must NOT determine `executor` or `adapter`.
- Provider availability discovered at Runtime must NOT determine `executor` or `adapter`.

Runtime consumes binding; Execution Control owns selection policy.

No freeze of current strings (e.g., `CLAUDE_CODE`, `HTML_CSS`, `OPENSQUAD_EXTERNAL`) as permanent platform enums is required unless already accepted by architecture. They are currently observed as implementation evidence (`engine-resolver.js`, `anti-fallback.js`, `exec-context-builder.js`) but not frozen by this contract.

---

## 7. ADMISSION PROOF — RUNTIME_DOES_NOT_REAUTHORIZE

RUNTIME_DOES_NOT_REAUTHORIZE

Runtime must receive enough structural evidence to know request came through the Execution Control admission boundary.

The V1 contract defines admission representation (`admission_proof` in §2):
- `admission_marker`: fixed marker (`EXECUTION_CONTROL_ADMITTED_V1`).
- `admission_path`: structural evidence that readiness / authorization / anti-fallback / routing / binding decisions were evaluated (boolean flags; not the full evaluation results, which remain Execution Control-internal).
- `correlation_key`: link to Execution Control admission decision.

Constraints on Runtime behavior (explicit prohibitions, not implied):
- Runtime does NOT re-evaluate strategic readiness (`FAST-1` / `evaluateWorkReadiness` is upstream).
- Runtime does NOT re-evaluate human approval (`HUMAN_DECISION_STATES`; `recordReviewDecision`; `enforceOperationAuthorization` in `fast1-gate` is upstream).
- Runtime does NOT choose another executor (no inference from context, vertical, artifact, `build_ref`; §5).
- Runtime does NOT silently fallback (no promotion of context; no fallback to available provider; `anti-fallback` evidence in `anti-fallback.js` must remain Execution Control responsibility; Runtime must not circumvent it).
- Runtime does NOT promote Context (no `Context` mutation by Runtime).
- Runtime does NOT create Governance decisions (no governance mutation by Runtime).
- FAST-1 / readiness / human-decision authority remains upstream and is NOT part of initial admission contract (only structural evidence that it was evaluated is carried).
- FAST-3 quality evaluation (`fast3-gate.js`, `critiqueVisualExecution`) is NOT Runtime authorization and is NOT part of initial admission contract.

Runtime MAY use `admission_proof` to confirm structural admission. Runtime MUST NOT use it to re-derive authorization.

---

## 8. SESSION RESPONSIBILITY — RUNTIME_OWNS_SESSION_ID

RUNTIME_OWNS_SESSION_ID

Execution Control may request execution session (`session_requirement.session_needed: true`).

Runtime owns creation of `session_id` (`openSession` in materializer; `session_id` = UUID; session workspace at `runtime/workspaces/<session_id>` — must remain Runtime execution workspace, must NOT become Client Workspace).

Caller MUST NOT manufacture `session_id` for new Runtime session.

Relation among identifiers (decided by V1):
- `execution_id` is Execution Control execution-attempt identity.
- `session_id` is Runtime session identity.
- `build_ref` is semantic build identity.
- One `execution_id` relates to at most one `session_id` when a session is created / reused for that execution attempt (clear relation required; ambiguous duplicates prohibited). If session is reused, correlation must be explicit (`session_requirement.session_correlation`).
- One `build_ref` may have many `session_id`s (§7).
- `execution_id` must NOT replace `session_id`; `session_id` must NOT replace `execution_id`; `build_ref` must NOT be treated as session identity.

Session creation is Runtime's response to `session_requirement`; it is NOT caller-specified `session_id`.

---

## 9. PHYSICAL REFERENCE POLICY — FS_KEY_RUNTIME_INTERNAL

FS_KEY_RUNTIME_INTERNAL

Document explicitly decides which Runtime references may cross back to Execution Control.

Allowed to cross (semantic / opaque / needed for executor I/O):
- `build_ref` (§4) — crosses as semantic identity.
- `session_id` (§8) — crosses as Runtime session reference when session exists.
- Execution workspace reference (e.g., `runtime/workspaces/<session_id>`) — may cross when needed for executor I/O, classified as ephemeral operational locator (§8).
- Materialized-output reference (e.g., `runtime/materialized/<fs_key>/` referenced via `session_id` or opaque result reference) — may cross when needed for result consumption, never as canonical identity.

MUST remain Runtime-internal (DO NOT cross):
- `fs_key` — always Runtime-internal implementation detail (§4, §8).
- `runtime/builds/<fs_key>.json` — never identity; only operational path.
- `runtime/manifest/<fs_key>.json` — never identity.
- `runtime/materialized/<fs_key>/` — never identity; only operational path.
- `runtime/workspaces/<session_id>` — workspace reference may cross but must be classified as ephemeral operational locator, never identity.

Rule: If filesystem path crosses for local executor I/O, classify it explicitly as ephemeral operational locator, never identity, never canonical state.

No cross-subsystem identity is derived from `fs_key`. No `run` / `build_ref` → physical path construction by Execution Control or Product Operations.

---

## 10. RUNTIME RESULT CONTRACT — RUNTIME_EXECUTION_RESULT_V1

RUNTIME_EXECUTION_RESULT_V1

Runtime result conceptually distinguishes:

- `status`: `completed` | `failed` (Runtime processing, not business acceptance).
- `execution_id`: correlation to admitted execution attempt (§3.1).
- `build_ref`: semantic build identity if applicable (§4).
- `session_id`: if created (§8).
- `materialization_status`: build / materialization state (e.g., `materialized`, `partial`, `not_materialized` — Runtime-owned, not Deliverable state).
- `allowed_output_references`: allowed Runtime-owned output / workspace references (§9) — opaque / semantic only; never `fs_key`-derived identity.
- `provenance`: structured provenance required for operational tracing (execution attempt correlation, admission marker reference, materialization inputs verified, session created or reused, failure stage if any).
- `failure`: structured failure information where applicable (§10); present only when `status = failed`; never implies business decision.

Required marker: RUNTIME_RESULT_IS_NOT_DELIVERABLE.

Result MUST NOT contain or imply:
- Deliverable approval.
- Review decision (`reviewModel.js`; `recordReviewDecision`; `REVIEW_STATES`).
- QA approval.
- Governance decision (`governance` / `context` mutation by Runtime prohibited).
- Context promotion (Runtime does not promote `Context`).
- Work completion (`workModel.js` / `workStatus`; Runtime does not update Work status to completed / approved).
- Business acceptance / rejection (Runtime result is operational provenance only; acceptance/rejection is Product Operations / Governance authority, not Runtime).

Product Operations may later consume Runtime provenance (`execution_id`, `build_ref`, `session_id`, `allowed_output_references`, `provenance`) and create / update its own authoritative records (`deliverable_id`, `work_id` updates, review / QA state) through Product Operations logic — but that is separate and must NOT be implied by Runtime result.

---

## 11. FAILURE PROPAGATION — RUNTIME_FAILURE_IS_NOT_BUSINESS_DECISION

RUNTIME_FAILURE_IS_NOT_BUSINESS_DECISION

A Runtime failure returned across this interface is technical / operational execution provenance.

Structured failure shape (sufficient for correlation; not authoritative):

```
RUNTIME_FAILURE_V1 = {
  status: "failed",
  execution_id: string,           // must match request execution_id
  build_ref?: string,             // if known at failure time
  session_id?: string,            // if session was created before failure
  failure: {
    stage: string,                // stage where failure occurred (e.g., "materialization", "session_open", "resolution_verify", "build_record_write")
    failure_code: string,         // Runtime-own operational code (not business rejection code)
    detail: string,               // diagnostic / trace information; must not be interpreted as business decision
  },
  admission_reference?: string,   // optional correlation to admission proof
}
```

Constraints (explicit prohibitions):
- Runtime failure MUST NOT itself reject Work (`workModel.js`; `workStatus` not changed by Runtime).
- Runtime failure MUST NOT reject Deliverable (`deliverable_id`; review / approval not changed by Runtime).
- Runtime failure MUST NOT change Review state (`reviewModel.js`; `REVIEW_STATES`; `recordReviewDecision`).
- Runtime failure MUST NOT change QA state (QA records remain Product Operations / Governance authority).
- Runtime failure MUST NOT become a Governance decision (no governance mutation by Runtime).
- Runtime failure MUST NOT revoke approval (approval decisions remain upstream; Runtime result does not revoke).
- Runtime failure MUST NOT promote / demote Context (Context mutation prohibited for Runtime; §14).

Caller (Execution Control) may use failure provenance (`execution_id`, `build_ref`, `session_id`, `failure.stage`, `failure.failure_code`) as input to later Product Operations or Governance processes — but those authorities decide separately.

---

## 12. IDEMPOTENCY / RETRY — RETRY_IDEMPOTENCY_CONTRACT

RETRY_IDEMPOTENCY_CONTRACT

Contract defines exact V1 retry semantics separately for four dimensions; they are NOT equivalent.

### A. Build Materialization (W12 / `materializeResolution`)

Same valid `build_ref` may be materialized idempotently when provenance is identical (same `resolution` input, same `effective_context_refs`, same verified `build_ref`, same provenance checksum). Runtime verifies existing build record (`readExistingBuildRecord`) and rejects only if provenance diverges (`existing.build_ref !== buildRef` or content identity divergence). Idempotency is of materialization result for a given `build_ref`, not of execution attempt.

### B. Execution Attempt (Execution Control → Runtime request)

Repeated execution attempt must have explicit semantics rather than silently creating ambiguous duplicate sessions.
- `execution_id` participates in retry correlation (`retry_correlation.execution_id`) without replacing `session_id`.
- If same `execution_id` is retried with same `build_ref`, the retry is a new attempt at execution (not materialization) and must be correlated via `execution_id`, not hidden.
- If a new session is needed for retry, Runtime creates it; caller does not manufacture `session_id`.
- If session reuse is intended, `session_requirement.session_correlation` must be explicit; ambiguous duplicate sessions are prohibited.
- Retry semantics are Execution Control's to define (admission re-evaluation, binding re-selection); Runtime responds to admitted request per retry correlation, not by inferring retry.

### C. Runtime Session Creation (`openSession`)

Session creation is Runtime's decision in response to `session_requirement`. Same `execution_id` with `session_needed: true` may result in new session or session reuse depending on Runtime policy and correlation; caller never manufactures `session_id`.

### D. Failure Recording (`recordFailure`)

Failure recording is Runtime operation provenance; it does NOT change business state (§10). Retry of execution attempt after failure is Execution Control's decision; Runtime records failure for correlation, not for authorization decision.

No deduplication logic is implemented in ARCH-10D; contract defines semantics only.

---

## 13. CALL SEQUENCE (NORMATIVE, NOT CLAIMED WIRED)

Normative sequence for admitted execution entry (not a claim that physical wiring exists today):

```
Product Operations
  -> Execution Context Projection (A: what work requires; projection only)
Execution Control
  -> admission / authorization (FAST-1 readiness / human-decision upstream; not re-run by Runtime)
  -> routing (engine-resolver / anti-fallback logic; must migrate to Execution Control in ARCH-10E)
  -> anti-fallback (explicit block / prevention; must remain Execution Control responsibility)
  -> explicit executor / adapter binding (§5; must be selected by Execution Control)
  -> AdmittedExecutionRequestV1 (§2; crosses boundary)
Runtime
  -> validate interface structure (§2; structural admission check only)
  -> materialize / resolve Runtime-owned references (§4; `build_ref` only; derive `fs_key` internally)
  -> create / reuse execution-attempt state according to V1 retry semantics (§11)
  -> create Runtime session when required (§8; Runtime owns `session_id`)
  -> expose allowed workspace / materialized references (§9; opaque / semantic; never `fs_key` identity)
  -> record Runtime result / failure provenance (§9, §10; not business decision)
Execution Control
  -> receives RuntimeExecutionResultV1 (§9, §10)
Product Operations
  -> may subsequently consume semantic Runtime provenance (`execution_id`, `build_ref`, `session_id`, `allowed_output_references`, `provenance`) through its own authoritative boundary (Deliverable / Work / Review / QA updates — separate from Runtime result)
```

This sequence does NOT claim physical wiring of Execution Control → Runtime invocation exists today (§13). It defines the target contract.

---

## 14. CURRENT PHYSICAL IMPLEMENTATION VS TARGET

CURRENT PHYSICAL IMPLEMENTATION (evidence only; not legitimized; defects not repaired in ARCH-10D):

- `buildExecutionContext` exists under `src/product-operations/exec-context/exec-context-builder.js` (projection only; does not select executor).
- `creator-critic-isolation.js` exists under `src/product-operations/exec-context/` (isolation evidence; not adapter implementation).
- `engine-resolver.js` exists under `src/product-operations/exec-router/` (routing logic; must migrate to Execution Control per ARCH-10E).
- `anti-fallback.js` exists under `src/product-operations/exec-router/` (anti-fallback logic; must remain Execution Control per ARCH-10E).
- `fast1-gate.js` (FAST-1 / readiness / authorization / human-decision enforcement) exists under `src/product-operations/`; remains upstream authority.
- `fast3-gate.js` (FAST-3 / creative quality evaluation) exists under `src/product-operations/`; not Runtime authorization (§6).
- Runtime exports `materializeResolution` / `openSession` / `recordFailure` directly (`src/runtime/materializer.js`).
- `openSession` accepts optional `fsKey` (`openSession({ instanceRoot, buildRef, fsKey, ... })`); current physical API allows `fsKey`; target interface must not require caller to supply it (§4).
- Production `Execution Control → Runtime` invocation is absent (no wired admission → Runtime call in live code evidence).
- Current integrations are primarily test-visible (`tests/lib/aiLoopInstaller.test.js`, `tests/lib/loopController.test.js`, `tests/lib/loopExecution.test.js`, etc.; integration patterns visible but not authoritative production wiring).
- `OpenSquad` inference leak remains (`engine-resolver.js`, `anti-fallback.js`; inference of executor / adapter from vertical / artifact / provider availability must cease in target).
- `Product Operations` `build_ref` / `fs_key` integration defect remains (`runtime/builds/<buildRef>.json` pattern; `build_ref` used where `fs_key` derivation should occur at Runtime only).
- `exec-context-builder.js` contains malformed / partial code (mixed fields, HTML_CSS capability reference embedded, `NO_SUITABLE_VISUAL_EXECUTOR` logic present); not repaired here.

TARGET INTERFACE (this contract):

- Must follow ARCH-10D contract without treating above layout or signatures as permanent public API.
- `AdmittedExecutionRequestV1` is the canonical crossing object (§2).
- `Execution Control` owns admission / routing / anti-fallback / binding selection.
- `Runtime` receives structural admission proof only (`admission_proof`); does not re-authorize (§6).
- `Runtime` owns `session_id`; caller does not manufacture (§7).
- `build_ref` is semantic crossing identity; `fs_key` is internal (§4, §8).
- Explicit `executor` / `adapter` binding carried; not inferred (§5).
- `RuntimeExecutionResultV1` is operational provenance only; not Deliverable (§9, §10).
- Retry semantics defined separately for materialization / execution / session / failure (§11).

---

## 15. NO AUTHORITY CYCLES — PROHIBITED DIRECTIVES

Explicitly prohibited (must NOT occur in target interface or implementation; contract defines prohibition even if current code violates):

From Runtime:
- Runtime → executor selection policy (Runtime does not select `executor`; §5).
- Runtime → authorization policy (Runtime does not re-authorize; §6).
- Runtime → Product Operations mutation (Runtime does not update Work / Deliverable / Review / QA; §9, §10).
- Runtime → Governance mutation (Runtime does not create / modify governance decisions; §6).
- Runtime → canonical Context mutation (Context promotion / mutation prohibited for Runtime; §6, §14).

From Execution Control:
- Execution Control → Product Operations authority mutation (Execution Control does not modify Work / Deliverable / Review / QA authority; it passes admission result to Runtime; Product Operations updates its own records separately; §9, §12).
- Execution Control → `fs_key` derivation (Execution Control must not derive `fs_key`; §4, §8).
- Execution Control → Runtime path construction (Execution Control must not construct `runtime/builds/`, `runtime/manifest/`, `runtime/materialized/`, `runtime/workspaces/` paths; §4, §8).

From Product Operations:
- Product Operations → direct Runtime execution admission (Product Operations projects execution context; admission is Execution Control's; §2, §12).
- Product Operations → executor selection through execution-context projection (execution context is projection; binding is Execution Control's; §2, §5, §14).

From Adapter:
- Adapter → policy authority (adapter translates / integrates; does not decide policy; §5).

From Vertical:
- Vertical → implicit executor / adapter choice (vertical identity must not determine binding; §5).

---

## 16. ARCH-10E HANDOFF — ARCH_10E_HANDOFF_READY

ARCH_10E_HANDOFF_READY

ARCH-10E must decide physical separation required to implement the logical boundary frozen by ARCH-10D.

ARCH-10E must map (without redesigning this interface):

- Which current files belong physically to Execution Control:
  - `src/product-operations/exec-router/engine-resolver.js`
  - `src/product-operations/exec-router/anti-fallback.js`
  - Execution admission / authorization / routing / anti-fallback logic from `fast1-gate.js` (the enforcement portion, not the Work-model primitives which stay in Product Operations)
  - `buildExecutionContext` projection logic (if projection remains Product Operations, only the projection function stays; admission selection does not)
- Which remain Product Operations:
  - `workModel.js` primitives / Work identity / status / lifecycle
  - `readiness.js` / `evaluateWorkReadiness` (read-only derivation; upstream of admission)
  - `reviewModel.js` / `recordReviewDecision` / `REVIEW_STATES` (human decision record; immutable; upstream)
  - `requirementModel.js` / `REQUIRED / RECOMMENDED / CONTEXT / INPUT` (requirement declaration)
  - `exec-context/exec-context-builder.js` (projection function, not admission authority)
  - `creator-critic-isolation.js` (isolation evidence; not adapter)
  - `fast3-gate.js` (quality evaluation; not authorization; remains Product Operations / operational review, not Runtime authorization)
- Which Runtime facade / interface files are required:
  - `src/runtime/materializer.js` (already Runtime; interface / facade must be stabilized: `materializeResolution`, `openSession`, `recordFailure`; `fsKey` parameter must become internal, not caller-required)
  - Potential facade file for `AdmittedExecutionRequestV1` structural validation / admission proof check (Runtime checks structural admission, not authorization)
- Whether compatibility shims are temporarily necessary: yes — `openSession` optional `fsKey`, `build_ref` / `fs_key` integration patterns, current `Execution Control` absence from production invocation; shims must be temporary and marked for removal
- Import-direction rules: Execution Control may import Runtime facade / interface; Runtime must NOT import Execution Control selection / authorization policies; Product Operations must NOT import Runtime execution admission; Adapter interfaces must not import policy
- Atomic test migration requirements: tests relying on `engine-resolver.js` / `anti-fallback.js` / `exec-context-builder.js` under Product Operations must be migrated to Execution Control scope atomically; tests asserting `Runtime → authorization` must be corrected to assert `Runtime → structural admission check only`; `tests/lib/loopExecution.test.js`, `tests/lib/loopController.test.js`, etc., may require migration to reflect target interface

ARCH-10E must NOT redesign this interface (§15). It must implement the frozen logical boundary using physical separation, import rules, and temporary shims where needed.

---

## 17. REQUIRED MARKERS — VERIFICATION LIST

All markers present in this document:

- [x] `EC_RUNTIME_INTERFACE_V1` (§1 header; document identity)
- [x] `THREE_OBJECT_EXECUTION_SEPARATION` (§2)
- [x] `ADMITTED_EXECUTION_REQUEST_V1` (§3; §2 contract definition)
- [x] `EXECUTION_IDENTITY_SEPARATION` (§3.1; §4 table)
- [x] `BUILD_REF_SEMANTIC_ONLY` (§4; §5)
- [x] `EXPLICIT_EXECUTOR_ADAPTER_BINDING` (§6)
- [x] `RUNTIME_DOES_NOT_REAUTHORIZE` (§7)
- [x] `RUNTIME_OWNS_SESSION_ID` (§8)
- [x] `FS_KEY_RUNTIME_INTERNAL` (§9; §4; §8)
- [x] `RUNTIME_EXECUTION_RESULT_V1` (§10)
- [x] `RUNTIME_RESULT_IS_NOT_DELIVERABLE` (§10; required marker)
- [x] `RUNTIME_FAILURE_IS_NOT_BUSINESS_DECISION` (§11)
- [x] `RETRY_IDEMPOTENCY_CONTRACT` (§12)
- [x] `ARCH_10E_HANDOFF_READY` (§16)

---

## 18. FINAL CREATOR RESULT

READY_FOR_INDEPENDENT_REVIEW

The interface is fully specified, internally consistent with ARCH-09 / ARCH-10C / ARCH-10D prerequisites, and contains all required markers. No contradiction in accepted architecture contracts prevents exact V1 specification. No production edits performed; no files moved; no tests modified; no adapter created; only the single allowed document created:

`Docs/architecture/creatio-execution-control-runtime-interface-v1.md`

Evidence inspected (not modified):
- Authoritative inputs: 7 architecture docs verified present (`creatio-execution-control-boundary-v1.md`, `creatio-execution-control-physical-separation-v1.md`, `creatio-execution-composition-contract-v1.md`, `creatio-product-operations-boundary-v1.md`, `creatio-runtime-authority-dependency-map-v1.md`, `creatio-runtime-boundary-contract-v1.md`)
- Live code evidence: `exec-context-builder.js`, `creator-critic-isolation.js`, `engine-resolver.js`, `anti-fallback.js`, `fast1-gate.js`, `fast3-gate.js`, `materializer.js`

No authority cycles defined (§14). No repair of current defects performed (§13). Hand-off to ARCH-10E specified (§16).
