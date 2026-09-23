---
id: competitive-evidence-discipline
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [competitive-source-capture, competitive-brief]
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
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
  access_note: "<como foi acessada; barreiras encontradas>"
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
