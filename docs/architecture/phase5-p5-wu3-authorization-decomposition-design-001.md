# Phase 5 — P5-WU3 Authorization Decomposition Design 001

Status: **APPROVED + IMPLEMENTED — ACCEPTANCE VERIFIED**  
Date: 2026-09-24  
Phase: 5 — Production Execution Plane  
Work unit: P5-WU3 — Authorization decomposition prerequisite  
Production implementation: **AUTHORIZED BY WORKSPACE OWNER — A1-A8 APPROVED 2026-09-24**

## 1. Purpose and gate

P5-WU3 resolves the design prerequisite that blocked extraction of genuine
execution-authorization behavior from the legacy FAST-1 / FAST-3 surfaces.

The workspace owner explicitly approved rulings A1-A8 on 2026-09-24. The
bounded production implementation described here has now been applied and
verified without creating a new persistent approval authority.

The governing protocol requires, before any extraction:

1. mapping the canonical `reviewModel.js` evidence needed by execution;
2. defining a read-only authorization input projection;
3. preserving Product Operations readiness authority;
4. preserving Review and Governance record authority; and
5. obtaining explicit human architecture approval for the bounded
   decomposition.

## 2. Live-code inventory

### 2.1 Canonical Review authority

`src/product-operations/reviewModel.js` is the immutable, append-only Review
authority under `records/reviews/<reviewId>.json`.

The live V1 vocabulary is:

- `REVIEW_OUTCOMES = ACCEPT | REVISE | REJECT`;
- target identity = `deliverableId + deliverableContentIdentity + deliverableRevision`;
- evaluator metadata = optional `{ kind, ref? }`;
- `evaluateReviewFreshness()` = read-only `CURRENT | STALE | INVALID` evaluation.

Important: `evaluator.kind` is validated only as a non-empty string. Therefore
`evaluator.kind === 'human'` is semantic classification, not trusted proof that
a human actor actually emitted the Review.

### 2.2 Deliverable and Work binding

`src/product-operations/deliverableModel.js` binds every Deliverable to exactly
one existing Work through immutable `workId`.

`src/product-operations/workModel.js` owns the current Work record and its
optimistic integer `revision`. Work revision may be read at authorization time;
authorization must not mutate it.

This gives a canonical read-only binding path:

`Review -> Deliverable -> immutable Deliverable.workId -> current Work`

No `workId` or `workRevision` field needs to be added to Review.

### 2.3 P5-WU2 admission boundary

`src/execution-control/admission/admission-composer.js` already fails closed
unless its caller-provided authorization evidence contains, at minimum:

- a non-empty evidence reference;
- `decision === 'APPROVED'`;
- `deciderKind === 'human'`; and
- `workRevision` equal to the current Work revision.

P5-WU2 deliberately treats this as an input boundary. It does not define the
canonical Review-to-authorization mapping. P5-WU3 must supply that mapping only
after this architecture gate is approved.

### 2.4 FAST-1 / FAST-3 legacy surface

`src/product-operations/fast1-gate.js` currently mixes:

- Product Operations readiness projection;
- a synthetic `HumanDecisionRecord` prototype;
- authorization enforcement; and
- agent self-approval protection.

The synthetic record is compatibility/prototype state only and must never
become canonical authorization evidence.

`src/product-operations/fast3-gate.js` imports FAST-1 authorization vocabulary
and enforcement while also owning independent creative-quality behavior.
FAST-3 must not move wholesale into Execution Control.

### 2.5 Governance

Existing Governance records remain scoped to the authority that created them.
In particular, W10 canonical-context Decision/Approval/promotion evidence is
not a universal execution approval.

Execution authorization may reference an existing Governance record only when
the protected operation explicitly belongs to that Governance authority.

## 3. What this resolves from the earlier C04 deferral

Earlier C04 evidence correctly deferred extraction because FAST-1's synthetic
human-decision prototype was not canonical and Review equivalence had not been
proven.

P5-WU3 now resolves the missing execution linkage without creating a new
decision authority:

1. a persisted canonical Review can be looked up by `review_ref`;
2. Review outcome can be required to be `ACCEPT`;
3. Review freshness can be required to be `CURRENT`;
4. its target Deliverable can bind the Review to exactly one Work through
   immutable `Deliverable.workId`; and
5. the current Work revision can be projected at evaluation time into a
   non-persistent authorization result consumed downstream by admission.

This establishes semantic eligibility for the **next protected action that is
explicitly dependent on the reviewed Deliverable**. It does not mean that a
Review authorizes every possible operation.

## 4. What remains unproven

The live Review schema does not itself provide trusted human-origin
attestation. An arbitrary caller able to write a Review could declare
`evaluator.kind: 'human'` unless a trusted issuance/workflow boundary prevents
that.

Therefore P5-WU3 must not claim that `evaluator.kind === 'human'` alone proves
anti-self-approval.

