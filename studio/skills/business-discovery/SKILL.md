---
id: business-discovery
realizes_capability: business-discovery
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Structure supplied stakeholder evidence into a bounded problem, desired outcomes, constraints and
  unresolved commercial assumptions.
applies_to_agents:
  - opportunity-analyst
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/business-discovery"
---

# Business Discovery

## When to invoke

Structure supplied stakeholder evidence into a bounded problem, desired outcomes, constraints and unresolved commercial assumptions. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Discovery question, permitted stakeholder records and evidence-use boundaries.
- Known operating context, decision roles, current process and desired outcomes.
- Observation window, existing measurements and constraints.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Frame the problem in the stakeholder’s terms and distinguish stated requests from observed operational needs.
2. Map actors, workflow, handoffs, current alternatives and affected outcomes using supplied records; label unconfirmed roles.
3. Extract pain, frequency, consequence, urgency and desired change with source locators; retain disagreement between stakeholders.
4. Separate measured impact from estimates and aspirations, including missing baselines and attribution uncertainty.
5. Identify constraints on scope, access, resources, adoption and decisions; draft neutral follow-up questions without conducting unauthorized outreach.
6. Form alternative problem hypotheses and disconfirming checks before suggesting a service; avoid forcing every pain into a sale.
7. Produce a discovery synthesis, evidence gaps and decision-owner map as a draft for qualification.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: business-discovery-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
problem_hypotheses:
  - id: p1
    statement: Rework may arise from ambiguous acceptance
    evidence_refs:
      - e1
    status: unconfirmed
desired_outcomes:
  - metric: accepted-delivery rework rate
    baseline: null
    target: null
stakeholder_disagreements: []
follow_up_questions:
  - Which revisions were caused by acceptance ambiguity?
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: What is the observed impact of the reported problem?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently distinguish stakeholder quotation, observed behavior and analyst inference,
      checking that contrary stakeholder views remain visible.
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
- Independently distinguish stakeholder quotation, observed behavior and analyst inference, checking that contrary stakeholder views remain visible.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Discovery is not validated demand, purchase intent or permission to contact people. Unknown authority and willingness to pay remain unknown.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** A stakeholder requests automation; discovery exposes a possible acceptance problem and proposes a neutral validation question.
- **Bad:** Treats one enthusiastic comment as authorized budget or proven market demand; reject synthesis.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
