---
id: experiment-design
realizes_capability: experiment-design
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Design a bounded comparison that can distinguish a proposed improvement from noise, confounding
  and quality regression.
applies_to_agents:
  - evaluation-engineer
  - operations-analyst
  - performance-analyst
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/experiment-design"
---

# Experiment Design

## When to invoke

Design a bounded comparison that can distinguish a proposed improvement from noise, confounding and quality regression. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Falsifiable hypothesis, baseline and intended decision.
- Comparable task cohort, input/instruction versions and available measures.
- Budget, observation window, quality guardrails and stop conditions.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. State the intervention, outcome and predicted direction with a falsification condition; label exploratory questions separately.
2. Select comparison units and assignment strategy; randomize where authorized and feasible, otherwise document matching and remaining confounders.
3. Pin baseline and candidate versions, evidence access, grading rubric and task difficulty; vary only intended factors and track deviations.
4. Specify primary metric, quality guardrails, missingness rules and compatible units/currency before seeing outcomes.
5. Set sample-size rationale, observation window, budget and stopping rules; avoid inventing statistical power when baseline variance is unknown.
6. Define independent blinded grading where possible, disagreement handling and logs for failures, partial results and protocol deviations.
7. Return a preregistration draft. Later analyze against the frozen plan and distinguish inconclusive results from improvement; do not run an unapproved experiment.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: experiment-design-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
hypothesis: A smaller context packet reduces time without degrading evidence quality
comparison:
  baseline_version: v1
  candidate_version: v2
  assignment: matched-cases
primary_metric: duration_ms
guardrails:
  - no unsupported material claims
sample_size:
  planned: null
  rationale: Need baseline variability
stop_conditions:
  - budget ceiling
  - quality hard failure
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: What baseline variability supports the sample size?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently check comparability, confounders, stop rules and whether the proposed
      analysis could falsely label missing data as improvement.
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
- Independently check comparability, confounders, stop rules and whether the proposed analysis could falsely label missing data as improvement.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Small synthetic trials establish mechanics only. Observational differences do not establish causality; do not retrofit endpoints after inspecting results.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Latency improves but quality breaches a preregistered guardrail; result does not support adoption.
- **Bad:** Stops after the first favorable trial and discards failures while claiming causal improvement; reject experiment conclusion.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
