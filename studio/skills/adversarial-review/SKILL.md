---
id: adversarial-review
realizes_capability: adversarial-review
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Challenge a fixed proposal or artifact with concrete counterexamples, failure paths and
  disconfirming evidence.
applies_to_agents:
  - quality-reviewer
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/adversarial-review"
---

# Adversarial Review

## When to invoke

Challenge a fixed proposal or artifact with concrete counterexamples, failure paths and disconfirming evidence. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Artifact revision, creator identity, purpose and acceptance criteria.
- Design assumptions, evidence map and allowed review scope.
- Known risks, trust boundaries and independent reviewer assignment.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Confirm reviewer independence and freeze the artifact revision; a creator may self-check but cannot provide independent assurance.
2. List critical claims and assumptions, ordering them by impact if false rather than rhetorical weakness.
3. Construct concrete counterexamples: missing data, contradictory evidence, stale versions, wrong scope, partial failure and unauthorized side effects as applicable.
4. Trace each counterexample through the artifact or contract; record reproduced versus hypothetical findings and avoid speculative certainty.
5. Grade findings by actual impact, likelihood evidence and recoverability; distinguish acceptance blockers from optional improvements.
6. For each finding provide location, triggering input, expected versus proposed behavior and minimal corrective evidence; preserve valid design constraints.
7. Return accept-for-decision, revise or block with unresolved findings. Verify fixes on the new revision through independently assigned review, without granting human approval.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: adversarial-review-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
reviewed_revision: artifact-v1
findings:
  - id: f1
    severity: blocking
    location: claim-c1
    trigger: missing cost
    observed: claim says free
    expected: unknown
    reproduced: false
    evidence_refs:
      - e1
recommendation: revise
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Can the suspected counterexample be reproduced?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Require a separate actor to confirm material findings against evidence and track
      disposition on the exact revised artifact; do not count the creator response as
      assurance.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - risk
    - direction
    - publication
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Require a separate actor to confirm material findings against evidence and track disposition on the exact revised artifact; do not count the creator response as assurance.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Adversarial review is not permission to perform destructive probes or access extra systems. Hypothetical failures are labeled, and criticism needs specific impact.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Demonstrates that missing cost yields an unsupported savings claim and specifies a null-preserving fix.
- **Bad:** Approves the reviewer’s own artifact or lists vague doubts without triggers and evidence; review is invalid.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
