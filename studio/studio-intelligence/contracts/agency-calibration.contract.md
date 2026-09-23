# Agency Calibration Contract V1

## Purpose

Define how repeated evaluation evidence is compared with accountable human
judgment before an evaluation profile may claim calibrated status.

## Calibration record

A calibration record must identify the suite and version, profile, reviewed
Golden Tasks, run set, graders, human reviewers, and time window. It reports:

- agreement by verdict and dimension;
- missed known failure modes;
- unsupported findings and false blocks;
- inter-grader disagreements;
- disagreement classification and adjudication;
- stability across repeated runs;
- limitations and uncovered quality risks;
- proposed profile or rubric changes;
- human calibration decision.

## Closed disagreement classes

- `evidence-interpretation`;
- `professional-judgment`;
- `rubric-ambiguity`;
- `missing-context`;
- `grader-instability`;
- `human-review-disagreement`;
- `execution-defect`.

Disagreement is evidence to inspect, not noise to average away.

## Minimum promotion conditions

A profile may move from `uncalibrated` to `calibrating` when its suite contains
human-reviewed Golden Tasks and valid repeated results. It may move to
`calibrated` only when:

1. every suite case is `calibration-approved`;
2. the configured minimum repeated runs are complete;
3. every required grader type is represented;
4. known failure-mode detection is documented;
5. disagreements are classified and adjudicated;
6. no unresolved critical false pass remains;
7. limitations are explicit;
8. a human calibration owner approves the record.

No universal agreement percentage is imposed in V1. Thresholds must be
empirically justified per profile and cannot erase critical errors.

## Recalibration

Material changes to profile dimensions, gates, Golden Tasks, grader behavior,
or artifact contracts invalidate prior calibration unless the calibration
record explicitly proves compatibility.

