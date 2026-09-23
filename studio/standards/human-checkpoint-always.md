---
id: human-checkpoint-always
version: "0.3.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer, performance-analyst, competitive-researcher]
changelog:
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      Adiciona `competitive-researcher` a `enforced_by` (novo agente Studio
      dono das capabilities `competitive-source-capture` e
      `competitive-analysis`). Nenhuma regra ou critério de checagem muda.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
  - version: "0.2.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona `performance-analyst` a `enforced_by` (novo agente Studio
      dono da capability `performance-analysis`). Nenhuma regra ou
      critério de checagem muda.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
---

## Regra

Nenhum artefato passa de `draft`/`proposed` para `approved` sem uma aprovação humana
explícita em um checkpoint do workflow. Nenhuma ferramenta de publicação (`class:
publish`) pode ser usada sem que um checkpoint com `kind: publication-approval`
específico já tenha ocorrido antes daquele step — não basta qualquer checkpoint
anterior no pipeline.

## Critério de checagem

- Todo checkpoint do workflow aparece de fato na execução (nunca é pulado
  silenciosamente).
- Toda promoção de estado (`draft`→`approved`) tem um `approved_by` e `approved_at`
  preenchidos no frontmatter do artefato promovido.
- Todo grant de tool `class: publish` no workflow tem um checkpoint `kind:
  publication-approval` em posição anterior.

## Relacao com Human Visual Inspection

Human Visual Inspection (studio/standards/human-visual-inspection.md) e um checkpoint humano sobre material visual real — nao e aprovacao (Sec 7 — authorization SEPARATE · promotion DENIED — CURRENT P3 NOT pre-P3), nao e Creative Review (Sec 5 — authorization SEPARATE · promotion DENIED — authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — CURRENT P3 NOT pre-P3), nao e QA (Sec 6 — authorization SEPARATE · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE).

O checkpoint humano obrigatorio definido aqui (kind: content-approval / publication-approval) permanece o mecanismo de aprovacao humano para promocao de ciclo; nao e substituido pelo registro de inspeçao visual.

Referencias: W0 = D1 = D2; W3 = D3 = AUTHORIZE_WITH_SCOPE_REDUCTION — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3.

Um workflow concede uma tool de publicação em um step logo após um checkpoint de
aprovação de conteúdo (`kind: content-approval`) — mas nunca houve um checkpoint de
`kind: publication-approval` especificamente. Isso viola a regra mesmo havendo *algum*
checkpoint anterior.
