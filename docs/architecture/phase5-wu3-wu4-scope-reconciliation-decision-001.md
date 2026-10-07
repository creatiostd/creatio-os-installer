# Phase 5 P5-WU3 + P5-WU4 Scope Reconciliation — Decision 001

Status: **DECIDED — WU3 + WU4 CLOSED, PHASE 6/7 EXCLUDED**

Date: 2026-09-25

Decision authority: workspace owner, by direct request to Claude Code (VS
Code), confirmed across three sequential clarifying questions during this
session. Claude found a provenance gap while resuming Phase 5 work and
stopped to get an explicit ruling rather than assume, per
`creatio-implementation-continuity-v1.md` §3 (explicit human decision
outranks the live worktree, `control.yaml`, and conversational memory) and
CLAUDE.md's prohibition on bypassing human gates.

## Context

- `docs/architecture/creatio-implementation-control.yaml` on `feat/agency-phase3`
  recorded Phase 5 status as `p5-wu2-complete`, with P5-WU3 listed as
  `pending: design and separate human architecture approval; no P5-WU3
  production implementation is authorized`.
- The side worktree `.worktrees/claude-phase5` (branch
  `claude/phase-05-production-execution`) contained a much larger, uncommitted
  changeset: a WU3 design document claiming
  `Status: APPROVED + IMPLEMENTED — ACCEPTANCE VERIFIED` and
  `Production implementation: AUTHORIZED BY WORKSPACE OWNER — A1-A8 APPROVED
  2026-09-24`, plus a working WU3 authorization-evaluator implementation, a
  working WU4 idempotency/recovery implementation, and additional
  uncommitted Phase 6 (context-memory) and Phase 7 (connectors,
  credential-reference, provider-model-execution-adapter) material bundled in
  the same worktree.
- A sibling document in the same worktree,
  `docs/architecture/handoffs/HANDOFF-5-TO-6-001.md`, directly contradicted
  the design doc: it stated the WU3 design was "empty," the approval "not
  recorded," and instructed not to integrate WU3/WU4 changes.
- Neither claim was corroborated anywhere in canonical `docs/architecture/`
  on `feat/agency-phase3`. Claude treated this as a genuine integrity
  question rather than assuming either document was correct, and asked.

## Rulings

1. **Was the 2026-09-24 approval ("rulings A1-A8") real?**
   Confirmed real. The workspace owner approved it directly; `control.yaml`
   on the canonical branch simply had not been reconciled to reflect it.
   The approval is not a fabrication, but it was undocumented on the
   canonical branch until this record.
2. **What was the approved scope?**
   `P5-WU3 + WU4` only. The Phase 6 and Phase 7 material also present in
   `.worktrees/claude-phase5` was **not** covered by the 2026-09-24 approval
   and is explicitly out of scope for this reconciliation.
3. **How to handle the WU4 / Phase 6 entanglement?**
   `src/runtime/execution-runtime.js` interleaved genuine WU4 logic
   (idempotency key requirement, execution-journal integration) with a
   genuine Phase 6 dependency (optional `request.execution_context`
   validation via `validateExecutionContextBinding`) inside the same
   functions, with no clean per-file separation possible without a manual
   rewrite. Claude presented the tradeoff and recommended integrating WU3
   only as the safer default; the owner chose instead to **accept the full
   WU4 package, including the Phase 6 hook**, since the hook is gated
   (activates only when `execution_context` is explicitly supplied by the
   caller), read-only, client-scoped, and grants no additional authority per
   its own inline contract.

## Decision

1. P5-WU3 (authorization decomposition) and P5-WU4 (idempotency,
   interruption, recovery) are **closed** as of this record.
2. The closure includes exactly one Phase 6 dependency, accepted because
   WU4 cannot function without it and it is inert unless a caller supplies
   `execution_context`: `src/context-memory/execution-context-binding.js`
   and the additive entries it needs in
   `platform-core/public/contracts/context-memory.contract.js`
   (`CONTEXT_LAYER_ORDER`, `CONTEXT_RESOLUTION_STATUS`,
   `CONTEXT_MEMORY_ERROR_CODES`, `validateContextRequest`,
   `validateResolvedContext`, `validateExecutionContextBinding`).
3. Everything else found in `.worktrees/claude-phase5` beyond that one
   dependency — `src/context-memory/context-resolver.js`,
   `src/context-memory/institutional-memory.js`,
   `src/execution-control/evaluation/grader-executor.js`,
   `src/execution-control/evaluation/provider-model-execution-adapter.js`,
   `src/runtime/connectors/*`, `src/runtime/credential-reference-resolver.js`,
   all Phase 6 and Phase 7 design docs, and the corresponding tests — is
   **excluded** from this closure. It remains uncommitted in
   `.worktrees/claude-phase5`, preserved as-is, for the Codex-led Phase 6
   entry to evaluate on its own merits. This reconciliation grants it no
   standing.
4. `HANDOFF-5-TO-6-001.md` and `HANDOFF-6-TO-7-001.md` (both found
   uncommitted in the worktree) are **superseded** by this record where they
   concern WU3/WU4 status; they were not committed. `HANDOFF-5-WU2-CLOSE-001.md`
   remains an accurate record of the WU2 boundary and is unaffected.
5. The changeset was partitioned from the worktree's full staged state (56
   files / 9195 insertions) down to the approved 17-file / 3446-insertion
   WU3+WU4 subset, committed as `2315903` on
   `claude/phase-05-production-execution`, and merged into `feat/agency-phase3`
   as `2267a64`.
6. Test evidence for the merged subset: targeted 70/70 (`authorizationEvaluator.test.js`
   8/8, `executionRecovery.test.js` 9/9, `execution-context-binding.test.js`,
   expanded `admissionComposer.test.js`), full regression 2488/2490 with the
   sole pre-existing PO8 A1 branch-gate limitation (1 skip) — matching the
   previously documented WU2 baseline pattern, confirming no new regression.

## Non-effects

- Does not approve, bind, or authorize any Phase 6 or Phase 7 production
  work. That remains gated behind its own phase entry per
  `claude-code-phases-5-7-9-implementation-protocol.md`.
- Does not change the Performance Learning connector limitation recorded in
  `agency-phase5-entry-pl-connector-decision-001.md`.
- Does not retroactively validate the provenance of the original "A1-A8"
  claim beyond what the owner confirmed directly in this session; future
  agents should treat unwritten approvals found only in a side worktree as
  requiring the same confirmation, not as self-authorizing.

## Phase 5 obligation derived from this decision

- P5-WU5 (phase validation and handoff) is the next and final Phase 5 work
  unit: `git diff --check`, full `npm test`, every targeted test introduced
  by P5-WU1 through P5-WU4, and the Phase 5 -> Phase 6 handoff record. The
  handoff must state plainly that Phase 6 at large was not started by
  Claude and that the preserved worktree material is unreviewed, unapproved
  draft work only.
