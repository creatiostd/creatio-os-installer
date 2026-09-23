# CREATIO-ARCH-10E — PHYSICAL SEPARATION DECISION V1

PHYSICAL_SEPARATION_V1

## ROLE

Freeze physical repository target required to implement already
Accepted Execution Control ↔ Runtime architecture.

This is architecture/documentation only. No production files moved,
no directories created, no tests modified, no facade implemented.

## AUTHORITATIVE INPUTS

- Docs/architecture/creatio-execution-control-boundary-v1.md
- Docs/architecture/creatio-execution-control-physical-separation-v1.md (ARCH-09E4B — prior separation decision)
- Docs/architecture/creatio-execution-composition-contract-v1.md
- Docs/architecture/creatio-product-operations-boundary-v1.md
- Docs/architecture/creatio-runtime-authority-dependency-map-v1.md
- Docs/architecture/creatio-runtime-boundary-contract-v1.md
- Docs/architecture/creatio-execution-control-runtime-interface-v1.md

Live repository layout and imports used only as physical evidence.
ARCH-10E does not redesign ARCH-10D.

## 1. FIRST-CLASS EXECUTION CONTROL ROOT

EXECUTION_CONTROL_PHYSICAL_ROOT

Execution Control is first-class subsystem at:

Src/execution-control/

It MUST NOT live under:

- Src/product-operations/
- Src/runtime/
- Src/lib/

Directory not created in ARCH-10E.

## 2. PRODUCT OPERATIONS EXECUTION CONTEXT

PO_EXEC_CONTEXT_STAYS_PO

Keep physically:

Src/product-operations/exec-context/exec-context-builder.js

Reason: BuildExecutionContext is the Product Operations → Execution Control
Projection. It defines WHAT execution receives. It MUST NOT select executor,
adapter, provider or Runtime behavior. Projection may be consumed by
Execution Control but remains Product Operations-owned.

## 3. CREATOR / CRITIC ISOLATION

CREATOR_CRITIC_ISOLATION_MOVES_TO_EC

Current:

Src/product-operations/exec-context/creator-critic-isolation.js

Target:

Src/execution-control/context/creator-critic-isolation.js

Reason: Creator/critic context isolation controls HOW execution roles
receive Information after the Product Operations execution-context
projection. It is execution control behavior, not Product Operations Work
authority. Resolves physical-placement ambiguity in ARCH-10D handoff
while preserving ARCH-10D logical interface and ARCH-09 semantic
classification. File NOT moved in ARCH-10E.

## 4. ROUTING

EC_ROUTING_PHYSICAL_TARGET

Current:

Src/product-operations/exec-router/engine-resolver.js
Src/product-operations/exec-router/anti-fallback.js

Target:

Src/execution-control/routing/engine-resolver.js
Src/execution-control/routing/anti-fallback.js

Execution Control owns routing and anti-fallback. Concrete current
executor names remain implementation evidence and MUST NOT become
permanent architecture enums merely because these files move.
Files NOT moved in ARCH-10E.

## 5. AUTHORIZATION EXTRACTION

FAST_GATES_DECOMPOSE_NOT_MOVE

Fast1-gate.js and fast3-gate.js MUST NOT move wholesale.

Target physical family:

Src/execution-control/authorization/

Freeze intended extracted responsibilities (responsibility mapping, not
implementation authorization):

- Src/execution-control/authorization/operation-authorization.js
  - operation authorization enforcement
  - consumes upstream readiness / decision evidence
  - does not own readiness
  - does not own Work
  - does not own human decisions

- Src/execution-control/authorization/self-approval.js
  - anti-self-approval enforcement
  - agent auto-approval prevention
  - quality self-approval prevention

Current candidate functions include enforceOperationAuthorization,
denyAgentAutoApproval, denyAgentQualitySelfApproval. Only pure enforcement
responsibilities extract; strategic/readiness methodology, Work state,
Review, QA and canonical human Decision authority MUST NOT migrate
into Execution Control.

## 6. FAST-1 REMAINDER

After eventual decomposition the following remain NOT Execution Control
Authority merely because they reside in fast1-gate.js:

- strategic readiness criteria
- Product Operations readiness
- requirement semantics
- canonical Review / decision records
- Studio methodology

Synthetic HumanDecision behavior MUST NOT become second canonical
decision Authority. Exact cleanup deferred to implementation/build
planning.

## 7. FAST-3 REMAINDER

FAST-3 MUST remain decomposable rather than moved wholesale.

NOT Execution Control ownership:

- visual critique methodology
- creative refinement methodology
- Review authority
- QA authority
- Studio quality criteria

Only explicit execution-control enforcement responsibilities may be
extracted.

## 8. RUNTIME EXECUTION FACADE

