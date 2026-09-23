# CREATIO-ARCH-08G — CLIENT / PROJECT CONTEXT V1

Status: iteration 0 (live worktree documentation only). Materializes decisions already proven by existing contracts, registry, client workspace evidence, and core-05 context-memory architecture. No redesign; no production edits.

Source of truth: live worktree (`clients/`, `platform-core/public/contracts/`, `docs/architecture/creatio-core-05-context-memory.md`, `resources/creatio-core/registries/`). Not speculative.

Scope gate: ARCHITECTURE_DOCUMENTATION. Production code, tests, Studio, Verticals, clients material, installer, runtime, governance, Product Operations, Platform Core, and existing contracts untouched.

---

## 1. CLIENT WORKSPACE BOUNDARY

Normative (supported by core-05, resolution composition, and live `clients/` evidence):

- **One independent Client Instance = exactly one client.** There is no multi-client aggregation inside a single instance.
- `instanceRoot` (filesystem path of the instance) is the isolation boundary. Resolution, context selection, promotion, and memory retrieval for one `instanceRoot` never pull content from another.
- **No global multi-client registry.** The registry at `resources/creatio-core/registries/` declares layers (`platform-core` → `studio-intelligence` → `vertical` → `client-workspace` → `project` → `task`) but never embeds `clients/` content and never lists clients globally.
- **No cross-client resolution.** `client_workspace_ref` is a path string (`instanceRoot` or relative reference) only; content is never embedded (core-05 isolation policy; `rejected_models: embedded_client_content`).

Evidence / characterization only: `clients/Widelab/` (deliverables, project/, records/, work/) demonstrates the surface of a single isolated instance. It does not define generic architecture; it validates that one instance = one client with its own `work/`, `project/`, `records/`. Widelab-specific references in documentation or standards are acceptable as evidence or exclusions only; runtime/platform behavior must not depend on Widelab-specific semantics.

---

## 2. IDENTITY SEPARATION

Two authorities exist; they must not be collapsed.

| Authority | File / Surface | Authority type | Scope |
|---|---|---|---|
| Technical installation / layout / version metadata | `instance.json` (client instance root) | **Canonical** (installation identity) | How the instance is laid out, installed, versioned |
| Client-owned business identity | `client-identity.json` (client instance root) | **Canonical** (business identity) | Client name, brand, ownership, business classification |

- `instance.json` does not contain business identity. `client-identity.json` does not contain installation layout or version metadata.
- Both reside inside the same `instanceRoot`; they are not merged into a single file and not promoted into `domain/canonical-context/` unless an explicit promotion path writes them.
- No `ClientModel` exists (see Non-Goals). These two files are structural, not a model-backed registry entry.

---

## 3. STORAGE / AUTHORITY CLASSIFICATION

Inside `instanceRoot`, surfaces are classified by durability and authority, not by arbitrary grouping.

| Surface | Classification | Authority / use |
|---|---|---|
| `domain/` | **Durable client / business domain state** (canonical surface reserved) | Client-owned durable state; includes `domain/canonical-context/` (governed truth), `domain/projects/`, `domain/campaigns/`. Not auto-written by Work, Task, Deliverable, agent output, or evidence. |
| `records/` | **Auditable operational / history records** (canonical) | `records/decisions/`, `records/approvals/`, `records/evidence/`, `records/context/candidates/`, `records/context/history/` (promotion records). Governed; promotion requires approval + promotion record (core-05 / promotion-record.contract.js). |
| `managed/` | **Installed managed package snapshots** (canonical / installed) | Installed snapshot of vertical/package content; not derived; not client-authored. |
| `runtime/` | **Derived execution state** (derived, non-authoritative) | Execution artifacts, temporary resolution outputs, derived context, session state. Rebuildable; never promoted to canonical context automatically. |
| `intake/` | **Inbound source material** (source, not canonical) | Incoming source declarations (`repository-source.contract.js`), unprocessed source material, external declarations. Must pass through evidence → decision → candidate → approval → promotion to reach canonical. |
| `derived/` | **Rebuildable / non-authoritative projections** (derived) | Where applicable: projections rebuilt from domain + records + runtime; not authoritative for promotion; not source of truth for canonical context. |

Normative distinctions (must be preserved in documentation and usage):

