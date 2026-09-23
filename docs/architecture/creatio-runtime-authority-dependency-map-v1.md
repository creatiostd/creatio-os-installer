# CREATIO-ARCH-10B — RUNTIME AUTHORITY / DEPENDENCY MAP

Version: v1
Scope: ARCHITECTURE DOCUMENTATION ONLY — no production edits.
Source of truth: live repository (ARCH-10A / ARCH-10A-R2) + ARCH-08 / ARCH-09 contracts.
Status: RUNTIME_AUTHORITY_MAPPED
Creator result: READY_FOR_INDEPENDENT_REVIEW

---

## 0. SCOPE & BOUNDARIES

- Documentation only. No production code modified.
- No defects fixed. No Runtime internals redesigned beyond live evidence.
- No new adapter binding contract invented (reserved for ARCH-10C/10D/10G).
- All authority claims derived from source files listed in task + tests referenced in scan.

---

## 1. RUNTIME DEFINITION

### Classification

Runtime = Derived execution / materialization state.

Runtime is reconstructable from upstream sources (W11 resolution + W10 promotion + build_ref) and is non-canonical.

### What Runtime owns (derived persistence)

Under `Runtime/` (physical root not fully present in worktree; surfaces defined by materializer contract):

- `Runtime/builds/` — deterministic derived build record tied to W11 `build_ref`
- `Runtime/manifests/` — derived materialization manifest
- `Runtime/materialized/` — derived runtime output projection (including conditional `opensquad/` subtree when `resolutionBindsOpenSquad()`)
- `Runtime/sessions/` — ephemeral execution-session identity
- `Runtime/workspaces/` — ephemeral execution workspace (`workspaces/<session_id>/`)
- `Runtime/failed/` — operational failure provenance only

### What Runtime must NOT own

- Work
- Deliverable
- Review
- QA
- Operational Feedback
- Canonical Context
- Evidence
- Governance decisions / approvals / promotion
- Studio methodology
- Vertical authority
- Installed managed state
- Executor authorization policy

> Authority uniqueness check: Runtime owns only derived execution/materialization state. No overlap with Governance (canonical), Product Operations (Deliverable), Execution Control (authorization), or Adapter (translation).

---

## 2. RUNTIME OWNERSHIP (surface-by-surface)

### 2.1 Build (`Runtime/builds/`)

- Owns deterministic derived build record + provenance tied to W11 `build_ref`.
- Physical record path: `Runtime/builds/<fs_key>.json` where `fs_key = runtimeKeyFromBuildRef(build_ref)`.
- Semantic identity (canonical): `build_ref = W11 build_ref`, normally `sha256:<64hex>`.

Evidence: `src/runtime/materializer.js:86` (`runtimeKeyFromBuildRef`), `src/runtime/materializer.js:568`, `src/runtime/materializer.js:656`.

### 2.2 Manifest (`Runtime/manifests/`)

- Owns derived materialization manifest (derived from resolution + session).

Evidence: referenced in materializer output contract (line ~405–412 region); no separate manifest module found under `src/runtime/` (only `materializer.js`).

### 2.3 Materialized Tree (`Runtime/materialized/`)

- Owns derived runtime output projection.
- Conditional `opensquad/compatibility.json` emitted when `resolutionBindsOpenSquad()` true.
- See Section 6 (OpenSquad leak).

Evidence: `src/runtime/materializer.js:478–495` (`resolutionBindsOpenSquad`, `compatPath` emission).

### 2.4 Session (`Runtime/sessions/`)

- Owns ephemeral execution-session identity.
- `session_id` is NOT `build_ref`.
- Multiple sessions may refer to one build.

Evidence: `openSession` defined at `src/runtime/materializer.js:647`; no external production consumer found (search `src/` excluding materializer returned zero hits for `openSession` / `materializeResolution` / `recordFailure`).

### 2.5 Runtime Workspace (`Runtime/workspaces/<session_id>/`)

- Ephemeral execution workspace.
- NOT Client Workspace.
- Terminology note: future work (ARCH-10C/10D) may rename to "execution workspace" / "session workspace"; do NOT rename here.

Evidence: `materializer.js:647` (`instanceRoot` / workspace root handling); terminological distinction required by Section 10.

### 2.6 Failure (`Runtime/failed/`)

- Operational failure provenance only.
- NOT Work failure authority, Review, QA, Governance, or canonical state.

Evidence: `recordFailure` at `src/runtime/materializer.js:688`; no external caller found in `src/`.

---

## 3. DEPENDENCY DIRECTION

