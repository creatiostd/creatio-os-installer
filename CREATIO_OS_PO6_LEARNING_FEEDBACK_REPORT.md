# CREATIO OS — PO6 — Learning / Operational Feedback
## Product Operations V1 / Phase 2

**Status:** PO6 closed on top of PO5 (`72d8a74`).
**Parent:** `72d8a74 feat(product-operations): establish review qa layer (PO5)`.
**Authoritative contracts:** `CREATIO_OS_FOUNDATION_V1.md`, `CREATIO_OS_PRODUCT_OPERATIONS_V1.md`.

PO0–PO5 contracts unmodified. Foundation V1 unmodified.

---

## 0. Critical boundary

PO6 establishes two concepts that are **distinct and must remain
distinct**:

1. **Operational Feedback** — explicit durable statement supplied by
   human or system about what happened, what worked, what did not
   work, or what should be reconsidered. Immutable source history.
   Not authority, not Context, not Evidence, not Memory, not Review,
   not QA.

2. **Derived Learning** — read-only, deterministic aggregation over
   the immutable PO1–PO5 source history plus Operational Feedback.
   Recomputed on demand. **Never persisted** in PO6 V1. Never written
   to any storage root. Not authority. Not Context. Not Memory. Not
   Analytics. Not a recommendation engine.

PO6 **does not**:

- mutate Work, Requirement, Readiness, Binding, Deliverable, Review,
  QA, Evidence, Governance, Context, Memory, Managed, or Runtime;
- invent a "success metric", recommendation, ranking, score,
  confidence interval, or "next best action";
- cross Client Instance boundaries (per-instance confinement);
- persist Derived Learning (per §17 / §69 / §72);
- touch `domain/memory/` (classified D — placeholder/deferred; PO6
  does not write there);
- depend on AI, LLM, or any narrative generator.

---

## 1. Why two concepts, not one

The closed PO0 contract (§24) names both and keeps them separate.
Conflating them would either:

- (a) turn raw feedback into a self-modifying memory, or
- (b) turn derived patterns into authoritative Client Context.

Both outcomes are explicitly rejected by the Foundation
architecture-boundary lock and by the W10 Governance discipline.

Therefore PO6 V1 ships **two surface families** with different
authorities, different storage decisions, and different consumers.

---

## 2. Operational Feedback

### 2.1 Definition

Operational Feedback is a **durable, immutable, append-only
source-of-truth record** that an explicit human or system author
has recorded. It records the fact that the feedback exists, plus
its attribution and minimal generic content (a statement, a
caller-supplied category, an optional subject reference).

It does **not** claim the statement is true Client Context. It does
**not** claim the statement is causally correct. It records only
"this feedback was explicitly recorded at this time, attributed to
this (optional) author, attached to this Work, about this subject."

### 2.2 Authority

- **Owner:** the author / caller (the system has no opinion about
  authorship truth).
- **Authority type:** durable source history. Not authoritative about
  any external fact.
- **Writes:** **only** `records/operational-feedback/<feedbackId>.json`
  is created on `createOperationalFeedback`.
- **Reads:** all PO6 reads use the existing PO1/PO4/PO5 read APIs
  (read-only). No PO6 read mutates anything.

### 2.3 Storage

- **Root:** `records/operational-feedback/`
- **Filename:** `<feedbackId>.json`
- **W3 spec:** additive row `{ dir: 'records/operational-feedback', kind: 'empty' }`.
- **W3 init behavior:** mkdir-only on fresh install; lazy-created on
  the first `createOperationalFeedback` call. PO6 is the only writer.
- **Reuse of PO1/PO4/PO5 storage primitives:** path safety, atomic
  write, and JSON I/O reuse the `_reviewQaShared.js` / PO4 / PO5
  patterns verbatim. No new persistence framework.

### 2.4 Identity

Caller-supplied kebab-case `feedbackId`. Validated against the same
regex as PO1/PO4/PO5
(`/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/`).
Duplicate id → `ALREADY_EXISTS`. No overwrite. No update. No delete.

### 2.5 Schema (PO6 V1)

```js
{
  schemaVersion: 1,                 // frozen
  id: '<kebab-case feedbackId>',   // caller-supplied
  workId: '<workId>',               // required
  subjectRef: {                     // optional, source-proven reference
    deliverableId?: '<id>',         // any combination, all optional
    reviewId?: '<id>',
    qaId?: '<id>',
  } | null,
  category: '<caller-supplied string>', // generic, no hardcoded taxonomy
  statement: '<string>',            // required, non-empty
  author: {                         // optional, truthful attribution
    kind: '<string>',               // e.g. 'HUMAN', 'SYSTEM' — caller-supplied
    ref?: '<string>',               // optional caller reference
  } | null,
  createdAt: '<ISO-8601>',          // frozen
}
```

