# Agency Evaluation Coordinator Contract V1

## Purpose

Coordinate an Evaluation Run across non-human grader execution, controlled
result submission, an explicit human-review pause, and deterministic
aggregation.

## Coordinator outcomes

- `NEEDS_EXECUTOR`: one or more pending non-human assignments have no explicit
  executor binding;
- `AWAITING_HUMAN_REVIEW`: all possible non-human results are durably submitted
  and an assigned human review remains pending;
- `COMPLETE`: every assigned result exists and the run aggregation is durable.

These outcomes are operational states, not evaluation verdicts.

## Preflight and resume

Before executing any pending non-human grader, the coordinator verifies that
all such assignments have explicit executor bindings. Missing bindings produce
`NEEDS_EXECUTOR` without partial execution or fallback selection.

On resume, already submitted assignments are not executed again. A completed
run is read idempotently. The coordinator may open a structurally validated run
but cannot reopen a completed run.

## Human pause

The automated phase must stop when the remaining assignment is human. The
human continuation requires explicit review content and reviewer attestation;
it cannot be synthesized from non-human results or aggregate consensus.

## Boundary

The coordinator composes existing run, grader-execution, result-validation, and
aggregation authorities. It does not select a provider, infer a missing
executor, create human approval, calibrate a profile, or execute the underlying
agency Service.

