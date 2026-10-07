---
id: integration-validation
realizes_capability: integration-validation
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Validate versioned interface compatibility and exact integration scope from contracts and bounded
  verification evidence.
applies_to_agents:
  - installation-specialist
  - integration-engineer
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/integration-validation"
---

# Integration Validation

## When to invoke

Validate versioned interface compatibility and exact integration scope from contracts and bounded verification evidence. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Producer/consumer schemas, versions, success and failure behavior.
- Opaque binding references for connector, environment, capability, root and Work; never secret values.
- Health, revocation, timeout and provenance evidence with observation times.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Build a producer/consumer matrix of field meaning, requiredness, type, version and owner; reject undocumented coercion of missing data.
2. Describe exact proposed scope, separating declared support, installed availability and authorized activation.
3. Map each requested capability to its binding and ceiling; block wrong root, Work, environment or capability even when connector names match.
4. Assess health age, revocation evidence and coverage; historical call success is not current health.
5. Inspect success, malformed input, partial output, timeout, revoked binding and path-escape cases. Run only already-authorized local checks; otherwise mark pending.
6. Check provenance and handling of uncertain effects. Require reconciliation before a separately authorized retry; infer no provider fallback.
7. Return pass/fail/pending per interface and binding with evidence and next action; preserve the separate activation decision.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: integration-validation-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
interfaces:
  - id: interface-1
    producer_version: v1
    consumer_version: v1
    compatibility: pending
    evidence_refs:
      - e1
binding:
  reference: opaque-binding-ref
  health: unknown
  activation: not-authorized
negative_cases:
  - case: wrong-root
    status: pending
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Is exact-binding health current?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Challenge one wrong-scope case and reconcile each compatibility verdict with the pinned
      contract versions and results.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - risk
    - commitment
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Challenge one wrong-scope case and reconcile each compatibility verdict with the pinned contract versions and results.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Schema compatibility does not establish semantic correctness or live authorization. Never place secret values in the draft.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Matching schemas with stale health yield schema-compatible and binding-pending results separately.
- **Bad:** Treats a pilot binding as production access or retries an uncertain timeout; block recommendation.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
