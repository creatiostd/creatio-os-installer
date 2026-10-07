---
# SKILL frontmatter — `id` is the Skill (procedure); `realizes_capability`
# is the Capability and must equal this directory name (PO3 reads the
# directory name via studio/MANIFEST.yaml capability_families.skills.files).
id: competitive-source-capture
realizes_capability: competitive-source-capture
applies_to_method: competitive-evidence-discipline
version: "0.2.0-experimental"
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
  - tool_id: tavily
    class: research
    # Busca e extração de páginas públicas, somente leitura, pelo plugin
    # tavily. Um Vertical consumidor pode vincular outra ferramenta
    # class: research, que segue as mesmas regras (Method §5.1). Sem
    # ferramenta vinculada e autenticada: RESEARCH_CAPABILITY_UNAVAILABLE.
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Vincula a ferramenta concreta tavily (class: research) no lugar da
      genérica web-research, submete a captura ao vivo ao Method §5.1
      (search só localiza, extract é a única origem de item, research
      proibido) e adiciona o limite max_sources_per_competitor (padrão 10).
    issue: "tavily research binding design spec (docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md)"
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
  Opcional: `max_sources_per_competitor` (padrão 10).
- **Pesquisa do cliente** — opcional: arquivos ou notas, registrados
  com `origin: client-supplied`.

## 2. Framework operacional

1. Verificar os inputs. Sem conjunto de concorrentes, parar com
   `COMPETITOR_SET_MISSING`. A Skill nunca escolhe concorrentes.
2. Resolver uma ferramenta `class: research` vinculada e autenticada.
   A ferramenta `tavily` só está disponível com o plugin `tavily` habilitado e a chave `TAVILY_API_KEY` configurada pelo operador no ambiente.
   A chave nunca fica no repositório e o agente nunca a pede.
   Sem ferramenta disponível, parar a captura ao vivo com `RESEARCH_CAPABILITY_UNAVAILABLE`.
   O operador pode então anexar capturas manuais no formato do corpus
   (`captured_by: manual`); o restante do fluxo não muda.
3. Para cada concorrente × superfície do escopo, capturar fontes. Cada
   fonte registra `source_id`, `competitor`, `url`, `captured_at`,
   `origin: public`, `access_note`, `captured_by` e um `excerpt` curto
   do trecho relevante — nunca a página inteira.
   A captura ao vivo segue a seção 5.1 do Method.
   No máximo `max_sources_per_competitor` fontes por concorrente (padrão 10); as excedentes vão para "Fontes não capturadas" com o motivo `limite de volume`.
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
| `RESEARCH_CAPABILITY_UNAVAILABLE` | captura ao vivo | habilitar o plugin `tavily` e configurar `TAVILY_API_KEY` no ambiente (ou vincular outra ferramenta `class: research`), ou anexar capturas manuais |
| `SOURCE_CAPTURE_FAILED` | apenas a fonte | nenhuma; a falha fica registrada |

## 4. O que esta Skill não faz

- Não analisa nem interpreta: isso é da Skill `competitive-brief`.
- Não descobre concorrentes.
- Não contorna barreiras de acesso nem guarda páginas inteiras.
- Não aprova o próprio corpus.
- Não usa relatório autônomo de pesquisa (`research`) nem trata snippet ou resposta de busca como evidência.

## 5. Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
