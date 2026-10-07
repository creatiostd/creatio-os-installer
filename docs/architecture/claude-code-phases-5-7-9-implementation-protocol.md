# Claude Code Implementation Protocol — Phases 5, 7, and 9

Status: **PROPOSED OPERATING PROTOCOL — HUMAN APPROVAL REQUIRED BEFORE EXECUTION**

Repository: `creatio-os-installer`

Purpose: define exactly how Claude Code must implement the work assigned to
Phases 5, 7, and 9 while Codex owns Phases 4, 6, 8, and 10. This protocol does
not itself authorize a production change, a promotion, a publication, or a
canonical architecture change.

## 1. Mission and division of responsibility

The implementation is divided as follows:

| Phase | Owner | Responsibility |
| --- | --- | --- |
| 4 | Codex | Complete and calibrate adaptive intelligence loops |
| 5 | Claude Code | Complete the production Execution Plane |
| 6 | Codex | Implement institutional Context and Memory |
| 7 | Claude Code | Implement the Tool and Connector Plane |
| 8 | Codex | Implement the Agency Operations Control Plane |
| 9 | Claude Code | Implement Governed Autonomy |
| 10 | Codex | Production readiness, independent validation, and pilot |

This is a **dual-lane rolling pipeline**, not unrestricted parallel development.
The production integration order remains:

```text
Codex Phase 4
  -> governed handoff
Claude Phase 5
  -> governed handoff
Codex Phase 6
  -> governed handoff
Claude Phase 7
  -> governed handoff
Codex Phase 8
  -> governed handoff
Claude Phase 9
  -> governed handoff
Codex Phase 10
```

The order above governs production edits and integration. It does not require
one AI to remain idle while the other implements. During every phase, one AI is
the Lead Implementer and the other is the Shadow Reviewer / Next-Phase
Architect.

Claude Code must not integrate production code for its next owned phase until
the preceding Codex-owned phase has a written handoff record and its required
regression gates pass. Before that gate, Claude may inspect, challenge, design,
write a gap analysis, prepare a test plan, and produce a proposed work-unit
plan in its own worktree. Those preparatory artifacts grant no authority and
must be reconciled against the final handoff before implementation.

## 1.1 Continuous two-AI operating model

| Active production phase | Lead Implementer | Shadow Reviewer | Parallel preparation |
| --- | --- | --- | --- |
| Phase 4 | Codex | Claude reviews evidence, negative controls, and boundaries | Claude prepares the Phase 5 gap map and test plan |
| Phase 5 | Claude | Codex reviews diffs, authority, and regressions | Codex prepares Phase 6 contracts and migration plan |
| Phase 6 | Codex | Claude reviews isolation, provenance, and memory gates | Claude prepares the Phase 7 connector inventory and threat model |
| Phase 7 | Claude | Codex reviews bindings, credentials, and side effects | Codex prepares the Phase 8 operator journeys and control-plane contracts |
| Phase 8 | Codex | Claude reviews operability, recovery, and auditability | Claude prepares the Phase 9 autonomy threat model and simulations |
| Phase 9 | Claude | Codex reviews autonomy envelopes and permanent human gates | Codex prepares the Phase 10 production validation matrix |
| Phase 10 | Codex | Claude performs an independent release-candidate audit | Both consolidate the final evidence package |

For every phase:

1. the Lead Implementer owns production edits in the phase scope;
2. the Shadow Reviewer performs an independent read-only review and may add a
   review report or isolated adversarial tests after the Lead publishes a
   reviewable checkpoint;
3. the Shadow Reviewer prepares the next phase without integrating dependent
   production code early;
4. the Lead resolves findings or records a justified disagreement;
5. the human owner accepts or rejects the handoff;
6. only then does production ownership move to the next phase.

This model uses both systems continuously while preserving a deterministic
integration path.

## 1.2 Safe parallelism matrix

### Green — may run in parallel

- repository and architecture inspection;
- gap analysis and dependency mapping;
- threat modeling and adversarial scenario design;
- test-plan preparation;
- read-only code review;
- benchmark/evidence review;
- documentation in agent-owned review or planning files;
- implementation in clearly independent source paths after interface freeze.

