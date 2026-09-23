---
id: studio-resource.contract.md
version: "0.1.0-core-06"
scope: studio-intelligence-layer
layer_order_reference:
  creatio-os: 1
  studio-intelligence: 2
  vertical: 3
  client-workspace: 4
  project: 5
  task: 6
purpose: |
  Defines the contract for all Studio Intelligence resources so agents
  can inspect which methodology, skill, standard, workflow, or knowledge
  item was consumed without copying content into agent definitions.
boundaries:
  - resource_reference_type must equal "explicit_reference"
  - reference contains resource_id + version_ref + provenance_tuple
  - resolution resolves through registry/studio-resource-registry.yaml
  - no embedded methodology inside agent definitions
  - no provider/framework identity in resource identity
  - no client-specific or vertical-specific identity
required_fields_for_reference:
  - resource_id  # stable identity (e.g. method-strategic-reasoning)
  - version_ref   # version/provenance (e.g. 0.1.0-core-06)
  - provenance_tuple  # {source, layer, derived_from}
  - layer  # must equal "studio-intelligence"
  - resolution_target  # registry reference (not direct file path only)
version_semantics: |
  Every materialized Studio resource has a version string in format
  "{major}.{minor}.{patch}-{core-id}" sufficient for deterministic
  resolution and provenance tracking.
immutability_rule: |
  Central Studio sources are immutable. Client-local specialization is
  explicit (recorded in override manifest) and never mutates source.
provider_neutrality_rule: |
  No AI provider/model/framework identity becomes part of Studio
  resource identity. Resolution is provider-agnostic.
reference_contract:
  see: contracts/studio-reference.contract.md
