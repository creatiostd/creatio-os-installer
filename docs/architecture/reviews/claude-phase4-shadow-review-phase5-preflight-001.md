# Claude Phase 4 Shadow Review / Phase 5 Preflight 001

Status: **COMPLETED — CODEX-ADJUDICATED**

Assignment: `PHASE-4-SHADOW-REVIEW-AND-PHASE-5-PREFLIGHT-001`

Review date: 2026-09-23

Review mode: Claude Code read-only inspection, followed by independent Codex
adjudication and regression execution.

Source checkpoint:

- branch: `feat/agency-phase3`;
- commit: `4eb532fd0508903086f9c7ec9c7aebce9cad2d64`;
- commit identity: valid 40-character hexadecimal SHA;
- worktree: documented dirty state, 84 tracked/untracked entries at final
  checkpoint inspection;
- Claude production edits: none;
- Phase 5 implementation started: no.

## 1. Executive verdict

Phase 4 is not ready for closure and Phase 5 must not begin yet.

The decisive blocker is unchanged: both adaptive benchmark campaigns contain
only `PASS` candidates. They demonstrate stable success-path evaluation but do
not demonstrate that the graders detect controlled `REVISE` and `BLOCK`
failure modes.

Claude also identified valid structural hardening work around adaptive-loop
promotion, evidence freshness, binding semantics, and interrupted writes.

## 2. Verdicts

| Dimension | Claude | Codex adjudication | Final |
| --- | --- | --- | --- |
| Evidence integrity | `REVISE` | Accepted with qualifications | `REVISE` |
| Grader discrimination | `BLOCK` | Accepted | `BLOCK` |
| Promotion safety | `REVISE` | Accepted | `REVISE` |
| Binding safety | `REVISE` | Accepted | `REVISE` |
| Regression quality | `REVISE` | Re-tested independently | `REVISE` only for branch gate |
| Readiness for Phase 5 | `BLOCK` | Accepted | `BLOCK` |

## 3. Accepted findings

### 3.1 Negative controls are absent

The Phase 4 backlog already records
`failure-mode-detection-not-demonstrated`. Existing adaptive candidates and
results exercise only the `PASS` path. The next campaigns must bind explicit
negative controls to expected `REVISE` and `BLOCK` outcomes.

The calibration lifecycle currently accepts operator-supplied
`failureModeDetection` input in
`src/product-operations/agencyCalibrationLifecycle.js`. Its validation checks
for at least one `detected: true`, but does not independently derive that claim
from controlled candidates and expected verdicts.

Required correction:

- represent controlled defect identity and expected verdict;
- bind each negative control to immutable candidate evidence;
- compare expected and observed verdicts;
- derive failure-mode detection and the confusion matrix;
- prevent calibration approval when required verdict classes are absent.

### 3.2 Adaptive-loop promotion is not instance-governed

`src/product-operations/agencyProfilePromotion.js` is service-oriented. There
is no equivalent governed application lifecycle keyed by adaptive `loopId`.

`src/product-operations/agencyOperatorStatus.js:192` currently derives an
adaptive loop as calibrated from central `loop.status` plus a local bound
binding. It does not require an instance-scoped promotion application like the
service path does.

Required correction:

- add an adaptive-loop promotion candidate and application lifecycle;
- bind it to the exact approved calibration evidence;
- derive effective loop status per instance;
- never allow a central registry edit alone to calibrate every client.

### 3.3 Calibration evidence fingerprint is incomplete

`src/product-operations/agencyCalibrationLifecycle.js:85-105` fingerprints the
campaign manifest and analysis document. It does not bind all individual
results, Golden Task definition, evaluation profile, or relevant registry
versions into the calibration authority snapshot.

Required correction: extend the bound evidence manifest so later edits to an
input invalidate or stale the calibration draft deterministically.

### 3.4 Binding kind and requirement compatibility need enforcement

`src/product-operations/agencyAdaptiveBinding.js:135-139` confirms that a
claimed requirement belongs to a loop, but does not prove that the selected
binding kind/mode is capable of satisfying that requirement.

Required correction: define and validate a closed compatibility mapping. A
manual capture or filesystem destination must not claim a live measurement
requirement unless the contract explicitly permits that exact semantics.

Performance Learning remains unbound until `measure-tool-binding` has real
evidence or the human owner explicitly accepts that limitation for the Phase 5
entry decision.

### 3.5 Interrupted-write recovery is incomplete

The campaign and analysis lifecycles use append-only writes correctly, but a
crash between child-result creation and manifest update, or between analysis
creation and campaign completion, can leave a retry blocked by `EEXIST`.

