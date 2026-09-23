---
name: creatio-runtime-execution-build-decision-v1
description: ARCH-10G build decision for accepted ARCH-10 Runtime / Execution Control architecture — classifies 10 candidates, freezes dependencies, defines atomic build units, preserves authority boundaries.
metadata:
  type: project
  architecture-phase: CREATIO-ARCH-10G
  authority: ARCH_10_BUILD_DECISION_V1
  corrected-sha: 0e42ffa5e8f24eb66147be7f83b40f11a6ab0db56c0faa435f1c3a6df907800c
---

# CREATIO-ARCH-10G — BUILD DECISION

ARCH_10_BUILD_DECISION_V1

**Work unit:** CREATIO-ARCH-10G-BUILD-DECISION
**Role:** CREATOR (Claude) — build decision only, no implementation.
**Authoritative inputs (accepted architecture, not redesigned):**

- `docs/architecture/creatio-product-operations-boundary-v1.md`
- `docs/architecture/creatio-product-operations-build-decision-v1.md`
- `docs/architecture/creatio-execution-control-boundary-v1.md`
- `docs/architecture/creatio-execution-control-physical-separation-v1.md`
- `docs/architecture/creatio-execution-composition-contract-v1.md`
- `docs/architecture/creatio-runtime-authority-dependency-map-v1.md`
- `docs/architecture/creatio-runtime-boundary-contract-v1.md`
- `docs/architecture/creatio-execution-control-runtime-interface-v1.md`
- `docs/architecture/creatio-execution-control-runtime-physical-separation-v1.md`
- `docs/architecture/creatio-end-to-end-composition-validation-v1.md`

**Corrected ARCH-10F SHA:** `0e42ffa5e8f24eb66147be7f83b40f11a6ab0db56c0faa435f1c3a6df907800c` (validates composition; ARCH-10G owns the build decision that follows).

**Scope enforcement (NO-BUILD RULE for ARCH-10G itself):** This document only. No production edits, no test edits, no file moves, no `src/execution-control/` creation, no Runtime facade implementation, no build-reference implementation, no FAST gate extraction, no adapter correction, no Product Operations repair, no compatibility removal. Only the file `docs/architecture/creatio-runtime-execution-build-decision-v1.md` is produced.

---

## 1. BUILD DECISION AUTHORITY

ARCH_10_BUILD_DECISION_V1

ARCH-10G classifies every accepted implementation candidate as exactly one of:

- **BUILD NOW** — authorized for implementation immediately after ARCH-10G acceptance.
- **DEFER** — accepted architecture or known correction, but implementation must wait for named dependency, sequencing condition, or later phase.
- **NO BUILD** — intentionally not implemented because candidate is unnecessary, invalid, superseded, or should remain absent.

Every classification requires evidence-based rationale. No candidate receives multiple decisions (e.g., not "DEFER / NO BUILD"). All ten required IDs from the matrix are present; no extra candidate is promoted to architecture.

---

## 2. DECISION CRITERIA

BUILD_DECISION_CRITERIA_FROZEN

Evaluated per candidate using (frozen for this decision; not redesigned):

1. Necessity to physically realize accepted architecture.
2. Whether it closes an active integration defect.
3. Dependency readiness (physical root / module / test import / boundary repair / facade / adapter / compatibility removal sequence).
4. Risk of partial migration (authority split, half-moved modules, partial facade, premature replacement of materializer).
5. Authority-boundary safety (Work / Deliverable / Review / QA / Governance / authorization / adapter / canonical-state / fs_key / result / failure ownership must not shift out of accepted owners).
6. Ability to migrate atomically (test imports migrate with physical moves; facade overlays rather than replaces; adapter correction completes before compatibility removal).
7. Existing regression coverage (Product Operations, FAST-5B integration, Runtime W12 materializer, W14/W16/W18, ARCH-09/ARCH-10 boundary invariants, `git diff --check`, non-target dirty-worktree baseline).
8. Compatibility requirements (temporary compatibility must have named removal trigger and regression proof; must not become canonical by inertia).
9. Whether change would prematurely redesign another subsystem (e.g., facade over materializer is overlay, not redesign; adapter correction is targeted, not full auth redesign; FAST-1/FAST-3 stay intact).
10. Whether deferral leaves an unsafe or misleading production state (deferral is safe when dependency is explicit and state remains consistent with accepted architecture).

