---
id: competitive-evidence-discipline
version: "0.2.0-experimental"
scope: studio-method
applies_to_skills: [competitive-source-capture, competitive-brief]
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Adiciona a §5.1 (captura com ferramenta ao vivo): search só localiza
      URLs, extract é a única operação que gera item do corpus, map/crawl
      ficam no domínio listado, research é proibido, e falhas nunca são
      contornadas por cache, arquivo da web, espelho ou proxy.
    issue: "tavily research binding design spec (docs/superpowers/specs/2026-09-23-tavily-research-binding-design.md)"
# A Studio Method is the discipline that justifies a Skill's steps. This
# one governs evidence about third parties (competitors): where it may
# come from, how it is frozen before analysis, and how far each claim
# may go. It reuses the four-level uncertainty model of
# public-source-brand-assessment, adapted to a captured corpus.
---

# Disciplina de evidência competitiva

## 1. Propósito

Afirmações sobre concorrentes são afirmações sobre terceiros, feitas a
partir de fontes que o cliente não controla. Este Method define de onde
essa evidência pode vir, como ela é congelada num corpus antes de
qualquer análise e até onde cada afirmação pode ir. Ele se aplica à
captura (`competitive-source-capture`) e à análise (`competitive-brief`).

## 2. Origens de evidência

| Origem | O que é | Teto de certeza sobre o concorrente |
|---|---|---|
| `public` | Trecho capturado de uma superfície pública (site, blog, rede social pública, vaga publicada, página de terceiros de acesso livre) | `OBSERVED` |
| `client-supplied` | Material fornecido pelo cliente: notas, battlecards, relatos de negócios perdidos, estudos próprios | `INDICATES` |

**Regra de teto:** uma afirmação sobre um concorrente sustentada apenas
por itens `client-supplied` nunca fica acima de `INDICATES`. É o relato
do cliente sobre o concorrente, não uma observação do concorrente.

**Regra de contradição:** quando um item `client-supplied` contradiz um
item `public`, a contradição é registrada como tensão no brief. Nenhuma
das duas versões é escolhida silenciosamente.

Estimativas de ferramentas de terceiros (tráfego, backlinks, audiência
estimada) não são uma origem aceita nesta versão.

## 3. Níveis de incerteza

| Nível | Quando usar |
|---|---|
| `OBSERVED` | O trecho do corpus mostra diretamente o que é afirmado |
| `SUGGESTS` | Dois ou mais trechos independentes apontam na mesma direção, sem afirmá-la diretamente |
| `INDICATES` | Um único trecho, ou apenas itens `client-supplied`, apontam na direção |
| `CANNOT_BE_DETERMINED_FROM_CORPUS` | O corpus não permite responder; a pergunta vai para Incertezas |

Toda afirmação interpretativa do brief carrega exatamente um destes
níveis, junto com os `source_id` que a sustentam.

## 4. Formato do corpus

Cada fonte do corpus é um item com os campos:

```yaml
- source_id: "src-001"          # único dentro do corpus
  competitor: "<nome>"
  url: "<URL ou caminho de acesso>"
  captured_at: "<ISO8601>"
  origin: public                 # public | client-supplied
  access_note: "<operação e consulta, se houver (ex.: search \"<consulta>\" → extract); barreiras encontradas>"
  captured_by: "tool:<tool_id>"  # tool:<tool_id> | manual
  excerpt: >
    <trecho curto e relevante — nunca a página inteira>
```

Itens `client-supplied` trocam `captured_by` por `supplied_by` e
`supplied_at`, mantendo os demais campos.

## 5. Regras de captura

- Nunca contornar paywall, login, bloqueio geográfico ou qualquer
  barreira de acesso. A fonte vai para "Fontes não capturadas" com o
  motivo.
- Guardar apenas trechos curtos e relevantes, nunca páginas inteiras.
- `captured_at` é a data de recuperação pela ferramenta ou a data da
  captura manual pelo operador.
- A captura nunca descobre concorrentes por conta própria. Concorrentes
  notados de passagem vão para "Concorrentes sugeridos, não incluídos".

### 5.1 Captura com ferramenta ao vivo

Vale para qualquer ferramenta `class: research`. A tabela usa as operações do plugin `tavily`, a ferramenta declarada pela Skill `competitive-source-capture`.

| Operação | Uso permitido |
|---|---|
| `search` | Apenas localizar URLs dentro do escopo, com a consulta restrita ao domínio listado quando a superfície é do próprio concorrente. Snippets e respostas geradas pela busca nunca são evidência. |
| `extract` | `extract` é a única operação que gera item do corpus: trecho curto do conteúdo extraído, `captured_by: tool:<tool_id>`, `captured_at` igual ao momento da recuperação. |
| `map` / `crawl` | Apenas listar URLs candidatas no domínio listado do concorrente e nas superfícies do escopo; nunca seguir links para fora desse domínio. O conteúdo das páginas percorridas nunca é evidência: cada URL candidata só vira item via `extract`. |
| `research` | Proibido: sintetiza e interpreta, e pode trazer concorrentes não listados. |

- `access_note` registra a operação usada e, para URLs localizadas por busca, a consulta.
- Extração vazia ou bloqueada é `SOURCE_CAPTURE_FAILED`; nunca tentar de novo por cache, arquivo da web, espelho ou proxy para alcançar o que a origem bloqueia.
- Concorrentes que aparecem nos resultados sem estar na lista do operador vão para "Concorrentes sugeridos, não incluídos".
- Páginas públicas de terceiros (imprensa, avaliações) só entram quando sua superfície está no escopo, via `extract`.
- No máximo `max_sources_per_competitor` fontes por concorrente (padrão 10); as excedentes vão para "Fontes não capturadas" com o motivo `limite de volume`.
- A seleção distribui as fontes entre as superfícies do escopo, na ordem em que o escopo as lista. Fontes que falham não contam para o limite.
- O excedente é registrado em uma única linha por concorrente, com a contagem e as superfícies afetadas, não uma linha por URL.

## 6. O que a análise não pode inferir

- Estratégia interna ou motivações do concorrente.
- Dados financeiros não divulgados publicamente.
- Recepção do público (engajamento, satisfação) a partir de conteúdo
  publicado.
- Causalidade a partir de frequência ("publica muito sobre X, logo X
  funciona").
- Qualquer coisa posterior à data de referência do corpus.

## 7. Disciplina de saída

O brief contém observações, interpretações com nível declarado, tensões,
incertezas e perguntas. Ele nunca contém recomendações: lacunas são
descritas como observação ("nenhum concorrente do corpus publica X"),
nunca como prescrição ("o cliente deveria publicar X"). A decisão é
sempre humana, nos consumidores do brief aprovado.
