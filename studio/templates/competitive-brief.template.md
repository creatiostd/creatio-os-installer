---
id: competitive-brief
version: "0.1.0-experimental"
artifact_family: deliverable
deliverable_type: competitive-brief
output_skill: competitive-brief
# Deliverable Template — skeleton the competitive-researcher fills from
# an approved competitive-corpus. Observations and interpretations only;
# never recommendations. A populated brief is a Deliverable record (PO4);
# storage location is owned by the consuming Vertical.
---

# Competitive Brief — template

Este é um template. Toda afirmação sobre concorrente cita `source_id` do
corpus referenciado e carrega um nível de incerteza (`OBSERVED`,
`SUGGESTS`, `INDICATES`, `CANNOT_BE_DETERMINED_FROM_CORPUS`), conforme
`studio/methods/competitive-evidence-discipline.md`. O brief nasce em
`draft` e só é promovido a `approved` por decisão humana no checkpoint 2.

## Frontmatter do brief

```yaml
deliverable_type: competitive-brief
state: draft
corpus_ref: "<id/versão do competitive-corpus aprovado>"
reference_date: "<ISO8601>"
competitors: ["<nome>"]
approved_at: null
approved_by: null
source: "studio:skills/competitive-analysis"
```

## 1. Resumo executivo

<Três a cinco observações principais, cada uma com nível e `source_id`.
Nenhuma recomendação.>

## 2. Escopo, concorrentes e corpus

<Concorrentes, data de referência, superfícies cobertas, número de
fontes por origem e as fontes não capturadas do corpus.>

## 3. Perfil por concorrente

<Por concorrente: oferta, público declarado, proposta de valor, tom,
superfícies ativas — cada item com `source_id` e nível.>

## 4. Posicionamento comparado

<Proposta de valor, diferenciação e narrativa lado a lado. Um mapa de
posicionamento só usa eixos derivados do corpus, e cada posição cita
fontes.>

## 5. Lacunas de conteúdo

<Matriz tema × concorrente e matriz formato × concorrente. Cada célula
não vazia cita `source_id`. Lacunas numeradas (`gap-1`, `gap-2`, …),
descritas como observação, nunca como prescrição.>

## 6. Tensões

<Contradições entre itens `client-supplied` e `public`, com os
`source_id` de cada lado. Nenhum lado é escolhido.>

## 7. Incertezas

<Perguntas marcadas `CANNOT_BE_DETERMINED_FROM_CORPUS` e o efeito das
fontes não capturadas sobre as conclusões.>

## 8. Próximas perguntas

<Que captura adicional mudaria as conclusões.>