No `updatedAt`. No `state` field. No supersession. No
deletion-allowed flag. Immutability is the contract.

### 2.6 Closed error code set (PO6 §10, §54)

```js
{
  INVALID:           'CREATIO_OS_FEEDBACK_INVALID',
  INVALID_ID:        'CREATIO_OS_FEEDBACK_INVALID_ID',
  NOT_FOUND:         'CREATIO_OS_FEEDBACK_NOT_FOUND',
  ALREADY_EXISTS:    'CREATIO_OS_FEEDBACK_ALREADY_EXISTS',
  INVALID_TARGET:    'CREATIO_OS_FEEDBACK_INVALID_TARGET',  // bad workId / subject ref
  CORRUPT_RECORD:    'CREATIO_OS_FEEDBACK_CORRUPT_RECORD',
  UNSUPPORTED_SCHEMA:'CREATIO_OS_FEEDBACK_UNSUPPORTED_SCHEMA',
}
```

### 2.7 Public API

```
createOperationalFeedback(instanceRoot, input, { now })
getOperationalFeedback(instanceRoot, feedbackId)
listOperationalFeedbacks(instanceRoot)
```

No `updateOperationalFeedback`. No `deleteOperationalFeedback`.

### 2.8 Genericity

- No service-specific category vocabulary. Categories are caller-supplied
  free-form strings. The contract recommends (but does not require)
  generic closed vocabulary, e.g. `PROCESS | INPUT | OUTCOME | QUALITY |
  COLLABORATION`. The choice is the caller's, not PO6's.
- No sentiment analysis. No positive/negative/neutral. Not PO6's
  responsibility.
- No subject-area fields. No vertical-specific fields.
- Generic across the four PO0 archetypes (diagnostic, creative
  project, recurring operational, digital/technical).

### 2.9 Human-only / Runtime-free / Vertical-free

Operational Feedback requires only that a Work exists. A Work does
not require a Runtime, a Vertical, or a Binding to be created (PO1
contract). Therefore Operational Feedback participates in
Learning equally for human-only Works.

### 2.10 Does not become

- **Not Review/QA.** Review and QA are evaluations of an exact
  Deliverable content snapshot (§11, §57 of PO5). Feedback is a
  reflection on Work/process/outcome broader than exact content
  evaluation.
- **Not Evidence.** PO6 writes Product Operations history, never
  Foundation Evidence. Promotion to Evidence requires an explicit
  future flow.
- **Not Canonical Context.** A Feedback statement is not
  authoritative Client truth. Promotion requires W10 Governance.
- **Not Learning.** Feedback is raw; Learning is derived.
- **Not Runtime telemetry.** No durations, no token counts, no
  latency, no cost, no agent tracing.

---

## 3. Derived Learning

### 3.1 Definition

Derived Learning is a **pure, read-only, deterministic
computation** over the immutable PO1–PO5 source history plus
Operational Feedback. It does not have a stable identity in PO6
V1; it is recomputed on each call and the result is a value, not
a record.

It reports **patterns, observations, counts, frequencies** of
historical events. It does not infer causality. It does not
recommend. It does not score. It does not predict.

### 3.2 Authority

- **Owner:** none. Derived Learning is not owned by anyone. It is a
  computation over owner-owned records.
- **Authority type:** **read-only projection**. No writes anywhere.
- **Reads:** Work, Deliverable, Review, QA, Feedback, plus optional
  Binding (if persisted by future caller; PO3 V1 keeps binding
  in-memory, so binding-derived signals are simply absent in V1).
- **Writes:** **none.** No filesystem mutations. No Network I/O.

### 3.3 Persistence

**PO6 V1 does NOT persist Derived Learning.** Per §17, §69, §72:
"Preference: If there is no need for durable identity, keep Learning
derived/on-demand."

`derived/learning/` is **not created**. No new derived root.

Consequences:

- No `derived/learning/<id>.json`.
- No snapshot identity.
- No `algorithmVersion` field (there is no persisted record to
  version).
- No `sourceSetIdentity` field.
- No snapshot freshness.
- Re-derivation is always CURRENT by construction (no snapshot to
  go stale).

### 3.4 Scope

PO6 V1 supports two scopes:

1. `WORK` — derive signals for one Work (and its Deliverables,
   Reviews, QA, Feedback).
2. `CLIENT` — derive signals across all Works of the Client
   Instance.

No `GLOBAL_STUDIO` scope. No cross-client aggregation. Each call
is confined to the supplied `instanceRoot`; the module rejects any
attempt to reference another instance (e.g. another root) through
the standard path-safety primitives.

### 3.5 Signal model (closed)

The Learning API returns a structured value of the shape:

