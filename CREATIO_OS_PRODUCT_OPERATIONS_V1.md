# Creatio OS — Product Operations V1

> Architecture contract for **Phase 2 / PO0**. Defines the operational
> model that sits **above** the closed Foundation V1 and answers the
> question "how does real work move through Creatio OS?" — without
> introducing production code.
>
> This is a **contract**, not an implementation. It defines the operational
> concepts, the authority chain, the dependency direction, and the
> Foundation invariants that any post-PO0 implementation must preserve.
> The companion validation evidence lives in
> [CREATIO_OS_PO0_PRODUCT_OPERATIONS_REPORT.md](CREATIO_OS_PO0_PRODUCT_OPERATIONS_REPORT.md).
>
> Parent: Foundation V1 — [CREATIO_OS_FOUNDATION_V1.md](CREATIO_OS_FOUNDATION_V1.md).

## 1. Purpose

Foundation V1 closed at W18. It answered **what can be trusted**: identity
primitives, evidence discipline, governance state machine, generic
resolution, derived materialization, managed install and upgrade, the
client instance surface, and the public contract layer that Verticals and
clients consume.

**Product Operations V1** sits above Foundation V1 and answers the
operational question:

> How does real work move through Creatio OS — for a Client, toward a
> Need / Objective, requiring Capabilities, possibly assisted by a
> Vertical, producing Deliverables, gated by Readiness, evaluated by
> Review/QA, and feeding Learning — without leaking operational
> coordination into the Foundation and without forcing every Work to
> look the same?

PO0 is **architecture-definition** only. It does not create Work
persistence, Runtime behavior, or any new Vertical. It is the floor for
PO1+, not the ceiling.

## 2. Relationship to Foundation V1

Product Operations is a **consumer** of Foundation V1. The dependency
direction is one-way and strictly enforced:

```
Product Operations
  → Foundation public contracts (platform-core/public/)
  → Foundation Studio layer (W6) — already shipped as a model
  → Foundation installed Verticals (W13) and installed Adapters (W8)
  → Foundation Client instance surface (W3) — including managed,
    records, intake, derived, runtime roots and 8 domain subroots
```

Product Operations **does not**:

- mutate `runtime/` authority (Foundation §9);
- bypass Governance for what should be canonical Client truth
  (Foundation §7);
- import from `platform-core/internal/` (Foundation §11, W6 lock);
- directly mutate `managed/<packageId>/` (Foundation §10);
- modify the OpenSquad vendor core (Foundation §15);
- introduce a parallel deliverable / lifecycle / authority model
  when Foundation already provides one.

Where Foundation V1 already provides a typed concept
(`Output Deliverable`, `LIFECYCLE_STATES`, the `capabilities` field in
the vertical manifest, the `resolver` interface, etc.), PO0 **reuses
it** — it does not redefine it.

## 3. Product Operations scope

**In scope for PO0**:

- the operational taxonomy (Client, Need, Work, Capability, Vertical,
  Requirement, Readiness, Deliverable, Review, QA, Learning, etc.);
- the relationship between these concepts and Foundation V1 concepts;
- the authority matrix (Foundation vocabulary only);
- the dependency direction (single direction: PO → Foundation);
- the Foundation invariants PO must preserve;
- process-phase semantics (DISCOVER → AUDIT → PROPOSE → DECIDE →
  MATERIALIZE → REVIEW → LEARN) and their relationship to Foundation
  lifecycles.

**Out of scope for PO0** (deferred to PO1+ — see §31):

- any persistence schema for Work, Need, Requirement, Readiness result;
- any CLI surface, UI, dashboard, connector, or telemetry implementation;
- any automatic Vertical recommendation algorithm;
- any Campaign/Project/Channel persistence change;
- any implementation of a Studio interface contract
  (`platform-core/public/interfaces/studio.js` is deferred);
- any Learning persistence;
- any telemetry / observability schema.

## 4. Core operational model — one sentence

> A **Work** is a Product-side coordination unit of intent and
> execution that, on behalf of a **Client** and toward a **Need /
> Objective**, **requires** zero or more **Requirements**, **consumes**
> zero or more **Capabilities**, **optionally** uses one or more
> installed **Verticals**, **produces** zero or more **Deliverables**,
> is gated by **Readiness**, may invoke **Review / QA**, and feeds
> **Learning** candidates — without ever claiming authority over the
> Foundation.

The rest of this document defines each term in that sentence and the
relations between them.

## 5. Process phases (Foundation-provided, not invented)

Foundation V1 does not define a single "product lifecycle". The
process phases used by Product Operations are **operational
perspectives**, not state machines, and they coexist with — never
replace — the Foundation lifecycles:

| Phase         | Operational meaning                                       | Foundation counterpart                |
| ------------- | --------------------------------------------------------- | ------------------------------------- |
| DISCOVER      | Identify the Need / Objective / Context for a Work       | Intake (W9) + canonical-context read  |
| AUDIT         | Establish what is known, missing, or contradicting        | Evidence (W9) + Governance state (W10)|
| PROPOSE       | Generate candidate Work content / direction               | Context-Candidate (W10)              |
| DECIDE        | Commit a Work direction; route to human or policy check   | Decision / Approval (W10)             |
| MATERIALIZE   | Resolve capabilities/verticals/context, produce builds    | Resolver (W11) + Materializer (W12)   |
| REVIEW        | Evaluate a Deliverable against a set of criteria          | Review (PO0 — see §23)                |
| LEARN         | Capture what happened, what was decided, what was revised | Learning (PO0 — see §29)              |

These phases are **not** a single sequential lifecycle. A Work may
spend zero time in some phases and many cycles in others. A
recurring Work may re-enter PROPOSE many times. A Diagnostic Work
may end at AUDIT. A Creative Project may spend more time in REVIEW
than in MATERIALIZE. The phases are **available conceptual
sequence**, not a workflow template.

They explicitly do **not** map to:

- the artifact lifecycle (Foundation §16: closed
  `{draft, proposed, approved, archived}`) — process phases are
  **perspective**, lifecycle states are **persisted state**;
- the Runtime lifecycle (Foundation §9: derived, non-authoritative,
  ephemeral);
- the Managed Package lifecycle (Foundation §10.1: install / upgrade /
  integrity-drift);
- the Governance flow (Foundation §7: Candidate → Decision → Approval
  → Promotion — Foundation-owned, not a Product-Operations invention).

## 6. Operational taxonomy

For each concept: **semantic meaning**, **Foundation ownership**,
**PO0 introduction (if any)**, **persistence status**,
**authority**, **relations**, **what it is NOT**.

### 6.1 Client

- **Semantic meaning**: the entity (brand, organization, project) for
  whom work is being done. Owns its identity, brand, audience,
  strategy, and durable content.
- **Foundation ownership**: yes — `client-identity.json` (Foundation
  §6, W3) carries the deterministic client identity and is the
  authority on "this is a Client instance".
- **PO0 introduction**: none. PO0 reuses the Foundation concept.
- **Persistence**: client-identity is persisted; the broader Client
  concept is not a single persisted record.
- **Authority**: `CLIENT_OWNED` for the client's own content.
- **What it is NOT**: not a Project, not a Campaign, not a Work.

### 6.2 Context

- **Semantic meaning**: any authoritative Client-facing knowledge
  consumed by Foundation. The Foundation distinguishes:
  - **Canonical Context** (governed, promoted): `domain/canonical-context/**`
    in the W10-approved state (Foundation §7);
  - **In-Flight Context** (candidate/decision/approval): under
    `records/context/candidates/`, `records/decisions/`,
    `records/approvals/` (W3 / W10);
  - **Source Material** (raw): under `domain/source-material/`,
    `intake/sources/` (W9).
- **Foundation ownership**: yes — Foundation §7 closes the
  governance state machine and binds the file paths.
- **PO0 introduction**: none. PO0 references Context as a noun only.
- **What it is NOT**: not Evidence (Evidence supports Context but is
  not itself Context), not a generic workspace variable, not a Work
  parameter.

### 6.3 Need

- **Semantic meaning**: an observed or asserted gap, friction, or
  opportunity expressed in client-facing terms. A Need is **not yet
  solved**; it is the *why* of any Work that may follow.
- **Foundation ownership**: no Foundation contract names `need` as a
  typed term. **PO0 introduces the concept** but does not persist it.
- **Persistence**: not persisted in PO0. A future Wave may introduce
  a `needs/` record family under `records/`; PO0 deliberately defers.
