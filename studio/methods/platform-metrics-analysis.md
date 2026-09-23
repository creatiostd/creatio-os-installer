---
id: platform-metrics-analysis
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [platform-performance-report]
applies_to_agents: [performance-analyst]
status: methodology
# A Studio method is a methodology document — broader than a Skill.
# It is the discipline that justifies the steps of the Skill
# `platform-performance-report` (studio/skills/performance-analysis/SKILL.md)
# and the limits that Skill must respect. It is not a deliverable
# template (see studio/templates/performance-report.template.md and
# studio/templates/performance-insights.template.md) and not a procedure.
---

# Análise de Métricas de Plataforma — metodologia

## 1. Propósito

Definir a disciplina que um agente Studio obedece ao medir o desempenho
de conteúdo já publicado a partir de dados reais de plataforma (redes
sociais, e-mail, analytics de produto ou site) e ao condensar esses
dados em sinais para o próximo ciclo de estratégia de conteúdo.

Este documento é **metodologia**, não template nem procedimento. A
estrutura dos entregáveis está em
`studio/templates/performance-report.template.md` e
`studio/templates/performance-insights.template.md`. O framework
operacional que aplica este método é a Skill
`platform-performance-report`, em
`studio/skills/performance-analysis/SKILL.md` (o diretório é a
realização; a Capability é `performance-analysis`).

## 2. Regras de disciplina

1. **Integridade de janela.** Todo número cobre exatamente a janela
   que o relatório declara. A janela solicitada e a janela efetivamente
   retornada pela ferramenta são registradas por dataset. Se a
   retornada for mais estreita que a solicitada (ex.: limite de
   retenção da plataforma), o canal é `partial` e a janela real é
   declarada — nunca se apresenta um número de janela parcial como se
   cobrisse o período inteiro.
2. **Definições específicas de plataforma.** "Alcance", "impressões",
   "engajamento" e afins têm definições diferentes em cada plataforma.
   A definição de cada métrica é registrada junto do dataset. Nunca se
   compara, por exemplo, alcance no Meta com alcance no LinkedIn como
   se fossem a mesma grandeza; comparação entre canais usa somente
   métricas cujas definições foram registradas como comparáveis.
3. **Sem imputação.** Um valor que a plataforma não retornou é
   `not_available` e fica declarado como ausente. Nenhum valor é
   estimado, interpolado, extrapolado ou preenchido por média.
4. **Correlação não é causalidade.** O relatório pode afirmar que um
   formato ou pilar coocorreu com um resultado, nunca que o causou.
   Toda explicação é uma hipótese rotulada como tal.
5. **Atribuição somente via ledger.** Um post da plataforma só é
   atribuído a uma peça (e, por ela, a um tema e a um pilar) se houver
   uma entrada correspondente no ledger de publicações (seção 4).
   Nenhuma atribuição por data, semelhança de legenda ou qualquer
   outra heurística. Posts sem entrada no ledger são "não atribuídos".
6. **Proveniência em todo número.** Todo número carrega `tool_id` +
   `pulled_at` + janela. Um número sem proveniência é suposição, não
   medição (ver `studio/standards/evidence-before-assertion.md`).

## 3. Regra de confiança dos insights

Cada sinal do arquivo `performance-insights` declara uma confiança. A
confiança é derivada mecanicamente destas condições — nunca por
julgamento livre — para que o QA possa verificá-la:

| Confiança | Condição |
|---|---|
| alta | mesma direção em ≥2 períodos consecutivos, com cobertura `complete` nos canais envolvidos |
| média | 1 período, cobertura `complete`, ≥3 posts atribuídos sustentando o sinal |
| baixa | qualquer outro caso |

Um sinal de confiança `baixa` pode ser registrado, mas nunca é, sozinho,
evidência de uma decisão de estratégia: quem o consome precisa
acompanhá-lo de um documento de contexto aprovado.

## 4. Ledger de publicações

A ligação entre uma peça aprovada e o post que foi ao ar numa
plataforma é registrada num ledger `publications.yaml`, um por período.
O path concreto é definido pelo Vertical que consome a Skill. Hoje o
ledger é preenchido por um humano; no futuro, por uma ferramenta
`class: publish` após um checkpoint `kind: publication-approval`.

```yaml
- piece_ref: <path da peça relativo à raiz do período>@v<versão>
  channel: <id do canal>
  platform_post_ref: <id ou URL do post na plataforma>
  published_at: <ISO8601>
  recorded_by: <"human:<nome>" | "tool:<tool_id>">
```

Regras do ledger:

- **Append-only.** Entradas nunca são editadas nem removidas. Uma
  correção é uma nova entrada.
- **A peça aprovada não muda.** O vínculo peça ↔ post vive no ledger,
  nunca como campo acrescentado a uma peça já aprovada.
- **Ausência declarada.** Sem ledger no período, todo post é não
  atribuído e os sinais por pilar são omitidos, com declaração
  explícita no relatório e nos insights.

## 5. O que este método não cobre

- Vínculo concreto de ferramentas `class: measure` e credenciais —
  responsabilidade do Vertical/adapter.
- A decisão de estratégia: o método produz observações, hipóteses e
  sugestões; quem decide é o `content-strategist` no ciclo seguinte.
- Publicação de conteúdo e preenchimento do ledger.
