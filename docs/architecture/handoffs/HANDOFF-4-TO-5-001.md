# HANDOFF-4-TO-5-001 — Adaptive Intelligence closure to Production Execution Plane

Status: **ACCEPTED — 2026-09-24**

```yaml
handoff_id: HANDOFF-4-TO-5-001
from_owner: codex
to_owner: claude-code
source_phase: 4
target_phase: 5
source_commit: e1d7886cc3e7e6e93beb94631560c4101c0ac726
worktree_status: documented-dirty  # only the never-stage scratch files remain untracked
prepared_by: claude-desktop:native:on-direct-owner-request
completed_scope:
  - competitive-intelligence-loop-v1 and performance-learning-loop-v1 structure, roles, capabilities, and bindings
  - Golden Tasks gt-competitive-intelligence-001 and gt-performance-learning-001 human-reviewed, then calibration-approved
  - three controlled repetitions per loop plus PASS/REVISE/BLOCK negative-control discrimination campaigns
  - zero false passes and zero false blocks in both discrimination campaigns
  - human calibration APPROVE for both loops (PL under connector limitation)
  - adaptive benchmark suites calibrated with central calibration records
  - instance-scoped profile transitions human-reviewed -> calibrating -> calibrated in creatio-os-pilot
  - Phase 5 entry decision for the unbound Performance Learning connector
authoritative_interfaces:
  - src/product-operations/agencyAdaptiveBinding.js
  - src/product-operations/agencyAdaptiveC2Campaign.js
  - src/product-operations/agencyAdaptiveCalibrationControls.js
  - src/product-operations/agencyAdaptiveProfilePromotion.js (createAdaptiveProfilePromotionCandidate, recordAdaptiveProfilePromotionDecision, applyApprovedAdaptiveProfilePromotion, getEffectiveAdaptiveProfileStatus, getAdaptiveProfilePromotionLifecycle)
  - src/product-operations/agencyCalibration.js (preflightCalibration)
  - src/product-operations/agencyCalibrationLifecycle.js (recordCalibrationDecision)
  - src/execution-control/evaluation/adaptive-c2-automated-runner.js
  - src/execution-control/evaluation/adaptive-c2-human-runner.js
  - src/execution-control/evaluation/adaptive-deterministic-grader.js
  - src/execution-control/evaluation/external-grader-response.js
changed_contracts:
  - studio/studio-intelligence/contracts/agency-adaptive-binding.contract.md (new)
  - studio/studio-intelligence/contracts/agency-adaptive-evaluation.contract.md (new)
  - studio/studio-intelligence/contracts/agency-adaptive-intelligence.contract.md (new)
  - studio/studio-intelligence/contracts/agency-benchmark-campaign.contract.md
  - studio/studio-intelligence/contracts/agency-calibration.contract.md
  - studio/studio-intelligence/contracts/agency-evaluation-result.contract.md
  - studio/studio-intelligence/contracts/agency-evaluation-run.contract.md
  - studio/studio-intelligence/contracts/agency-golden-task-review.contract.md
  - studio/studio-intelligence/contracts/agency-profile-promotion.contract.md
changed_registries:
  - studio/studio-intelligence/registry/agency-adaptive-intelligence-registry.yaml (new)
  - studio/studio-intelligence/registry/agency-adaptive-evaluation-registry.yaml (new; profiles and suites calibrated)
  - studio/studio-intelligence/registry/agency-adaptive-golden-task-registry.yaml (new; tasks calibration-approved)
  - studio/studio-intelligence/registry/agency-capability-registry.yaml
  - studio/studio-intelligence/registry/agency-role-registry.yaml
  - studio/studio-intelligence/MANIFEST.yaml
open_limitations:
  - Performance Learning measurement connector UNBOUND; calibration certifies evaluator behavior only (see agency-phase5-entry-pl-connector-decision-001)
  - Competitive Intelligence bound only via manual capture; live source completeness and market truth not certified
  - adaptive profile calibrated status is effective only in creatio-os-pilot instance records; central declared status alone does not calibrate a client instance
  - source commit also carries the Phase 3 calibration closure (committed together)
deferred_items:
  - first real measurement binding -> Phase 7 P7-WU4 item 1 (with P7-WU1 contract and P7-WU2 credential references)
  - live research connector for Competitive Intelligence -> Phase 7 P7-WU4 item 2
required_tests:
  - npm test (node --test --test-concurrency=1)
test_results:
  - "2026-09-24 npm test: 2374 tests, 2373 pass, 1 fail"
  - "FAIL po8RealUseReadiness A1: requires branch main or cru1-prep-corrective; environment, branch is feat/agency-phase3"
  - "W5 resolved 2026-09-24 by owner decision: adaptive benchmark evidence manifests converted from JSON to YAML (content verified deep-equal); adaptive C2 runners read manifests with yaml.load (JSON still accepted)"
  - "targeted: agency-phase4-adaptive-intelligence, agencyAdaptiveProfilePromotion, agencyCalibrationLifecycle 15/15 pass"
human_decisions_required:
  - A1 branch precondition remains an environment failure until integration into main (owner's integration decision)
```

