---
id: creative-direction
version: "0.1.0-experimental"
purpose: >
  Traduzir os temas do período (já aprovados) em direção criativa concreta — conceito,
  tom visual/verbal, estratégia de hooks — que orienta a produção por canal.
applies_to_agents: [creative-director]
# Concrete Vertical binding (state-machine ref, write location, output path)
# is OWNED by the consuming Vertical — see W6 bindings layer. Studio
# does not encode any specific Vertical's state machine, run, or path.
preconditions: ["themes.md@working@approved (this run)"]
---

## Framework operacional

1. Ler o `themes.md` produzido pelo skill `content-strategy-formulation` (o path
   concreto é definido pelo Vertical que consome este skill) — só prosseguir se
   `state: approved` (promovido pelo checkpoint de aprovação de conteúdo). Se ainda
   `draft`, parar e sinalizar que o checkpoint de conteúdo não ocorreu.
2. Ler `design-system/*.md` (colors, typography, composition, foundations, photography,
   visual-language) e `brand/voice.md`. Quando algum desses estiver vazio mesmo que
   `approved` (ou seja, aprovado como "ainda não definido"), declarar explicitamente que
   não existe diretriz visual prévia em vez de presumir uma — nunca inventar identidade
   visual não aprovada.
3. Para cada tema aprovado, definir: o conceito criativo (ideia central que amarra as
   peças), qual variação de tom se aplica (dentro do que `brand/voice.md` permite), e a
   estratégia de hook (o que faz alguém parar de rolar/ler) — sem ainda escrever a
   peça final por canal.
4. Documentar o racional de cada decisão criativa citando o tema/pilar/documento de
   contexto que a sustenta.
5. Escrever `creative-brief.md` (path concreto definido pelo Vertical) com
   `state: draft`. Este artefato não tem checkpoint próprio neste workflow —
   ele é promovido a `approved` junto com as peças e o review no checkpoint
   final, como pacote único do período.

## Estrutura mínima de `creative-brief.md`

```yaml
---
state: draft
version: 1
approved_at: null
approved_by: null
source: "studio:skills/creative-direction"   # authorship source, not a vertical
supersedes: null
---
```

```markdown
# Direção criativa — {period}

## Sistema visual
<citar design-system/* usados, ou declarar ausência de diretriz prévia>

## Por tema
### <tema>
- Conceito criativo:
- Tom aplicado (referência a brand/voice.md):
- Estratégia de hook:
- Racional:
```

## Quality gates

- `context-grounded`
- `human-checkpoint-always`
