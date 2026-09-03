# CREATIO OS — PO5 REVIEW / QA LAYER REPORT

> Phase 2 / PO5. Establishes the horizontal **Review** (judgment) and
> **QA** (rule) evaluation layer that targets a Deliverable's exact
> content_identity and revision. Extends the closed PO1–PO4 surfaces
> and the Foundation V1 contract without reinterpreting any of them.
>
> Parent PO4: [CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md](CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md)
> Parent Product Operations: [CREATIO_OS_PRODUCT_OPERATIONS_V1.md](CREATIO_OS_PRODUCT_OPERATIONS_V1.md)
> Parent Foundation: [CREATIO_OS_FOUNDATION_V1.md](CREATIO_OS_FOUNDATION_V1.md)

## 1. Purpose

PO5 answers the four questions PO0 reserved for Review/QA:

1. *What exact Deliverable content was evaluated?* — Review/QA
   target a triple `(deliverableId, content_identity, revision)`.
2. *What judgment did Review produce?* — closed `Review` outcome
   vocabulary `ACCEPT | REVISE | REJECT`.
3. *What rule-based checks did QA produce?* — explicit caller-supplied
   `checks[]` aggregated into `PASS | PASS_WITH_WARNINGS | FAIL`.
4. *What findings were recorded?* — generic `Finding` model
   `(id, severity, message, location?)`.

PO5 explicitly does **not** answer (out of scope, deferred to
governance / separate flows):

- "What should be created?" — Work (PO1) decision.
- "Which strategy / Vertical should execute?" — Capability/Vertical
  (PO3) decision.
- "Should the Deliverable lifecycle change?" — PO4 explicit
  `transitionDeliverable` action.
- "Should canonical Client Context change?" — Foundation Governance
  (W10) only.
- "What should be learned permanently?" — PO6 (deferred).

## 2. PO0 closed semantics — extracted verbatim

From `CREATIO_OS_PRODUCT_OPERATIONS_V1.md` §19:

- **Review** = judgment-oriented evaluation.
- **QA** = contract / rule / completeness validation.
- "A Work that passes QA is **not** approved. A Work that passes
  Review is **not** approved. Approval is a Foundation Governance
  decision (W10) on a Context-Candidate; it is the **only** path to
  canonical Client truth." (§19.3)

§20 (Human decision model) row "Review Decision" → authority
mechanism is "Deliverable state transition (Foundation §16)".
PO5 records a *Review Decision* as a **judgment about exact
content**; the actual `state` transition remains an explicit
`transitionDeliverable` call (§19.3 + §36 + §37).

§16 (Review authority): `STUDIO_MANAGED`, judgment, not authority,
no canonical effect.

## 3. Storage model

| Kind        | Root                       | Filename                          |
| ----------- | -------------------------- | --------------------------------- |
| Review      | `records/reviews/`         | `<reviewId>.json`                 |
| QA          | `records/qa/`              | `<qaId>.json`                     |

**Rationale (per directive §17):**

- Preserves Review vs QA distinction.
- Avoids a parallel generic "evaluation" artifact lifecycle.
- Both are durable evaluation history under `records/**`.
- Future PO6 Learning can read either without mutating them.
- Mirrors PO4's `records/deliverables/` convention.

Both roots are **mkdir-only on fresh install** (zero files). They
are also **lazy-created on the first `createReview` /
`createQaAssessment`** call (resume / repair parity with PO4 §16).

PO5 adds two rows to the W3 spec
([src/lib/instanceSpec.js](src/lib/instanceSpec.js)):

```js
{ dir: 'records/reviews', kind: 'empty' },
{ dir: 'records/qa',      kind: 'empty' },
```

Fresh Client still has zero Review/QA records; the roots are
empty until a Product Operations action creates one.

## 4. Authority and ownership

| Concern            | Owner                              |
| ------------------ | ---------------------------------- |
| Evaluation history | **CLIENT_OWNED**, durable          |
| Implementation     | **Product Operations** (PO5)       |
| Delivery           | reads PO4 Deliverable (read-only)  |
| Reading Work       | allowed for traceability (PO1)     |
| Writing Work       | **forbidden** (§43)                |
| Writing Context    | **forbidden** (§44)                |
| Writing Evidence   | **forbidden** (§45)                |
| Writing Governance | **forbidden** (§48)                |
| Writing Readiness  | **forbidden** (§45)                |
| Writing Runtime    | **forbidden** (§46)                |
| Writing Managed    | **forbidden** (§46)                |

PO5 reads from the closed PO4 read API (`getDeliverable` only)
and the closed PO1 read API (`getWork` for traceability) — never
writes to either.

