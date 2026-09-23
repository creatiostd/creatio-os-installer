---
# SKILL frontmatter — `id` is the Skill (procedure); `realizes_capability`
# is the Capability and must equal this directory name (PO3 reads the
# directory name via studio/MANIFEST.yaml capability_families.skills.files).
id: competitive-source-capture
realizes_capability: competitive-source-capture
applies_to_method: competitive-evidence-discipline
version: "0.1.0-experimental"
purpose: >
  Capturar, para os concorrentes informados pelo operador, um corpus
  congelado de trechos de fontes públicas e de material fornecido pelo
  cliente, com proveniência por fonte. Não analisa, não descobre
  concorrentes, não contorna barreiras de acesso. Cliente-agnóstico e
  vertical-agnóstico.
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: competitive-corpus
deliverable_template: studio/templates/competitive-corpus.template.md
input_kind: competitor-set
source: "studio:skills/competitive-source-capture"
tool_capabilities:
  - tool_id: web-research
    class: research
    # Busca e leitura de páginas públicas, somente leitura. O tool_id
    # concreto é vinculado pelo Vertical consumidor. Sem ferramenta
    # vinculada e autenticada: RESEARCH_CAPABILITY_UNAVAILABLE.
# Concrete Vertical binding (state-machine ref, write location, output
# path, connector credentials) is OWNED by the consuming Vertical — see
# W6 bindings layer.
---

# Competitive Source Capture — framework operacional da Skill

Esta Skill realiza a Capability `competitive-source-capture`. Ela produz
o corpus que a Skill `competitive-brief` analisa depois do checkpoint
humano. A disciplina de evidência está em
`studio/methods/competitive-evidence-discipline.md`.

## 1. Inputs (do Work)

- **Conjunto de concorrentes** — obrigatório: 1..N itens `{name, domain}`.
- **Data de referência** (ISO8601) — obrigatória.
- **Escopo** — obrigatório: superfícies dentro do escopo (site, blog,
  rede social pública, vagas publicadas) e as explicitamente fora.
- **Pesquisa do cliente** — opcional: arquivos ou notas, registrados
  com `origin: client-supplied`.

## 2. Framework operacional

1. Verificar os inputs. Sem conjunto de concorrentes, parar com
   `COMPETITOR_SET_MISSING`. A Skill nunca escolhe concorrentes.
2. Resolver uma ferramenta `class: research` vinculada e autenticada.
   Sem ela, parar a captura ao vivo com `RESEARCH_CAPABILITY_UNAVAILABLE`.
   O operador pode então anexar capturas manuais no formato do corpus
   (`captured_by: manual`); o restante do fluxo não muda.
3. Para cada concorrente × superfície do escopo, capturar fontes. Cada
   fonte registra `source_id`, `competitor`, `url`, `captured_at`,
   `origin: public`, `access_note`, `captured_by` e um `excerpt` curto
   do trecho relevante — nunca a página inteira.
4. Uma fonte que falha (erro, paywall, login, bloqueio geográfico) vai
   para "Fontes não capturadas" com o motivo (`SOURCE_CAPTURE_FAILED`,
   por fonte, não bloqueante). Barreiras de acesso nunca são contornadas.
5. Registrar os itens da pesquisa do cliente com `origin: client-supplied`,
   `supplied_by`, `supplied_at` e o trecho.
6. Concorrentes notados de passagem e não listados pelo operador vão
   para "Concorrentes sugeridos, não incluídos". Nunca são capturados.
7. Escrever o corpus com `state: draft`. Ele é o insumo do checkpoint 1.

## 3. Códigos de bloqueio

| Código | Bloqueia | Ação do operador |
|---|---|---|
| `COMPETITOR_SET_MISSING` | captura inteira | informar os concorrentes |
| `RESEARCH_CAPABILITY_UNAVAILABLE` | captura ao vivo | autorizar uma ferramenta de pesquisa ou anexar capturas manuais |
| `SOURCE_CAPTURE_FAILED` | apenas a fonte | nenhuma; a falha fica registrada |

## 4. O que esta Skill não faz

- Não analisa nem interpreta: isso é da Skill `competitive-brief`.
- Não descobre concorrentes.
- Não contorna barreiras de acesso nem guarda páginas inteiras.
- Não aprova o próprio corpus.

## 5. Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
