---
id: human-checkpoint-always
version: "0.1.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer]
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

## Exemplo de falha (abstrato)

Um workflow concede uma tool de publicação em um step logo após um checkpoint de
aprovação de conteúdo (`kind: content-approval`) — mas nunca houve um checkpoint de
`kind: publication-approval` especificamente. Isso viola a regra mesmo havendo *algum*
checkpoint anterior.