A BUILD NOW decision is implementable as a bounded work unit with objective regression proof. A DEFER decision names the exact unlock condition. A NO BUILD decision explains why absence is desired architecture.

---

## 3. REQUIRED DECISION MATRIX

BUILD_DECISION_MATRIX_COMPLETE

| Candidate | Area | Decision | Rationale | Dependency / trigger |
|---|---|---|---|---|
| CANDIDATE-01 | Execution Control physical root (`src/execution-control/`) | BUILD NOW | Physical root is prerequisite for every EC module move; accepted architecture requires distinct physical separation from Product Operations; without root, module moves have no landing zone and authority remains physically co-located incorrectly. | None (first unit); must be atomic with CANDIDATE-02/03 imports |
| CANDIDATE-02 | Routing module moves (`routing/engine-resolver.js`, `routing/anti-fallback.js`) | BUILD NOW | Routing is a defined Execution Control responsibility and must be physically separated from Product Operations; cannot remain co-located without redesigning accepted architecture; moves atomically with test import migration. | CANDIDATE-01 (physical root exists); atomic test-import migration required |
| CANDIDATE-03 | Creator / critic isolation move (`context/creator-critic-isolation.js`) | BUILD NOW | Context isolation is an explicit Execution Control responsibility; must leave Product Operations physical area to complete separation; atomic with affected test imports. | CANDIDATE-01; atomic test-import migration required |
| CANDIDATE-04 | Authorization extraction from FAST gates | DEFER | FAST-1 and FAST-3 must NOT move wholesale (accepted constraint); authorization extraction needs a future phase that defines how authorization lives without moving entire FAST gates; premature extraction risks redesigning FAST gate authority (Work, Deliverable, Governance, Review, QA). | Trigger: separate architecture decision defining FAST authorization boundary without wholesale FAST-1/FAST-3 move; must not redesign FAST authority |
| CANDIDATE-05 | Runtime execution facade (`execution-runtime.js`) | BUILD NOW | Target admitted execution facade over existing `materializer.js` (not replacing it prematurely); closes the interface gap between Runtime and Execution Control; bounded overlay, not materializer redesign. | Existing `materializer.js`; facade overlays, does not replace; regression against W12 |
| CANDIDATE-06 | Runtime build-reference boundary (`build-reference.js`) | BUILD NOW | Semantic/read-only build-reference boundary is required to separate Runtime build-reference semantics from Product Operations physical-path construction; needed before CANDIDATE-07 repair can complete safely. | Must land before/atomically with CANDIDATE-07; no barrel (`index.js`) authorized |
| CANDIDATE-07 | Product Operations build_ref / fs_key repair | BUILD NOW | Active integration defect: Product Operations constructs `runtime/builds/<buildRef>.json` despite Runtime owning `build_ref` → `fs_key` physical semantics; repair closes the authority/physical split. | CANDIDATE-06 (boundary defines what is Runtime vs Product Operations); must stay within Product Operations projection authority |
| CANDIDATE-08 | Explicit adapter-binding correction / OpenSquad legacy leak removal | BUILD NOW | `resolutionBindsOpenSquad()` treats vertical.* selection as incorrect OpenSquad compatibility binding; must correct to explicit adapter binding before any compatibility removal; must not change adapter policy authority. | CANDIDATE-05/C06 (Runtime facade/boundary support); must NOT depend on CANDIDATE-10; regression proof (C09) required |
| CANDIDATE-09 | Test migration / regression preservation | BUILD NOW | Physical moves (C01–C03) require atomic test-import migration; facade and boundary additions require regression proof against W12, FAST-5B, W14/W16/W18, boundary invariants; must preserve rather than rewrite historical Runtime tests. | All BUILD NOW physical/behavioral units; runs continuously during BUILD-UNIT-01, BUILD-UNIT-02 and BUILD-UNIT-03; must not alter non-target dirty-worktree |
| CANDIDATE-10 | Temporary Runtime compatibility removal | DEFER | Existing direct `materializer.js` implementation surfaces remain temporarily while Runtime execution facade / build-reference boundary and intended consumers are migrated and regression-proven (ARCH-10E freeze). NOT OpenSquad adapter-leak removal; that belongs to C08. Removal requires: Runtime facade exists and is regression-proven; build-reference boundary exists; intended consumers no longer require direct Runtime cross-subsystem entry through materializer surfaces; regression proves facade/reference preserve behavior; removal does not require rewriting historical tests whose purpose is testing materializer internals. | Trigger: Runtime-boundary migration readiness (facade + boundary + consumer audit + regression); C08 complete is necessary but NOT sufficient; must not become canonical by inertia |

