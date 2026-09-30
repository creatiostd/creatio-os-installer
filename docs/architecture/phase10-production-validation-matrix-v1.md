# Phase 10 — Production Validation Matrix V1

Date: 2026-09-29
Scope: minimum governed `local-fs` production chain and controlled-pilot prerequisites
Current checkpoint: P10-C0
Current overall status: `BLOCKED_FOR_REAL_PILOT`

## Status Rules

- `PASS`: required evidence exists and the criterion is satisfied for the stated scope.
- `PARTIAL`: supporting infrastructure or partial evidence exists, but the production-chain criterion is not yet proven end-to-end.
- `BLOCKED`: a failing gate or missing prerequisite prevents acceptance now.
- `NOT_STARTED`: required Phase 10 implementation/evidence does not yet exist.

Pilot activation requires every mandatory production criterion to be `PASS`, a green full regression, no unresolved production-safety blocker, and a separate explicit human activation decision. Matrix completion itself never activates a pilot.

| ID | Production criterion | Required evidence | Current evidence | Status | Blocker / required validation |
| --- | --- | --- | --- | --- | --- |
| P10-V01 | Accepted RC lineage and Phase 10 entry | Accepted handoff, source commit, allowed branch, clean RC entry evidence | `HANDOFF-9-TO-10-001`; RC `47b1cebe...`; `cru1-prep-corrective`; control records 2551/2551 RC baseline | PASS | Preserve lineage while validating P10 changes |
| P10-V02 | Implementation continuity control is self-consistent | Continuity test agrees with tracked Phase 10 checkpoint while preserving provider/authority boundaries | Control says Phase 10/Codex/C0; test still asserts Phase 9/Claude | BLOCKED | Update only the stale checkpoint expectations, then rerun targeted + full regression |
| P10-V03 | Phase 9 governance invariants preserved | Autonomy, human-gate, audit, resource, provider/model, interruption, client-isolation and runtime-wiring tests | 57/57 targeted Phase 9 tests PASS | PASS | Re-run after each chain slice that touches governed execution |
| P10-V04 | `local-fs` production capability scope is exact and read-only | Manifest declares only `fs.read`, `fs.stat`, `fs.list`; no write/acquire capability | Current P10 manifest and registry test pass; legacy adapter separately exposes `vertical.candidate.acquire` | PASS | Production registration must continue using only the P10 manifest surface |
| P10-V05 | Explicit Phase 7 registry registration | One immutable connector registration; malformed/duplicate/broadened declarations fail closed | `local-fs-registry.test.js` passes registration and no-broadening checks | PASS | Keep registration explicit; no discovery fallback |
| P10-V06 | Explicit client + environment binding | Binding pins client, environment, connector version and exact capability set | Not implemented in P10 draft | NOT_STARTED | Implement binding helper and negative wrong-client/environment/version tests |
| P10-V07 | Opaque credential reference resolves to authorized root internally | Public record contains opaque reference/scope only; internal root never leaks; revocation fails closed | Generic P7 credential-reference boundary passes; no local-fs root resolver/store yet | PARTIAL | Implement local-fs credential store/resolution and non-exposure + revocation tests |
| P10-V08 | Scoped and fresh connector health | Health evidence bound to client/environment/root-ref/version/capability with staleness rejection | Generic registry health behavior exists; no local-fs scoped health store/evidence yet | PARTIAL | Implement scoped health evidence and stale/mismatch rejection |
| P10-V09 | Filesystem containment including `..` and symlink escape | Authorized-root containment tests for read/stat/list, traversal, absolute override and symlinks | Legacy adapter has traversal containment tests; governed P10 chain has no symlink/root-ref proof | PARTIAL | Add realpath/symlink containment validation before adapter access |
| P10-V10 | Normalized result/error records are untrusted evidence | Closed normalized success/error shape with immutable durable evidence and no authority grant | Generic P7 output contract exists; local-fs execution/evidence layer absent | PARTIAL | Implement read/stat/list normalization and durable evidence tests |
| P10-V11 | Invocation provenance is complete | Provenance binds request, binding, connector id/version, credential ref, health and result evidence | Manifest declaration provenance exists only | PARTIAL | Implement per-invocation provenance and mismatch/tamper tests |
| P10-V12 | Canonical governed production wiring | Connector invocation reachable only through admission -> governed continuation + persisted audit -> Runtime | Generic Phase 9 wiring passes; local-fs is not wired into it | PARTIAL | Implement governed local-fs entrypoint; prove BLOCK/STOP never reaches adapter |
| P10-V13 | Resource/provider/model/interruption/client isolation remain enforced around connector chain | Existing gates still pass plus chain-specific bypass tests | Baseline 57/57 governance gate PASS | PARTIAL | Add connector-chain integration cases for each enforcement boundary |
| P10-V14 | Idempotency and duplicate suppression | Same canonical request returns same durable evidence without second adapter invocation | Not implemented | NOT_STARTED | Add invocation identity, durable lookup and duplicate-suppression test |
| P10-V15 | Observability and audit correlation | Connector invocation, evidence and governed audit share deterministic correlation/provenance | Phase 9 audit exists; connector invocation correlation absent | PARTIAL | Add connector audit event/evidence correlation tests |
| P10-V16 | Failure and recovery semantics | Deterministic unavailable/revoked/stale/path/error behavior; retry cannot broaden authority or duplicate side effects | Generic interruption/retry governance exists; local-fs recovery semantics absent | PARTIAL | Add fail-closed local-fs failure matrix and recovery/idempotency tests |
| P10-V17 | Connector lifecycle: install/update/disable/replacement/rollback | Append-only lifecycle history; disabled/version-mismatched connector blocked; rollback restores prior version without history loss | Not implemented | NOT_STARTED | Implement reversible registry lifecycle and lifecycle tests |
| P10-V18 | No fallback and no capability broadening | Disabled/missing/version mismatch never selects another connector/version/capability | P7 binding no-broadening passes; provider/model no-fallback passes; connector lifecycle fallback untested | PARTIAL | Add connector-specific fallback/version/capability negative tests |
| P10-V19 | Human gates and protected-action authority unchanged | No connector evidence self-approves protected work; human authority remains external/canonical | Phase 9 human escalation and protected-action tests pass | PARTIAL | Revalidate through the final governed local-fs path |
| P10-V20 | Full regression green on Phase 10 candidate | `npm test` 100% pass with no weakened gate | 2554 total; 2553 pass; 1 fail (continuity test stale at Phase 9) | BLOCKED | Resolve P10-V02 and rerun full suite |
| P10-V21 | Diff and repository hygiene | `git diff --check` PASS; candidate changes explicitly accounted for | `git diff --check` PASS; worktree intentionally dirty with P10 candidate files | PARTIAL | Require reviewed/accepted change set and known final status before pilot decision |
| P10-V22 | Controlled-pilot prerequisites complete | All mandatory matrix rows PASS, production connector approved, pilot scope/root/client fixed, rollback and stop path verified | Minimum chain incomplete; no connector production-approved; no pilot active | BLOCKED | Do not activate pilot until matrix acceptance and separate human decision |

## Acceptance Boundary

`READY_FOR_CONTROLLED_PILOT_DECISION` may be recorded only when:

1. P10-V01 through P10-V21 are `PASS` for the candidate being reviewed;
2. full regression is green from that exact candidate state;
3. exact pilot client, environment, authorized root reference, connector version and capabilities are fixed and reviewable;
4. disable/rollback/stop procedures have executable evidence;
5. no production safety blocker remains open;
6. an independent reviewer confirms the evidence without changing the implementation under review.

Even then, activation remains a separate human-controlled action; the system must not self-activate a pilot.
