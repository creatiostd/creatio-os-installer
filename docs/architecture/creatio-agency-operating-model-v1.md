# Creatio Agency Operating Model V1

Status: **PHASE 1 CLOSED — STRUCTURALLY OPERATIONAL, NOT YET QUALITY-CERTIFIED**

## 1. Purpose

Define the minimum operating model required for Creatio OS to behave as an
agency rather than a collection of prompts, agents, or workflows.

The model answers four questions:

1. What professional capabilities does the agency claim?
2. Which services compose those capabilities into client outcomes?
3. Which professional roles are accountable for creation and assurance?
4. Which decisions remain exclusively human-authoritative?

## 2. Canonical chain

```text
Service
  -> required Capability
  -> Method discipline
  -> executable Skill
  -> accountable Role
  -> Agent execution identity
  -> independent Evaluation
  -> Human Decision
```

No link may be inferred from a provider, model, tool, or role title.

## 3. Canonical artifacts

- `studio/studio-intelligence/contracts/agency-capability.contract.md`
- `studio/studio-intelligence/registry/agency-capability-registry.yaml`
- `studio/studio-intelligence/contracts/agency-role.contract.md`
- `studio/studio-intelligence/registry/agency-role-registry.yaml`
- `studio/studio-intelligence/contracts/agency-service-composition.contract.md`
- `studio/studio-intelligence/registry/agency-service-composition.yaml`

## 4. Current model

The V1 operating model contains:

- 9 capability families;
- 12 professional capabilities;
- 4 client-facing services;
- 12 professional roles;
- 5 role classes;
- 6 human-decision classes;
- 4 service compositions;
- mandatory Creator / Assurance separation.

## 5. Maturity semantics

Capability maturity:

- `declared`: roadmap competence; not selectable as available execution;
- `realized`: backed by an existing executable Studio Skill and evaluation
  dimensions.

Role maturity:

- `declared`: required professional responsibility without an execution
  identity;
- `agent-backed`: backed by a physical Agent definition, but operational only
  when all required capabilities are realized.

Service composition maturity:

- `candidate`: visible target service with one or more missing prerequisites;
- `operational`: all required capabilities and roles exist, independent
  assurance exists, evaluation dimensions are declared, and human checkpoints
  are present.

## 6. Current operational services

### Brand Strategy

Required realized capabilities:

- brand assessment;
- brand strategy formulation;
- creative direction;
- quality review.

Required team:

- Chief Orchestrator;
- Brand Strategist;
- Creative Director;
- Quality Reviewer.

Human checkpoints:

- direction;
- commitment;
- taste;
- canonical promotion.

### Recurring Content Operation

Required realized capabilities:

- content strategy formulation;
- creative direction;
- multichannel adaptation;
- quality review.

Required team:

- Chief Orchestrator;
- Content Strategist;
- Creative Director;
- Multichannel Producer;
- Quality Reviewer.

Human checkpoints:

- direction;
- taste;
- publication.

## 7. Candidate services

Campaign Development remains a candidate because insight development,
campaign concept development, Engagement Lead, Insight Strategist, Campaign
Concept Creator, Strategic Critic, and Creative Critic are not all operational.

Digital Experience remains a candidate because digital experience design and
its accountable production role are not yet realized.

## 8. Human authority

The closed decision classes are:

- direction;
- commitment;
- taste;
- risk;
- canonical promotion;
- publication.

Roles and agents may prepare recommendations and evidence. They do not receive
authority to accept these decisions on behalf of a human. Each decision defines
minimum evidence and the downstream operation it blocks.

## 9. What Phase 1 does not prove

`operational` means the service can be structurally composed from existing
capabilities and roles. It does not prove that its output reaches the expected
professional standard.

Phase 1 does not yet provide:

- detailed rubrics;
- golden tasks;
- benchmark cases;
- grader contracts;
- acceptance thresholds;
- comparative quality evidence;
- measured improvement after critique;
- real-client outcome evidence.

Those belong to the Agency Evaluation System in Phase 2.

## 10. Phase decision

The Agency Operating Model V1 is closed as a structural composition baseline.

The next phase must build evaluation before adding further autonomy, Agents,
Skills, or operational Services.

## 11. Phase 2 entry state

Phase 2 has started with the Agency Evaluation Contract and evaluation profiles
for the two operational services. Both profiles are intentionally
`uncalibrated`: they define dimensions, evidence, independent graders, gates,
and human acceptance boundaries, but make no benchmark-backed quality claim.

The Golden Task Contract and the first synthetic cases now exist for Brand
Strategy and Recurring Content Operation. Their benchmark suites are `drafted`
and their cases are not yet human-reviewed.

The Evaluation Result and Calibration contracts, benchmark registry, and
result/calibration templates now define how repeated evidence must be captured.
Both benchmark suites require at least three runs per task and all four grader
types. They remain `drafted`, with no fabricated execution or calibration
record.

