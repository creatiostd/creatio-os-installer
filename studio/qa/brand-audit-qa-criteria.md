---
id: brand-audit-qa-criteria
version: "0.1.0-experimental"
scope: qa
applies_to_deliverable_type: audit-report
applies_to_skill: public-brand-audit
# This is a Studio QA criteria document — a deterministic, mechanical
# check the audit's deliverable must pass. QA is the closed-surface
# aggregate (PASS / PASS_WITH_WARNINGS / FAIL per
# aggregateQaChecks in qaModel.js). The criteria here are the
# individual checks that feed the aggregate.
# REVIEW != QA — see studio/standards/brand-audit-review-criteria.md
# for the judgment-side counterpart.
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
---

# Brand Audit — QA Criteria

## 1. What QA is

QA is a deterministic, mechanical check that the audit's deliverable
satisfies a closed set of structural and evidentiary requirements.
QA is **not** a judgment of quality; it is a check that the
deliverable is *well-formed* per the audit's own contract.

QA produces a per-check result and an aggregate:

| Check result | Meaning |
|---|---|
| `PASS` | the check passed; no issue. |
| `WARNING` | the check passed with a minor issue; the operator may proceed but should be aware. |
| `FAIL` | the check failed; the deliverable is not approved. |
| `NOT_APPLICABLE` | the check does not apply to this audit (e.g. no opportunities found means the opportunities check is `NOT_APPLICABLE`, not `FAIL`). |

The aggregate, per `aggregateQaChecks`, is:

- `PASS` — all checks `PASS` (or `NOT_APPLICABLE`).
- `PASS_WITH_WARNINGS` — no `FAIL`, at least one `WARNING`.
- `FAIL` — at least one `FAIL`.

A `FAIL` aggregate blocks approval. A `PASS_WITH_WARNINGS` aggregate
does not block but is recorded.

## 2. The closed set of QA checks

The following checks are the closed, mechanical surface. Each check
is run on the populated deliverable. A check is a function from the
deliverable's content to a `QA_CHECK_RESULTS` value.

### 2.1 Required sections present

The deliverable must include every section in the deliverable
template (§1 through §10). A missing section is `FAIL`. An empty
section is `WARNING` (the section exists but contains no content;
operator should confirm whether that is intentional).

### 2.2 Frontmatter valid

The deliverable's frontmatter (deliverable.record fields) must
parse and contain:

- `id`, `workId`, `type` (`'audit-report'`), `state` (one of the
  closed DELIVERABLE_LIFECYCLE_STATES), `revision`, `createdAt`,
  `updatedAt`.
- `audit.subject`, `audit.referenceDate`, `audit.scope`,
  `audit.objective`, `audit.evidenceCorpusRef` — all present,
  non-empty.

A missing required frontmatter field is `FAIL`. A malformed
timestamp is `FAIL`. A `type` other than `'audit-report'` is
`FAIL` (this is a different deliverable family).

### 2.3 All findings reference evidence

Every `FINDING:` line in §5 cites ≥2 supporting observations
(each observation cites a source). A finding with 0 or 1 supporting
observations is `FAIL`. A finding with ≥2 supporting observations
that point to the *same* source is `WARNING` (the audit is citing
the same source twice; the operator should verify it is in fact
two distinct observations).

### 2.4 No unsupported factual claims

Every claim that asserts a fact (rather than an interpretation,
annotation, or uncertainty) carries a citation. The QA pass parses
the body and identifies statements that read as factual
(assertions about what the subject does, says, or has done) and
checks each for a citation. An uncited factual claim is `FAIL`.

Interpretive claims tagged `INTERPRETATION` and uncertainties
tagged `CANNOT_BE_DETERMINED_FROM_PUBLIC_SOURCES` are exempt — they
are not factual claims.

### 2.5 Scope limits explicitly stated

§1 (Scope and limits) must include:

- The audited subject.
- The in-scope surfaces.
- The out-of-scope surfaces.
- The audit reference date (a single ISO date).
- The access limitations encountered.

A missing item is `FAIL`.

### 2.6 Evidence references resolve

