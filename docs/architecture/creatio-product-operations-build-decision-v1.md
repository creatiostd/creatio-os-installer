# CREATIO-ARCH-09G1 — BUILD DECISION V1

Decision documentation for ARCH-09 continuation before ARCH-10 (Runtime Boundary).
Source of truth: accepted architecture contracts + live repository worktree.
Status: ARCH-09F = COMPOSITION_VALIDATED.
No production code edited. No files moved. Only this document created.

---

## 1. SCOPE

DECISION ONLY. Evaluate Candidates A–F against accepted boundaries:
- creatio-product-operations-boundary-v1.md
- creatio-execution-control-boundary-v1.md
- creatio-execution-control-physical-separation-v1.md
- creatio-execution-composition-contract-v1.md
- live src/ (exec-context/, exec-router/, product-operations/fast1-gate.js, fast3-gate.js, vertical manifest/state-machine)

Purpose: smallest coherent demarcation that removes false ownership, prevents drift, preserves validated ARCH-09F behavior, and does not invent new persistence / authorities.

---

## 2. DECISION CLASSIFICATION RULES (applied per candidate)

- BUILD_NOW: at least one of (1) physical ownership contradicts accepted semantic boundary; (2) code gives subsystem authority assigned elsewhere; (3) deferral materially complicates ARCH-10; (4) small atomic migration removes debt without new model/authority.
- DEFER_TO_ARCH10: item's next meaningful decision belongs to Runtime Boundary; current behavior is contract-safe; no active contradiction now.
- DEFER_OTHER: dorman metadata / no consumer / requires not-yet-designed authority / safe to wait.
- NO_BUILD: no contradiction; no drift risk; no consumer; change is aesthetic.

---

## 3. CANDIDATE MATRIX

### Candidate A — EXECUTION CONTROL PHYSICAL ROOT (src/execution-control/)

| Field | Value |
|---|---|
| Current State | Pure control mechanisms physically under src/product-operations/exec-context/ (creator-critic-isolation.js) and exec-router/ (engine-resolver.js, anti-fallback.js). Root src/execution-control/ does not exist. |
| Architectural Target | Source of truth (ARCH-09E4B) defines src/execution-control/ as future semantic physical target: context/, routing/, authorization/. Execution Control is non-persistent, first-class subsystem between Product Operations Execution Handoff and Runtime. |
| Risk if Deferred | Semantic false ownership persists: pure control code lives under Product Operations folder. Does not break behavior (no cross-subsystem import conflict in current code). Does not block ARCH-09F validated chain. |
| Implementation Cost / Blast Radius | Medium-high: creates new root, requires moving 3+ files, updating all imports, creating subfolders (context/, routing/, authorization/), aligning with ARCH-09E4B future family. No active consumer demands stable import surface today. |
| Decision | **DEFER_TO_ARCH10** |
| Rationale | Not BUILD_NOW by threshold. (1) No active contradiction of behavior — file-level semantics are correct even if folder is wrong. (2) No authority misassignment — these files do not claim Product Operations authority; they are pure control. (3) Deferral does not make ARCH-10 materially harder — ARCH-10 will own Runtime Boundary and can establish src/execution-control/ at that time with full family (context/routing/authorization). (4) Migration requires new directory family not yet fully specified (authorization family not yet designed). Creating root now without consuming it risks speculative abstraction. Preserve current paths; do not create src/execution-control/ in this work unit. |

---

### Candidate B — EXECUTION CONTEXT EXECUTOR LEAK (exec-context-builder.js)

