# System Evolution Implementation Plan

> Execute with executing-plans; repository authority and tracked evidence take precedence over skill defaults.

**Goal:** Deliver the six authorized stages as reusable, testable installer capabilities.
**Architecture:** Product-owned read-only operations compose existing registries and lifecycle tools; Studio owns versioned specialist instructions. Admission remains the only runtime entry.
**Tech Stack:** Node >=20, ESM, node:test, existing js-yaml and commander.
**Spec:** `docs/architecture/creatio-system-evolution-v1.md`.

## Global constraints

Preserve Phase 10 activation/provider boundaries and existing dirty state.
No new dependencies, client edits, automatic external actions or maturity claims
based solely on instruction files. Reuse the current isolated p10-rc worktree.
Keep progress in this tracked plan, not only conversation or ignored state.

## Review focus

- Selected installation must not borrow newer source capabilities.
- Symlinks and traversal cannot escape selected roots.
- Unknown metrics must never be counted as free work or success.
- A plan cannot silently drop requirements or authorize tool execution.
- New packaged specialists must survive installation and versioned upgrade.

## Interface ledger

Catalog -> planner: entries `{id, layer, capabilities, skills, maturity, issues}`.
Planner -> operator: immutable draft tasks/waves/delegations and human decisions.
Trials -> analyzer: explicit case/version/currency, outcomes and observed usage.
Lifecycle -> preflight: existing diagnosis/update/root inspection, read-only.
Artifacts -> verifier: exact root, relative paths, digest and acceptance evidence.
Studio -> catalog: canonical role/capability registries and manifest skills.

### Task 1: Inventory
- [x] Tests first: `tests/agent-operations/catalog.test.js` (missing refs, duplicates, source/instance isolation).
- [x] Implement `src/agent-operations/catalog.js` and safe filesystem helpers.
- [x] CLI `agents inventory` with source/instance selection; never activates.
- [x] Run targeted tests and record evidence below.

### Task 2: Coordination and context
- [x] Tests first: `tests/agent-operations/planner.test.js` (DAG, budgets, missing skill, write collisions, creator/assurance).
- [x] Implement `src/agent-operations/planner.js`; emit scoped delegation packets with bounded context refs.
- [x] CLI `agents plan --input`.
- [x] Run targeted tests and record evidence below.

### Task 3: Evaluation and efficiency
- [x] Tests first: `tests/agent-operations/evaluation.test.js` (unknown costs, incompatible trials, quality regressions).
- [x] Implement `src/agent-operations/evaluation.js`; CLI `agents evaluate --input`.
- [x] Record a controlled baseline; no claim of field efficacy.

### Task 4: Installation and integration
- [x] Tests first: `tests/agent-operations/preflight.test.js` and disposable package install/upgrade checks.
- [x] Implement `src/agent-operations/preflight.js` composing existing diagnosis, update preview and connector scope.
- [x] CLI `agents preflight` and documentation of versioned installation.

### Task 5: Analysis and delivery
- [x] Tests first: `tests/agent-operations/delivery.test.js` (missing files, escape, digest drift, pending acceptance).
- [x] Implement `src/agent-operations/delivery.js`; CLI `agents delivery --input`.
- [x] Draft manifests preserve pending human/format review.

### Task 6: Specialists and integration
- [x] Add reusable specialist agents and substantive skills to Studio manifest and canonical registries.
- [x] Version Studio upgrade; extend relevant existing agents without duplicating identity.
- [x] Integration tests exercise CLI, install/upgrade, inventory, plan, measurement and delivery.
- [x] Run full suite and independent read-only review; correct significant findings.
- [x] Record final implementation evidence and remaining field evaluation requirements.

## Progress

- Baseline: 33/33 agent foundation, capability registry and continuity tests pass.
- Existing isolation verified: p10-rc, branch cru1-prep-corrective, base afc4a81.
- Pre-existing untracked instance directories are outside the change set.
- Ruling: retain the historical Phase 10 checkpoint and add an explicitly authorized
  development program; adoption does not activate production bindings.

