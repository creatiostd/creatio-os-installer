---
id: service-economics
realizes_capability: service-economics
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Model service contribution, effort and capacity scenarios using explicit cost evidence and
  transparent assumptions.
applies_to_agents:
  - service-economics-analyst
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/service-economics"
---

# Service Economics

## When to invoke

Model service contribution, effort and capacity scenarios using explicit cost evidence and transparent assumptions. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Versioned scope, deliverable volume, effort estimates and revision assumptions.
- Observed or authorized assumed rates, currency, units and validity dates.
- Candidate revenue scenarios, capacity constraints and overhead allocation rules.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Fix the unit of analysis, time horizon, currency and scope version; separate actual records from scenario assumptions.
2. Build cost components for labor, tools, external inputs, review/rework and allocated overhead; retain source/rate/time basis and avoid double-counting.
3. Compute each component as quantity times rate only when both and their units are known. Report known subtotals separately; missing components make total cost unknown.
4. For each explicit revenue scenario compute contribution as revenue minus the declared cost basis and margin as contribution/revenue; zero revenue makes margin undefined. Label direct versus fully allocated basis.
5. Estimate capacity from constrained-role hours, delivery/rework effort and available periods; expose bottlenecks and distinguish utilization assumptions from observations.
6. Vary uncertain effort, rework and price assumptions across transparent scenarios. Compute break-even only when fixed and positive unit contribution inputs are known; otherwise mark unavailable.
7. Return a draft model with formulas, sensitivity drivers, missingness coverage and human pricing/commitment decisions; never set prices or assert profit improvement.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: service-economics-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
scope_version: v1
currency: example-currency
cost_components:
  - id: labor
    quantity_hours: 10
    rate_per_hour: null
    total: null
    evidence_refs:
      - e1
known_cost_subtotal: 0
missing_cost_components: 1
total_cost: null
revenue_scenario: 1000
contribution: null
margin: null
cost_basis: direct-cost
pricing_decision: pending
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: What applicable labor rate supports the estimate?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently recompute formulas, currency/unit consistency, cost coverage, overhead
      allocation and a sensitivity scenario from cited inputs.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - commitment
    - direction
    - risk
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently recompute formulas, currency/unit consistency, cost coverage, overhead allocation and a sensitivity scenario from cited inputs.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

A subtotal of zero with missing costs is not free service. Scenario economics are not accounting statements, guaranteed demand or pricing authority.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Revenue is supplied but labor rate is absent; total cost, contribution and margin remain null with the gap identified.
- **Bad:** Omits review labor and labels revenue minus tool cost profit without naming the cost basis; reject model.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