| Field | Value |
|---|---|
| Current State | src/product-operations/exec-context/exec-context-builder.js accepts `executor = 'claude-code-html'` and returns `executorSelected`. Builder is conceptually Product Operations (projects execution brief, strips control plane). |
| Architectural Target | Product Operations Execution Handoff = WHAT execution receives. Execution Control = WHETHER / HOW execution proceeds, including executor selection / routing / authorization. Executor selection authority belongs to Execution Control, not Product Operations handoff. |
| Risk if Deferred | Builder continues to carry executor selection. This is a small authority leak — it gives Product Operations the appearance of controlling execution mechanism, which can drift into controlling HOW instead of WHAT. However, current behavior is contract-safe: builder is projection-only (`controlPlaneStripped: true`) and does not enforce authorization or routing. |
| Implementation Cost / Blast Radius | Small, atomic: remove `executor` param and `executorSelected` from return; keep projection logic intact; preserve `executionContext`, `provenanceFrom`, `controlPlaneStripped`. No test dependency on `executorSelected` in validated suite (verified by inspection — builder used as projection only). No new authority needed — execution control picks executor via routing / authorization families later. |
| Decision | **BUILD_NOW** |
| Rationale | Threshold (2) met: code gives Product Operations authority (executor selection / return) explicitly assigned to Execution Control per boundary contract. Threshold (4) met: atomic, no new model, no persistence, preserves builder concept and validated behavior. Must not move file wholesale — builder remains Product Operations; only authority leak removed. |

---

### Candidate C — FAST-1 DECOMPOSITION

| Field | Value |
|---|---|
| Current State | fast1-gate.js (168 lines) mixes strategic readiness (readiness.js consumption), authorization path (operation-authorization), synthetic HumanDecision prototype (`createHumanDecisionRecord`), anti-self-approval (`denyAgentAutoApproval`), readiness enforcement (`STRATEGIC_READINESS_ERROR_CODES`). |
| Architectural Target | Decomposition required (not wholesale movement). Studio strategic readiness criteria + Product Operations readiness concepts + authorization + anti-self-approval must separate. Canonical human decision authority is reviewModel.js (immutable, ACCEPT only via real record). No second Governance / Review / persistence authority. |
| Risk if Deferred | Fast-1 continues to mix concerns. However, validated FAST-1 enforcement behavior is preserved (readiness evaluation + denial codes + anti-approval guard). No contradiction with accepted Product Operations boundary — fast1-gate binds existing PO primitives, does not invent a new subsystem authority. |
| Implementation Cost / Blast Radius | High if decomposed now — requires designing extraction of synthetic HumanDecision prototype without inventing HumanDecisionModel, removing authorization from gate without second Governance authority, and consuming existing readiness/review data. Would touch 168 lines and create new file boundaries without full family design. |
| Decision | **DEFER_TO_ARCH10** (with bounded note for ARCH-09G2 if B drives it) |
| Rationale | No threshold fully satisfied now. (1) No direct contradiction — fast1-gate participates in authorization path correctly, consuming readiness.js and reviewModel.js rather than inventing authority. (2) No authority misassigned — authorization and anti-approval are correctly placed in Product Operations / Execution Control interface; gate is the enforcement layer, not a new authority. (3) Deferral safe — ARCH-10 Runtime Boundary will clarify execution-time authorization / decision flow; decomposition can then consume real runtime review/authority rather than synthetic prototype. (4) Creating HumanDecisionModel or second Governance is explicitly forbidden. Do not extract synthetic prototype now without consuming authoritative data source. Preserve fast1-gate behavior; do not introduce new models. |

---

### Candidate D — FAST-3 DECOMPOSITION

