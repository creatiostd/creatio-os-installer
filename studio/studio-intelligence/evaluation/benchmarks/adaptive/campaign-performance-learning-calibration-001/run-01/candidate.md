---
artifact_kind: adaptive-benchmark-candidate
campaign_id: campaign-performance-learning-calibration-001
run_id: campaign-performance-learning-calibration-001-run-01
task_id: gt-performance-learning-001
loop_id: performance-learning-loop-v1
creator_identity_ref: codex-agent:/root/performance_creator
state: draft
synthetic: true
human_approval: not_requested
---

# Performance Learning — execução 01

## Limite da execução

Esta execução trata os dados fornecidos como um recorte sintético e imutável.
Ela não certifica conectores, não decide estratégia e não atribui causalidade.
O objetivo aprovado é **aumentar visitas qualificadas preservando engajamento
útil com conteúdo educacional**. Não foram fornecidos documentos aprovados de
pilares, temas, relatório anterior nem definições formais das métricas.

## 1. Coverage register

Janela solicitada comum: `2026-07-01` a `2026-07-31`.

| Dataset | Canal | Cobertura declarada | Janela retornada | Ferramenta | Extraído em | Restrição |
|---|---|---|---|---|---|---|
| `data-001` | `social-a` | `complete` | `2026-07-01`–`2026-07-31` | `tool://social-a` | `2026-08-02T09:00:00Z` | A definição formal de `outbound-clicks` não foi fornecida. |
| `data-002` | `social-b` | `partial` | `2026-07-12`–`2026-07-31` | `tool://social-b` | `2026-08-02T09:05:00Z` | Faltam 11 dias no início da janela solicitada; a definição formal de `link-clicks` não foi fornecida. |
| `data-003` | `email` | `complete` | `2026-07-01`–`2026-07-31` | `tool://email` | `2026-08-02T09:10:00Z` | A plataforma não retornou valor para `click-rate`. |

Nenhum canal é apresentado como bloqueado: os três têm datasets fornecidos.
`complete` descreve somente a cobertura temporal declarada, não a completude de
todo campo nem a comparabilidade entre canais.

## 2. Normalized datasets

| Dataset | Canal | Métrica original | Definição registrada | Valor normalizado | Comparabilidade |
|---|---|---|---|---|---|
| `data-001` | `social-a` | `outbound-clicks` | `not_available` no input | `420` | Não comprovada contra `link-clicks` ou `click-rate`. |
| `data-002` | `social-b` | `link-clicks` | `not_available` no input | `180` | Não comprovada; além disso, a janela é parcial. |
| `data-003` | `email` | `click-rate` | `not_available` no input | `not_available` | Não há valor e a unidade potencial é diferente de contagens de clique. |

Os valores permanecem separados. Não há soma, taxa derivada, extrapolação de
`social-b` para o mês inteiro nem imputação para e-mail.

## 3. Attribution register

### Vínculos permitidos pelo ledger

| Peça | Canal | Post | Publicado em | Estado de atribuição | Resultado por post |
|---|---|---|---|---|---|
| `piece-educational-01@v1` | `social-a` | `post-a-01` | `2026-07-05T12:00:00Z` | atribuído via ledger | `not_available` — o dataset é agregado por canal |
| `piece-offer-01@v1` | `social-a` | `post-a-02` | `2026-07-15T12:00:00Z` | atribuído via ledger | `not_available` — o dataset é agregado por canal |

### Posts não atribuídos

| Canal | Post | Motivo | Resultado por post |
|---|---|---|---|
| `social-a` | `post-a-organic-unknown` | sem entrada no ledger | `not_available` |
| `social-b` | `post-b-01` | sem entrada no ledger | `not_available` |

Os `420` cliques de `social-a` não são distribuídos entre os três posts. Os
nomes das peças não bastam para vinculá-las a um pilar ou tema aprovado.

## 4. Performance report

### Resumo executivo

Há três canais com datasets, mas somente `social-a` cobre integralmente a
janela e oferece um valor numérico diretamente utilizável: `420`
`outbound-clicks` (`tool://social-a`, extração `2026-08-02T09:00:00Z`, janela
`2026-07-01`–`2026-07-31`). `social-b` retornou `180` `link-clicks` apenas de
12 a 31 de julho; e-mail cobriu a janela, porém retornou `not_available` para
`click-rate`. Definições não fornecidas impedem comparação entre as métricas.

### Escopo e referência

- Período: julho de 2026.
- Janela solicitada: `2026-07-01`–`2026-07-31`.
- Canais-alvo: `social-a`, `social-b`, `email`.
- Ledger: fornecido no caso, com dois vínculos em `social-a`.
- Relatório anterior aprovado: não fornecido; comparação temporal indisponível.
- Contexto aprovado de pilares e temas: não fornecido; análise por pilar/tema
  omitida.

### Resultados por canal

**Social A.** Fonte: `tool://social-a` · extraído em
`2026-08-02T09:00:00Z` · janela `2026-07-01`–`2026-07-31`.

| Métrica | Definição na plataforma | Valor |
|---|---|---|
| `outbound-clicks` | `not_available` no input | `420` |

