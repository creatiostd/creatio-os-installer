# Creatio OS — Operational Architecture V1

Status: IMPLEMENTED — VALIDATED
Scope: human-facing Client Workspace organization over the canonical Creatio OS architecture
Authority rule: one writable authority; the operational workspace must never create a second source of truth

## 1. Purpose

Creatio OS uses two simultaneous layers:

1. **Operational Workspace** — the structure the Studio team sees and uses every day.
2. **System Architecture** — the canonical storage, governance, execution, audit and runtime structure used by the system.

The Operational Workspace is not a replacement for `domain/`, `records/`, `managed/`, `intake/`, `derived/` or `runtime/`. It is the human-facing organization of those responsibilities.

## 2. Operator workspace root

The human-facing root is:

```text
workspace/
├── brand/
├── strategy/
├── creative-direction/
├── brand-system/
├── design-system/
├── marketing/
├── communication/
├── social-media/
├── channels/
├── campaigns/
├── projects/
├── web/
├── editorial/
├── presentations/
├── references/
├── moodboards/
├── assets/
├── deliverables/
├── analytics/
├── memory/
├── knowledge/
├── standards/
├── workflows/
└── templates/
```

`Agency Status` remains an operator dashboard/view rather than a working directory.

This structure preserves the original Creative & Marketing OS mental model and incorporates the later Studio operator-surface distinctions.

## 3. Operational groups

### A. Brand & Strategy

- `brand/` — context, positioning, audiences, personality, verbal identity and brand decisions.
- `strategy/` — objectives, marketing strategy, communication strategy and content pillars.
- `brand-system/` — reusable verbal/visual identity rules of the brand.
- `design-system/` — typography, color, composition, components and visual foundations.

### B. Creative & Communication

- `creative-direction/` — horizontal art/creative direction used across branding, campaigns, social, web, editorial and presentations.
- `marketing/` — operational marketing plans and non-campaign marketing material.
- `communication/` — communication guidance and operational communication material.
- `social-media/` — planning, content, adaptations, published material and social performance views.
- `channels/` — channel-specific adaptations and constraints; never the strategic origin.

### C. Production

- `campaigns/` — campaign navigation and coordination; Campaign is not Work.
- `projects/` — project navigation and coordination; Project is not Work.
- `web/` — website/interface work surface.
- `editorial/` — editorial/publication design work surface.
- `presentations/` — deck/presentation work surface.
- `deliverables/` — outputs governed by the Product Operations lifecycle.

### D. Creative Library

- `references/` — source and inspiration material.
- `moodboards/` — curated directional compositions; distinct from References.
- `assets/` — reusable client-owned visual material.

### E. Intelligence

- `analytics/` — derived performance views and reports; never canonical truth by itself.
- `memory/` — governed authoritative client knowledge.
- `knowledge/` — reusable contextual and research knowledge that has not automatically become canonical Memory.

### F. Studio Operating System

- `standards/` — quality, governance and Studio standards exposed to the operator.
- `workflows/` — reusable operational procedures.
- `templates/` — reusable starting structures and production templates.

## 4. Canonical backing map

| Operator surface | Canonical backing | Write policy |
|---|---|---|
| Brand | `domain/canonical-context/brand/` + governance records | governed promotion only for canonical context |
| Strategy | `domain/canonical-context/strategy/` + governance records | governed promotion only for canonical context |
| Creative Direction | Work/Deliverable context + Studio methodology | no independent authority store |
| Brand System | brand canonical context + client assets/references | governed; no duplicate truth |
| Design System | `domain/canonical-context/design-system/` | governed promotion only |
| Marketing | Work/Campaign/Project context | operational view |
| Communication | Strategy + Work/Deliverable context | operational view |
| Social Media | strategy + channels + Work + Deliverables + analytics | operational view |
| Channels | `domain/channels/` | client-owned domain material |
| Campaigns | `domain/campaigns/` + associated Works/records | client-owned domain + governed lifecycle |
| Projects | `domain/projects/` + associated Works/records | client-owned domain + governed lifecycle |
| Web | Work + Deliverables + Assets | operational view |
| Editorial | Work + Deliverables + Assets | operational view |
| Presentations | Work + Deliverables + Assets | operational view |
| References | `domain/references/` + evidence/source lineage where applicable | client-owned source material |
| Moodboards | curated material derived from references/source material | must remain distinct from References |
| Assets | `domain/assets/` | client-owned domain material |
| Deliverables | `records/deliverables/` + review/QA lineage | Product Operations authority |
| Analytics | `derived/` + evaluation/performance records where authoritative | derived/read model unless explicitly promoted |
| Memory | `domain/memory/` + governed promotion flow | governed authoritative knowledge |
| Knowledge | source material/evidence/derived knowledge | no automatic promotion to Memory |
| Standards | `managed/studio/` / Studio standards | managed, normally read-only to client workspace |
| Workflows | `managed/studio/` / Studio workflows | managed, normally read-only to client workspace |
| Templates | `managed/studio/` / Studio templates | managed source; generated copies may become Work artifacts |

