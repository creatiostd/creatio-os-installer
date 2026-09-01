---
id: content-strategy-formulation
version: "0.1.0-experimental"
purpose: >
  Traduzir estratégia de marca/marketing/comunicação já aprovada em temas e pautas
  para um período específico (mês, ou escopo de campanha), sem redefinir pilares
  editoriais duráveis nem a estratégia de marca, marketing ou comunicação.
applies_to_agents: [content-strategist]
# Concrete Vertical binding (state-machine ref, write location, output path)
# is OWNED by the consuming Vertical — see W6 bindings layer. Studio
# does not encode any specific Vertical's state machine, run, or path.
---

## Framework operacional

1. Ler o contexto canônico aprovado do projeto: `brand/context.md`, `brand/audience.md`,
   `brand/positioning.md`, `brand/messaging.md`, `brand/voice.md`,
   `strategy/marketing-strategy.md`, `strategy/communication-strategy.md`,
   `strategy/objectives.md`, `strategy/content-pillars.md`. Se qualquer um destes não
   estiver `state: approved`, parar e sinalizar exatamente quais faltam — nunca seguir
   com contexto não aprovado ou inventar equivalente.
2. Ler contexto complementar, se existir (não bloqueia se ausente): `analytics/*` e
   `channels/{canal}/*` (histórico e particularidades de cada canal já ativo).
3. A partir dos pilares editoriais duráveis (`strategy/content-pillars.md`, aprovado),
   selecionar quais se aplicam neste período específico e traduzir cada um em 1-3 temas
   ou pautas concretas do período — o tema é sempre uma instância temporária de um
   pilar durável, nunca um pilar novo.
4. Para cada tema, declarar: a qual pilar durável ele se conecta, qual objetivo de
   `strategy/objectives.md` ele serve, e qual evidência (documento de contexto ou dado
   com fonte) sustenta a escolha — nunca um tema sem rastreabilidade a pilar e a fonte.
5. Selecionar quais canais (`target_channels`, parâmetro de instância) recebem qual
   tema, dimensionando ao que o histórico de `channels/*` (se existir) sugerir como
   volume sustentável.
6. Escrever o resultado em `themes.md` (o path concreto é definido pelo Vertical que
   consome este skill) com `state: draft` — este artefato é o insumo do checkpoint de
   aprovação de conteúdo antes de qualquer trabalho criativo começar.

## Estrutura mínima de `themes.md`

```yaml
---
id: themes
state: draft
version: 1
created_at: "{ISO8601}"
generated_by: "agent:content-strategist"   # concrete agent identity comes from the Vertical binding
run_ref: "run::{period}::{run_id}"          # concrete run identity comes from the Vertical binding
instance_ref: "instance::{vertical}::period::{period}"   # vertical slug comes from the binding
build_ref: "build::sha256:{build_ref}"
period: "{period}"
approved_at: null
approved_by: null
content_approval_ref: null
source: "studio:skills/content-strategy-formulation"     # authorship source, not a vertical
supersedes: null
---
```

```markdown
# Temas do período — {period}

## Tema 1
- Pilar durável: <referência a strategy/content-pillars.md>
- Objetivo: <referência a strategy/objectives.md>
- Evidência/racional: <fonte citável>
- Canais: <subconjunto de target_channels>

## Suposições e lacunas assumidas
- <declarar explicitamente o que não pôde ser confirmado pelo contexto disponível>
```

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
