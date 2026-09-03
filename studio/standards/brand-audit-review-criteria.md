---
id: brand-audit-review-criteria
version: "0.1.0-experimental"
scope: review
applies_to_deliverable_type: audit-report
applies_to_skill: public-brand-audit
# This is a Studio standard — a review-criteria rubric. Review is a
# JUDGMENT (the reviewer's reasoned read of the audit), not a
# deterministic check. The deterministic check is QA, which lives at
# studio/qa/brand-audit-qa-criteria.md. REVIEW != QA.
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
---

# Brand Audit — Review Criteria

## 1. What Review is

A Review is a human judgment that the audit, as a piece of
*reasoning*, meets a set of qualitative standards. The reviewer reads
the deliverable in full, weighs its quality across the seven criteria
below, and emits one of the closed Review outcomes:

- `ACCEPT` — the audit meets the criteria; proceed to QA.
- `REVISE` — the audit has fixable gaps; the reviewer lists them and
  the operator revises.
- `REJECT` — the audit fails the criteria in a way that cannot be
  fixed by revision (e.g. the corpus is fundamentally insufficient,
  the subject was misidentified, the scope is incoherent). The
  operator opens a new Work.

The Review record is created via PO5 `createReview` (per
`studio/agents/quality-reviewer` and the closed `reviewModel.js`).

## 2. The seven review criteria

### 2.1 Reasoning quality

The audit's arguments, taken as a whole, hold together. A finding in
§5 follows from observations in §3 and interpretations in §4. A
conclusion in §9 follows from findings in §5–§7. A reader who
follows the chain of reasoning can reconstruct the audit's path from
sources to conclusion without unexplained jumps.

### 2.2 Evidence support

Every claim that needs evidence has evidence. The reviewer checks
that the citations in §3 and §4 actually point to sources in §2, and
that the cited sources actually support the claim. A claim citing a
source that does not say what the claim says is a failure.

### 2.3 Strategic coherence

The audit's ten dimensions are addressed in proportion to their
public-surface density. A dimension with rich public material
receives substantive analysis; a dimension with thin public material
receives an explicit "no public material available" observation, not
a forced synthesis. The audit does not pad thin dimensions or
shortchange rich ones.

### 2.4 Clarity

The audit can be read by a third party without the operator's
explanation. The structure (per the deliverable template) is intact;
the language is plain; the uncertainty tags are visible; the
observation/interpretation distinction is preserved in the prose
itself, not only in the tags.

### 2.5 Usefulness

The audit tells the operator something the operator did not already
know, or that the operator could not have assembled alone from the
same corpus. A review-grade audit is not a restatement of the corpus;
it is a structured reading. A review that concludes "the corpus
describes the subject, and the subject is described in the corpus"
is a failure of usefulness.

### 2.6 Overclaiming avoidance

The audit does not claim more than its evidence supports. This is
the most consequential criterion. The reviewer is specifically
looking for:

- `SUGGESTS`-grade claims written as if they were `OBSERVED`.
- Single-source claims presented as patterns.
- Public-surface inferences about internal decisions, motivations,
  or strategy intent.
- Public-publish-count claims presented as audience-reception
  claims.
- Point-in-time observations extrapolated to permanent traits.

The reviewer is allowed — and encouraged — to challenge the
uncertainty level of any claim. If a `SUGGESTS` claim is actually
`OBSERVED`, the reviewer can require a downgrade (which is
unusual but legitimate) or an upgrade (which is more common: a
reviewer can ask "why is this not OBSERVED if two sources directly
state it?").

### 2.7 Observation/interpretation discipline

The five evidence categories (Source, Observation, Interpretation,
Annotation, Decision) are kept separate in the prose. The audit
does not present interpretations as observations; does not present
annotations as content observations; does not produce Decision
records at all. The reviewer verifies that the prose's wording
matches the tag.

## 3. What Review does NOT do

- Review does not run deterministic checks. If the deliverable has a
  missing required section, that is a QA finding, not a Review
  finding. Review focuses on the seven criteria above.
- Review does not score numerically. There is no percentage, no
  Likert, no rubric-of-rubrics. The reviewer emits `ACCEPT` /
  `REVISE` / `REJECT` and free-form notes.
- Review does not replace QA. A deliverable can `ACCEPT` Review
  and still `FAIL` QA, or vice versa. Both gates must pass before
  approval.
- Review does not authorize publication. The audit is a
  *reading* of public information, not a publication about a
  subject; even an approved audit does not "go public" via
  Creatio. Publication is a separate decision the operator makes.

## 4. Where Review is recorded

- The Review record is created via `createReview(instanceRoot, {…})`
  per `reviewModel.js`.
- The record's `outcome` is one of the three values above.
- The record's `notes` carry the reviewer's reasoning (the
  criteria-by-criteria read).
- A REVISE outcome's notes should enumerate, criterion by
  criterion, what to revise.
- A REJECT outcome's notes should explain why the audit is
  fundamentally not fixable by revision.
- The Review record's storage semantics are defined by PO5
  (`createReview`); the Studio standard is concerned only with the
  *content* and *outcome* of the record.

## 5. The Review/QA distinction (preserved)

- **Review** is judgment, exercised by a human (or a future agent
  that produces structured judgment, never a deterministic
  rule). The seven criteria above are the rubric.
- **QA** is mechanical, executed by code. The criteria are in
  `studio/qa/brand-audit-qa-criteria.md`. The QA produces a
  `QA_AGGREGATES` (`PASS` / `PASS_WITH_WARNINGS` / `FAIL`) per
  `aggregateQaChecks`.

Review and QA are **independent**. A deliverable must pass both
(separately) to be approved. The operator can choose to re-run
either on a revised deliverable; both are reproducible from the
revision-bumped deliverable and the unchanged source corpus.