- **Authority**: `STUDIO_MANAGED` (the Studio recognizes, names, and
  tracks Needs). The Client may surface a Need, but the Studio
  decides whether and how to act on it.
- **Relations**: a Need gives rise to zero, one, or many Objectives;
  a Work must be traceable back to at least one Need (in PO0 this
  traceability is conceptual, not enforced).
- **What it is NOT**: not a Problem Statement (more narrow, often a
  Work input), not a Brief (an artifact), not an Objective (the
  resolved direction), not Context (Needs are inputs, not governed
  Client truth).

### 6.4 Objective

- **Semantic meaning**: a measurable or testable direction set
  against a Need. A Work has an Objective; the Client's overall
  strategy may also express Objectives in canonical-context.
- **Foundation ownership**: there is no typed `objective` Foundation
  contract. The `strategy/objectives.md` file under
  `domain/canonical-context/strategy/` is **content**, not a typed
  Foundation concept. **PO0 introduces the term** without claiming
  the existing content.
- **Persistence**: not persisted in PO0. A Work's Objective is a
  conceptual label until PO1+ decides where it lives.
- **Authority**: Work-level Objective is `STUDIO_MANAGED`; canonical
  Client strategy Objectives are `CLIENT_OWNED` and promoted via
  Governance.
- **Critical rule**: **a Work Objective must not silently overwrite
  the Client's canonical strategic Objectives.** If a Work's
  direction appears to contradict a promoted canonical Objective,
  the canonical Objective is the authority and the Work's direction
  must escalate for human decision (Foundation §25).
- **What it is NOT**: not a Brief, not a Goal (broader and more
  aspirational), not a Campaign KPI (which is a measurement, not a
  direction).

### 6.5 Work

See §7. **This is the core Product Operations concept.**

### 6.6 Capability

See §12. **Studio-level reusable competence** distinct from
Foundation's per-vertical `capabilities` field.

### 6.7 Vertical

See §13. **Packaged, versioned, installable operational product
capability for a repeatable class of Work** — reusing Foundation §12
verbatim.

### 6.8 Workflow

- **Semantic meaning**: a defined sequence of steps an Agent follows
  to produce a result. Foundation locks: **Workflow = SEQUENCE**,
  **Agent = WHO**, **Skill = HOW**, **Tool = WITH WHAT**, **Context
  = FOR WHOM / SITUATION** (Foundation §13 directive mapping).
- **Foundation ownership**: yes — Foundation §12 and W6 lock the
  vertical-side workflow declaration. PO0 does not redefine this.
- **Authority**: `VERTICAL_MANAGED` (declared by the Vertical
  package) for vertical workflows; `STUDIO_MANAGED` for ad-hoc Studio
  workflows.
- **What it is NOT**: not a state machine (the state machine is its
  own concept — Foundation §6 / W6); not a Capability (a Capability
  may use one or more Workflows); not a Work (a Work may invoke
  Workflows but is not a Workflow).

### 6.9 Agent

- **Semantic meaning**: the actor that performs a step.
  Foundation-locked: **Agent = WHO**.
- **Foundation ownership**: yes (W6 binding model). An Agent is
  declared in the Studio (and bound to a Vertical capability via
  `verticals/<id>/bindings/<agent>.binding.yaml`).
- **Authority**: `STUDIO_MANAGED` for the Agent definition;
  `VERTICAL_MANAGED` for the per-vertical binding.
- **What it is NOT**: not a Skill, not a Tool, not a Human
  (a Human is a special case of an Agent under the Studio
  definition, not a separate concept).

### 6.10 Skill

- **Semantic meaning**: the method an Agent uses.
  Foundation-locked: **Skill = HOW**.
- **Foundation ownership**: yes (W6 — skills live in
  `studio/skills/<id>/SKILL.md`).
- **Authority**: `STUDIO_MANAGED`.
- **What it is NOT**: not a Capability (see §13), not a Tool, not a
  Workflow.

### 6.11 Tool

- **Semantic meaning**: the means an Agent / Skill uses.
  Foundation-locked: **Tool = WITH WHAT**.
- **Foundation ownership**: yes.
- **Authority**: `STUDIO_MANAGED` for Tool declarations; `EXTERNAL`
  for the underlying implementation (e.g. OpenSquad, a local FS
  adapter, a connector — Foundation §15).
- **What it is NOT**: not a Skill, not a Workflow step, not an
  Agent.

### 6.12 Project

- **Semantic meaning**: a durable Client-facing grouping or
  engagement structure that organizes one or more Works over time.
  Lives in the client workspace's `domain/projects/` (W3 — empty
  mkdir-only root).
- **Foundation ownership**: only the directory exists. The
  Project **concept** is not a typed Foundation contract.
- **PO0 introduction**: PO0 names the concept and distinguishes it
  from Work. Persistence shape is deferred.
- **Authority**: `CLIENT_OWNED` (the Client owns their engagement
  structure); the Studio may propose Project boundaries but does
  not own them.
- **Relations** (conceptual, not enforced in PO0):
  - one Project may contain **zero, one, or many** Works;
  - one Work may **exist without** a Project (a Work is a
    coordination unit, not a Client commitment);
  - one recurring operational Work may belong to a long-running
    Project (e.g. Monthly Content Planning belongs to a long-running
    retainer Project for the Client);
  - one Campaign may reference **multiple Works** (a Campaign is a
    Client-facing outcome, not a Work).
- **What it is NOT**: not a Work, not a Campaign, not a Deliverable,
  not a Vertical.

### 6.13 Campaign

- **Semantic meaning**: a Client-facing initiative with its own
  outcome, audience, and channel footprint. Lives in the client
  workspace's `domain/campaigns/` (W3 — empty mkdir-only root).
- **Foundation ownership**: only the directory exists. The Campaign
  concept is not a typed Foundation contract.
- **PO0 introduction**: PO0 names the concept and defines its
  relationship to Work, Project, Vertical, and Channel.
- **Authority**: `CLIENT_OWNED` for the Client's Campaign definition;
  `STUDIO_MANAGED` for the Studio's proposed structure.
- **Relations** (conceptual):
  - a Campaign **may reference multiple Works** (a Campaign is
    a Client-facing outcome; Works are the operational units that
    contribute to it);
  - a Campaign **may produce multiple Deliverables**;
  - a Campaign **may span multiple Channels**;
  - a Campaign **may consume Capabilities** directly (without a
    Vertical) when no Vertical applies.
- **What it is NOT**: not a Work (Campaign is Client-facing outcome;
  Work is Product-side coordination); not a Project (Projects are
  durable; Campaigns are outcome-shaped); not a Vertical; not a
  Channel.

### 6.14 Channel

- **Semantic meaning**: an adaptation/destination context (Instagram
  Feed, an email newsletter, a website, a printed brochure).
- **Foundation ownership**: partial — Foundation §27 and the W6
  vertical model insist that **Channels are NOT content origin**;
  Channels are **adaptation targets**. The vertical's
  `registries/channels.yaml` is the vendor-agnostic channel
  reference; channel translation to vendor best-practice is the
  adapter's job.
- **PO0 introduction**: none for the concept itself. PO0 reinforces
  the architectural principle (§27).
- **Authority**: `CORE` for the logical channel registry;
  `STUDIO_MANAGED` for any client-instance channel map; `EXTERNAL`
  for vendor-specific best-practice identifiers (OpenSquad).
- **What it is NOT**: not a content origin, not a Workflow, not a
  Strategy, not a Capability.

### 6.15 Deliverable

See §20. **Reuses Foundation's `Output Deliverable` contract.**

### 6.16 Review

See §23. **Horizontal Product Operations capability.**

### 6.17 QA

See §24. **Horizontal Product Operations capability** (contract /
rule validation).

### 6.18 Learning

See §29. **Promotion-gated candidate**, never canonical truth.

### 6.19 Runtime Build

- **Semantic meaning**: a content-addressed artifact set produced by
  the Materializer (Foundation §9). Identified by `build_ref`.
- **Foundation ownership**: yes — closed by Foundation §5 and §9.
- **Authority**: `RUNTIME` (Foundation §9). A Runtime Build is
  derived, not authoritative.
- **What it is NOT**: not a Deliverable, not a Work, not a Project,
  not a Campaign.

### 6.20 Runtime Session

- **Semantic meaning**: an ephemeral execution session that
  performs resolution / materialization / vertical execution.
  Identified by an ephemeral UUID v4 (Foundation §6).
