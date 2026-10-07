---
id: claim-verification-discipline
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [claim-verification, quality-review]
applies_to_agents: [quality-reviewer]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
# A Studio Method is the discipline that justifies a Skill's steps. This
# one makes `evidence-before-assertion` checkable: what counts as a
# verifiable claim, which citations cover it, which verdicts block, and
# where the agent's judgment starts. The executable part is the command
# `creatio-os claims check`; this document is its normative description.
---

# Disciplina de verificação de afirmações

## 1. Propósito

O standard `evidence-before-assertion` exige fonte para toda afirmação de
dado, tendência, comparação ou generalização. Ler o texto e julgar não
garante que nenhuma afirmação escape. Este Method divide o trabalho em
duas camadas. A checagem mecânica encontra toda afirmação verificável e
confere se há citação. O agente julga se a citação sustenta o tipo de
afirmação. Nenhuma das duas aprova: quem aprova é o checkpoint humano.

## 2. O que é uma afirmação verificável

A unidade de análise é uma frase de prosa ou uma linha de tabela. Cada
unidade em que pelo menos um detector dispara vira **uma** afirmação,
com id `clm-NNN` na ordem do documento e o conjunto de tipos que
dispararam.

Ficam de fora: frontmatter YAML, blocos de código, código inline, URLs,
títulos, linhas `> Fonte:`, identificadores (`src-NNN`, `gap-N`,
`bench:<id>`, `brief:<id>`, `clm-NNN`), texto entre aspas duplas e
unidades rotuladas como exemplo (`Exemplo:` ou `(exemplo)`).

| Tipo | Dispara em | Não dispara em |
|---|---|---|
| `number` | percentual (inclusive `98 %`, com espaço); moeda (`R$`, `US$`, `€`, `$`); multiplicador (`3x`, `3 vezes`); grandeza (`mil`, `mi`, `bi`, `k`); qualquer outro numeral na prosa | datas ISO, `dd/mm/aaaa`, ano isolado 1900–2099, marcadores de lista, versões (`v1.2`, `0.5.0`) |
| `comparison` | termos de comparação abaixo | — |
| `generalization` | termos de generalização abaixo | — |

A comparação de termos ignora maiúsculas e respeita limites de palavra.

**Termos de comparação:** `mais que`, `mais do que`, `menos que`, `menos do que`, `maior`, `menor`, `líder`, `o melhor`, `a melhor`, `o primeiro`, `a primeira`, `único`, `única`, `supera`, `à frente de`, `vs`, `versus`

**Termos de generalização:** `todo`, `toda`, `todos`, `todas`, `todo mundo`, `sempre`, `nunca`, `normalmente`, `frequentemente`, `em geral`, `cada ciclo`, `todo mês`, `toda semana`, `tende a`, `costuma`, `o público`, `os leitores`, `resultado previsível`, `consequência natural`

O numeral isolado dispara de propósito: prefere-se encontrar demais a
deixar passar. Uma contagem como "3 pilares" é resolvida pelo agente como
`not_a_claim`, com motivo escrito, visível para o humano.

## 3. Formas de citação reconhecidas

Na mesma unidade:

- id de corpus `src-NNN`;
- `brief:<id>`;
- `bench:<benchmark_id>`;
- caminho de documento de contexto que começa com `brand/`, `strategy/`,
  `analytics/`, `channels/` ou `design-system/`;
- numa linha de tabela, uma coluna cujo cabeçalho contém `Fonte`,
  `tool_id` ou `pulled_at`, com a célula preenchida.

Na mesma seção (entre dois títulos): uma linha `> Fonte:` com `tool_id` e
`pulled_at` cobre as afirmações só de tipo `number` daquela seção.

Suposição: a unidade está sob um título que contém `Suposições` ou traz o
rótulo `(suposição)`.

## 4. Vereditos e precedência

| Veredito | Condição | Bloqueia |
|---|---|---|
| `CITED` | uma citação reconhecida cobre a unidade | não |
| `ASSUMPTION_DECLARED` | seção ou rótulo de suposição | não |
| `UNSUPPORTED` | nenhuma das duas anteriores | sim |
| `SOURCE_UNKNOWN` | um `src-NNN` citado não está no corpus informado, ou um `bench:` citado não está no registro informado | sim |
| `BENCHMARK_UNAPPROVED` | citação `bench:` com o registro fora de `approved` | sim |
| `BENCHMARK_FRESH` | dado do benchmark com menos de 60 dias na data de referência | não |
| `BENCHMARK_AGING` | de 60 a 119 dias | não (aviso) |
| `BENCHMARK_STALE` | 120 dias ou mais | sim |

**Precedência:** `SOURCE_UNKNOWN` > `BENCHMARK_UNAPPROVED` > `BENCHMARK_STALE` > `UNSUPPORTED` > `BENCHMARK_AGING` > `BENCHMARK_FRESH` > `ASSUMPTION_DECLARED` > `CITED`

O registro de afirmações guarda o veredito que vence e lista os demais na
nota. Sem corpus ou sem registro informado, ids citados ficam `CITED` com
a nota `unresolved: no corpus` ou `unresolved: no register`.

## 5. Registro de benchmarks e regra de idade

Benchmark de mercado é um número de terceiros (CTR médio de um setor,
custo por lead de uma plataforma). Ele só é evidência quando vem do
registro de benchmarks do cliente, no formato de
`studio/templates/benchmark-register.template.md`, com o `state` do
registro igual a `approved`. O caminho concreto do registro é definido
pelo Vertical; a sugestão é `analytics/benchmarks.yaml`.

- A idade é contada entre o `as_of` do dado e a data de referência da
  checagem.
- Menos de 60 dias: vale. De 60 a 119: vale, com aviso. 120 ou mais:
  bloqueia.
- Uma entrada sem `as_of` é tratada como desconhecida.
- Renovar um benchmark vencido exige fonte nova e `as_of` novo. Mudar só
  a data é proibido.
- Estimativas de ferramentas de terceiros não entram no registro.

## 6. Julgamento do agente

Depois da checagem mecânica, o agente julga cada linha do registro de
afirmações:

| Julgamento | Quando | Efeito |
|---|---|---|
| `supported` | a citação sustenta o tipo de afirmação | nenhum |
| `insufficient` | há citação, mas ela não basta (uma generalização apoiada num único trecho; um item `client-supplied` usado acima de `INDICATES`) | bloqueia com `CLAIM_JUDGMENT_INSUFFICIENT` |
| `not_a_claim` | falso positivo do detector; exige motivo escrito | a linha vai para a seção própria, para o humano ver |

`not_a_claim` é a única forma de neutralizar um veredito mecânico sem
mudar o texto. Um `UNSUPPORTED` verdadeiro só se resolve com fonte nova,
reescrita ou movendo a afirmação para as suposições, e rodando a
checagem de novo. Na nova rodada, julgamentos de afirmações com o mesmo
texto normalizado são mantidos; afirmações alteradas voltam sem
julgamento.

## 7. O que a checagem nunca faz

- Não edita o deliverable.
- Não aprova o deliverable nem o registro de afirmações.
- Não apaga uma afirmação em silêncio.
- Não aceita estimativas de ferramentas de terceiros como benchmark.
