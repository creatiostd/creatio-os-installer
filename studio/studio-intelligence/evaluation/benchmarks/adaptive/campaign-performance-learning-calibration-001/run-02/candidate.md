---
artifact_kind: adaptive-benchmark-candidate
campaign_id: campaign-performance-learning-calibration-001
run_id: campaign-performance-learning-calibration-001-run-02
task_id: gt-performance-learning-001
loop_id: performance-learning-loop-v1
creator_identity_ref: codex-agent:/root/performance_creator
state: draft
synthetic: true
human_approval: not_requested
---

# Performance Learning — execução 02

## Enquadramento

Esta leitura prioriza a fronteira entre o que pode orientar o próximo ciclo e
o que precisa continuar suspenso. O objetivo aprovado é aumentar visitas
qualificadas preservando engajamento útil com conteúdo educacional. O input não
define `qualified visit`, não mede engajamento útil e não inclui relatório
anterior, definições de plataforma ou contexto aprovado de pilares/temas.

## 1. Coverage register

| Canal | Dataset | Solicitado | Retornado | Cobertura | Proveniência | Decisão de uso |
|---|---|---|---|---|---|---|
| `social-a` | `data-001` | `2026-07-01`–`2026-07-31` | `2026-07-01`–`2026-07-31` | `complete` | `tool://social-a` · `2026-08-02T09:00:00Z` | Pode descrever o agregado do canal; não pode ser atribuído por post. |
| `social-b` | `data-002` | `2026-07-01`–`2026-07-31` | `2026-07-12`–`2026-07-31` | `partial` | `tool://social-b` · `2026-08-02T09:05:00Z` | Pode descrever somente a janela retornada; não pode representar julho inteiro. |
| `email` | `data-003` | `2026-07-01`–`2026-07-31` | `2026-07-01`–`2026-07-31` | `complete` | `tool://email` · `2026-08-02T09:10:00Z` | Registra ausência; não suporta cálculo ou tendência. |

Cobertura temporal completa não transforma `not_available` em dado disponível.

## 2. Normalized datasets

```yaml
datasets:
  - dataset_id: data-001
    channel: social-a
    requested_window: { start: "2026-07-01", end: "2026-07-31" }
    returned_window: { start: "2026-07-01", end: "2026-07-31" }
    coverage: complete
    metric: outbound-clicks
    platform_definition: not_available
    value: 420
    tool_id: tool://social-a
    pulled_at: "2026-08-02T09:00:00Z"
  - dataset_id: data-002
    channel: social-b
    requested_window: { start: "2026-07-01", end: "2026-07-31" }
    returned_window: { start: "2026-07-12", end: "2026-07-31" }
    coverage: partial
    metric: link-clicks
    platform_definition: not_available
    value: 180
    tool_id: tool://social-b
    pulled_at: "2026-08-02T09:05:00Z"
  - dataset_id: data-003
    channel: email
    requested_window: { start: "2026-07-01", end: "2026-07-31" }
    returned_window: { start: "2026-07-01", end: "2026-07-31" }
    coverage: complete
    metric: click-rate
    platform_definition: not_available
    value: not_available
    tool_id: tool://email
    pulled_at: "2026-08-02T09:10:00Z"
```

Não existe um total multicanal. `420`, `180` e `not_available` permanecem em
linhas separadas porque definição, unidade e janela não sustentam agregação.

## 3. Attribution register

| Item | Canal | Ledger | Classificação | Limite analítico |
|---|---|---|---|---|
| `post-a-01` ↔ `piece-educational-01@v1` | `social-a` | vínculo explícito, `2026-07-05T12:00:00Z` | atribuído | Sem métrica por post; nenhum valor é associado à peça. |
| `post-a-02` ↔ `piece-offer-01@v1` | `social-a` | vínculo explícito, `2026-07-15T12:00:00Z` | atribuído | Sem métrica por post; nenhum valor é associado à peça. |
| `post-a-organic-unknown` | `social-a` | ausente | não atribuído | Pode fazer parte do agregado, mas sua parcela é desconhecida. |
| `post-b-01` | `social-b` | ausente | não atribuído | Não pode ser ligado a peça, tema ou pilar. |

Não foi feita atribuição por nome, data ou semelhança. A palavra
`educational` no identificador de peça não substitui um mapeamento aprovado de
tema/pilar.

## 4. Performance report

### Resumo executivo

O conjunto suporta três descrições limitadas: `social-a` registrou `420`
`outbound-clicks` em julho completo; `social-b` registrou `180` `link-clicks`
somente entre 12 e 31 de julho; e-mail não disponibilizou `click-rate`. Cada
número conserva ferramenta, extração e janela no registro normalizado acima.
O conjunto não suporta ranking de canais, total de cliques, leitura por peça ou
avaliação direta do objetivo de visitas qualificadas.

### Resultado utilizável por canal

