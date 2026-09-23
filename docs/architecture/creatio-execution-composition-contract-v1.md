# CREATIO-ARCH-09F3 — EXECUTION COMPOSITION CONTRACT V1

## 1. PURPOSE

Define and prove the canonical end-to-end composition between the already-accepted Creatio OS subsystems:

- Studio
- Verticals
- Client Workspace / Context
- Product Operations
- Execution Handoff
- Execution Control
- Runtime
- Materialization
- Deliverable
- Review
- QA
- Feedback
- Learning

This is architecture documentation only. It describes how these layers compose by authority and dependency; it does not invent a new architectural layer, does not refactor production code, does not resolve ARCH-09G build decisions, and does not alter any existing source file.

Source of truth: ARCH-07 (Vertical Architecture), ARCH-08 (Client / Project Context), ARCH-09C (Product Operations Boundary), ARCH-09D (Product Operations Public Surface / Internal Roles), ARCH-09E3 (Execution Control Boundary), ARCH-09E4B (Execution Control Physical Separation Decision), ARCH-09F1 / F2 (Composition validation evidence and classification), plus the live repository worktree.

Canonical reference documents used (read, not altered):

- docs/architecture/creatio-client-project-context-v1.md
- docs/architecture/creatio-product-operations-boundary-v1.md
- docs/architecture/creatio-execution-control-boundary-v1.md
- docs/architecture/creatio-execution-control-physical-separation-v1.md

## 2. CANONICAL FLOW

The composition is an authority / responsibility model, not a synchronous call chain. Every arrow is dependency / consumption in the direction shown; reverse authority transfer is prohibited.

```
Studio
  ↓ methodology / standards / criteria

Vertical
  ↓ domain package / bindings / capability realization

Client Workspace / Context
  ↓ client-scoped authoritative context and evidence

Product Operations
  ↓ Work / Requirements / Readiness / Binding

Execution Handoff
  ↓ projected execution context — WHAT execution receives

Execution Control
  ↓ WHETHER / HOW execution may proceed

Runtime
  ↓ execution / materialization

Deliverable
  ↓ operational output record

Review
  ↓ judgment

QA
  ↓ deterministic / completeness validation

Feedback
  ↓ bounded operational feedback

Learning
  ↓ read-only derived learning
```

No stage implies automatic synchronous transition. Each layer holds its own authority and consumes the prior layer without absorbing it.

## 3. AUTHORITY MATRIX

### Studio

Owns:
- reusable Creatio methodology
- standards
- skills
- reusable workflows
- quality / research criteria
- shared knowledge

May read: canonical source, boundary contracts, accepted architecture decisions.

May derive: standards applied to new vertical or operational contexts.

Must NOT own:
- client operational truth
- Vertical implementation authority
- Runtime state
- Product Operations records
- Governance decisions

### Vertical

Owns:
- domain blueprint
- state machine
- Vertical workflow
- domain contracts
- bindings
- optional registries

Consumes Studio methodology.

May read: Studio standards, Client Workspace context when bound.

May derive: domain-specific capability realization from Studio methods.

Must NOT own:
- Client Context (ARCH-08 remains authoritative)
- Runtime state
- provider / model authority
- Review / QA persistence
- Governance promotion

### Client Workspace / Context

Owns the one-client boundary.

Canonical business / context surfaces remain under the ARCH-08 contract.

Context and Evidence are not Product Operations state.

Project / Campaign remain declarative scopes unless separately established as authoritative entities.

May read: studio methodology (as consumer), vertical bindings (when applied).

May derive: client-specific context from authoritative sources.

Must NOT be absorbed by: Product Operations, Vertical declarations, Runtime, or Execution Control.

### Product Operations

Owns bounded operational authority for:
- Work
- Deliverable
- Review
- QA
- Operational Feedback

Derives:
- Requirements
- Readiness
- Capability availability
- Vertical candidates
- Learning

Coordinates:
- Requirement Composition
- Operational Binding
- Execution Handoff

May read: Client Workspace / Context (consumed, not re-owned); Vertical capability / binding; Studio criteria (as policy reference); Execution Context projection (as input to handoff); Governance decisions (as external authority, not synthesized).

May derive: operational readiness, capability matches, handoff projections.

Must NOT own:
- canonical Client Context
- Evidence
- Governance promotion
- Studio methodology
- Vertical implementation
- Runtime execution state
- executor / provider / model selection authority (ARCH-09E3 / ARCH-09E4B)

### Execution Handoff

Execution Context is a projection.

It is NOT canonical state.

It communicates WHAT execution receives.

May read: Product Operations readiness / binding; Studio criteria (where applicable to projection); Client Workspace context (as projected, not owned).