- **Foundation ownership**: yes.
- **Authority**: `RUNTIME` (ephemeral; Foundation §9).
- **What it is NOT**: not a Work, not a Capability, not a
  Deliverable. **A Runtime Session must NOT become Work authority
  (§10).**

### 6.21 Managed Package

- **Semantic meaning**: an installed Vertical, addressed by its
  `packageId` and `packageVersion`, with a content-identity
  (sha256) and an install record.
- **Foundation ownership**: yes — closed by Foundation §10.1 and
  §10.2 (W13 / W17).
- **Authority**: `PLATFORM_MANAGED` (install / upgrade) and
  `VERTICAL_MANAGED` (the package itself).
- **What it is NOT**: not a Capability, not a Work, not a
  Deliverable, not mutable by Product Operations directly.

## 7. Work — the core Product Operations concept

### 7.1 Definition (chosen term)

**Work** is the chosen Product Operations term for the operational
unit of intent and execution. It is product-side coordination, not a
client commitment.

> A **Work** is a unit of Product-side coordination that, for a
> given Client and toward a given Need / Objective, requires
> zero or more Requirements, consumes zero or more Capabilities,
> may invoke one or more installed Verticals, produces zero or
> more Deliverables, is gated by Readiness, and is recorded for
> Learning.

### 7.2 Why "Work" (term evaluation)

The directive allows a better term. Evaluation against
**Brand Diagnosis, Naming, Campaign, Website, Monthly Planning,
Presentation** plus the Foundation client surface:

| Candidate term | Rejected because                                                              |
| -------------- | ----------------------------------------------------------------------------- |
| Job            | overloaded with job-runner and queue semantics                               |
| Engagement     | implies Client contract; a Work is internal coordination                     |
| Task           | too granular; confuses with micro-steps in a Workflow                        |
| Run            | overloaded with Runtime Session / execution semantics                        |
| Initiative     | client-facing; Work is product-side                                           |
| **Project**    | already in `domain/projects/` and means a durable engagement grouping         |
| **Work**       | generic; matches the Foundation English ("work", "working path", "a work")    |

**Work** is chosen. The vertical already uses `working_path`,
`_working/{run_id}/` — Foundation does not pre-empt the term, and
"work" is more generic than "Project".

### 7.3 What Work owns

- the **coordination envelope**: who is doing it, when, for which
  Client, toward which Need/Objective;
- a **set of Requirements** (§17);
- a **set of Capability intentions** (which Capabilities the Work
  intends to consume — not which it has resolved);
- a **set of Deliverables** it intends to produce (zero or more);
- a **Learning record** of decisions, revisions, and outcomes;
- a **Readiness result** at the moment of work.

### 7.4 What Work references (does not own)

- the Client (`client-identity.json`) — Foundation-owned;
- the canonical Context it reads — Foundation-owned;
- the installed Verticals it may use — Foundation-owned;
- the Runtime Builds / Sessions that execute it — Foundation-owned.

### 7.5 What Work may coordinate (does not authoritatively mutate)

- a Work may **propose** a Context-Candidate (W10) but the
  Governance state machine decides whether it becomes canonical;
- a Work may **invoke** a Vertical execution path, but the
  Vertical's workflow + state machine + binding is the authority;
- a Work may **issue** a Review or QA request, but the Review
  result is its own typed output;
- a Work may **record** a Learning candidate, but a Learning
  candidate is never canonical until it passes Governance.

### 7.6 What Work must NOT become

- not a Client Context authority (Foundation §7);
- not an Evidence authority (Foundation §13);
- not a Governance authority (Foundation §7);
- not a Vertical identity (Foundation §12);
- not a Runtime identity (Foundation §9);
- not automatically a Project, Campaign, or Deliverable.

## 8. Work vs Project

| Aspect       | Work                                                   | Project                                              |
| ------------ | ------------------------------------------------------ | ---------------------------------------------------- |
| Granularity  | operational unit of intent + execution                 | durable Client-facing engagement grouping            |
| Ownership    | `STUDIO_MANAGED`                                       | `CLIENT_OWNED`                                       |
| Time-shape   | bounded; starts, runs, ends (or is abandoned)          | long-lived; may outlive many Works                   |
| Anchor       | a Need / Objective                                     | a Client engagement / business commitment            |
| Output       | zero or more Deliverables                              | the cumulative state of its Works + their outputs    |
| Persistence  | not persisted in PO0                                   | the `domain/projects/` dir exists; the schema is not |

**Answers to the directive's questions**:

- **Can one Project contain multiple Works?** Yes — the recurring
  Monthly Planning Work is a natural fit for a long-running
  retainer Project.
- **Can one Work exist without a Project?** Yes — a small ad-hoc
  Diagnostic may exist without a formal Project.
- **Can one recurring operational Work belong to a long-running
  Project?** Yes — this is the canonical use case for the
  recurring vertical pattern.
- **Can a Campaign reference multiple Works?** Yes — see §6.13.

These relations are **conceptual in PO0** and not enforced by any
persistence schema.

## 9. Work vs Runtime

| Aspect      | Work                                              | Runtime Session / Build                            |
| ----------- | ------------------------------------------------- | -------------------------------------------------- |
| Layer       | Product Operations                                | Foundation (Runtime)                               |
| Lifetime    | bounded by intent + execution                     | ephemeral; materialized trees are wipe-able        |
| Authority   | `STUDIO_MANAGED` (coordination)                   | `RUNTIME` (derived; Foundation §9)                 |
| Identity    | (deferred in PO0)                                 | `ephemeralId` (UUID v4) for session; `build_ref` (sha256) for build |
| Output      | Deliverables (per §20)                            | materialized tree + build record                  |

**One Work may produce zero, one, or many Runtime builds / sessions.**
A Runtime Session **must not** become Work authority (Foundation §9).
A Work **must not** be reconstructed from Runtime state alone —
the Work concept lives in the Product Operations layer, not in
Runtime.

## 10. Need vs Objective

| Aspect      | Need                                          | Objective                                          |
| ----------- | --------------------------------------------- | -------------------------------------------------- |
| Form        | gap / friction / opportunity (a *why*)        | direction (a *what*)                               |
| Anchor      | the Client's situation                        | the Work's resolved direction                      |
| Authority   | `STUDIO_MANAGED` (the Studio names Needs)     | Work-level: `STUDIO_MANAGED`; canonical: `CLIENT_OWNED` |
| Lifecycle   | may not be solved; may persist                | may be replaced by a new Objective                 |
| Example     | "brand is perceived as a commodity"           | "increase premium positioning clarity"             |
| Example Work| "Brand positioning review"                    | the same — the Work has an Objective *toward* the Need |

**Critical rule**: a Work's Objective **does not silently overwrite**
canonical strategic Objectives. If a Work Objective conflicts with a
promoted canonical Objective, the canonical Objective is the
authority and the Work must escalate for human decision (Foundation
§25).

## 11. Process-phase semantics (PO usage of Foundation phases)

PO0 keeps the Foundation phase set: **DISCOVER, AUDIT, PROPOSE,
DECIDE, MATERIALIZE, REVIEW, LEARN**.

A Work's path through these phases is **not** a state machine. A
Work may:

- spend zero time in DISCOVER if the Need is already explicit;
- loop many times through PROPOSE → DECIDE for a Creative Project;
- spend much more time in REVIEW than in MATERIALIZE for a
  Diagnostic;
- never reach LEARN if abandoned.

The phases are **available conceptual sequence** (per the
directive). They are **not**:

- a single lifecycle (§34);
- the artifact lifecycle (Foundation §16: closed
  `{draft, proposed, approved, archived}`);
- the Governance flow (Foundation §7);
- the Runtime lifecycle (Foundation §9);
- the Managed Package lifecycle (Foundation §10).

## 12. Capability model

### 12.1 Definition

**Capability** is a Studio-level reusable competence — a named
operational competence the Studio can deliver, regardless of which
Vertical (if any) realizes it.

Examples (illustrative, not exhaustive, not normative):

- research
- brand-strategy
- marketing-strategy
- communication-strategy
- naming
- copywriting
- creative-direction
- art-direction
- review
- qa

A Capability is **named at the Studio layer** and may be realized by
zero, one, or many Verticals.

### 12.2 Capability ownership and identity