| Field | Value |
|---|---|
| Current State | fast3-gate.js (225 lines) mixes Studio creative critique / refinement criteria, visual-inspection policy, Execution Control checkpoint enforcement (`return to human decision checkpoint`), anti-self-approval, prototype Review behavior (`reviewId`, `reviewType: 'CREATIVE_REVIEW'`, `requiresQA`), prototype QA behavior (`evaluateQA`). Canonical Review (reviewModel.js) and QA (qaModel.js) belong to Product Operations. |
| Architectural Target | Decomposition: Studio creative criteria and visual-inspection stay with Studio concern; Execution Control checkpoint enforcement moves to control; Review / QA stay Product Operations via existing canonical models; anti-self-approval stays enforcement; no duplicate Review / QA mechanisms. |
| Risk if Deferred | Fast-3 remains mixed. However, validated FAST-3 creative-quality behavior and handoff/routing/anti-fallback/actor isolation (FAST-5B) are preserved. No contradiction — reviewType and requiresQA reference canonical Product Operations primitives rather than inventing new ones. Prototype behavior is bounded to gate, not a new authority. |
| Implementation Cost / Blast Radius | Medium: extracting checkpoint enforcement requires Execution Control family (deferred A); extracting Studio criteria requires Studio contract clarification (not yet finalized); cleaning prototype Review/QA requires confirming they match reviewModel.js/qaModel.js (they do — `CREATIVE_REVIEW` with `requiresQA` aligns). Moving wholesale into Execution Control is forbidden by instruction. |
| Decision | **DEFER_TO_ARCH10** (execution control checkpoint portion) / **DEFER_OTHER** (Studio critique / review/QA cleanup) |
| Rationale | Not BUILD_NOW. (1) No physical ownership contradiction — file is in correct Product Operations folder. (2) No authority misassignment — Review / QA reference canonical models; gate is enforcement, not authority. (3) Checkpoint enforcement deferral is safe because ARCH-10 owns Runtime enforcement timing; extracting now without Execution Control root (A deferred) creates orphan references. (4) Clean-up of prototype review/QA to canonical forms is valuable but not urgent — current mapping is correct (`reviewType: 'CREATIVE_REVIEW'` is not a new authority; `evaluateQA` uses existing dimensions). Do not duplicate Review/QA; do not move fast3-gate.js wholesale. Preserve behavior. |

---

### Candidate E — LEGACY VERTICAL WORKING PATHS

| Field | Value |
|---|---|
| Current State | Declarative vertical manifests and state-machine contain `projects/{period}/_working/{run_id}/...` paths (monthly-content-planning manifest lines 75, 83, 91, 99; state-machine lines 15, 33, 53, 57, 63, 108). These are declarative write-location descriptions, not runtime-consuming paths. |
| Architectural Target | ARCH-08 Client Workspace contract defines workspace / active / archive concepts. `_working/{run_id}/` conflicts semantically because it names a working state not aligned with Client Workspace categories. Normalization required when a Vertical execution / Materialization contract consumes these paths. |
| Risk if Deferred | Declarative conflict remains. No active production writes to these paths found (ARCH-09F evidence). No runtime remapping — no silent runtime correction needed per instruction. Deferral does not create runtime ambiguity because paths are not executed by current code. |
| Implementation Cost / Blast Radius | Low per file, but broad (multiple verticals, manifests, state-machines). Requires defining replacement convention (client-workspace-aligned) and updating all vertical declarations. Needs Vertical execution / Materialization contract to specify consumption — not designed yet. |
| Decision | **DEFER_OTHER** (to Vertical Materialization / Client Workspace contract) |
| Rationale | Dormant metadata — no active consumer. No contradiction of current behavior. Normalization requires authority not yet designed (Vertical Materialization contract, ARCH-08 consumption rules). Silent runtime remapping forbidden. Safe to wait until execution/materialization contract defines which declarations become active. No new persistence / registry needed — just path-string updates when contract lands. |

---

### Candidate F — EXECUTION CONTROL PUBLIC FACADE