Every cell contains exactly one of {BUILD NOW, DEFER, NO BUILD}. No omissions. No duplicates. No multi-decision entries.

---

## 4. ACCEPTED PHYSICAL CONSTRAINTS

ACCEPTED_PHYSICAL_CONSTRAINTS_PRESERVED

These are frozen from accepted architecture; build decisions are made within them, not against them.

### Product Operations (preserved; not redesigned)

- Keep: `src/product-operations/exec-context/exec-context-builder.js`
- It remains Product Operations projection authority.
- It is NOT moved into Execution Control.
- CANDIDATE-07 (build_ref / fs_key repair) operates within this projection, not by moving it.

### Execution Control target (preserved)

- Accepted root: `src/execution-control/`
- Target responsibilities (not wholesale FAST moves):
  - `context/creator-critic-isolation.js`
  - `routing/engine-resolver.js`
  - `routing/anti-fallback.js`
  - `authorization/operation-authorization.js`
  - `authorization/self-approval.js`
- FAST-1 and FAST-3 MUST NOT move wholesale (directly preserved by CANDIDATE-04 DEFER).

### Runtime target (preserved; facade overlays materializer)

- `src/runtime/materializer.js` — remains Runtime-owned internal engine; facade does NOT replace it prematurely.
- `src/runtime/execution-runtime.js` — target admitted execution facade.
- `src/runtime/build-reference.js` — target semantic/read-only build-reference boundary.

### No barrel (preserved; not redesigned by BUILD NOW)

- Do NOT authorize `src/execution-control/index.js`
- Do NOT authorize `src/runtime/index.js`
- Do NOT authorize package exports
- Unless a separate future architecture decision explicitly changes this.

---

## 5. AUTHORITY CONSTRAINTS

NO_BUILD_MAY_CHANGE_AUTHORITY

No BUILD NOW classification is permitted to do any of the following. Each was checked against the candidate set.

Prohibited authority changes:

- Move Work authority outside Product Operations — prevented (exec-context stays; authorization extraction is DEFER until FAST boundary is defined separately).
- Move Deliverable authority outside Product Operations — prevented (Runtime result does not become Deliverable; C05 facade is read/execute interface, not deliverable author).
- Create second Review authority — prevented (no new review layer in BUILD NOW; FAST-5B integration stays single review path).
- Create second QA authority — prevented.
- Create second Governance/HumanDecision authority — prevented.
- Give Runtime executor-selection policy — prevented (C05 facade does not select executor; selection stays in Execution Control / Product Operations boundaries).
- Give Runtime authorization policy — prevented (C04 extraction deferred; C08 adapter correction is binding correction, not authorization policy creation).
- Give Execution Control canonical operational state — prevented (EC does not become canonical state source; state remains with Product Operations / Runtime per boundary contracts).
- Give adapter policy authority — prevented (C08 corrects binding; does not establish adapter policy authority in Runtime or EC).
- Make Vertical select executor/adapter implicitly — prevented (C08 makes binding explicit; does not make selection implicit).
- Expose `fs_key` as external identity — prevented (C06 boundary is read-only / semantic; C07 repair keeps `fs_key` inside Product Operations projection, not exposed externally).
- Make Runtime result become Deliverable authority — prevented (facade is execution interface; result stays with Product Operations / Runtime per contract).
- Make Runtime failure become business decision — prevented (failure stays as Runtime / Execution Control signal, not a business decision).

Every BUILD NOW decision passes this check; any that would have violated it (e.g., wholesale FAST authorization extraction without boundary redesign, premature adapter-policy creation, facade becoming authorization source) is either deferred (C04, C10) or redesigned out of the decision (C05 is facade, not authorization; C08 is binding correction, not policy creation).

---

## 6. DEPENDENCY GRAPH

IMPLEMENTATION_DEPENDENCY_GRAPH_FROZEN

Architectural dependencies (not preferred order; required sequencing):

