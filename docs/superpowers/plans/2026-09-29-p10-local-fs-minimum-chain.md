# P10 local-fs Minimum Chain Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build one bounded, read-only, governed `local-fs` connector chain without production approval or pilot activation.

**Architecture:** Adapt the existing concrete adapter to the Phase 7 connector contracts through a focused connector module. Keep physical roots inside an internal credential store, require scoped health before execution, normalize every result/error as untrusted evidence, and reuse the existing admission plus governed-continuation path for the final validation. A reversible registry lifecycle controls enable, disable, replacement, and rollback while preserving history.

**Tech Stack:** Node.js ESM, `node:test`, existing Phase 5–9 contracts and journals.

**Spec:** User-provided P10 prompts 1–5 in the active conversation.

## Global Constraints

- Capabilities are exactly `fs.read`, `fs.stat`, and `fs.list`.
- All capabilities are read-only; no filesystem write operation is exposed.
- Public contracts contain opaque references only, never physical roots or credential material.
- Client, environment, connector, capability, health, and lifecycle checks fail closed.
- Existing admission, Runtime authority, human gates, autonomy audit, and client isolation remain unchanged.
- No connector becomes `production-approved`; no pilot is activated.

## Review Focus

- A symlink or `..` path must not escape the authorized root.
- A repeated request must return the same durable evidence without invoking the adapter twice.
- Revoked credentials and stale health must block before filesystem access.
- A disabled or version-mismatched connector must not silently fall back.
- Rollback must restore the prior version while retaining every lifecycle event.

---

### Task 1: Phase 7 manifest and registry

**Files:**
- Create: `src/connectors/local-fs.js`
- Create: `tests/connectors/local-fs-registry.test.js`

**Interfaces:**
- Produces: `LOCAL_FS_CONNECTOR_MANIFEST`, `registerLocalFsConnector(registry)`.

- [ ] Write failing manifest and registry tests.
- [ ] Run the targeted test and confirm missing exports fail.
- [ ] Implement the immutable Phase 7 manifest and registration helper.
- [ ] Run targeted tests, `git diff --check`, and `npm test`.
- [ ] Commit only Task 1 files when a commit boundary is requested.

### Task 2: Explicit binding and opaque credential reference

**Files:**
- Modify: `src/connectors/local-fs.js`
- Create: `tests/connectors/local-fs-credential-boundary.test.js`

**Interfaces:**
- Produces: `LocalFsCredentialStore`, `registerLocalFsPilotBinding(...)`.

- [ ] Write failing scope, revocation, and non-exposure tests.
- [ ] Run the targeted test and confirm missing behavior fails.
- [ ] Implement private-root storage and public opaque descriptors.
- [ ] Run targeted tests, `git diff --check`, and `npm test`.
- [ ] Commit only Task 2 files when a commit boundary is requested.

### Task 3: Scoped health and invocation provenance

**Files:**
- Modify: `platform-core/public/contracts/connector.contract.js`
- Modify: `src/connectors/local-fs.js`
- Create: `tests/connectors/local-fs-health.test.js`

**Interfaces:**
- Produces: `LocalFsHealthStore`, `buildLocalFsInvocationProvenance(...)`.

- [ ] Write failing health, staleness, root, and provenance tests.
- [ ] Run the targeted test and confirm missing behavior fails.
- [ ] Implement scoped health evidence and opaque credential provenance.
- [ ] Run targeted tests, `git diff --check`, and `npm test`.
- [ ] Commit only Task 3 files when a commit boundary is requested.

### Task 4: Read-only execution and durable evidence

**Files:**
- Modify: `src/connectors/local-fs.js`
- Create: `tests/connectors/local-fs-execution.test.js`

**Interfaces:**
- Produces: `executeLocalFsRead(...)`, `readLocalFsEvidence(...)`.

- [ ] Write failing stat/list/read and boundary tests.
- [ ] Run the targeted test and confirm missing behavior fails.
- [ ] Implement exact capability dispatch, normalized records, and immutable evidence.
- [ ] Run targeted tests, `git diff --check`, and `npm test`.
- [ ] Commit only Task 4 files when a commit boundary is requested.

### Task 5: Lifecycle and canonical governed validation

**Files:**
- Modify: `src/connectors/connector-registry.js`
- Modify: `src/connectors/local-fs.js`
- Create: `tests/connectors/local-fs-minimum-chain.test.js`

**Interfaces:**
- Produces: reversible registry lifecycle and `executeGovernedLocalFsRead(...)`.

- [ ] Write failing enable/disable/replacement/rollback and governed-chain tests.
- [ ] Run the targeted test and confirm missing behavior fails.
- [ ] Implement lifecycle history and composition through `admitAndExecute`.
- [ ] Verify idempotency, observability, audit, client isolation, and no fallback.
- [ ] Run all targeted tests, `git diff --check`, and `npm test`.
- [ ] Commit only Task 5 files when a commit boundary is requested.