```js
{
  scope: 'WORK' | 'CLIENT',
  workId?: '<workId>',         // present when scope=WORK
  generatedAt: '<ISO-8601>',
  signals: [
    {
      kind: '<signal-kind>',    // see closed signal kind set below
      subject: '<subject>',     // e.g. workId, deliverableId, findingId
      observation: '<string>',  // human-readable, deterministic
      count?: <integer>,        // factual count
      support: [                // source refs (no duplication of records)
        { type: 'work',         id: '<workId>' },
        { type: 'deliverable',  id: '<deliverableId>',
                                contentIdentity?: '<sha256:...>',
                                revision?: <integer> },
        { type: 'review',       id: '<reviewId>' },
        { type: 'qa',           id: '<qaId>' },
        { type: 'feedback',     id: '<feedbackId>' },
      ],
    },
    ...
  ],
}
```

Closed signal kinds (PO6 V1; no new kinds will be added silently):

- `WORK_REVISION_COUNT` — Deliverable revision count for a Work.
- `WORK_REVIEW_OUTCOME_COUNTS` — per-outcome review counts.
- `WORK_QA_AGGREGATE_COUNTS` — per-aggregate QA counts.
- `WORK_FINDING_FREQUENCY` — repeated Finding/criterion identifiers
  across Review/QA.
- `WORK_FEEDBACK_CATEGORY_COUNTS` — caller-supplied category
  frequencies.
- `CLIENT_WORK_COUNT` — total Works in instance.
- `CLIENT_DELIVERABLE_COUNT` — total Deliverables in instance.
- `CLIENT_REVIEW_OUTCOME_COUNTS` — instance-wide review outcome
  histogram.
- `CLIENT_QA_AGGREGATE_COUNTS` — instance-wide QA aggregate
  histogram.
- `CLIENT_FEEDBACK_CATEGORY_COUNTS` — instance-wide category
  histogram.

No new signal kinds may be added without an explicit contract
update.

### 3.6 Determinism

- Same source history → same Learning result.
- Order of source enumeration is fixed (sorted ids).
- No timestamps in the semantic output (generatedAt is descriptive,
  not semantic).
- No random ids, no UUIDs, no filesystem-order-dependent reads.

### 3.7 No subjective confidence

- No `confidence: 0.0..1.0` field.
- Factual counts are present (`count: N`) where they exist.
- No "this is more important" scoring.

### 3.8 No recommendation

The Learning API never returns:

- `recommendCapability`
- `recommendVertical`
- `recommendStrategy`
- `bestWorkflow`
- `nextBestAction`
- `aiSuggestion`

### 3.9 Vocabulary

PO6 uses the words "signal", "observation", "pattern", "support"
intentionally to make the derivation explicit. It does not use
"insight", "truth", "rule", "policy", "decision" — those terms
imply authority that Derived Learning does not have.

---

## 4. Learning ≠ Memory ≠ Context ≠ Evidence ≠ Review ≠ QA (locked)

| Concept | Owner | Storage | Authority | V1 status |
|---|---|---|---|---|
| Work | `STUDIO_MANAGED` | `domain/works/` | coordination (not authority) | PO1 |
| Deliverable | `PRODUCT_OWNED` | `records/deliverables/` | authoritative artifact | PO4 |
| Review | `STUDIO_MANAGED` | `records/reviews/` | judgment (not authority) | PO5 |
| QA | `STUDIO_MANAGED` | `records/qa/` | rule check (not authority) | PO5 |
| Operational Feedback | caller (truthful attribution) | `records/operational-feedback/` | source history (not authority) | **PO6** |
| Derived Learning | none | **none (V1)** | derived (not authority) | **PO6** |
| Canonical Context | `CLIENT_OWNED` (governed) | `domain/canonical-context/`, `records/context/` | **authoritative** | W10 only |
| Client Memory | not yet classified | `domain/memory/` | placeholder/deferred (D) | not yet |
| Foundation Evidence | Foundation | `records/evidence/`, `intake/`, `derived/evidence-index/`, `records/annotations/` | Foundation | W9 only |
| Runtime Build | `RUNTIME` | `runtime/builds/`, `runtime/manifests/`, etc. | derived, non-authoritative | W12 |

No row of this table may be conflated with another. PO6 enforces
this at the implementation level: it does not write to any of the
authoritative rows, and it does not read from any path that is not
already accessible to PO1–PO5.

---

## 5. Domain/memory classification

| Classification | Meaning | PO6 result |
|---|---|---|
| A. AUTHORITATIVE_GOVERNED_MEMORY | W10-style authority | not present in `domain/memory/` (no W10 contract) |
| B. DURABLE_HISTORICAL_MEMORY | append-only client memory | not present (no schema) |
| C. DERIVED_MEMORY_PROJECTION | computed projection | not present (no derivation) |
| D. PLACEHOLDER / DEFERRED | mkdir-only, no writer | **D — confirmed** |
| E. SEMANTICALLY_AMBIGUOUS | ambiguous authority | not present |

