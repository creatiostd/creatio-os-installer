---
# SKILL frontmatter — semantic distinctions preserved against PO3.
#
# `id` is the SKILL id (the procedural framework). A Skill is one
# realization of a Capability. The Capability is the named competence;
# the Skill is the procedure that performs it.
#
# `realizes_capability` names the Capability this Skill realizes.
# The Capability id must equal the directory name in which this
# SKILL.md lives (PO3 reads the directory name as the Capability id
# via `studio/MANIFEST.yaml` `capability_families.skills.files`).
#
# `applies_to_method` names the Method (Studio-level discipline)
# the Skill conforms to.
id: platform-performance-report
realizes_capability: performance-analysis
applies_to_method: platform-metrics-analysis
version: "0.1.0-experimental"
purpose: >
  Medir o desempenho do conteúdo publicado num período a partir de dados
  reais de plataforma, produzir o relatório de performance para o cliente
  e condensar sinais estratégicos para o próximo ciclo de estratégia de
  conteúdo. Não decide estratégia, não publica e não estima dado ausente.
  Cliente-agnóstico e vertical-agnóstico.
applies_to_agents: [performance-analyst]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: performance-report
deliverable_template: studio/templates/performance-report.template.md
input_kind: platform-metrics
source: "studio:skills/performance-analysis"   # realization directory; auth source is the Skill
tool_capabilities:
  - tool_id: supermetrics
    class: measure
    # Agregador multi-plataforma (redes sociais e mídia paga).
  - tool_id: amplitude
    class: measure
    # Analytics de produto/site — quando a CTA das peças leva a uma
    # superfície instrumentada.
  - tool_id: hubspot
    class: measure
    # Métricas de e-mail e de funil em CRM.
  - tool_id: klaviyo
    class: measure
    # Métricas de e-mail e de sequências.
  # Nenhuma ferramenta de publicação é declarada: o performance-analyst
  # nunca publica. Sem ferramenta de medição vinculada e autenticada para
  # um canal, aquele canal fica blocked:METRICS_CAPABILITY_UNAVAILABLE.
# Concrete Vertical binding (state-machine ref, write location, output path,
# connector credentials) is OWNED by the consuming Vertical — see W6
# bindings layer. Studio does not encode any specific Vertical's state
# machine, run, or path.
---

# Platform Performance Report — framework operacional da Skill

Este arquivo é a realização da Capability `performance-analysis` (ver
`realizes_capability` no frontmatter). A Capability é a competência
nomeada — medir o desempenho do conteúdo publicado e devolver sinais à
estratégia; esta Skill é o framework que a realiza a partir de dados
reais de plataforma. Uma realização futura (ex.: métricas enviadas
manualmente pelo cliente) pode ser outra Skill sob a mesma Capability,
sem renomear nada. PO3 lê o nome do diretório `performance-analysis`
como id da Capability; o id da Skill é o `id` do frontmatter.

A disciplina que justifica cada passo abaixo está no Method
`studio/methods/platform-metrics-analysis.md`.

## 1. Quando invocar

Ao fim da janela de medição de um período cujo conteúdo já foi
publicado, quando o Vertical consumidor abre o step de análise de
performance. A Skill não participa da produção: ela olha para o que já
foi ao ar.

## 2. Entradas

- Janela de medição (`start`/`end`, ISO8601) e `target_channels` do período.
- `themes.md` do período, aprovado.
- `strategy/content-pillars.md` e `strategy/objectives.md`, aprovados.
- Ledger de publicações do período (`publications.yaml`, formato na
  seção 4 do Method), se existir.
- O `performance-report` aprovado mais recente em `analytics/`, se existir.

## 3. Framework operacional

1. **Fixar escopo.** Registrar a janela de medição, os canais
   (`target_channels`), o `themes.md` aprovado do período,
   `strategy/content-pillars.md` e `strategy/objectives.md` aprovados e
   o ledger de publicações do período, se existir. Somente versões
   aprovadas são usadas; a ausência de uma delas é declarada em
   "Limitações" e a parte da análise que dependia dela é omitida —
   nunca substituída por versão não aprovada.
2. **Resolver a capability `measure` por canal.** Para cada canal,
   encontrar uma ferramenta `class: measure` vinculada e autenticada.
   Sem ferramenta: o canal fica `blocked:METRICS_CAPABILITY_UNAVAILABLE`.
3. **Extrair métricas.** Por dataset, registrar `tool_id`, `pulled_at`,
   janela solicitada, janela retornada e a definição de cada métrica na
   plataforma. Erro de invocação: `blocked:METRICS_FETCH_FAILED`, com o
   motivo. Ferramenta disponível mas não invocada:
   `blocked:METRICS_FETCH_NOT_ATTEMPTED`.
4. **Normalizar** por canal. O que a plataforma não retornou é
   `not_available` — nunca imputado, interpolado ou estimado. Janela
   retornada mais estreita que a solicitada (ex.: limite de retenção da
   plataforma): o canal fica `partial`, com a janela real declarada.
5. **Atribuir.** Somente posts presentes no ledger são atribuídos a
   pilar/tema (via a peça referenciada em `piece_ref`). Todos os outros
   posts são listados como "não atribuídos". Sem ledger: todo post é não
   atribuído e os sinais por pilar são omitidos, com declaração
   explícita.
6. **Comparar** com o `performance-report` aprovado mais recente em
   `analytics/` (se houver) e com `strategy/objectives.md`. Sem
   relatório anterior aprovado: declarar a ausência — nunca pular a
   comparação em silêncio.
7. **Escrever** o relatório de performance (deliverable PO4,
   `state: draft`, template
   `studio/templates/performance-report.template.md`) e o arquivo de
   insights (`state: draft`, template
   `studio/templates/performance-insights.template.md`) na área
   `analytics/` da instância. O path concreto é definido pelo Vertical
   que consome esta Skill.
8. **Checkpoint humano** (`kind: content-approval`). Os dois artefatos
   são promovidos juntos: o arquivo de insights não pode ser aprovado a
   menos que o relatório referenciado em `derived_from_report` seja
   aprovado no mesmo checkpoint.

## 4. Semântica de bloqueio

O bloqueio é por canal, não por relatório:

| Condição | Resultado |
|---|---|
| ≥1 canal `complete` ou `partial` | O relatório segue; canais bloqueados listados na seção obrigatória "Cobertura", cada um com seu código |
| 0 canais com dados | Skill `BLOCKED`; nenhum relatório, nenhum insight; o código de cada canal é registrado |

Códigos de bloqueio por canal (mesmo padrão dos códigos
`ASSET_GENERATION_*` de `multichannel-adaptation`):

| Código | Quando |
|---|---|
| `METRICS_CAPABILITY_UNAVAILABLE` | nenhuma ferramenta `class: measure` vinculada e autenticada para o canal |
| `METRICS_FETCH_FAILED` | a ferramenta foi invocada e falhou; o motivo é registrado |
| `METRICS_FETCH_NOT_ATTEMPTED` | a ferramenta estava disponível mas não foi invocada |

## 5. O que esta Skill não faz

- Não decide estratégia: sugere (`manter`, `reforçar`, `testar
  variação`, `revisar`); quem decide é o `content-strategist` no ciclo
  seguinte.
- Não cria nem remove pilares.
- Não publica e não preenche o ledger.
- Não atribui post a peça sem entrada no ledger.
- Não altera nenhuma peça aprovada.

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
