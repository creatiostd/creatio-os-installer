---
id: performance-insights
version: "0.1.0-experimental"
artifact_family: analytics-insight
output_skill: platform-performance-report
# This is an analytics-insight template — NOT a PO4 deliverable. It is the
# compact, strategy-facing condensation of one performance report, written
# by the performance-analyst and read by the content-strategist in the next
# period (content-strategy-formulation, step 2). It carries signals and
# suggestions only; the numbers live in the report.
---

# Performance Insights — template

Este é um template. Um arquivo de insights preenchido vive na área
`analytics/` da instância (o path concreto é definido pelo Vertical que
consome a Skill) e tem o frontmatter abaixo, seguido do corpo.

## Frontmatter da instância

```yaml
---
id: performance-insights
state: draft
version: 1
period: "{period}"
window: { start: "{ISO8601}", end: "{ISO8601}" }
derived_from_report: <performance-report deliverable id>
coverage:
  channels_measured: []
  channels_blocked: []        # [{ channel, code }]
  attributed_posts: 0
  unattributed_posts: 0
generated_by: "agent:performance-analyst"
approved_at: null
approved_by: null
source: "studio:skills/performance-analysis"
supersedes: null
---
```

## Corpo

```markdown
# Insights de performance — {period}

## Sinais por pilar

### <pillar_id>
- Observação: <o que o relatório mostra> (relatório §5)
- Hipótese: <explicação possível, rotulada como hipótese>
- Confiança: <alta | média | baixa> — <razão, conforme a regra de confiança do Method>
- Sugestão: <manter | reforçar | testar variação | revisar>

## Sinais por canal/formato

### <canal>/<formato>
- Observação: <o que o relatório mostra> (relatório §4)
- Hipótese: <explicação possível, rotulada como hipótese>
- Confiança: <alta | média | baixa> — <razão, conforme a regra de confiança do Method>
- Sugestão: <manter | reforçar | testar variação | revisar>

## O que não dá para concluir
- <o que os dados deste período não sustentam: canais bloqueados, janelas parciais, posts não atribuídos, ausência de comparação>
```

## Regras

- **Sem tabelas brutas.** Os números vivem no relatório; cada
  observação aponta a seção do relatório de onde vem.
- **Sem ledger, sem sinais por pilar.** A seção "Sinais por pilar"
  contém apenas: "Sem ledger de publicações neste período — sinais por
  pilar omitidos."
- **Confiança mecânica.** A confiança segue a regra da seção 3 de
  `studio/methods/platform-metrics-analysis.md`, nunca julgamento livre.
- **O analista sugere; o `content-strategist` decide.** Um sinal
  `revisar` nunca cria nem remove pilar — vira um item de revisão
  estratégica no ciclo seguinte.
- **Promoção conjunta.** Este arquivo só pode ser promovido a
  `approved` no mesmo checkpoint humano (`kind: content-approval`) que
  aprova o relatório referenciado em `derived_from_report`.
