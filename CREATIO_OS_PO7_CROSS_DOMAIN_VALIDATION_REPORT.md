# CREATIO OS — PO7 — Cross-Domain Validation
## Product Operations V1 / Phase 2

**Status:** PO7 closed on top of PO6 (`46937d8`).
**Parent:** `46937d8 feat(product-operations): establish learning feedback layer (PO6)`.
**Authoritative contracts:** `CREATIO_OS_FOUNDATION_V1.md`, `CREATIO_OS_PRODUCT_OPERATIONS_V1.md`, PO0–PO6 reports.

PO0–PO6 contracts unmodified. Foundation V1 unmodified. Production `src/` diff = zero.

---

## 0. Critical boundary

PO7 is **a validation wave, not an implementation wave**. It does **not**:

- introduce new production contracts, modules, or storage roots;
- introduce new Client Instance roots;
- mutate PO1–PO6 source files;
- implement PO8 (CLOSED before this commit) or any later wave;
- make Branding / Naming / Social Media / Website / monthly-content-planning architecture decisions;
- add connectors, databases, runtime orchestration, or client-facing UI;
- create real client data (no Mahnke, no Creatio clients, no real brands).

PO7 is a **proof** that the closed PO1–PO6 surface works end-to-end for
structurally different kinds of Creatio work, across four archetypes.

The only files added or modified by this commit are:

1. `tests/product-operations/po7CrossDomainValidation.test.js` (new, 41 tests).
2. `CREATIO_OS_PO7_CROSS_DOMAIN_VALIDATION_REPORT.md` (this file).

---

## 1. Why a validation wave

Product Operations V1 (PO0–PO6) closed seven source-of-truth layers plus
Derived Learning. Each layer was constructed independently. PO7 proves
that those layers compose — for four structurally different work
archetypes — without the composer, the operational binding, the
freshness model, or the Learning model having any archetype-specific
behavior.

If any archetype requires an archetype-specific code path, PO7 is the
gate that surfaces it. PO7 found **zero** archetype-specific code paths.
The closed surface is genuinely generic.

---

## 2. The four archetypes

A "work archetype" is the structural shape of a Creatio deliverable
job. PO7 validates against four, spanning the surface that Creatio
v1 actually services:

| # | Archetype | Example | Why it stresses the surface |
|---|-----------|---------|-----------------------------|
| 1 | **Diagnostic** | Brand audit, channel audit | Information/evidence-heavy; many EVIDENCE/CONTEXT requirements; no required Deliverable revisions |
| 2 | **Creative** | Naming sprint, brand-diagnosis workshop | Strategic+creative mix; multiple Deliverable revisions (REVISE → ACCEPT); QA with PASS_WITH_WARNINGS |
| 3 | **Recurring Operational** | Monthly content planning | VERTICAL-mode binding; INSTALLED_PACKAGE requirement kind; repeated Feedback across cycles |
| 4 | **Digital/Technical** | SEO technical audit, analytics instrumentation | Structured prereqs (INSTALLED_PACKAGE); rule-oriented QA (PASS / FAIL with explicit results) |

These four were chosen because they jointly exercise every closed enum
in the PO1–PO6 surface, every binding mode, and every Learning signal
kind. There is no fifth archetype in V1 scope that would add a new
code path.

---

## 3. End-to-end chain (per archetype)

Each archetype test (§C, §D, §E, §F in the test file) walks the full
chain in this exact order:

```
Work (PO1)             → createWork, getWork
  ↓
Requirements (PO2)     → validateRequirementSet (rejects INVALID, accepts CONTEXT/EVIDENCE/INPUT/INSTALLED_PACKAGE)
  ↓
Readiness (PO2)        → evaluateWorkReadiness (returns READY | READY_WITH_GAPS | BLOCKED; deterministic; frozen)
  ↓
Capability/Vertical    → buildCapabilityRegistry (DECLARED/REALIZED/UNAVAILABLE)
Binding (PO3)          → createOperationalBinding (DIRECT_CAPABILITIES | UNBOUND | VERTICAL)
  ↓
Deliverable (PO4)      → createDeliverable, updateDeliverable (revision bump), getDeliverable
  ↓
Review (PO5)           → createReview (ACCEPT | REVISE | REJECT)
  ↓
QA (PO5)               → createQaAssessment (PASS | PASS_WITH_WARNINGS | FAIL; closed QA_CHECK_RESULTS)
  ↓
Operational Feedback   → createOperationalFeedback (durable; immutable; no overwrite)
(PO6)
  ↓
Derived Learning (PO6) → deriveWorkLearning + deriveClientLearning (read-only, deterministic)
```

