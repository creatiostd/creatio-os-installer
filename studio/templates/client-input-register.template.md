---
id: client-input-register
version: "0.1.0-experimental"
artifact_family: strategy-intake
deliverable_type: client-input-register
output_skill: brand-strategy-formulation   # also written by content-strategy-formulation
# Skeleton of the client input register: every client statement
# classified as stone / opinion / diretriz, the research questions it
# raised and, after client validation, the Two-Views matrix. Normative
# rules: `studio/methods/client-input-discipline.md`. Storage location is
# owned by the consuming Vertical.
---

# Client Input Register — template

Este é um template. A forma abaixo é obrigatória em todo registro; o
conteúdo segue o Method `studio/methods/client-input-discipline.md`.
O registro nasce em `draft` e só é promovido por decisão humana no
checkpoint da proposta.

## Frontmatter do registro

```yaml
id: client-input-register
state: draft
subject: "<marca ou projeto>"
applies_to: brand-strategy-formulation   # ou content-strategy-formulation
validacao_cliente: pendente              # pendente | realizada | nao-realizada
proposal_v1: "<referência da proposta v1>"
proposal_v2: null
approved_at: null
approved_by: null
source: "studio:skills/<skill que gerou>"
```

## 1. Inputs classificados

<Uma linha por afirmação do cliente.>

| Campo | Valores |
|---|---|
| `id` | `in-01`, `in-02`… |
| `afirmacao` | texto do cliente, resumido fielmente |
| `classe` | `stone` \| `opinion` \| `diretriz` |
| `fonte` | obrigatória para `stone`; vazia nas demais |
| `destino` | `evidencia` \| `suposicao` \| `pergunta-pesquisa` \| `restricao` |
| `motivo_rebaixamento` | preenchido quando uma `stone` virou `opinion` |
| `corrigido_por` | operador que corrigiu a classificação, se houve |

## 2. Perguntas de pesquisa

<Uma linha por opinion testável: a pergunta, o `in-NN` de origem e a
fonte que a resolveria.>

## 3. Matriz Two-Views

<Preenchida somente depois da v2. Uma linha por divergência entre v1 e v2.>

| Campo | Valores |
|---|---|
| `id` | `div-01`, `div-02`… |
| `secao` | seção da proposta (posicionamento, público, proposta de valor, tema…) |
| `v1` | o que a v1 diz, resumido |
| `v2` | o que a v2 diz, resumido |
| `inputs_origem` | ids `in-NN` que causaram a divergência |
| `acao_sugerida` | `manter-v1` \| `adotar-v2` \| `pesquisar` \| `refazer-secao` |
| `justificativa` | por que o agente sugere essa ação |
| `decisao_humana` | `null` até o checkpoint |
| `decidido_por` | `null` até o checkpoint |
| `decidido_em` | `null` até o checkpoint |

### Regras da matriz

1. Uma divergência causada **somente por opinions** nunca é sugerida como `adotar-v2`: o agente sugere `pesquisar` ou `manter-v1`. Se o humano adotar a v2 mesmo assim, a opinion é registrada como **Suposição aceita**, nunca como evidência.
2. Uma divergência causada por uma **stone nova** ou por uma **diretriz** pode ser sugerida como `adotar-v2`.
3. Enquanto houver linha com `decisao_humana` nula, ou decidida como `pesquisar` ou `refazer-secao`, nenhuma proposta é promovida a `approved`; `pesquisar` e `refazer-secao` abrem um novo ciclo.
4. v1 e v2 sem divergências geram a matriz vazia com a nota "sem divergências"; a matriz nunca é omitida depois que a v2 existe.
