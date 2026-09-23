# CREATIO-ARCH-09E4B — EXECUTION CONTROL PHYSICAL SEPARATION DECISION V1

## ROLE

You are the Creator materializing physical separation decision for
Execution Control in existing Creatio OS architecture.

This is an ARCHITECTURE DOCUMENTATION work unit.

Do NOT move production files.
Do NOT refactor implementation.
Do NOT modify tests.

## SOURCE OF TRUTH

Use:

- live worktree
- ARCH-09E3 Execution Control Boundary
- ARCH-09E4A Physical Target Inventory
- existing repository top-level subsystem conventions

Preserve all previously closed architecture.

## REQUIRED OUTPUT

Create exactly one document:

docs/architecture/creatio-execution-control-physical-separation-v1.md

No production implementation is performed in this work unit.

## 1. DECISION

Execution Control is first-class semantic subsystem and its future
Physical target is:

src/execution-control/

This directory does not exist yet.

Its absence today does not alter semantic boundary established by
ARCH-09E3.

Do NOT create directory in this work unit.

## 2. REPOSITORY PRECEDENT

Repository already uses top-level src directories for distinct
Architectural responsibilities, including:

src/product-operations/
src/governance/
src/resolution/
src/runtime/

Therefore Execution Control must not be hidden under src/lib/.

Execution Control must also not be nested under Runtime or Product
Operations.

## 3. PRODUCT OPERATIONS EXECUTION HANDOFF

Keep conceptually:

src/product-operations/exec-context/exec-context-builder.js

Under Product Operations.

Execution Context Builder defines WHAT execution receives.

It is the Product Operations -> Execution handoff projection.

Future implementation should remove executor/provider/model selection
Authority from projection where necessary.

Execution Control, not Execution Context Builder, decides HOW / WHETHER
Execution proceeds.

## 4. CREATOR / CRITIC ISOLATION TARGET

Current:

src/product-operations/exec-context/creator-critic-isolation.js

Future semantic physical target:

src/execution-control/context/creator-critic-isolation.js

Do not perform move in this work unit.

## 5. ROUTING TARGET

Current:

src/product-operations/exec-router/engine-resolver.js
src/product-operations/exec-router/anti-fallback.js

Future semantic physical target:

src/execution-control/routing/engine-resolver.js
src/execution-control/routing/anti-fallback.js

Do not perform move in this work unit.

Executor resolution must remain provider/model neutral at canonical
Architecture level.

Concrete executor names present are implementation evidence,
Not architectural truth.

## 6. AUTHORIZATION TARGET

Execution authorization and anti-self-approval responsibilities embedded inside FAST-1 / FAST-3 belong semantically to Execution Control.

Future physical family:

src/execution-control/authorization/

Candidate responsibilities:

- operation authorization
- anti-self-approval enforcement
- execution checkpoint enforcement

Do NOT prescribe final filenames as immutable canonical API.

Do NOT extract code in ARCH-09E4B.

## 7. FAST-1 — DO NOT MOVE WHOLE FILE

fast1-gate.js must NOT be moved wholesale into Execution Control.

It mixes:

- Studio strategic criteria
- Product Operations readiness semantics
- synthetic human-decision behavior
- Execution Control authorization

Future implementation must decompose responsibilities.

Strategic methodology remains Studio-owned.

Operational readiness remains Product Operations-owned.

Synthetic HumanDecision must not become canonical authority.

Authorization / anti-self-approval may be extracted into Execution Control.

## 8. FAST-3 — DO NOT MOVE WHOLE FILE

fast3-gate.js must NOT be moved wholesale into Execution Control.

It mixes:

- Studio creative critique/refinement criteria
- Studio visual inspection policy
- execution checkpoint enforcement
- Product Operations Review semantics
- Product Operations QA semantics
- anti-self-approval enforcement

Future implementation must decompose responsibilities.

Studio-owned methodology remains in Studio.

Review converges on existing Product Operations Review authority.

QA converges on existing Product Operations QA authority.

Execution enforcement responsibilities may be extracted into Execution
Control.

## 9. RUNTIME BOUNDARY

Execution Control remains physically and semantically separate from:

src/runtime/

Runtime owns actual execution/materialization state.

Execution Control owns no persistent Runtime state.

Direction:

Product Operations
 ->
Execution Handoff
 ->
Execution Control
 ->
Runtime

## 10. GOVERNANCE BOUNDARY

Execution Control may consume authoritative human / Governance decisions.

It must not create second Governance or HumanDecision authority.

No Governance implementation is moved into Execution Control.

## 11. STUDIO BOUNDARY

Studio already contains declarative standards / skills / methodologies
Covering strategic readiness, creative quality, Review criteria, QA
Criteria and human visual inspection.

Execution Control may enforce checkpoints derived from Studio policy.

It must not absorb Studio methodology.

## 12. TARGET PHYSICAL MAP

Document this future target conceptually:

src/
├── product-operations/
│ └── exec-context/
│ └── exec-context-builder.js
│
├── execution-control/
│ ├── context/
│ │ └── creator-critic-isolation.js
│ ├── routing/
│ │ ├── engine-resolver.js
│ │ └── anti-fallback.js
│ └── authorization/
│ └── future extracted enforcement responsibilities
│
└── runtime/
 └── existing runtime implementation

Map is target architecture, NOT instruction to create these
Paths in ARCH-09E4B.

## 13. CONSUMER / MIGRATION EVIDENCE

Current direct consumers of physical Execution Control candidates are
Tests, not external production modules.

Future implementation must update test imports atomically with physical
Moves.

Record observed integration-test inconsistency around
preventSilentHtmlFallback as migration debt, not as change to architectural decision.

## 14. ENTRYPOINT DECISION

Do NOT create index.js / barrel / package export in this phase.

Current repository has no established src subsystem barrel convention.

Public facade decisions remain deferred to ARCH-09G.

## 15. IMPLEMENTATION ORDER

If ARCH-09G authorizes implementation, safe conceptual order is:

1. Establish Execution Control physical root
2. Move pure Execution Control modules with tests
3. Preserve Execution Context Builder under Product Operations
4. Decompose FAST-1 responsibilities
5. Decompose FAST-3 responsibilities
6. Converge Review / QA on existing Product Operations authorities
7. Remove obsolete duplicate mechanisms only after regression proof

This is sequence guidance, not implementation authorization.

## 16. NON-GOALS

- no production file move
- no code refactor
- no test edit
- no src/execution-control directory creation
- no new persistence
- no ExecutionControlModel
- no new HumanDecision model
- no second Review
- no second QA
- no Runtime redesign
- no Studio redesign
- no executor registry implementation
- no index.js or public facade implementation

## 17. DEFERRED

ARCH-09F validates composition across:

Studio
+
Product Operations
+
Governance
+
Execution Handoff
+
Execution Control
+
Runtime

ARCH-09G makes implementation/build decision.

## FINAL CREATOR RESULT

READY_FOR_INDEPENDENT_REVIEW