- **Owner**: `STUDIO_MANAGED` (the Studio names the Capability; the
  Studio's registry — not yet a typed contract — lists them).
- **Identifier**: opaque string, drawn from the Studio's
  Capability registry. **No Foundation-level id namespace.**
- **Realization**: a Vertical may declare it realizes a Capability
  via its `capabilities: [...]` field
  (`platform-core/public/contracts/vertical-manifest.contract.js`).
  This field is the **per-vertical mapping** to Studio Capabilities,
  not the Capability definition itself.

### 12.3 Capability vs Skill (Foundation-locked)

| Aspect | Capability                          | Skill                                    |
| ------ | ----------------------------------- | ---------------------------------------- |
| Layer  | Studio (Product Operations)         | Studio (W6 — `studio/skills/<id>/SKILL.md`) |
| "What" | a competence name                   | a method body an Agent uses              |
| Locus  | Studio-level registry               | `studio/skills/<id>/SKILL.md`            |
| Example| `creative-direction` (a Capability) | `creative-direction-analysis` (a Skill)  |
| Example| `creative-direction` (a Capability) | `visual-territory-development` (a Skill) |
| Example| `creative-direction` (a Capability) | `reference-synthesis` (a Skill)          |

**Skills implement Capabilities. A Capability is named at the Studio
layer; one or more Skills realize it.**

This distinction is consistent with Foundation's
`agent/skill/tool/workflow/context` mapping (Foundation §13 directive
mapping) — it adds a Studio-level **competence** concept above
the Skill layer, without redefining the Foundation terms.

### 12.4 Capability vs Vertical

| Aspect | Capability                                | Vertical                                            |
| ------ | ----------------------------------------- | --------------------------------------------------- |
| Layer  | Studio                                    | Vertical (Foundation §12)                           |
| Locus  | Studio registry                           | `verticals/<id>/` (Foundation §12)                  |
| Lifecycle | Studio-managed; can pre-date a Vertical  | managed install / upgrade (Foundation §10)          |
| Versioned | not versioned at the Foundation layer   | `vertical_version` + install record (W13)           |
| Realized by | one or more Verticals, or by direct Studio work | — (a Vertical is a real thing)            |
| Required per Work | no                                 | not required (a Work may run without a Vertical)    |

**A Capability is not a Vertical. A Work does not need a Vertical
to fulfill a Capability.** Verticals are one realization path for
Capabilities; direct Studio work is another.

### 12.5 PO0 does NOT create a Capability registry in PO0

A Capability registry is a Studio concern and is **deferred to
PO1+**. PO0 names the concept and the boundary; PO1 may decide the
registry shape.

## 13. Vertical model

### 13.1 Definition (Foundation-reused)

A **Vertical** is "a packaged, versioned, installable operational
product capability for a repeatable class of Work" (Foundation §12,
reused verbatim).

### 13.2 When something SHOULD become a Vertical (decision criteria)

A capability-as-Vertical is justified when **all** of the following
hold (suggested criteria, not normative yet):

1. the process **repeats** across Clients or across periods;
2. the **requirements** can be declared up-front
   (Reads / Reads-Complementary / Instance-Parameters);
3. the **workflow** can be packaged as a sequence of Agent steps;
4. the **outputs** can be contracted (e.g. `content-piece.contract`);
5. the **QA** expectations can be declared (e.g. `required_standards`);
6. the **dependencies** can be declared (compat, schema_refs);
7. the package can be **versioned** and **installed / upgraded**
   cleanly (Foundation §10);
8. the operational behavior benefits from the **install / upgrade
   lifecycle** (not from a one-off config).

If any of (1)–(8) is missing, the capability is **not yet a
Vertical** — it may still be a Studio Capability, a Workflow, or a
contract deliverable, without a Vertical wrapper.

### 13.3 Vertical boundaries

- Vertical is **not** a Service category only.
- Vertical is **not** a Capability only.
- Vertical is **not** a Workflow only.
- Vertical is **not** a Squad (Foundation §12: "Vertical ≠ Squad").
- Vertical is **not** a Project.
- Vertical is **not** a Deliverable.

### 13.4 Vertical selection (semantics only, no implementation)

PO0 defines the **outcome vocabulary** the eventual selector may
emit. PO0 does **not** implement selection.

| Outcome                       | Meaning                                                   |
| ----------------------------- | --------------------------------------------------------- |
| `NO_VERTICAL_REQUIRED`        | the Work can proceed without a Vertical                   |
| `VERTICAL_RECOMMENDED`        | a Vertical would help; the Work may proceed without it    |
| `VERTICAL_REQUIRED`           | a Vertical is required; the Work is blocked without it    |
| `MULTIPLE_CANDIDATES`         | more than one Vertical could apply; human decision needed |
| `NO_COMPATIBLE_VERTICAL`      | no installed Vertical matches the Work's needs            |

These are **conceptual outcomes only in PO0**. They are not
persisted, not enforced, not exposed via any API.

## 14. Capability / Vertical binding (PO-level, not Foundation-level)

The Foundation already ships a Vertical → Studio **binding** model
(`verticals/<id>/bindings/<agent>.binding.yaml` — W6). This is the
**technical** binding (Agent, Skill, state-machine, write location,
output artifact, contract).

PO0 adds a **higher-level** relation: **a Work consumes Capabilities;
Capabilties are realized by Skills (and Agents); Skills may be
bound to a Vertical that fulfills one or more Capabilities.**

```
Work
  → may require Capabilities
  → may optionally use a Vertical (which provides one or more of those Capabilities)
  → Capabilities are realized by Skills (Studio)
  → Skills are bound to Agents (Studio)
  → Vertical bindings (W6) wire the Vertical's state machine + workflow + write location
```

A Vertical is **not required per Work** (§12.4). A Capability may
be realized by direct Studio work — the Studio runs its own Skills
without invoking any Vertical. This is the explicit position of
PO0: **not every Work needs a Vertical; not every Capability
requires a Vertical**.

## 15. Requirement model

### 15.1 Definition

A **Requirement** answers: "What must be known, available, decided,
installed, or supplied for this Work / Capability / Vertical to
proceed?"

Requirements may concern:

- **Context**: a Canonical-Context file (e.g. `brand/voice.md`) in
  the W10-approved state;
- **Evidence**: an Intake observation or interpretation that
  supports the Work;
- **Client decision**: a human decision the Client owes before the
  Work can proceed;
- **Installed package**: an installed Vertical that the Work
  requires;
- **Input asset**: a source asset the Studio needs to start;
- **Constraint**: a non-negotiable condition (e.g. language, region,
  budget envelope);
- **External dependency**: a vendor, an API, a contract.

### 15.2 Critical: Requirements ≠ Canonical Context

A Requirement is **not** automatically a Canonical Context entry.
Many Requirements are operational (a Client decision, an installed
package) and have no place in the Client's governed Context.

Conversely, a Canonical Context entry is **not** automatically a
Requirement — the Client's full strategy may include much more
than any one Work needs.

PO0 explicitly distinguishes **Context Requirement** (a Requirement
that points at Canonical Context) from a generic Requirement (which
may point anywhere).

### 15.3 Where Requirements live

- A **Work's Requirements** are product-side coordination — they
  may be evaluated by Readiness (§16);
- A **Vertical's Requirements** are declared in the Vertical's
  blueprint (`reads_context`, `reads_complementary`,
  `instance_parameters`) — Foundation / W6;
- A **Capability's Requirements** (when declared) are Studio-side
  metadata (no Foundation contract yet);
- A **Context Requirement** is the subset of any of the above that
  is satisfied by a Canonical Context entry in the W10-approved
  state.

## 16. Context Readiness

### 16.1 Definition

**Context Readiness** is the evaluation: "Can this Work proceed
right now, given its Requirements and the current Foundation
state?"

### 16.2 States (proposed, not enforced in PO0)

| State              | Meaning                                                            |
| ------------------ | ------------------------------------------------------------------ |
| `READY`            | all Requirements are satisfied                                     |
| `READY_WITH_GAPS`  | most Requirements are satisfied; some non-blocking gaps remain     |
| `BLOCKED`          | one or more blocking Requirements are unsatisfied                  |

PO0 evaluates whether these three states are enough. The directive
suggests considering them; PO0 adopts them as the **proposed
canonical set** for PO1+ and will not freeze them as a closed set
until PO1 explicitly commits to a state model.

### 16.3 What Readiness reads

Readiness consumes Foundation authority — it does not replace it:

- **Work Requirements** (§15) + **Capability / Vertical
  Requirements** (§15.3);
- **Canonical Context state** (W10-approved, candidate, missing);
- **Installed Vertical state** (W13 install records, integrity);
- **Intake / Evidence state** (W9);
- **Runtime state** (e.g. ephemeral session availability) — for
  execution-time readiness only.

