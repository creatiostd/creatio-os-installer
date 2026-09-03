---
id: brand-audit-report
version: "0.1.0-experimental"
artifact_family: deliverable
deliverable_type: audit-report
output_skill: public-brand-audit
# This is a Deliverable Template — a Studio-owned skeleton an agent fills
# when producing a public brand audit report. It is methodology (the
# shape every report must take), not a report itself. The template is
# reusable across subjects, sectors, and engagement modes.
# A populated report is a Deliverable record (PO4); the storage
# location and write semantics are defined by `createDeliverable`
# in PO4 (`deliverableModel.js`). The Studio template is concerned
# only with the *content* of the record.
---

# Brand Audit Report — template

This is a template. The audit's deliverable record embeds the populated
content under `deliverable.content`. The shape below is what every
audit must include; the wording and evidence are the agent's
responsibility per the public-source brand assessment method.

---

## Frontmatter (deliverable.record fields, not body)

```yaml
deliverable:
  id: <content-addressed, sha256>
  workId: <workId, from Work>
  type: audit-report
  title: <"Brand audit report — {subject}">
  summary: <one paragraph; subject + scope + date>
  state: draft   # Closed Foundation W4 / PO4 lifecycle: draft -> proposed -> approved -> archived.
                   # (See platform-core/public/types/lifecycle.js — LIFECYCLE_STATES.)
                   # Review and QA records are PO5 evaluation history; they
                   # are NOT lifecycle states. A review/QA record's outcome
                   # (ACCEPT/REVISE/REJECT; PASS/PASS_WITH_WARNINGS/FAIL)
                   # does NOT mutate `state`; only an explicit PO4
                   # transition (createDeliverable or updateDeliverable)
                   # changes `state`.
  revision: 1
  createdAt: <ISO timestamp>
  updatedAt: <ISO timestamp>
  audit:
    subject: <public subject audited>
    referenceDate: <ISO date; the audit is valid for this date>
    scope: <short paragraph; in-scope and out-of-scope surfaces>
    objective: <one or two sentences; the why of this audit>
    evidenceCorpusRef: <path to the public-source corpus>
  authorship:
    skill: public-brand-audit
    method: public-source-brand-assessment
    agent: <agent that produced the draft>
    operator: <human operator responsible for the Work>
```

---

## 1. Scope and limits

State in plain prose:

- The public subject audited (the entity whose public surface was
  examined).