- **Canonical authority**: `domain/` (governed), `records/` (governed, auditable), `managed/` (installed snapshot), `instance.json` + `client-identity.json` (structural identity).
- **Reserved structural surface**: `domain/projects/`, `domain/campaigns/` — reserved client-owned domain surfaces; not proof of a Platform Project or Campaign entity.
- **Derived state**: `runtime/`, `derived/` — rebuildable; must not be treated as authoritative for promotion or cross-instance sharing.
- **Declarative reference**: `project_ref` / `projectRef`, `campaignRef`, `work_ref` — strings/references only; never embedded content; never create global entities.

---

## 4. CANONICAL CONTEXT

`domain/canonical-context/` is governed client truth.

- **Promotion path (existing, governed; must not be silently replaced):**
  1. `intake/` source / declaration → observation / evidence (`records/evidence/`)
  2. `records/decisions/` (explicit decision)
  3. `records/context/candidates/` (candidate, state `draft`; not canonical)
  4. `records/approvals/` (approval record; `approval.contract.js`)
  5. `records/context/history/` (promotion record binding candidate + approval + target + promoted_at; `promotion-record.contract.js`)
  6. Write to `domain/canonical-context/` (only after steps 1–5 completed; `auto_promote = false` invariant)
- **Automatic promotion is rejected.** `context-candidate.contract.js`: candidates start in `draft`; promotion is separate operation. `rejected_models` include `auto_promotion`.
- **Work / Project / Task / Deliverable / agent output / evidence / generated material never automatically become canonical context.** They may feed the promotion pipeline only through the explicit path above, with approval and promotion record.
- **Only existing governed promotion path may write canonical context.** No new promotion engine (see Non-Goals).

---

## 5. WORK

Work is a first-class operational coordination entity.

- Work owns its own **operational identity**, **intent / Need / Objectives**, **state**, and **references** (to project, task, evidence, deliverables where declarative).
- Work does **not** own:
  - Client canonical context (`domain/canonical-context/`)
  - Project truth (`domain/projects/` is reserved surface; Project is not first-class persisted Platform/Core entity — see §6)
  - Campaign truth (`domain/campaigns/` reserved; Campaign not universal first-class — see §7)
  - Evidence / Governance authority (those live under `records/` with their own promotion/approval paths)
  - Vertical authority (vertical defines capabilities/bindings; does not own client context)
  - Runtime authority (`runtime/` is derived)
  - Deliverable authority (deliverables are outputs / evidence; not authorities over context)
- Work reference (`work_ref`) remains declarative / referential: a Work ID points to a Work record; it does not embed Work content into canonical context.
- Identical Work IDs may exist independently in different `instanceRoots` (client isolation; §10). Work identity is scoped to instance, not global.

---

## 6. PROJECT

**Project is NOT first-class persisted Platform / Core entity in V1.**

- No `ProjectModel`. No `ProjectRepository`. No global Project registry.
- `project_ref` / `projectRef` remains **declarative / referential**: a string reference to a project scope / organizational scope within the client workspace.
- Project is **context-specialization / organizational scope** — a way to group Work / Task / evidence within the client's domain, not a persistent Platform entity with its own storage root outside `domain/projects/`.
- `domain/projects/` remains a **reserved client-owned domain surface** (durable client/business domain state; see §3). Its presence does not prove a Platform Project entity; its absence does not prove platform failure.
- Project references may specialize broader context (`client-workspace` → `project`) only through **explicit reference / provenance** (`explicit_reference`; `precedence_log` in `ResolvedContext`). No silent overwrite.

---

## 7. CAMPAIGN

Campaign is **not promoted to universal first-class Platform entity in V1.**

- `campaignRef` / `campaign_ref` remains **declarative / referential**.
- `domain/campaigns/` remains a **reserved client-owned domain surface** (durable domain state), not proof of a Platform Campaign entity.
- Campaign vocabulary is permitted as domain / vertical specialization; it does not become a universal Platform/Core entity with its own model, repository, or registry.
- Like Project (§6), Campaign specialization of broader context requires explicit reference and provenance; never silent mutation.

---

## 8. ENGAGEMENT

Engagement is domain / vertical vocabulary where useful.

- Engagement is **not a universal Platform / Core entity**.
- No `EngagementModel`.
- No global Engagement registry or storage root independent of client domain surfaces.
- Where a vertical or client domain uses "engagement" as an operational concept (e.g., client engagement scope), it lives inside `domain/` or `work/` references as vocabulary, not as a promoted Platform authority.

---

## 9. CONTEXT PRECEDENCE

Documented existing hierarchy (from core-05 registry + context-memory contract, preserved):

```
Platform-core
  → studio-intelligence
    → vertical
      → client-workspace
        → project   (declarative / referential only)
          → task    (declarative / referential only)
```

Rules (normative where supported by core-05 / contracts):