### Yellow — requires an explicit interface freeze

- adding tests against a shared contract;
- implementing a consumer of a contract owned by the active phase;
- registry additions in separate registry families;
- adapter work that consumes a newly introduced execution or memory boundary;
- migrations or compatibility changes.

Yellow work may proceed only when the Lead records the exact contract version,
fields, invariants, and expected tests. It cannot be integrated before the
owning phase passes its gates.

### Red — must not run concurrently

- editing the same source file, contract, registry, migration, or snapshot;
- changing the same authority boundary;
- rebasing or rewriting the other agent's branch;
- changing shared persisted schemas before the owning phase is accepted;
- weakening a gate to accommodate unfinished work from the other branch;
- merging dependent phases out of order.

## 1.3 Review checkpoints inside each phase

The Lead must expose four checkpoints instead of waiting until the phase ends:

1. **C0 — Baseline:** live-state inventory, dirty-worktree record, scope, and
   expected tests;
2. **C1 — Contract:** proposed contract/boundary diff before broad
   implementation;
3. **C2 — Vertical slice:** one end-to-end path with targeted tests;
4. **C3 — Release candidate:** complete scoped implementation and full
   regression evidence.

The Shadow Reviewer returns one verdict per checkpoint:

- `PASS` — work may continue;
- `REVISE` — bounded corrections required;
- `BLOCK` — authority, safety, evidence, or integration failure prevents the
  next checkpoint.

A Shadow Reviewer verdict is quality evidence, not final human authority.

## 2. Non-negotiable operating rules

Claude Code must:

1. Treat the live repository and the most recent post-build baseline as the
   source of physical truth. Older architecture documents may contain
   historical pre-build snapshots.
2. Read the required documents listed for each phase before proposing edits.
3. Inspect `git status --short` before every work unit.
4. Preserve all pre-existing tracked and untracked user work.
5. Never run broad destructive or state-hiding commands, including
   `git reset --hard`, `git clean`, blanket `git checkout --`, or an unapproved
   `git stash`.
6. Work in a dedicated Git worktree and phase branch whenever Codex and Claude
   may be active during the same period.
7. Make bounded work units. One work unit must have one responsibility, an
   explicit file scope, tests, and a rollback path.
8. Use existing contracts and registries before creating new abstractions.
9. Never silently redesign an authority boundary to make a test pass.
10. Stop and request human approval when a change would alter canonical
    strategy, authority, publication rights, spending rights, client data
    boundaries, or an approved architecture decision.
11. Keep secrets out of source files, fixtures, logs, snapshots, manifests,
    prompts, and Git history. Store only opaque credential references.
12. Fail closed when authorization, evidence, binding, provenance, or client
    identity is absent or ambiguous.
13. Run targeted tests after each work unit and the complete regression suite
    before handoff.
14. Produce a written handoff record. Passing tests alone does not complete a
    phase.

## 3. Terminal and workspace convention

### Terminal do Mac

Use only for workspace-level preparation that happens outside the active
Claude session, such as creating a dedicated worktree, checking available disk
paths, or launching VS Code. Do not use it concurrently to edit the same files
that Claude Code is editing.

Recommended phase worktrees:

```text
../creatio-os-claude-phase5
../creatio-os-claude-phase7
../creatio-os-claude-phase9
```

Recommended branches:

```text
claude/phase-05-execution-plane
claude/phase-07-tool-connector-plane
claude/phase-09-governed-autonomy
```

### Terminal integrado do VS Code

Run Claude Code, repository inspection, tests, and phase-local Git commands
here. The VS Code window must be opened at the dedicated phase worktree, not at
another agent's active worktree.

Before Claude edits anything, the integrated terminal must confirm:

```bash
pwd
git status --short
git branch --show-current
node --version
npm test
```

If `pwd` or the active branch does not match the intended phase worktree,
Claude must stop without editing.

## 4. Shared authority model

Claude Code must preserve these ownership boundaries:

| Concern | Authority |
| --- | --- |
| Work, Requirements, Readiness, Deliverable, Review, QA | Product Operations |
| Canonical strategy and context promotion | Human/Governance |
| Execution authorization and routing | Execution Control |
| Materialization, sessions, workspaces, operational failure | Runtime |
| Provider-specific translation and calls | Adapter/Connector |
| Evaluation evidence and calibration | Studio Intelligence evaluation system |
| Client memory and retrieval | Context and Memory subsystem |
| Publication, spending, legal and reputational decisions | Human-authorized boundaries only |

Runtime may validate admission proof but must not decide readiness, select an
adapter, approve Work, promote Context, or make publication decisions.

An adapter may execute a provider-specific operation but must not grant itself
authorization or transform its output into canonical business truth.

An autonomous agent may recommend an action but must not approve its own work.

## 5. Handoff contract between Codex and Claude

Every phase handoff must include a Markdown record under
`docs/architecture/handoffs/` with:

```yaml
handoff_id: HANDOFF-<FROM_PHASE>-TO-<TO_PHASE>-<NNN>
from_owner: codex | claude-code
to_owner: codex | claude-code
source_phase: <number>
target_phase: <number>
source_commit: <full-sha>
worktree_status: clean | documented-dirty
completed_scope: []
authoritative_interfaces: []
changed_contracts: []
changed_registries: []
open_limitations: []
deferred_items: []
required_tests: []
test_results: []
human_decisions_required: []
```

The Markdown body must also identify:

- exact files changed;
- accepted inputs and produced outputs;
- invariants that the next phase must preserve;
- known failures and limitations;
- commands needed to reproduce validation;
- the explicit human decision that accepted the handoff.

Claude must verify the handoff against the live files. It must not trust a
status statement that contradicts the repository.

## 6. Phase 5 — Production Execution Plane

### 6.1 Entry gate

Claude may start Phase 5 only after Codex records Phase 4 closure with:

- negative-control benchmark evidence for both adaptive loops;
- demonstrated `PASS`, `REVISE`, and `BLOCK` discrimination;
- explicit human calibration approval;
- governed promotions applied separately;
- Performance Learning real measurement binding, or an explicit human decision
  that its remaining limitation is accepted for Phase 5 entry;
- complete repository regression result.

### 6.2 Required reading

Claude must read, in this order:

1. `docs/architecture/creatio-arch-10-post-build-baseline.md`
2. `docs/architecture/creatio-runtime-boundary-contract-v1.md`
3. `docs/architecture/creatio-execution-control-runtime-interface-v1.md`
4. `docs/architecture/creatio-execution-authorization-boundary-v1.md`
5. `docs/architecture/creatio-product-operations-boundary-v1.md`
6. the Phase 4 -> Phase 5 handoff record

### 6.3 Current baseline Claude must not rebuild

The following already exist and were previously certified:

- `src/execution-control/` physical boundary;
- routing and creator/critic isolation;
- `src/runtime/execution-runtime.js`;
- `src/runtime/build-reference.js`;
- Product Operations build-reference repair;
- explicit OpenSquad adapter binding;
- preservation of `src/runtime/materializer.js` as an internal compatibility
  surface.

Claude must inspect and extend this baseline. It must not recreate, rename, or
replace these components merely to impose a new structure.

### 6.4 Work units

#### P5-WU1 — Production orchestration inventory and contract freeze

- Trace one real request from Product Operations through Execution Control to
  `executeAdmittedRequest`.
- Record every missing transition, implicit field, and duplicate decision.
- Freeze the minimum admitted-request input and runtime-result output contracts.
- Confirm that `execution_id`, `build_ref`, client identity, binding reference,
  authorization evidence, and provenance remain separate concepts.
- Deliver architecture evidence before production edits if the current contract
  cannot represent the flow without changing authority.

Acceptance:

- no physical Runtime path crosses the public boundary;
- no implicit adapter inference;
- no execution without client identity and admission evidence;
- deterministic contract tests exist.

#### P5-WU2 — Execution Control to Runtime production wiring

- Implement the bounded orchestration path that consumes authoritative
  Product Operations projections.
