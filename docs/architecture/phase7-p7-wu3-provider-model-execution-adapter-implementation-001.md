# P7-WU3 — Provider/model execution adapter implementation (001)

Status: **COMPLETE — ACCEPTED TECHNICALLY — 2026-09-25**

```yaml
phase: 7
work_unit: P7-WU3
checkpoint: provider-model-execution-adapter
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
frozen_rulings: [A1, A2, A3, A4, A5, A6, A7, A8]
production_scope:
  - platform-core/public/contracts/provider-execution.contract.js
  - src/execution-control/evaluation/provider-model-execution-adapter.js
  - src/execution-control/evaluation/grader-executor.js
acceptance_tests:
  focused_provider_grader: 16/16
  opt_in_live_provider: skipped-by-default
  expanded_phase_5_6_7_regression: 195/195
  full_repository: 2469/2471
known_full_suite_failure: tests/product-operations/po8RealUseReadiness.test.js A1 branch gate
known_full_suite_skip: tests/integration/providerModelExecution.opt-in.test.js requires explicit external transport module
git_diff_check: clean
next_work_unit: P7-WU4
```

## 1. Implemented boundary

P7-WU3 adds a provider-neutral execution contract and a bounded provider/model
adapter. One invocation must carry an exact provider binding, provider identity,
model identity, semantic client identity, capability, correlation reference,
idempotency key, attempt number and timeout. The adapter invokes exactly one
explicit transport and performs no provider discovery, fallback or implicit
retry.

The execution record captures:

- provider and model references;
- invocation and correlation references;
- start/completion timestamps and duration;
- attempt and idempotency identity;
- optional provider request/output references;
- normalized usage;
- normalized failure evidence;
- the fixed trust label `untrusted-provider-output`.

Provider evidence grants no direction, approval, Review, QA, Governance,
publication, spending, canonical-promotion or institutional-memory authority.

## 2. Failure normalization

The adapter uses the closed failure categories:

- `timeout`;
- `malformed-response`;
- `refusal`;
- `rate-limit`;
- `partial-result`;
- `provider-error`.

Timeout and rate-limit evidence is marked retryable, but the adapter does not
retry. Any retry remains an explicit caller decision and must retain the same
binding unless a separate safe-boundary provider decision is recorded. Partial
results remain inspectable provider output and are never presented as approved
truth.

## 3. Evaluation integration

Deterministic function executors remain supported for tests. A bounded bridge
now allows the existing grader executor and benchmark coordinator path to use a
provider/model adapter without giving raw executor output permission to forge
provider provenance. Adapter metadata is authenticated by module-private
identity and attached to grader execution evidence. A plain injected executor
continues to behave exactly as before.

The live-provider integration test is isolated under `tests/integration/` and
skipped unless `CREATIO_PROVIDER_INTEGRATION=1` and an explicit external
`CREATIO_PROVIDER_TRANSPORT_MODULE` are supplied. No network endpoint,
credential material or provider-specific SDK is committed to the repository.

## 4. Validation evidence

Focused provider/adapter/grader validation:

```text
17 tests: 16 pass, 0 fail, 1 opt-in skip
```

Expanded Phase 5/6/7 boundary regression:

```text
195 tests, 195 pass, 0 fail
```

Full repository validation:

```text
npm test
2471 tests, 2469 pass, 1 fail, 1 skip
```

The sole failure is the existing PO8 A1 branch gate. It requires `main` or
`cru1-prep-corrective`; this worktree intentionally remains on
`claude/phase-05-production-execution`. The gate was not weakened or bypassed.

## 5. Explicit non-scope retained

- no bundled live provider transport or provider SDK;
- no credential material or secret-store integration;
- no provider auto-selection or fallback;
- no automatic retry engine;
- no domain analytics or research connector;
- no provider output promoted into canonical memory;
- no claim of production approval from deterministic fake-backed tests.

## 6. Next safe action

Proceed to P7-WU4 with the measurement/analytics connector first. Freeze its
permission matrix and failure/provenance mapping before any live binding.
Performance Learning must continue to fail closed on live measurement until a
real connector, credential reference and explicit client binding exist. Then
address competitive research/source acquisition as the second domain connector.
