---
id: performance-report
version: "0.1.0-experimental"
artifact_family: deliverable
deliverable_type: performance-report
output_skill: platform-performance-report
# This is a Deliverable Template — a Studio-owned skeleton an agent fills
# when producing a performance report for one measurement window. It is
# methodology (the shape every report must take), not a report itself.
# A populated report is a Deliverable record (PO4); the storage location
# and write semantics are defined by `createDeliverable` in PO4
# (`deliverableModel.js`). The Studio template is concerned only with
# the *content* of the record.
---

# Performance Report — template

Este é um template. O deliverable do relatório embute o conteúdo
preenchido em `deliverable.content`. A forma abaixo é obrigatória em
todo relatório; os números e a redação são responsabilidade do agente,
conforme o Method `studio/methods/platform-metrics-analysis.md`.

---

## Frontmatter (deliverable.record fields, not body)

```yaml
deliverable:
  id: <content-addressed, sha256>
  workId: <workId, from Work>
  type: performance-report
  title: <"Relatório de performance — {period}">
  summary: <um parágrafo; período + janela + canais medidos>
  state: draft   # Closed Foundation W4 / PO4 lifecycle: draft -> proposed -> approved -> archived.
                   # (See platform-core/public/types/lifecycle.js — LIFECYCLE_STATES.)
                   # Promotion happens only at the human checkpoint
                   # (kind: content-approval), together with the insights
                   # file derived from this report.
  revision: 1
  createdAt: <ISO timestamp>
  updatedAt: <ISO timestamp>
  performance:
    period: <período medido>
    window:
      start: <ISO8601>
      end: <ISO8601>
    targetChannels: [<ids de canal>]
    ledgerRef: <path do publications.yaml do período, ou null>
    priorReportRef: <id do performance-report aprovado anterior, ou null>
    insightsRef: <id do performance-insights derivado deste relatório>
  authorship:
    skill: platform-performance-report
    method: platform-metrics-analysis
    agent: performance-analyst
    operator: <operador humano responsável pelo Work>
```

---

## 1. Resumo executivo

<3 a 5 frases: o que foi medido, a cobertura (quantos canais
`complete`, `partial` e bloqueados) e as observações principais. Todo
número citado aqui aparece, com proveniência, na seção 4 ou 5.>

## 2. Escopo e janela

- Período: <period>
- Janela solicitada: <start> – <end>
- Canais-alvo: <target_channels>
- Ledger de publicações: <ledgerRef, ou "ausente — todos os posts são não atribuídos (ver seção 6)">
- Relatório anterior de referência: <priorReportRef, ou "nenhum relatório anterior aprovado">

## 3. Cobertura

Seção obrigatória, mesmo quando todos os canais estão `complete`.

| Canal | Status | Janela efetiva | tool_id | pulled_at |
|---|---|---|---|---|
| <canal> | `complete` / `partial` / `blocked:<CÓDIGO>` | <start> – <end> | <tool_id> | <ISO8601> |

Códigos válidos para canal bloqueado: `METRICS_CAPABILITY_UNAVAILABLE`,
`METRICS_FETCH_FAILED` (com o motivo) e `METRICS_FETCH_NOT_ATTEMPTED`.
Um canal bloqueado tem janela efetiva, `tool_id` e `pulled_at` como
`—`. Um canal `partial` declara a janela efetiva, mais estreita que a
solicitada.

## 4. Resultados por canal

Uma tabela por canal medido, precedida da linha de proveniência:

> Fonte: `<tool_id>` · extraído em `<pulled_at>` · janela `<start>` – `<end>`

| Métrica | Definição na plataforma | Valor |
|---|---|---|
| <nome da métrica> | <definição registrada no dataset> | <valor, ou `not_available`> |

Comparação entre canais somente para métricas com definição registrada
como comparável (Method, regra 2).

## 5. Resultados por pilar/tema

Somente posts atribuídos via ledger. Sem ledger, esta seção contém
apenas: "Sem ledger de publicações neste período — resultados por
pilar/tema omitidos."

| Pilar | Tema | Posts atribuídos | Métrica | Valor | Fonte (`tool_id` · `pulled_at` · janela) |
|---|---|---|---|---|---|

## 6. Posts não atribuídos

Todo post retornado pela plataforma sem entrada correspondente no
ledger.

| Canal | platform_post_ref | Publicado em | Métrica principal | Valor | Fonte (`tool_id` · `pulled_at` · janela) |
|---|---|---|---|---|---|

## 7. Comparação com período anterior e com objetivos

- Contra o relatório anterior aprovado (`priorReportRef`): <variações,
  com proveniência dos dois lados> — ou "Nenhum relatório anterior
  aprovado; comparação temporal não disponível."
- Contra `strategy/objectives.md`: <para cada objetivo com métrica
  mensurável, o valor observado e sua fonte>.

## 8. Observações e hipóteses

Cada item é uma **observação** ancorada numa seção acima, seguida, se
houver, de uma **hipótese** rotulada como tal. Nunca uma afirmação
causal (Method, regra 4).

- Observação (§<n>): <o que os dados mostram>
  - Hipótese: <explicação possível, não verificada>

## 9. Limitações

<janelas parciais, canais bloqueados, métricas `not_available`,
ausência de ledger ou de relatório anterior, e qualquer outro limite
que impeça uma conclusão.>