## 5. Schema (Review record)

```text
Review {
  schemaVersion: 1,
  id: string,                  // kebab-case 3-64 char
  deliverableId: string,       // PO4 record id
  deliverableContentIdentity: 'sha256:<64hex>',  // exact target
  deliverableRevision: integer >= 1,            // exact target
  evaluator: {                 // optional, opaque caller-supplied ref
    kind: string,
    ref?: string,
  } | null,
  criteria: Array<{ id, label?, source? }>,     // generic, caller-supplied
  outcome: 'ACCEPT' | 'REVISE' | 'REJECT',     // closed vocabulary
  findings: Array<Finding>,                    // generic
  summary?: string,                            // free text, optional
  createdAt: string,           // ISO-8601
}
```

The frozen PO5 Review shape has **no** `updatedAt`, **no** `state`
field, **no** lifecycle. Review records are immutable append-only
history (§18/§19).

## 6. Schema (QA record)

```text
QaAssessment {
  schemaVersion: 1,
  id: string,                  // kebab-case 3-64 char
  deliverableId: string,
  deliverableContentIdentity: 'sha256:<64hex>',
  deliverableRevision: integer >= 1,
  evaluator: { kind, ref? } | null,
  checks: Array<QaCheck>,      // caller-supplied
  aggregate: 'PASS' | 'PASS_WITH_WARNINGS' | 'FAIL',  // derived
  findings: Array<Finding>,
  createdAt: string,
}

QaCheck {
  id: string,
  criterion?: string,
  result: 'PASS' | 'WARNING' | 'FAIL' | 'NOT_APPLICABLE',
  message?: string,
  details?: object,            // arbitrary, opaque
}
```

Aggregation rule (§58) — deterministic:

1. Any `FAIL` check → aggregate `FAIL`.
2. Else any `WARNING` check → aggregate `PASS_WITH_WARNINGS`.
3. Else (all `PASS` / `NOT_APPLICABLE`) → aggregate `PASS`.

`NOT_APPLICABLE` does not count as pass nor warn. It is excluded
from aggregation. This is the only closed rule.

## 7. Finding model

```text
Finding {
  id: string,                  // caller-supplied OR derived from index
  severity: 'INFO' | 'WARNING' | 'ERROR',
  subject?: string,            // criterion_id / check_id / free
  message: string,             // required, non-empty
  location?: string,           // optional path / ref / section
  details?: object,            // optional opaque payload
}
```

Severity is generic. Review outcome is **not** mechanically derived
from findings (§59). A `REJECT` review with no `ERROR` finding is
allowed; an `ACCEPT` with `ERROR` findings is also allowed —
**the evaluator supplies the outcome**.

## 8. Outcome vocabularies (closed)

Review (§23): `ACCEPT`, `REVISE`, `REJECT`.
QA aggregate (§24): `PASS`, `PASS_WITH_WARNINGS`, `FAIL`.

Note the **deliberate asymmetry** with PO4 lifecycle: `ACCEPT`
is a judgment vocabulary and is **not** equivalent to PO4
`state === 'approved'`. Lifecycle transitions remain explicit
PO4 actions.

## 9. Identity

- Caller-supplied kebab-case id, 3-64 chars, validated against the
  same regex as PO1/PO4 (`/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/`).
- Duplicate id → `CREATIO_OS_REVIEW_ALREADY_EXISTS` (or QA
  equivalent). No overwrite (§49, §55).
- Re-running the same evaluation against the same exact content
  with the same id is rejected — the new evaluation is a different
  historical event and must use a different id.

## 10. Freshness (derived, not stored) — §13/§56

`evaluateReviewFreshness(instanceRoot, reviewId)` returns:

| State     | Condition                                                     |
| --------- | ------------------------------------------------------------- |
| `CURRENT` | Deliverable exists, current `content_identity` and `revision` equal recorded target. |
| `STALE`   | Deliverable exists, current identity/revision differs from target. |
| `INVALID` | Deliverable unreadable, missing, schema-unsupported, or current target is corrupt. |

The function never mutates the Review record (§56).

## 11. Creation API

`createReview(instanceRoot, input, { now })` — see
[src/product-operations/reviewModel.js](src/product-operations/reviewModel.js).

`createQaAssessment(instanceRoot, input, { now })` — see
[src/product-operations/qaModel.js](src/product-operations/qaModel.js).

`getReview`, `getQaAssessment`, `listReviews`, `listQaAssessments`,
`evaluateReviewFreshness`, `evaluateQaFreshness`, `aggregateQaChecks`.

**No `updateReview`, no `updateQaAssessment`, no `deleteReview`, no
`deleteQaAssessment`.** Immutability is the contract (§19, §50).