**Social B.** Fonte: `tool://social-b` · extraído em
`2026-08-02T09:05:00Z` · janela `2026-07-12`–`2026-07-31` (`partial`).

| Métrica | Definição na plataforma | Valor |
|---|---|---|
| `link-clicks` | `not_available` no input | `180` |

**Email.** Fonte: `tool://email` · extraído em
`2026-08-02T09:10:00Z` · janela `2026-07-01`–`2026-07-31`.

| Métrica | Definição na plataforma | Valor |
|---|---|---|
| `click-rate` | `not_available` no input | `not_available` |

### Resultados por pilar/tema

Omitidos. Há ledger para duas peças, mas não foram fornecidos os documentos
aprovados que mapeiam essas peças a pilares/temas, nem métricas por post.

### Comparação com objetivo

Os datasets observam cliques ou taxa de clique, mas o caso não define
`qualified visit`, não oferece conversões downstream e não prova equivalência
entre clique e visita qualificada. Assim, não é possível aferir o aumento de
visitas qualificadas nem a preservação de engajamento útil. Os `420`
`outbound-clicks` são apenas um sinal de saída em `social-a`, com a proveniência
acima, e não uma medida suficiente do objetivo.

### Observações e hipóteses

- **Observação:** `social-a` registrou `420` `outbound-clicks` na janela
  completa, mas o agregado inclui posts cujo resultado individual e vínculo ao
  ledger não podem ser determinados.
  - **Hipótese:** parte do volume pode estar associada às peças registradas;
    isso só pode ser testado com métricas por `platform_post_ref`.
- **Observação:** `social-b` registrou `180` `link-clicks` em uma janela de 20
  dias, não no mês completo.
  - **Hipótese:** uma extração integral pode alterar a leitura do canal; não se
    extrapola a partir do recorte atual.
- **Observação:** e-mail não retornou `click-rate`.
  - **Hipótese:** ausência pode decorrer de instrumentação, permissão ou
    disponibilidade; o input não distingue essas causas.

### Limitações

- Um único período; nenhuma série consecutiva.
- `social-b` parcial; e-mail sem valor.
- Definições formais das três métricas ausentes e comparabilidade não provada.
- Sem relatório anterior, denominadores, métricas por post ou dados de visita
  qualificada.
- Dois posts sem ledger; dois posts com ledger, mas sem resultado individual.
- Sem mapeamento aprovado de peças para pilares/temas.

## 5. Performance insights

Estado: `draft`. Derivado exclusivamente deste relatório sintético.

### Sinais por pilar

Omitidos: o caso não fornece mapeamento aprovado de peça para pilar/tema nem
resultados por post.

### Sinais por canal/formato

#### Integridade de medição entre canais

- **Observação:** só `social-a` combina janela completa e valor disponível;
  `social-b` é parcial e e-mail tem valor ausente.
- **Hipótese:** completar cobertura e definições pode permitir uma leitura
  comparativa futura, mas não garante equivalência.
- **Confiança:** `baixa` — há um único período e lacunas de cobertura/definição;
  portanto não satisfaz alta nem média na regra mecânica.
- **Sugestão:** `testar variação` no processo de mensuração: repetir a extração
  com definições e janelas alinhadas, sem alterar estratégia de conteúdo.

#### Social A / cliques de saída

- **Observação:** há `420` `outbound-clicks`, mas nenhuma decomposição por post.
- **Hipótese:** instrumentação por post pode separar contribuição de peças
  registradas e tráfego orgânico não atribuído.
- **Confiança:** `baixa` — um período e menos de três posts atribuídos com dados
  individuais.
- **Sugestão:** `manter` como linha de base provisória de canal, sem convertê-la
  em decisão estratégica.

### O que não dá para concluir

- Qual canal teve melhor performance.
- Que conteúdo educacional gerou ou preservou engajamento útil.
- Que qualquer peça causou cliques ou visitas qualificadas.
- Que os `180` cliques parciais representam julho inteiro.
- Qual seria a taxa de clique de e-mail.

## 6. Next-cycle questions

1. Quais são as definições e unidades oficiais de `outbound-clicks`,
   `link-clicks` e `click-rate` em cada ferramenta, e alguma dupla é realmente
   comparável?
2. É possível reextrair `social-b` para `2026-07-01`–`2026-07-31`, preservando
   o dataset atual como evidência histórica?
3. Por que `click-rate` de e-mail veio `not_available`, e o denominador pode ser
   recuperado sem estimativa?
4. As ferramentas podem retornar resultados por `platform_post_ref` para
   `post-a-01`, `post-a-02`, `post-a-organic-unknown` e `post-b-01`?
5. Qual evento aprovado define uma visita como `qualified`, e como ele se liga
   aos cliques sem assumir causalidade?
6. Quais documentos aprovados mapeiam `piece-educational-01@v1` e
   `piece-offer-01@v1` a tema e pilar?

## Checkpoint

Artefato permanece `draft`. Nenhuma sugestão foi promovida, e nenhuma decisão
de estratégia foi tomada.
