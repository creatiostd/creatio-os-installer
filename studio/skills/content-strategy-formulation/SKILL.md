---
id: content-strategy-formulation
version: "0.4.0-experimental"
purpose: >
  Traduzir estratégia de marca/marketing/comunicação já aprovada em temas e pautas
  para um período específico (mês, ou escopo de campanha), sem redefinir pilares
  editoriais duráveis nem a estratégia de marca, marketing ou comunicação.
applies_to_agents: [content-strategist]
changelog:
  - version: "0.4.0-experimental"
    date: "2026-09-23"
    change: >
      O briefing do período trazido pelo cliente passa a ser classificado
      em stone / opinion / diretriz conforme `client-input-discipline` e
      registrado no `client-input-register` (passo 2). Somente uma stone
      do registro pode ser citada como evidência de tema (passo 4). O
      `themes.md` passa a ser escrito como `view: v1` (passo 6), e o novo
      passo 7 (modo validação) escreve a `view: v2` e a Matriz Two-Views.
      O contexto aprovado não muda.
    issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      O passo 2 passa a ler a seção 5 (Lacunas de conteúdo) do
      competitive-brief aprovado mais recente (não bloqueante; briefs em
      rascunho são ignorados; ausência declarada em "Suposições e lacunas
      assumidas"). O passo 3 explicita que lacunas competitivas nunca
      criam nem removem pilares. O passo 4 aceita uma lacuna como
      evidência citável no formato `brief:{reference_date}#gap-{n}`.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
  - version: "0.2.0-experimental"
    date: "2026-09-22"
    change: >
      Fecha o loop de performance. O passo 2 passa a ler o
      `performance-insights` aprovado mais recente em `analytics/` (não
      bloqueante; insights em rascunho são ignorados; ausência ou
      defasagem declaradas em "Suposições e lacunas assumidas"). O passo 4
      aceita um insight aprovado como evidência citável, nunca como única
      evidência quando a confiança é baixa. O passo 3 explicita que
      insights nunca criam nem removem pilares. Nenhum outro passo muda.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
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
   Em `analytics/`, usar somente o `performance-insights` mais recente com `state: approved`;
   insights em `draft` são ignorados. Se não houver insights aprovados, ou se o mais
   recente não for do período imediatamente anterior, declarar isso em "Suposições e
   lacunas assumidas".
   Ler também a seção 5 (Lacunas de conteúdo) do `competitive-brief` mais recente com `state: approved`,
   se existir; briefs em `draft` são ignorados e a ausência ou a defasagem (data de referência do brief anterior ao período) são declaradas em "Suposições e lacunas assumidas".
   Se o cliente trouxer um briefing do período, classificar cada afirmação em `stone` / `opinion` / `diretriz`
   conforme `studio/methods/client-input-discipline.md` e escrevê-las no `client-input-register` com
   `state: draft`. O contexto aprovado do passo 1 não é reclassificado.
   O registro nasce com `validacao_cliente: pendente`; se não houver briefing mas houver
   validação (passo 7), o registro é criado no passo 7.
3. A partir dos pilares editoriais duráveis (`strategy/content-pillars.md`, aprovado),
   selecionar quais se aplicam neste período específico e traduzir cada um em 1-3 temas
   ou pautas concretas do período — o tema é sempre uma instância temporária de um
   pilar durável, nunca um pilar novo. Insights de performance nunca criam nem removem
   pilares: um sinal `revisar` sobre um pilar vira um item em "Suposições e lacunas
   assumidas", sinalizado para revisão estratégica — o content-strategist não age sobre ele.
   Lacunas competitivas nunca criam nem removem pilares: uma lacuna só pode orientar a
   escolha de tema dentro de um pilar já aprovado.
4. Para cada tema, declarar: a qual pilar durável ele se conecta, qual objetivo de
   `strategy/objectives.md` ele serve, e qual evidência (documento de contexto ou dado
   com fonte) sustenta a escolha — nunca um tema sem rastreabilidade a pilar e a fonte.
   Um insight aprovado pode ser citado como evidência no formato
   `insight:{period}#{pillar_id}`. Um insight de confiança `baixa` nunca é a única evidência
   de um tema: precisa vir acompanhado de um documento de contexto aprovado.
   Uma lacuna do brief aprovado pode ser citada como evidência no formato
   `brief:{reference_date}#gap-{n}`, preservando o nível de incerteza atribuído no brief.
   Somente uma `stone` do registro pode ser citada como evidência, no formato `in-NN`;
   uma `opinion` nunca é evidência de tema e vai para "Suposições e lacunas assumidas";
   uma `diretriz` restringe a seleção de temas e canais.
5. Selecionar quais canais (`target_channels`, parâmetro de instância) recebem qual
   tema, dimensionando ao que o histórico de `channels/*` (se existir) sugerir como
   volume sustentável.
6. Escrever o resultado em `themes.md` (o path concreto é definido pelo Vertical que
   consome este skill) com `state: draft` e `view: v1`, preencher `proposal_v1` no registro —
   este artefato é o insumo do checkpoint de aprovação de conteúdo antes de qualquer trabalho
   criativo começar.
7. **Modo validação** — somente quando existe feedback do cliente sobre a v1. Classificar o
   feedback como novos `in-NN` no registro, escrever o `themes.md` validado com `state: draft` e
   `view: v2` como artefato separado (a v1 nunca é sobrescrita), preencher `proposal_v2` no
   registro, marcar `validacao_cliente: realizada` e preencher a seção 3 do registro (Matriz
   Two-Views) seguindo as regras da matriz do template. Sem validação, o registro declara
   `validacao_cliente: nao-realizada` e a v1 vai sozinha para o checkpoint.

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
view: v1                                     # v1 | v2 (client-input-discipline Two-Views)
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
- Evidência/racional: <fonte citável: documento de contexto, insight:{period}#{pillar_id}, brief:{reference_date}#gap-{n} ou in-NN (somente stone)>
- Canais: <subconjunto de target_channels>

## Suposições e lacunas assumidas
- <declarar explicitamente o que não pôde ser confirmado pelo contexto disponível>
```

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always` — nenhum `themes.md` é promovido com linha da Matriz Two-Views sem decisão humana.
