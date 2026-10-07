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

For an adaptive-loop profile, known failure-mode detection must be derived from
immutable calibration controls covering `PASS`, `REVISE`, and `BLOCK`.
Operator-authored claims cannot replace expected-versus-observed comparison.
Any false pass, missing verdict class, or unmatched required control prevents
approval until it is corrected and re-evaluated.

No universal agreement percentage is imposed in V1. Thresholds must be
empirically justified per profile and cannot erase critical errors.

## Read-only preflight

The calibration preflight is an operational gate, not a promotion mechanism.
It checks suite status, human-reviewed Golden Tasks, complete repeated-run
coverage, required grader representation, exposes disagreement candidates for
human calibration, and checks the presence of an approved calibration record.
Its closed states are:

- `BLOCKED`: preparation evidence is incomplete or unresolved;
- `READY_TO_CALIBRATE`: repeated evidence is sufficient to draft and review a
  calibration record, but human calibration approval is still absent;
- `READY_TO_PROMOTE`: the calibration record is complete and human-approved;
  a separate promotion operation may still be required.

The preflight never writes records and never changes profile or suite status.

## Durable lifecycle

Runtime calibration evidence is append-only under
`records/evaluations/calibrations/<calibration-id>/`:

- `draft.json` binds the exact analyzed campaign and its evidence fingerprint;
- `decision.json` records one explicit human `APPROVE`, `REVISE`, or `REJECT`
  decision.

An approval requires documented failure-mode detection, explicit limitations,
classified and adjudicated disagreements, human-review evidence, and zero
unresolved critical false passes. Changed campaign evidence makes the draft
stale. Approval creates only a profile-promotion candidate; it never edits a
profile or suite automatically.

The evidence fingerprint covers the campaign, analysis, run manifests,
artifact snapshots, aggregations, individual results, Golden Task sources, and
the authority registries for the calibrated subject type. Service calibration
binds the service benchmark, evaluation, and Golden Task registries. Adaptive
calibration binds the adaptive intelligence, evaluation, and Golden Task
registries. Unrelated registry families are excluded so unrelated changes do
not stale a calibration. The human decision API receives the current
`intelligenceRoot` so this authority snapshot can be recomputed before
accepting a decision.

A revised calibration is a new append-only calibration identity. Existing
drafts and decisions are never overwritten.

## Recalibration

Material changes to profile dimensions, gates, Golden Tasks, grader behavior,
or artifact contracts invalidate prior calibration unless the calibration
record explicitly proves compatibility.
