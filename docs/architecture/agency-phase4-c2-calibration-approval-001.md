# Agency Phase 4 C2 Calibration Approval 001

Status: **APPROVED AND APPLIED — PHASE 4 CLOSURE PROPOSED**

Date: 2026-09-24

## Evidence result

Both adaptive discrimination campaigns are `ANALYZED` with complete `3/3`
coverage. Each observed confusion matrix is exact:

```text
PASS   -> PASS   (1)
REVISE -> REVISE (1)
BLOCK  -> BLOCK  (1)
```

Both campaigns have:

- `discrimination.demonstrated: true`;
- every planted failure mode detected;
- zero false passes;
- zero false blocks;
- no `NOT_EVALUATED` result;
- explicit human verdicts for all three controls.

## Calibration drafts

### Competitive Intelligence

- calibration: `calibration-competitive-intelligence-discrimination-001`;
- loop: `competitive-intelligence-loop-v1`;
- evidence fingerprint:
  `sha256:32d3540c95ab0220c167304724e7a2e53553f1bf962798b0e2ee2de2658dcc07`;
- validation: `readyForApproval: true`;
- blockers: none;
- limitation: controlled synthetic discrimination establishes evaluator
  behavior only; live source completeness, market truth, and connector quality
  remain outside calibration.

Recommended calibration verdict: `APPROVE`.

### Performance Learning

- calibration: `calibration-performance-learning-discrimination-001`;
- loop: `performance-learning-loop-v1`;
- evidence fingerprint:
  `sha256:4dd68778b21296fa38e6c5e50fff9066a9d57f8f41e84e0cdf75e6c63cdf5580`;
- validation: `readyForApproval: true`;
- blockers: none;
- limitation: controlled synthetic discrimination establishes evaluator
  behavior only; the real measurement connector remains unbound and production
  analytics quality is not certified.

Recommended calibration verdict: `APPROVE` under the recorded connector
limitation. This approves evaluator calibration, not live metric collection.

## Human decision requested

The workspace owner may approve both calibration drafts with:

```text
Aprovo as calibrações de Competitive Intelligence e Performance Learning,
mantendo a limitação explícita de que o conector real de medição de Performance
Learning continua pendente e não está certificado por esta aprovação.
```

Approval records only the calibration decisions. Golden Task promotion and
instance-scoped adaptive profile promotion remain separate governed actions.


## Recorded human decision

On 2026-09-24 the workspace owner stated, directly to Claude Desktop (native):
"aprovo as duas calibrações da fase 4". The approval covers both drafts as
written, including the Performance Learning connector limitation. Claude
recorded the decisions through `recordCalibrationDecision` on the owner's
direct authorization.

| Calibration | Decision ID | Verdict | Evidence fingerprint |
| --- | --- | --- | --- |
| `calibration-competitive-intelligence-discrimination-001` | `calibration-decision-c32947db-2fec-4bc4-9c56-51d91063d6d3` | `APPROVE` | `sha256:32d3540c95ab0220c167304724e7a2e53553f1bf962798b0e2ee2de2658dcc07` |
| `calibration-performance-learning-discrimination-001` | `calibration-decision-46394ac4-168f-40fe-b26e-c19ec7034d3f` | `APPROVE` | `sha256:4dd68778b21296fa38e6c5e50fff9066a9d57f8f41e84e0cdf75e6c63cdf5580` |

- `ownerRef`: `human-calibration-owner:workspace-owner`
- `decidedAt`: `2026-09-24T14:22:53.097Z`
- Instance: `creatio-os-pilot`, `records/evaluations/calibrations/<id>/decision.json`
- `profilePromotionCandidate: true`, `automaticProfilePromotionPerformed: false`

## Governed promotions applied

On 2026-09-24 the workspace owner directly requested, in Claude Desktop
(native): promote the Golden Tasks to `calibration-approved`; move both
adaptive profiles `human-reviewed -> calibrating -> calibrated`; decide the
Phase 5 treatment of the unbound Performance Learning connector; and hand off
Phase 4 to Phase 5. Each promotion was applied as a separate governed action.

### Golden Task promotion (central Studio, Phase 3 precedent)

| Golden Task | From | To | Promotion record |
| --- | --- | --- | --- |
| `gt-competitive-intelligence-001` | `human-reviewed` | `calibration-approved` | `evaluation/human-review/records/review-competitive-intelligence-001/calibration-promotion.yaml` |
| `gt-performance-learning-001` | `human-reviewed` | `calibration-approved` | `evaluation/human-review/records/review-performance-learning-001/calibration-promotion.yaml` |

Central calibration records (`evaluation/calibration/records/`) mirror the
instance decisions:

- `calibration-competitive-intelligence-discrimination-001.yaml`
- `calibration-performance-learning-discrimination-001.yaml`

Both adaptive benchmark suites are `calibrated` with `calibration_record_ref`
set; the declared adaptive profile status is `calibrated`.

### Instance-scoped adaptive profile transitions (`creatio-os-pilot`)

Records: `records/evaluations/profile-promotions/<promotionId>/{candidate,decision,application}.json`
(write-once). Executor: `claude-desktop:native:on-direct-owner-request`.
Every application records `centralStudioRegistryMutated: false`.

| Promotion | Transition | Decision ID | Application ID |
| --- | --- | --- | --- |
| `promotion-competitive-intelligence-calibrating-001` | `human-reviewed -> calibrating` | `adaptive-profile-promotion-decision-09908e76-c62f-4f73-bf05-03562713b045` | `adaptive-profile-promotion-application-477752b2-15df-4a8d-90b3-6bde82b5efde` |
| `promotion-competitive-intelligence-calibrated-001` | `calibrating -> calibrated` | `adaptive-profile-promotion-decision-a5d7a0ce-d260-4efd-ae1e-4bd01683bd8e` | `adaptive-profile-promotion-application-f545d05e-d373-4a0c-9b28-c9587a0f623a` |
| `promotion-performance-learning-calibrating-001` | `human-reviewed -> calibrating` | `adaptive-profile-promotion-decision-333b4adc-c4b4-4b75-a27a-65acf9db281b` | `adaptive-profile-promotion-application-62870fd5-4447-4a48-a3ab-8ec9a5281546` |
| `promotion-performance-learning-calibrated-001` | `calibrating -> calibrated` | `adaptive-profile-promotion-decision-fadcb4d7-9345-452c-bd84-b9b4bb1f394f` | `adaptive-profile-promotion-application-cf4795ff-bab2-4325-88c0-69329105b18b` |

Effective instance status for both loops: `calibrated`.

The Performance Learning calibration still certifies evaluator behavior only.
Phase 5 entry treatment of its unbound connector is recorded in
`docs/architecture/agency-phase5-entry-pl-connector-decision-001.md`; the
Phase 4 to Phase 5 handoff is
`docs/architecture/handoffs/HANDOFF-4-TO-5-001.md`.