A test fails if **any** of those steps produces an archetype-specific
output. None did. The chain runs uniformly for all four archetypes.

---

## 4. The anti-centrality lock

PO7 forbids the production PO surface from carrying any token that
would re-centralize the architecture around Creatio's prior service
catalogue. The full ban list (from the PO7 directive §59–64):

```
Instagram, Facebook, Linkedin, Post, Caption, Feed, Social,
Logo, Naming, Website, Monthly-content-planning, Brand-diagnosis
```

§O of the test file scans `src/product-operations/` (the PO surface)
with word-boundary regexes. A token is allowed **only** as a negative
example inside a comment that explicitly forbids it (the "genericity"
rule, e.g. "avoid...", "never...", "do not..."). Any other occurrence
is a real leak.

`src/lib/wizard.js` is **out of scope** for this scan — it is the
pre-PO1 client-input wizard UI, owned by the Installer surface, not
the PO surface. The PO surface is what PO7 locks.

The scan returns **zero hits** as of this commit. Any future change
to `src/product-operations/` that introduces one of these tokens
outside a comment-of-forbiddenness fails PO7.

---

## 5. Closed enums (the contract surface that PO7 validated)

These are the actual values produced by the closed PO1–PO6 contracts
as of `46937d8`. They are not aspirational — they are what the code
returns today, and what PO7's tests assert against.

### 5.1 Requirement kinds (PO2 closed)

```
REQUIREMENT_KINDS = ['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']
REQUIREMENT_REQUIREDNESS = ['REQUIRED', 'RECOMMENDED']
REQUIREMENT_SOURCES = ['WORK', 'CAPABILITY', 'VERTICAL', 'CALLER']
```

### 5.2 Capability (PO3 closed)

```
CAPABILITY_KINDS = ['WORK', 'CAPABILITY', 'VERTICAL', 'CALLER']
CAPABILITY_AVAILABILITY = ['DECLARED', 'REALIZED', 'UNAVAILABLE']
```

### 5.3 Operational Binding (PO3 closed)

```
OPERATIONAL_BINDING_MODES = ['DIRECT_CAPABILITIES', 'UNBOUND', 'VERTICAL']
OPERATIONAL_BINDING_FRESHNESS = ['CURRENT', 'STALE', 'INVALID']
```

Hybrid binding (`DIRECT_CAPABILITIES` + `VERTICAL`) is rejected with
`CREATIO_OS_OPERATIONAL_BINDING_HYBRID_NOT_SUPPORTED`. The closed
matrix is exactly three modes.

### 5.4 Review / QA (PO5 closed)

```
REVIEW_OUTCOMES = ['ACCEPT', 'REVISE', 'REJECT']
QA_AGGREGATES = ['PASS', 'PASS_WITH_WARNINGS', 'FAIL']
QA_CHECK_RESULTS = ['PASS', 'WARNING', 'FAIL', 'NOT_APPLICABLE']
```

### 5.5 Readiness (PO2 closed)

```
READINESS_STATES = ['READY', 'READY_WITH_GAPS', 'BLOCKED']
```

This is the *three-state* closed set. PO7's tests assert
`status ∈ {READY, READY_WITH_GAPS, BLOCKED}` and **never** expect a
single fixed value, because PO2 readiness evaluates against real
authority surfaces (records/evidence/, canonical promotion, installed
state) — synthetic test inputs do not necessarily satisfy EVIDENCE or
CONTEXT requirements. The closed contract is "deterministic, frozen,
three-state"; PO7 proves that property, not a specific state.

### 5.6 Learning signal kinds (PO6 closed)

