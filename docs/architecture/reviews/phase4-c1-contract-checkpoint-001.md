# Phase 4 C1 Contract Checkpoint 001

Status: **PASS — C2 AUTHORIZED**

Checkpoint: `PHASE-4-C1-CONTRACT-001`

Date: 2026-09-23

Lead Implementer: Codex

Shadow Reviewer: Claude Code. The first resumed review used Phase 4 closure
requirements as C1 entry requirements and was rejected by Codex as a circular
checkpoint interpretation. A corrective, read-only review against the explicit
C1/C2 protocol returned `PASS` and `C2_AUTHORIZED: YES`.

## 1. Scope

This checkpoint resolves the Phase 4 contract and safety findings accepted in
`claude-phase4-shadow-review-phase5-preflight-001.md`. It does not execute new
pilot campaigns, approve calibration, promote an adaptive profile, certify a
connector, authorize Phase 5, or change canonical strategy.

## 2. Implemented boundaries

### Controlled discrimination

- adaptive suites declare one immutable control per repetition;
- the required verdict classes are `PASS`, `REVISE`, and `BLOCK`;
- the campaign plan binds control identity, expected verdict, and planted
  failure-mode references;
- analysis derives expected/observed coverage, a confusion matrix, exact
  matches, false passes, false blocks, and failure-mode detection;
- expected variation in a controlled suite is not misclassified as grader
  instability;
- adaptive calibration fails closed when discrimination is not demonstrated.

The controlled candidate compiler in
`src/product-operations/agencyAdaptiveCalibrationControls.js` derives the three
candidates from one reviewed baseline and fingerprints the baseline and every
candidate. Its expected outcome metadata is campaign authority and must never
be supplied to graders.

### Calibration authority

- adaptive failure-mode detection is derived from campaign analysis rather
  than operator assertions;
- calibration fingerprints bind campaign, analysis, runs, artifact snapshots,
  aggregations, individual results, Golden Task sources, and the registries
  authoritative for the subject type;
- service and adaptive authority registries are deliberately separated;
- adaptive fingerprints include the adaptive intelligence loop registry;
- a human decision recomputes the evidence fingerprint and rejects stale
  evidence.

### Instance-governed promotion

- adaptive profile promotion has a separate append-only candidate, decision,
  and application lifecycle;
- promotion is keyed by client instance and adaptive `loopId`;
- central registry status alone cannot calibrate every client;
- `calibrated` requires an approved calibration and all Golden Tasks at
  `calibration-approved`;
- operator status reads the effective instance promotion state.

### Binding and recovery

- binding requirements use a closed requirement-to-kind/mode compatibility
  map and fail closed on incompatible claims;
- Performance Learning cannot satisfy `measure-tool-binding` with a manual or
  filesystem binding;
- interrupted campaign creation, result submission, aggregation, and analysis
  reconcile durable child evidence without overwriting it.

## 3. Validation evidence

Final local validation after the C1 changes:

```text
git diff --check: PASS
node --test --test-concurrency=1: 2368 total, 2367 pass, 1 fail
```

The sole failure is the pre-existing branch gate in
`tests/product-operations/po8RealUseReadiness.test.js`, which accepts only
`main` or `cru1-prep-corrective`; the active branch is
`feat/agency-phase3`. No functional Phase 4 test failed.

Focused validation:

```text
adaptive deterministic controls + calibration lifecycle: 11/11 PASS
```

## 4. Pilot mutation status

No pilot record was changed by this checkpoint. Existing positive-path
campaigns, calibration drafts, bindings, and human evidence remain intact.
The new controls have been prepared in Product Source only and are not yet
claimed as executed evidence.

## 5. Remaining Phase 4 work

1. `COMPLETE` — Claude C1 corrective read-only review returned `PASS` and
   authorized C2.
2. Materialize the two controlled campaigns in the authorized pilot.
3. Execute deterministic, evidence, and specialist graders without exposing
   expected verdict metadata to them.
4. Collect six explicit human benchmark verdicts.
5. Analyze the observed discrimination and inspect false passes/false blocks.
6. Create and obtain human approval for two new calibration records.
7. Promote each Golden Task and adaptive profile through its governed,
   instance-scoped lifecycle.
8. Bind a real Performance Learning measurement connector or obtain an
   explicit human limitation decision for Phase 5 entry.
9. Publish C2/C3 checkpoints and the Phase 4 -> Phase 5 handoff.

## 6. Decision

`PHASE_4_C2_AUTHORIZED`

`PHASE_5_NOT_AUTHORIZED`
