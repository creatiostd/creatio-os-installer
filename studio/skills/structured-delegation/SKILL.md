---
id: structured-delegation
realizes_capability: structured-delegation
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Compile bounded task and handoff packets with explicit dependencies, write scopes, budgets and
  independent assurance.
applies_to_agents:
  - systems-architect
  - engagement-lead
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/structured-delegation"
---

# Structured Delegation

## When to invoke

Compile bounded task and handoff packets with explicit dependencies, write scopes, budgets and independent assurance. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Refined requirement IDs and acceptance criteria.
- Selected-root capability inventory with maturity and unresolved references.
- Actor availability, allowed paths, context refs, budget ceilings and stop rules.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Map each requirement to a task and required capability/skill; reject missing or only declared resources rather than substituting an unrelated title.
2. Give tasks stable IDs, exact inputs, outputs, context refs, acceptance checks, owner and relative write scope.
3. Build dependencies; reject unknown nodes, cycles and requirements with no producing task.
4. Canonicalize write scopes, account for ancestor/descendant collisions and symlink aliases, and sequence conflicting writers; concurrent tasks must have disjoint writes.
5. Allocate resource ceilings with units and unknown estimates explicit. Do not infer that an unknown estimate fits a ceiling; flag admission prerequisites.
6. Assign an assurance actor distinct from each creator, a handoff revision and failure/partial-output disposition.
7. Emit waves and packets as draft proposals; availability, planning or a packet never grants execution authority or bypasses admission.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: structured-delegation-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
tasks:
  - id: t1
    required_skills:
      - requirements-refinement
    depends_on: []
    write_scope:
      - drafts/brief.md
    budget:
      tokens: 2000
      duration_ms: null
    acceptance:
      - r1
    assurance_actor_ref: null
waves:
  - - t1
uncovered_requirements: []
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Is an independent assurance actor assigned?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Independently traverse the full dependency graph, requirement coverage and canonical
      write intersections, including shared ancestors.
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
- Independently traverse the full dependency graph, requirement coverage and canonical write intersections, including shared ancestors.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

A conflict-free graph is not runtime scheduling or permission. Missing skills, unresolved paths or unallocated assurance block the affected packet.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Two tasks target the same directory through different paths; canonical collision forces ordering and explicit handoff.
- **Bad:** Drops a required task or schedules creator and same-actor assurance as independent parallel work; reject packet.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