- More specific context may specialize broader context **only through explicit reference / provenance** (`explicit_reference`; `precedence_log`).
- No silent overwrite. Silent mutation is a `rejected_model` (`silent_mutation` in `rejected_models` per context-memory contract).
- `client_workspace_ref` = path string; content never embedded; resolution for one workspace never silently includes content from another (isolation policy).
- Within-layer tie-break is deterministic (lex + provenance); conflicts between incompatible facts at same layer are represented explicitly (`conflicts[]`) rather than silently resolved.

---

## 10. CLIENT ISOLATION

Isolation is structural and enforced by reference mechanism, not by optional convention.

- **Identical Work IDs** may exist independently in different `instanceRoots`. Work identity is scoped to instance; no global Work registry exists.
- **Identical `projectRef` strings** in different Client Instances do **not** create a global shared Project. Project reference is instance-scoped; `domain/projects/` content is per-instance.
- **Client content never crosses workspace boundary silently.** Resolution must verify `clients/` count = 0 embedded; workspace reference is path only.
- Evidence / observations / decisions / candidates / promotion records inside `records/` belong to the instance and are not exported to another instance automatically.

---

## 11. REAL-WORLD VALIDATION

Evidence / characterization (not architecture definition):

- Existing clients / `clients/Widelab/` material (deliverables, project/, records/, work/) is used as **evidence / characterization** of a single isolated client instance.
- It must **not** define generic architecture: no Widelab-specific production semantics become required; no Widelab-specific contracts become universal.
- Widelab-specific references in documentation / standards used as exclusions or evidence are acceptable (e.g., brand-audit criteria referencing `instanceRoot`); they must not become runtime/platform dependencies.
- Runtime / platform behavior must not depend on Widelab-specific semantics.
- `clients/` is not a registry; counting clients globally is not an architecture operation.

---

## 12. EXPLICIT NON-GOALS

These are deliberate omissions, not gaps to be filled in this iteration. They are already excluded by existing contracts, registry, and scope gates.

- No `ClientModel`.
- No global Client registry (no multi-client aggregation; `instanceRoot` is the boundary).
- No `ProjectModel` V1.
- No `ProjectRepository`.
- No `CampaignModel` V1.
- No `EngagementModel`.
- No automatic canonical-context promotion (promotion gate + promotion record required; `auto_promote = false`).
- No cross-client resolution (client isolation policy; embedded content rejected).
- No Widelab-specific production semantics (Widelab is evidence/characterization only).
- No new runtime authority (`runtime/` remains derived; no new runtime engine).
- No new governance engine (existing approval + promotion record + candidate path preserved; no additional governance layer).
- No redesign of existing contracts (`context-memory.contract.js`, `promotion-record.contract.js`, `approval.contract.js`, `context-candidate.contract.js`, `repository-source.contract.js` preserved).
- No new storage root outside existing surfaces (`domain/`, `records/`, `managed/`, `runtime/`, `intake/`, `derived/`).
- No embedding of Work / Project / Task / Deliverable content into canonical context (references only).
- No promotion of Work / Project / Campaign / Engagement / Deliverable / agent output to canonical context without explicit path.

---

## CANONICAL DIAGRAM — CLIENT INSTANCE SURFACE

```
instanceRoot/  (isolation boundary; one instance = one client)
├── instance.json           [CANONICAL — technical identity]
├── client-identity.json    [CANONICAL — business identity]
│
├── domain/                 [CANONICAL — durable client/business state]
│   ├── canonical-context/  [GOVERNED — explicit promotion only]
│   ├── projects/           [RESERVED SURFACE — not ProjectModel]
│   └── campaigns/          [RESERVED SURFACE — not CampaignModel]
│
├── records/                [CANONICAL — auditable, governed]
│   ├── decisions/
│   ├── approvals/
│   ├── evidence/
│   ├── context/candidates/ [DRAFT — not canonical]
│   └── context/history/    [PROMOTION RECORDS — binding candidate+approval+target]
│
├── managed/                [CANONICAL — installed snapshot]
│
├── runtime/                [DERIVED — executable state; non-authoritative]
│
├── intake/                 [SOURCE — inbound material; not canonical]
│
└── derived/                [DERIVED — rebuildable projections; non-authoritative]
     (where applicable)
```

Notes on diagram:
- `domain/projects/` and `domain/campaigns/` are drawn inside `domain/` as reserved structural surfaces; they are not evidence of Platform entities.
- `work/`, `deliverables/` (when present as client-owned surfaces under instance) are operational surfaces; they feed promotion through `records/` only via explicit path.
- No `clients/` registry node; no global Project / Campaign / Engagement / Work registry shown.

