---
# SKILL frontmatter — semantic distinctions preserved against PO3.
#
# `id` is the SKILL id (the procedural framework). A Skill is one
# realization of a Capability. The Capability is the named competence;
# the Skill is the procedure that performs it.
#
# `realizes_capability` names the Capability this Skill realizes.
# The Capability id must equal the directory name in which this
# SKILL.md lives (PO3 reads the directory name as the Capability id
# via `studio/MANIFEST.yaml` `capability_families.skills.files`).
# See `src/product-operations/capabilityModel.js` and
# `src/product-operations/capabilityRegistry.js`.
#
# `applies_to_method` names the Method (Studio-level discipline) this
# Skill conforms to. The Method is distinct from both the Capability
# (named competence) and the Skill (procedure).
id: brand-strategy-formulation
realizes_capability: brand-strategy-formulation
applies_to_method: strategic-brand-development
version: "0.3.0-experimental"
purpose: >
  Formular estratégia de marca durável — diagnóstico estratégico, prioridade
  de audiência, diferenciação, proposta de valor, proposta de posicionamento
  e implicações de mensagem e voz — a partir de Contexto de marca já
  aprovado e, quando existir, de um brand-audit-report aprovado como
  evidência adicional (nunca obrigatória). A formulação produz uma
  PROPOSTA candidata; nunca decide, nunca se auto-aprova, nunca escreve
  diretamente no Contexto canônico.
applies_to_agents: [brand-strategist]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
source: "studio:skills/brand-strategy-formulation"
changelog:
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      Inputs do cliente deixam de ser evidência por origem: o novo passo 0
      os classifica em stone / opinion / diretriz conforme
      `client-input-discipline` e escreve o `client-input-register`.
      Somente stones são evidência; diretrizes são restrições; opinions
      viram suposições ou perguntas de pesquisa. A proposta passa a ser
      escrita como `view: v1`, e o novo passo 11 (modo validação) escreve a
      `view: v2` e a Matriz Two-Views quando há validação com o cliente.
    issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Passa a ler, de forma opcional e não bloqueante, o competitive-brief
      aprovado mais recente como evidência de posicionamento e
      diferenciação, preservando seus níveis de incerteza. Define o
      formato de citação `brief:{reference_date}#{section}` e exige
      Contexto aprovado junto de qualquer diferenciação sustentada apenas
      por item `INDICATES` do brief.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
# Concrete Vertical binding (state-machine reference, write location,
# output artifact, contract) is OWNED by the consuming Vertical — see W6
# bindings layer. Studio does not encode any specific Vertical's state
# machine, run, or path. This Skill is a Studio capability, usable by any
# Vertical that realizes `brand-strategy-formulation` — Capability !=
# Vertical (PO3). It is not intrinsically owned by any one Vertical.
---

# Brand Strategy Formulation — Skill operational framework

This file is the realization of the Capability `brand-strategy-formulation`
(see frontmatter `realizes_capability`). The Capability is the named
competence (translating approved brand context and, optionally,
evidence into a durable strategic direction); this Skill is the
procedural framework that performs it. PO3 reads the directory name
`brand-strategy-formulation` as the Capability id; the Skill id is the
frontmatter `id`.

## 1. When to invoke

Invoke this skill when a strategic brand-direction artifact is needed:
diagnosis, audience priority, differentiation, value proposition,
positioning proposal, or messaging/voice implications. This skill does
not run recurring content operations (themes, creative briefs,
channel pieces) — those are served by `content-strategy-formulation`,
`creative-direction`, and `multichannel-adaptation`, which sit
*downstream* of a strategy this skill may inform.

## 2. Inputs

- **Contexto canônico aprovado** (`brand/context.md`, `brand/audience.md`,
  `brand/positioning.md`, `brand/messaging.md`, `brand/voice.md`), quando
  já existir e estiver `state: approved`. Se ainda não existir — por
  exemplo, um cliente novo formulando a primeira estratégia de marca —
  a ausência não bloqueia a invocação; o skill declara explicitamente
  quais documentos de contexto estão ausentes e prossegue apenas com o
  que for evidência real (nunca inventa o conteúdo ausente).