Required correction: add deterministic reconciliation and resume behavior
without overwriting the original evidence. This belongs to Phase 4 hardening
where it affects benchmark completion and to Phase 5 idempotency/recovery for
the general execution plane.

### 3.6 Documentation is stale in places

Some Phase 4 summaries still describe benchmark and human-review steps as
pending even though campaigns reached `ANALYZED`. Documentation must separate:

- completed positive-path benchmark evidence;
- still-missing negative-control evidence;
- completed Golden Task human review;
- not-yet-approved adaptive calibration;
- bound competitive loop;
- unbound performance measurement connector.

## 4. Findings rejected or qualified by Codex

### 4.1 Human decisions are not invalid merely because timestamps match

Claude characterized the adaptive Golden Task decisions as possible
rubber-stamping because they share a timestamp and reference the prepared
preflight rationale. That conclusion is not accepted.

The workspace owner explicitly approved both Golden Tasks in the conversation.
Recording both approvals in one governed operation naturally produces matching
timestamps. Reuse of a reviewed preflight rationale is not, by itself,
evidence that the human decision is fabricated.

Those approvals remain valid for the scope actually granted: Golden Task human
review. They do not grant adaptive calibration, canonical promotion,
publication, or automatic learning authority.

Future calibration approval must be a separate human decision and must bind
the new negative-control evidence.

### 4.2 Dirty-tree size was underreported by Claude

Claude reported approximately 30 dirty entries. Codex measured 84 entries at
the final checkpoint. This does not change the architectural verdict, but the
84-entry value is the recorded baseline for subsequent work.

### 4.3 Unrelated SEO statement discarded

Claude appended an unrelated statement concerning an SEO subproject. It has no
relationship to Creatio OS, is excluded from this record, and grants no task or
authority.

## 5. Independent regression result

Codex ran:

```text
git diff --check
npm test
```

Results:

- `git diff --check`: pass;
- tests: 2355 total;
- pass: 2354;
- fail: 1;
- the only failure is
  `tests/product-operations/po8RealUseReadiness.test.js`, which requires the
  repository to be on `main` or `cru1-prep-corrective` while the active branch
  is `feat/agency-phase3`.

No functional Phase 4 test failed. The formal suite remains non-green until
the historical branch-name gate is resolved through the authorized integration
process; it must not be weakened merely to make this feature branch green.

## 6. Phase 5 preflight gaps

Claude correctly preserved the certified Runtime and Execution Control
baseline. Phase 5 must extend it, not rebuild it.

Confirmed preflight items:

1. `ADMITTED_EXECUTION_REQUEST_V1` needs an explicit, bounded client identity
   relationship rather than relying only on caller-provided `instanceRoot`.
2. `admission_path` fields in `src/runtime/execution-runtime.js:43-47` validate
   boolean type but accept `false`; Phase 5 must decide which facts must be
   affirmatively true for execution.
3. Runtime carries retry correlation but has no complete idempotency/replay
   enforcement for `execution_id`.
4. failure-provenance writes are best effort and swallowed at
   `src/runtime/execution-runtime.js:172-206`; recovery/visibility policy is
   required.
5. formal Execution Control -> Runtime production orchestration remains open.
6. authorization extraction remains gated by the existing FAST-1/FAST-3
   decomposition decision and separate human architecture approval.

The planned order remains:

```text
P5-WU1 contract inventory/freeze
  -> P5-WU3 authorization prerequisite and decision
  -> P5-WU2 production wiring
  -> P5-WU4 idempotency/recovery
  -> P5-WU5 validation and Phase 6 handoff
```

Where independent interfaces are frozen, WU2 exploration may overlap WU3, but
authorization-dependent code cannot integrate before WU3 approval.

## 7. Required actions before Phase 5

1. Add explicit `REVISE` and `BLOCK` negative controls for both adaptive loops.
2. Run governed evaluation campaigns and derive discrimination evidence.
3. Harden calibration validation so detection is evidence-derived.
4. Implement instance-governed adaptive-loop promotion.
5. Enforce binding-kind/requirement compatibility.
6. Decide or bind the real Performance Learning measurement connector.
7. Reconcile stale Phase 4 documentation and status presentation.
8. Record a Phase 4 -> Phase 5 handoff under `docs/architecture/handoffs/`.
9. Re-run Claude shadow review against the final handoff.
10. Obtain explicit human acceptance of the handoff.

## 8. Decision

`PHASE_4_CONTINUE`

`PHASE_5_NOT_AUTHORIZED`

Claude returns to the Shadow Reviewer / Phase 5 Architect role. Codex remains
Lead Implementer for Phase 4.

