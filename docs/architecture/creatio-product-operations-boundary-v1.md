# CREATIO-ARCH-09C — PRODUCT OPERATIONS BOUNDARY CONTRACT V1

## 1. ARCHITECTURAL POSITION

Product Operations is client-scoped operational application /
Orchestration subsystem of Creatio OS.

It is NOT peer authority layer equivalent to:
- Platform Core
- Studio
- Vertical canonical source
- Client Context
- Governance
- Runtime

It coordinates these existing authorities without absorbing them.

## 2. PURPOSE

Product Operations coordinates concrete client work by:
- maintaining Work operational state
- composing Requirements
- evaluating Readiness
- discovering capabilities
- evaluating Vertical candidates
- creating Operational Bindings
- registering Deliverables
- registering Reviews
- registering QA assessments
- registering Operational Feedback
- deriving operational Learning
- preparing execution handoff/projection

## 3. INTERNAL CLASSIFICATION

### AUTHORITATIVE OPERATIONAL STATE:
- Work
- Deliverable
- Review
- QA
- Operational Feedback

### OPERATIONAL DERIVATION:
- Requirements
- Readiness
- Capability Model / Registry
- Vertical Candidate
- Learning

### BINDING / COORDINATION:
- Requirement Composition
- Operational Binding

### EXECUTION HANDOFF:
- Execution Context projection

## 4. STORAGE AUTHORITY

Preserve existing authority only:

### Work:
domain/works/<id>.json

### Deliverable:
records/deliverables/<id>.json

### Review:
records/reviews/<id>.json

### QA:
records/qa/<id>.json

### Operational Feedback:
records/operational-feedback/<id>.json

### Requirements:
No persistence authority

### Readiness:
No persistence authority

### Capability Model / Registry / Vertical Candidate / Operational Binding:
No persistence authority

### Learning:
Read-only derived state; no persistence authority

### Execution Context:
Projection only; no new authority

## 5. FOUNDATION / GOVERNANCE BOUNDARY

Product Operations may consume authoritative information from:
- canonical Client Context
- Evidence
- governed promotion history
- installed package state
- public Foundation / resolution surfaces

It must not:
- write canonical Client Context directly
- promote Context
- own Evidence
- own Governance decisions/approvals
- create second truth store

## 6. STUDIO / VERTICAL BOUNDARY

Studio owns reusable methodology, skills, agents and knowledge.

Verticals own specialized capability realization and domain workflow
Surfaces.

Product Operations discovers/composes/binds those capabilities for Work.

It must not duplicate or redefine Studio/Vertical canonical source.

## 7. CLIENT WORKSPACE BOUNDARY

All Product Operations state is scoped by instanceRoot.

No global Work registry.
No global Deliverable registry.
No cross-client operational state.

Project/Campaign references remain declarative as established by ARCH-08.

## 8. RUNTIME BOUNDARY

Product Operations prepares operational intent and execution handoff.

Runtime owns execution/materialization state.

Product Operations must not become Runtime authority.

Runtime references such as build_ref may be consumed/referenced where existing contracts already permit them, without transferring Runtime
Authority into Product Operations.

## 9. EXECUTION CONTROL DISTINCTION

Current physical src/product-operations/ directory also contains
Later execution-control components, including where present:
- creator/critic isolation
- engine routing
- anti-fallback
- FAST gates

Their current physical location must NOT be interpreted as Product
Operations semantic authority.

Do NOT move them in this work unit.
Their physical/architectural separation is deferred to ARCH-09E.

Execution Context projection is the Product Operations -> execution
Handoff boundary; it is not canonical Work or Runtime truth.

## 10. DEPENDENCY DIRECTION

Document intended conceptual direction:

```
Platform/Foundation authorities
 +
Studio / Verticals
 +
Client Workspace
 ↓
Product Operations
 ↓
Execution Handoff
 ↓
Runtime
```

Product Operations may consume public/authorized surfaces but must not
Depend on platform-core/internal canonical implementation details or
Client-specific/vertical-specific service logic.

## 11. ANTI-CENTRALITY

Product Operations must remain generic.

It must not encode Creatio service catalog semantics such as Branding,
Naming, Social Media, Website, Monthly Content Planning, or any one
Vertical into its generic models.