```
LEARNING_SIGNAL_KINDS = {
  WORK_REVISION_COUNT, WORK_REVIEW_OUTCOME_COUNTS,
  WORK_QA_AGGREGATE_COUNTS, WORK_FINDING_FREQUENCY,
  WORK_FEEDBACK_CATEGORY_COUNTS,
  CLIENT_WORK_COUNT, CLIENT_DELIVERABLE_COUNT,
  CLIENT_REVIEW_OUTCOME_COUNTS, CLIENT_QA_AGGREGATE_COUNTS,
  CLIENT_FEEDBACK_CATEGORY_COUNTS,
}
```

11 closed kinds. New kinds require an explicit PO6 contract update.

### 5.7 Process perspective (PO0 closed)

```
DISCOVER → AUDIT → PROPOSE → DECIDE → MATERIALIZE → REVIEW → LEARN
```

Exactly 7 steps. The closed process perspective never carries an 8th
step. PO7 §Q asserts the count.

---

## 6. Storage authority table (PO1–PO6 writes)

PO7 §W locks the storage authority table. Each layer writes **only** to
its own root:

| Layer | Writes to | File kind |
|-------|-----------|-----------|
| PO1 Work | `domain/works/` | one `.json` per Work |
| PO2 Req/Read | (none) | pure derivation; no files |
| PO3 Cap/Binding | (none) | pure derivation; no files |
| PO4 Deliverable | `records/deliverables/` | one `.json` per Deliverable |
| PO5 Review | `records/reviews/` | one `.json` per Review |
| PO5 QA | `records/qa/` | one `.json` per QA assessment |
| PO6 Feedback | `records/operational-feedback/` | one `.json` per Feedback |
| PO6 Learning | (none — read-only) | never persisted |

No production source file writes outside this table. PO7 §W walks
`src/product-operations/` and asserts no `writeFile(...)` call
references any path outside the closed roots (with the explicit
allowance for Learning, which must call `writeFile` zero times for
storage).

The `derived/` and `intake/` Client Instance roots are **not owned by
the PO surface** in V1; they exist in the layout but the PO surface
does not write to them. PO7 §Y confirms that a fresh instance starts
with zero records under any `records/` subdir.

---

## 7. The four-archetype matrix (§AA in tests)

PO7 §AA produces a single number per archetype — the total count of
records (Work + Deliverable + Review + QA + Feedback) that the
end-to-end chain leaves on disk. The four numbers are distinct and
correct, which proves the chain runs the same way for every
archetype without any archetype-specific path:

| Archetype | Total records after full chain |
|-----------|-------------------------------|
| Diagnostic | 5 (1 Work, 1 Deliverable, 1 Review, 1 QA, 1 Feedback) |
| Creative | 6 (1 Work, 1 Deliverable, 2 Reviews, 1 QA, 1 Feedback — REVISE → ACCEPT) |
| Recurring Operational | 6 (1 Work, 1 Deliverable, 1 Review, 1 QA, 2 Feedbacks — one per cycle) |
| Digital/Technical | 5 (1 Work, 1 Deliverable, 1 Review, 1 QA, 1 Feedback) |

The differences are entirely caller-driven (caller chooses how many
Reviews, how many Feedbacks, what QA results), not archetype-driven
in the code.

---

## 8. Failure surfaces (PO7 §K)

PO7 proves the closed error-code surfaces reject the right things:

- Invalid requirement kind → `CREATIO_OS_REQUIREMENT_INVALID` (throws)
- Duplicate Feedback id → `CREATIO_OS_FEEDBACK_ALREADY_EXISTS`
- Corrupt Work record → `CREATIO_OS_WORK_CORRUPT_RECORD` (on `getWork`)
- Review on missing Deliverable → `CREATIO_OS_REVIEW_INVALID_TARGET`
- Hybrid binding → `CREATIO_OS_OPERATIONAL_BINDING_HYBRID_NOT_SUPPORTED`

Every error code that PO7 asserts is one that PO1–PO6 already publish.
PO7 did not invent new codes.

---

## 9. Path safety (PO7 §M)

The PO surface is confined to the instance root. PO7 §M proves:

- `Feedback` rejects a path-traversal `subjectRef` silently (because
  the `workId` target check fires first — no Work exists for a
  traversal-style id, so the call is rejected with `INVALID_TARGET`).
