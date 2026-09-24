# Agency Evaluation Profile Promotion Contract V1

## Purpose

Govern instance-qualified service and adaptive-loop profile lifecycles without
allowing evaluation output to grant itself authority.

## Records and authority

Every transition is append-only under
`records/evaluations/profile-promotions/<promotion-id>/`:

- `candidate.json` binds the calibration and the exact Studio authority
  fingerprint;
- `decision.json` records one explicit human `APPROVE` or `REJECT` verdict;
- `application.json` records the separately invoked application of an approved
  decision.

Creating a candidate or recording approval never applies the transition. The
application operation is explicit, rejects stale Studio authority, and derives
an instance-qualified effective status. It never mutates central Studio
registries.

## Closed transitions

Service profiles:

- `uncalibrated -> calibrating`: valid repeated evidence has produced a
  calibration lifecycle;
- `calibrating -> calibrated`: the calibration is human-approved and every
  suite case is `calibration-approved`;
- `calibrated -> calibrating`: material-change invalidation with explicit
  change references.

All other transitions are blocked. Recalibration uses new append-only
calibration and promotion identities; historical decisions are not rewritten.

Adaptive-loop profiles:

- `human-reviewed -> calibrating`: controlled repeated evidence has produced a
  calibration lifecycle;
- `calibrating -> calibrated`: calibration is human-approved and every loop
  Golden Task is `calibration-approved`;
- `calibrated -> calibrating`: material-change invalidation with explicit
  change references.

Adaptive applications carry `subjectType: adaptive-loop` and `loopId`. Their
effective status is derived per client instance. A central registry edit alone
cannot promote every client instance.