For human-required protected operations, authorization must fail closed unless
the supplied `review_ref` comes from a trusted human-gate provenance/issuance
path outside autonomous agent control. If that provenance cannot be
established from canonical evidence available to the evaluator, authorization
remains denied.

P5-WU3 does **not** invent a new identity, attestation, Review, approval, or
Governance authority to fill this gap.

## 5. Conceptual contract — `AUTHORIZATION_INPUT_V1`

Architecture contract only; no production schema is created by this document.

Required/conditional fields:

```text
AUTHORIZATION_INPUT_V1
  work_ref:
    workId

  protected_operation_ref:
    operation_id
    scope / applicability

  readiness_projection_or_ref:
    existing Product Operations readiness evidence

  review_ref:
    canonical persisted Review id when Review evidence is required

  governance_ref:
    optional; only when the protected operation explicitly belongs to an
    existing Governance authority

  human_gate_provenance:
    trusted provenance reference/claim required when the operation requires
    human authorization; must not be satisfied by arbitrary inline Review data
```

Rules:

- inputs reference existing authority; they do not duplicate decision fields
  into a second authority;
- the evaluator accepts canonical persisted references, not arbitrary inline
  Review-shaped objects as authority;
- readiness remains produced by Product Operations;
- Governance evidence is conditional and authority-specific.

## 6. Conceptual contract — `AUTHORIZATION_RESULT_V1`

The result is an ephemeral projection, not persisted business truth.

```text
AUTHORIZATION_RESULT_V1
  authorization_version: v1
  allowed: boolean
  denial_code?: string
  denial_reason?: string

  protected_operation_ref
  workId
  workRevision

  evidence_refs:
    readiness_ref?
    review_ref?
    governance_ref?
    human_gate_provenance_ref?

  review_target?:
    deliverableId
    deliverableContentIdentity
    deliverableRevision

  deciderKind?: human
```

`workRevision` is a snapshot of the current Work revision at evaluation time.
It is not written back into Review and creates no persistence authority.

## 7. Review-to-authorization evaluation

For an operation whose policy explicitly requires an approved reviewed
Deliverable, the future evaluator may allow the operation only when all
applicable checks pass:

1. `review_ref` resolves to a canonical persisted Review;
2. Review outcome is exactly `ACCEPT`;
3. `evaluateReviewFreshness(review_ref)` returns `CURRENT`;
4. the Review target Deliverable resolves successfully;
5. `Deliverable.workId` equals the Work being authorized;
6. the current Work resolves successfully;
7. the current Work revision is projected into the authorization result;
8. for human-required operations, Review semantic classification is exactly
   `evaluator.kind === 'human'`;
9. for human-required operations, trusted human-gate provenance is established;
10. any separate authority explicitly required by the protected operation is
    current and valid.

The evaluator performs reads and projection only. It does not mutate Work,
Deliverable, Review, Readiness, QA, Governance, Runtime, or Context.

## 8. Protected-operation applicability

Review evidence is not universal authorization.

A canonical `ACCEPT` Review may be used as authorization evidence only for the
next protected action whose policy explicitly states that the action depends
on that reviewed Deliverable.

Publication, spending, legal, reputational, canonical-promotion, external
commitment, or other protected action classes with a separate permanent human
or Governance authority continue to require that authority. P5-WU3 does not
collapse those decisions into Review.

## 9. Fail-closed matrix

| Condition | Result |
| --- | --- |
| Missing canonical `review_ref` when Review is required | DENY |
| Review not found / corrupt / unsupported | DENY |
| Review outcome `REVISE` | DENY |
| Review outcome `REJECT` | DENY |
| Review freshness `STALE` | DENY |
| Review freshness `INVALID` | DENY |
| Review target Deliverable missing/corrupt | DENY |
| Deliverable `workId` != requested Work | DENY |
| Work missing/corrupt | DENY |
| Human-required operation and evaluator.kind != `human` | DENY |
| Human-required operation and trusted human provenance absent/unverifiable | DENY |
| Required Governance evidence missing/stale/invalid | DENY |
| Required readiness evidence blocked/invalid | DENY |
| All applicable checks current and valid | ALLOW projection only |

No denial path silently falls back to a different provider, synthetic
decision, inline approval object, or autonomous agent approval.

## 10. Authority preservation proof

### Product Operations

- Work authority stays in `workModel.js`.
- Deliverable authority stays in `deliverableModel.js`.
- Review authority stays in `reviewModel.js`.
- Readiness authority stays in Product Operations.
- Authorization consumes those facts; it does not recompute or persist them.

### Governance

- Governance records retain their current scoped meaning.
- Authorization may reference them only when the protected operation requires
  that exact Governance authority.
- W10 context-promotion approval is not generalized.

### Execution Control

- owns only the decision to permit/refuse a bounded protected execution from
  current authoritative evidence;
- creates no Review, Governance, QA, Work, Deliverable, or readiness records;
- authorization result is non-persistent.

### Runtime / admission

