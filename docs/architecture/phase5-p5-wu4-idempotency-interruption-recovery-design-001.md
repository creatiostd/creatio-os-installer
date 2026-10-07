# P5-WU4 — Idempotency, interruption, and recovery

Status: **APPROVED FOR IMPLEMENTATION — workspace owner direct continuation request, 2026-09-24**

## 1. Scope

P5-WU4 adds recoverable operational execution state without creating a new
business-authority model. Work, Deliverable, Review, QA, readiness,
authorization, routing and governance remain owned by their existing modules.
Runtime owns only reconstructable execution provenance.

## 2. Stable execution identity

- `execution_id` remains owned by the Execution Control composer and keeps the
  frozen `exec-<uuid>` format.
- `correlation_key` remains a distinct `adm-<uuid>` generated at first
  admission.
- `retry_correlation.idempotency_key` becomes a third, deterministic identifier
  derived from the admitted semantic tuple: client, Work, Work revision,
  build_ref, authorization evidence, executor and explicit adapter.
- A retry of the same tuple reuses the original `execution_id` and
  `correlation_key`; a divergent tuple cannot claim that execution.

## 3. Runtime execution journal

Runtime persists non-authoritative records under `runtime/executions/`.
Each record is keyed by `execution_id` and contains the stable idempotency key,
request fingerprint, build_ref, bindings, attempts, transition history,
first-failure provenance, side-effect state, optional session identity and a
terminal Runtime result snapshot.

The closed execution states are:

- `incomplete` — a durable execution exists and a transition is unfinished;
- `retryable` — the last attempt failed before a terminal result and may be
  resumed with the exact same fingerprint;
- `failed` — terminal operational failure; no automatic replay is allowed;
- `terminal` — successful Runtime completion with an immutable result snapshot.

State moves are monotonic with respect to evidence: history and attempts append;
the original failure is never overwritten.

## 4. Persistent transition order

1. Execution Control computes the deterministic idempotency key.
2. Runtime execution claim is persisted before materialization starts.
3. Runtime build record is persisted.
4. Runtime manifest is persisted.
5. Materialized tree is persisted. Adapter/provider side effects are protected
   by the side-effect claim described below.
6. Optional Runtime session is persisted once for the execution and reused on
   retry.
7. Runtime terminal result snapshot is persisted.
8. Execution Control reconciles exactly one Product Operations
   `RUNTIME_BUILD` Deliverable using a deterministic id derived from the
   execution id.

Crash/retry at any boundary resumes from durable evidence rather than creating
a new execution identity.

## 5. External side-effect rule

Before an adapter/provider effect, Runtime durably writes a side-effect claim.
After the effect returns, Runtime durably writes its receipt. A committed receipt
is replayed without re-invoking the effect.

If recovery finds a claim with no receipt, the effect is **ambiguous**. Runtime
must not invoke it again automatically. The execution becomes retryable/blocked
for deterministic reconciliation, preventing duplicate publication/provider
calls. This is intentionally fail-closed: exact-once cannot be inferred after an
unknown external commit without provider evidence.

## 6. Failure preservation and reconciliation

- Every attempt is appended to the journal.
- `first_failure` is immutable after first assignment.
- Later failures append to attempt/history data.
- Deterministic reconciliation reports are computed only from durable Runtime
  evidence and state whether the execution is resumable, terminal, failed, or
  blocked by an ambiguous side effect.
- Reconciliation never authorizes, approves, publishes, changes routing or
  promotes governance state.

## 7. Product Operations reconciliation

After a terminal Runtime result, Execution Control creates the corresponding
Deliverable with deterministic id `runtime-build-<execution_id>`. If that record
already exists with the same execution/build provenance, it is reused. Any
divergence remains a hard conflict. Runtime never creates the Deliverable.

## 8. Acceptance evidence

P5-WU4 is complete only when tests cover:

- repeated admission/execution with stable identity and one Deliverable;
- interruption at every persistent Runtime transition;
- immutable first-failure provenance and append-only attempts;
- one-time simulated external side effect across retry/reconciliation;
- fail-closed ambiguous side-effect recovery;
- deterministic reconciliation reports;
- no regression of P5-WU1/WU2/WU3 authority boundaries.

This design adds no new approval, readiness, governance, routing or publication
authority and therefore does not introduce a new architecture approval class.