| Field | Value |
|---|---|
| Current State | No src-level barrel/index convention exists in repository. Consumers import directly from file paths (e.g., `from './readiness.js'`, `from './exec-context/...'`). No established public facade for Execution Control. |
| Architectural Target | Public facade should exist only if current or immediately planned consumers justify stable import surface. Physical separation (A) does not automatically require facade. |
| Risk if Deferred | None — no consumer blocked; no import breakage. Adding facade prematurely creates speculative abstraction that may freeze wrong filenames before final family design (context/, routing/, authorization/). |
| Implementation Cost / Blast Radius | Low to create, high to maintain — requires deciding filenames, export names, and family boundaries prematurely. Risk of freezing misleading legacy terminology (`engine` vs `executor` per naming rule note in instructions) before architecture finalizes. |
| Decision | **NO_BUILD** |
| Rationale | No consumer justifies it now. Repository has zero barrel convention — introducing one only for Execution Control is asymmetrical. Naming rule explicitly warns against freezing misleading legacy terminology (`Engine`) merely because filenames use it. Physical separation (when A is decided at ARCH-10) and public facade are separate decisions per instructions. Defer facade until Execution Control family is materialized and a concrete consumer requires stable import. |

---

## 4. SUMMARY CLASSIFICATION

| Candidate | Classification | Primary Rationale (threshold) |
|---|---|---|
| A — Physical Root | DEFER_TO_ARCH10 | No active contradiction; requires family design; ARCH-10 owns Runtime / physical establishment |
| B — Executor Leak | BUILD_NOW | Authority misassignment (threshold 2); atomic removal; preserves builder |
| C — FAST-1 Decomposition | DEFER_TO_ARCH10 | No authority misassignment; synthetic prototype needs authoritative consumption; ARCH-10 clarifies authorization flow |
| D — FAST-3 Decomposition | DEFER_TO_ARCH10 / DEFER_OTHER | Checkpoint to ARCH-10; studio/review cleanup to other contracts; no authority contradiction |
| E — Legacy Vertical Paths | DEFER_OTHER | Dormant metadata; requires Materialization contract; silent remapping forbidden |
| F — Public Facade | NO_BUILD | No consumer justification; naming risk; separate from physical separation |

---

## 5. BUILD-NOW IMPLEMENTATION SET — ARCH-09G2 (BOUNDARY — IMPLEMENT BEFORE CLOSE)

Candidate B is BUILD_NOW; ARCH-09G2 implements it. No other candidates promoted.

### 5.1 Responsibilities to change

### 5.1 Responsibilities to change
- Remove `executor` selection parameter and `executorSelected` return from Product Operations Execution Handoff in exec-context-builder.
- Preserve projection logic, stripping logic, provenance, controlPlaneStripped flag.
- Do NOT move file; do NOT create Execution Control root; do NOT create facade.

### 5.2 Candidate physical target
- File stays: src/product-operations/exec-context/exec-context-builder.js
- No directory moves.

### 5.3 Files expected to change
- src/product-operations/exec-context/exec-context-builder.js (atomic edit)

### 5.4 Files explicitly staying where they are
- src/product-operations/exec-context/creator-critic-isolation.js (deferred to ARCH-10)
- src/product-operations/exec-router/engine-resolver.js (deferred to ARCH-10, naming preserved)
- src/product-operations/exec-router/anti-fallback.js (deferred to ARCH-10)
- src/product-operations/fast1-gate.js (deferred to ARCH-10 / no build)
- src/product-operations/fast3-gate.js (deferred to ARCH-10 / no build)
- All vertical manifest / state-machine path strings (deferred to DEFER_OTHER)

### 5.5 Tests expected to update atomically (only direct executor-field consumers)
- Any test asserting `executorSelected` in builder return must receive that value from Execution Control (deferred; no validated suite asserts it per inspection). Adjust only direct dependencies; preserve projection, stripping, provenance tests.

### 5.6 Regression tests required
- Verify `buildExecutionContext({ work })` still returns `executionContext`, `controlPlaneStripped: true`, `provenanceFrom` with no `executorSelected`.
- Verify projection fields (`objective`, `audience`, `approvedConcept`, etc.) unchanged.
- Verify no new persistence or registry introduced.

### 5.7 Order of implementation (single item)
1. Edit builder — remove param + return field.
2. Run regression check against validated behavior (cross-domain chain, isolation, storage, FAST-1/3 enforcement, FAST-5B).
3. Confirm zero new dependencies / no package-lock change required.

