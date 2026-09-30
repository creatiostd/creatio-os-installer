# P7-WU2 — Credential-reference boundary implementation (001)

Status: **COMPLETE — ACCEPTED TECHNICALLY — 2026-09-25**

```yaml
phase: 7
work_unit: P7-WU2
checkpoint: credential-reference-boundary
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
frozen_rulings: [A1, A2, A3, A4, A5, A6, A7, A8]
production_scope:
  - platform-core/public/contracts/connector.contract.js
  - platform-core/public/contracts/credential-reference.contract.js
  - src/runtime/credential-reference-resolver.js
acceptance_tests:
  focused_connector_continuity: 28/28
  expanded_phase_5_6_7_regression: 83/83
  full_repository: 2460/2461
known_full_suite_failure: tests/product-operations/po8RealUseReadiness.test.js A1 branch gate
git_diff_check: clean
next_work_unit: P7-WU3
```

## 1. Implemented boundary

P7-WU2 introduces a public metadata-only `CredentialReference` contract and a
Runtime-only deterministic in-memory resolver. Public/canonical surfaces carry
only an opaque `credential_ref`; credential material exists only inside the
Runtime resolver closure and is never returned by public metadata, snapshots,
provenance or normalized errors.

Every resolvable reference is bound to:

- semantic client identity;
- explicit connector identity;
- environment;
- allowed capability set;
- allowed scope set;
- explicit lifecycle state (`active | revoked | invalid`).

`ConnectorRequest` now permits an optional opaque `credential_ref` while still
rejecting credential material and physical `file://` locators.

## 2. Fail-closed and redaction behavior

Resolution fails before provider execution for:

- missing explicit credential reference;
- unknown, revoked or invalid reference;
- wrong client;
- wrong connector;
- wrong environment;
- wrong capability;
- wrong scope;
- duplicate credential identities;
- physical credential locators;
- material-bearing or otherwise unsupported resolution-request fields.

The Runtime lease exposes metadata plus a bounded `use()` callback. Runtime
material is supplied only to that callback. Callback failures are converted to
a stable `CREDENTIAL_RUNTIME_FAILURE` with provider detail redacted and without
retaining the original secret-bearing error as a public cause.

## 3. Frozen rulings preserved

1. Credential resolution does not select a connector or provider.
2. No automatic fallback exists.
3. No live provider authentication or network call was introduced.
4. No new retry/idempotency engine was added; Phase 5 remains authoritative.
5. Credential health/scope does not grant publication, spend, destructive or
   canonical-promotion authority.
6. The resolver cannot write canonical institutional memory.
7. Test doubles establish structural behavior only, not production approval.
8. Domain analytics/research connectors remain deferred to P7-WU4.

## 4. Validation evidence

Focused Connector + continuity acceptance:

```text
28 tests, 28 pass, 0 fail
```

Expanded Phase 5/6/7 boundary regression:

```text
83 tests, 83 pass, 0 fail
```

Full repository validation:

```text
npm test
2461 tests, 2460 pass, 1 fail
```

The sole failure remains the pre-existing PO8 A1 branch gate. It requires
`main` or the historical `cru1-prep-corrective` branch, while this worktree is
intentionally on `claude/phase-05-production-execution`. The gate was not
weakened or bypassed.

`git diff --check` is clean.

## 5. Explicit non-scope retained

- no live authentication;
- no provider/model invocation adapter yet;
- no analytics/research connector;
- no secret store integration;
- no automatic connector/provider selection or fallback;
- no publication, spending, deletion or canonical promotion authority;
- no connector lifecycle install/update/rollback behavior.

## 6. Next safe action

Proceed to P7-WU3 by characterizing the existing fixture/injected executor
paths and defining a bounded provider/model execution adapter. Contract tests
must use deterministic fakes, preserve explicit provider selection and
normalize timeout, malformed response, refusal, rate-limit and partial results
without hiding provider evidence or granting the provider business authority.
