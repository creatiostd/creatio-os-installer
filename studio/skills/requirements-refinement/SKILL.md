---
id: requirements-refinement
realizes_capability: requirements-refinement
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Turn a bounded request into traceable requirements, observable acceptance criteria and explicit
  unresolved decisions.
applies_to_agents:
  - systems-architect
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/requirements-refinement"
---

# Requirements Refinement

## When to invoke

Turn a bounded request into traceable requirements, observable acceptance criteria and explicit unresolved decisions. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Original request and approved context revisions.
- Stakeholder goals, constraints, deadline and non-goals.
- Existing requirements and scope-change decisions.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Extract outcomes without assuming an implementation; give each requirement an ID and source locator.
2. Separate functional outcomes, quality constraints, boundaries and human decisions; name ambiguity owners.
3. Write input/expected-result acceptance checks including boundary cases; replace vague adjectives with reviewable evidence.
4. Expose contradictions and dependencies, distinguishing safe independent work from answer-dependent work.
5. Propose minimal resolution options with cost and scope effects; never silently drop requirements.
6. Trace request to requirement, deliverable and check; preserve superseded requirements with decision references.
7. Return a versioned draft brief and decision queue with independent review outstanding.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: requirements-refinement-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
requirements:
  - id: r1
    source_ref: e1
    outcome: Retain unresolved metrics
    acceptance: Missing cost stays null
    status: proposed
conflicts: []
trace:
  - requirement: r1
    deliverable: analysis-draft
    check: null-cost-case
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Who resolves the scope/deadline conflict?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently reconstruct the request-to-check trace and flag dropped, duplicated or
      unverifiable requirements.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - direction
    - commitment
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently reconstruct the request-to-check trace and flag dropped, duplicated or unverifiable requirements.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

A refined brief is a proposed interpretation, not consent to expanded scope or commitments.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Faster delivery retains the quality threshold and exposes a separate resource decision.
- **Bad:** Removes an expensive acceptance check without a decision record and claims complete coverage; reject brief.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
