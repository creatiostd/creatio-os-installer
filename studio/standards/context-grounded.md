---
id: context-grounded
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

Todo artefato produzido deve ser rastreável ao contexto real do cliente atual —
`brand/`, `strategy/`, `design-system/` aprovados — e nunca a um template genérico que
serviria para qualquer marca. Um agente que não encontra contexto aprovado suficiente
para fundamentar uma decisão deve sinalizar a lacuna, nunca preencher com conteúdo
genérico ou inventado para completar o artefato.

## Critério de checagem

- Cada decisão relevante do artefato (pilar escolhido, ângulo criativo, peça produzida)
  cita explicitamente qual documento de contexto a fundamenta.
- Quando um documento de contexto esperado está vazio ou não aprovado, o artefato
  declara isso abertamente em vez de silenciar a lacuna.

## Exemplo de falha (abstrato)

Um artefato descreve um "tom de voz direto e provocador" sem citar `brand/voice.md`,
e esse arquivo está vazio no projeto — o artefato inventou um tom em vez de sinalizar
a ausência de definição.