- Produce an admitted execution request only after readiness and protected-action
  requirements are satisfied.
- Invoke Runtime only through its facade.
- Persist or append execution evidence through the existing authorized record
  families; do not invent a second Work, Review, QA, or Governance model.
- Preserve correlation from request to execution, build, adapter result, and
  evaluation evidence.

Acceptance:

- happy-path end-to-end integration test;
- missing-admission, stale-evidence, wrong-client, missing-binding, duplicate
  execution, and adapter-failure tests;
- Runtime does not authorize or select adapters;
- Product Operations does not construct Runtime physical paths.

#### P5-WU3 — Authorization decomposition prerequisite

The existing decision defers physical authorization extraction because FAST-1
mixes readiness derivation, synthetic human-decision evidence, and enforcement.
Claude must not simply move `fast1-gate.js` or `fast3-gate.js`.

Claude must first:

1. map the canonical `reviewModel.js` decision evidence needed by execution;
2. define a read-only authorization input projection;
3. prove that readiness remains Product Operations authority;
4. prove that Review/Governance records remain their current authority;
5. submit the bounded decomposition for human architecture approval.

Only after approval may Claude extract genuine execution-authorization behavior
into `src/execution-control/authorization/`.

Acceptance:

- no second human-decision model;
- no FAST-1 or FAST-3 wholesale move;
- no authorization persistence authority inside Execution Control;
- all protected actions fail closed without current evidence;
- agent self-approval remains impossible.

#### P5-WU4 — Idempotency, interruption, and recovery

- Define stable idempotency around `execution_id`.
- Detect retries and prevent duplicate external side effects.
- Reconcile interrupted transitions between result append, manifest update, and
  aggregate completion.
- Represent incomplete, failed, retryable, and terminal states explicitly.
- Preserve the original failure and provenance; never overwrite it silently.

Acceptance:

- crash-point tests at every persistent transition;
- repeat execution tests;
- no duplicate publication or provider call in the simulated side-effect test;
- deterministic reconciliation report.

#### P5-WU5 — Phase validation and handoff

Run:

```bash
git diff --check
npm test
```

Also run every targeted test introduced by the work units. Produce the Phase 5
-> Phase 6 handoff record. Do not declare the phase complete while any critical
path depends on a fixture-only executor without the limitation being explicitly
recorded.

### 6.5 Phase 5 non-goals

- building institutional memory;
- adding broad external connector catalogs;
- building an operator dashboard;
- autonomous planning;
- automatic publication;
- removing historical Runtime compatibility before its documented trigger.

## 7. Phase 7 — Tool and Connector Plane

### 7.1 Entry gate

Claude may start only after Codex completes Phase 6 and hands off stable:

- client-isolated context request and resolved-context contracts;
- governed memory lifecycle;
- provenance and freshness rules;
- context budget behavior;
- persistence and retrieval boundaries;
- regression evidence proving no cross-client leakage.

### 7.2 Required reading

1. Phase 6 -> Phase 7 handoff record
2. `docs/architecture/creatio-core-02-distribution-foundation.md`
3. `docs/architecture/creatio-core-03-resolution-composition-foundation.md`
4. `docs/architecture/creatio-core-05-context-memory.md`
5. `docs/architecture/agency-phase4-binding-status-001.md`
6. Phase 5 execution contracts and handoff

### 7.3 Connector architecture rules

Every connector must separate:

```text
capability request
  -> policy and authorization check
  -> explicit connector binding
  -> credential reference resolution
  -> provider adapter call
  -> normalized result
  -> provenance/evidence append
  -> optional governed memory candidate
```

No connector may:

- contain plaintext credentials;
- infer a provider from a vertical, service, artifact type, or filename;
- publish, spend, delete, or mutate external state without explicit authority;
- write directly into canonical memory;
- return provider output as automatically approved truth;
- silently fall back to another provider;
- mix client identities or credential references.

### 7.4 Work units

#### P7-WU1 — Connector contract and registry

- Define the minimum provider-neutral request, result, error, capability,
  binding, health, and provenance contracts.