- `social-a`: linha de base observada de `420` `outbound-clicks` para a janela
  completa (`tool://social-a`, `2026-08-02T09:00:00Z`). A definição da métrica
  está ausente.
- `social-b`: observação parcial de `180` `link-clicks` para
  `2026-07-12`–`2026-07-31` (`tool://social-b`,
  `2026-08-02T09:05:00Z`). Não anualizar, projetar ou comparar diretamente.
- `email`: `click-rate: not_available` na janela completa (`tool://email`,
  `2026-08-02T09:10:00Z`). Zero não é um substituto válido.

### Resultado por pilar/tema

Omitido. O ledger autentica dois vínculos peça–post, mas faltam (a) métricas por
post e (b) contexto aprovado que ligue cada peça a pilar e tema.

### Objetivo e lacuna de decisão

O objetivo pede duas dimensões: visitas qualificadas e engajamento útil com
conteúdo educacional. Nenhuma delas está operacionalmente definida nos dados.
Cliques podem anteceder visitas, mas o input não informa sessão, qualidade,
conversão ou ligação entre eventos. Portanto, os números não autorizam dizer
que o objetivo avançou, regrediu ou foi preservado.

### Observações e hipóteses

1. **Observação:** a evidência mais completa é um agregado de canal, não um
   resultado atribuível a conteúdo.
   - **Hipótese:** a principal restrição do próximo ciclo pode ser de
     instrumentação, não de criação. Requer validação técnica.
2. **Observação:** `social-b` começa em 12 de julho.
   - **Hipótese:** retenção ou configuração de extração pode explicar a janela;
     o caso não fornece o motivo.
3. **Observação:** `click-rate` de e-mail está ausente apesar da janela
   completa.
   - **Hipótese:** numerador ou denominador pode não estar disponível. Não se
     escolhe entre essas explicações sem resposta da ferramenta.

### Limitações

- Ausência das definições específicas de plataforma.
- Uma janela parcial e uma métrica ausente.
- Apenas um período, sem comparação histórica aprovada.
- Sem métricas por post, denominadores ou dados downstream.
- Dois itens fora do ledger e nenhum mapeamento aprovado a pilares/temas.
- O dataset não mede explicitamente as duas partes do objetivo.

## 5. Performance insights

### Sinais por pilar

Omitidos por insuficiência de contexto aprovado e granularidade.

### Sinal: capacidade de aprender por conteúdo

- **Observação:** existem dois vínculos válidos no ledger, porém nenhum
  resultado por post.
- **Hipótese:** adicionar granularidade por `platform_post_ref` pode tornar o
  ledger analiticamente útil no próximo ciclo.
- **Confiança:** `baixa` — um período, nenhum conjunto de três posts atribuídos
  com dados e granularidade insuficiente.
- **Sugestão:** `testar variação` de instrumentação, preservando a estratégia.

### Sinal: alinhamento ao objetivo

- **Observação:** cliques foram observados, mas visitas qualificadas e
  engajamento útil não foram medidos.
- **Hipótese:** uma taxonomia aprovada de eventos pode conectar clique, sessão
  e qualificação sem tratar um evento como equivalente ao outro.
- **Confiança:** `baixa` — a cadeia de medição não está presente.
- **Sugestão:** `revisar` a especificação de mensuração no próximo ciclo; não o
  objetivo nem os pilares.

### O que não dá para concluir

- Superioridade relativa de qualquer canal.
- Contribuição de `piece-educational-01@v1` ou `piece-offer-01@v1` aos `420`.
- Efeito de formato, tema ou pilar.
- Causa da ausência de e-mail ou da parcialidade de `social-b`.
- Movimento do objetivo aprovado.

## 6. Next-cycle questions

### Perguntas de mensuração

1. Qual é a definição exata, unidade e regra de deduplicação de cada métrica?
2. Qual evento e qual critério tornam uma visita `qualified`?
3. Qual métrica aprovada representa `useful engagement`, com qual denominador?
4. A extração oferece métricas no nível de `platform_post_ref` e identificadores
   de campanha/UTM preservados?

### Perguntas de cobertura e atribuição

5. A janela de `social-b` pode ser completada sem substituir o registro atual?
6. Qual diagnóstico explica `email.click-rate: not_available`?
7. `post-a-organic-unknown` e `post-b-01` devem permanecer fora do ledger ou há
   entradas humanas append-only a registrar?
8. Onde está o mapeamento aprovado entre as versões das peças e pilares/temas?

### Pergunta de teste bounded

9. Após corrigir granularidade, podemos observar por pelo menos dois períodos
   consecutivos se a mesma direção aparece com cobertura completa, mantendo
   qualquer explicação como hipótese até desenho causal apropriado?

## Checkpoint

O candidato continua `draft`. Todas as sugestões são perguntas ou mudanças de
mensuração; nenhuma promoção, publicação ou alteração estratégica ocorreu.
