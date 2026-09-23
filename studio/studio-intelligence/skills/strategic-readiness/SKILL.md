---
id: strategic-readiness.md
version: "0.1.0-core-06"
kind: skill
layer: studio-intelligence
scope: strategic-readiness-evaluation
provenance: studio/studio-intelligence/skills/strategic-readiness/
client_agnostic: true
vertical_agnostic: true
provider_neutral: true
description: |
  Shared Studio skill: evaluate strategic readiness by inspecting
  evidence, context alignment, and quality-criteria satisfaction.
  References methodology strategic-reasoning; never embeds it.
invoked_from:
  - content-strategist  (via explicit_reference, not embedded)
  - quality-reviewer
required_standards:
  - standard-evidence-before-assertion
  - standard-context-grounded
resolution_reference:
  resource_id: skill-strategic-readiness
  version_ref: "0.1.0-core-06"