- The surfaces in scope (e.g. "corporate website, including the
  English and Portuguese versions; LinkedIn company page; YouTube
  channel; the company's Wikipedia article where present").
- The surfaces explicitly out of scope (e.g. "any content behind a
  login wall, any private internal documents, any third-party
  data not in the corpus").
- The audit's reference date (a single ISO date; the audit is
  point-in-time).
- The access limitations encountered (paywalls, geo-restrictions,
  unreachable URLs, login-only content).

The scope statement is the audit's *contract with the reader*: any
claim outside this scope is by definition unsupported.

## 2. Sources and evidence

A flat list, one source per row, with the four required fields:

```
- url: <URL or access path>
  captured: <ISO date>
  access: <open | paywall | geo-restricted | login-only | unreachable>
  type: <homepage | about | product | press-release | social-post |
         review | third-party-coverage | documentation | other>
  notes: <short note, e.g. "captured via curl, content as of captured date">
```

If a source failed to load at capture time, the row is preserved with
`access: unreachable` and a note explaining. The audit does not infer
content from sources it could not capture.

The corpus is what the audit's observations are based on. A claim
without a source row pointing to its source is invalid.

## 3. Observations (per dimension)

One subsection per analysis dimension (the ten dimensions in
`public-source-brand-assessment §4`):

```
### 3.{n} {Dimension name}

- OBSERVED: <fact, with citation>
- OBSERVED: <another fact, with citation>
- ANNOTATION: <meta-observation about a source's nature, with citation>
```

Each observation must cite a source row from §2. Citations are
short: `(Source: <url>, captured <date>)`.

If a dimension has no observations (the public surface did not provide
material), state that explicitly: "OBSERVED: no public content
available on this dimension as of the reference date." — this is
itself an observation, and a finding for the "opportunities" section.

## 4. Interpretations

Interpretive claims, each tagged with one of the four uncertainty
levels:

```
- INTERPRETATION (SUGGESTS): <inference>, based on:
  - <observation 1, with citation>
  - <observation 2, with citation>
  Across ≥2 sources.
- INTERPRETATION (INDICATES): <weaker inference>, based on:
  - <observation, with citation>
- CANNOT_BE_DETERMINED_FROM_PUBLIC_SOURCES: <what cannot be answered>.
```

The audit does not write an interpretation that is only anchored to a
single source (that is an observation, possibly a mislabeled one).
The audit does not write a "REC" or "OBSERV" or "DECIDE" tag — only
the four uncertainty levels and the five evidence categories.

## 5. Strategic findings

Patterns across observations across dimensions. Each finding cites
≥2 sources:

```
- FINDING: <pattern>, supported by:
  - <observation in §3 or §4>
  - <another observation in §3 or §4>
- FINDING: <another pattern>, supported by:
  - …
```

A finding without ≥2 supporting observations is invalid. The audit
does not produce a "FINDING" with a single citation.

## 6. Strengths and tensions

```
### Strengths
- <consistent pattern across surfaces, citing ≥2 sources>

### Tensions
- <contradiction between surfaces, citing each side's source>
- <another tension>
```

Strengths are not endorsements. Tensions are not critiques. Both are
*observations of consistency or contradiction*, not judgments of
quality.

## 7. Opportunities (observed gaps only)

```
- GAP OBSERVED: <what is missing from the public surface>, with:
  - The kind of surface where this gap appears
  - The fact that the absence is itself a public-surface observation
```

The audit does not write "the subject should do X" — that is a
recommendation, which is a Decision category the audit does not
produce. The audit writes "the subject's public surface does not
include X" — that is a gap observation.

## 8. Uncertainties

A flat list of what could not be determined from the corpus, with
the reason for each:

```
- UNCERTAINTY: <what is unknown>
  REASON: <no public source | paywall | login-only | contradiction
           between sources | out of scope by design>
```

If the audit cannot answer a question the operator asked, the
question is recorded here with the reason — not silently dropped.

## 9. Conclusion

A short synthesis (one to three paragraphs) of what the public
surface reveals. Restates the audit's *observations of patterns*, not
the operator's preferences. Avoids the words "should", "must", "needs
to", "ought to" — those are recommendations, which the audit does
not produce. Prefers "the public surface shows…", "across the
captured sources, X is consistent…", "the absence of Y is
notable…".

## 10. Next questions

A short list of public information, *if added to a future corpus*,
that would change the audit's conclusions. Format:

```
- QUESTION: <what would be asked>
  WHAT WOULD CHANGE: <which conclusion in §5, §6, §7, §9 would be revised>
  HOW TO OBTAIN: <what kind of public source would answer this>
```

The audit does not propose "the subject should publish X" — that is
a recommendation. The audit proposes "a public source describing X
would clarify the current finding" — that is a question.

---

## After the body (deliverable state transitions)

- `state: draft` — the deliverable is written and the operator can
  begin Review.
- The Review record is created (PO5 `reviewModel`) with
  `outcome: 'ACCEPT' | 'REVISE' | 'REJECT'` per the criteria in
  `studio/standards/brand-audit-review-criteria.md`.
- The QA assessment is created (PO5 `qaModel`) with `aggregateQaChecks`
  result per the criteria in `studio/qa/brand-audit-qa-criteria.md`.
- A revision bump (`revision: 2, 3, ...`) invalidates any prior
  Review or QA against the old revision; both must be re-created.
- `state: approved` requires the human-checkpoint-always standard:
  the operator's explicit approval, recorded in the deliverable's
  `approval` field.

## What this template does NOT include

- A scoring rubric (the audit does not score; it observes).
- A competitive analysis section (the audit compares only if the
  scope statement declares a comparison).
- A financial or operational analysis (the audit is brand-only).
- A recommendations section (the audit surfaces; the operator
  decides).
