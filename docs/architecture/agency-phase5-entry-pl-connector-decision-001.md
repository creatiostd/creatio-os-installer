# Agency Phase 5 Entry — Performance Learning Connector Decision 001

Status: **DECIDED — LIMITATION ACCEPTED FOR PHASE 5 ENTRY**

Date: 2026-09-24

Decision authority: workspace owner, by direct request to Claude Desktop
(native): "Decidir como a Fase 5 recebe o conector de Performance Learning
ainda sem vínculo". Claude prepared and recorded the decision below on that
request. The owner confirms it by accepting
`docs/architecture/handoffs/HANDOFF-4-TO-5-001.md`, and may override it.

## Context

- Protocol §6.1 (`claude-code-phases-5-7-9-implementation-protocol.md`)
  requires either a real Performance Learning measurement binding, or an
  explicit human decision accepting the limitation for Phase 5 entry.
- `agency-phase4-binding-status-001.md`: Performance Learning is `UNBOUND`.
  `measure-tool-binding` is pending. The publication ledger and report
  destination are `AVAILABLE`. No analytics provider, account, or credential
  is inferred.
- `calibration-performance-learning-discrimination-001` was approved under an
  explicit connector limitation. The adaptive profile is `calibrated` in
  `creatio-os-pilot`. This certifies **evaluator behavior only**, not live
  metric collection.
- Phase 7 (Claude, tool and connector plane) owns connector contracts,
  credential references, and domain connectors (P7-WU1, P7-WU2, P7-WU4).

## Options considered

| Option | Result |
| --- | --- |
| A. Accept the limitation; the connector stays unbound through Phase 5 | **Chosen** |
| B. Block Phase 5 until a real analytics connector is bound in Phase 4 | Rejected. It needs a provider account and credentials that do not exist. It would also pull Phase 7 connector-plane work into Phase 4 without the credential boundary (P7-WU2). |
| C. Bind an ad-hoc measurement connector inside Phase 5 | Rejected. Phase 5 is the production execution plane. Connector binding belongs to Phase 7 and would broaden the active phase. |

## Decision

1. Phase 5 entry **accepts** the unbound Performance Learning measurement
   connector as a recorded limitation. It is not an entry blocker.
2. The connector remains `UNBOUND` for all of Phase 5. Phase 5 must not bind,
   install, authenticate, or simulate a live measurement connector.
3. **Fail closed:** any Phase 5 execution path that would collect live
   metrics for `performance-learning-loop-v1` must stop, with an explicit
   unbound-binding error. It must never fall back or substitute data silently.
4. **Allowed inputs:** Performance Learning may run in Phase 5 only on
   operator-supplied or frozen datasets that carry their provenance. Every
   output must be labeled `measurement_source: operator-supplied` (or
   `frozen-fixture`) and `live_measurement: false`.
5. **No readiness claim:** no Phase 5 artifact, status, report, or operator
   surface may state or imply live analytics readiness for Performance
   Learning. The `calibrated` profile status must be presented together with
   the evaluator-only limitation.
6. **Deferral:** the first real measurement binding is delivered in Phase 7
   under P7-WU4 item 1, "measurement/analytics generalization from the
   Phase 4 binding". It becomes "first real measurement binding, then
   generalization", and it requires:
   - the P7-WU1 connector contract;
   - P7-WU2 credential references;
   - its own binding verification, test double, and failure taxonomy;
   - a human checkpoint.
   A live binding does not re-certify calibration. Any calibration or
   benchmark re-run that uses live data needs its own governed decision.
7. Competitive Intelligence is not affected. It stays `BOUND` through its
   manual capture path. Its existing limitation (no live research connector,
   and no certification of market truth) carries into Phase 5 unchanged.

## Phase 5 obligations derived from this decision

- P5-WU1: the contract freeze must include the binding status as an explicit
  admitted-request precondition for adaptive loops. The status must not be
  inferred.
- P5-WU2: add a missing-binding test. A Performance Learning live-metrics
  request with the binding unbound must fail closed before Runtime is
  invoked.
- Phase 5 closure handoff (5 -> 6): carry this limitation forward unchanged,
  unless a later human decision changes it.

## Non-effects

- It does not change any registry, calibration record, or profile status.
- It does not bind, verify, or certify any connector.
- It does not authorize Phase 5 to start. Phase 5 starts only after the owner
  accepts `HANDOFF-4-TO-5-001`.