## 12. Closed error code set (PO5 §10 + §54)

```text
REVIEW_ERROR_CODES = {
  INVALID,
  INVALID_ID,
  NOT_FOUND,
  ALREADY_EXISTS,
  INVALID_OUTCOME,
  INVALID_TARGET,
  TARGET_MISMATCH,
  UNSUPPORTED_SCHEMA,
  CORRUPT_RECORD,
}

QA_ERROR_CODES = {
  INVALID,
  INVALID_ID,
  NOT_FOUND,
  ALREADY_EXISTS,
  INVALID_OUTCOME,
  INVALID_TARGET,
  TARGET_MISMATCH,
  UNSUPPORTED_SCHEMA,
  CORRUPT_RECORD,
}

// Shared freshness/target codes
EVAL_ERROR_CODES = {
  CORRUPT_TARGET,
  FRESHNESS_INVALID,
}
```

## 13. Target validation (§11, §12, §57)

Creation must:

1. Read the current Deliverable via `getDeliverable`.
2. Verify the caller-supplied `deliverableContentIdentity` equals
   `current.content_identity` (string compare).
3. Verify the caller-supplied `deliverableRevision` equals
   `current.revision` (integer compare).
4. Reject with `TARGET_MISMATCH` if either differs.
5. Reject with `CORRUPT_TARGET` if the Deliverable is corrupt /
   unsupported schema.
6. Reject with `NOT_FOUND` if the Deliverable does not exist.

There is **no implicit "latest" retargeting** at creation.

## 14. Generic horizontality (§5, §60)

Review/QA are exercised in tests against synthetic
Deliverables of all four PO0 archetypes (Diagnostic, Creative,
Recurring Operational, Digital/Technical) without any
archetype-specific code. The product code never branches on
deliverable type beyond the closed validation flow.

## 15. Foundation boundary scan (§67)

PO5 production code never imports:

- `platform-core/internal/**`
- Foundation Governance mutation APIs
- Evidence mutation APIs
- Resolver execution
- Runtime materializer / session execution
- Vertical installer / upgrader
- OpenSquad vendor internals

Allowed:

- Foundation public generic primitives (`contentAddress`, `isContentAddress`).
- Closed PO4 read API (`getDeliverable`).
- Closed PO1 read API (`getWork`).

## 16. Anti-centrality scan (§68)

PO5 production source contains zero matches for:
`instagram`, `facebook`, `linkedin`, `post`, `caption`, `feed`,
`social`, `logo`, `naming`, `website`, `monthly-content-planning`,
`brand-diagnosis`. Verified by the CQ/CR/CS tests.

## 17. Authority mutation matrix (§62 / §76)

| Action                         | Filesystem writes                  | Reads                 |
| ------------------------------ | ---------------------------------- | --------------------- |
| `createReview`                 | `records/reviews/<id>.json`        | `records/deliverables/<id>.json` |
| `createQaAssessment`           | `records/qa/<id>.json`             | `records/deliverables/<id>.json` |
| `evaluateReviewFreshness`      | **none** (read-only)               | Review + Deliverable  |
| `aggregateQaChecks`            | **none**                           | input only            |

**No other file is ever written or mutated by PO5.**

## 18. Test surface (§69)

PO5 ships with `tests/product-operations/reviewQaModel.test.js`
exercising the closed A..CW matrix (and the §70 optional tests
where they arise naturally from the design). All tests run under
`node --test` and integrate with the existing `npm test` run.

## 19. PO6 seam

PO6 (Learning / Operational Feedback) can consume:

- Review history (immutable, exact-content-bound).
- QA history (immutable, exact-content-bound).
- The Work → Deliverable → Review/QA chain (read-only).

PO5 does **not** pre-implement Learning (§10, §59, §73).

## 20. Deferred decisions (§73)

Explicitly not in PO5 V1:

- Studio Review criteria catalog
- Studio QA criteria catalog
- Capability-declared Review criteria
- Vertical-declared QA criteria
- Automatic criteria composition
- Agent-based Review
- AI creative critique
- Automated asset/file QA
- Review workflows
- Multi-reviewer consensus
- Client approval UX
- Deliverable lifecycle automation
- Learning from findings
- Rework analytics
- Quality metrics
- Telemetry
- UI / CLI
- Connectors

These are non-blocking. PO5 closes when the generic evaluation
model is complete and all tests are green.

## 21. STOP

PO5 is the **Review / QA** layer only. It evaluates. It does not
mutate the thing being evaluated, does not establish canonical
Client truth, and does not feed Learning. PO6 is the next
authorized phase.
