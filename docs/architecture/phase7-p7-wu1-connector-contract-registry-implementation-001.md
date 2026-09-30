# P7-WU1 — Connector contract and registry implementation (001)

Status: **COMPLETE — ACCEPTED TECHNICALLY — 2026-09-25**

```yaml
phase: 7
work_unit: P7-WU1
checkpoint: connector-contract-and-registry
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
frozen_rulings: [A1, A2, A3, A4, A5, A6, A7, A8]
production_scope:
  - platform-core/public/contracts/connector.contract.js
  - platform-core/internal/registry/in-memory-connector-registry.js
acceptance_tests:
  focused: 19/19
  expanded_regression: 191/191
  full_repository: 2450/2451
known_full_suite_failure: tests/product-operations/po8RealUseReadiness.test.js A1 branch gate
git_diff_check: clean
next_work_unit: P7-WU2
```

## 1. Implemented boundary

P7-WU1 establishes the minimum provider-neutral connector plane without
introducing provider execution, credential resolution, live integrations or a
second retry engine.

The public contract now validates:

- `ConnectorRequest`;
- `ConnectorResult`;
- `ConnectorError`;
- `ConnectorCapability`;
- `ConnectorBinding`;
- `ConnectorHealth`;
- connector provenance;
- the closed side-effect, health, maturity and result-status vocabularies.

The in-memory connector registry now provides deterministic exact-binding
registration, lookup, capability inspection, health evidence and request
resolution. It intentionally exposes no capability/provider discovery API.

## 2. Frozen rulings preserved

1. Connector remains distinct from Adapter; the registry references an
   `adapter_ref` but owns no invocation behavior.
2. Connector selection requires an explicit `binding_id`; no provider,
   capability or registration-order inference exists.
3. Public records remain provider-neutral and reject unsupported fields,
   recognizable secret material and physical `file://` locators.
4. Side-effect class is inspectable before invocation and never grants
   authority by itself.
5. Credential material is not represented or resolved in P7-WU1.
6. No retry/idempotency engine was added; Phase 5 durability remains the only
   mutation/replay authority.
7. Health remains separate from authority and maturity. Missing/unavailable
   health fails closed; degraded health remains inspectable.
8. No domain connector or live provider was introduced.

## 3. Identity, isolation and immutability checks

`resolveRequest` cross-checks request identity against the selected binding for:

- binding reference;
- connector reference;
- client reference;
- capability identity.

Registry records are structured-cloned and deeply frozen before storage or
return, so caller-owned mutation cannot alter registry truth. Duplicate binding
identities fail closed instead of becoming implicit routing precedence.

## 4. Validation evidence

Focused acceptance after final contract hardening:

```text
node --test tests/connectors/p7ConnectorContractRegistry.test.js \
  tests/architecture/implementationContinuity.test.js

19 tests, 19 pass, 0 fail
```

Expanded Phase 5/6/7 boundary regression:

```text
Connector + Adapter + Admission + Authorization + Runtime + Recovery +
Context/Memory + implementation continuity

191 tests, 191 pass, 0 fail
```

Full repository validation:

```text
npm test
2451 tests, 2450 pass, 1 fail
```

The sole failure is the pre-existing PO8 A1 branch gate, which requires `main`
or the historical `cru1-prep-corrective` branch. The active worktree remains
on `claude/phase-05-production-execution`; the gate was preserved and not
weakened.

`git diff --check` is clean.

## 5. Explicit non-scope retained

- no credential resolver or secret store;
- no provider/model execution adapter;
- no live analytics or research connector;
- no network authentication;
- no connector install/update/rollback lifecycle;
- no automatic provider fallback;
- no automatic publication, spending, deletion or canonical promotion;
- no connector write into canonical institutional memory.

## 6. Next safe action

Proceed to P7-WU2 with an opaque credential-reference contract and a
runtime-only resolution boundary. Resolution must bind client + connector +
environment + capability/scope, fail closed on every mismatch, and redact
secret material from all errors, logs, snapshots, fixtures and provenance.
Live provider authentication remains outside the initial WU2 test boundary.
