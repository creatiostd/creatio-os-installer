# Creatio Agency Implementation Backlog

## System Evolution V1 — authorized 2026-10-07

The workspace-owner adopted the six-stage reusable installer construction
program. Specification: `creatio-system-evolution-v1.md`; tracked execution:
`../superpowers/plans/2026-10-07-system-evolution.md`. This is source development
and local validation. Historical phase entries below remain evidence of their
own checkpoints. Phase 10 connector activation still has its separate gate.

Status: **active — Phase 3 calibration and governed promotions complete**

Cross-environment implementation continuity is governed by
`docs/architecture/creatio-implementation-control.yaml` and
`docs/architecture/creatio-implementation-continuity-v1.md`. These controls
preserve the active phase, evidence, human gates, and safe resumption rules when
work moves between Codex, Claude, Desktop, VS Code, Native, or OmniRoute.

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

## Phase 3 — completed

### AGENCY-EXPAND-001 — Campaign Development

- structural service status: `operational`;
- profile: `calibrated`;
- suite: `benchmark-campaign-development-v1` / `calibrated`;
- Golden Task: `gt-campaign-development-001` / `calibration-approved`;
- campaign: `campaign-campaign-development-calibration-001`;
- repetitions: `3/3` automated phases complete;
- automated results: `9/9` recorded;
- campaign status: `ANALYZED`;
- human verdicts: `PASS`, `REVISE`, `BLOCK`;
- calibration: `calibration-campaign-development-001` / `APPROVED`;
- current gate: `COMPLETE`;
- review package:
  `studio/studio-intelligence/evaluation/human-review/gt-campaign-development-001.review.md`.

### AGENCY-EXPAND-002 — Digital Experience

- structural service status: `operational`;
- profile: `calibrated`;
- suite: `benchmark-digital-experience-v1` / `calibrated`;
- Golden Task: `gt-digital-experience-001` / `calibration-approved`;
- campaign: `campaign-digital-experience-calibration-001`;
- repetitions: `3/3` automated phases complete;
- automated results: `9/9` recorded;
- campaign status: `ANALYZED`;
- human verdicts: `PASS`, `REVISE`, `BLOCK`;
- calibration: `calibration-digital-experience-001` / `APPROVED`;
- current gate: `COMPLETE`;
- review package:
  `studio/studio-intelligence/evaluation/human-review/gt-digital-experience-001.review.md`.

## Phase 3 release gates

1. `COMPLETE` — obtain an explicit eight-criterion human verdict for each new Golden Task;
2. `COMPLETE` — apply fingerprint-verified promotion to `human-reviewed`;
3. `COMPLETE` — promote each suite to `calibrated`;
4. `COMPLETE` — three benchmark runs per task and all grader types completed;
5. `COMPLETE` — human `PASS` / `REVISE` / `BLOCK` evidence was recorded and
   both campaigns were analyzed;
6. `COMPLETE` — 29 Campaign and 27 Digital variations were adjudicated; no
   false pass, false block, or unresolved critical false pass was observed;
7. `COMPLETE` — both calibrations were explicitly approved and recorded;
8. `COMPLETE` — apply `uncalibrated -> calibrating -> calibrated` separately per service.

Structural readiness allows governed execution, not a quality claim. Campaign
Development and Digital Experience are now calibrated under their
own independently governed Phase 3 evidence. This does not certify any real
client deliverable or replace human direction, risk, taste, or publication
decisions.

## Phase 4 — active

### AGENCY-ADAPT-001 — Competitive intelligence loop

- status: `structurally-ready`;
- capabilities: `competitive-source-capture`, `competitive-analysis`;
- role: `competitive-researcher` / `agent-backed`;
- evidence order: competitor set → frozen corpus → human approval → bounded
  analysis → independent assurance → human approval;
- Golden Task and evaluation profile: `human-reviewed`; benchmark suite:
  `review-ready`;
- pending: three-run benchmark campaign, human calibration.

### AGENCY-ADAPT-002 — Performance learning loop

- status: `structurally-ready`;
- capability: `performance-analysis`;
- role: `performance-analyst` / `agent-backed`;
- evidence order: approved objectives and ledger → real platform metrics →
  bounded insights → independent assurance → human approval → next-cycle input;
- Golden Task and evaluation profile: `human-reviewed`; benchmark suite:
  `review-ready`;
- pending: real measure binding, three-run benchmark campaign, human
  calibration.

## Phase 4 implementation sequence

1. `COMPLETE` — align Agency capability identities with executable Studio Skills;
2. `COMPLETE` — register Competitive Researcher and Performance Analyst roles;
3. `COMPLETE` — define adaptive-intelligence contract and loop registry;
4. `COMPLETE` — expose structural readiness and blockers in Agency Status;
5. `IN PROGRESS` — competitive manual capture and destinations are bound;
   performance ledger and destination are bound; a real measure connector
   remains pending, with no credentials embedded;
6. `COMPLETE` — define drafted Golden Tasks, evaluation profiles, graders,
   gates, and three-run benchmark suites for both loops;
7. `COMPLETE` — the workspace owner approved all eight criteria for
   `gt-competitive-intelligence-001` and `gt-performance-learning-001`; both
   were promoted through fingerprint-bound records to `human-reviewed`;
8. `COMPLETE` — six Creator artifacts were snapshotted; eighteen non-human and
   six explicit human results completed; both campaigns reached `ANALYZED`
   with stable `PASS`, no disagreement, no blocking finding, and no
   `NOT_EVALUATED` result;
9. `COMPLETE — C1 CONTRACT` — the campaign model now binds immutable
   `PASS`/`REVISE`/`BLOCK` controls, derives the confusion matrix and
   failure-mode discrimination from observed results, and blocks adaptive
   calibration when discrimination is absent. Candidate preparation is
   deterministic and fingerprinted; adaptive calibration and promotion are
   instance-scoped, compatibility-checked, stale-evidence protected, and
   recoverable after interrupted writes;
10. `IN PROGRESS — CALIBRATION APPROVAL GATE` — the six controlled candidates,
    all eighteen non-human results, and all six explicit human benchmark
    verdicts are complete. Both campaigns are `ANALYZED`; each exact confusion
    matrix covers `PASS`, `REVISE`, and `BLOCK` with zero false passes and zero
    false blocks. Both calibration drafts are `readyForApproval` with no
    blockers. Explicit calibration approval and the two separate governed
    Golden Task/profile promotions remain pending. A real Performance Learning
    measurement connector or an explicit human Phase 5 entry limitation
    decision is still required.
