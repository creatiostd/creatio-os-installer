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

---

# PO3 CORRECTIVE CLOSE

**Date:** 2026-09-03
**Parent:** `fa1fa72cad4ee3d1c6615ab2a4610953add0a7d0` (PO3 original)
**Commit:** `fix(product-operations): close direct capability readiness boundary (PO3)`
**Status:** CLOSED — PO3 corrective close complete on top of PO3; no
PO0/PO1/PO2 contracts modified.

---

## 15. Original inconsistency

PO3's original `requirementComposition.js` emitted
`{ kind: 'CAPABILITY', target: <capabilityId>, source: 'CAPABILITY' }` to
PO2's readiness aggregator for every Capability bound via
`DIRECT_CAPABILITIES`. PO2's closed Requirement kind set is
`CONTEXT | EVIDENCE | INPUT | INSTALLED_PACKAGE`. PO2 therefore
surfaced every such contribution as `outcome: UNSUPPORTED_KIND`,
reducing readiness to `BLOCKED` even when the Work was fully operable.

This violated the closed responsibility boundary:

- PO3: Capability availability / validity / binding.
- PO2: Operational Requirement satisfaction / Readiness.

Capability availability MUST NOT depend on PO2 understanding
Product Operations Capability semantics. PO2 MUST NOT be changed to
depend semantically on PO3.

## 16. Live-source cause (pre-correction)

```js
// src/product-operations/requirementComposition.js (original, pre-fix)
for (const capId of binding.capabilityIds) {
  contributions.push({
    requirementId: deriveContributionId({ ... }),
    kind: 'CAPABILITY',   // ← CAPABILITY used as a Requirement kind
    target: capId,        // ← Capability id used as Requirement target
    requiredness,
    source: 'CAPABILITY',
    sourceScope,
    ...
  });
}
```

This is the exact pattern the directive forbids: the Capability
identity itself became a PO2 Requirement, and PO2 was forced to
recognize the new vocabulary.

## 17. Corrected responsibility split

| Aspect                          | PO3 owns                          | PO2 owns                          |
|---------------------------------|-----------------------------------|-----------------------------------|
| Capability identity             | yes (binding record, capabilityId)| no                                |
| Capability availability         | yes (DECLARED/REALIZED/UNAVAILABLE)| no                              |
| Operational Requirement kinds   | no — Capability MAY DECLARE them  | yes — closed 4-kind set           |
| Operational Requirement target  | no                                | yes                               |
| Operational Requirement source  | `CAPABILITY` is a provenance      | `source: 'CAPABILITY'` is allowed |
|                                 | class on the declaration;         | (in PO2 closed `REQUIREMENT_SOURCES`|
|                                 | `sourceScope` is preserved        | enum)                             |
| Readiness aggregation           | no                                | yes                               |
| Work / Context / Evidence state | no                                | yes                               |
| Vertical selection              | yes — explicit binding mode       | no                                |

The Capability identity stays in the binding (PO1 work record is
still authority; PO3 owns the binding). A Capability MAY declare
ZERO or MORE closed PO2-shape operational Requirements. Those are
forwarded to PO2 by the composition layer with `source: 'CAPABILITY'`.

## 18. Where the `CAPABILITY` token remains (and where it does not)

| Surface                                     | Token        | Meaning                                  |
|---------------------------------------------|--------------|------------------------------------------|
| `CAPABILITY_KINDS`                          | `CAPABILITY` | Provenance class for the Capability itself (4-kind set: WORK/CAPABILITY/VERTICAL/CALLER) |
| `REQUIREMENT_SOURCES`                       | `CAPABILITY` | Provenance class for the Requirement declarer (4-source set) |
| `OPERATIONAL_BINDING.*.mode`                | (unchanged)  | `DIRECT_CAPABILITIES | VERTICAL | UNBOUND` |
| **PO2 closed `REQUIREMENT_KINDS`**          | **no**       | `CONTEXT | EVIDENCE | INPUT | INSTALLED_PACKAGE` only — `CAPABILITY` is NOT a kind |

`CAPABILITY` is a provenance class, never a Requirement kind.

## 19. Direct mode readiness — fully interoperable

| Scenario                                                            | Result            |
|---------------------------------------------------------------------|-------------------|
| Available Capability + ZERO declared operational Requirements        | Binding emits ZERO Requirements. PO2's `validateRequirementSet([])` returns `[]`. PO2's `evaluateWorkReadiness` for an otherwise-ready Work reaches `READY`. |
| Available Capability + N declared CONTEXT requirements, contexts present | `READY`        |
| Available Capability + N declared CONTEXT requirements, contexts missing | `BLOCKED` (PO2 authority) |
| Available Capability + N declared CONTEXT + INSTALLED_PACKAGE requirements | PO2 evaluates all in closed 4-kind set; result depends on PO2 evidence, not on PO3 |
| DECLARED-only Capability (no Vertical binding) used in DIRECT_CAPABILITIES | Strict mode: INVALID. PO3's `isExecutableCapabilityAvailability('DECLARED')` returns `{ ok: false }`. |
| UNAVAILABLE Capability                                               | Strict mode: INVALID. PO3 `binding.availability === 'UNAVAILABLE'` is rejected. |
| Unknown Capability (not in registry)                                | Strict mode: `INVALID_CAPABILITY_REFERENCE`. Non-strict: tagged as unknown in freshness but binding survives. |