- Extend existing registries when they already own the concept.
- Create a new registry only when the existing model cannot represent multiple
  concrete connectors without ambiguity.
- Define side-effect classes: read-only, reversible write, publication,
  spending, destructive, and privileged.

Acceptance:

- exact connector selection from an explicit binding;
- capability mismatch fails closed;
- side-effect class is inspectable before execution;
- no secret values are serializable through public contracts.

#### P7-WU2 — Credential-reference boundary

- Implement opaque credential references and runtime resolution boundaries.
- Redact secrets from errors, logs, snapshots, and test output.
- Bind credentials to client, connector, environment, and allowed capability.
- Reject cross-client or wrong-environment use.

Acceptance:

- secret-redaction tests;
- wrong-client and wrong-capability tests;
- no credential material in repository fixtures.

#### P7-WU3 — Provider/model execution adapter

- Replace fixture-only agent/grader execution paths with a bounded production
  adapter while retaining deterministic injected executors for tests.
- Record model/provider identity, invocation correlation, timing, usage, and
  failure provenance without granting the provider business authority.
- Make retries explicit and idempotent where supported.

Acceptance:

- contract tests use fakes, not network calls;
- an opt-in integration test is clearly separated;
- timeout, malformed response, refusal, rate limit, and partial result are
  normalized without hiding provider evidence.

#### P7-WU4 — Domain connectors

Implement connectors one at a time, in this priority:

1. measurement/analytics generalization from the Phase 4 binding;
2. competitive research/source acquisition;
3. asset storage and retrieval;
4. CMS/publication staging;
5. social, e-mail, CRM, and media platforms only when a concrete client need
   and explicit authority contract exist.

Each connector requires its own capability declaration, binding, test double,
failure taxonomy, provenance mapping, permission matrix, and human checkpoint
for protected side effects.

#### P7-WU5 — Install, update, disable, and rollback lifecycle

- Validate compatibility and dependencies before activation.
- Make install/update state inspectable.
- Support disablement without deleting historical evidence.
- Provide rollback for connector code/configuration while preserving execution
  records.
- Never auto-migrate authority or credential scope.

#### P7-WU6 — Phase validation and handoff

- Run targeted connector, security, client-isolation, and failure tests.
- Run `git diff --check` and `npm test`.
- Produce a connector inventory with maturity labels:
  `declared`, `structurally-ready`, `bound`, `validated`, or `production-approved`.
- Produce the Phase 7 -> Phase 8 handoff record.

### 7.5 Phase 7 non-goals

- a dashboard or operational UI;
- autonomous selection of tools without explicit bindings;
- unapproved live publication or spending;
- automatic memory promotion;
- claiming connector certification from mocked tests alone.

## 8. Phase 9 — Governed Autonomy

### 8.1 Entry gate

Claude may start only after Codex completes Phase 8 and hands off:

- a working intake and job-control surface;
- operator-visible workflow and evidence state;
- human approval queue;
- recovery and retry controls;
- cost/usage observability;
- immutable audit correlation across Work, execution, deliverable, review, QA,
  and external side effects.

### 8.2 Autonomy maturity ladder

Claude must implement autonomy incrementally:

| Level | Behavior | Permission |
| --- | --- | --- |
| A0 | Observe and report | Read-only |
| A1 | Recommend next actions | Human chooses |
| A2 | Draft plans and team compositions | Human approves plan |
| A3 | Execute bounded reversible steps | Pre-authorized envelope |
| A4 | Optimize within approved limits | Continuous monitoring and stop conditions |
| A5 | Protected external action | Always requires explicit human authorization |

No phase work may collapse these levels into a single `autonomous: true`
setting.

### 8.3 Work units

#### P9-WU1 — Autonomy policy and execution envelope

- Define allowed capabilities, client, project, time window, cost ceiling,
  external systems, side-effect classes, approval requirements, and stop
  conditions.
- Bind the envelope to immutable human authorization evidence.
- Reject stale, expanded, ambiguous, or self-issued envelopes.

#### P9-WU2 — Brief decomposition and planning