Every URL or access path cited in the body must appear in the §2
source list. A citation to a URL not in §2 is `FAIL` (the source is
not in the corpus). A source in §2 not cited anywhere in the body
is `WARNING` (orphan source; operator should verify it is
intentional).

### 2.7 Banned-content check (Studio anti-centrality)

The deliverable body must not contain the closed banned-content
tokens as substantive references, except where the source itself
uses the term (e.g. the subject's "Instagram" handle is allowed if
the subject's About page mentions Instagram, since the audit is
reporting what the subject says; a generic claim "every brand
should be on Instagram" is not allowed because it is a
recommendation the audit does not produce).

The banned token list is the closed set:

```
Instagram, Facebook, Linkedin, Post, Caption, Feed, Logo, Naming,
Website, Brand-diagnosis, monthly-content-planning
```

A banned token appearing as a substantive reference is `FAIL`. A
banned token appearing in a source citation (quoting the subject's
own words) is `NOT_APPLICABLE` (the audit is reporting, not
endorsing).

### 2.8 Observation/interpretation tags present

Every observation in §3 carries an `OBSERVED:` or `ANNOTATION:`
tag. Every claim in §4 carries an `INTERPRETATION (...)` tag or a
`CANNOT_BE_DETERMINED_FROM_PUBLIC_SOURCES:` tag. A line in §3 or
§4 without a tag is `FAIL`.

### 2.9 No recommendation language

The audit's body does not contain the words "should", "must",
"ought to", "needs to", "recommend", "we recommend", or
equivalents, *except* in the §10 "Next questions" section where
they may appear as part of a question about future information
("a future audit that captured X would clarify this"). A
recommendation word in §1–§9 is `FAIL` — the audit is observation
and interpretation, not decision.

### 2.10 Conclusion restraint

§9 (Conclusion) does not contain the phrases "good", "bad",
"strong", "weak", "effective", "ineffective", or similar
qualitative judgments, *unless* the judgment is itself attributed
to a source (e.g. "the subject's own About page describes the
brand as 'strong'"). An unattributed qualitative judgment in §9 is
`FAIL`.

## 3. What QA does NOT do

- QA does not judge the audit's reasoning quality. That is
  Review.
- QA does not check the truth of the audit's interpretations. QA
  checks that the interpretations exist as tagged, cited claims.
  Whether the interpretation is *correct* is a Review concern.
- QA does not score numerically.
- QA does not replace Review. Both must pass.

## 4. How QA is recorded

- The QA assessment is created via
  `createQaAssessment(instanceRoot, {…})` per `qaModel.js`.
- The `checks` field is the array of check results above, each
  with `id`, `result` (`PASS` / `WARNING` / `FAIL` /
  `NOT_APPLICABLE`), and `message`.
- The aggregate is `aggregateQaChecks(checks)` and is the QA
  record's effective result.
- A `FAIL` aggregate blocks `state: approved`.
- A `PASS_WITH_WARNINGS` aggregate does not block, but the
  warnings are recorded and visible in the QA record.
- A revision bump on the deliverable invalidates the QA; the
  assessment must be re-run against the new revision.

## 5. The closed QA surface, in summary

| Check ID | Section | Failure mode | Result code |
|---|---|---|---|
| `required-sections-present` | §1–§10 | missing or empty section | FAIL / WARNING |
| `frontmatter-valid` | frontmatter | missing field, bad timestamp, wrong type | FAIL |
| `findings-reference-evidence` | §5 | finding with <2 supporting observations | FAIL |
| `no-unsupported-factual-claims` | §3, §4 | uncited factual claim | FAIL |
| `scope-limits-stated` | §1 | missing scope item | FAIL |
| `evidence-references-resolve` | §3–§6, §9 | URL not in §2 source list | FAIL / WARNING |
| `banned-content-check` | body | banned token as substantive reference | FAIL |
| `tags-present` | §3, §4 | observation/interpretation line untagged | FAIL |
| `no-recommendation-language` | §1–§9 | recommendation word outside §10 | FAIL |
| `conclusion-restraint` | §9 | unattributed qualitative judgment | FAIL |

The check IDs above are the closed set. Adding a check requires
a new version of this file; a check is not added ad-hoc per
audit.
