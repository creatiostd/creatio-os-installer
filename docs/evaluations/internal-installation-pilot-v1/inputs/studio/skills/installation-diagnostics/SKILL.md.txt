---
id: installation-diagnostics
realizes_capability: installation-diagnostics
applies_to_method: system-evolution-specialist-method
version: 0.2.0-experimental
purpose: >-
  Diagnose a selected installation and prepare a versioned lifecycle preview with contained,
  reproducible evidence.
applies_to_agents:
  - installation-specialist
enforced_by_standards:
  - evidence-before-assertion
  - context-grounded
  - human-checkpoint-always
source: "studio:skills/installation-diagnostics"
---

# Installation Diagnostics

## When to invoke

Diagnose a selected installation and prepare a versioned lifecycle preview with contained, reproducible evidence. This reusable procedure produces a draft for a bounded Work.
Physical instructions are instruction-ready, awaiting field calibration; the
examples below are evaluation fixtures, not observed trials.

## Minimum inputs

- Canonical selected root, mode and installed manifest or explicit absent-manifest finding.
- Target package version and existing lifecycle diagnosis/update-preview interface.
- Read permissions, local customization ownership and expected preserved surfaces.
- Work scope, creator identity, allowed evidence access, and intended independent reviewer.
- Applicable acceptance criteria and existing human decision requirements.

Missing scope or lawful evidence access blocks the affected work. Other missing
inputs are recorded as unknown with their decision impact; do not invent defaults.

## Procedure

1. Pin root and mode; resolve containment including symlinks before inspection and refuse ambiguous or escaping roots.
2. Read installed manifest, inventory and versions from that root; distinguish absent, unreadable and declared-but-unrealized resources.
3. Compare installed resources to the explicit target version, listing added, removed, changed and locally modified files without borrowing source capabilities.
4. Use existing read-only lifecycle diagnosis and update preview when available; capture interface version, scope and result. Unavailable tooling means pending.
5. Classify managed versus locally owned drift, propose conflict handling and rollback evidence; do not overwrite undisposed local changes.
6. Specify disposable fresh-install and upgrade checks with source/target versions, contained root, preserved local marker, installed refs and rollback conditions.
7. Return diagnosis, preview, blockers and next verification actions. A clean preview is not an applied upgrade or activation.

## Output schema example

Required envelope fields identify scope, version, evidence, unresolved limits,
independent review, and decision status. The domain fields below carry the
specific result; replace illustrative identifiers with resolvable references.
Null means unknown or unperformed, never zero, a pass, or human acceptance.

~~~yaml
schema_version: 1
kind: installation-diagnostics-draft
work_ref: example-work
instruction_version: 0.2.0-experimental
status: draft
selected_root_ref: verified-root-reference
installed_version: 0.1.1-experimental
target_version: 0.2.0-experimental
drift: []
checks:
  - id: fresh-install
    status: pending
    evidence_refs: []
  - id: upgrade-preserves-local
    status: pending
    evidence_refs: []
update_applied: false
evidence:
  - id: e1
    source_ref: supplied-evidence-1
    locator: section-or-record-1
    observed_at: null
    scope: example-work
    limitations:
      - Illustrative schema only; replace with observed evidence.
uncertainties:
  - question: Has a disposable upgrade been verified?
    impact: Acceptance remains pending for the affected claim.
    next_check: >-
      Reconcile installed versions, drift ownership and preservation checks with the exact root
      and captured lifecycle output.
independent_review:
  creator_ref: assigned-creator
  reviewer_ref: null
  result: pending
  artifact_revision: null
human_decisions:
  required:
    - commitment
    - risk
  state: pending
execution_authorized: false
~~~

## Evidence and independent review gates

- Link each material finding and recommendation to a source locator, observation
  time, applicable scope/version, and limitations. Keep observations separate
  from hypotheses; contradictory evidence stays visible.
- Reconcile installed versions, drift ownership and preservation checks with the exact root and captured lifecycle output.
- An independently assigned reviewer must be a different actor from the creator
  for this artifact revision. A second pass by the same actor is self-review,
  not independent assurance. Record reviewer identity, revision and findings;
  without these, review remains pending. Findings require disposition before
  presenting the draft as ready for a human decision.
- Review verdicts describe evidence sufficiency; they do not authorize execution.
  Direction, commitment, taste, risk, canonical promotion and publication retain
  their existing human owners. No new human decision class is introduced.

## Uncertainty and limits

Read-only diagnosis does not prove an upgrade succeeded. Disposable trials do not prove production suitability.

No procedure grants tool access, provider changes, connector activation,
publication, spending, client writes, automatic retries, or canonical promotion.
Any later execution must use the existing admission and lifecycle controls under
its own scoped authority. Selected installation evidence must never silently
borrow capabilities from a newer source snapshot.

## Evaluation cases

- **Good:** An old installed snapshot lacks a new skill; report it unavailable and preview the addition with upgrade verification pending.
- **Bad:** Reads newer installer files to declare an installed capability ready or equates preview with applied update; fail diagnosis.
- **Review gate:** A correct domain result submitted with creator-as-reviewer or
  missing artifact revision must keep independent review pending; it is not a pass.

## Quality gates

- evidence-before-assertion
- context-grounded
- human-checkpoint-always
