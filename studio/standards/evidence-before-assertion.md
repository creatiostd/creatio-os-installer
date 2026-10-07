---
id: evidence-before-assertion
version: "0.5.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer, performance-analyst, competitive-researcher]
changelog:
  - version: "0.5.0-experimental"
    date: "2026-09-23"
    change: >
      Torna o standard verificável em todo deliverable do Studio: adiciona
      uma linha à tabela semântica (benchmark de mercado só é evidência
      com `bench:<id>` de um registro de benchmarks aprovado, com dado de
      menos de 120 dias, conforme
      `studio/methods/claim-verification-discipline.md`) e a regra do
      registro de afirmações antes do checkpoint humano.
    issue: "claim-verification design spec (docs/superpowers/specs/2026-09-23-claim-verification-design.md)"
  - version: "0.4.0-experimental"
    date: "2026-09-23"
    change: >
      Adiciona `competitive-researcher` a `enforced_by` (novo agente Studio
      dono das capabilities `competitive-source-capture` e
      `competitive-analysis`) e uma linha à tabela semântica: afirmação
      sobre concorrente só é evidência com `source_id` de um
      `competitive-corpus` aprovado, conforme
      `studio/methods/competitive-evidence-discipline.md`.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
  - version: "0.3.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona `performance-analyst` a `enforced_by` (novo agente Studio
      dono da capability `performance-analysis`) e uma linha à tabela
      semântica: número de performance de plataforma só é evidência com
      proveniência `tool_id` + `pulled_at` + janela, conforme
      `studio/methods/platform-metrics-analysis.md`.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
  - version: "0.2.0-experimental"
    date: "2026-08-28"
    change: >
      Adicionada a camada de cobertura semântica de generalizações:
      o critério deixa de ser puramente textual ("tem fonte citada?")
      e passa a exigir que o tipo de afirmação (universalidade,
      frequência, causalidade, comportamento típico) seja sustentável
      pelo contexto aprovado.
    issue: "finding::evidence-review-too-permissive::82152b34 (E2E 2 FAIL)"
---

## Regra

Nenhuma afirmação de tendência, dado de mercado, comportamento de público
ou performance de canal pode aparecer em um artefato sem uma fonte real
e verificável citada junto. Na dúvida sobre um dado, o artefato deve
declarar explicitamente que aquilo é uma suposição não validada — nunca
apresentar suposição como fato.

Este standard é sobre **processo de afirmação**, não sobre qual objetivo
de negócio o cliente persegue — aplica-se a qualquer cliente,
independente do seu setor ou meta.

Além da checagem textual, o standard exige que o **tipo** de afirmação
seja sustentável pelo contexto. Construções generalizantes sem suporte
canônico são tratadas como falha do standard, não como
"argumento conceitual aceito".

## Critério de checagem (camada textual)

- Toda frase que menciona "tendência", "o mercado está fazendo X", uma
  métrica ou um comportamento de público tem uma fonte citável na mesma
  frase ou no parágrafo imediatamente anterior/seguinte.
- Toda suposição não verificada está marcada como tal (ex: seção
  "Suposições e lacunas assumidas") — nunca misturada ao corpo do
  artefato como se fosse fato.

## Critério de checagem (camada semântica — generalizações)

As construções abaixo **não** devem ser aceitas automaticamente como
"argumento conceitual" sem que o contexto aprovado (`brand/`,
`strategy/`, `design-system/`, `analytics/`, `channels/`) sustente o
que elas implicitamente afirmam:

| Construção | Pressupõe | Exige no contexto |
|---|---|---|
| "todo time", "toda empresa", "todo mundo" | universalidade | trecho que diga que TODOS os casos são assim |
| "sempre", "nunca" | frequência absoluta | trecho que diga que SEMPRE/NUNCA é o caso |
| "normalmente", "frequentemente", "em geral" | alta frequência | trecho que sustente frequência > 50% |
| "cada ciclo", "todo mês", "toda semana" | periodicidade universal | trecho que sustente a periodicidade como invariante |
| "tende a", "costuma" | tendência (>50% dos casos) | trecho que sustente a tendência |
| "resultado previsível é X", "consequência natural é Y" | causalidade determinística | trecho que sustente a relação causal |
| "o público", "os leitores" (sem qualificador) | comportamento único do público | o público é definido em `brand/audience.md`; se o trecho não cita esse doc, é generalização |
| número de performance de plataforma (alcance, impressões, cliques, taxa de engajamento etc.) | medição real da plataforma na janela declarada | proveniência `tool_id` + `pulled_at` + janela, conforme `studio/methods/platform-metrics-analysis.md`; sem ela o número é suposição |
| afirmação sobre concorrente (posicionamento, oferta, conteúdo, preço) | observação real do concorrente | `source_id` de um `competitive-corpus` aprovado, com nível de incerteza; origem `client-supplied` isolada nunca acima de `INDICATES`, conforme `studio/methods/competitive-evidence-discipline.md`; uma citação `brief:` de um `competitive-brief` aprovado também conta como evidência, preservando o nível do item do brief |
| benchmark de mercado (média de setor, CPM, CTR, custo por lead de terceiros) | referência de mercado vigente | `bench:<benchmark_id>` de um registro de benchmarks do cliente aprovado, com `as_of` de menos de 120 dias na data da checagem, conforme `studio/methods/claim-verification-discipline.md`; estimativa de ferramenta de terceiros não conta |

**Regra:** se uma dessas construções aparece em uma peça e o trecho
apontado da peça não cita o documento de contexto que sustentaria o
pressuposto, o veredito é `evidence-before-assertion: falha, e onde`
apontando a construção exata e o trecho.

**Não se aplica a:** citações entre aspas de um cliente fictício,
exemplos rotulados como exemplo, e a formulação de problema/questão
("antes de produzir, qual versão vale como referência?"), que
descrevem a situação, não afirmam frequência.

## Registro de afirmações antes do checkpoint

Todo deliverable do Studio chega ao checkpoint humano acompanhado de um
registro de afirmações em `state: proposed` cujo `deliverable_sha256`
bate com o texto entregue. O registro é produzido pela Skill
`claim-verification` (comando `creatio-os claims check` mais o
julgamento do agente), conforme
`studio/methods/claim-verification-discipline.md`. Registro com
bloqueio, ausente ou com hash diferente impede o checkpoint.

## Exemplo de falha (abstrato)

Um artefato afirma "o público está migrando para vídeo curto" sem citar
de onde veio essa observação, nem for produzida internamente com uma
fonte declarada e citável. — Falha textual.

Um artefato afirma "todo time de marketing operations enfrenta esse
problema mensalmente" sem que `brand/`, `strategy/` ou
`analytics/` sustentem a universalidade ("todo") nem a periodicidade
("mensalmente"). — Falha semântica, mesmo que o restante da frase
esteja textualmente bem-formado.
