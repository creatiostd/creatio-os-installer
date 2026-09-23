# Agency Benchmark Campaign Contract V1

## Purpose

Define a durable campaign that executes the repetitions required by one Agency
Benchmark Suite and produces coverage and disagreement evidence without
claiming calibration.

## Lifecycle

```text
PLANNED -> RUNNING -> AWAITING_HUMAN_REVIEW
        -> READY_FOR_ANALYSIS -> ANALYZED
```

Campaign creation materializes the exact task/run plan from the suite's
`minimum_runs_per_task`. A campaign never changes that plan after execution
begins.

## Coverage

Coverage records planned, started, completed, and failed runs for every Golden
Task. A campaign cannot become `READY_FOR_ANALYSIS` until every planned run is
complete, including explicit human-review results.

## Repeated-run analysis

The draft analysis compares:

- aggregate verdict distribution by task;
- grader verdict stability across repetitions;
- dimension and gate verdict stability;
- execution failures and `NOT_EVALUATED` results;
- blocking-finding recurrence;
- missing coverage.

Observed variation is reported as a disagreement candidate. The system does
not infer its cause; classification and adjudication remain human work under
the Calibration Contract.

## Calibration boundary

Campaign analysis always emits `calibrationEligible: false` until reviewed
Golden Tasks, required repeated evidence, disagreement adjudication, critical
false-pass resolution, and an approved human calibration record all exist.

An analyzed campaign is evaluation evidence. It does not change profile,
suite, Golden Task, Service, or human-decision status.

