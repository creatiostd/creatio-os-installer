---
id: operational-efficiency-analysis
realizes_capability: operational-efficiency-analysis
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Analyze observed flow, latency, resource use and rework with quality constraints and honest
  missing-data coverage.
applies_to_agents:
  - operations-analyst
  - service-economics-analyst
  - performance-analyst
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/operational-efficiency-analysis"
---

# Operational Efficiency Analysis

## When to invoke

Analyze observed flow, latency, resource use and rework with quality constraints and honest missing-data coverage. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Versioned event/trial records with Work, timestamps, outcomes and revisions.
- Metric definitions, window, timezone, currencies and resource units.
- Acceptance/rework definitions, baseline cohort and instrumentation gaps.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Reconcile task/revision IDs and duplicates versus repeated attempts; preserve failed, canceled, pending and unknown outcomes.
2. Form comparable cohorts by case, instruction/rubric version, scope and window; separate currencies and unmatched difficulty.
3. Compute observed lead and active time separately with sample sizes and distributions; absent timestamps stay unknown.
4. Reconcile accepted outputs, rework and attempts; expose denominator rules, failures and incomplete records.
5. Sum observed cost within currency only. Any missing cost makes total and cost-per-accepted-output unknown; zero accepted outputs makes the ratio undefined. Label known subtotals.
6. Locate queue, handoff and rework bottlenecks using events, competing explanations and quality regressions.
7. Recommend a bounded experiment with baseline, quality guardrail, window and stop condition; causal explanations remain hypotheses.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: operational-efficiency-analysis-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
cohort:
  case_version: v1
  record_count: 3
  accepted_count: 1
cost:
  currency: example-currency
  known_subtotal: 12
  missing_records: 1
  total: null
  per_accepted_output: null
bottlenecks:
  - candidate: review queue
    evidence_refs:
      - e1
    causal_status: hypothesis
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: What cost belongs to the unmeasured attempt?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Reconstruct denominators, exclusions, cost coverage and one rework chain independently
      from raw records.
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
- Reconstruct denominators, exclusions, cost coverage and one rework chain independently from raw records.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Correlated delay is not causal evidence. Tokens cannot substitute for invoiced cost without an applicable versioned rate.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Two measured attempts plus an unpriced failure yield a known subtotal; total cost and accepted-delivery unit cost remain unknown.
- **Bad:** Drops failures and fills missing costs with zero to claim savings; fail analysis.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