## Exact files changed

The tree changes are relative to `4eb532f`. The complete list is `git status --porcelain -uall`,
excluding the never-stage scratch files: `VERDICT_CREATOR_03_FINAL.md`, `check_imports.js`,
`cycle-0-result.json`, `fix-composition.js`, `run_foundation_tests.sh`,
`tmp_validator.js`, `verdict.txt`, `tests/lib/ai-loop-real-e2e-probe.txt`.
These groups are Phase 4-relevant:

- **Governance:**
  - `AGENTS.md`, `CLAUDE.md`
  - `docs/architecture/creatio-implementation-control.yaml`
  - `docs/architecture/creatio-implementation-continuity-v1.md`
  - `docs/architecture/claude-code-phases-5-7-9-implementation-protocol.md`
  - `docs/architecture/handoffs/*`
  - `docs/architecture/agency-phase4-*.md`
  - `docs/architecture/agency-phase5-entry-pl-connector-decision-001.md`
  - `docs/architecture/reviews/*phase4*`
- **Runtime code:** the modules in `authoritative_interfaces`, plus these modified files:
  - `src/execution-control/evaluation/{evaluation-coordinator,grader-executor}.js`
  - `src/lib/instanceSpec.js`
  - `src/product-operations/{agencyBenchmarkCampaign,agencyCalibration,agencyCalibrationLifecycle,agencyEvaluationHarness,agencyEvaluationRun,agencyOperatorStatus,goldenTaskReview}.js`
- **Scripts:** `scripts/agency-phase4-*.js`.
- **Studio Intelligence:**
  - the contracts and registries above;
  - `evaluation/golden-tasks/adaptive-intelligence/*`;
  - `evaluation/human-review/{gt-*-intelligence-001,gt-performance-learning-001}.*`;
  - `evaluation/human-review/records/review-{competitive-intelligence,performance-learning}-001/*`;
  - `evaluation/calibration/records/calibration-{competitive-intelligence,performance-learning}-discrimination-001.yaml`;
  - `evaluation/benchmarks/adaptive/**`.
- **Tests:**
  - `tests/architecture/implementationContinuity.test.js`
  - `tests/execution-control/{adaptiveC2AutomatedRunner,adaptiveDeterministicGrader,externalGraderResponse}.test.js`
  - `tests/product-operations/{agencyAdaptiveBinding,agencyAdaptiveC2Campaign,agencyAdaptiveProfilePromotion}.test.js`
  - `tests/studio-intelligence/agency-phase4-adaptive-intelligence.test.js`
  - the modified calibration and evaluation tests.

Claude made these edits on 2026-09-24 at the owner's direct request:

- Golden Task and fixture status changes;
- the adaptive evaluation registry, with suites and profiles set to `calibrated`;
- the two central calibration records and the two `calibration-promotion.yaml` records;
- the approval record and the control yaml;
- this handoff and the Phase 5 connector decision;
- fixture isolation in:
  - `agencyAdaptiveProfilePromotion.test.js`
  - `agencyCalibration.test.js` (adaptive preflight now uses a copied, pre-approval registry);