---

## AUTHORITY MATRIX

| Surface / Concept | Canonical authority | Reserved structural surface | Derived state | Declarative reference |
|---|---|---|---|---|
| Client Instance (`instanceRoot`) | Yes (boundary) | — | — | — |
| `instance.json` | Yes (technical identity) | — | — | — |
| `client-identity.json` | Yes (business identity) | — | — | — |
| `domain/` | Yes (durable state) | — | — | — |
| `domain/canonical-context/` | Yes (governed truth) | — | — | — |
| `domain/projects/` | — | Yes | — | — |
| `domain/campaigns/` | — | Yes | — | — |
| `records/` (decisions/approvals/evidence/candidates/history) | Yes (governed, auditable) | — | — | — |
| `managed/` | Yes (installed snapshot) | — | — | — |
| `runtime/` | — | — | Yes | — |
| `intake/` | — | — | — | Source only |
| `derived/` | — | — | Yes | — |
| Work | Operational entity (not canonical context authority) | — | — | `work_ref` |
| Project (as scope) | — | Reserved surface | — | `project_ref` / `projectRef` |
| Campaign (as scope) | — | Reserved surface | — | `campaignRef` |
| Engagement | — | — | — | Vocabulary only |
| Deliverable | — | — | — | Reference / evidence |
| Agent output / generated material | — | — | — | Feeds promotion only via explicit path |

---

## REFERENCES TO EXISTING CONSTITUTIONAL MATERIAL

- `docs/architecture/creatio-core-05-context-memory.md` — context hierarchy, isolation policy (`client_workspace_ref` = path only; embedded content rejected), promotion path (observation → evidence → decision → candidate → approval → promoted; `auto_promote = false`), precedence (`explicit_reference` only), conflicts / stale / superseded representation, contract (`platform-core/public/contracts/context-memory.contract.js`).
- `platform-core/public/contracts/context-candidate.contract.js` — candidate lifecycle (`draft` → promotion separate; not canonical until promoted); `records/context/candidates/`; promotion to `domain/canonical-context/` is separate operation.
- `platform-core/public/contracts/promotion-record.contract.js` — promotion record binds candidate + content identity + approval + target + promoted_at; lives under `records/context/history/`.
- `platform-core/public/contracts/approval.contract.js` — approvals under `records/approvals/`; do not promote by themselves.
- `platform-core/public/contracts/decision.contract.js` — decisions under `records/decisions/`; client-owned.
- `platform-core/public/contracts/repository-source.contract.js` — intake / source declaration; inbound material not canonical.
- `resources/creatio-core/registries/context-memory-registry.yaml` — layer order, `explicit_reference`, zero `clients/` embedded content.
- `docs/architecture/creatio-vertical-operational-profile-v1.md` — vertical does not directly mutate canonical Context; vertical owns Blueprint / State Machine / Workflow / contracts / bindings / optional registries; does not own client context.

---

## VERIFICATION PERFORMED (ITERATION 0 — DOCUMENTATION ONLY)

- File created only at allowed path: `docs/architecture/creatio-client-project-context-v1.md`.
- No edits to forbidden paths: `src/`, `platform-core/`, `product-distribution/`, `studio/`, `verticals/`, `clients/`, `resources/`, `tests/`, `scripts/`, `bin/`, `.git/` untouched.
- Existing contracts inspected but not modified (`context-memory.contract.js`, `context-candidate.contract.js`, `promotion-record.contract.js`, `approval.contract.js`, `decision.contract.js`, `repository-source.contract.js`, `vertical-manifest.contract.js` via profile doc).
- Existing `docs/architecture/` peers read (`creatio-core-05-context-memory.md`, `creatio-vertical-operational-profile-v1.md`) for precedent format and content; no contradiction with this document.
- `clients/Widelab/` inspected only as characterization; no changes made; no Widelab-specific semantics embedded into architecture claims.
- No APIs, schemas, lifecycle states, registries, or storage roots invented; only existing surfaces and references documented.
- No `ProjectModel`, `CampaignModel`, `EngagementModel`, `ClientModel`, global registries proposed; explicitly excluded in §12.
- Normative language used only where existing contracts/registry already enforce (isolation policy, promotion gate, `explicit_reference`, `rejected_models`, layer hierarchy); elsewhere documented as reserved / derived / declarative.

---

*Co-Authored-By: Claude Code <noreply@anthropic.com>*
*🤖 Generated with [Claude Code](https://claude.com/claude-code)*