- Convert an approved brief into a proposed dependency graph of bounded work.
- Preserve assumptions, uncertainties, evidence needs, human checkpoints, and
  acceptance criteria.
- Require human approval before the plan becomes executable authority.
- A plan is a proposal, not canonical strategy.

#### P9-WU3 — Dynamic team composition

- Select only registered and sufficiently mature capabilities, roles, agents,
  skills, and connectors.
- Record why each participant was selected.
- Preserve creator/critic independence.
- Reject unavailable, uncalibrated, conflicting, or unauthorized composition.

#### P9-WU4 — Governed execution loop

- Execute only ready nodes inside the approved envelope.
- Route outputs to independent review/evaluation.
- Pause on disagreement, uncertainty, boundary expansion, budget pressure,
  missing evidence, connector degradation, or protected side effects.
- Never convert a recommendation, learning artifact, or grader output directly
  into strategy, publication, or canonical memory.

#### P9-WU5 — Performance optimization proposals

- Consume approved measurements and performance-learning outputs.
- Generate bounded hypotheses and proposed next-cycle changes.
- Include predicted impact, evidence, confidence, risk, cost, and rollback.
- Require human approval before changing strategy, allocation, or publication.

#### P9-WU6 — Simulation, adversarial validation, and handoff

Validate autonomy first with simulated connectors and negative controls:

- attempted self-approval;
- stale approval;
- budget overrun;
- cross-client context request;
- prompt/tool injection;
- unavailable connector;
- provider fallback attempt;
- disagreement between creator and critic;
- instruction to publish or spend without authority;
- interrupted execution and safe resume.

Run targeted tests, `git diff --check`, and `npm test`. Produce the Phase 9 ->
Phase 10 handoff record. Phase 9 completion means bounded autonomy is ready for
independent production validation; it does not mean unrestricted autonomy.

### 8.4 Permanent human gates

The following remain human-controlled even after Phase 9:

- canonical brand or business strategy;
- final creative direction when risk or materiality requires it;
- external publication;
- spending and media allocation;
- legal, privacy, reputational, and contractual decisions;
- destructive external actions;
- credential-scope expansion;
- promotion into canonical institutional memory;
- calibration and maturity promotion;
- expansion of an autonomy envelope.

## 9. Testing and evidence policy

For every Claude work unit:

1. establish the pre-edit baseline;
2. add failing tests that express the intended boundary or behavior;
3. make the smallest coherent implementation;
4. run targeted tests;
5. run adjacent subsystem regression tests;
6. run `git diff --check`;
7. inspect the diff for unrelated changes and secret leakage;
8. record commands and results in the handoff or work-unit evidence;
9. run the full suite before phase completion.

Mocked or synthetic evidence may prove contract behavior. It may not prove a
live connector, real-world quality, security certification, or production
readiness.

## 10. Change and conflict protocol

If Claude discovers that a Codex-owned phase must change:

1. do not edit the owning subsystem as an incidental fix;
2. write a bounded change request under `docs/architecture/change-requests/`;
3. identify the failing invariant, exact files, proposed contract change,
   migration impact, and tests;
4. return the request to Codex and the human owner;
5. wait for an accepted handoff amendment before implementation.

If Codex discovers a required change in a Claude-owned phase, the same rule
applies in reverse.

When both agents need the same contract, the earlier owning phase controls the
contract. The later phase consumes it or requests a versioned amendment; it
does not silently reinterpret it.

## 11. Definition of done for Claude-owned phases

A Claude-owned phase is complete only when all of the following are true:

- scoped work units are complete;
- authority boundaries remain proven;
- no undocumented compatibility path was introduced;
- no secrets or client data leaked into source-controlled artifacts;
- targeted and full regression suites pass;
- failure, retry, and recovery paths are tested;
- maturity claims match the evidence actually collected;
- limitations and deferred items are explicit;
- a handoff record exists and references the exact source commit;
- Codex performs an independent read-only review;
- the human owner explicitly accepts the handoff.

Claude Code must finish each phase with a concise report containing:

```text
PHASE:
STATUS:
SOURCE COMMIT:
WORK UNITS COMPLETED:
FILES CHANGED:
CONTRACTS CHANGED:
TESTS RUN:
RESULTS:
AUTHORITY INVARIANTS:
OPEN LIMITATIONS:
DEFERRED ITEMS:
HUMAN DECISIONS REQUIRED:
NEXT OWNER:
```

## 12. Final instruction to Claude Code

Implement only the currently authorized Claude-owned phase. Begin from the
live repository state, not from an old architectural snapshot. Preserve the
work of Codex and the user. Do not solve a local implementation problem by
moving authority, weakening a gate, inventing evidence, or granting autonomy.
When a required architectural decision is unresolved, produce the smallest
decision package needed for human approval and stop at that boundary.

## Appendix A — Immediate kickoff from the current Phase 4 state

The repository is currently in Phase 4 with substantial tracked and untracked
work. Therefore, the two-AI process must start with a stable review checkpoint,
not by creating a new worktree from an older `HEAD` and assuming it contains
the live Phase 4 implementation.

### A.1 Current activation sequence

1. Codex freezes a Phase 4 review checkpoint: no edits while Claude inspects.
2. Codex records `git status --short`, the current commit SHA, changed files,
   targeted test results, and the remaining Phase 4 blockers.
3. Claude opens the same live repository in read-only review mode for this
   checkpoint, or receives a checkpoint commit/worktree after the human owner
   authorizes that commit.
4. Claude audits the Phase 4 evidence and simultaneously prepares the Phase 5
   gap map, dependency graph, threat model, and test plan.
5. Claude writes findings only to a dedicated review report unless explicitly
   authorized to add isolated adversarial tests.
6. Codex resumes Phase 4 edits, resolves `REVISE`/`BLOCK` findings, and publishes
   the next checkpoint.
7. After Phase 4 acceptance, create Claude's dedicated Phase 5 worktree from
   the accepted source commit.
8. Claude becomes Lead Implementer for Phase 5; Codex becomes Shadow Reviewer
   and prepares Phase 6.

Claude must never edit a moving live worktree while Codex is writing to it.
Read-only review of the shared tree happens only during an explicit freeze.
Continuous simultaneous work requires separate worktrees based on committed
checkpoints.

### A.2 Claude's first assignment now

Claude's first assignment is **not yet Phase 5 production implementation**. It
is:

```text
Assignment: PHASE-4-SHADOW-REVIEW-AND-PHASE-5-PREFLIGHT-001

1. Read the live Phase 4 implementation and its architecture/evidence records.
2. Independently verify the stated benchmark counts, human verdicts,
   calibration blockers, promotion state, bindings, and operator status.
3. Identify false-pass, false-block, stale-evidence, cross-client,
   idempotency, interruption, and authority-boundary risks.
4. Run read-only inspection and existing tests. Do not modify production code,
   registries, calibration records, Golden Tasks, or promotion state.
5. Produce a review report with PASS, REVISE, or BLOCK for:
   evidence integrity; grader discrimination; promotion safety; binding safety;
   regression quality; and readiness for Phase 5.
6. Prepare a Phase 5 gap map against the current certified Runtime and
   Execution Control baseline. Do not propose rebuilding components that
   already exist.
7. List the exact Phase 5 work units, expected files, tests, dependencies,
   unresolved decisions, and human approvals required.
8. Stop after delivering the review and preflight. Do not begin Phase 5 until
   the Phase 4 handoff is explicitly accepted.
```

Recommended output file:

```text
docs/architecture/reviews/claude-phase4-shadow-review-phase5-preflight-001.md
```

### A.3 Integration coordinator

Codex acts as integration coordinator by default:

- maintains the canonical implementation sequence;
- compares the Claude branch against the accepted handoff commit;
- performs the independent review of Claude-owned phases;
- runs the final regression suite in the integration worktree;
- reports conflicts and unresolved authority changes to the human owner;
- does not silently rewrite Claude's implementation during review.

Claude remains responsible for correcting findings in Claude-owned phases.
Codex remains responsible for correcting findings in Codex-owned phases. The
human owner is the final authority for phase acceptance and disputed boundary
changes.
