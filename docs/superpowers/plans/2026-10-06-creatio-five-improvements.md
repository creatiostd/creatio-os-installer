# Creatio OS Five Improvements Implementation Plan

> **For agentic workers:** Execute these tasks in order, preserving the current `p10-rc` worktree and its pre-existing changes. Keep a test and evidence record for each task.

**Goal:** Make installation, diagnosis, workspace operation, first use, and production-root preparation safer and clearer.

**Architecture:** Keep the CLI as the operator entry point. Reuse existing instance validation and canonical Product Operations contracts; add no second source of authority. Production root eligibility is verified per exact root and remains separate from activation.

**Tech Stack:** Node.js >=20, ES modules, `node:test`, Commander.

**Spec:** `docs/architecture/CREATIO_OS_OPERATIONAL_ARCHITECTURE_V1.md`, `docs/architecture/reviews/p10-production-activation-scope-001.md`.

## Global Constraints

- Preserve existing files in the dirty worktree and the installed client project.
- Keep explicit human gates, exact client isolation, audit-before-Runtime, no automatic fallback and no automatic same-mutation retry.
- Do not activate production connectors or live external effects as part of these improvements.
- Do not commit, push, merge or publish without a separate user request.

## Review Focus

- `init` invoked from the installer repository must stop before any generated file is written.
- A `ready` instance with workspace drift must be reported, not silently accepted.
- Upgrading a client instance must not overwrite client-owned content.
- Workspace guidance must identify canonical backing rather than duplicating it.
- Root verification must fail closed on symlinks, scope drift and inaccessible paths.

---

### Task 1: Safe initialization target

**Files:** `src/lib/initTargetGuard.js`, `src/commands/init.js`, `tests/commands/initTargetGuard.test.js`.

- [ ] Test that the installer source root and its worktrees are rejected before the wizard.
- [ ] Test that a normal empty client directory remains eligible.
- [ ] Implement the guard and display the resolved target before the wizard.
- [ ] Run focused tests and `git diff --check`.

### Task 2: Diagnose and update existing instances

**Files:** `bin/creatio-os.js`, `src/lib/instanceDoctor.js`, `src/lib/instanceUpdater.js`, `tests/commands/instanceLifecycle.test.js`.

- [ ] Add `creatio-os doctor` using existing final validation without mutation.
- [ ] Add a dry-run-first `creatio-os update` that only updates managed files/projections and refuses client-content conflicts.
- [ ] Test missing files, drift, no-op update and protected client content.
- [ ] Run focused tests and `git diff --check`.

### Task 3: Operator workspace guidance

**Files:** `src/lib/operationalWorkspaceSpec.js`, `src/lib/nextSteps.js`, `tests/lib/operationalWorkspaceSpec.test.js`.

- [ ] Make the index show concrete operator actions and canonical destinations in Portuguese.
- [ ] Preserve deterministic projection and one-authority validation.
- [ ] Test generated content and fresh install.

### Task 4: Guided first-use journey

**Files:** `src/lib/firstUseGuide.js`, CLI wiring, tests.

- [ ] Expose a read-only guide for intake → Work → governed execution → draft Deliverable → review.
- [ ] Identify human decisions and stop points; create no Work or Runtime execution.
- [ ] Test output and command behavior.

### Task 5: Per-root production verification preparation

**Files:** `src/connectors/local-fs-production-root.js`, decision/preflight docs, tests.

- [ ] Verify a proposed canonical root and exact client/Work/path scope without registering a credential.
- [ ] Reject symlink escape, missing/inaccessible root and scope mismatch.
- [ ] Record a reviewable verification result; preserve separate human activation decision.
- [ ] Run focused connector/governance tests, full regression and `git diff --check`.
