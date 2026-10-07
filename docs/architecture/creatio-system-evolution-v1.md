# Creatio System Evolution V1

Status: implementation authorized by workspace-owner on 2026-10-07.
Implementation: six stages delivered locally; field evaluation pending.
Evidence: `docs/architecture/reviews/system-evolution-v1-verification.md`.

## Scope and authority

The owner adopted the six-stage construction proposal for the reusable
creatio-os-installer product, followed by evaluation. This authorizes source
implementation, local tests, disposable installation tests and draft specialist
outputs. The Phase 10 production decision remains historical; its connector
activation gate is unchanged. No client installation is the development target.

## Architecture

Extend existing Product Operations, Studio distribution, Context/Memory and
Execution Control boundaries. The new agent-operations surface is a read-only
catalog, bounded planner, evaluation analyzer, installation/integration
preflight and delivery verifier. It does not become another admission path.
Runtime execution continues through admission-composer. Human direction,
commitment, risk, publication, spending and promotion remain human decisions.

The canonical source registries remain authoritative. Inventory reports core
declarations and Studio roles separately, including overlaps and unresolved
references. Physical instructions mean instruction-ready, not evaluated or
production-active. Availability is derived from the selected source or installed
Studio snapshot, never silently inherited from the installer source.

## Stages

1. Inventory: resolve declared identities, capabilities, skills and missing
   references; distinguish absent, declared and instruction-ready resources.
2. Coordination: compile bounded, client/Work-scoped task graphs with explicit
   acceptance criteria, context references, budgets and independent assurance.
   Reject missing capabilities, cycles, unknown dependencies and conflicting
   writes; output delegation packets, not execution authority.
3. Evaluation: aggregate explicit trial outcomes, duration, token use, monetary
   evidence and rework; retain unknown values; compare only compatible cases.
4. Installation/integration: expose diagnosis and versioned update previews
   using the existing lifecycle; report connector scope without activating it.
   Verify fresh installation and upgrade on disposable instances.
5. Analysis/delivery: validate evidence and contained artifact paths; verify
   hashes, required files and explicit acceptance checks; create draft delivery
   manifests and decision briefs. Unverified format checks remain pending.
6. Specialization: distribute six cross-cutting specialists, service economics
   and an opportunity specialization; extend existing role skills for discovery,
   proposals, case evidence, learning, context and adversarial review. Keep new
   professional capability calibration explicitly pending until evaluated.

## Acceptance and measurement

Each stage needs behavioral tests and executable operator access. The complete
change needs continuity, governance, distribution and full regression checks,
plus an independent review. Synthetic/local trials prove mechanics only. Actual
quality improvement, cost per accepted delivery and business performance need
representative real work and human assessment; no invented improvement target.

## Boundaries

- No automatic provider fallback or retry of uncertain effects.
- No automatic activation of new connectors, publication or client upgrades.
- Native-only Desktop policy is retained.
- Source edits preserve pre-existing untracked instance directories.
- New specialists produce drafts; deterministic tools verify observable facts.
- Missing or partial metrics remain unknown, not zero or successful.

Implementation plan: `docs/superpowers/plans/2026-10-07-system-evolution.md`.