May derive: projected execution requirements.

Must NOT become:
- Governance authority
- Context authority
- Work / Deliverable authority
- Review / QA authority
- Runtime authority

### Execution Control

Non-persistent control subsystem (ARCH-09E3, ARCH-09E4B).

Owns no canonical persistent state.

Consums:
- Product Operations readiness / execution handoff
- authoritative human / governance decision
- Studio policy / criteria
- available executor capability (declarative / available, not canonical registry in this phase)

Controls:
- authorization
- actor isolation
- executor resolution (HOW — not WHAT)
- anti-fallback
- required checkpoints

Answers: WHETHER / HOW execution proceeds.

May read: Execution Handoff projection; Studio criteria; Governance decisions.

May derive: authorization result, isolation rules, checkpoint enforcement.

Must NOT persist:
- a parallel Work, Review, QA, HumanDecision, Governance, Context, or Runtime authority
- canonical persistent state of any kind
- a second Review or QA record
- executed runtime outputs as authoritative operational state

### Runtime

Owns execution / materialization runtime state.

May read: Execution Control authorization; execution context projection; available capability (provider / executor, declared in implementation, not canonical architecture).

May derive: materialized outputs.

Must NOT become Product Operations authority.

Must NOT call back into Product Operations to become its authority.

Product Operations may reference runtime outputs without owning runtime.

### Deliverable

Operational output record owned by Product Operations.

May reference: runtime outputs.

Does not become Runtime authority.

### Review

Judgment authority owned by Product Operations.

Distinct from QA (ARCH-09C / ARCH-09D).

Execution Control may require / check / enforce that Review is present; it does not replace Review.

### QA

Deterministic / completeness validation authority owned by Product Operations.

Distinct from Review (C6).

Execution Control may require / check / enforce that QA is present; it does not replace QA.

### Feedback

Bounded operational feedback owned by Product Operations.

Not canonical Governance promotion.

### Learning

Read-only derived operational insight.

May be derived from: Work, Deliverable, Review, QA, Feedback, Execution records.

Does not automatically write back into canonical Context, Evidence, Governance, or a persistent learning authority (C11).

Must NOT self-promote to canonical authority without explicit governance process.

### Governance

Remains the sole authority for canonical promotion / governed decisions.

Execution Control may consume Governance decisions but does not mutate or duplicate Governance authority (C7).

No agent can fabricate acceptance, approval, promotion, or human decision (C7).

## 4. DEPENDENCY DIRECTION

Freeze the intended dependency direction. The composition must remain acyclic in authority.

Dependency direction (what consumes what):

- Studio is consumed by Verticals / operational composition.
- Vertical binds domain realization to Studio capability / skills.
- Client Context is consumed, not re-owned.
- Product Operations prepares operational state and execution handoff.
- Execution Control consumes handoff / policies / decisions.
- Runtime executes.
- Runtime does not call back into Product Operations to become its authority.
- Derived layers (Requirements, Readiness, Capability, Vertical Candidate, Learning) do not silently promote themselves into Context, Evidence, or Governance (C2, C11).

Explicit distinction: dependency is not authority ownership.

- A read dependency does not transfer authority.
- Product Operations may read Client Workspace context; that does not make Product Operations the Client Context authority.
- Execution Control may read Studio criteria; that does not make Execution Control the Studio methodology authority.
- Execution Control may consume a Governance decision; that does not make Execution Control the Governance authority.
- Vertical may consume Studio methodology; that does not make Vertical the Studio authority.
- Runtime may reference Product Operations outputs; that does not make Runtime the Product Operations authority.

No cycle is permitted:
- Execution Control does not persist authority that loops back into Product Operations as a second Work / Review / QA / Governance model.
- Learning does not write back into canonical Context / Evidence / Governance without explicit governance process.
- Vertical declarations / bindings do not become Client Workspace canonical truth.
- Execution Context projection does not become canonical state.

## 5. LIVE COMPOSITION PROOF

ARCH-09F live validation proved the current worktree composition passes the required composition classes. This proof applies to the validated state at the time of ARCH-09F; it does not claim future ARCH-09G changes will automatically pass.

Classes of proof (not transient timing values):

- Product Operations full chain executes across: diagnostic, creative, recurring-operational, digital-technical.
- Client instance isolation is preserved across operations.
- Work / Deliverable / Review / QA / Feedback storage authorities remain distinct.
- Learning performs no canonical write / no automatic promotion.
- Studio architecture boundaries pass.
- FAST-1 readiness + human-decision enforcement passes.
- FAST-3 creative-quality mechanism passes.
- FAST-5B execution context / routing / anti-fallback / creator-critic isolation composition passes.
- node:test is the repository test convention.
- The normalized live composition regression passed completely.

