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

The next required increment is the executable grader boundary: a provider-
neutral request/response envelope, read-only artifact access, per-grader
execution isolation, timeout/failure evidence, and explicit human-review intake.
Human review of the cases must occur before any profile can enter `calibrating`.
