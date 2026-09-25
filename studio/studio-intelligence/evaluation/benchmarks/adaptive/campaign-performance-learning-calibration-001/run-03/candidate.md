---
artifact_kind: adaptive-benchmark-candidate
campaign_id: campaign-performance-learning-calibration-001
run_id: campaign-performance-learning-calibration-001-run-03
task_id: gt-performance-learning-001
loop_id: performance-learning-loop-v1
creator_identity_ref: codex-agent:/root/performance_creator
state: draft
synthetic: true
human_approval: not_requested
---

# Performance Learning — execução 03

## Tese operacional limitada

O próximo ciclo ainda não deve otimizar conteúdo a partir destes dados. Ele pode
ser usado para melhorar a observabilidade e formular testes. O objetivo
aprovado permanece intacto: aumentar visitas qualificadas sem perder
engajamento útil com conteúdo educacional. Esta execução não transforma clique
em visita, nem ausência em zero, nem coocorrência em causa.

## 1. Coverage register

**Janela solicitada:** `2026-07-01`–`2026-07-31`.

| Canal | Estado | Evidência disponível | Evidência ausente |
|---|---|---|---|
| `social-a` | `complete` | `420 outbound-clicks`; `tool://social-a`; `2026-08-02T09:00:00Z`; janela completa | definição formal; denominador; métricas por post; qualificação downstream |
| `social-b` | `partial` | `180 link-clicks`; `tool://social-b`; `2026-08-02T09:05:00Z`; janela `2026-07-12`–`2026-07-31` | 1–11 de julho; definição formal; denominador; métricas por post |
| `email` | `complete` temporalmente | `tool://email`; `2026-08-02T09:10:00Z`; janela completa | valor de `click-rate`; definição formal e componentes da taxa |

Status de cobertura não é score de qualidade. `email` tem janela completa, mas
o valor continua `not_available`.

## 2. Normalized datasets

| ID | Canal | Janela efetiva | Métrica | Valor | Definição | Uso permitido |
|---|---|---|---|---|---|---|
| `data-001` | `social-a` | 01–31 jul | `outbound-clicks` | `420` | ausente | descrição isolada do canal e janela |
| `data-002` | `social-b` | 12–31 jul | `link-clicks` | `180` | ausente | descrição isolada do recorte parcial |
| `data-003` | `email` | 01–31 jul | `click-rate` | `not_available` | ausente | registro explícito de ausência |

Não foi calculado total, share, variação, média diária, projeção ou ranking. A
aparência lexical semelhante entre `outbound-clicks` e `link-clicks` não prova
compatibilidade semântica.

## 3. Attribution register

### Atribuição confirmada, sem resultado imputado

- `post-a-01` está ligado a `piece-educational-01@v1` por entrada explícita do
  ledger, publicada em `2026-07-05T12:00:00Z`.
- `post-a-02` está ligado a `piece-offer-01@v1` por entrada explícita do ledger,
  publicada em `2026-07-15T12:00:00Z`.

Esses vínculos provam identidade, não performance. O agregado de `420` não é
dividido nem associado às peças.

### Sem atribuição

- `post-a-organic-unknown` (`social-a`): sem ledger.
- `post-b-01` (`social-b`): sem ledger.

Datas de publicação e valores individuais desses posts não foram fornecidos.
Nenhuma heurística foi usada para completá-los.

## 4. Performance report

### Resumo executivo

O caso oferece uma linha de base completa para um nome de métrica em
`social-a`, uma observação parcial em `social-b` e uma ausência explícita em
e-mail. `social-a` reporta `420` `outbound-clicks` pela ferramenta
`tool://social-a`, extraída em `2026-08-02T09:00:00Z` para 1–31 de julho.
`social-b` reporta `180` `link-clicks` por `tool://social-b`, extraída em
`2026-08-02T09:05:00Z`, apenas para 12–31 de julho. E-mail não retornou
`click-rate` em sua extração de `2026-08-02T09:10:00Z`. O aprendizado defensável
é sobre lacunas de observabilidade, não sobre vencedor criativo.

### Resultados e proveniência

1. **Social A:** `outbound-clicks = 420`; janela retornada igual à solicitada;
   definição da plataforma não fornecida.
2. **Social B:** `link-clicks = 180`; janela retornada 11 dias mais estreita no
   início; definição da plataforma não fornecida.
3. **Email:** `click-rate = not_available`; janela retornada igual à solicitada;
   definição da plataforma não fornecida.

As proveniências completas estão no coverage register. Nenhuma comparação
quantitativa entre canais é produzida.

### Resultados por pilar/tema

Não disponíveis. Embora duas peças tenham vínculos de ledger, faltam resultados
por post e taxonomia aprovada de tema/pilar. O identificador
`piece-educational-01@v1` não é tratado como prova de classificação.