Evidence consulted (live worktree, not transcribed here in full):
- src/lib/loopController.js and related source
- src/product-operations/exec-context/exec-context-builder.js
- src/product-operations/fast3-gate.js and related gate modules
- tests/lib/loopController.test.js and related test files
- tests/lib/aiLoopInstaller.test.js
- tests/product-operations/po7CrossDomainValidation.test.js
- studio/ architecture and method files
- clients/ workspace evidence consistent with ARCH-08

These proofs establish that the current worktree satisfies the composition contract defined above for the components that have been implemented and validated. They do not prove ARCH-09G implementation changes.

## 6. CURRENT IMPLEMENTATION DEBTS — NOT ARCHITECTURE FAILURES

The following are explicitly recorded as known implementation debts carried into ARCH-09G. They confirm the architecture is correct; the live files are not fully decomposed yet. Do not treat any of these as architecture errors, and do not fix them in this work unit.

### Debt A — executor leak in Execution Context

Current:

`src/product-operations/exec-context/exec-context-builder.js`

still accepts / returns executor selection information.

Architectural target:

- Product Operations handoff owns WHAT.
- Execution Control owns executor resolution / HOW.

This is a deferred decomposition task for ARCH-09G. Do not modify exec-context-builder.js here.

### Debt B — FAST-1 mixed responsibilities

FAST-1 currently mixes:

- Studio strategic readiness criteria
- Product Operations readiness
- synthetic HumanDecision prototype
- Execution Control authorization / anti-self-approval

The architecture requires decomposition, not wholesale relocation (ARCH-09E4B, section 7). Do not relocate FAST-1 wholesale into Execution Control. Decomposition belongs to ARCH-09G.

### Debt C — FAST-3 mixed responsibilities

FAST-3 currently mixes:

- Studio creative critique / refinement criteria
- visual-inspection policy
- Execution Control checkpoint / self-approval enforcement
- prototype Review / QA behavior

Canonical Review / QA authority remains Product Operations Review / QA (ARCH-09C / ARCH-09D). Decomposition belongs to ARCH-09G; do not relocate FAST-3 wholesale.

### Debt D — legacy Vertical project working paths

Vertical packages still contain declarative paths such as:

`projects/.../_working/{run_id}/...`

ARCH-09F evidence established:

- these declarations are not currently consumed by runtime code
- no active production writes to those paths were found
- they are therefore legacy declarative contract drift
- they must be normalized before they become executable

ARCH-08 remains authoritative for Client Workspace storage semantics.

This is a normalization debt, not a composition failure. Do not rewrite Vertical files here. Normalization belongs to ARCH-09G.

## 7. COMPOSITION INVARIANTS

Freeze at least the following invariants for the canonical composition.

### C1 — Unique authority
No semantic concept receives a second writable authority merely to enable composition.

### C2 — Context is consumed, not absorbed
Product Operations may consume context but never silently becomes canonical Client Context authority.

### C3 — Execution Context is ephemeral projection
Execution Context is reconstructable / handoff-oriented and not canonical persistent truth.

### C4 — Execution Control is non-persistent
Execution Control must not create a parallel domain model or persistent authority.

### C5 — Runtime is execution authority only
Runtime cannot become Work / Review / QA / Governance authority.

### C6 — Review and QA remain distinct
Review = judgment. QA = deterministic / completeness validation. Execution Control may require them / check them but does not replace them.

### C7 — Human / Governance authority is not synthesized
An agent cannot fabricate acceptance, approval, promotion, or human decision.

### C8 — No silent fallback
If no suitable executor exists, Execution Control blocks rather than silently downgrading to an unsuitable executor.

### C9 — Studio does not become Vertical implementation
Studio owns reusable HOW. Vertical owns domain-specific realization.

### C10 — Vertical does not become client truth
Vertical declarations / bindings do not own client canonical state.

### C11 — Derived learning does not self-promote
Learning remains read-only derived operational insight until an explicit governance process promotes something.

### C12 — Project / Campaign references do not create hidden authorities
Declarative scope references do not implicitly establish new global repositories / canonical entities.

## 8. REQUIRED SCENARIO PROOFS

Describe expected composition for these scenarios. Each scenario demonstrates that the invariant set holds under the specified conditions.

### Scenario A — normal nonvisual execution

Work ready → binding resolved → handoff created → Execution Control permits suitable execution → Runtime executes → Deliverable recorded → Review / QA as applicable.

No artificial visual checkpoint is introduced when the work is not visual.

### Scenario B — visual execution

Visual Work → Studio visual-quality policy applies → real visual materialization required → Execution Control enforces required checkpoint → human visual inspection / Review remains external authority → QA remains separate.