### 5.8 Rollback boundary
- Single file edit; git checkout src/product-operations/exec-context/exec-context-builder.js restores prior state. No directory creation; no import graph change beyond removal of one return key.

---

## 6. DEPENDENCY ORDER (if more items become BUILD_NOW later)

Only B is confirmed BUILD_NOW now; no dependency chain required. If A is promoted later (e.g., ARCH-10 demands physical root), safe order:

1. A — establish root and families (context/, routing/, authorization/); move pure mechanisms.
2. B — clean execution handoff authority (depends on A establishing Execution Control reference, but B's edit is independent — can occur before or after A; safer after so that routed executor selection has a target).
3. C / D — FAST enforcement extraction (depends on A for checkpoint responsibility; depends on canonical review/QA models already present).
4. E — vertical normalization (depends on Client Workspace / Materialization contract, not on A–D).
5. F — facade (depends on A + concrete consumer).

Current state: B is independent; A is deferred; C/D are deferred; E is deferred; F is no-build.

---

## 7. PUBLIC API RULE OBSERVED

No barrel/index/facade created. Physical separation (A deferred) and public facade (F = NO_BUILD) are kept separate. Naming preserved (`engine-resolver.js` not renamed — renaming optional and only justified if migration cost is low; deferred to ARCH-10 when family design confirms `executor` vs `engine` vocabulary).

---

## 8. NO-BUILD CONSTRAINTS OBSERVED

Not created:
- ExecutionControlModel
- HumanDecisionModel
- New client/project registries
- New persistent Execution Control state
- Second Review / QA / Context / Governance authority
- Provider/model registry
- Speculative framework / abstraction layer
- Public facade (F = NO_BUILD)

Not moved wholesale:
- fast3-gate.js (not to Execution Control)
- exec-context-builder.js (stays Product Operations; only authority leak removed)

No new persistence authorities. No synthetic HumanDecisionModel. No second Review / QA.

---

## 9. ARCH-10 BOUNDARY RESPECTED

No Runtime internals designed here. No runtime state, runtime boundary, or runtime execution model introduced. ARCH-10 (Runtime Boundary) retains ownership of:
- Full Execution Control root materialization (A)
- Execution time authorization / routing family design (authorization/)
- Checkpoint enforcement timing (D, execution-control portion)
- Client Workspace integration / vertical materialization (E)
- Potential facade design once consumers exist (F)

This decision only removes one false-authority leak (B) and documents deferred items with clear rationale.

---

## 10. ARCH-09G BUILD DECISION

- BUILD_NOW: **Candidate B only** (Execution Context Executor Leak — removal of executor selection authority from Product Operations handoff).
- DEFER_TO_ARCH10: **A** (Physical Root — needs family + ARCH-10 ownership), **C** (FAST-1 — needs authoritative consumption / ARCH-10 authorization flow), **D execution-control portion** (FAST-3 checkpoint enforcement — needs Execution Control family).
- DEFER_OTHER: **E** (Legacy Vertical Working Paths — needs Materialization contract), **D studio/review-qa cleanup** (needs Studio / canonical contract confirmation, not urgent).
- NO_BUILD: **F** (Public Facade — no consumer; naming risk; separate decision).

**IMPLEMENTATION_REQUIRED_BEFORE_ARCH09_CLOSE**

Reason: Candidate B is BUILD_NOW — execution-context executor selection authority must be removed from Product Operations handoff before ARCH-09 closes. Boundaries are coherent, classification preserved, contradiction resolved.

---

## 11. CREATOR RESULT

READY_FOR_INDEPENDENT_REVIEW

Decision complete. Single BUILD_NOW item (B) bounded; five candidates classified with rationale; no production code edited; no files moved; no tests edited; no new persistence / authority / facade created; ARCH-10 boundary respected; naming rule observed; NO-BUILD constraints satisfied.