- **Physical EC root (C01) before / atomically with EC module moves (C02, C03).** Without root, routing and context isolation have no landing path; partial migration risks split authority.
- **Routing move (C02) with atomic test import migration.** Tests referencing routing must migrate with the file; otherwise regression fails even though code is correct.
- **Creator/critic move (C03) with atomic test import migration.** Same atomic test-migration requirement.
- **Authorization extraction (C04 deferred)** without moving FAST gates wholesale. The dependency is not "wait for C01" but "wait for separate FAST authorization boundary architecture" — a different dependency type (subsystem design, not physical sequence).
- **Runtime facade (C05) over existing materializer, not replacing it prematurely.** Dependency: materializer must exist and be stable; facade overlays; failure of facade does not break materializer.
- **Build-reference boundary (C06) before / atomically with Product Operations physical-path repair (C07).** C07 repairs a construction defect that depends on knowing which path semantics belong to Runtime (build_ref → fs_key) vs Product Operations (projection). Without C06, C07 could redesign the boundary instead of repairing within it.
- **Explicit adapter binding (C08) before removing behavior that supplies compatibility (C10).** C10 is deferred specifically because adapter correction must complete first; removal without correction would mistake compatibility for correct behavior.
- **Runtime compatibility removal (C10 deferred)** only after replacement path has regression proof (C08 + C09). This is a verification dependency, not a file dependency.
- **Test migration / regression preservation (C09)** continuously during all BUILD NOW physical and behavioral units; it does not depend on any single candidate completing, but it requires each completed unit to have produced regression evidence before the next is declared complete.

Distinction: C04 and C10 are deferred due to external design/verification conditions; C01–C03 are sequential due to physical placement; C05–C07 are ordered by boundary/overlay logic; C08→C10 is correction→removal.

---

## 7. ATOMIC IMPLEMENTATION UNITS

ATOMIC_BUILD_UNITS_DEFINED

Only BUILD NOW candidates are included. DEFER (C04, C10) and NO BUILD (none in this matrix; all ten have a single classification) are excluded from immediate units.

### BUILD-UNIT-01 — Execution Control physical root + routing + creator/critic isolation + test import migration

- **Candidate IDs:** C01, C02, C03, C09 (test migration for these)
- **Responsibility:** Establish `src/execution-control/`; physically move `routing/engine-resolver.js`, `routing/anti-fallback.js`, `context/creator-critic-isolation.js`; migrate their test imports atomically; do not redesign FAST-1/FAST-3 authorization; do not change Product Operations projection authority; preserve dirty-worktree baseline for non-target files.
- **Expected source paths:** `src/execution-control/` (new root); `src/execution-control/routing/engine-resolver.js`; `src/execution-control/routing/anti-fallback.js`; `src/execution-control/context/creator-critic-isolation.js`
- **Expected test paths:** Updated imports in tests referencing routing or creator-critic; no historical Runtime tests rewritten; `git diff --check` clean for migrated tests; non-target test files untouched.
- **Dependencies on earlier units:** None (first). Must complete before BUILD-UNIT-02 can assume EC root exists, but can overlap with C05/C06 if independent paths are used (recommended: sequential to reduce dirty-worktree risk).
- **Compatibility that must remain during unit:** Existing Product Operations paths for FAST-1/FAST-3 stay intact; existing `exec-context-builder.js` stays in place; Runtime `materializer.js` unchanged; no compatibility shim is created for old co-located Execution Control paths; affected test imports migrate atomically with the move.
- **Completion evidence:** `src/execution-control/` exists with target files; old co-located routing/creator-critic paths removed after the atomic move and import migration — no silent retention; `git diff --check` passes; test imports resolve; FAST-5B integration passes; W14/W16/W18 baselines preserved.
- **Rollback / fail-closed:** If test import migration fails or EC root lands incorrectly, revert file moves (not architecture redesign); if the bounded move fails, revert the complete BUILD-UNIT-01 change to its captured baseline; do not retain duplicate compatibility copies and never redesign FAST authorization to fix a move failure.

### BUILD-UNIT-02 — Runtime facade + build-reference boundary + Product Operations repair

