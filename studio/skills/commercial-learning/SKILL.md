---
id: commercial-learning
realizes_capability: commercial-learning
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Synthesize observed discovery, qualification, proposal and delivery economics into bounded
  commercial learning candidates.
applies_to_agents:
  - service-economics-analyst
  - opportunity-analyst
  - performance-analyst
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/commercial-learning"
---

# Commercial Learning

## When to invoke

Synthesize observed discovery, qualification, proposal and delivery economics into bounded commercial learning candidates. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Authorized versioned opportunity/proposal outcomes and observation window.
- Qualification definitions, scope versions, economics and loss/no-decision evidence.
- Intended learning question, comparability rules and known data gaps.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Normalize opportunity IDs, stages, event dates and outcome definitions; preserve open, lost, withdrawn and no-decision cases.
2. Build cohorts by service scope, channel/context, period and qualification rules; explain exclusions and avoid mixing stage definitions.
3. Compute conversion only for a defined eligible denominator and sufficiently observed window; show unresolved/censored cases separately.
4. Connect proposal assumptions to observed delivery effort, rework and accepted outputs without silently filling missing cost records.
5. Compare reasons for wins, losses and scope changes, separating recorded reasons from analyst interpretations and selection bias.
6. Form learning candidates with counterexamples, coverage and proposed scope/economics experiments; no anecdote becomes a universal sales rule.
7. Return commercial hypotheses and decision briefs for independent review and human direction; do not alter prices, contact prospects or promote lessons automatically.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: commercial-learning-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
cohort:
  scope_version: v1
  eligible: 5
  won: 1
  lost: 1
  unresolved: 3
resolved_conversion:
  numerator: 1
  denominator: 2
  value: 0.5
all_eligible_observed_win_fraction: 0.2
final_conversion: null
learning_candidates:
  - statement: Scope clarity may affect decision time
    evidence_refs:
      - e1
    status: hypothesis
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: How will unresolved opportunities eventually conclude?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently reconstruct cohort denominators, censoring, scope comparability and the
      link between commercial assumptions and observed delivery evidence.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - direction
    - commitment
    - canonical-promotion
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently reconstruct cohort denominators, censoring, scope comparability and the link between commercial assumptions and observed delivery evidence.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Resolved-case conversion may be biased and must not be labeled final cohort conversion. Commercial records rarely isolate causality or justify guaranteed revenue.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** One win, one loss and three open cases yield 50% among resolved and 20% observed wins overall, with final conversion unknown.
- **Bad:** Reports a 50% final win rate after excluding the three open cases without disclosure; reject the conclusion.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
