---
id: brand-strategy-proposal.contract
version: "0.2.0-experimental"
description: >
  Contrato para a proposta de estratégia de marca (brand-strategy-proposal)
  produzida pelo skill `brand-strategy-formulation`. Não generaliza para
  peças de conteúdo recorrente (ver content-piece.contract.md, cujo campo
  `limitations` já disclama artefatos de marca/estratégia). Aplicável
  apenas ao blueprint `branding` (type: engagement).
domain: brand-strategy
scope:
  applies_to_blueprint_types: [engagement]
  requires_engagement: true
  requires_context_refs: false        # aprovados quando existirem; ausência é gap declarado
  requires_brand_audit_report_ref: false  # opcional, nunca obrigatório

state_machine:
  initial: draft
  transitions:
    - from: null; to: draft; trigger: brand-strategist.create
      version_behavior: "start at 1"
      supersedes: null
    - from: draft; to: proposed; trigger: po5-review-qa.gate
      condition: "PO5 Review outcome ACCEPT and PO5 QA aggregate PASS or PASS_WITH_WARNINGS"
      version_behavior: "preserve current version"
    - from: proposed; to: draft; trigger: po5-review-qa.revise-or-reject
      condition: "PO5 Review outcome REVISE/REJECT, or PO5 QA aggregate FAIL"
      version_behavior: "preserve current version"
    - from: proposed; to: approved; trigger: strategy-approval.promote
      condition: "atomic package_promotion (single-member package)"
      version_behavior: "preserve current version"
      supersedes_behavior: "archive previous approved proposal for this engagement; new proposal supersedes previous"
    - from: approved; to: archived; trigger: pipeline-reexecution.same-engagement
      version_behavior: "previous version preserved in archive path"
  atomic_checkpoint_final: true
  checkpoint_requires_proposed: true

identity:
  id_pattern: "brand-strategy-proposal::{engagement}::{run_id}"
  scope_type_enum: [engagement]
  scope_id: "logical reference to engagement (example: engagement::acme-rebrand-2026)"
  instance_ref: "instance::branding::engagement::{engagement}"
  supersedes_format: "{logical_proposal_ref}@v{version_number}"

references:
  context_refs: "list of approved brand/*.md documents cited as evidence; entries only for documents that exist and are state: approved"
  brand_audit_report_ref: "optional logical reference to an approved brand-audit-report (DIRECT_CAPABILITIES, skill public-brand-audit); never required, never a precondition"
  review_ref: "logical reference to the PO5 Review record (reviewModel.js) bound to (deliverableId, content_identity, revision)"
  qa_ref: "logical reference to the PO5 QA record (qaModel.js) bound to the same (deliverableId, content_identity, revision)"

frontmatter_schema:
  required_fields:
    - id
    - state
    - version
    - created_at
    - generated_by
    - run_ref
    - engagement
    - source
  optional_fields:
    - context_refs
    - brand_audit_report_ref
    - proposed_at
    - review_ref
    - qa_ref
    - approved_at
    - approved_by
    - strategy_approval_ref
    - rework_reason
    - blocking_findings
    - supersedes
    - view

content_structure:
  body_sections:
    - "## Evidência e Referências de Contexto"
    - "## Suposições"
    - "## Gaps Declarados"
    - "## Diagnóstico Estratégico"
    - "## Prioridade de Audiência"
    - "## Diferenciação"
    - "## Proposta de Valor"
    - "## Proposta de Posicionamento"
    - "## Implicações de Mensagem"
    - "## Implicações de Voz"
    - "## Decisões Não Resolvidas"
  evidence_discipline: >
    Toda afirmação em "Diagnóstico Estratégico", "Prioridade de Audiência",
    "Diferenciação", "Proposta de Valor" e "Proposta de Posicionamento" cita
    sua origem: um documento de context_refs aprovado, o brand_audit_report_ref
    (quando presente, com o nível de incerteza que a auditoria já atribuiu),
    ou uma stone do client-input-register (in-NN). Opinions do cliente e premissas sem essa origem pertencem a
    "Suposições", nunca ao corpo do diagnóstico.
  mandatory_citations: ["context_refs (quando existentes)", "brand_audit_report_ref (quando presente)", "stone do client-input-register (in-NN)"]

# Sem registries_required / adapters_required: este Vertical não declara
# registries nem adapters (ver manifest.creatio-vertical.json: adapters: []).

limitations:
  - "Does not cover recurring content pieces, creative briefs, or channel-specific adaptations (see content-piece.contract.md)"
  - "Does not cover a public-source brand audit — that deliverable belongs to the DIRECT_CAPABILITIES skill `public-brand-audit` / `brand-assessment` and has no Vertical-owned contract of its own"
  - "Does not itself mutate or supersede canonical Context (brand/*.md) — an approved proposal is only eligible for a separate, explicit Context-promotion governance act"
  - "Does not define registries or adapter mappings — this Vertical uses none"
---

# Contract — brand-strategy-proposal.contract.md
# Version: 0.2.0-experimental
# Domain: brand-strategy (not generalizable to recurring content-communication pieces)
# Source of truth for contracts: this file (not derived from blueprints or standards).
# The blueprint applies this contract via the `contracts` field in
# `verticals/branding/manifest.creatio-vertical.json` (`extension_surface.contracts`)
# and via the binding's `vertical_contract_ref`.
