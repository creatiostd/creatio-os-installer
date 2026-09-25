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

An adaptive calibration suite may bind one immutable `calibration_control` to
each repetition. A control declares its identity, expected aggregate verdict,
and planted failure-mode references. Expected verdicts are retained by the
campaign authority for later comparison and are not supplied to graders.
Controlled suites must cover `PASS`, `REVISE`, and `BLOCK` exactly enough to
demonstrate discrimination rather than success-path stability alone.

Controlled candidates are derived deterministically from one reviewed
success-path baseline. The preparation record preserves the baseline and
candidate SHA-256 fingerprints, planted mutation identity, expected verdict,
and failure-mode references. Expected verdict and mutation metadata remain
campaign authority and must not be included in the grader artifact envelope.
Preparing a candidate is not evidence that a grader detected it; only the
durably submitted evaluation results and campaign analysis establish that.

Transitions are strictly linear and cannot be skipped. Entering
`AWAITING_HUMAN_REVIEW` requires every run to have durably submitted all
non-human assignments; entering `READY_FOR_ANALYSIS` requires every planned
run manifest to be `COMPLETE`.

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

For controlled suites the analysis additionally derives:

- expected and observed verdict coverage;
- an expected-versus-observed confusion matrix;
- exact-match outcome per control;
- false passes and false blocks from verdict severity;
- failure-mode detection from immutable control evidence.

Operators cannot self-declare successful failure-mode detection when control
evidence disagrees.

Observed variation is reported as a disagreement candidate. The system does
not infer its cause; classification and adjudication remain human work under
the Calibration Contract.

## Calibration boundary

Campaign analysis always emits `calibrationEligible: false` until reviewed
Golden Tasks, required repeated evidence, disagreement adjudication, critical
false-pass resolution, and an approved human calibration record all exist.

An analyzed campaign is evaluation evidence. It does not change profile,
suite, Golden Task, Service, or human-decision status.