Vertical/domain specificity belongs outside Product Operations.

## 12. NON-GOALS

Explicitly include:
- no Product Operations global authority
- no Client Context ownership
- no Evidence ownership
- no Governance ownership
- no Runtime ownership
- no Studio methodology ownership
- no Vertical canonical ownership
- no ProjectModel
- no CampaignModel
- no provider/model authority
- no automatic execution trigger
- no automatic canonical Context promotion
- no new storage roots
- no file moves/refactor in ARCH-09C

## 13. CANONICAL DIAGRAM

```mermaid
graph TD
    A[Platform/Foundation] --> B[Product Operations]
    C[Studio] --> B
    D[Verticals] --> B
    E[Client Workspace] --> B
    
    B --> F[Execution Handoff]
    F --> G[Runtime]
```

## 14. AUTHORITY MATRIX

| Component | Class | Consumes / References | Writes | Persistence Authority? | Semantic Owner |
|-----------|-------|-----------------------|--------|----------------------|----------------|
| **Work** | BOUNDED OPERATIONAL STATE | Own operational state and caller-supplied declarative References (including Project/Campaign references where present); does NOT consume canonical Client Context or Evidence | domain/works/<id>.json | Yes — bounded, client-scoped (instanceRoot) | Product Operations |
| **Deliverable** | BOUNDED OPERATIONAL STATE | Work | records/deliverables/<id>.json | Yes — bounded, client-scoped (instanceRoot) | Product Operations |
| **Review** | BOUNDED OPERATIONAL STATE | Work, Deliverable | records/reviews/<id>.json | Yes — bounded, client-scoped (instanceRoot) | Product Operations |
| **QA** | BOUNDED OPERATIONAL STATE | Work, Deliverable | records/qa/<id>.json | Yes — bounded, client-scoped (instanceRoot) | Product Operations |
| **Operational Feedback** | BOUNDED OPERATIONAL STATE | Work, Deliverable, Review, QA | records/operational-feedback/<id>.json | Yes — bounded, client-scoped (instanceRoot) | Product Operations |
| **Requirements** | DERIVATION / COORDINATION | Client Context | None | No | Product Operations (computation) |
| **Readiness** | DERIVATION / COORDINATION | Evidence, Promotion History | None | No | Product Operations (computation) |
| **Capability Model / Registry** | DERIVATION / COORDINATION | Studio | None | No | Product Operations (computation) |
| **Vertical Candidate** | DERIVATION / COORDINATION | Verticals, Capability Registry | None | No | Product Operations (computation) |
| **Requirement Composition** | DERIVATION / COORDINATION | Requirements, Studio | None | No | Product Operations (coordination) |
| **Operational Binding** | DERIVATION / COORDINATION | Capability Registry, Verticals | None | No | Product Operations (coordination) |
| **Learning** | DERIVATION / COORDINATION | All above | None | No | Product Operations (derivation) |
| **Execution Context** | EXECUTION HANDOFF PROJECTION | All above | Projection only | No | Product Operations (execution handoff); Runtime authority for runtime builds, sessions, Materialization |

**Semantic Owner column**: names the entity that owns the component semantically — always Product Operations for these components (either as bounded authority or as derivation/coordination/handoff). External authoritative sources (Foundation, Governance, Evidence, Studio, Vertical, Runtime) belong under "Consumes / References" when a component reads them; they are NOT listed as Semantic Owners merely because a Product Operations component reads their sources.

## Compliance Notes

- All storage paths use existing authority locations only (lowercase paths: domain/works, records/deliverables, records/reviews, records/qa, records/operational-feedback)
- No new storage roots introduced
- No refactoring or file moves in this phase (ARCH-09C)
- Product Operations is not global, canonical, Foundation, Governance, Studio, Vertical or Runtime authority. It owns only its explicitly bounded client-scoped operational State and record surfaces, while its remaining components are Derivations, coordination or execution handoff projections.
- Execution Control ≠ Product Operations authority: creator/critic isolation, engine routing, anti-fallback, and FAST gates are physically co-located under src/product-operations/ but do not imply semantic Product Operations ownership; physical separation/relocation is explicitly deferred to ARCH-09E
- All entity classifications and storage authorities are preserved from existing PO1–PO8 implementations