---
id: competitive-corpus
version: "0.2.0-experimental"
artifact_family: evidence-corpus
deliverable_type: competitive-corpus
output_skill: competitive-source-capture
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      O escopo ganha max_sources_per_competitor (padrão 10) e "Fontes não
      capturadas" passa a aceitar o motivo limite de volume.
    issue: "tavily research binding design spec (docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md)"
# Skeleton of the frozen evidence corpus written by the capture phase.
# The analysis phase reads ONLY a corpus that a human has approved at
# checkpoint 1. Storage location is owned by the consuming Vertical.
---

# Competitive Corpus — template

Este é um template. A forma abaixo é obrigatória em todo corpus; o
conteúdo segue o Method `studio/methods/competitive-evidence-discipline.md`.
O corpus nasce em `draft` e só é promovido a `approved` por decisão
humana no checkpoint 1.

## Frontmatter do corpus

```yaml
id: competitive-corpus
state: draft
reference_date: "<ISO8601>"
competitors:
  - name: "<nome>"
    domain: "<domínio>"
scope:
  in: [site, blog, social-publico, vagas]
  out: []
  max_sources_per_competitor: 10
approved_at: null
approved_by: null
source: "studio:skills/competitive-source-capture"
```

## 1. Escopo e concorrentes

<Concorrentes informados pelo operador, data de referência, superfícies
dentro e fora do escopo.>

## 2. Fontes

<Um item por fonte, no formato da seção 4 do Method: `source_id`,
`competitor`, `url`, `captured_at`, `origin`, `access_note` (operação e consulta),
`captured_by` (ou `supplied_by`/`supplied_at`) e `excerpt` curto.>

## 3. Fontes não capturadas

<Uma linha por fonte que falhou: concorrente, URL, motivo
(`SOURCE_CAPTURE_FAILED`: erro, paywall, login, bloqueio geográfico).
Excedente do limite: uma linha por concorrente com o motivo `limite de volume`, a contagem e as superfícies afetadas.>

## 4. Concorrentes sugeridos, não incluídos

<Concorrentes notados durante a captura que o operador não listou. Não
são capturados nem analisados sem inclusão explícita do operador.>
