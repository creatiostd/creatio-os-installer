---
id: evidence-verification
realizes_capability: evidence-verification
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Audit whether claims follow from inspectable evidence at the correct scope, version and
  observation time.
applies_to_agents:
  - systems-architect
  - installation-specialist
  - integration-engineer
  - evaluation-engineer
  - operations-analyst
  - delivery-engineer
  - opportunity-analyst
  - quality-reviewer
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/evidence-verification"
---

# Evidence Verification

## When to invoke

Audit whether claims follow from inspectable evidence at the correct scope, version and observation time. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Claim list, artifact revision and intended decision.
- Source records with locators, capture times, scope and permitted access.
- Applicable acceptance criteria and known counterevidence.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Assign claim IDs and classify each as observation, inference, estimate or recommendation; distinguish absence of evidence from evidence of absence.
2. Resolve source references and inspect the cited passage or record; inaccessible sources make the associated claim unverified.
3. Check origin, observation time, applicable population, units and revision; downgrade stale or out-of-scope evidence explicitly.
4. Recalculate numerical claims and denominators, preserving missing values and excluding incompatible units/currencies from aggregate totals.
5. Look for counterexamples, omitted failures, circular citations and sources derived from the same original; multiple copies are not independent support.
6. Classify supported, contradicted, insufficient or unverifiable per claim; record the exact reason and what evidence would change it.
7. Return a claim-evidence matrix and blocking findings tied to the reviewed revision, without substituting a review verdict for human acceptance.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: evidence-verification-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
claims:
  - id: c1
    kind: inference
    statement: Observed delay may arise in review
    evidence_refs:
      - e1
    verdict: insufficient
    reason: No alternative-cause comparison
blocking_findings: []
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Is there independent corroboration of the inference?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      A separate reviewer must spot-check source resolution, recalculate a material claim and
      assess a contradictory observation.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - risk
    - canonical-promotion
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- A separate reviewer must spot-check source resolution, recalculate a material claim and assess a contradictory observation.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Verification assesses available evidence, not universal truth. Confidence must be justified by coverage, not by fluent wording or invented probabilities.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** A credible source describes another period; retain it as background and mark the current-period claim unverified.
- **Bad:** Cites a summary that cites the draft itself or invents access to a missing source; fail verification.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