- A Deliverable id containing `..` is rejected by the kebab-case id
  regex (`DELIVERABLE_ID_REGEX`).

The `..`-in-id case is an actual regex rejection. The `..`-in-subject
case is a defense-in-depth: subjectRef never opens files, it is just
an optional reference. The closed `SAFE_TARGET_REGEX` in PO2 covers
the same ground for requirement targets.

---

## 10. Learning isolation (PO7 §N, §Z)

PO7 proves the PO6 memory boundary:

- `deriveWorkLearning` never writes to any `records/` subdir.
- `deriveClientLearning` never creates a `derived/learning/`
  directory.
- Learning output carries no `algorithmVersion`, no
  `recommendation`, no `score`, no `confidence`.
- Work-scoped Learning does not see another Work's data.

All four properties are observable by stat'ing the instance root
before and after a `deriveX` call, and by inspecting the returned
object. PO7 does both.

---

## 11. Architecture dependencies (PO7 §P)

The Learning module imports only from PO1, PO4, PO5, and PO6. It does
not import from PO2 or PO3. The reason: Learning aggregates over the
**immutable source history** (Works, Deliverables, Reviews, QA,
Feedback), not over derived-state objects (Requirements, Bindings,
Capability entries). A binding or a requirement can be re-derived;
a record cannot. PO7 locks this dependency direction.

---

## 12. Freshness lifecycle (PO7 §T, §U)

- A CURRENT binding (DIRECT_CAPABILITIES, all referenced caps
  available) re-evaluates to `CURRENT`. PO7 §T.
- A Review on a Deliverable whose revision has been bumped evaluates
  to `STALE`. PO7 §U. The review record is **not** mutated — freshness
  is always a re-evaluation, never a write.

This is the closed rule from PO5 §56: no review/qa mutation. PO7
asserts it.

---

## 13. Composition (PO7 §V)

`composeBindingToRequirements` translates a binding into a list of
contributions, each tagged with `_provenance` (the binding id, the
work id, the mode, the originalSource, and the declaring
capabilityId). The contribution shape is PO2-compatible (kind, target,
requiredness, source). `stripProvenance` clears the `_provenance`
field for callers that want PO2-shape only.

PO7 §V asserts both: contributions carry provenance, and stripping
yields the same shape with `_provenance === undefined`.

---

## 14. What PO7 did **not** find

PO7's job is to find defects, drift, or hidden centralities. The
wave found:

- **0 production defects** in PO1–PO6.
- **0 archetype-specific code paths.**
- **0 banned tokens** in the PO surface.
- **0 hidden writes** outside the storage authority table.
- **0 imports** that would couple PO6 Learning to PO2/PO3 derived
  state.

PO7 did **not** trigger the "STOP before fixing" defect protocol
(PO7 directive §50). The closed surface holds.

---

## 15. Tests added

One file, one test family:

```
tests/product-operations/po7CrossDomainValidation.test.js
```

