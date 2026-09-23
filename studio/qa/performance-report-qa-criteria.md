---
id: performance-report-qa-criteria
version: "0.1.0-experimental"
scope: qa
applies_to_deliverable_type: performance-report
applies_to_skill: platform-performance-report
# This is a Studio QA criteria document — a deterministic, mechanical
# check the performance report (and the insights file derived from it)
# must pass. QA is the closed-surface aggregate (PASS /
# PASS_WITH_WARNINGS / FAIL per aggregateQaChecks in qaModel.js). The
# criteria here are the individual checks that feed the aggregate.
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
---

# Performance Report — QA Criteria

## 1. O que é QA

QA é uma checagem determinística e mecânica de que o relatório de
performance satisfaz um conjunto fechado de requisitos estruturais e de
proveniência. QA **não** julga a qualidade da análise; verifica que o
relatório está *bem-formado* segundo o próprio contrato (template +
Method `platform-metrics-analysis`).

Cada checagem produz um resultado:

| Resultado | Significado |
|---|---|
| `PASS` | a checagem passou; nenhum problema. |
| `WARNING` | passou com um problema menor; o operador pode seguir, ciente. |
| `FAIL` | a checagem falhou; o relatório não é aprovado. |
| `NOT_APPLICABLE` | a checagem não se aplica a este relatório. |

O agregado, por `aggregateQaChecks`, é:

- `PASS` — todas as checagens `PASS` (ou `NOT_APPLICABLE`).
- `PASS_WITH_WARNINGS` — nenhum `FAIL`, ao menos um `WARNING`.
- `FAIL` — ao menos um `FAIL`.

Um agregado `FAIL` bloqueia a aprovação do relatório e, por
consequência, a do arquivo de insights derivado dele (os dois são
promovidos juntos).

## 2. O conjunto fechado de checagens

### 2.1 Seções obrigatórias presentes

O relatório inclui todas as seções do template (§1 a §9). Seção
ausente: `FAIL`. Seção vazia: `WARNING` — exceto §3 (Cobertura), que
vazia é `FAIL`.

### 2.2 Frontmatter válido

O frontmatter (campos de deliverable.record) é parseável e contém:

- `id`, `workId`, `type` (`'performance-report'`), `state` (um dos
  estados fechados do ciclo de vida PO4), `revision`, `createdAt`,
  `updatedAt`.
- `performance.period`, `performance.window.start`,
  `performance.window.end`, `performance.targetChannels`,
  `performance.insightsRef` — presentes e não vazios.
- `performance.ledgerRef` e `performance.priorReportRef` — presentes
  (podem ser `null`).
- `authorship.skill` igual a `platform-performance-report`.

Campo ausente, timestamp malformado ou `type` diferente: `FAIL`.

### 2.3 Proveniência em todo número

Todo número em §1, §4, §5, §6 e §7 é rastreável a uma proveniência
`tool_id` + `pulled_at` + janela (linha de proveniência da tabela ou
coluna "Fonte"). Número sem proveniência: `FAIL`.

### 2.4 Integridade de janela

A janela efetiva de cada canal em §3 é igual à janela declarada em
`performance.window` — ou o canal está `partial`, com a janela efetiva
declarada. Divergência sem `partial`: `FAIL`.

### 2.5 Nenhum valor imputado

Nenhum valor aparece marcado como estimado, interpolado, projetado ou
imputado; dado ausente aparece como `not_available`. Qualquer valor
imputado: `FAIL`.

### 2.6 Canais bloqueados declarados

Todo canal de `performance.targetChannels` aparece em §3. Todo canal
bloqueado traz um dos códigos `METRICS_CAPABILITY_UNAVAILABLE`,
`METRICS_FETCH_FAILED` ou `METRICS_FETCH_NOT_ATTEMPTED`. Canal ausente
de §3 ou código fora desse conjunto: `FAIL`. `METRICS_FETCH_FAILED`
sem motivo registrado: `WARNING`.

### 2.7 Atribuição via ledger

Todo post atribuído em §5 tem entrada no ledger (mesmo `channel` e
`platform_post_ref`). Todo post retornado sem entrada no ledger aparece
em §6. Sem ledger (`performance.ledgerRef: null`): §5 contém a
declaração de omissão e nenhum post atribuído. Qualquer desvio: `FAIL`.

### 2.8 Confiança dos insights segue a regra

Para cada sinal do arquivo de insights derivado, a confiança declarada
é exatamente a que a regra da seção 3 do Method produz, dadas a
cobertura dos canais envolvidos, o número de posts atribuídos e o
histórico de períodos. Qualquer divergência: `FAIL`.

### 2.9 Derivação dos insights resolve

O `derived_from_report` do arquivo de insights é o `id` deste
relatório, e `performance.insightsRef` deste relatório aponta para esse
arquivo de insights. Qualquer lado que não resolva: `FAIL`.

## 3. O que QA não faz

- Não julga a qualidade das hipóteses nem das sugestões — isso é
  Review.
- Não verifica se o número da plataforma está correto; verifica que ele
  carrega proveniência.
- Não pontua numericamente.
- Não substitui a Review. As duas precisam passar.

## 4. Como QA é registrado

- A avaliação de QA é criada via `createQaAssessment(instanceRoot, {…})`
  conforme `qaModel.js`.
- O campo `checks` é o array de resultados acima, cada um com `id`,
  `result` (`PASS` / `WARNING` / `FAIL` / `NOT_APPLICABLE`) e `message`.
- O agregado é `aggregateQaChecks(checks)` e é o resultado efetivo do
  registro de QA.
- Um agregado `FAIL` bloqueia a promoção a `approved`.
- Um agregado `PASS_WITH_WARNINGS` não bloqueia, mas os avisos ficam
  registrados e visíveis.
- Uma nova revisão do relatório invalida o QA; a avaliação precisa ser
  refeita contra a nova revisão.

## 5. A superfície fechada de QA, em resumo

| Check ID | Seção | Modo de falha | Resultado |
|---|---|---|---|
| `required-sections-present` | §1–§9 | seção ausente ou vazia (§3 vazia) | FAIL / WARNING |
| `frontmatter-valid` | frontmatter | campo ausente, timestamp inválido, tipo errado | FAIL |
| `metric-provenance-present` | §1, §4–§7 | número sem `tool_id` + `pulled_at` + janela | FAIL |
| `window-integrity` | §2, §3 | janela efetiva divergente sem `partial` | FAIL |
| `no-imputed-values` | §4–§7 | valor estimado ou imputado | FAIL |
| `blocked-channels-declared` | §3 | canal ausente, código inválido; motivo ausente | FAIL / WARNING |
| `attribution-via-ledger` | §5, §6 | post atribuído sem ledger; post omitido de §6 | FAIL |
| `insight-confidence-matches-rule` | insights | confiança diverge da regra do Method | FAIL |
| `insights-derivation-resolves` | frontmatter, insights | `derived_from_report` / `insightsRef` não resolvem | FAIL |

Os IDs acima são o conjunto fechado. Adicionar uma checagem exige uma
nova versão deste arquivo; nenhuma checagem é adicionada ad hoc por
relatório.
