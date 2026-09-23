# Agency Service Workflow Contract V1

## Purpose

Define the explicit execution surface for an Agency Service without creating a
second authority for capabilities, roles, stages, evaluation, or human
decisions. A workflow is a composition reference: it names the service,
resolves its canonical stage sequence, and declares the gates required before
delivery.

## Workflow record

Each workflow record must declare:

- a stable `workflow_id` and version;
- the `service_id` it executes;
- the canonical service-composition reference;
- the exact ordered `stage_refs` from that composition;
- the evaluation profile reference when the service is operational;
- the human checkpoint references;
- explicit creator/assurance separation and delivery gating policy.

The workflow must not copy stage definitions, capability definitions, role
mandates, evaluation dimensions, or human-decision questions. Those remain
authoritative in their own registries.

## Execution rules

1. A workflow and its composition must have the same service status.
2. `stage_refs` must match the composition's ordered delivery stages exactly.
3. Every operational workflow must resolve exactly one evaluation profile.
4. Candidate workflows may omit an evaluation profile, but cannot claim
   operational execution.
5. Creator and assurance role sets must remain disjoint.
6. Human checkpoints are gates; evaluation or agent output cannot satisfy them
   automatically.
7. External delivery requires the service's publication checkpoint when one is
   declared.

The registry is provider-neutral, client-agnostic, and vertical-agnostic.
