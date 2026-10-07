---
id: learning-synthesis
realizes_capability: learning-synthesis
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Convert versioned trial and delivery observations into bounded learning candidates with contrary
  evidence and transfer limits.
applies_to_agents:
  - evaluation-engineer
  - operations-analyst
  - performance-analyst
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/learning-synthesis"
---

# Learning Synthesis

## When to invoke

Convert versioned trial and delivery observations into bounded learning candidates with contrary evidence and transfer limits. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Trial/delivery records, protocols, rubric versions and observed outcomes.
- Context boundaries, known failures and prior hypotheses.
- Intended reuse domain and existing canonical knowledge references.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Index observations by case, scope, time, instruction and rubric version; preserve failed and inconclusive records.
2. Separate direct observations, interpretations, causal hypotheses and proposed operating rules.
3. Group only comparable evidence and identify repeated mechanisms, contradictory cases and selection effects.
4. For each candidate learning state supporting records, counterevidence, confidence rationale, applicable conditions and expiry/refresh triggers.
5. Test transfer boundaries: identify changes in domain, task difficulty, evidence access or tools that invalidate generalization.
6. Propose a discriminating next experiment and explicit adoption/rejection evidence; do not manufacture improvement targets.
7. Publish candidate learnings and supersession links for independent review; institutional or canonical promotion remains a human decision.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: learning-synthesis-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
learnings:
  - id: l1
    statement: Review queue may dominate elapsed time
    evidence_refs:
      - e1
    counterevidence_refs: []
    confidence: low
    applies_when: same measured workflow
    does_not_establish: causal improvement
    next_test: separate active and queue time
promotion_status: candidate-only
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Does the observation transfer to another workload?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently challenge a candidate using a failed or contradictory case and inspect the
      stated transfer limits.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - direction
    - canonical-promotion
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently challenge a candidate using a failed or contradictory case and inspect the stated transfer limits.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Repeated wording is not replicated evidence. Synthetic results, small samples and unmeasured covariates constrain generalization.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** A pattern in local fixtures becomes a low-confidence hypothesis with a field test and explicit domain limit.
- **Bad:** Writes the hypothesis into canonical instructions as proven best practice with no human promotion; reject.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
