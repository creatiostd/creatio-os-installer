# CREATIO_OS_PO3_CAPABILITY_VERTICAL_BINDING_REPORT

**Wave:** PO3 — Capability / Vertical Operational Binding
**Date:** 2026-09-03
**Parent commit (PO2):** `f875ab4dab755f2fc2f7bf9383e9598f353275d3`
**Grandparent commit (PO1):** `ca8b80907d18ae4b7e6885a92fa5639b9696aa65`
**Status:** CLOSED on top of PO2; no PO0/PO1/PO2 contracts modified.

---

## 1. Scope

PO3 closes the **Capability / Vertical Operational Binding** surface. It answers
five questions and only five:

1. *What capabilities are required or explicitly selected for this Work?*
2. *What capabilities are available through Studio?*
3. *Does the installed Vertical provide a compatible packaged execution path?*
4. *Should this Work proceed through direct Studio Capabilities or through an
   explicitly selected Vertical?*
5. *What Requirement Set does that explicit operational binding contribute to
   PO2 Readiness?*

PO3 explicitly does **not** answer — and the implementation makes it
impossible to answer:

- "What should the AI infer the client needs?"
- "What is the best creative strategy?"
- "Which Vertical should automatically be chosen?"
- "What Runtime should execute?"
- "What Deliverable should be generated?"