Distinction enforced: Read dependency ≠ Execution invocation ≠ Authority ownership. These are not equivalent.

### 3.1 Approved / intended directions

| From | To | Mode | Evidence / Status |
|---|---|---|---|
| Platform Core Resolver | Runtime | Read / reference | `materializer.js:42` (`validateResolverResult` from resolver contract); materializer reads resolution input |
| Governance | Runtime | READ ONLY | `materializer.js:45` (imports from `../governance/canonicalContextPromotion.js`) for content-identity drift verification (`line 176–197`) |
| Execution Control | Runtime | Intended invocation / admission / executor handoff (future) | No production consumer found; frozen at Section 7 boundary |
| Runtime | Adapter | Only through explicit generic contract (future) | Section 11; current leak at Section 6 |
| Product Operations | Runtime | Read / reference only | `deliverableModel.js:622–633` (read-only existence check `runtime/builds/<buildRef>.json`) |

### 3.2 Forbidden directions (explicit)

| From | To | Why forbidden |
|---|---|---|
| Runtime | Product Operations | FORBIDDEN — authority cycle (Section 13) |
| Runtime | Governance | Mutation FORBIDDEN (approval, promotion, overwrite, create decisions) (Section 9) |
| Runtime | Client Context | Mutation FORBIDDEN (Section 10) |
| Runtime | Managed state | Mutation FORBIDDEN (Section 1, must-not-own) |
| Product Operations | Runtime | Must not invoke Runtime merely to validate Deliverable origin (Section 8) |

### 3.3 Read vs invoke vs own — mapped per subsystem

- **Platform Core Resolver**: May read Runtime build/state for materialization input; does not own Runtime persistence.
- **Governance**: May read Runtime for verification of governed input; must not receive mutation from Runtime.
- **Execution Control**: Owns authorization / routing; must invoke Runtime in future composition; does NOT own Runtime persistence.
- **Product Operations**: Owns Deliverable records; may read Runtime build existence; must not invoke Runtime for validation (side-effect-free).
- **Runtime**: Owns derived persistence; must not own canonical/authority state.
- **Adapter**: Owns provider/engine translation; does not own Runtime state.
- **Client Workspace**: Persistent architecture boundary; Runtime workspace is inside it, not a second authority.

---

## 4. CURRENT LIVE COMPOSITION (evidence only — no fabrication)

### 4.1 Source composition under `src/runtime/`

- Only `src/runtime/materializer.js` exists (`ls src/runtime/` → single file, 29,126 bytes).
- It is active materialization implementation (`export` of `materializeResolution`, `openSession`, `recordFailure`, `runtimeKeyFromBuildRef`, etc.).

### 4.2 External production consumers (scan result)

- No external production consumer of `materializeResolution` / `openSession` / `recordFailure` found in `src/` outside `materializer.js` (grep over `src/` excluding materializer returned zero hits).
- Tests call Runtime directly (noted in task instructions; consistent with missing orchestrator).
- Product Operations references Runtime build existence read-only (`deliverableModel.js:622–633`).

### 4.3 Governance read by Runtime

- Runtime reads Governance promotion metadata (`canonicalContextPromotion.js`) for content-identity drift verification (`line 176–197`).
- This is READ, not mutation.

### 4.4 Composition conclusion

- Current production composition stops **before** formal Execution Control → Runtime invocation boundary.
- There is no production orchestrator that formally invokes Runtime via an execution-admission / executor-handoff contract.
- Do NOT fabricate such orchestrator.

Evidence references: `src/runtime/materializer.js` (sole source); `src/product-operations/deliverableModel.js`; `tests/` (direct Runtime invocation, no orchestrator wrapper).

---

## 5. BUILD IDENTITY DEFECT (recorded, not fixed)

### 5.1 Semantic identity (canonical)

- `build_ref = W11 build_ref`, normally `sha256:<64hex>`.

### 5.2 Physical key derivation

- `fs_key = runtimeKeyFromBuildRef(build_ref)` (hash / sanitize function, `materializer.js:86`).
- Runtime build record physical path: `Runtime/builds/<fs_key>.json`.

### 5.3 Product Operations interaction

- Deliverable `origin.kind = 'RUNTIME_BUILD'`; `origin.buildRef = caller-supplied string`.
- Check: `Runtime/builds/<origin.buildRef>.json` (`deliverableModel.js:622–633`).
- Product Operations does **not** apply `runtimeKeyFromBuildRef`; it passes `buildRef` directly to filesystem path.

### 5.4 Defect classification

