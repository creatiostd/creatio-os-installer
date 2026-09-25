# Agency Evaluation Run Contract V1

## Purpose

Define the lifecycle that collects independent Evaluation Results for one task
and produces a conservative aggregation without acquiring human authority.

## States

- `STRUCTURE_VALIDATED`: task, profile, suite, and storage boundary resolve;
- `COLLECTING`: exact grader assignments are fixed and may submit results;
- `COMPLETE`: every assignment has one immutable result and aggregation exists.

The allowed transitions are linear:

```text
STRUCTURE_VALIDATED -> COLLECTING -> COMPLETE
```

Retries do not create alternate transitions. A completed run accepts no further
results. Corrections require a new run or a contract-compliant superseding
result before completion.

## Assignment and submission

Opening a run snapshots the subject type and identity, profile version, grader
id, grader type, and accountable role declared by the evaluation profile. A
submission is accepted only when task, subject, profile, run, grader, grader
type, dimensions, and gates match that snapshot.

Each grader assignment accepts exactly one result. Result artifacts are
append-only. The run manifest may advance assignment status and lifecycle but
must never rewrite result content.

## Completion and aggregation

A run can complete only when every expected grader submitted one valid result.
Aggregation preserves individual verdicts, dimension results, gate results,
blocking findings, and human-decision references.

Overall verdict precedence is conservative:

```text
BLOCK > REVISE > NOT_EVALUATED > PASS
```

The aggregate must expose `humanAcceptanceGranted: false`. Human-decision
references prove only that decision evidence exists; they do not prove the
decision outcome or grant authority.

## Boundary

The run lifecycle coordinates evaluation evidence. It does not execute the
creative Service, select a provider, impersonate a human reviewer, approve a
deliverable, promote canonical context, publish, or calibrate a profile.