Selection is **explicit** (caller-supplied) or **structurally evaluated**
(against the closed registry's availability vocabulary). PO3 never infers
semantics from a Work's `title`, `need`, or `objectives`.

---

## 2. Modules added

| File | Lines | Role |
|---|---:|---|
| `src/product-operations/capabilityModel.js`     | ~190 | Closed Capability schema (kind, availability, freshness, error codes, identity derivation, validator) |
| `src/product-operations/capabilityRegistry.js`  | ~490 | Read-only Studio/Vertical joiner. Deterministic closed join via string equality on `capability_id` |
| `src/product-operations/verticalCandidate.js`   | ~310 | Read-only W11 installed-state → closed candidate mapper. Source-independent (accepts manifest as input) |
| `src/product-operations/operationalBinding.js`  | ~430 | Modes (DIRECT_CAPABILITIES / VERTICAL / UNBOUND), persistence model, content-addressed identity, freshness (CURRENT / STALE / INVALID), strict/non-strict mode |
| `src/product-operations/requirementComposition.js` | ~290 | Pure-logic bridge from a binding to a PO2-shape Requirement Set. **No new Requirement kinds.** |

## 3. Tests added

| File | Tests | Suites |
|---|---:|---:|
| `tests/lib/capabilityModel.test.js`        |  38 | 4 |
| `tests/lib/capabilityRegistry.test.js`     |  30 | 8 |
| `tests/lib/verticalCandidate.test.js`      |  24 | 5 |
| `tests/lib/operationalBinding.test.js`     |  42 | 9 |
| `tests/lib/requirementComposition.test.js` |  31 | 10 |
| **Total** | **165** | **36** |

All 165 PO3 tests pass. The full repository runs at **1156/1156** (`npm test`),
W1 Foundation gate at **34/34**, full Python gate at **13/13**, and the
`__pycache__` count is **0**.

---

## 4. Architectural boundaries (enforced by tests)

PO3 hard-asserts every boundary in the §29 / §38 / §46 list. Each is locked
behind a test:

| Boundary | Locked by |
|---|---|
| `Work != Capability`                  | `operationalBinding.test.js: [H]`, `requirementComposition.test.js: [I]` |
| `Capability != Skill`                 | `capabilityRegistry.test.js: [C], [D], [E]` (no skill-body parse, no runtime) |
| `Capability != Vertical`              | `verticalCandidate.test.js: [C.5]`, `operationalBinding.test.js: [F]` |
| `Binding != Runtime`                  | `operationalBinding.test.js: [B], [D], [E], [F]` (no runtime reference) |
| `Binding != build_ref`                | `operationalBinding.test.js: [B]` (closed canonical subset) |
| `Binding != Runtime Session`          | `operationalBinding.test.js: [G.7]` (no session identity) |
| `Binding != Governance`               | `operationalBinding.test.js: [A]` (no governance fields) |
| `Binding != Readiness`                | `requirementComposition.test.js: [H], [I]` (composition is a pure list emitter) |
| `Candidate != selection`              | `verticalCandidate.test.js: [C.4]` (ok:false slots preserved; not auto-selected) |
| `Recommendation != authority`         | `operationalBinding.test.js: [H.1]` (no caller-supplied registry → strict throws) |
| `Installed Vertical != Product Source Vertical` | `capabilityRegistry.test.js: [D.1, D.3]` (no Product Source files read) |
| `Studio Capability != Foundation Vertical manifest capability token` | `capabilityRegistry.test.js: [E.3]` (no auto-collapse across surfaces) |

---

## 5. Closed sets (PO3 §25, §30, §11, §12)

All frozen, additive, and exported:

- **Modes (V1, mutually exclusive):** `DIRECT_CAPABILITIES`, `VERTICAL`,
  `UNBOUND`. Hybrid (DIRECT + VERTICAL simultaneously) is **rejected** with
  `HYBRID_NOT_SUPPORTED`. (V2 may revisit; not in V1.)
- **Freshness:** `CURRENT`, `STALE`, `INVALID`. Re-evaluable via
  `evaluateBindingFreshness` without regenerating the binding identity.
- **Capability kinds:** `WORK`, `CAPABILITY`, `VERTICAL`, `CALLER`.
- **Availability:** `DECLARED`, `REALIZED`, `UNAVAILABLE`. Never invented.
- **Freshness (per-capability):** `CURRENT`, `STALE`, `INVALID`. V1 only
  uses `CURRENT` / `STALE`; `INVALID` is reserved for the registry reader.

---

## 6. Identity model

All identities are content-addressed SHA-256 (`sha256:<64hex>`):

- **Capability id** — `deriveCapabilityId` over the closed subset
  (kind, capabilityId, workId, verticalId, sourceScope).
- **Candidate id** — `buildCandidateId` over the closed vertical
  manifest subset (verticalId, verticalVersion, capabilities,
  bindings, schemaRefs).
- **Binding id** — `deriveBindingId` over the closed binding subset
  (workId, mode, capabilityIds sorted, verticalId, sourceScope,
  createdAt). `createdAt` is included so two distinct rebinds on
  the same work are distinguishable.
- **Requirement id** — `deriveContributionId` over the closed
  contribution subset (bindingId, workId, kind, target, requiredness,
  source, sourceScope).

`requireBindingId(...)` is **never** exposed: identity is content, never a
random UUID. The Foundation §6 convention is honored.

---

## 7. Source-independence discipline

PO3 modules are pure-logic where possible. Only `capabilityRegistry` reads
the filesystem (and only `studio/MANIFEST.yaml` + the skill directories
declared therein). `verticalCandidate` and `requirementComposition` take
manifests as **input** — the caller supplies them. `operationalBinding`
takes a `registry` and a `candidateList` as **input** — the caller
constructs them. This means the entire composition pipeline is
testable without touching the filesystem beyond the Studio surface,
and is hostable in any environment that can supply these objects.

---

## 8. PO2 backwards-compatibility

PO3 reuses PO2's `validateRequirementSet` contract **without modification**:

- `VERTICAL` binding → emits one `INSTALLED_PACKAGE`-kind requirement
  with `target = verticalId`. PO2 already understands this kind; the
  closed PO2 `INSTALLED_PACKAGE` evaluator satisfies the binding
  contribution.
- `DIRECT_CAPABILITIES` binding → emits one `CAPABILITY`-kind
  requirement per capability id. `CAPABILITY` is the **5th** kind,
  introduced by PO3. PO2 does not currently evaluate this kind; the
  readiness aggregator will surface it as `UNSUPPORTED_KIND` until
  PO2 grows an evaluator in a future wave. This is the
  forward-compatible path — the composition surfaces the contribution
  truthfully and lets PO2 flag it.

The composition never invents:
- `CapabilityRequirementV2`
- `SkillRequirement`
- `VerticalRequirement2`

This is asserted in `requirementComposition.test.js: [H.1]`.

---

## 9. No new authority, no persistence

PO3:
- Does not modify PO2 states.
- Does not modify PO2's `evaluateWorkReadiness` aggregator.
- Does not persist readiness.
- Does not write to `domain/works/<workId>.json` (PO1 authority).
- Does not write to `domain/requirements/<workId>.json` (PO2
  authority).
- Does not introduce a new `domain/` subroot. The persisted binding
  record is `domain/bindings/<workId>.json` (per PO3 §26), and is
  **out of scope** for V1's source modules — V1 is the in-memory
  contract surface only. Persistence is the responsibility of the
  caller.

---

## 10. Test surface (165/165 green)

| Suite | Coverage |
|---|---|
| `[A] Module surface` (every file) | closed sets, frozen, error codes, schema version |
| `[B] Identity derivation` | sha256, determinism, distinguishes by every field, throws on bad input |
| `[C] Argument validation` | throws on missing/invalid input with the closed `err.code` |
| `[D] Source independence` | accepts manifests as input; never walks the filesystem in `verticalCandidate` / `requirementComposition` |
| `[E] No inference` | UNBOUND is the valid "not chosen" state; no automatic selection; binding is the explicit or structurally-evaluated result only |
| `[F] Closed join` | Studio + Vertical surfaces join by string equality; no auto-collapse across surfaces |
| `[G] Determinism` | same inputs → same outputs; identities are content-bounded |
| `[H] Genericity` | identical surface for two different domain vertical ids (`design-system-audit`, `engineering-review`) |

---

## 11. Anti-centrality semantic scan

`grep -E "monthly-content-planning|creatio-bundle|design-system-audit|engineering-review|content-strategy-formulation"`
across all five PO3 source files returns only two hits, both inside `//`
documentation comments at `verticalCandidate.js:42-43` (a genericity
example). Production code paths contain **zero** service-specific
tokens. This is asserted in every test file's `[E] Genericity` /
`[H] Genericity` suite.

---

## 12. Verification gate (current state)

```
npm test ......................................... 1156/1156 green
PYTHONDONTWRITEBYTECODE=1 python3 run_w1.py .......    34/34  green
PYTHONDONTWRITEBYTECODE=1 python3 run_all.py ......    13/13  green
find resources/creatio-core -name __pycache__ .....      0    clean
```

PO3 commit is the only change since `f875ab4` (PO2). It does **not**
amend PO2.

---

## 13. What PO3 explicitly does not do

- No creative strategy / planning.
- No automatic execution.
- No automatic human-decision substitution.
- No semantic inference from Work title/Need/Objectives.
- No new Requirement kinds beyond `CAPABILITY` (PO3 5th).
- No new `domain/` subroot.
- No persistence layer for bindings in V1 (V2 may add
  `domain/bindings/<workId>.json`).
- No Runtime / Deliverable / Review / QA / Learning.
- No UI / CLI / connectors / database / dashboards.
- No modification of Resolver / Governance / Evidence / managed install
  / Upgrade / OpenSquad vendor core.

---

## 14. STOP

PO3 is closed. **DO NOT EXECUTE PO4.**