RUNTIME_EXECUTION_FACADE_REQUIRED

Target file (NOT implemented in ARCH-10E):

Src/runtime/execution-runtime.js

Specific Runtime boundary facade, NOT index.js/barrel. Intended
Execution Control → Runtime entry boundary for ADMITTED_EXECUTION_REQUEST_V1
and returns RUNTIME_EXECUTION_RESULT_V1.

Must eventually:

- structurally validate admitted request
- preserve execution_id correlation
- accept semantic build_ref
- consume explicit executor/adapter binding
- keep fs_key internal
- coordinate Runtime materialization/session behavior
- shape Runtime success/failure results
- never reauthorize business execution

Facade may internally call existing Runtime implementation (MaterializeResolution,
OpenSession, RecordFailure). Not implemented in ARCH-10E.

## 9. MATERIALIZER STATUS

MATERIALIZER_REMAINS_RUNTIME_INTERNAL_ENGINE

Keep:

src/runtime/materializer.js

Remains Runtime-owned. Current exported functions are existing W12
implementation surfaces, not permanent cross-subsystem contract.
Initial implementation MUST avoid unnecessary breakage of W12/regression
tests. Target architecture does not require deleting or renaming
materializer.js during first physical-separation change. Temporary
compatibility allowed (see §13).

## 10. RUNTIME BUILD REFERENCE BOUNDARY

RUNTIME_BUILD_REFERENCE_BOUNDARY_REQUIRED

Target file (NOT implemented in ARCH-10E):

Src/runtime/build-reference.js

Purpose: Provide Product Operations and other authorized read-only
consumers semantic build_ref lookup/reference boundary WITHOUT
exposing Runtime physical-key or path semantics.

May eventually answer:

- does semantic build_ref exist?
- what Runtime-owned provenance/reference corresponds to it?
- what opaque Runtime reference may safely cross?

MUST NOT:

- materialize
- create sessions
- authorize execution
- expose fs_key as cross-subsystem identity
- require callers to construct runtime/builds paths

Physical correction direction for existing Product Operations
build_ref/fs_key integration defect. Not implemented in ARCH-10E.

## 11. FS_KEY OWNERSHIP

FS_KEY_PHYSICALLY_RUNTIME_INTERNAL

RuntimeKeyFromBuildRef and all physical fs_key/path construction
remain inside Runtime implementation.

Execution Control MUST NOT derive fs_key.
Product Operations MUST NOT derive fs_key.
Adapters MUST NOT derive Runtime storage paths.

Current openSession optional fsKey argument is legacy physical
implementation, not target boundary API.

## 12. IMPORT DIRECTION

PHYSICAL_IMPORT_DIRECTION_RULES

Allowed:

- Product Operations → Execution Control
- Execution Control → Runtime execution facade
- Execution Control → adapter contracts/integration boundary when required by execution binding
- Runtime execution facade → Runtime internal implementation
- Runtime internal implementation → Core contracts; read-only Governance provenance where already required
- Product Operations → Runtime build-reference boundary (only for semantic/read-only Runtime provenance lookup)

Forbidden:

- Runtime → Execution Control routing/authorization modules
- Runtime → Product Operations authority modules
- Execution Control → Product Operations mutation authority
- Execution Control → Runtime materializer internals directly after facade exists
- Product Operations → Runtime execution facade
- Product Operations → Runtime materializer internals
- Adapter → Execution Control policy authority

## 13. COMPATIBILITY DECISION

NO_EC_PATH_SHIM_REQUIRED

Direct consumers of engine-resolver.js, anti-fallback.js,
creator-critic-isolation.js are tests, not production modules.
Future physical moves MUST update their tests/imports atomically.

DO NOT preserve duplicate compatibility modules under
Src/product-operations/exec-router/ or old creator-critic path solely
for those tests.

TEMP_RUNTIME_COMPATIBILITY_ALLOWED

Existing materializer.js direct exports may remain temporarily while
new Runtime facade is introduced and regression coverage is migrated.
Facade MUST NOT expose caller-controlled fs_key merely to preserve
old OpenSession signature. Legacy Runtime compatibility is temporary
implementation migration support, not architecture.

## 14. NO BARREL / PACKAGE EXPORT

NO_BARREL_OR_PACKAGE_EXPORT

Do NOT create:

- Src/execution-control/index.js
- Src/runtime/index.js
- Package exports for these subsystems

During first implementation. Repository evidence shows no established
subsystem barrel/package-export convention. Use explicit module imports.
Public package surface requires separate future decision.

## 15. TEST MIGRATION

ATOMIC_TEST_MIGRATION_REQUIRED

Future implementation must migrate tests atomically with physical moves.
Current mixed FAST-5B integration coverage must be decomposed by ownership:

Product Operations tests:
- buildExecutionContext projection
- control-plane stripping
- provenanceFrom behavior

Execution Control tests:
- creator/critic isolation
- engine/executor routing
- anti-fallback
- operation authorization
- self-approval prevention

Runtime tests:
- existing materializer behavior remains covered
- new execution-runtime facade receives dedicated contract tests
- new build-reference boundary receives semantic build_ref lookup tests
- tests must prove fs_key does not cross facade boundaries

Do NOT move tests in ARCH-10E. Existing Runtime W12/regression tests
remain valid evidence and should not be rewritten merely to rename
architecture.

## 16. TARGET PHYSICAL MAP

Freeze this target (NONE of these created in ARCH-10E):

Src/
├── product-operations/
│   ├── exec-context/
│   │   └── exec-context-builder.js
│   ├── fast1-gate.js
│   └── fast3-gate.js
│
├── execution-control/
│   ├── context/
│   │   └── creator-critic-isolation.js
│   ├── routing/
│   │   ├── engine-resolver.js
│   │   └── anti-fallback.js
│   └── authorization/
│       ├── operation-authorization.js
│       └── self-approval.js
│
└── runtime/
    ├── materializer.js
    ├── execution-runtime.js
    └── build-reference.js

This is target architecture only. ARCH-10E creates NONE of these new
production files/directories.

## 17. IMPLEMENTATION ORDER (PLANNING ONLY)

1. Establish src/execution-control/ physical root
2. Atomically move routing modules + their tests
3. Atomically move creator/critic isolation + its tests
4. Preserve exec-context-builder under Product Operations
5. Extract pure authorization/self-approval responsibilities from FAST gates
6. Introduce Runtime execution facade over existing materializer
7. Introduce Runtime semantic build-reference boundary
8. Migrate/add facade and lookup tests
9. Correct Product Operations build_ref/fs_key lookup through Runtime boundary
10. Remove OpenSquad implicit adapter inference after explicit binding is wired
11. Remove temporary legacy compatibility only after regression proof

Not implementation authorization.

## 18. NO-BUILD / NON-GOALS

No production move.
No source refactor.
No test modification.
No new persistence.
No executor registry.
No provider registry.
No Runtime redesign.
No Product Operations redesign.
No Studio redesign.
No Governance redesign.
No second Work/Review/QA/HumanDecision authority.
No OpenSquad repair.
No build_ref/fs_key repair.
No barrel.
No package export.

## 19. ARCH-10F HANDOFF

ARCH_10F_HANDOFF_READY

ARCH-10F must validate composition of frozen target across:

Product Operations → Execution Context → Execution Control →
AdmittedExecutionRequestV1 → Runtime execution facade →
Runtime materializer/session → RuntimeExecutionResultV1 →
downstream Product Operations provenance consumption.

ARCH-10F must specifically validate:

- no forbidden import-direction cycle
- no duplicate authority
- no fs_key crossing
- no implicit adapter selection
- no direct Product Operations Runtime execution admission
- creator/critic isolation placement is coherent
- retry/session identities remain distinct
- Runtime result is not Deliverable authority
- Runtime failure is not business decision
- semantic build-reference lookup does not become execution authority

## REQUIRED MARKERS PRESENT

- PHYSICAL_SEPARATION_V1
- EXECUTION_CONTROL_PHYSICAL_ROOT
- PO_EXEC_CONTEXT_STAYS_PO
- CREATOR_CRITIC_ISOLATION_MOVES_TO_EC
- EC_ROUTING_PHYSICAL_TARGET
- FAST_GATES_DECOMPOSE_NOT_MOVE
- RUNTIME_EXECUTION_FACADE_REQUIRED
- MATERIALIZER_REMAINS_RUNTIME_INTERNAL_ENGINE
- RUNTIME_BUILD_REFERENCE_BOUNDARY_REQUIRED
- FS_KEY_PHYSICALLY_RUNTIME_INTERNAL
- PHYSICAL_IMPORT_DIRECTION_RULES
- NO_EC_PATH_SHIM_REQUIRED
- TEMP_RUNTIME_COMPATIBILITY_ALLOWED
- NO_BARREL_OR_PACKAGE_EXPORT
- ATOMIC_TEST_MIGRATION_REQUIRED
- ARCH_10F_HANDOFF_READY

## FINAL CREATOR RESULT

READY_FOR_INDEPENDENT_REVIEW

Physical separation decision complete and consistent with ARCH-09
through ARCH-10D. No contradictions requiring human architecture
decision. No production files modified. No new directories created.
Document is architecture-only freeze of target physical layout,
responsibility split, import rules, compatibility posture, and
ARCH-10F validation criteria.

Co-Authored-By: Claude Code <noreply@anthropic.com>