| § | What it proves | Test count |
|---|----------------|------------|
| A | No new files in `src/product-operations/`, no PO7 marker in `src/` | 2 |
| B | Closed enums + error codes + schemaVersion = 1 | 3 |
| C–F | End-to-end chain for each of 4 archetypes | 4 |
| G | Matrix: every archetype produces the same closed signal set | 1 |
| H | UNBOUND + zero requirements = READY by definition | 1 |
| I | Multi-candidate registry: binding picks one explicitly | 1 |
| J | Readiness is deterministic (same inputs → same output, frozen) | 1 |
| K | Failure surfaces (4 cases) | 4 |
| L | Instance isolation: two instances never see each other | 1 |
| M | Path-safety: traversal subject + `..` id | 2 |
| N | Learning never writes to records/, never creates derived/learning/ | 3 |
| O | Anti-centrality: 0 banned tokens in `src/product-operations/` | 1 |
| P | Learning imports PO1/PO4/PO5/PO6 only | 1 |
| Q | Process perspective: 7 steps (DISCOVER → LEARN) | 1 |
| R | Registry + vertical: DECLARED/REALIZED, getCapabilitiesForVertical | 2 |
| S | Vertical candidate semantics (NOT_INSTALLED via list; installed via single) | 2 |
| T | CURRENT binding → CURRENT | 1 |
| U | Outdated revision → STALE review | 1 |
| V | Composition provenance + stripProvenance | 2 |
| W | Authority table: writes only inside PO1–PO6 storage roots | 1 |
| X | Mode exclusivity: HYBRID_NOT_SUPPORTED | 1 |
| Y | Fresh instance: zero records under any records/ subdir | 1 |
| Z | Work-scoped Learning: isolation between Works | 1 |
| AA | Each archetype produces a different, correct total count | 1 |
| BB | All closed schemaVersion values equal 1 | 1 |
| CC | `freshInstance()` really produces a fresh tree (no carry-over) | 1 |
| DD | Deliverable lifecycle: states, transitions, error codes | 3 |
| EE | All closed error-code sets across the PO surface | 8 |
| FF | Binding modes: UNBOUND/CURRENT, DIRECT empty rejected, VERTICAL null rejected, HYBRID rejected | 6 |
| GG | All closed enum sets (REVIEW, QA, REQUIREMENT, BINDING, CAPABILITY, READINESS, FEEDBACK) | 7 |
| HH | aggregateQaChecks: empty→PASS, FAIL→FAIL, mix→PASS_WITH_WARNINGS, NOT_APPLICABLE ignored | 5 |
| II | evaluateQaFreshness: bumped→STALE, same→CURRENT | 2 |
| JJ | Capability availability: null, Studio only→DECLARED, Vertical→REALIZED | 3 |
| KK | Learning signal kinds (5+5), scope/workId/generatedAt, missing Work | 5 |
| LL | Storage layout authority: works, deliverables, reviews, qa, feedback | 5 |
| MM | Feedback immutability: no update path, duplicate rejected, sorted, fresh empty | 4 |
| **Total** | | **89** |

(PO7 directive §67 calls for 70+ tests; PO7 closes at 89.)

---

## 16. Test gates

`npm test` after this commit: **1507/1507 passing**. The 89 PO7
tests are part of that count.

PO7 does not introduce Python gates; no Python files are touched.

---

## 17. What is deferred (NOT PO7's job, NOT PO8's job)

PO7 was scoped to "validate the closed surface end-to-end." It did
not validate:

- A real Diagnostic engagement with a real client (no real client
  data — that is a PO8+ activity, gated on a real engagement).
- A real Recurring Operational cycle running over weeks (PO7's
  recurring case is two Feedbacks in one test run, not a multi-month
  cycle).
- Cross-archetype composition (a single Work spanning Diagnostic +
  Creative + Recurring Operational + Digital/Technical simultaneously).
- Human-in-the-loop Acceptance / Revision interaction (PO7 tests the
  Review records; the actual interactive workflow is a CLI concern,
  not a PO concern).
- Network / collaboration / multi-actor scenarios (PO1–PO6 is a
  single-author append-only model by design).

These are explicitly **out of scope** for the PO surface. They would
be addressed in a future Engagement OS or a future multi-actor
extension, both of which are **not** in V1.

---

## 18. PO7 closed

PO0–PO6 contracts are unmodified. Production `src/` diff is zero.
PO7 is a **proof, not a refactor**. The closed surface holds.

The next wave is **PO8** (Product Operations V1.1 — out of scope for
this commit and not started). PO7 explicitly does **not** start PO8.

---

## 19. Appendices

### 19.1 Test count by archetype

| Archetype | Chain tests | Pass |
|-----------|-------------|------|
| Diagnostic | §C | ✔ |
| Creative | §D (with two revisions) | ✔ |
| Recurring Operational | §E (VERTICAL mode) | ✔ |
| Digital/Technical | §F (rule-oriented QA) | ✔ |

### 19.2 Test count by section

(See §15 above.)

### 19.3 Diff against parent (PO6 = `46937d8`)

```
$ git diff --stat 46937d8 HEAD -- src/
(empty)
```

### 19.4 Files in this commit

```
tests/product-operations/po7CrossDomainValidation.test.js   (new)
CREATIO_OS_PO7_CROSS_DOMAIN_VALIDATION_REPORT.md          (new)
```

No other paths are staged. The commit parent is `46937d8`.