### 16.4 What Readiness does NOT do

- **Readiness does not promote Context.** A `READY` state is **not**
  an approval. Context promotion is Foundation Governance (W10).
- **Readiness does not demote Context.** A `BLOCKED` state is **not**
  a Context reversion.
- **Readiness does not turn file presence into authority.** A
  `domain/canonical-context/brand/voice.md` existing on disk
  without W10-approval is **not** satisfied — it is unsatisfied
  (Foundation §13 evidence discipline + §7 governance discipline).
- **Readiness is not the same as the artifact lifecycle.** It
  answers a different question ("can the Work proceed?") than the
  artifact state (`draft / proposed / approved / archived`).

## 17. Deliverable model

### 17.1 Definition (Foundation-reused)

A **Deliverable** in Product Operations is an **Output Deliverable**
in the sense of Foundation V1: a produced artifact, typed and
contract-validated, with a `build_ref` and a `payload_ref`.

> Foundation's `output-deliverable.contract.js` is the typed
> Foundation concept. PO0 does NOT introduce a parallel Deliverable
> model.

The Foundation contract fields are reused:

```
id, type, version, state ∈ LIFECYCLE_STATES, created_at,
instance_ref, build_ref, payload_ref, references, assets, metadata
```

### 17.2 Output vs Deliverable

- **Output**: anything an Agent / Skill produces during a Work
  (a draft, a candidate, an intermediate artifact). Outputs are
  working copies; they may be ephemeral.
- **Deliverable**: an Output that has been **promoted to a
  client-facing artifact** with a `state ∈ {proposed, approved,
  archived}` and a `build_ref`.

This is a **process distinction** (Output → Deliverable via
promotion), not a typed-Foundation distinction. The Foundation
contract applies once the artifact is shaped as an Output
Deliverable.

### 17.3 Deliverable lifecycle (Foundation-reused)

Deliverables use the closed `LIFECYCLE_STATES` set:

```
draft → proposed → approved → archived
```

PO0 does **not** introduce:

- `in-review` (Review is a Process Phase, not a state);
- `published` (delivery to the Client is a human decision, not a
  generic state);
- `delivered` (would conflate Product Operations with Client
  contract);
- `deprecated` (Foundation §16: supersession, not deprecation).

