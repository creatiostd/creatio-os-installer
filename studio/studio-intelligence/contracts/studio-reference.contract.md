---
id: studio-reference.contract.md
version: "0.1.0-core-06"
scope: studio-intelligence-layer
purpose: |
  Defines how agents reference Studio Intelligence explicitly.
  Agents MUST NOT embed Studio content; they MUST reference.
boundary_check: |
  Any agent definition that contains method text, principle text,
  standard criteria text, or workflow steps copied from Studio is
  a contamination (Platform Core / duplicated intelligence).
required_reference_shape:
  - resource_id  # stable
  - version_ref  # version/provenance
  - provenance  # source layer and origin
resolution_path: |
  Agent declares needs -> registry/studio-resource-registry.yaml ->
  resolved resource file (method/skill/standard/workflow/research).
inspection_capability: |
  Agents and runtime must be able to inspect which Studio resource
  was consumed (from resolved reference, not reconstructed from
  embedded text).
