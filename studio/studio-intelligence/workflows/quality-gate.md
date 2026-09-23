---
id: quality-gate.md
version: "0.1.0-core-06"
kind: workflow
layer: studio-intelligence
scope: quality-gate-process
provenance: studio/studio-intelligence/workflows/
client_agnostic: true
vertical_agnostic: true
provider_neutral: true
description: |
  Minimal workflow: before any deliverable is materialized,
  pass strategic reasoning (method-strategic-reasoning), check
  quality criteria (skill-quality-criteria), confirm evidence,
  confirm context-grounded, confirm human checkpoint, confirm
  output standard compliance. Failure at any step = stop; do
  not proceed to materialization.
references:
  - method-strategic-reasoning
  - method-creative-reasoning
  - skill-strategic-readiness
  - skill-quality-criteria
  - standard-evidence-before-assertion
  - standard-context-grounded
  - standard-human-checkpoint-always
resolution_reference:
  resource_id: workflow-quality-gate
  version_ref: "0.1.0-core-06"