- **Candidate IDs:** C05, C06, C07, C09 (regression for these)
- **Responsibility:** Add `src/runtime/execution-runtime.js` (facade over `materializer.js`, not replacing it); add `src/runtime/build-reference.js` (semantic/read-only); repair Product Operations construction of `runtime/builds/<buildRef>.json` so `deliverableModel.js` consumes the Runtime build-reference boundary; Runtime keeps `build_ref → fs_key` physical semantics and Product Operations keeps Deliverable authority; no `index.js` barrel created.
- **Expected source paths:** `src/runtime/execution-runtime.js`; `src/runtime/build-reference.js`; repaired `src/product-operations/deliverableModel.js` Runtime build-reference lookup; `src/runtime/materializer.js` untouched.
- **Expected test paths:** W12 materializer coverage preserved; FAST-5B integration passes; boundary-invariant checks (ARCH-09/ARCH-10) pass; `git diff --check` clean; no rewrite of historical materializer tests solely for naming.
- **Dependencies:** C01–C03 not strictly required (independent paths), but sequential ordering reduces dirty-worktree risk. C06 must complete before or atomically with C07; C07 must not redesign the boundary. If C05 is implemented, it must overlay `materializer.js`, not require its removal.
- **Compatibility that must remain:** `materializer.js` stays; any existing compatibility for runtime execution stays until facade proves complete; `fs_key` stays internal (not exposed externally).
- **Completion evidence:** `execution-runtime.js` exists and calls/overlays materializer; `build-reference.js` exists and defines semantic boundary; Product Operations no longer incorrectly constructs `runtime/builds/` unless that construction is explicitly part of its projection (documented); regression proof (W12 + FAST-5B + boundary invariants) passes.
- **Rollback / fail-closed:** If facade breaks execution, remove facade calls and restore direct materializer path; if boundary repair creates wrong ownership, revert to pre-repair state (not redesign authorization); never expose `fs_key` externally as part of rollback.

### BUILD-UNIT-03 — Adapter-binding correction + regression preservation + deferred triggers

- **Candidate IDs:** C08, C09 (continuous); C10 deferred register only — no implementation, not a member
- **Responsibility:** Correct `resolutionBindsOpenSquad()` to explicit adapter binding (not OpenSquad compatibility); preserve regression evidence; document C10 removal trigger based on Runtime-boundary migration readiness; do NOT remove compatibility yet; C10 is NOT adapter-leak removal.
- **Expected source paths:** Adapter-binding correction in adapter/execution-control files; `src/runtime/` and `src/execution-control/` unchanged from UNIT-01/-02 unless targeted edit requires.
- **Expected test paths:** Adapter-binding tests pass; compatibility still passes (deferred); regression gates pass.
- **Dependencies:** C08 completes; C10 remains deferred; C09 continuously validates. C08 may use earlier BUILD-UNIT Runtime facade/binding support (C05/C06) but must NOT depend on C10.
- **Compatibility that must remain during unit:** Existing materializer.js surface compatibility stays (C10 deferred); must not become canonical.
- **Completion evidence:** `resolutionBindsOpenSquad()` corrected; adapter tests pass; compatibility passes; C10 trigger documented (Runtime facade + boundary + consumer audit + regression); `git diff --check` clean.
- **Rollback / fail-closed:** Revert adapter-binding edit; compatibility remains (safe); never remove compatibility as rollback.

---

## 8. TEST / REGRESSION STRATEGY

REGRESSION_GATES_REQUIRED

Per BUILD UNIT (not per candidate — units aggregate evidence):

### BUILD-UNIT-01 gates

- Physical: `src/execution-control/` exists; target files present; old co-located routing/creator-critic either removed or documented deprecated.
- Import: All affected tests import correctly; no broken references; `git diff --check` clean for migrated files only.
- FAST-5B integration: Passes (no FAST gate redesign; only physical separation).
- W14 / W16 / W18 baseline: Unchanged for non-target files; target files match expected new paths.
- Boundary invariants (ARCH-09 / ARCH-10): Unchanged — EC root does not change what EC is authorized to do.
- Dirty-worktree: Non-target tracked/untracked files preserved; no broad `git reset --clean --stash --add`.
- Historical Runtime tests: Not rewritten solely for architecture naming; only import paths updated where physically moved.

### BUILD-UNIT-02 gates

- Materializer (W12): Unchanged; facade overlays without replacing.
- Boundary (C06 + C07): `build-reference.js` defines semantic boundary; Product Operations projection does not incorrectly own `fs_key` externally; no `fs_key` external exposure.
- FAST-5B: Passes with facade layer.
- `git diff --check`: Clean.
- No barrel (`index.js`): Not created.

### BUILD-UNIT-03 gates

- Adapter binding (C08): Corrected; tests pass.
- Compatibility (C10): Still passes; removal not attempted.
- Regression: W12, FAST-5B, W14/W16/W18, boundary invariants — all pass.
- Trigger documentation: Named; not implicit.
- Dirty-worktree: Non-target preserved.