- updated expectations in:
  - `agency-phase4-adaptive-intelligence.test.js`
  - `agency-benchmark-calibration-model.test.js`
  - `implementationContinuity.test.js`

Instance (`creatio-os-pilot`, not a Git repository):

- `records/evaluations/calibrations/calibration-{competitive-intelligence,performance-learning}-discrimination-001/decision.json`
- `records/evaluations/profile-promotions/promotion-{competitive-intelligence,performance-learning}-{calibrating,calibrated}-001/{candidate,decision,application}.json`

All IDs are listed in `docs/architecture/agency-phase4-c2-calibration-approval-001.md`.

## Accepted inputs and produced outputs

- **Inputs:**
  - human Golden Task approvals;
  - controlled benchmark campaigns (3 runs per loop, plus PASS/REVISE/BLOCK controls);
  - external grader responses;
  - human verdicts;
  - calibration drafts with evidence fingerprints.
- **Outputs:**
  - calibrated adaptive evaluation profiles for `competitive-intelligence-loop-v1`
    and `performance-learning-loop-v1`;
  - calibration-approved Golden Tasks;
  - instance-effective `calibrated` status in `creatio-os-pilot`;
  - binding status CI `BOUND` (manual capture) and PL `UNBOUND`.

## Invariants Phase 5 must preserve

1. Effective adaptive profile status comes from instance promotion application
   records, never from the central declared status alone.
2. Profile promotion is write-once, with three separate steps: candidate ->
   human decision -> application. Applications never mutate the central Studio
   registry.
3. A profile becomes `calibrated` only with an APPROVED calibration and
   calibration-approved Golden Tasks.
4. Creator and assurance roles stay disjoint. No agent approves a calibration,
   promotion, or canonical learning.
5. Performance Learning fails closed on live metric collection. It runs only on
   operator-supplied or frozen datasets labeled `live_measurement: false`.
   Nothing claims live analytics readiness.
6. Binding status is explicit, never inferred from provider, vertical, or
   filename.
7. The protocol §6.3 baseline is extended, not rebuilt.

## Known failures and limitations

- W5 (resolved): the four adaptive evidence manifests under
  `studio/studio-intelligence/evaluation/benchmarks/adaptive/*/` were converted to
  `.yaml` by owner decision; `adaptive-c2-{automated,human}-runner.js` now parse
  manifests with `yaml.load`.
- A1: the environment branch precondition fails on `feat/agency-phase3`. It
  resolves when the tree is committed and integrated as the owner decides.
- All other limitations are listed under `open_limitations` above.

## Commands to reproduce validation

```bash
npm test
node --test tests/studio-intelligence/agency-phase4-adaptive-intelligence.test.js tests/product-operations/agencyAdaptiveProfilePromotion.test.js tests/product-operations/agencyCalibrationLifecycle.test.js tests/product-operations/agencyCalibration.test.js tests/studio-intelligence/agency-benchmark-calibration-model.test.js
```

## Human decision accepting the handoff

On 2026-09-24 the workspace owner stated directly to Claude Desktop (native):
"1 - Pode comitar / W5 - Pode converter / Aceito o Handoff 4 TO 5 001".

- The Phase 4 tree was committed with explicit paths as `e1d7886cc3e7e6e93beb94631560c4101c0ac726`.
- W5 was resolved by converting the evidence manifests to YAML.
- `HANDOFF-4-TO-5-001` is accepted together with
  `agency-phase5-entry-pl-connector-decision-001`.

Ownership passes to `claude-code` for Phase 5, checkpoint C0. The Phase 5
worktree is created from the acceptance commit. That commit is a docs-only
child of `e1d7886cc3e7e6e93beb94631560c4101c0ac726` that records this acceptance and the control transition.

Supersedes the open items of `HANDOFF-CLAUDE-TO-CODEX-001`.
