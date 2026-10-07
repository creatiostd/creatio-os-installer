---
id: evaluation-design
realizes_capability: evaluation-design
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Define reproducible evaluation cases, acceptance criteria and independent grading before comparing
  specialist results.
applies_to_agents:
  - evaluation-engineer
  - performance-analyst
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/evaluation-design"
---

# Evaluation Design

## When to invoke

Define reproducible evaluation cases, acceptance criteria and independent grading before comparing specialist results. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Capability/instruction versions, intended use and representative task scope.
- Baseline artifacts, known failures, prohibited outcomes and available evidence.
- Budget ceilings, metric candidates and independent grader assignment.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. State the evaluation decision and separate mechanics, professional quality and field efficacy.
2. Define versioned cases with input scope, allowed evidence and expected result, including success, missing input, contradictions and boundary violation.
3. Write observable pass/revise/block anchors for each rubric dimension, hard failures and ungradable evidence.
4. Specify independent grader identity, artifact revision, blinding where feasible, disagreement handling and human adjudication.
5. Define outcome, duration, tokens, currency/amount and rework fields; retain nulls and case/rubric/instruction comparability keys.
6. Set trial-count rationale, budget and stop conditions before execution; separate exploratory and held-out cases.
7. Publish protocol and coverage gaps; unevaluated specialists remain instruction-ready pending actual trials and calibration.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: evaluation-design-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
cases:
  - id: case-1
    input_version: v1
    expected: revise on missing provenance
    rubric_version: v1
metrics:
  duration_ms: null
  tokens: null
  cost:
    amount: null
    currency: null
  rework_count: null
field_calibration: pending
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Do cases represent the intended field workload?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Apply the rubric independently to one good and one deliberately flawed artifact; record
      disagreement before acceptance use.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - direction
    - risk
    - canonical-promotion
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Apply the rubric independently to one good and one deliberately flawed artifact; record disagreement before acceptance use.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Examples are protocol fixtures, not trial results. Calibration needs representative work and human assessment.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** A trial without cost can be quality-graded but cannot substantiate full cost efficiency; missingness coverage is reported.
- **Bad:** Marks newly installed specialists calibrated because frontmatter parses; reject efficacy claim.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
