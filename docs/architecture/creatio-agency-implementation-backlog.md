# Creatio Agency Implementation Backlog

Status: **active — Phase 2 control plane implemented; human calibration work pending**

This backlog records work that must remain visible without silently changing
the authority state of the Agency Operating Model.

## Pending execution

### AGENCY-EVAL-001 — Brand Strategy benchmark campaign

- status: `PENDING_USER_SCHEDULE`
- suite: `benchmark-brand-strategy-v1`
- required repetitions: `3` per Golden Task;
- required grader types: `deterministic`, `evidence`, `specialist-critic`, `human`;
- prerequisite: an initialized client `instanceRoot`;
- prerequisite: explicit human review for every human grader result;
- output: analyzed campaign plus a draft disagreement report;
- authority boundary: execution evidence cannot calibrate or promote a profile
  automatically.

This item is deliberately not executed against the installer repository. The
repository is the Product Source; benchmark runs belong to a client instance
and must be started explicitly later.

## Structural work completed around the pending item

- service workflow contract and registry now connect each Service to its exact
  composition stages, evaluation profile, and human checkpoints;
- calibration preflight now distinguishes `BLOCKED`, `READY_TO_CALIBRATE`, and
  `READY_TO_PROMOTE` without writing state;
- the append-only calibration lifecycle binds exact benchmark evidence, records
  false-pass/failure-mode analysis, rejects stale evidence, and requires a
  separate human decision;
- the governed profile lifecycle implements `uncalibrated -> calibrating ->
  calibrated`, human approval, separate application, invalidation/recalibration,
  and stale-authority protection without mutating central Studio registries;
- the read-only Agency Status operator surface composes service maturity,
  campaigns, calibrations, promotions, blockers, limitations, and pending human
  actions;
- fresh client instances now include all Agency Evaluation runtime record roots;
- Brand Strategy remains `review-ready` / `uncalibrated`;
- Recurring Content remains `drafted` with a pending Golden Task review.

## Sequence 1–6 — current checkpoint

1. `COMPLETE` — formal calibration record lifecycle;
2. `COMPLETE` — governed profile promotion and invalidation lifecycle;
3. `COMPLETE` — unified read-only operator status surface;
4. `PENDING_USER_SCHEDULE` — execute the Brand Strategy benchmark in an
   explicit initialized client instance;
5. `PENDING_HUMAN_DECISION` — review `gt-recurring-content-001`; no verdict is
   inferred by the system;
6. `BLOCKED_BY_PHASE_2` — expand Campaign Development and Digital Experience
   only after both operational profiles satisfy the Phase 2 closure gate.

## Release gates after execution

1. complete and analyze the benchmark campaign;
2. classify and adjudicate every disagreement;
3. draft the calibration record with limitations and false-pass analysis;
4. obtain explicit human calibration approval;
5. only then consider profile promotion to `calibrated`.

Phase 2 closes only when both operational services have calibration-approved
Golden Tasks, complete repeated benchmark evidence, approved calibration
records, and explicitly applied `calibrated` profile transitions. Structural
readiness alone does not close the phase.
