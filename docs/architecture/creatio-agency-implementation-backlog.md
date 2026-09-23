# Creatio Agency Implementation Backlog

Status: **active — Phase 2 closed; Phase 3 service expansion at human-review gate**

This backlog records work that must remain visible without silently changing
the authority state of the Agency Operating Model.

## Phase 2 — completed

### AGENCY-EVAL-001 — Brand Strategy benchmark campaign

- status: `CALIBRATED`
- suite: `benchmark-brand-strategy-v1`
- required repetitions: `3` per Golden Task;
- required grader types: `deterministic`, `evidence`, `specialist-critic`, `human`;
- prerequisite: an initialized client `instanceRoot`;
- prerequisite: explicit human review for every human grader result;
- output: analyzed campaign plus a draft disagreement report;
- authority boundary: execution evidence cannot calibrate or promote a profile
  automatically.

The campaign, human review, disagreement adjudication, calibration approval,
Golden Task promotion, and profile promotions are complete in the explicitly
authorized pilot instance.

### AGENCY-EVAL-002 — Recurring Content benchmark campaign

- status: `CALIBRATED`;
- suite: `benchmark-recurring-content-v1`;
- required repetitions: `3` per Golden Task;
- automated grader results: complete for all three runs;
- human result: recorded for all three runs;
- review packet: `docs/architecture/agency-benchmark-human-review-001.md`.

Calibration and governed profile promotions are complete.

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
- Brand Strategy is `calibration-approved` / `calibrated`;
- Recurring Content is `calibration-approved` / `calibrated`.

## Sequence 1–6 — current checkpoint

1. `COMPLETE` — formal calibration record lifecycle;
2. `COMPLETE` — governed profile promotion and invalidation lifecycle;
3. `COMPLETE` — unified read-only operator status surface;
4. `COMPLETE` — both three-run benchmark campaigns completed automated and
   human phases and were analyzed in the authorized pilot instance;
5. `COMPLETE` — `gt-recurring-content-001` received explicit human `APPROVE`
   across all eight criteria and was promoted separately to `human-reviewed`;
6. `COMPLETE` — both calibrations were approved and both governed profile
   transition sequences were applied. The operator verified Phase 2 closure.

## Phase 3 — active

### AGENCY-EXPAND-001 — Campaign Development

- structural service status: `operational`;
- profile: `uncalibrated`;
- suite: `benchmark-campaign-development-v1` / `drafted`;
- Golden Task: `gt-campaign-development-001` / `drafted`;
- current gate: `PENDING_HUMAN_REVIEW`;
- review package:
  `studio/studio-intelligence/evaluation/human-review/gt-campaign-development-001.review.md`.

### AGENCY-EXPAND-002 — Digital Experience

- structural service status: `operational`;
- profile: `uncalibrated`;
- suite: `benchmark-digital-experience-v1` / `drafted`;
- Golden Task: `gt-digital-experience-001` / `drafted`;
- current gate: `PENDING_HUMAN_REVIEW`;
- review package:
  `studio/studio-intelligence/evaluation/human-review/gt-digital-experience-001.review.md`.

## Phase 3 release gates

1. obtain an explicit eight-criterion human verdict for each new Golden Task;
2. apply fingerprint-verified promotion to `human-reviewed`;
3. promote each suite to `review-ready`;
4. execute at least three benchmark runs per task with all grader types;
5. record human `PASS` / `REVISE` / `BLOCK` evidence and analyze campaigns;
6. adjudicate disagreements and false passes/blocks;
7. approve calibration explicitly;
8. apply `uncalibrated -> calibrating -> calibrated` separately per service.

Structural readiness allows governed execution, not a quality claim. Campaign
Development and Digital Experience remain uncalibrated until all eight Phase 3
gates are complete.
