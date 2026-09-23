---
id: claim-ledger
version: "0.1.0-experimental"
artifact_family: evidence-ledger
deliverable_type: claim-ledger
output_skill: claim-verification
# Skeleton of the claim ledger written by `creatio-os claims check` and
# judged by the quality-reviewer. Storage location is owned by the
# consuming Vertical; the CLI default is `<deliverable>.claims.md`.
---

# Claim Ledger — template

Este é um template. O registro de afirmações é gerado pelo comando
`creatio-os claims check` e segue o Method
`studio/methods/claim-verification-discipline.md`. Ele nasce em `draft`.
O agente preenche a coluna `julgamento` e, com o registro limpo, passa o
`state` a `proposed` e o anexa ao checkpoint humano.

## Frontmatter do registro

```yaml
state: draft                 # draft | proposed
deliverable_ref: "<caminho>"
deliverable_sha256: "<hash>"
as_of: "<ISO date>"
benchmarks_ref: null
corpus_ref: null
generated_by: "creatio-os claims check"
summary: { claims: 0, blocking: 0, warnings: 0, not_a_claim: 0 }
claim_keys: {}               # clm-NNN → chave do texto normalizado, usada na re-execução
```

Se o `deliverable_sha256` não bate com o texto entregue, o registro está
vencido (`CLAIM_LEDGER_STALE`) e a checagem roda de novo.

## Bloqueios

<Uma linha por afirmação que bloqueia: `clm-NNN`, código, trecho.
"Nenhum." quando vazio.>

## Avisos

<Uma linha por `BENCHMARK_AGING`: `clm-NNN`, benchmark e idade.
"Nenhum." quando vazio.>

## Afirmações

| id | trecho | tipos | citação | veredito | julgamento | nota |
|---|---|---|---|---|---|---|
| clm-001 | <trecho, até 200 caracteres> | number | src-001 | CITED | supported | |

A coluna `julgamento` recebe `supported`, `insufficient` ou
`not_a_claim — <motivo>`. O motivo é obrigatório para `not_a_claim`.

## Descartadas como not_a_claim

<Uma linha por afirmação descartada: `clm-NNN` e o motivo. "Nenhum."
quando vazio.>
