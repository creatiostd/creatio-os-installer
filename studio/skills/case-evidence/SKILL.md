---
id: case-evidence
realizes_capability: case-evidence
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Assemble a reusable case evidence draft connecting problem, intervention, observed outcome and
  limits without overstating attribution.
applies_to_agents:
  - delivery-engineer
  - opportunity-analyst
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/case-evidence"
---

# Case Evidence

## When to invoke

Assemble a reusable case evidence draft connecting problem, intervention, observed outcome and limits without overstating attribution. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Authorized evidence set, reuse/privacy permissions and redaction requirements.
- Problem baseline, intervention timeline, artifacts and observed outcomes.
- Acceptance records, context changes and available comparison evidence.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Set the case purpose and permissible disclosure scope; use generic/anonymized references until reuse rights and identity disclosure are explicitly approved.
2. Build a timeline linking baseline, intervention, artifact revisions, review and outcome observations.
3. Verify outcome metrics against source records, definitions, windows and units; missing baselines prevent before/after claims.
4. Distinguish delivered outputs from downstream effects and association from causality; retain concurrent changes and negative outcomes.
5. Create a claim-evidence matrix for each proposed case statement, including permissions and independently verified artifact identity.
6. Draft the case narrative with problem, approach, observed results, limitations and applicability; withhold unsupported claims and sensitive details.
7. Submit evidence and draft for independent review and any required publication/promotion decisions. Do not publish testimonials or imply endorsement.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: case-evidence-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
case_ref: anonymized-case-1
timeline:
  - event: artifact-reviewed
    artifact_revision: v1
    evidence_refs:
      - e1
claims:
  - id: c1
    statement: Artifact completed review
    evidence_refs:
      - e1
    attribution: output-only
baseline: null
outcome_change: null
reuse_permission: pending
publication_status: draft
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Is external reuse of the underlying evidence authorized?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently verify a result claim, baseline comparability, attribution language and
      reuse/redaction scope before publication consideration.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - risk
    - publication
    - canonical-promotion
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Independently verify a result claim, baseline comparability, attribution language and reuse/redaction scope before publication consideration.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Successful delivery is not proof of business impact. Redaction does not itself grant reuse rights, and a case draft is not an endorsement.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Review completion is reported as an output while downstream revenue impact remains unmeasured.
- **Bad:** Invents percentage improvement without a baseline or publishes an unapproved named testimonial; block reuse.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