- remain downstream;
- Runtime never becomes an authorization source;
- admission may consume a canonical P5-WU3 authorization projection after the
  architecture is approved and implemented.

## 11. Agent self-approval rule

An agent must never manufacture the evidence that satisfies its own protected
operation gate.

Consequently:

- inline Review-shaped objects are not authoritative;
- FAST-1 synthetic `HumanDecisionRecord` is not authoritative;
- `evaluator.kind: 'human'` alone is insufficient trusted-origin proof;
- human-required actions require trusted human-gate provenance outside the
  autonomous agent's control;
- absence of that provenance fails closed.

## 12. Implemented production change set

The approved implementation is bounded to:

- `src/execution-control/authorization/authorization-evaluator.js` implements
  the read-only canonical evaluator and ephemeral `AUTHORIZATION_RESULT_V1`;
- `src/execution-control/admission/admission-composer.js` accepts only branded
  results emitted by that evaluator and rejects fabricated inline authority;
- `tests/execution-control/authorizationEvaluator.test.js` covers canonical
  Review/Deliverable/Work binding, freshness, human provenance, Governance
  scoping, and non-persistence;
- `tests/execution-control/admissionComposer.test.js` now uses canonical Review
  evidence and trusted provenance for all downstream admission scenarios;
- FAST-1 keeps its legacy synthetic compatibility helpers explicitly marked
  non-canonical; FAST-3 no longer imports unused FAST-1 authorization symbols.

Review, Work, Deliverable, Readiness, QA and Governance persistence models,
and Runtime behavior, remain unchanged by P5-WU3.

## 13. Rollback boundary after future implementation

If the later production extraction fails acceptance:

1. remove/revert the new Execution Control authorization evaluator;
2. restore FAST-1 / FAST-3 compatibility imports or wrappers to the last known
   working state;
3. restore admission consumption to the P5-WU2 boundary;
4. preserve all canonical Product Operations, Review, Governance, Runtime, and
   persisted records unchanged.

Rollback must not require data migration because the authorization result is
non-persistent.

## 14. Human architecture rulings — approved

The workspace owner explicitly approved A1-A8 on 2026-09-24. The rulings below
therefore define the production boundary for P5-WU3.

**A1 — Review applicability**  
For Review-required Phase 5 execution, canonical Review `ACCEPT` + freshness
`CURRENT` may serve as authorization evidence for the next protected action
explicitly bound to that reviewed Deliverable. FAST-1 synthetic
`HumanDecisionRecord` is never canonical.

**A2 — Human-origin constraint**  
Human-required authorization requires `evaluator.kind === 'human'`, but that
field alone is semantic classification, not trusted proof. Trusted human-gate
provenance/issuance must be established or the operation fails closed.

**A3 — Read-only binding**  
Binding is `Review -> Deliverable -> immutable Deliverable.workId -> current
Work`. Any mismatch fails closed. Current Work revision is projected at
authorization time and is not stored in Review.

**A4 — Non-persistent authorization**  
Authorization input/result are projections. Execution Control writes no
Review, Governance, approval, readiness, Work, or Deliverable records.

**A5 — Readiness ownership**  
Readiness remains Product Operations authority. Authorization consumes current
readiness evidence and does not recompute or persist it.

**A6 — Governance scope**  
Existing Governance evidence is required only when the protected operation
explicitly belongs to that existing Governance authority. W10 context approval
is not generalized into universal execution approval.

**A7 — Downstream admission/runtime**  
Runtime and admission remain downstream. After approval, admission may consume
the canonical authorization evaluator output while retaining P5-WU2 fail-closed
invariants.

**A8 — Bounded extraction**  
FAST-1 and FAST-3 are not moved wholesale. Only genuine authorization behavior
may be extracted after approval; FAST-1 compatibility and FAST-3 creative
quality behavior remain preserved.

## 15. Gate conclusion and acceptance

The bounded decomposition is approved and implemented. The human-origin trust
boundary remains explicit: canonical Review records semantic evaluator kind,
while trusted issuance/provenance is verified by an integration trust boundary
and is not persisted as a new approval authority.

Acceptance evidence on 2026-09-24:

- authorization evaluator + admission integration: **18/18 passing**;
- broader targeted regression/continuity validation: **89/89 passing**;
- full repository suite: **2400/2401 passing**; the sole failure is the
  pre-existing PO8 A1 branch gate, which requires `main` (or the allowed
  corrective branch) and correctly rejects the active
  `claude/phase-05-production-execution` worktree branch;
- arbitrary inline/fabricated authorization results are rejected;
- stale Work-revision evidence is independently rejected by Admission;
- no authorization persistence store or decision record was introduced;
- FAST-1 synthetic HumanDecisionRecord remains compatibility-only;
- FAST-3 creative-quality behavior remains independent from execution
  authorization.

The PO8 A1 gate was not weakened or bypassed. No new P5-WU3 regression was
observed in the full-suite run.

**P5-WU3 production implementation is authorized and acceptance-verified.**
