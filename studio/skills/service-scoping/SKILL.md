---
id: service-scoping
realizes_capability: service-scoping
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Define a reviewable service scope with outcomes, boundaries, deliverables, dependencies and change
  conditions.
applies_to_agents:
  - service-economics-analyst
  - opportunity-analyst
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/service-scoping"
---

# Service Scoping

## When to invoke

Define a reviewable service scope with outcomes, boundaries, deliverables, dependencies and change conditions. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Qualified problem, desired outcomes and approved discovery evidence.
- Available capabilities, effort constraints, delivery formats and acceptance owners.
- Commercial assumptions, exclusions and existing commitment boundaries.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Translate desired outcomes into a finite deliverable list with stable IDs, intended users and evidence of usefulness.
2. Define included work, explicit exclusions and assumptions; identify any outcome beyond the available capability set.
3. Specify acceptance criteria per deliverable, independent review needs, revision policy and required human decisions.
4. Map dependencies, supplied inputs, access needs and responsibilities; distinguish tentative timing from a promised delivery date.
5. Estimate effort in ranges with basis, capacity and uncertainty. Keep unavailable cost/rate information unknown and hand economics to the dedicated procedure.
6. Prepare scope options with tradeoffs and change triggers, including what happens when inputs, requirements or review cycles change.
7. Return a draft scope/proposal with open questions and commitment gate; do not send, price-bind or accept obligations.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: service-scoping-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
deliverables:
  - id: d1
    outcome: Evidence-grounded diagnosis
    acceptance:
      - claims have source locators
    review: independent
    effort_hours:
      low: 4
      high: 8
      basis_ref: e1
exclusions:
  - implementation unless separately scoped
dependencies:
  - input: approved evidence set
    status: pending
revision_policy:
  included_cycles: null
  change_trigger: new requirements
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: How many review cycles are included?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently reconcile scope, exclusions, assumptions, effort and acceptance criteria to
      detect hidden promises or unpriced dependencies.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - direction
    - commitment
    - risk
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently reconcile scope, exclusions, assumptions, effort and acceptance criteria to detect hidden promises or unpriced dependencies.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Effort ranges are estimates, not commitments. A draft proposal does not authorize delivery, spending, outreach or changes to existing service compositions.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** An uncertain input deadline appears as a dependency with conditional timing and a change trigger.
- **Bad:** Promises unlimited revisions and a fixed deadline while omitting an unavailable capability; reject scope.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
