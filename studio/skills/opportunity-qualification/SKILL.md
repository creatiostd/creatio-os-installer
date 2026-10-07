---
id: opportunity-qualification
realizes_capability: opportunity-qualification
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Assess a candidate service opportunity against evidence of need, fit, feasibility, decision access
  and commercial uncertainty.
applies_to_agents:
  - opportunity-analyst
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/opportunity-qualification"
---

# Opportunity Qualification

## When to invoke

Assess a candidate service opportunity against evidence of need, fit, feasibility, decision access and commercial uncertainty. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Discovery synthesis and source-linked problem hypotheses.
- Available service capabilities from the selected installation and delivery constraints.
- Known decision process, timing, resource constraints and qualification criteria.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Assign an opportunity reference and restate the bounded problem and proposed outcome; distinguish need evidence from solution preference.
2. Assess problem significance, strategic fit, delivery feasibility, decision access, timing and economics with explicit evidence per criterion.
3. Use supported, unsupported or unknown for each criterion; do not turn missing budget or authority into a positive score.
4. Check installed capability gaps and dependencies, distinguishing addressable development from presently deliverable service.
5. Compare pursue, clarify, defer and decline options; expose disqualifying constraints and evidence that could reverse each finding.
6. If using a score, disclose weights and coverage, keep unknowns visible and disallow a numeric total from overriding a hard blocker.
7. Return a qualification recommendation and smallest next validation step for human direction/commitment; no outreach, promise or automatic pipeline transition.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: opportunity-qualification-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
opportunity_ref: candidate-1
criteria:
  - criterion: need
    state: supported
    evidence_refs:
      - e1
  - criterion: decision-access
    state: unknown
    evidence_refs: []
hard_blockers: []
recommendation: clarify
next_validation: Confirm decision process from authorized evidence
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Who can authorize the proposed commitment?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently test the strongest qualification claim and one disqualifier, and ensure
      missing evidence did not improve the score.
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
- Independently test the strongest qualification claim and one disqualifier, and ensure missing evidence did not improve the score.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Qualification is a decision aid, not a revenue forecast. This skill specializes opportunity analysis without changing the core opportunity declaration or its maturity.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Need is supported but decision access is unknown; recommendation is clarify with explicit evidence requirements.
- **Bad:** Calls an opportunity won because a need exists or treats missing budget as unlimited; reject qualification.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