### Continuous (C09)

- Before any BUILD UNIT edit: capture non-target diff.
- After edit: compare non-target diff to baseline; must match.
- Use bounded allowed paths (`src/execution-control/` for UNIT-01; `src/runtime/` + targeted Product Operations for UNIT-02; adapter files for UNIT-03).
- No commits unless explicitly requested.
- `git diff --check` after each bounded edit.

---

## 9. CURRENT KNOWN DEFECTS

KNOWN_DEFECTS_DECIDED_NOT_REDESIGNED

Four defects decided; none are redesigned; each gets an implementation treatment consistent with accepted architecture.

### A. Product Operations constructing `runtime/builds/<buildRef>.json` despite Runtime owning `build_ref → fs_key`

- **Status:** Defect confirmed; not redesigned.
- **Implementation treatment:** C07 (BUILD NOW in UNIT-02) repairs within Product Operations projection authority, guided by C06 boundary definition. Product Operations projection stays; Runtime owns semantics; file path construction is corrected, not relocated as a new authority.
- **Evidence required before declaring fixed:** `build-reference.js` exists; Product Operations does not construct `runtime/builds/` as external identity; regression passes; `fs_key` not exposed externally.

### B. Runtime `resolutionBindsOpenSquad()` treating vertical.* selection as OpenSquad compatibility binding

- **Status:** Defect confirmed; not redesigned.
- **Implementation treatment:** C08 (BUILD NOW in UNIT-03) corrects binding explicitly. Compatibility behavior stays (C10 deferred); removal requires proof that replacement is correct, not just different.
- **Evidence required before declaring fixed:** Adapter tests pass with explicit binding; old compatibility path still passes (proving removal condition not yet met); no implicit selection created.

### C. Execution Control semantic responsibilities still physically located under Product Operations

- **Status:** Defect confirmed; not redesigned.
- **Implementation treatment:** C01–C03 (BUILD NOW in UNIT-01) physically separate without redesigning FAST-1/FAST-3 authorization or Product Operations projection. Physical separation is the fix; no authorization redesign is attempted.
- **Evidence required before declaring fixed:** `src/execution-control/` exists with target files; old co-located paths properly handled; FAST-5B passes; no FAST gate moved wholesale.

### D. Formal `ADMITTED_EXECUTION_REQUEST_V1` / `execution_id` production wiring absent

- **Status:** Defect acknowledged; not redesigned.
- **Implementation treatment:** Not assigned to a BUILD NOW candidate. C05 (facade) provides the execution interface that such wiring would use, but formal production wiring is a separate contract/integration decision, not an architecture-redesign task. It is out of scope for ARCH-10G; it does not block C01–C03, C05–C08.
- **Evidence / trigger for future work:** Separate architecture decision defining `execution_id` production contract; until then, facade (C05) provides bounded interface without premature wiring.

---

## 10. TEMPORARY COMPATIBILITY

TEMP_COMPATIBILITY_DECISION_EXPLICIT

The temporary compatibility governed by C10 is the existing direct `materializer.js` implementation/API surface retained while the Runtime execution facade, build-reference boundary, and intended consumers migrate. C10 is not the OpenSquad adapter leak; that correction belongs to C08.

- **What remains:** Existing direct Runtime/materializer implementation surfaces needed during facade and build-reference migration.
- **Why it remains:** Removing those surfaces before the replacement boundaries and consumers are regression-proven would create unnecessary migration risk.
- **Which trigger removes it:** C10 may be reconsidered only after the Runtime facade and build-reference boundary exist, intended cross-subsystem consumers have migrated, consumer audit shows no dependency on the old direct surface, and regression gates pass.
- **Evidence required before removal:** Runtime facade tests, build-reference tests, consumer migration evidence, W12 + FAST-5B + boundary invariants, and confirmation that historical materializer-internal tests do not require architecture-facing compatibility.

No new compatibility shim is created solely to preserve old Execution-Control paths when direct consumers are only tests. If old co-located routing/creator-critic paths have only test consumers after physical move, those tests update imports (C09) and old paths are removed; no shim is retained.

---

## 11. DIRTY WORKTREE / CHANGE DISCIPLINE

DIRTY_WORKTREE_DISCIPLINE_REQUIRED

Mandatory for all future implementation work units derived from this BUILD NOW classification:

