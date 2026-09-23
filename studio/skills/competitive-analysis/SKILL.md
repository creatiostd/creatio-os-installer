---
# SKILL frontmatter — `id` is the Skill (procedure); `realizes_capability`
# is the Capability and must equal this directory name.
id: competitive-brief
realizes_capability: competitive-analysis
applies_to_method: competitive-evidence-discipline
version: "0.1.0-experimental"
purpose: >
  Produzir um brief competitivo — perfil por concorrente, posicionamento
  comparado e lacunas de conteúdo — exclusivamente a partir de um
  competitive-corpus aprovado. Observa e interpreta com nível de incerteza
  declarado; nunca navega, nunca descobre concorrentes, nunca recomenda.
  Cliente-agnóstico e vertical-agnóstico.
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: competitive-brief
deliverable_template: studio/templates/competitive-brief.template.md
input_kind: competitive-corpus
source: "studio:skills/competitive-analysis"
# No tool_capabilities: this Skill never browses. The corpus is provided.
# Concrete Vertical binding is OWNED by the consuming Vertical — see W6
# bindings layer.
---

# Competitive Brief — framework operacional da Skill

Esta Skill realiza a Capability `competitive-analysis`. Ela lê apenas o
corpus produzido por `competitive-source-capture` e aprovado no
checkpoint 1, conforme `studio/methods/competitive-evidence-discipline.md`.

## 1. Framework operacional

1. Ler o corpus. Se ele não estiver `state: approved`, parar com
   `CORPUS_NOT_APPROVED`.
2. Ler o Method antes de qualquer afirmação interpretativa.
3. Por concorrente, escrever observações citando `source_id`, cada uma
   com um nível: `OBSERVED`, `SUGGESTS`, `INDICATES` ou
   `CANNOT_BE_DETERMINED_FROM_CORPUS`. Afirmações sustentadas apenas por
   itens `client-supplied` nunca passam de `INDICATES`.
4. Escrever o posicionamento comparado (proposta de valor,
   diferenciação, narrativa). Um mapa de posicionamento só usa eixos
   derivados do corpus, e cada posição cita fontes.
5. Escrever as lacunas de conteúdo: matriz tema × concorrente e matriz
   formato × concorrente, cada célula não vazia com `source_id`. Numerar
   as lacunas (`gap-1`, `gap-2`, …). Uma lacuna é uma observação
   ("nenhum concorrente do corpus publica X"), nunca uma prescrição.
6. Registrar em Tensões toda contradição entre `client-supplied` e
   `public`, sem escolher lado.
7. Listar as Incertezas (`CANNOT_BE_DETERMINED_FROM_CORPUS` e o efeito
   das fontes não capturadas) e as Próximas perguntas.
8. Escrever o brief com `state: draft`, com `corpus_ref` apontando para
   o corpus aprovado. Ele é o insumo do checkpoint 2.

## 2. Códigos de bloqueio

| Código | Bloqueia | Ação do operador |
|---|---|---|
| `CORPUS_NOT_APPROVED` | a análise inteira | aprovar o corpus no checkpoint 1 |

## 3. O que esta Skill não faz

- Não navega nem busca fontes; o corpus é fornecido.
- Não descobre concorrentes nem analisa concorrentes fora do corpus.
- Não recomenda, não pontua e não ranqueia concorrentes.
- Não trata a marca do próprio cliente como sujeito do brief.
- Não aprova o próprio brief.

## 4. Consumidores

O brief aprovado pode ser lido, de forma opcional e não bloqueante, por
`brand-strategy-formulation` (posicionamento) e por
`content-strategy-formulation` (seção 5, lacunas de conteúdo).

## 5. Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