**PO6 does not write to `domain/memory/`.** No PO6 storage root
lives under `domain/`. No PO6 read walks `domain/memory/`.

The fresh-install spec already mkdirs `domain/memory/`; PO6 does
not alter that.

---

## 6. Authority mutation matrix (PO6)

| Action | Filesystem writes | Reads |
|---|---|---|
| `createOperationalFeedback` | `records/operational-feedback/<feedbackId>.json` (one) | `domain/works/<workId>.json` (if subject ref is checked) |
| `getOperationalFeedback` | none | one Feedback file |
| `listOperationalFeedbacks` | none | `records/operational-feedback/` |
| `deriveWorkLearning` | **none** | Work + Deliverables + Reviews + QA + Feedback |
| `deriveClientLearning` | **none** | all of the above (whole instance) |

Verified: creating a Feedback item never modifies the targeted
Work, Deliverable, Review, QA, Binding, Context, Evidence,
Governance, Memory, Managed, or Runtime record. Snapshot before ==
snapshot after. PO6 tests assert this on disk via byte-equal
checks.

---

## 7. Governance handoff

PO6 may surface a future-safe `Learning` value that **a future
caller** could feed into a W10 Governance candidate. PO6 **does
not perform that promotion**. PO6 returns a value; the consumer
decides whether to file a Governance candidate. Until a future
phase explicitly authorizes the handoff, the handoff is a
caller-driven responsibility, not a PO6 side effect.

---

## 8. Cross-instance and cross-client boundary

- All PO6 reads/writes are confined to the supplied `instanceRoot`.
  Path-safety confinement matches PO1/PO4/PO5 verbatim.
- No cross-instance index. No global database. No Studio-level
  knowledge base.
- No PO6 module imports `platform-core/internal/**`.
- No PO6 module mutates Foundation-managed surfaces.

---

## 9. Out of scope (deferred)

- AI/LLM-narrated Learning.
- Recommendation engine.
- Automatic strategy / capability / vertical selection.
- Cross-client Studio learning.
- Global benchmark dataset.
- Model training.
- Agent self-improvement.
- Policy mutation.
- Memory promotion.
- Governance promotion automation.
- Advanced analytics dashboards.
- Telemetry / cost / token observability.
- UI / CLI / connectors.
- Database implementation.
- Persistence of Derived Learning snapshots.

---

## 10. PO7 seam

The expected next architectural area is **PO7 — Cross-Domain
Validation** (per the directive). PO6 does not start that work.
PO6's outputs are designed to be exercised end-to-end by PO7 across
the four PO0 archetypes without architectural redesign.

---

## 11. Authority consistency review

| Dimension | PO6 result |
|---|---|
| Authority | PO6 reuses Foundation authority vocabulary only; introduces none |
| Ownership | PO6 does not name ownership; it records caller-supplied attribution only |
| Lifecycle | PO6 introduces no new lifecycle states |
| Evidence | PO6 does not promote Evidence; W9 preserved |
| Governance | PO6 routes no canonical-truth decisions; W10 preserved |
| Vertical | PO6 reuses Foundation §12; adds no new Vertical semantics |
| Runtime | PO6 does not touch Runtime; W12 preserved |
| Upgrade | PO6 does not touch managed packages; W17 preserved |
| OpenSquad | PO6 does not name OpenSquad; W8 preserved |
| Agent/Skill/Tool/Workflow | PO6 adds no Capability, Skill, Agent, Workflow; Studio preserved |
| Managed packages | PO6 does not touch managed/; W13 preserved |
| Resolver | PO6 does not re-resolve; W11 preserved |
| Materializer | PO6 does not re-materialize; W12 preserved |
| No real client | PO6 is generic; no real client content introduced |

**No Foundation contradiction found.**

---

## 12. PO6 module inventory (new)

- `src/product-operations/_learningFeedbackShared.js` — internal
  shared primitives (path safety, atomic write, JSON I/O) — pattern
  reuse from `_reviewQaShared.js`; NOT a public surface.
- `src/product-operations/feedbackModel.js` — Operational Feedback
  public API.
- `src/product-operations/learningModel.js` — Derived Learning
  public API (pure / on-demand).
- `src/lib/instanceSpec.js` — additive row
  `{ dir: 'records/operational-feedback', kind: 'empty' }`.
- `tests/product-operations/learningFeedbackModel.test.js` — full
  PO6 test matrix.
- `tests/lib/instanceSpec.test.js` — updated assertion for the new
  spec row.
- `CREATIO_OS_PO6_LEARNING_FEEDBACK_REPORT.md` — this document.

---

End of PO6 contract.