- Stage 1: catalog and CLI implemented; 5 behavior tests pass, including duplicate/malformed references and installed/source isolation.
- Stage 2: draft DAG planning and client/Work validation implemented; 7 behavior tests pass. Runtime admission unchanged.
- Stage 3: descriptive trial analysis implemented; 5 tests pass for missing costs, incomparable trials and quality regression.
- Stage 4: preflight composes existing APIs; 3 tests pass, full install/upgrade test awaits Stage 6 package.
- Stage 5: delivery verification implemented; 5 tests pass for real artifacts, hashes, path escapes, missing evidence and pending human decision.
- Stage 6 supporting deterministic economics implemented; 2 tests pass. Studio pack in isolated staging.
- Regression checkpoint: continuity + governed autonomy 50/50 PASS.
- Ruling: legacy skill procedure ids may differ from capability ids; validate explicit realizes_capability and retain supported legacy id mapping.
- Ruling: Work records are instance-scoped and have no clientSlug; verify the root identity plus canonical getWork, not an invented field.

- Stage 6 integrated: eight new agents, 20 skills; source Studio 0.2.0-experimental, CLI 0.3.0-experimental.
- Disposable fresh install and versioned upgrade both PASS; installed drift rejected and client-owned fixture file preserved.
- Focused agent operations: 32/32 PASS. First full regression: 2662 tests, 2660 PASS, two expected authoring/extension test mismatches.
- Corrected source quoting and performance-analyst expected skill extensions; related set 81/81 PASS.
- Ruling: select by declared capabilities, not an agent title; the integration engineer legitimately covers system-design. Updated an overconstrained integration assertion.
- Independent review completed: one P1 and three P2 findings reproduced and corrected,
  with five added regression cases. Work containment/identity, unknown acceptance,
  cohort versions/conditions and invoked-skill contracts are now checked.
- Final code regression: `npm test` — 2669/2669 PASS, zero failures/skips.
- Final focused operations: 39/39 PASS. Inventory: 38 entries, 21 instruction-ready,
  10 declared and 7 absent; no incomplete Studio roles.
- Final evidence and evaluation protocol:
  `docs/architecture/reviews/system-evolution-v1-verification.md`.
- Construction stages complete. Field calibration, integration into the primary
  branch and installation into real client projects remain separate next actions.

- First authorized internal Work executed: `internal-installation-pilot-v1`.
  Historical README 6/12; specialist runbook 12/12 on current documentary rubric.
  Initial authoring plus one coordinator correction: 295909 ms; cost/tokens unknown.
  Historical conditions differ, so efficiency comparison is `not-comparable`.
  Independent final revision review passed; human acceptance remains pending.
  Evidence: `docs/evaluations/internal-installation-pilot-v1/RESULTADO.md`.

- Second cycle executed with three identical prospective cases, common source
  snapshots/rubric/model/effort and independent masked review. Both flows 24/24;
  zero requested corrections. Specialist procedure used 109562 ms vs 96041 ms
  authoring and 284480 vs 271001 native reported tokens (including cache).
  Native metadata now measures authors, shared review and current coordinator
  turn separately; no monetary price inferred. No efficiency improvement shown.
  Full elapsed timeline, consumption and review ledger:
  `docs/evaluations/equivalent-cases-cycle-v2/RESULTADO.md`.

- Third cycle executed on three complex controlled diagnostic cases: contradictory
  checks, partial upgrade/audit failure with local conflict, and incorrect
  Work binding plus escaping symlink. Same two-skill intervention and masked
  independent review: both 24/24, zero author corrections. Specialists used
  134468 ms vs 115604 ms and 493277 vs 393157 native tokens.
  No incremental benefit demonstrated; lean diagnostic flow recommended, with
  targeted escalation for a concrete unresolved capability gap. Draft routing
  decision and complete measurement evidence:
  `docs/evaluations/complex-cases-cycle-v3/RESULTADO.md`.
  Human review pending; no runtime or production-routing policy changed.

- Fourth cycle delivered a real installer fix: explicit history-write warning
  after an applied upgrade, propagated through updater and CLI. Independent
  specialist review reproduced F1: later index-write failure lost committed
  state/warnings. Added two RED-to-GREEN regressions and structured partial
  update reporting; independent targeted verification accepted v2 for decision.
  Final focused 28/28 and full regression 2675/2675 PASS, no skips.
  Concrete reviewer contribution observed; no causal specialist-efficiency or
  monetary saving claim. Evidence and routing recommendation:
  `docs/evaluations/real-delivery-cycle-v4/RESULTADO.md`.