The `DECLARED` state is a Studio/Vertical claim, not fulfillment. A
Capability used for `DIRECT_CAPABILITIES` must be `REALIZED` (the
closed executable availability). PO3 enforces this at the binding
boundary via `isExecutableCapabilityAvailability`; PO2 is never asked
to evaluate the difference.

## 20. Vertical mode — unaffected

VERTICAL mode is unchanged:

- Emits exactly ONE closed Requirement: `{ kind: 'INSTALLED_PACKAGE', target: verticalId, requiredness, source: 'VERTICAL', sourceScope }`.
- This is the closed PO2 shape PO2 already evaluates.
- No new `CapabilityRequirementV2`, no `SkillRequirement`, no `VerticalRequirement2`.

The Vertical candidate `realizedCapabilities` list does NOT cause
PO3 to emit Capability-declared requirements for the Vertical —
that surface is read-only joining and never an authority boundary.

## 21. No PO2 semantic change

PO2 production code is unchanged. Specifically:

- `src/product-operations/requirementModel.js` — closed kinds, sources, shapes preserved.
- `src/product-operations/readiness.js` — `evaluateWorkReadiness` aggregator unchanged.
- `src/product-operations/workStore.js` — Work state unchanged.
- `src/product-operations/contextStore.js` — Context state unchanged.
- `src/product-operations/evidenceStore.js` — Evidence state unchanged.
- `src/product-operations/governance*.js` — Governance unchanged.

PO2 does not learn the `CAPABILITY` kind. PO2's
`validateRequirement` still drops unknown fields (so the
`_provenance` payload from PO3 is invisible to PO2).

## 22. Implementation

### `src/product-operations/capabilityModel.js` (additive)

- `CAPABILITY_EXECUTABLE_AVAILABILITY = Object.freeze(['REALIZED'])` — the closed executable set.
- `UNSUPPORTED_EXECUTABLE_AVAILABILITY` — new error code.
- `UNSUPPORTED_DECLARED_REQUIREMENT_KIND` — new error code.
- `cap.declaresRequirements: Array<{ kind, target, requiredness?, sourceScope? }>` — declared operational requirements. Each `kind` MUST be in PO2 closed set.
- `isExecutableCapabilityAvailability(availability)` — pure gate; non-`REALIZED` returns `{ ok: false, reason }`.
- `validateCapabilityDeclaredRequirements(declarations)` — throws with `err.code = UNSUPPORTED_DECLARED_REQUIREMENT_KIND` on the first unsupported kind (no silent drop per PO3 §17).

### `src/product-operations/requirementComposition.js` (corrective)

- DIRECT_CAPABILITIES emission now reads `options.capabilityDeclarations: { [capabilityId]: { declaresRequirements: [...] } }`.
- A Capability with zero declared operational requirements contributes ZERO Requirements to PO2.
- Each declared Requirement is emitted with `kind ∈ PO2 closed set`, `source: 'CAPABILITY'`, `sourceScope` (from r → decl → capId), and `_provenance = { bindingId, workId, mode, originalSource, declaringCapabilityId }`.
- Unsupported declared kind throws `err.code = CAPABILITY_ERROR_CODES.UNSUPPORTED_DECLARED_REQUIREMENT_KIND` with `err.detail = { capabilityId, declaredKind, closedKinds }`. NO silent drop.
- VERTICAL mode is unchanged (closed INSTALLED_PACKAGE).
- UNBOUND mode is unchanged (zero contributions).
- `stripProvenance` is the explicit seam that drops PO3-internal fields before the result reaches PO2.

## 23. Test surface (53 tests in `requirementComposition.test.js`)

