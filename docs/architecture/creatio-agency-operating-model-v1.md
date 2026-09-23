# Creatio Agency Operating Model V1

Status: **PHASE 2 CLOSED — PHASE 3 SERVICE EXPANSION ACTIVE**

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
- 13 professional roles;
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
Operation are calibrated. Campaign Development and Digital Experience remain
`uncalibrated`, with drafted benchmark suites and Golden Tasks pending human
review. They may be exercised as governed architectures, but must not be
presented as benchmark-proven services until their own calibration cycles
finish.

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
status. A structurally operational service may therefore remain
`uncalibrated` without contradiction.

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
- evaluation profile: `uncalibrated`;
- benchmark suite: `drafted`;
- Golden Task: `drafted`;
- human review: `PENDING`.

The next gate is human review of both Golden Tasks. Only after approved,
fingerprint-bound promotion may the suites become `review-ready`, execute their
three-run campaigns, collect human verdicts, analyze disagreements, and enter
calibration. No Phase 2 evidence is inherited as proof for these new services.