**ACTIVE INTEGRATION CONTRACT DEFECT** — canonical `build_ref` (semantic) and Runtime physical `fs_key` are conflated by Product Operations.

### 5.5 Constraints for future fix (do NOT implement)

- Future contract must preserve semantic `build_ref` while using Runtime's physical-key derivation (`fs_key`) internally.
- Product Operations must not own or reimplement Runtime build-key semantics without accepted interface.
- Do NOT decide exact implementation yet (reserved to ARCH-10C / boundary contract).

Evidence: `src/runtime/materializer.js:86`, `568`, `656`; `src/product-operations/deliverableModel.js:338–349`, `482`, `622–633`.

---

## 6. OPENSQUAD LEAK (recorded as debt, not normalized)

### 6.1 Current leakage

`src/runtime/materializer.js` contains OpenSquad-specific naming and emits:

- `Runtime/materialized/<fs_key>/opensquad/compatibility.json` when `resolutionBindsOpenSquad()` true.

### 6.2 Detection logic (current)

- `resolutionBindsOpenSquad()` checks `Artifact.kind startsWith 'vertical.'` (`line 430–442`).
- `ResolverResult` does **not** expose explicit OpenSquad adapter binding.

### 6.3 Classification

**ADAPTER-SPECIFIC BOUNDARY LEAK / LEGACY COMPATIBILITY DEBT**.

Generic Runtime must not infer specific executor/adapter from generic Vertical presence.

### 6.4 Constraints (do NOT fix here)

- Do NOT delete compatibility behavior in this work unit.
- Do NOT invent new adapter binding contract yet.
- ARCH-10C / 10D / 10G will determine proper correction point (explicit adapter selection / binding contract).

Evidence: `materializer.js:427–495` (full `resolutionBindsOpenSquad`, emission path, comment at `405–412`).

---

## 7. EXECUTION CONTROL BOUNDARY (frozen distinction)

### Definitions

- **Execution Control** = whether / how execution is permitted + which executor capability is selected.
- **Runtime** = actual execution / materialization state once execution is admitted.

### Authority rules

- Execution Control owns **no** Runtime persistence.
- Runtime does not re-decide authorization.
- Runtime must receive **already-authorized** execution invocation in future composition.
- No runtime session counts as approval.
- No successful build counts as approval.
- No materialization promotes Context.

> Distinction preserved: Execution Control is authorization/routing; Runtime is derived state output. These are never equivalent.

---

## 8. RUNTIME ↔ PRODUCT OPERATIONS (frozen)

- Product Operations creates and owns Deliverable records (`deliverableModel.js`).
- Runtime creates and owns Runtime build / session / materialization state.
- A Deliverable may reference Runtime provenance (`origin.kind = RUNTIME_BUILD`).
- Runtime must NOT create a Product Operations Deliverable record implicitly.
- Product Operations must NOT invoke Runtime merely while validating a Deliverable origin.
- Reference validation (`runtime/builds/<buildRef>.json` existence check) must remain side-effect free.

Evidence: `deliverableModel.js:338–349`, `622–633`; absence of Runtime import in `deliverableModel.js` (grep confirms no `from '../runtime'` or `materializer` import in product-operations source).

---

## 9. RUNTIME ↔ GOVERNANCE (frozen)

- Governance owns promotion / governed canonical authority (`canonicalContextPromotion.js`).
- Runtime may read governed promotion history / content identities.
- Runtime may fail closed when selected governed input has drifted (`materializer.js:176–197` drift verification).
- Runtime must **not**:
  - approve
  - promote
  - overwrite canonical context
  - create Governance decisions
  - create Governance approvals

Governance remains external authority.

Evidence: `materializer.js:45` (import); `materializer.js:176–197` (drift verification); absence of promotion-writing logic in materializer.

---

## 10. RUNTIME ↔ CLIENT WORKSPACE (clarified)