- **brand-audit-report aprovado** (`state: approved`, produzido pelo
  skill `brand-assessment` / `public-brand-audit`) — **opcional**.
  Quando presente, é lido como evidência de apoio adicional (o que o
  sujeito torna público). Sua ausência nunca bloqueia esta formulação;
  este skill nunca exige `public-brand-audit` como pré-requisito.
- **competitive-brief aprovado** — **opcional**: o `competitive-brief` mais recente com `state: approved`.
  Produzido pelo skill `competitive-brief`. Lido como
  evidência de posicionamento e diferenciação relativos aos concorrentes.
  Briefs em `draft` são ignorados; sua ausência nunca bloqueia esta
  formulação.
- **Inputs do cliente** fornecidos pelo operador (briefing, decisões de
  negócio já tomadas, restrições declaradas) — classificados em `stone` /
  `opinion` / `diretriz` conforme `studio/methods/client-input-discipline.md`:
  somente stones são evidência, diretrizes são restrições obrigatórias e
  opinions nunca são evidência. Nunca inferidos.

Este skill nunca lê nem depende de dados específicos de um cliente que
não tenham sido fornecidos como Contexto aprovado ou como input do
cliente classificado no `client-input-register`. Nunca fabrica fatos de
negócio, dados de mercado ou pesquisa ausentes.

## 3. Framework operacional

0. **Classificar os inputs do cliente.** Cada afirmação do cliente vira
   uma linha `in-NN` do `client-input-register` (template
   `studio/templates/client-input-register.template.md`), classificada
   como `stone`, `opinion` ou `diretriz` conforme o Method
   `client-input-discipline`. O registro é escrito com `state: draft` e
   `validacao_cliente: pendente`.
1. **Ler o Contexto canônico aprovado disponível.** Registrar
   explicitamente qual dos cinco documentos de `brand/` está presente e
   aprovado, e qual está ausente — a ausência é um gap declarado, nunca
   um convite a inventar.
2. **Ler o brand-audit-report aprovado e o competitive-brief aprovado,
   se existirem.** Tratá-los como evidência de apoio (upstream,
   opcional), preservando suas categorias de observação/interpretação e
   o nível de incerteza atribuído — este skill não reclassifica uma
   interpretação como fato nem sobe o nível de um item do brief. Um item
   do brief é citado como `brief:{reference_date}#{section}`.
   Uma diferenciação sustentada apenas por item `INDICATES` do brief precisa citar
   também um documento de Contexto aprovado.