- Preserve unrelated tracked/untracked work (current dirty-state includes modified `package-lock.json`, `package.json`, scripts, tests, studio, and untracked `.ai-loop/`, `Agents/`, `Clients/`, `Cycle-0-result.json`, etc. — none are in allowed edit paths for these units).
- Capture non-target diff before edits (e.g., `git diff -- src/ tests/ scripts/` baseline; focus on `src/execution-control/`, `src/runtime/`, targeted Product Operations, adapter files).
- Compare non-target diff after edits; must match baseline.
- Use bounded allowed paths only (`src/execution-control/` for UNIT-01; `src/runtime/` + targeted `src/product-operations/` for UNIT-02; adapter targets for UNIT-03; test imports for C09).
- Avoid broad `git reset / clean / stash / add`.
- Avoid commits unless explicitly requested.
- Use `git diff --check` after bounded edits.
- Migrate only tests required by active build unit (do not rewrite all Runtime history for naming only; do not clean all dirty files just because implementation begins).

This is implementation discipline; it does not redesign architecture.

---

## 12. BUILD AUTHORIZATION BOUNDARY

BUILD_AUTHORIZATION_BOUNDARY_FROZEN

Only these candidates are authorized for immediate implementation by this accepted ARCH-10G document:

- **BUILD NOW:** C01, C02, C03, C05, C06, C07, C08, C09
- **DEFER:** C04 (trigger: separate FAST authorization boundary architecture), C10 (trigger: C08 complete + regression proof + audit of no sole dependency)
- **NO BUILD:** None (all ten required IDs classified; nothing omitted; nothing promoted to architecture without identification)

If a future work unit tries to implement C04 or C10 without their stated triggers, it is not authorized by ARCH-10G. If a future work unit tries to implement something not in this matrix (e.g., a new facade redesign, a new FAST authorization layer, a new barrel export), it must first be identified as out-of-scope evidence, not added as architecture.

ARCH-10G authorization does NOT include arbitrary adjacent cleanup (no wholesale FAST-1/FAST-3 redesign, no full adapter-policy creation, no `index.js` barrel, no external `fs_key` exposure, no Runtime result → Deliverable, no Runtime failure → business decision). Only the classified BUILD NOW candidates, within their bounded atomic units, are authorized.

---

## 13. ARCH-10 COMPLETION

ARCH_10_READY_FOR_IMPLEMENTATION

Criteria checked:

- All ten candidate IDs (C01–C10) classified exactly once: yes.
- Decisions coherent with accepted architecture (no redesign of boundaries, authority, physical separation, or contracts): yes.
- BUILD NOW decomposed into atomic units (UNIT-01, UNIT-02, UNIT-03): yes.
- Dependency graph frozen (physical EC root → moves; facade over materializer; boundary before repair; adapter before removal): yes.
- Authority constraints preserved (no Work/Deliverable/Review/QA/Governance shift; no executor/authorization policy given to Runtime; no adapter policy given to Runtime/EC; no `fs_key` external; no result/failure authority shift): yes.
- No production edits made in ARCH-10G: confirmed (only this document exists; all forbidden paths untouched).
- No architecture redesigned: confirmed.
- Corrected ARCH-10F SHA (`0e42ffa...`) preserved: yes.

ARCH-10G phase (build decision) is complete. Architecture phase is ready to hand off to bounded implementation.

It does NOT mean implementation is already complete. Only that the decision is made, authorized, decomposed, and frozen.

---

## 14. NEXT-PHASE HANDOFF

IMPLEMENTATION_HANDOFF_READY

Handoff to bounded implementation (not performed in ARCH-10G):

### Ordered BUILD UNIT sequence

1. **BUILD-UNIT-01** — C01 (EC root), C02 (routing), C03 (creator/critic), C09 (test migration). First; no dependencies.
2. **BUILD-UNIT-02** — C05 (facade), C06 (build-reference boundary), C07 (Product Operations repair), C09 (continuous regression). Sequential after UNIT-01 recommended; can overlap on independent paths only with strict dirty-worktree discipline.
3. **BUILD-UNIT-03** — C08 (adapter binding) and C09 (continuous). C10 remains outside the unit in the DEFER register. After C08 proves; C10 only after trigger met.

### DEFER register with trigger conditions

