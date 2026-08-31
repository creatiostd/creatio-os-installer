---
id: creative-direction
version: "0.1.0-experimental"
purpose: >
  Traduzir os temas do período (já aprovados) em direção criativa concreta — conceito,
  tom visual/verbal, estratégia de hooks — que orienta a produção por canal.
applies_to_agents: [creative-director]
state_machine_ref: "_creatio-core/state-machines/monthly-content-planning.state-machine.yaml"
write_location: "projects/monthly-planning/{period}/_working/{run_id}/"
output_artifact: "creative-brief.md"
preconditions: ["themes.md@working@approved (this run)"]
---

## Framework operacional

1. Ler `projects/monthly-planning/{period}/_working/{run_id}/themes.md` — só
   prosseguir se `state: approved` (promovido pelo checkpoint
   `kind: content-approval`). Se ainda `draft`, parar e sinalizar que o checkpoint
   de conteúdo não ocorreu.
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
5. Escrever `projects/monthly-planning/{period}/_working/{run_id}/creative-brief.md`
   com `state: draft`. Este artefato não tem checkpoint próprio neste workflow —
   ele é promovido a `approved` junto com `pieces/*` e `review.md` no checkpoint
   final (`kind: delivery-approval`), como pacote único do período.

## Estrutura mínima de `creative-brief.md`

```yaml
---
state: draft
version: 1
approved_at: null
approved_by: null
source: "squad:monthly-content-planning"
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
