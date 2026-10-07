---
id: delivery-verification
realizes_capability: delivery-verification
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Prepare a draft delivery manifest by verifying contained artifacts, exact bytes, required files
  and acceptance evidence.
applies_to_agents:
  - installation-specialist
  - integration-engineer
  - delivery-engineer
  - quality-reviewer
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/delivery-verification"
---

# Delivery Verification

## When to invoke

Prepare a draft delivery manifest by verifying contained artifacts, exact bytes, required files and acceptance evidence. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Verified artifact root and required relative paths.
- Expected digests and algorithm, or explicit request to establish a baseline snapshot.
- Acceptance criteria, formats and creator/reviewer identities.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Canonicalize root and artifact paths; reject absolute paths, traversal, escaping symlinks and non-regular files before reading bytes.
2. Compare required and observed sets; list missing, unreadable and unexpected files without dropping requirements.
3. Compute declared digests on contained files; distinguish an initial baseline hash from a match to an independently supplied expectation.
4. Bind evidence to artifact revision/digest and check ID; stale evidence cannot satisfy the current requirement.
5. Run available authorized deterministic checks and keep outputs. Unperformed rendering, accessibility or format checks remain pending.
6. Request independent review of manifest and artifacts, with findings and human acceptance/publication gates visible.
7. Emit per-file and per-check status, scope and evidence; recheck for file drift during collection and invalidate affected checks.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: delivery-verification-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
root_ref: verified-artifact-root
artifacts:
  - path: report.md
    sha256: null
    hash_status: pending
    evidence_refs: []
acceptance_checks:
  - id: format-render
    status: pending
    artifact_digest: null
    evidence_refs: []
delivery_status: pending-review
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Was the final format rendered and independently reviewed?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Recheck containment, hashes and every required acceptance result against the final
      artifact revision independently.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - commitment
    - risk
    - publication
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Recheck containment, hashes and every required acceptance result against the final artifact revision independently.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Presence and hashes prove identity, not professional quality, rendering correctness or acceptance.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** Hashes match but visual inspection was not run; manifest stays pending with that check explicit.
- **Bad:** Follows an escaping symlink or accepts a PDF solely because it exists; block readiness.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