3. **Separar o que é evidência do que é interpretação.** Toda leitura
   direta de uma fonte (Contexto aprovado, brand-audit-report aprovado,
   competitive-brief aprovado, stone do registro (`in-NN`)) é **evidência**/**observação**. Qualquer
   inferência sobre o que essa evidência sugere é **interpretação**,
   e deve ser marcada como tal — nunca apresentada como fato.
4. **Registrar suposições explicitamente.** Quando a formulação precisar
   de uma premissa que não é sustentada por evidência disponível, essa
   premissa é uma **suposição** (assumption) e deve ser listada como tal,
   nunca silenciosamente incorporada ao diagnóstico como se fosse
   observação.
   Toda opinion de que a formulação precise entra como suposição citando
   seu `in-NN`; diretrizes entram como restrições, nunca como evidência.
5. **Sintetizar o diagnóstico estratégico** a partir das evidências e
   interpretações reunidas nos passos 1–3: o que a marca é hoje, para
   quem, e que tensões ou lacunas o Contexto/evidência revelam.
6. **Formular a prioridade de audiência e a diferenciação** — a partir do
   diagnóstico, nunca de preferência genérica de mercado não sustentada
   por evidência ou Contexto.
7. **Formular a proposta de valor e a proposta de posicionamento** — a
   síntese estratégica central deste skill. Esta é a **decisão
   estratégica** proposta (strategic decision): a escolha de direção que
   o skill está formulando e submetendo à revisão humana — nunca uma
   decisão já tomada e final.
8. **Derivar implicações de mensagem e de voz** a partir do posicionamento
   proposto — implicações, não a reescrita final de `brand/messaging.md`
   ou `brand/voice.md`.
9. **Registrar decisões não resolvidas** (unresolved decisions) — pontos
   em que a formulação identificou mais de um caminho estratégico
   plausível e não há evidência suficiente para escolher entre eles sem
   uma decisão humana explícita.
10. **Escrever a proposta candidata** (`brand-strategy-proposal`) com `state: draft` e `view: v1`, preencher `proposal_v1` no registro.
    A v1 é formulada somente com stones, diretrizes e evidência aprovada
    ou pública; opinions entram na v1 somente como suposições ou perguntas
    de pesquisa, nunca como evidência nem como base de uma decisão
    proposta. O path concreto de escrita é definido pelo Vertical que
    consome este skill (W6 bindings layer); este skill não o encodifica.
11. **Modo validação** — somente quando existe feedback do cliente sobre a
    v1. Classificar o feedback como novos `in-NN` no registro, escrever a
    proposta validada com `state: draft` e `view: v2` como artefato
    separado (a v1 nunca é sobrescrita), preencher `proposal_v2` no
    registro, marcar `validacao_cliente: realizada` e preencher a seção 3
    do registro (Matriz Two-Views) seguindo as regras da matriz do
    template. Sem validação, o registro declara
    `validacao_cliente: nao-realizada` e a v1 vai sozinha para o
    checkpoint.

## 4. Output

O output é uma proposta candidata de estratégia de marca
(`brand-strategy-proposal`), nunca uma mutação direta de Contexto
canônico. A proposta é sempre `state: draft` quando escrita pela
primeira vez, e segue o mesmo ciclo de vida de qualquer deliverable:
Review (PO5 `reviewModel`), QA (PO5 `qaModel`) e um checkpoint humano
explícito antes de `state: approved`. Este skill nunca se auto-aprova.

Uma proposta aprovada é apenas **elegível** para uma eventual promoção
ao Contexto canônico (`brand/context.md`, `brand/audience.md`,
`brand/positioning.md`, `brand/messaging.md`, `brand/voice.md`) — a
promoção é um ato de governança separado, com sua própria decisão e
aprovação explícitas, nunca um efeito automático da aprovação desta
proposta.

## 5. Quality gates

- `evidence-before-assertion` — todo diagnóstico e toda interpretação
  cita a evidência (Contexto aprovado, brand-audit-report aprovado, ou
  stone do registro) que a sustenta; suposições (incluindo opinions do
  cliente) são marcadas como tal, nunca misturadas com fato.
- `context-grounded` — toda referência ao Contexto do cliente cita o
  documento aprovado específico; um documento de Contexto ausente ou
  não aprovado é declarado abertamente, nunca preenchido com conteúdo
  genérico.
- `human-checkpoint-always` — a proposta não avança de `draft`/`proposed`
  para `approved` sem um checkpoint humano explícito, nem com linha da
  Matriz Two-Views sem decisão humana.

## 6. What this skill does NOT do

- It does not require an approved `brand-audit-report` — that evidence
  is optional and upstream, never mandatory.
- It does not mutate canonical Context directly — it produces a
  candidate proposal only.
- It does not approve its own output.
- It does not perform recurring content planning, creative direction,
  multichannel adaptation, or quality review of recurring content
  pieces — those remain the responsibility of the existing Studio
  skills that already serve them.
- It does not fabricate client facts, market data, or research findings
  that were not provided as approved Context or as a classified client
  input in the `client-input-register` (only a `stone` counts as
  evidence).
- It does not replace Research, Review, QA, or Context Governance.

## 7. Composition with other Skills

This skill is **downstream** of `brand-assessment` (its output MAY be
read as optional upstream evidence, never a requirement) and
**upstream** of any future Skill that would apply an approved brand
strategy to recurring content operations. It does not invoke those
skills; it only optionally consumes what `brand-assessment` produces,
and produces an artifact a later Work may consume.

It is also **downstream** of `competitive-analysis`: an approved
`competitive-brief` MAY be read as optional evidence for differentiation
and positioning, never as a requirement.