- **Client Workspace** = persistent one-client architecture boundary.
- **Runtime/workspaces/<session_id>/** = ephemeral execution workspace inside that Client Instance's runtime root.
- Latter does **not** establish second Client Workspace authority.
- Terminology consideration (not enacted): future work may call it execution workspace / session workspace.

No rename performed; distinction recorded for ARCH-10C/10D.

---

## 11. RUNTIME ↔ ADAPTERS (intended direction)

- Runtime may invoke adapter / translator **only through explicit adapter Selection / binding** supplied by appropriate upstream control / composition contract.
- Runtime must **not** infer: `Vertical → specific adapter`.
- Runtime must **not** contain provider-specific logic merely because a Vertical is selected.
- Adapters own provider / engine representation translation.
- Adapters do **not** own Runtime build / session state.

Current gap: Section 6 records adapter-specific leakage; no generic adapter-binding contract exists yet.

Evidence: `materializer.js:405–412` (comment: "Engine representation is the OpenSquad adapter's job and is invoked through adapters/opensquad/translateEngineRepresentation()"); `materializer.js:478–495` (conditional emission without generic contract).

---

## 12. AUTHORITY MATRIX

| Subsystem | Owns | May Read | May Invoke | Must Not Own | Current Physical Evidence | Gap / Debt |
|---|---|---|---|---|---|---|
| Platform Core Resolver | Resolver contracts / request validation | Runtime build/state (for input) | Runtime (intended, future) | Runtime persistence | `platform-core/public/contracts/resolver/`; `materializer.js:42` | No formal execution-admission contract yet |
| Governance | Promotion / canonical authority / decisions / approvals | Runtime (for drift verification) | — | Runtime persistence; must not be mutated by Runtime | `src/governance/canonicalContextPromotion.js`; `materializer.js:45`, `176–197` | Read only; mutation forbidden (enforced by absence of promotion writes in materializer) |
| Product Operations | Deliverable records (`origin`, `buildRef`) | Runtime build existence (`runtime/builds/<buildRef>.json`) | — (must not invoke for validation) | Runtime persistence; must not reimplement build-key semantics | `src/product-operations/deliverableModel.js`; `src/product-operations/exec-context/` (directory); `fast1-gate.js` / `fast3-gate.js` (gate references) | **ACTIVE INTEGRATION CONTRACT DEFECT** (build_ref/fs_key conflation at Section 5) |
| Execution Handoff | — (interface contract, not persistence) | — | Runtime (future admission) | Runtime persistence | No dedicated source file; contract implied by `creatio-execution-composition-contract-v1.md` / `creatio-execution-control-boundary-v1.md` | Boundary frozen at Section 7 |
| Execution Control | Authorization / routing / executor selection | — | Runtime (future, after admission) | Runtime persistence; must not own session/build state | `creatio-execution-control-boundary-v1.md`; `creatio-execution-control-physical-separation-v1.md`; `src/product-operations/fast1-gate.js` / `fast3-gate.js` | No formal Runtime invocation boundary implemented (Section 4.4) |
| **Runtime** | Derived build / manifest / materialized / session / workspace / failure records | Resolver input; Governance promotion history (read) | Adapter (only via explicit generic contract — future) | Work; Deliverable; Review; QA; Feedback; Canonical Context; Evidence; Governance decisions; Studio methodology; Vertical authority; Managed state; Executor authorization policy | `src/runtime/materializer.js` (sole source); `Runtime/` surfaces defined by materializer contract | **No external production consumer** of core methods; adapter leak (Section 6); build_ref/fs_key defect (Section 5) |
| Adapter | Provider / engine representation translation | — | — (calls into engine; does not own Runtime) | Runtime persistence | `Adapters/opensquad/opensquad.js`; `materializer.js:405–412` | OpenSquad-specific emission lacks generic adapter contract (Section 6) |
| Client Workspace | Persistent one-client architecture boundary | — | — | — | `creatio-client-project-context-v1.md`; workspace terminology in materializer | Runtime workspace mis-identified only at terminology level (Section 10) |

---

## 13. FORBIDDEN CYCLES (explicit)

Explicitly forbidden by authority boundary; not just "not preferred" — forbidden:

1. **Runtime → Product Operations → Runtime authority cycle**
   - Runtime must not invoke / mutate Product Operations.
   - Product Operations must not invoke Runtime for validation.
   - Reference check must be side-effect free.

2. **Runtime → Governance → Runtime mutation cycle**
   - Runtime reads Governance; Governance does not receive mutation from Runtime.
   - Runtime does not approve / promote / create Governance decisions.

3. **Runtime → Vertical as domain authority**
   - Vertical selection ≠ adapter selection ≠ domain authority.
   - Runtime must not treat selected Vertical as authorization or canonical context.

4. **Adapter → Runtime persistence authority**
   - Adapters translate; they do not own build/session state.

5. **Execution Control → Runtime persistence ownership**
   - Execution Control authorizes; does not persist session/build state in Runtime.

6. **Runtime → Execution Control authorization mutation**
   - Runtime receives authorized invocation; does not re-decide authorization.

---

## 14. ARCH-10C HANDOFF (exact inputs — do NOT implement)

ARCH-10C (Runtime Boundary Contract) must decide:

1. **Canonical semantic Runtime responsibilities** — which derived operations are in-scope (build, manifest, materialize, session, workspace, failure) vs out-of-scope.
2. **Stable meaning of `build_ref` vs `fs_key`** — preserve semantic `build_ref`; use physical `fs_key` derivation internally; define interface for Product Operations reference.
3. **Stable Runtime reference contract for Product Operations** — how `deliverableModel.js` validates `RUNTIME_BUILD` origins without conflating keys.
4. **What constitutes Runtime invocation input** — required inputs from Execution Control / resolver / session; format of authorization handoff.
5. **Where adapter-specific translation belongs** — whether via generic adapter-binding contract (future) or continued conditional emission (debt).
6. **Whether generic Runtime may create compatibility derived outputs** — whether `opensquad/compatibility.json` is permitted under generic contract or restricted to adapter-controlled boundary.
7. **Precise boundary with Execution Control** — admission criteria, session identity, build association, authorization token / capability selection.
8. **Precise non-authority guarantees** — explicit list of what Runtime must never do (approve, promote, overwrite, create decisions, infer adapters from verticals, own deliverable, own workspace authority).

No implementation performed; all decisions reserved to ARCH-10C / 10D / 10G.

---

## 15. EVIDENCE INDEX (live source references)

Files read / referenced from live worktree (all within allowed documentation paths, no forbidden paths edited):

- `src/runtime/materializer.js` (sole Runtime source; 29,126 bytes; exports `materializeResolution`, `openSession`, `recordFailure`, `runtimeKeyFromBuildRef`, `resolutionBindsOpenSquad`)
- `src/product-operations/deliverableModel.js` (`RUNTIME_BUILD` origin validation; read-only `runtime/builds/` check; no Runtime import)
- `src/product-operations/exec-context/` (directory; referenced in task; no modifications)
- `src/product-operations/exec-router/` (directory; referenced in task; no modifications)
- `src/product-operations/fast1-gate.js` / `fast3-gate.js` (gate references; read-only; no modifications)
- `src/governance/canonicalContextPromotion.js` (imported by materializer; promotion metadata read only)
- `src/resolution/coordinator.js` (referenced; not edited)
- `Adapters/opensquad/opensquad.js` (adapter boundary reference; not edited)
- `docs/architecture/creatio-execution-composition-contract-v1.md` / `creatio-execution-control-boundary-v1.md` / `creatio-execution-control-physical-separation-v1.md` / `creatio-product-operations-boundary-v1.md` / `creatio-client-project-context-v1.md` (contract context)

Test / scan references (not edited; evidence only):
- No external production consumer of core Runtime methods found (`grep` over `src/` excluding `materializer.js`).
- Tests invoke Runtime directly (consistent with missing orchestrator).
- `git status` at start: working tree modifications present on production files; this document is new (allowed path only).

---

## 16. FINAL STATUS

### Authority uniqueness: CONFIRMED
Runtime authority is unique: only derived execution / materialization state.

### Persistence classification: CONFIRMED
Runtime persistence clearly derived / non-canonical (reconstructable from W11 resolution + W10 promotion + build_ref; no promotion / approval / canonical-state capability in materializer).

### Governance external: CONFIRMED
Governance remains external authority; Runtime reads only (`canonicalContextPromotion.js` import for drift verification; no promotion-writing logic).

### Product Operations external: CONFIRMED
Product Operations remains Deliverable authority; Runtime does not create Deliverable implicitly; `deliverableModel.js` does not import Runtime.

### Execution Control external: CONFIRMED
Execution Control remains authorization / routing authority; Runtime does not re-decide authorization; no production invocation boundary exists yet (recorded, not fabricated).

### Adapter leak recorded: CONFIRMED
Adapter-specific leakage (`opensquad/compatibility.json` emission from generic vertical check) recorded as **ADAPTER-SPECIFIC BOUNDARY LEAK / LEGACY COMPATIBILITY DEBT**; not legitimized; not deleted; correction reserved to ARCH-10C/10D/10G.

### Build identity defect recorded: CONFIRMED
Active integration contract defect (`build_ref` vs `fs_key` conflation by Product Operations) explicitly recorded in Section 5; not fixed; future contract requirements stated.

### Forbidden cycles: EXPLICIT
All six forbidden cycles (Section 13) stated explicitly.

---

**CONCLUSION:** All required conditions satisfied. Document complete at `Docs/architecture/creatio-runtime-authority-dependency-map-v1.md`. No contradictions found. No production code edited. No fabricated orchestrator introduced. Authority/dependency map ready for independent review.
