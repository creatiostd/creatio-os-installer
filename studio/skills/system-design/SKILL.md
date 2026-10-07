---
id: system-design
realizes_capability: system-design
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Produce a bounded architecture proposal connecting requirements to responsibility boundaries,
  interfaces, failure handling, and measurable acceptance.
applies_to_agents:
  - systems-architect
  - integration-engineer
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/system-design"
---

# System Design

## When to invoke

Produce a bounded architecture proposal connecting requirements to responsibility boundaries, interfaces, failure handling, and measurable acceptance. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Approved problem, users, outcomes and non-goals.
- Current responsibility map, public contracts, versions and failure reports.
- Resource, reversibility, privacy and write constraints.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Assign requirement IDs and observable acceptance checks; expose conflicts and missing decision owners.
2. Map current owners, input/output contracts, source of truth and side effects. Reject any proposed second admission path.
3. Compare at least two feasible boundary arrangements, including retaining the current system, on coupling, recovery, migration effort and evidence gaps.
4. Specify each interface producer, consumer, version, required inputs, outputs, validation failures and idempotency boundary. Idempotency does not authorize retry.
5. Trace unavailable capability, stale context, partial output, interruption and conflicting writes; specify containment and stop conditions.
6. Map requirements to components and verification cases; distinguish deterministic checks from professional judgment and independent assurance.
7. Deliver the preferred option, rejected alternatives, migration/rollback conditions and unresolved human choices as a draft.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: system-design-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
requirements:
  - id: r1
    acceptance: Unknown capability prevents planning
    evidence_refs:
      - e1
interfaces:
  - producer: catalog
    consumer: planner
    version: v1
    failure: missing capability blocks draft
options:
  - id: retain-current
    tradeoff: No migration; r1 unresolved
recommendation:
  option: null
  evidence_refs:
    - e1
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Which interface version is approved?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently trace success and failure paths across every changed boundary against the
      declared contracts.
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
- Independently trace success and failure paths across every changed boundary against the declared contracts.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

A diagram is not implementation evidence. Unverified feasibility and migration estimates remain assumptions.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Two options expose recovery costs; each requirement maps to a check and migration authority remains pending.
- **Bad:** Adds an executor to bypass admission and infers capability from a role title; reject the design.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
