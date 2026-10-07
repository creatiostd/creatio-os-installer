---
id: decision-briefing
realizes_capability: decision-briefing
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Prepare a concise, evidence-linked decision brief with alternatives, consequences, uncertainty and
  the correct existing human owner.
applies_to_agents:
  - systems-architect
  - operations-analyst
  - delivery-engineer
  - service-economics-analyst
  - opportunity-analyst
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/decision-briefing"
---

# Decision Briefing

## When to invoke

Prepare a concise, evidence-linked decision brief with alternatives, consequences, uncertainty and the correct existing human owner. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- One explicit decision question and existing human decision class/owner.
- Reviewed options, evidence, constraints and unresolved findings.
- Decision deadline, reversibility, affected requirements and scope.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. State the exact decision sought and verify its class is direction, commitment, taste, risk, canonical-promotion or publication; do not invent a new authority class.
2. Summarize the current situation with a small set of source-linked facts, clearly separating interpretation.
3. Present feasible alternatives including defer or retain-current where meaningful, with expected outcomes, effort/cost basis and tradeoffs.
4. Describe risks, missing evidence, reversibility and consequences of delay without fabricating precise probabilities.
5. Recommend an option conditionally, explain why it dominates under stated assumptions and name the evidence that would change the recommendation.
6. Attach acceptance/review state and unresolved blockers for the exact artifact revision; keep automatic execution false.
7. End with the requested human decision, owner and next bounded action after a recorded decision; an unreturned or silent response remains pending.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: decision-briefing-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
decision:
  class: direction
  owner_ref: assigned-human-owner
  question: Which scope option should proceed?
  state: pending
options:
  - id: defer
    consequence: Collect missing evidence
    evidence_refs:
      - e1
recommendation:
  option: defer
  condition: Material evidence is incomplete
next_action: Await recorded decision
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Has the human owner recorded a decision?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently confirm option fairness, evidence links, disclosed uncertainty and
      alignment between the requested decision and the existing authority class.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - direction
    - commitment
    - taste
    - risk
    - canonical-promotion
    - publication
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently confirm option fairness, evidence links, disclosed uncertainty and alignment between the requested decision and the existing authority class.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Recommendation is not authorization. Do not treat silence, a review pass or prior unrelated approval as consent to commit, publish or promote.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** The brief recommends a scope with an explicit unknown cost and seeks commitment from the named human owner.
- **Bad:** Marks accepted because no objection arrived or hides a feasible alternative; reject the brief.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