Execution Control does not replace human Review or QA.

### Scenario C — missing suitable executor

Execution Handoff exists → Execution Control cannot resolve suitable capability → BLOCK → no silent HTML / unsuitable fallback → no fabricated success.

C8 enforced.

### Scenario D — protected operation without accepted human decision

Readiness may be READY but required human decision is absent / pending → Execution Control BLOCKS.

No agent self-approval (C7).

### Scenario E — protected operation with accepted decision

Readiness valid + authoritative accepted decision → Execution Control may allow execution.

Execution Control does not create the approval itself; it consumes an authoritative external decision.

### Scenario F — Creator / Critic isolation

Creator execution context and Critic evaluation context remain isolated.

Critic does not receive creator defensive rationale merely because Creator generated the artifact.

Isolation is enforced by Execution Control (ARCH-09E3; FAST-5B evidence).

### Scenario G — post-execution evaluation

Runtime output may become Deliverable reference.

Review and QA evaluate the Deliverable through Product Operations authority.

Execution Control and Runtime do not persist duplicate Review / QA records.

### Scenario H — learning

Operational records may be read to derive Learning.

Learning does not automatically write back into canonical Context, Evidence, Governance, or a persistent learning authority.

C11 enforced; promotion requires explicit governance process.

## 9. PRECEDENCE RULE

When old declarative metadata conflicts with a later accepted architecture contract, the later canonical architecture contract governs until the legacy metadata is normalized.

Apply specifically to legacy `projects/.../_working/...` Vertical path declarations versus ARCH-08 Client Workspace semantics.

The later contract (ARCH-08 for Client Workspace storage semantics; ARCH-09C / ARCH-09D / ARCH-09E3 / ARCH-09E4B / ARCH-09F for composition and authority) governs.

This does NOT authorize silent runtime remapping. Executable normalization of legacy Vertical working paths remains an explicit implementation task (Debt D; ARCH-09G).

Precedence does not authorize:
- silent authority transfer
- automatic promotion of declarations to executable authority
- removal of the normalization task from ARCH-09G

## 10. ARCH-09G HANDOFF

End with a bounded Build Decision handoff.

ARCH-09G must decide the minimum implementation necessary to align the live worktree with this contract. This document does not select the answer.

Candidate decisions include, but are not predetermined:

- whether to create `src/execution-control/` now
- which pure Execution Control modules should move now
- whether exact filenames should be retained or renamed
- how to remove executor authority from Execution Context (Debt A)
- how to decompose FAST-1 (Debt B)
- how to decompose FAST-3 (Debt C)
- how / when legacy Vertical working paths are normalized (Debt D)
- whether a public Execution Control facade is warranted

Constraints carried into ARCH-09G (not resolved here):

- Execution Control must remain non-persistent (C4).
- Execution Control must not create a parallel persistent authority.
- Decomposition of FAST-1 and FAST-3 must be by separation of responsibilities, not wholesale relocation (ARCH-09E4B, sections 7–8).
- Client Workspace storage semantics remain ARCH-08 authoritative.
- No new layer beyond those already accepted.

## 11. NON-GOALS

This document does not:

- create a new architectural layer beyond those already accepted
- create an ExecutionControlModel
- create HumanDecisionModel
- create another Review authority
- create another QA authority
- create a client / project global registry
- create Runtime persistence inside Execution Control
- redefine Studio
- redefine Vertical Backbone
- redefine Client Workspace
- implement file moves
- implement a facade / barrel
- alter production code or tests

## 12. FINAL STATUS

COMPOSITION_VALIDATED.

Conditions met:

- Authority remains unique (C1, C2, C5, C6, C7, C11).
- Dependency direction is coherent (Section 4; no cycle introduced).
- No authority cycle is introduced (Execution Control non-persistent; Runtime separate; Learning read-only; Governance exclusive).
- Execution Control remains non-persistent (C4; ARCH-09E3 / ARCH-09E4B respected).
- Runtime remains separate from Product Operations authority (C5; Section 3 / Section 4).
- Review / QA remain Product Operations authority (C6; ARCH-09C / ARCH-09D respected).
- Governance promotion remains exclusive (C7; Section 3 Governance / Section 8 Scenario D / E).
- Known implementation debts (A, B, C, D) are explicitly deferred to ARCH-09G (Section 6) and not disguised as architecture failures.
- Precedence rule stated (Section 9); normalization remains explicit.
- ARCH-09G handoff bounded and open (Section 10); no ARCH-09G decision is selected here.
- Source of truth verified from live worktree and canonical architecture contracts (Section 1; Section 5).

READY_FOR_INDEPENDENT_REVIEW