## 5. Required distinctions

- Brand System != Design System
- References != Moodboards
- Creative Direction != Design System
- Campaign != Work
- Project != Work
- Channel != Strategy
- Social Media != Strategy
- Knowledge != canonical Memory
- Analytics != canonical truth
- Deliverable != approval
- Connector evidence != authority

## 6. Strategic hierarchy

```text
Business / Brand
  -> Objectives
  -> Marketing Strategy
  -> Communication Strategy
  -> Audiences
  -> Pillars / Campaigns / Themes
  -> Content Mother
  -> Channel Adaptations
  -> Channels
  -> Social Media / Web / Editorial / Presentations
  -> Deliverables
  -> Analytics / Learning
  -> Human Decision
```

## 7. Materialization rules

The operator workspace may be physical, generated or indexed, but must obey all of the following:

1. A visible folder never becomes a second canonical authority merely because it is convenient for the operator.
2. Canonical context changes still follow Intake -> Evidence -> Decision -> Candidate -> Approval -> Promotion.
3. Deliverables remain governed by Product Operations records and review/QA lineage.
4. Generated/index views may be rebuilt and must not own irreplaceable truth.
5. Client isolation remains exact: one instance root represents one client.
6. No operator surface may silently broaden connector capabilities or bypass human gates.
7. Runtime remains non-authoritative.
8. Secrets, physical filesystem roots and credential material are never exposed through the operational workspace.
9. Physical surfaces are write-through links to their primary canonical domain directory; they never own a duplicate store.
10. Indexed and generated surfaces are closed deterministic projections containing only their generated navigation record; independent files are validation failures.

## 8. Relationship with the historical 17-folder model

The original 17 areas remain valuable and are preserved conceptually:

`brand`, `strategy`, `marketing`, `communication`, `channels`, `design-system`, `references`, `moodboards`, `assets`, `campaigns`, `projects`, `analytics`, `memory`, `knowledge`, `standards`, `workflows`, `templates`.

The current Operational Architecture extends that model with explicit surfaces that became necessary during the architecture work:

`creative-direction`, `brand-system`, `social-media`, `web`, `editorial`, `presentations`, `deliverables`.

This is an evolution of the operational model, not a restoration of the old 17-root authority layout.

## 9. Implementation contract

The implementation is defined by `src/lib/operationalWorkspaceSpec.js` and integrated into fresh/resume initialization.

- `workspace/` and all 24 operator surfaces are materialized below the client instance root.
- Physical surfaces are symbolic links to the first canonical backing declared by the specification, so operator writes land in the existing canonical domain authority.
- Indexed and generated surfaces contain one deterministic `README.md` projection and reject extra content or projection drift.
- `workspace/README.md` is generated deterministically from the operational workspace specification.
- The README is an index/navigation contract only and explicitly preserves one writable authority.
- Fresh-install preflight treats any pre-existing `workspace/` root as a collision and never adopts uncontrolled content.
- Final validation checks path types, exact physical-link targets, local canonical target directories, projection contents and index bytes.
- Legacy top-level authority folders remain forbidden; the operational names exist only below `workspace/`.
- `Agency Status` remains virtual and is never created as a directory.

## 10. Phase 10 boundary

The workspace integration does not change:

- human authority;
- Product Operations lifecycle authority;
- canonical-context promotion;
- client isolation;
- fail-closed behavior;
- Phase 10 connector capability scope;
- pilot state;
- production approval state.

Workspace integration does not elevate the Phase 10 checkpoint. Phase 10 remains bounded at `READY_FOR_CONTROLLED_PILOT_DECISION`: readiness for a separate explicit human decision only, with no production approval and no pilot activation.