The first executable evaluation harness now loads Studio authorities, validates
result identity and content, enforces Creator / specialist-critic identity
separation, persists results append-only under an explicit instance root, and
starts structural dry runs without inventing professional evaluation or human
decisions.

Isolated grader orchestration and run lifecycle are now implemented: opening a
run snapshots exact grader assignments, submission is controlled per grader,
incomplete runs fail closed, completion is deterministic, and aggregation uses
the conservative verdict precedence defined by the Evaluation Run Contract.
Aggregation explicitly cannot grant human acceptance.

The executable grader boundary now provides an immutable provider-neutral
request envelope, explicit read-only artifact snapshots, protected run and
grader identity, per-grader timeouts, failure-as-`NOT_EVALUATED` evidence, and a
separate human-review intake requiring reviewer attestation. Automated
execution cannot enter the human-review path.

The end-to-end evaluation coordinator now preflights every pending executor,
executes and submits non-human assignments, resumes without repeating completed
work, pauses explicitly for human review, rejects attempts to bypass unfinished
automated assignments, and resumes to deterministic aggregation. Missing
executor bindings produce `NEEDS_EXECUTOR` without silent fallback or partial
grader execution.

Benchmark campaign orchestration now materializes the configured minimum run
set, performs campaign-wide executor preflight, tracks automated and human
coverage, compares aggregate, grader, dimension, and gate stability, and emits
a draft disagreement report. Variation is left
`PENDING_HUMAN_ADJUDICATION`; the system does not infer its cause. Campaign
analysis always keeps `calibrationEligible: false` at this stage.

The executable infrastructure of Phase 2 is now complete. The next milestone
is governed calibration evidence: human review of the Golden Tasks, explicit
classification/adjudication of disagreements, false-pass analysis, and an
approved calibration record. Until those human activities occur, both service
profiles remain `uncalibrated` and suites remain `drafted`.

Human-review packages and the durable Golden Task review mechanism are now
available for both cases. Requests bind the exact task fingerprint and the
closed eight-criterion review set. Decisions are append-only; stale,
incomplete, or internally inconsistent decisions fail closed. An `APPROVE`
decision creates only a promotion candidate and never edits Studio authority
automatically.

Phase 2 is therefore at its first explicit human-authority gate. Progression
requires a human verdict for each Golden Task review package before source
promotion or calibration evidence can proceed.

The Brand Strategy Golden Task has now received an explicit fingerprint-bound
human `APPROVE` decision with all eight criteria at `PASS`. The decision is
append-only and produces a promotion candidate; automatic source promotion was
not performed. The Recurring Content Golden Task remains pending human review,
so no suite or profile maturity changed.

The promotion candidate was subsequently applied through a separate promotion
record after fingerprint verification. Brand Strategy is now `human-reviewed`
and its benchmark suite is `review-ready`; its evaluation profile remains
`uncalibrated`. Recurring Content remains `drafted`, with a completed
non-authoritative preflight awaiting human verdict.

The read-only calibration preflight is now executable. It distinguishes a
blocked suite from one ready to draft a calibration record and one eligible for
promotion review, while preserving the human calibration decision as a
separate authority. No profile status is changed by the preflight.

The future Brand Strategy benchmark execution is recorded as
`AGENCY-EVAL-001 — PENDING_USER_SCHEDULE` in
`docs/architecture/creatio-agency-implementation-backlog.md`. It will run only
against an explicit client instance root, never against this Product Source
repository.

The Phase 2 control plane is now structurally complete. Durable calibration
drafts bind the exact campaign evidence fingerprint and require explicit human
analysis of failure-mode detection, false passes/blocks, disagreements,
stability, and limitations. Calibration decisions are append-only and cannot
promote a profile automatically.

Profile maturity is governed separately. The only normal transitions are
`uncalibrated -> calibrating -> calibrated`; material changes invalidate a
calibrated profile back to `calibrating`. Candidate, human decision, and
application are distinct append-only records. The effective maturity is scoped
to the client instance, while central Studio registries remain immutable.

The read-only Agency Status surface now joins workflow maturity, Golden Task
state, benchmark campaigns, calibration progress, profile promotions,
limitations, blockers, and pending human actions. It reports Phase 2 as
`PHASE_2_CALIBRATION_PENDING` until both operational services are explicitly
calibrated.

Accordingly, architecture steps 1–3 are complete. Step 4 remains the deferred
Brand Strategy benchmark (`AGENCY-EVAL-001`); step 5 remains the explicit human
review and promotion path for Recurring Content; step 6 remains blocked until
Phase 2 closure. No benchmark, human verdict, calibration approval, or
candidate-service promotion has been fabricated to advance the roadmap.