Operational flags (e.g. "needs human decision", "blocked on
Client") may exist on **Work** in PO1+ but are not on the
Deliverable's lifecycle.

## 18. Capability / Vertical / Work binding (summary)

```
Work
  → may require Capabilities (Studio-level)
  → may optionally use a Vertical (which provides one or more of those Capabilities)
  → Requirements gate Readiness
  → produces zero or more Deliverables
  → may invoke Review / QA
  → records Learning candidates

Vertical
  → declares Capabilities it provides (per-vertical `capabilities: [...]`)
  → declares Requirements (Reads, Reads-Complementary, Instance-Parameters)
  → declares Workflows + State Machines + Bindings
  → declares Output Contracts (e.g. content-piece.contract)
  → declares QA Standards (e.g. evidence-before-assertion)

Capability
  → named at the Studio layer
  → realized by one or more Verticals, or by direct Studio work
  → realized through one or more Skills
  → not versioned at the Foundation layer

Readiness
  → consumes Foundation authority + Work / Vertical / Capability Requirements
  → does NOT promote or demote Context
  → does NOT become Deliverable authority
```

## 19. Review / QA

### 19.1 Review — horizontal Product Operations capability

**Review** is a judgment-oriented evaluation along one or more
**dimensions**:

- evidence quality (does the claim have evidence?);
- strategic alignment (does this serve the strategic Objective?);
- brand alignment (does this respect the Client's brand?);
- creative quality (is the creative direction strong?);
- message coherence (does the message hold together?);
- completeness (is anything required missing?);
- channel suitability (does this fit the channel?);
- technical correctness (does the artifact satisfy its contract?).

**Review must NOT be social-media-specific** (§37 directive). The
dimension list is illustrative; PO1+ may extend it.

### 19.2 QA — contract / rule / completeness validation

**QA** is the rule-based validation that an artifact satisfies its
declared contract (e.g. `content-piece.contract.md`) and any
declared standards (e.g. `evidence-before-assertion`,
`context-grounded`, `human-checkpoint-always`).

QA **may be partially automatable**; Review is not.

### 19.3 Why distinguish

- **Review** = judgment.
- **QA** = rule.

A Work that passes QA is **not** approved. A Work that passes
Review is **not** approved. Approval is a Foundation Governance
decision (W10) on a Context-Candidate; it is the **only** path to
canonical Client truth.

## 20. Human decision model

Foundation V1 already separates **Governance Decision** (changes
canonical Client truth) from **Operational Decision** (chooses a
direction within a Work). PO0 reinforces this with three explicit
kinds of human decision:

| Kind                  | What it decides                                  | Authority mechanism                            |
| --------------------- | ------------------------------------------------ | ---------------------------------------------- |
| Governance Decision   | changes / establishes canonical Client truth     | Foundation Governance (W10) — Foundation §7     |
| Operational Decision  | chooses a direction within a Work                | Work record (PO1+) — not canonical truth       |
| Creative Decision     | selects / rejects creative direction             | Work record (PO1+) — not canonical truth       |
| Review Decision       | accepts / rejects / revises a Deliverable        | Deliverable state transition (Foundation §16)  |

**Critical rule**: **any decision that promotes Client Context
authority MUST use Foundation Governance.** This boundary is
non-negotiable (Foundation §25 + §33 invariant).

## 21. Campaign relationship (summary)

A **Campaign** is a Client-facing outcome (Foundation V1 / W3
declares the empty `domain/campaigns/` directory). PO0 names the
relation:

- a Campaign may contain / reference **multiple Works**;
- a Campaign may produce **multiple Deliverables**;
- a Campaign may span **multiple Channels**;
- a Campaign may use **multiple Capabilities**;
- a Campaign is **not** a Work;
- a Campaign is **not** a Project;
- a Campaign is **not** a Vertical.

## 22. Channel relationship

Channels are **adaptation / destination contexts**, not content
origins (Foundation §27 / W6 lock). The architecture remains:

```
Business / Brand
  → Objectives
  → Marketing Strategy
  → Communication Strategy
  → Audiences
  → Pillars / Campaigns / Themes
  → content-mother
  → channel adaptations
  → channels
```

PO0 reinforces this: **channel semantics must not leak into the
generic Work architecture**. A Work is channel-agnostic; a
Deliverable may carry a `references.channel` field (per the
Foundation `output-deliverable.contract` `references` map), but
the Work itself is not defined in terms of channels.

## 23. Creative Direction relationship

**Creative Direction** is a **horizontal / transversal** concept.
It is **not**:

- a Social Media feature (Foundation §37);
- a mandatory Vertical;
- a Runtime concern.

It may appear as:

- a **Capability** (e.g. `creative-direction`) the Studio
  provides;
- a **Work component** (a Work may include a creative-direction
  step);
- a **Review dimension** (creative quality);
- a **Deliverable** (a creative brief is an Output Deliverable
  in the Foundation sense);
- a **Context input** (a creative brief may inform future
  Context, only via Governance).

PO0 does not pick one of these; the concept is
**multi-positioned by design**.

## 24. Learning / Feedback relationship

### 24.1 Learning

**Learning** is the **promotion-gated** capture of what happened,
what was decided, what was effective, what required rework, what
patterns recur.

Learning is **not**:

- canonical truth;
- an analytics dashboard;
- a social-media-performance metric;
- an automatic write to Client Context.

**Critical rule**: any future promotion of a Learning candidate
into canonical Client Context **MUST pass Foundation Governance**
(W10). Learning candidates are evidence-like (idempotent,
immutable, reference-in-place — Foundation §13) but are not
authoritative until promoted.

### 24.2 Operational Feedback (conceptual)

PO0 names the concept of **Operational Feedback** for future
implementation. Examples:

- rework event;
- review finding;
- human intervention;
- direction rejected;
- requirement repeatedly missing;
- deliverable accepted;
- time / effort observation.

These are **not** telemetry in PO0. They are a conceptual
category. PO1+ may define their shape. They must not silently
become:

- Evidence (Feedback is operational; Evidence is a typed
  Foundation record);
- Canonical Context (Feedback is not authoritative);
- Learning (Learning is promotion-gated; Feedback is raw);
- Runtime logs (Runtime logs are Foundation; Feedback is
  Product Operations).

## 25. Authority matrix (Foundation vocabulary only)

Per the directive, the ownership enum is **not invented**; only
Foundation vocabulary is used:

```
PRODUCT_OWNED
PLATFORM_MANAGED
STUDIO_MANAGED
CLIENT_OWNED
VERTICAL_MANAGED
RUNTIME
EXTERNAL
```

| Concept                          | Owner            | Authority type             | Foundation already provides? | Future persistence needed? |
| -------------------------------- | ---------------- | -------------------------- | ---------------------------- | -------------------------- |
| Work                             | `STUDIO_MANAGED` | coordination (not authority) | no                          | yes (PO1+)                 |
| Need                             | `STUDIO_MANAGED` | coordination                | no                          | yes (PO1+)                 |
| Work Objective                   | `STUDIO_MANAGED` | coordination                | no                          | yes (PO1+)                 |
| Canonical Strategic Objective    | `CLIENT_OWNED`   | authoritative (governed)    | yes (W10)                   | yes (W10)                  |
| Requirement                      | `STUDIO_MANAGED` | coordination                | partial (vertical `reads_*`)| yes (PO1+)                 |
| Context Requirement (subset)     | `STUDIO_MANAGED` | readiness input             | partial                      | yes (PO1+)                 |
| Readiness result                 | `STUDIO_MANAGED` | readiness (not authority)   | no                          | yes (PO1+)                 |
| Capability definition            | `STUDIO_MANAGED` | competence name             | no                          | yes (PO1+)                 |
| Vertical definition              | `VERTICAL_MANAGED` | authoritative              | yes (W6 / W7)               | yes (W13)                  |
| Vertical `capabilities` field    | `VERTICAL_MANAGED` | per-vertical mapping      | yes (W4 contract)           | yes (W13)                  |
| Deliverable (Output Deliverable) | `PRODUCT_OWNED`  | authoritative artifact      | yes (W4 contract)           | yes                        |
| Review result                    | `STUDIO_MANAGED` | judgment (not authority)    | no                          | yes (PO1+)                 |
| QA result                        | `STUDIO_MANAGED` | rule check (not authority)  | no                          | yes (PO1+)                 |
| Operational Decision             | `STUDIO_MANAGED` | direction choice            | no                          | yes (PO1+)                 |
| Creative Decision                | `STUDIO_MANAGED` | direction choice            | no                          | yes (PO1+)                 |
| Learning candidate               | `STUDIO_MANAGED` | evidence-like (not authority)| no                         | yes (PO1+)                 |
| Runtime Build                    | `RUNTIME`        | derived, non-authoritative  | yes (W12)                   | yes (W12)                  |
| Runtime Session                  | `RUNTIME`        | ephemeral                   | yes (W12)                   | ephemeral                  |
| Managed Package                  | `PLATFORM_MANAGED` (install) + `VERTICAL_MANAGED` (the package) | authoritative | yes (W13) | yes (W13) |
| External vendor (OpenSquad)      | `EXTERNAL`       | external                    | yes (W8)                    | —                          |

**No new ownership values are introduced.** Foundation vocabulary
is the only vocabulary.

## 26. Dependency direction (single direction)

```
Product Operations
  → Foundation public surfaces (platform-core/public/)
  → Studio (model defined in Foundation §12; typed contract deferred)
  → installed Verticals (read-only, through W11 / W13 surface)
  → Adapters (read-only, through W8 surface)

Product Operations  X  platform-core/internal/**
Product Operations  X  mutate Runtime as authority
Product Operations  X  bypass Governance (for any decision that promotes Client Context)
Product Operations  X  use Product Source as Client-installed authority
Product Operations  X  modify managed package directly
Product Operations  X  modify vendored OpenSquad core
Product Operations  X  introduce parallel Deliverable / lifecycle / authority models
```

The **X** marks forbidden directions. A PO1+ implementation that
violates any of these has a Foundation boundary defect.

## 27. Lifecycle separation (no single universal lifecycle)

PO0 explicitly **separates** these lifecycles (no single universal
lifecycle):

| Lifecycle                  | Owner            | Where it lives                          |
| -------------------------- | ---------------- | --------------------------------------- |
| Foundation artifact        | `PRODUCT_OWNED` / `CLIENT_OWNED` | Foundation §16 closed set `{draft, proposed, approved, archived}` |
| Foundation Governance flow | Foundation       | W10: Candidate → Decision → Approval → Promotion |
| Process phases             | Product Operations (perspective)   | PO0 §11 — not a state machine         |
| Runtime lifecycle          | `RUNTIME`        | W12: build → manifest → materialized   |
| Managed Package lifecycle  | `PLATFORM_MANAGED` | W13/W17: install → upgrade → integrity-drift |
| Work operational state     | `STUDIO_MANAGED` | PO1+ — requirements deferred in PO0     |
| Deliverable lifecycle      | `PRODUCT_OWNED`  | reuses Foundation artifact lifecycle    |

**PO0 does NOT freeze** the Work operational state in PO0. PO1+
may define it; PO0 only lists the **requirements** for such a
state model:

- it must be distinct from the artifact lifecycle;
- it must be distinct from the Governance flow;
- it must be distinct from the Runtime lifecycle;
- it must be distinct from the Managed Package lifecycle;
- it must be `STUDIO_MANAGED` (not canonical);
- it must not silently turn into Deliverable authority.

## 28. Cross-domain validation

PO0 validates the proposed model against **three** mandatory
archetypes and one optional fourth. The trace for each archetype
must succeed under the same generic model; if the model only
works for one, **PO0 fails**.

### 28.1 Archetype A — Diagnostic Work (Brand Diagnosis)

```
Client: a brand asking "how are we perceived?"
Need: "brand is perceived as a commodity"
Objective: "identify positioning gaps"
Work: "Brand Diagnosis"
Requirements:
  - canonical context: brand/voice, brand/audience (W10-approved)
  - intake: market observations (W9)
  - client decision: scope confirmation
Readiness:
  - READY if approved canonical context + intake observations exist
  - BLOCKED if canonical context is not yet approved
Capabilities:
  - research
  - brand-strategy
Vertical applicability: no Vertical required (this is direct Studio
  Capability work); an optional Diagnostic vertical may apply if
  installed
Process path: DISCOVER (heavy) → AUDIT (heavy) → PROPOSE →
  DECIDE → REVIEW (heavy) → LEARN; minimal MATERIALIZE
Deliverables:
  - diagnosis report (Output Deliverable, type "diagnosis")
Review: brand alignment, evidence quality, completeness
QA: report must satisfy its declared contract
Authority boundary: the report is a Deliverable, not Client
  Context; nothing in the report silently becomes canonical
```

### 28.2 Archetype B — Creative Project Work (Naming / Branding)

```
Client: a brand launching a new sub-brand
Need: "we need a name and a visual identity that signals premium"
Objective: "deliver a shortlist of names + a visual direction"
Work: "Naming and visual identity"
Requirements:
  - canonical context: brand/positioning, brand/voice, brand/audience
  - intake: positioning workshop outputs
  - client decision: shortlist criteria + approval cadence
Readiness:
  - READY_WITH_GAPS allowed (some inputs may be "to refine
    during the Work")
  - BLOCKED if no positioning at all
Capabilities:
  - naming
  - creative-direction
  - copywriting
  - review
Vertical applicability: optional; a Naming vertical may apply
Process path: PROPOSE ↔ DECIDE (many loops) → MATERIALIZE (light)
  → REVIEW (very heavy) → LEARN
Deliverables:
  - name shortlist (Output Deliverable, type "naming-shortlist")
  - creative brief (Output Deliverable, type "creative-brief")
  - visual direction (Output Deliverable, type "visual-direction")
Review: creative quality, brand alignment, message coherence
QA: each deliverable satisfies its contract
Authority boundary: shortlist is a Deliverable; it does not
  become the Client's brand voice
```

### 28.3 Archetype C — Recurring Operational Work (Monthly Content Planning)

```
Client: an existing retainer brand
Need: "consistent monthly presence across channels"
Objective: "produce a monthly plan + channel-adapted pieces"
Work: "Monthly Content Planning — 2026-09"
Requirements:
  - canonical context: brand/*, strategy/*, design-system/*
    (W10-approved)
  - installed vertical: monthly-content-planning (or equivalent)
Readiness:
  - READY only if all required canonical context is W10-approved
    AND the vertical is installed
  - BLOCKED if any required canonical context is missing approval
Capabilities:
  - content-strategy
  - creative-direction
  - multichannel-production
  - quality-review
Vertical applicability: REQUIRED (a vertical is the natural
  realization path)
Process path: DISCOVER (light) → AUDIT (light) → PROPOSE →
  DECIDE → MATERIALIZE (heavy, via Vertical) → REVIEW →
  LEARN
Deliverables:
  - themes.md, creative-brief.md, pieces/* (all per the
    Foundation content-piece.contract)
Review: brand alignment, message coherence, channel suitability
QA: each piece satisfies content-piece.contract; standards
  (evidence-before-assertion, context-grounded,
  human-checkpoint-always) hold
Authority boundary: the Vertical writes to projects/.../_working/;
  delivery-approval promotes the active package; brand/strategy/
  design-system are never touched by the Vertical (Foundation §12
  + W6 binding)
```

### 28.4 Archetype D (optional) — Website / Digital Experience

```
Client: a brand rebuilding their website
Need: "the current site does not convert and the IA is unclear"
Objective: "deliver a new information architecture + content
  strategy + design system extensions"
Work: "Website rebuild"
Requirements:
  - canonical context: brand/positioning, brand/voice,
    brand/audience, strategy/marketing-strategy
  - intake: analytics, user research
  - installed: design-system + (optionally) a web-vertical
Readiness:
  - READY_WITH_GAPS during scoping; BLOCKED without positioning
Capabilities:
  - IA / UX (Capability)
  - content-strategy
  - design-system
  - copywriting
Vertical applicability: optional
Process path: AUDIT (heavy, analytics + research) → PROPOSE →
  DECIDE (many loops) → MATERIALIZE (heavy) → REVIEW (heavy) →
  LEARN
Deliverables:
  - IA map (Output Deliverable, type "ia-map")
  - content strategy (Output Deliverable, type "content-strategy")
  - design system extensions (Output Deliverable, type
    "design-system-extension")
Review: technical correctness, brand alignment, IA coherence,
  conversion goal fit
QA: each deliverable satisfies its contract
Authority boundary: a design-system extension is itself a
  Context-Candidate that must pass W10 to become canonical
```

### 28.5 Generality verdict

The same generic model — **Work, Requirements, Readiness,
Capabilities, optional Vertical, Deliverables, Review / QA,
Learning, Foundation-locked authority** — works for all four
archetypes without semantic gymnastics.

The model's **variation points** (which dimensions matter, which
phases are heavy, which Vertical applies) are exactly the
**intended** variation points of a generic model.

**Generic model survives**: YES.

## 29. Foundation invariants (PO must preserve)

The following Foundation invariants are **non-negotiable** for any
post-PO0 implementation. A PO1+ change that violates any of these
is a Foundation boundary defect, not a Product Operations change.

1. **File existence ≠ authority.** A file on disk is not
   authoritative until the right Foundation state machine
   promotes it.
2. **Evidence ≠ Context.** Evidence supports Context but is not
   itself Context (W9 / W10).
3. **Candidate ≠ approved Context.** Only a W10-promoted
   Context record is canonical.
4. **Product Source ≠ installed state.** The vertical under
   `verticals/<id>/` is canonical source; the installed snapshot
   under `managed/<id>/` is the installed state (W13).
5. **Vertical ≠ Squad.** Foundation §12 closes this.
6. **Capability ≠ Vertical.** A Capability is a Studio-level
   competence name; a Vertical is a package that may realize
   one or more Capabilities (PO0 §12.4).
7. **Capability ≠ Skill.** A Skill is a method body in the
   Studio; a Capability is a competence name (PO0 §12.3).
8. **Agent ≠ Skill.** Foundation mapping: Agent = WHO, Skill =
   HOW.
9. **Runtime ≠ authority.** Materialized trees and build
   records are derived, not authoritative (Foundation §9).
10. **`build_ref` is determined by effective resolution.** The
    resolver's content-identity is the single source of `build_ref`
    (Foundation §8 / W11).
11. **Runtime does not re-resolve.** Resolution is a one-shot
    deterministic operation; Runtime consumes the resolution
    (Foundation §9 / W12).
12. **Upgrade is explicit only.** No auto-upgrade; the upgrader
    is the only mutator of installed snapshots (Foundation §10.2
    / W17).
13. **Managed package is immutable-by-contract.** The install
    record is the authority; the bytes are the snapshot
    (Foundation §10.1 / W13).
14. **OpenSquad is external.** Substrate does not own the
    OpenSquad vendor core; it consumes through a vendor-agnostic
    adapter (Foundation §15 / W8).
15. **Channels are adaptations, not origins.** Foundation §27 /
    W6 lock; channel semantics do not leak into generic Work
    architecture.
16. **Human approval is required for canonical truth.** Any
    decision that promotes Client Context authority must use
    Foundation Governance (W10).

## 30. Explicit non-goals (PO0)

PO0 does **not**:

- create Work persistence;
- create any new Runtime behavior;
- create any new Vertical;
- modify monthly-content-planning semantics;
- create Brand Diagnosis as a Vertical;
- create Naming workflows as a Vertical;
- create Social Media workflows as a Vertical;
- add UI;
- add CLI commands;
- add connectors;
- add database / storage;
- add dashboards;
- add telemetry implementation;
- modify Foundation semantics;
- modify Platform Core contracts unless a real Foundation
  contradiction is found (none found in PO0 — see §32);
- modify W9 Evidence;
- modify W10 Governance;
- modify W11 Resolver;
- modify W12 Runtime;
- modify W13 managed install;
- modify W17 Upgrade;
- modify OpenSquad vendor core;
- use real Client workspace;
- introduce a parallel Deliverable / lifecycle / authority model.

## 31. Deferred decisions (PO1+)

PO0 intentionally does **not** freeze:

- exact persisted Work schema;
- Work operational state enum (PO0 lists the **requirements** for
  such an enum, not the enum);
- CLI surface;
- UI surface;
- database implementation;
- automatic Vertical recommendation algorithm;
- telemetry schema;
- Learning persistence shape;
- advanced Project relations;
- Campaign persistence changes;
- a typed `platform-core/public/interfaces/studio.js` contract
  (deferred to PO1+ if needed);
- a typed Capability registry (Studio-side; deferred to PO1+);
- precise cross-instance Learning promotion rules.

## 32. Foundation consistency review

PO0 reviewed the proposed contract against Foundation V1 across
the following dimensions:

| Dimension          | Result     | Notes                                                                 |
| ------------------ | ---------- | --------------------------------------------------------------------- |
| Authority          | consistent | PO reuses Foundation's authority vocabulary only                      |
| Ownership          | consistent | PO reuses Foundation's ownership enum; no new values                  |
| Lifecycle          | consistent | PO reuses Foundation's closed lifecycle set; PO does not invent states |
| Evidence           | consistent | PO never promotes Evidence; W9 is preserved                            |
| Governance         | consistent | PO explicitly routes all canonical-truth decisions to W10             |
| Vertical           | consistent | PO reuses Foundation §12; adds no new Vertical semantics              |
| Runtime            | consistent | PO never mutates Runtime authority; W12 is preserved                   |
| Upgrade            | consistent | PO never mutates managed packages; W17 is preserved                   |
| OpenSquad          | consistent | PO does not name OpenSquad; W8 is preserved                            |
| Agent/Skill/Tool/Workflow | consistent | PO adds a Studio-level Capability above Skills without redefining the Foundation mapping |
| Managed packages   | consistent | PO does not touch managed/; W13 is preserved                          |
| Resolver           | consistent | PO does not re-resolve; W11 is preserved                              |
| Materializer       | consistent | PO consumes the Materializer's build_ref only as a content address    |
| Build content-identity | consistent | PO never mutates a build_ref; W12 determinism is preserved        |
| No real client     | consistent | PO is contract-only; no real client content is introduced             |

**No Foundation contradiction found.** No `FOUNDATION_CHANGE_REQUIRED`
classification triggered. PO0 closes with Foundation V1 unmodified.

## 33. Criteria for opening PO1

PO1 may open when:

1. PO0 contract is closed and committed;
2. Foundation V1 is unchanged;
3. The deferred decisions in §31 have been prioritized by explicit
   authorization (not silently by PO1);
4. The Work operational state model has been **separately
   authorized** if PO1 intends to introduce one (PO0 does not
   pre-authorize this);
5. Any real implementation work begins in a **new wave** that
   declares which ownership zone it touches and consults
   Foundation §19 + this contract.

## 34. Decision register (compact)

| DECISION                                                                                                | RATIONALE                                                                                                                  | ALTERNATIVES REJECTED                                                  | FOUNDATION IMPACT | FUTURE IMPLEMENTATION IMPACT |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------- | ---------------------------- |
| Term "Work" chosen for the operational coordination unit                                               | Generic; matches Foundation English (`working_path`, `_working/{run_id}/`); more generic than "Project"                   | Job, Task, Run, Initiative, Engagement, Project (already in client surface) | none | PO1+ persistence model |
| Capability lives at the Studio layer, distinct from Foundation's per-vertical `capabilities` field     | The Foundation field is the **per-vertical mapping** to Studio Capabilities; not the Capability definition itself          | Collapsing the two concepts                                            | none | PO1+ Capability registry |
| A Work does not require a Vertical                                                                     | A Vertical is one realization path; direct Studio work is another                                                          | Mandating a Vertical per Work                                          | none | PO1+ selection algorithm |
| Deliverable reuses Foundation's `output-deliverable.contract` (no parallel model)                       | Foundation already provides a typed Deliverable contract; PO0 explicitly does NOT invent a parallel model                | Inventing a Product-Operations-only Deliverable                       | none | none |
| Review is judgment; QA is rule — distinct but related                                                  | Review is not automatable; QA is automatable; conflating them weakens both                                                | Treating Review and QA as synonyms                                     | none | PO1+ Review/QA tooling |
| Human decisions classified: Governance / Operational / Creative / Review                               | Each kind has a different authority mechanism; mixing them bypasses Governance                                            | One "Human Decision" type                                              | none | PO1+ decision records |
| Work operational state NOT frozen in PO0                                                                | Persistence shape is a PO1+ decision; PO0 lists requirements only                                                          | Freezing a state enum prematurely                                      | none | PO1+ state model |
| Process phases (DISCOVER → AUDIT → PROPOSE → DECIDE → MATERIALIZE → REVIEW → LEARN) are perspective, not lifecycle | Reuse of Foundation phase vocabulary; no state machine invented                                                              | Treating process phases as a lifecycle                                 | none | none |
| Channels are adaptations, not origins (Foundation §27 reinforced)                                       | The W6 lock is explicit; PO must not undo it                                                                                | Re-centering Product Operations on a channel                            | none | none |
| Learning is promotion-gated; no automatic Client Context promotion                                     | W9 / W10 evidence + governance discipline is preserved                                                                      | Auto-promoting Learning to Context                                    | none | PO1+ Learning tools |
| Cross-domain validation passes (Diagnostic, Creative Project, Recurring Operational, optional Website) | The same generic model works for all four                                                                                   | —                                                                       | none | none |

## 35. Closing conditions for V1

Product Operations V1 is **closed at V1** when:

- the contract document (`CREATIO_OS_PRODUCT_OPERATIONS_V1.md`) is
  committed;
- the validation report
  (`CREATIO_OS_PO0_PRODUCT_OPERATIONS_REPORT.md`) is committed;
- Foundation V1 is unmodified;
- Foundation V1 gates remain green (834 / 34 / 13 / 0 pycache);
- `OPEN_BLOCKERS = 0` (see §36);
- `FOUNDATION contradictions = 0` (see §32);
- no PO1+ production code is in the diff.

## 36. Open blockers and deferred non-blockers

### OPEN_BLOCKERS

```
0
```

### DEFERRED_NON_BLOCKERS

- Work operational state enum (PO1+ decision);
- Capability registry shape (PO1+ decision);
- typed `platform-core/public/interfaces/studio.js` (PO1+ if
  needed);
- Learning persistence shape (PO1+ decision);
- automatic Vertical selection algorithm (PO1+ decision);
- telemetry / observability schema (PO1+ decision);
- UI / CLI / database / connectors (PO1+ decision, if at all).

## 37. The post-PO0 rule

Any post-PO0 work (PO1+) **must**:

1. consult this contract and Foundation V1 first;
2. declare which ownership zone it touches (substrate / vertical /
   client) **and** which Product Operations concept(s) it
   introduces or extends;
3. not silently redesign anything in §29's Foundation invariants;
4. preserve the "no real client" discipline (Foundation §17);
5. preserve the "no social-media / branding centrality" discipline
   (PO0 §37 directive, reinforced by Foundation §27);
6. keep `OPEN_BLOCKERS = 0` at every close, or refuse to close.

The Foundation is the floor. Product Operations is the first
floor above it. The next floor is PO1+.

---

## 38. Additive appendix — PO3 closure (Capability / Vertical Operational Binding)

**Status:** PO3 closed on top of PO2 (`f875ab4`). PO0 / PO1 / PO2
contracts unmodified. **STOP. DO NOT EXECUTE PO4.**

PO3 introduces the closed Capability / Vertical Operational Binding
surface. Five modules under `src/product-operations/`:

- `capabilityModel.js` — closed Capability schema (kinds,
  availability, freshness, error codes, identity derivation).
- `capabilityRegistry.js` — read-only Studio/Vertical joiner
  (closed string-equality join; never auto-collapses across
  surfaces).
- `verticalCandidate.js` — read-only W11 installed-state →
  candidate mapper. Source-independent (manifest is caller input;
  the module never walks the filesystem).
- `operationalBinding.js` — modes (DIRECT_CAPABILITIES / VERTICAL /
  UNBOUND; mutually exclusive in V1 — hybrid is rejected with
  `HYBRID_NOT_SUPPORTED`), content-addressed identity, freshness
  (CURRENT / STALE / INVALID), strict/non-strict reference
  resolution.
- `requirementComposition.js` — pure-logic bridge from a binding
  to a PO2-shape Requirement Set. **No new Requirement kinds.**
  VERTICAL → `INSTALLED_PACKAGE` (PO2 already understands).
  DIRECT_CAPABILITIES composes ZERO or MORE Capability-declared
  operational Requirements — each with `kind` in PO2's closed
  4-kind set and `source: 'CAPABILITY'` (PO2 closed source enum).
  A Capability that declares zero operational requirements
  contributes ZERO Requirements to PO2 (a valid empty contribution
  set is allowed; PO2 readiness is then determined by other
  emissions and Work-level requirements). See PO3 corrective close
  in `CREATIO_OS_PO3_CAPABILITY_VERTICAL_BINDING_REPORT.md` §15–§27.

### PO3 invariants (additive; nothing in §29 is weakened)

- `Work != Capability` (PO0 §29.6)
- `Capability != Skill` (PO0 §29.7)
- `Capability != Vertical` (PO0 §29.6)
- `Binding != Runtime` / `build_ref` / `Runtime Session` /
  `Governance` / `Readiness` (PO3 §33)
- `Candidate != selection` (PO3 §28) — ok:false slots are
  preserved, never silently dropped or auto-selected
- `Recommendation != authority` (PO3 §28) — without a
  caller-supplied registry, a DIRECT_CAPABILITIES binding throws
  in strict mode
- `Installed Vertical != Product Source Vertical` (PO3 §28)
- `Studio Capability != Foundation Vertical manifest capability
  token` (PO3 §28) — closed join by string equality only

### PO3 verification gate (current state)

- `npm test`: 1156/1156 (prior 991 + 165 PO3)
- `run_w1.py`: 34/34
- `run_all.py`: 13/13
- `__pycache__`: 0
- anti-centrality service-token scan on production PO3 code: 0 hits
  (2 doc-comment genericity examples only)

### PO3 deferred (NOT in V1)

- Hybrid mode (DIRECT + VERTICAL simultaneously) — V2.
- Persistence of binding records to `domain/bindings/<workId>.json`
  — V1 is in-memory only; the caller is responsible for persistence
  if/when it chooses.
- PO2 evaluator for a hypothetical `CAPABILITY` Requirement kind —
  no longer relevant. PO3 owns Capability availability. The
  composition forwards Capability-declared operational Requirements
  with `kind` in PO2's closed 4-kind set; `CAPABILITY` itself is
  never a Requirement kind. See PO3 corrective close.
- Telemetry / observability / drift signal for STALE on VERTICAL
  bindings (the binding surface does not persist prior content
  identity; V2 may add this).

### PO3 reference

See `CREATIO_OS_PO3_CAPABILITY_VERTICAL_BINDING_REPORT.md` for the
full PO3 surface inventory, the test surface (165 tests across 36
suites), and the boundary-by-boundary test mapping.

End of PO0 contract.
