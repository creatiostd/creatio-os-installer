# Creatio Agency Operating Model V1

Status: **PHASE 3 CALIBRATED — PHASE 4 ADAPTIVE INTELLIGENCE ACTIVE**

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

The Phase 3 baseline of the V1 operating model contains:

- 9 capability families;
- 13 professional capabilities;
- 4 client-facing services;
- 15 professional roles;
- 5 role classes;
- 6 human-decision classes;
- 4 service compositions;
- mandatory Creator / Assurance separation.

System Evolution V1 adds 20 reusable capabilities and eight specialist roles,
bringing the source registries to 33 capabilities and 23 professional roles.
The four calibrated service compositions retain their existing scope. The added
specialists are instruction-ready with field calibration pending; registry
`realized` continues to mean a physical skill and evaluation dimensions, not
an empirical professional-performance claim. The source/instance inventory
provides a separate explicit maturity projection. See
`creatio-system-evolution-v1.md` and `creatio-system-evolution-operator-guide.md`.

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

### Campaign Development

Required realized capabilities:

- insight development;
- campaign concept development;
- creative direction;
- multichannel adaptation;
- quality review.

Required team:

- Chief Orchestrator;
- Engagement Lead;
- Insight Strategist;
- Campaign Concept Creator;
- Creative Director;
- Multichannel Producer;
- Strategic Critic;
- Creative Critic;
- Quality Reviewer.

Human checkpoints:

- direction;
- taste;
- risk;
- publication.

### Digital Experience

Required realized capabilities:

- brand strategy formulation;
- creative direction;
- digital experience design;
- quality review.

Required team:

- Chief Orchestrator;
- Engagement Lead;
- Brand Strategist;
- Creative Director;
- Digital Experience Designer;
- Quality Reviewer.

Human checkpoints:

- direction;
- taste;
- commitment;
- publication.

## 7. Phase 3 maturity boundary

All four services are now structurally `operational`: their required Skills,
Roles, Agent definitions, assurance separation, workflows, evaluation
dimensions, and human checkpoints exist.

This status does not imply equal proof. Brand Strategy and Recurring Content
Operation are calibrated. Campaign Development and Digital Experience are also
`calibrated`, with benchmark suites `calibrated` and Golden Tasks promoted to
`calibration-approved` through separate governed applications. This is bounded
by the synthetic benchmark evidence and does not certify professional quality
or any real-client outcome.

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

## 9. Meaning of `operational`

`operational` means a service can be structurally composed from realized
capabilities, Agent-backed roles, independent assurance, evaluation dimensions,
and explicit human checkpoints. It does not certify professional quality.

Quality proof is tracked separately through Golden Task maturity, repeated
benchmark evidence, human verdicts, calibration records, and effective profile
status. A calibrated service still requires human direction, taste, risk,
commitment, and publication decisions.

## 10. Phase 2 closure

Phase 2 delivered the evaluation control plane: immutable run identity,
isolated graders, deterministic aggregation, human-review intake, repeated
benchmark campaigns, disagreement analysis, calibration records, governed
profile promotion, invalidation, and a read-only operator status surface.

Brand Strategy and Recurring Content Operation each completed three benchmark
runs with one human `PASS`, one `REVISE`, and one `BLOCK`. All observed
variations were adjudicated, no false pass or false block was recorded, both
calibrations were explicitly approved, both Golden Tasks reached
`calibration-approved`, and both profiles completed
`uncalibrated -> calibrating -> calibrated`.

The evidence and limitations are recorded in:

- `docs/architecture/agency-benchmark-human-review-001.md`;
- `docs/architecture/agency-calibration-approval-001.md`.

The workflow registry fixes the Phase 2 closure cohort as Brand Strategy and
Recurring Content Operation. Adding a new operational service cannot rewrite
that historical gate. The operator reports Phase 2 closed while tracking
uncalibrated expansion separately.

## 11. Phase 3 foundation

Phase 3 expands the agency through the same governed chain rather than by
adding generic prompts. Four capabilities are now newly realized as executable
Studio Skills:

- evidence research;
- insight development;
- campaign concept development;
- digital experience design.

The Engagement Lead, Insight Strategist, Campaign Concept Creator, Strategic
Critic, Creative Critic, and Digital Experience Designer now have physical
Agent definitions. Campaign Development and Digital Experience have complete
compositions, workflows, independent assurance, evaluation profiles, benchmark
suites, and one synthetic Golden Task each.

Their current maturity is intentionally bounded:

- workflow/composition: `operational`;
- evaluation profile: `calibrated`;
- benchmark suite: `calibrated`;
- Golden Task: `calibration-approved`;
- human review: `APPROVED` and separately promoted.

The Golden Task and benchmark human-review gates are complete. Both three-run
campaigns reached `ANALYZED` with a human distribution of one `PASS`, one
`REVISE`, and one `BLOCK`. Campaign Development produced 29 and Digital
Experience 27 adjudicated variations; no false pass, false block, or unresolved
critical false pass was observed. Both calibrations were explicitly approved
with zero validation blockers. Their governed promotion records now document
the full transition to calibrated status. No Phase 2 evidence is inherited as
proof for these new services.

## 12. Phase 4 adaptive intelligence

Phase 4 closes the operating loop between market evidence, delivery, measured
outcomes, and the next strategic cycle. It adds three exact executable
capabilities to the Agency Model:

- competitive source capture;
- competitive analysis;
- performance analysis.

The Competitive Researcher and Performance Analyst are now Agent-backed
professional roles available as optional specialists in the four calibrated
services. Their work is governed by two explicit loops:

- `competitive-intelligence-loop-v1`;
- `performance-learning-loop-v1`.

The loop definitions remain `structurally-ready`, not `calibrated`. In the
authorized pilot, competitive intelligence is effectively `bound`, while
performance learning remains `structurally-ready` until a real measurement
connector is available. Positive-path repeated benchmark runs and human
benchmark verdicts are complete. The controlled `PASS`, `REVISE`, and `BLOCK`
candidates are materialized, all eighteen non-human discrimination graders and
all six explicit human benchmark verdicts are complete, and both campaigns are
`ANALYZED`. Each confusion matrix matches `PASS`, `REVISE`, and `BLOCK` exactly,
with zero false passes and zero false blocks. Both new calibration drafts are
ready for approval, but their decisions and governed promotions remain separate
and pending. Learning artifacts cannot rewrite approved strategy, become
canonical context, or make the next-cycle decision automatically.

In the authorized pilot instance, competitive intelligence is `bound` through
a verified manual-capture fallback and local destinations. Performance
learning has a verified publication ledger and destination but remains
`unbound` until a real measurement connector is available. Binding records
store opaque references only and never store authentication material.

Each loop now has one synthetic Golden Task, a four-layer evaluation profile,
blocking gates, and a three-run benchmark suite. The workspace owner approved
all eight Golden Task review criteria for both loops. Their Golden Tasks and
evaluation profiles are `human-reviewed`, and both benchmark suites are
`review-ready`. The first three-run campaigns produced stable `PASS` evidence;
that evidence does not prove failure-mode discrimination. The contract now
requires fingerprinted `PASS`, `REVISE`, and `BLOCK` controls and derives the
confusion matrix from observed results. No adaptive calibration,
connector-quality claim, canonical promotion, or autonomous learning authority
has been granted.