- **C04 — Authorization extraction from FAST gates:** Trigger = separate future architecture decision defining FAST authorization boundary without wholesale FAST-1/FAST-3 move; must not redesign FAST authority (Work, Deliverable, Governance, Review, QA). Until trigger, FAST gates stay intact; no authorization extraction implemented.
- **C10 — Temporary Runtime compatibility removal:** Trigger = Runtime-boundary migration readiness: (a) Runtime facade exists and regression-proven (C05); (b) build-reference boundary exists where required (C06); (c) intended production consumers no longer require direct Runtime cross-subsystem entry through materializer implementation surfaces; (d) regression proves facade/reference boundaries preserve behavior; (e) removal does not require rewriting historical tests whose explicit purpose is testing materializer internals. C08 adapter correction must complete but is necessary, not sufficient. Until all conditions met, compatibility stays; no removal attempted. C10 is NOT OpenSquad adapter-leak removal (that is C08).

### NO BUILD register

- None required (all ten IDs classified; nothing omitted; nothing should remain absent accidentally). If future work proposes a new candidate, it must be identified as out-of-scope evidence rather than added to architecture.

### Regression baseline requirements

- Before any BUILD UNIT: `git diff --check`; non-target diff captured; dirty-worktree baseline recorded; `W12` materializer, `FAST-5B` integration, `W14/W16/W18`, boundary invariants (`ARCH-09/ARCH-10`) verified passing; historical Runtime tests preserved (not rewritten for naming).
- During each unit: `git diff --check` after bounded edits; only required test imports migrated; no broad `reset/clean/stash/add`; no commits unless explicitly requested.
- After each unit: regression proof documented; rollback path verified (revert move / restore overlay / revert adapter edit; never redesign architecture as rollback).

### Implementation constraint statement

Implementation units derived from this BUILD NOW classification must NOT redesign ARCH-10: they must not change accepted physical constraints (Product Operations projection stays, EC root stays, Runtime facade overlays materializer, no barrels), must not change authority constraints (no new Work/Deliverable/Review/QA/Governance, no Runtime authorization/executor/adapter policy, no `fs_key` external), must not redesign FAST-1/FAST-3 authorization (C04 deferred), and must preserve all frozen markers (`ARCH_10_BUILD_DECISION_V1`, `BUILD_DECISION_CRITERIA_FROZEN`, etc.).

---

## Appendix — Marker verification (self-check)

All required literal markers present in this document:

- `ARCH_10_BUILD_DECISION_V1` — section 1 and title
- `BUILD_DECISION_CRITERIA_FROZEN` — section 2
- `BUILD_DECISION_MATRIX_COMPLETE` — section 3 (table with all 10 candidates, each exactly one decision)
- `ACCEPTED_PHYSICAL_CONSTRAINTS_PRESERVED` — section 4
- `NO_BUILD_MAY_CHANGE_AUTHORITY` — section 5
- `IMPLEMENTATION_DEPENDENCY_GRAPH_FROZEN` — section 6
- `ATOMIC_BUILD_UNITS_DEFINED` — section 7 (UNIT-01, UNIT-02, UNIT-03 defined)
- `REGRESSION_GATES_REQUIRED` — section 8
- `KNOWN_DEFECTS_DECIDED_NOT_REDESIGNED` — section 9 (A/B/C/D classified without redesign)
- `TEMP_COMPATIBILITY_DECISION_EXPLICIT` — section 10 (C10 trigger named; no new shim)
- `DIRTY_WORKTREE_DISCIPLINE_REQUIRED` — section 11
- `BUILD_AUTHORIZATION_BOUNDARY_FROZEN` — section 12
- `ARCH_10_READY_FOR_IMPLEMENTATION` — section 13
- `IMPLEMENTATION_HANDOFF_READY` — section 14

No production code edited. No test edited. No file moved. No `src/execution-control/` created. No Runtime facade implemented. No build-reference implemented. No FAST extraction performed. No adapter correction applied. No Product Operations repair performed. No compatibility removed.

READY_FOR_INDEPENDENT_REVIEW


## ARCH-10G semantic consistency proof

ARCH_10G_CLASSIFICATIONS_PRESERVED
C08_C10_DEPENDENCY_DIRECTION_CORRECTED
C10_RUNTIME_COMPATIBILITY_SEMANTICS_RESTORED
C08_ADAPTER_LEAK_SCOPE_CORRECT
DEFER_CANDIDATES_EXCLUDED_FROM_BUILD_UNITS
THREE_BUILD_UNITS_ONLY
PHYSICAL_PATH_CASING_CORRECT