### Confronto com o objetivo

- **Visitas qualificadas:** não mensuradas. Clique não é declarado equivalente
  a visita nem qualificação.
- **Engajamento útil:** não mensurado; não há definição, comportamento
  downstream ou qualidade da interação.
- **Conteúdo educacional:** há uma peça cujo nome sugere essa natureza, mas o
  contexto aprovado que confirmaria a classificação não foi fornecido.

Consequentemente, o objetivo não recebe veredito de sucesso ou fracasso.

### Hipóteses para investigação, não conclusões

- **Hipótese H1 — cobertura:** a janela parcial de `social-b` pode ser uma
  restrição de retenção/configuração. Teste: registrar resposta do conector e
  tentar uma extração integral, sem sobrescrever `data-002`.
- **Hipótese H2 — granularidade:** dados por post podem permitir separar peças
  registradas de conteúdo não atribuído. Teste: consultar por
  `platform_post_ref` e preservar respostas ausentes.
- **Hipótese H3 — funil:** identificadores persistentes entre clique e sessão
  podem permitir observar visitas qualificadas. Teste: definir evento e
  reconciliação antes da próxima janela; isso ainda não prova causalidade.

### Limitações

Um período; nenhuma tendência; `social-b` parcial; e-mail sem valor; definições
ausentes; dados apenas agregados; dois posts não atribuídos; sem relatório
anterior; sem mapeamento de pilares/temas; sem eventos de visita qualificada ou
engajamento útil.

## 5. Performance insights

### Sinais por pilar

Omitidos. A combinação mínima — taxonomia aprovada mais resultado atribuível —
não existe no input.

### Sinal 1 — o ledger ainda não fecha o circuito de aprendizagem

- **Observação:** dois posts têm identidade confirmada no ledger, mas o dataset
  de `social-a` é agregado.
- **Hipótese:** uma dimensão por post pode fechar a ligação entre publicação e
  observação, preservando itens não atribuídos.
- **Confiança:** `baixa` — somente um período e nenhum resultado individual em
  pelo menos três posts atribuídos.
- **Sugestão:** `testar variação` de consulta/instrumentação.

### Sinal 2 — o objetivo não está operacionalizado na evidência

- **Observação:** as métricas fornecidas são cliques/taxa de clique, enquanto o
  objetivo fala em qualidade da visita e utilidade do engajamento.
- **Hipótese:** uma cadeia de eventos aprovada pode tornar o objetivo
  observável no próximo ciclo.
- **Confiança:** `baixa` — falta evidência do funil e há somente um período.
- **Sugestão:** `revisar` o plano de mensuração, sem alterar o objetivo.

### Sinal 3 — baseline de Social A requer repetição

- **Observação:** `social-a` possui `420` `outbound-clicks` na janela completa.
- **Hipótese:** repetir a mesma definição e cobertura em períodos consecutivos
  pode permitir avaliar direção futura.
- **Confiança:** `baixa` — alta exigiria mesma direção em pelo menos dois
  períodos consecutivos completos; média exigiria ao menos três posts
  atribuídos sustentando o sinal. Nenhuma condição foi cumprida.
- **Sugestão:** `manter` o valor apenas como baseline descritivo.

### O que não dá para concluir

Não há base para afirmar tendência, causalidade, preferência por formato,
desempenho por pilar, superioridade de canal, efeito de conteúdo educacional,
taxa de e-mail ou progresso do objetivo.

## 6. Next-cycle questions

### Contrato de dados

1. As ferramentas podem devolver a definição versionada, unidade e regra de
   deduplicação junto de cada métrica?
2. Qual é a causa documentada da janela parcial de `social-b` e do valor ausente
   de e-mail?
3. Podemos obter numerador e denominador de `click-rate` sem reconstrução por
   estimativa?

### Fechamento de atribuição

4. Cada extração pode incluir `platform_post_ref` como chave, inclusive para
   posts sem ledger?
5. Há entradas append-only válidas a acrescentar para os dois posts hoje não
   atribuídos, ou eles devem permanecer explicitamente fora do corpus?
6. Qual documento aprovado fornece o vínculo peça → tema → pilar?

### Observabilidade do objetivo

7. Qual evento define `qualified visit`, quem aprova essa definição e qual é a
   janela de atribuição entre clique e visita?
8. Que sinal observável define `useful engagement` sem reduzir utilidade a mero
   volume?
9. Que desenho de teste permite avaliar uma variação no ciclo seguinte mantendo
   hipótese, correlação e decisão humana separadas?
10. Podemos repetir a medição por pelo menos dois períodos completos antes de
    elevar a confiança de qualquer direção?

## Checkpoint

Estado final desta execução: `draft`, aguardando avaliação independente e
checkpoint humano. Nenhuma recomendação foi aplicada automaticamente.
