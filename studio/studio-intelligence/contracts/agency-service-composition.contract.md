# Agency Service Composition Contract V1

## Purpose

Define when a client-facing agency Service can be composed into an operational
team. This contract joins the Agency Capability and Agency Role registries
without moving their authority or creating a fixed universal workflow.

## Required composition fields

- `service_id`: reference to one Service in the capability registry;
- `leadership_roles`: accountable coordination roles;
- `creator_roles`: roles that may create strategy or artifacts;
- `assurance_roles`: independent roles that review or validate the work;
- `evaluation_dimensions`: non-empty professional evaluation dimensions;
- `human_checkpoints`: ordered human-decision references;
- `delivery_stages`: service-specific stage declarations;
- `status`: `candidate` or `operational`.

## Operational readiness

A composition is `operational` only when:

1. every required Service capability is `realized`;
2. every referenced Role is `agent-backed`;
3. every Role's required capabilities are `realized`;
4. at least one Creator and one Assurance role exist;
5. Creator and Assurance role sets are disjoint;
6. evaluation dimensions are declared;
7. every human checkpoint exists and remains human-authoritative;
8. delivery stages include intake, creation, assurance, human decision, and
   delivery without implying automatic progression.

If any condition is missing, status must be `candidate`. Candidate services
remain visible for roadmap composition but must not be routed as available
agency execution.

## Execution boundary

This contract describes composition readiness. It does not authorize Runtime
execution, select a provider, select an adapter, approve a human decision, or
create a fixed pipeline. The Chief Orchestrator may use an operational
composition as bounded planning input and may omit optional roles when the
Work does not require them.

## Evaluation boundary

Evaluation dimensions declare what must be judged. They do not define a
numeric quality threshold and do not make model-based judgment authoritative.
Detailed rubrics, golden tasks, graders, and acceptance thresholds belong to
the Agency Evaluation System introduced after this operating-model phase.