| Suite                                                  | Tests | Coverage |
|--------------------------------------------------------|------:|----------|
| [A] module surface                                     |   4   | closed sets, additive error codes, new exports |
| [B] argument validation                                |   3   | missing/invalid binding; bad requiredness |
| [C] UNBOUND emits zero                                 |   2   | empty + frozen result |
| [D] DIRECT_CAPABILITIES composes PO2-shape Requirements|  10   | zero-decl, declared, source=CAPABILITY, content-addressed id, sort, requiredness default + override, provenance, empty declaresRequirements, mixed map, frozen |
| [E] DIRECT_CAPABILITIES unsupported declared kind      |   4   | non-PO2 kind throws; bogus kind throws; missing target throws; closed PO2 set fully accepted |
| [F] VERTICAL emits INSTALLED_PACKAGE                   |   2   | one contribution with verticalId target; requiredness override |
| [G] composeBindingsToRequirements                      |   6   | empty; non-array throws; aggregates VERTICAL; aggregates DIRECT_CAPABILITIES with declarations; dedup; frozen |
| [H] stripProvenance                                    |   3   | non-array; strips _provenance; keeps PO2-shape fields |
| [I] No new Requirement kinds                           |   2   | DIRECT_CAPABILITIES contributions are PO2 closed; well-formed |
| [J] Pure logic                                         |   2   | no PO2 dependency; deterministic |
| [K] Genericity                                         |   1   | identical surface for two different domain vertical ids |
| [L] §23 A — NO kind: 'CAPABILITY' reaches PO2          |   2   | no contribution has kind='CAPABILITY' across all shapes; every kind in PO2 closed set |
| [M] §23 B+C — zero Requirements is valid               |   2   | empty contribution set; caller can hand [] to PO2 |
| [N] §23 D+J — missing prerequisite = PO2 BLOCKED      |   1   | declared CONTEXT reaches PO2 as CONTEXT-kind; PO2 decides BLOCKED |
| [O] §23 F — binding immutable across re-eval           |   1   | bindingId stable; re-eval deterministic |
| [P] §23 — binding != readiness, binding != work        |   2   | binding never mutated; no readiness tokens in source |
| [Q] §23 N+O — VERTICAL regression                      |   1   | exactly one INSTALLED_PACKAGE per VERTICAL binding |
| [R] §23 L — unsupported declared kind fails deterministic|  2   | throws on first unsupported; detail names capability + kind + closed set |
| [S] §23 M — provenance preserved                       |   1   | declaringCapabilityId + bindingId + mode + workId + originalSource |
| [T] §23 — stripProvenance is the contract seam         |   1   | cleaned contributions are PO2-shape-clean |
| [U] §23 S — idempotent retry                           |   1   | same input → same requirementIds |
| **Total**                                              | **53**| — |

## 24. §24 Semantic scan — `kind: 'CAPABILITY'` reaching PO2

```
$ grep -rn "kind: 'CAPABILITY'" src/product-operations/ --include='*.js' \
    | grep -v "CAPABILITY_KINDS\|//"
src/product-operations/capabilityRegistry.js:398: kind: 'CAPABILITY',
src/product-operations/operationalBinding.js:296: kind: 'CAPABILITY',
src/product-operations/operationalBinding.js:321: kind: 'CAPABILITY',
src/product-operations/operationalBinding.js:328: kind: 'CAPABILITY',
src/product-operations/operationalBinding.js:445: kind: 'CAPABILITY',
src/product-operations/operationalBinding.js:454: kind: 'CAPABILITY',
src/product-operations/operationalBinding.js:474: kind: 'CAPABILITY',
```

All hits are the **Capability** `kind` field (a value from
`CAPABILITY_KINDS`), not a Requirement `kind`. The
`requirementComposition.js` directory of the codebase contains
**zero** emission of `kind: 'CAPABILITY'` as a Requirement. The
composition is now PO2-shape-clean: every emitted kind is in
`PO2_CLOSED_KINDS = ['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']`.

## 25. §25 Anti-centrality scan

```
$ grep -rEn "\b(instagram|facebook|linkedin|monthly-content-planning|\
content-strategy-formulation|design-system-audit|engineering-review|\
design-token-triage|recurring-planning|social-media|content-strategy|\
brand-positioning)\b" src/product-operations/ --include='*.js'
src/product-operations/verticalCandidate.js:42:  //   (e.g. "design-system-audit" or "engineering-review") is built
src/product-operations/verticalCandidate.js:43:  //   the same way as one for "monthly-content-planning".
```

Only 2 hits, both in `//` documentation comments at
`verticalCandidate.js:42-43` (a genericity example). Production code
paths contain **zero** service-specific tokens. Asserted in
`[K] Genericity` and `[I] No new Requirement kinds`.

## 26. Verification gate (current state — post-correction)

```
npm test ......................................... 1178/1178 green
PYTHONDONTWRITEBYTECODE=1 python3 run_w1.py .......    34/34  green
PYTHONDONTWRITEBYTECODE=1 python3 run_all.py ......    13/13  green
find resources/creatio-core \( -name __pycache__ \
  -o -name '*.pyc' \) ...........................      0    clean
```

The PO3 corrective close commit is the only change since
`fa1fa72` (PO3 original). It does **not** amend PO3.

## 27. STOP

PO3 is closed. **DO NOT EXECUTE PO4.**

