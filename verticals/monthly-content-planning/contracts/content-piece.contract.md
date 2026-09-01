---
id: content-piece.contract
version: "0.1.0-experimental"
description: >
  Contrato universal para peças de conteúdo/comunicação no Creatio Core.
  Não generaliza para design, branding ou documentos internos.
  Aplicável a qualquer blueprint de conteúdo (monthly-content-planning,
  campaign-launch, content-batch-execution, etc.).
domain: content-communication
scope:
  applies_to_blueprint_types: [recurring, campaign, batch, standalone]
  requires_scope_type: true
  requires_channel_id: true
  requires_format_id: true
  requires_theme_id: true
  requires_pillar_id: true
  requires_objective_id: true
  requires_creative_brief_ref: true
  requires_assets_manifest: true

state_machine:
  initial: draft
  transitions:
    - from: null; to: draft; trigger: multichannel-producer.step-production
      version_behavior: "start at 1"
      supersedes: null
    - from: draft; to: proposed; trigger: quality-reviewer.step-review
      condition: "no blocking standard failure"
      version_behavior: "preserve current version"
    - from: proposed; to: approved; trigger: delivery-approval.checkpoint
      condition: "atomic with package (creative-brief.md + review.md + all proposed pieces)"
      version_behavior: "preserve current version"
      supersedes_behavior: "archive previous approved version; new piece supersedes previous"
    - from: approved; to: archived; trigger: pipeline-reexecution.same-period
      version_behavior: "previous version preserved in archive path"
  atomic_checkpoint_final: true
  checkpoint_requires_proposed: true

identity:
  id_pattern: "piece::{scope_type}::{scope_id-slug}::{channel_id}::{sequence:NN}::{slug:kebab-case}"
  scope_type_enum: [period, campaign, batch, standalone, episode]
  scope_id: "logical reference to scope (example: period::2026-09 for monthly-content-planning)"
  instance_ref: "instance::{blueprint_id}::{scope_type}::{scope_id}"
  build_ref: "build::sha256:{canonical_sha256_of_manifest_without_own_build_ref}"
  supersedes_format: "{logical_piece_ref}@v{version_number}"

references:
  theme_id: "logical theme reference; resolves via instance.{scope_type}.{scope_id}.themes.md"
  pillar_id: "logical pillar reference; resolves via strategy/content-pillars.md"
  objective_id: "logical objective reference; resolves via strategy/objectives.md"
  creative_brief_ref: "logical brief reference; resolves via instance.{scope_type}.{scope_id}.creative-brief.md"
  channel_id: "logical channel reference; resolves via verticals/monthly-content-planning/registries/channels.yaml"
  format_id: "logical format reference; resolves via verticals/monthly-content-planning/registries/formats.yaml + adapter mappings"

assets:
  logical_asset_id_pattern: "asset::{scope_type}::{scope_id-slug}::{channel_id}::{sequence:NN}::{slug}::{NN}"
  manifest_path_relative_to_scope: "assets.manifest.yaml"
  manifest_path_absolute: "projects/{scope-resolved}/assets.manifest.yaml"
  resolution_rule: "logical asset_ref -> manifest entry -> file_path from manifest; manifest updated atomically with file creation"
  media_type_enum: [image, video, audio, document]
  gap_registered: "atomic update between asset manifest, file system, and piece frontmatter is not guaranteed by a transaction mechanism"

frontmatter_schema:
  required_fields:
    - id
    - state
    - version
    - created_at
    - generated_by
    - instance_ref
    - build_ref
    - theme_id
    - pillar_id
    - objective_id
    - creative_brief_ref
    - channel_id
    - format_id
    - source
    - scope_type
    - scope_id
  optional_fields:
    - approved_at
    - approved_by
    - supersedes
    - pillar_label
    - objective_label
    - assets
    - assets_manifest_ref
    - proposed_at
    - qa_verdict
    - rework_reason
    - blocking_findings
    - delivery_approval_ref

content_structure:
  body_sections: ["## Formato", "## Conteúdo", "## Racional"]
  body_variation: "## Conteúdo structure is format_id-dependent; resolved by adapter mapping to best-practice section"
  racional_mandatory_citations: ["theme_id", "pillar_id", "objective_id", "creative_brief_ref", "channel_id", "format_id"]

registries_required:
  - channels.yaml
  - formats.yaml

adapters_required:
  - adapters/opensquad/channels.mapping.yaml
  - adapters/opensquad/formats.mapping.yaml
  adapter_target: opensquad
  adapter_tested_with: "0.1.15"

limitations:
  - "Does not cover design/assets without narrative content"
  - "Does not cover internal documents (reports, briefings, meeting notes)"
  - "Does not cover brand/strategic artifacts (positioning, audience definitions)"
---

# Contract — content-piece.contract.md
# Version: 0.1.0-experimental
# Domain: content-communication (not generalizable to design, branding, or internal docs)
# Source of truth for contracts: this file (not derived from blueprints or standards).
# Blueprints apply this contract via the `contracts` field in `blueprint.yaml`.
