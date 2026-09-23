---
id: multichannel-adaptation
version: "0.4.0-experimental"
purpose: >
  Adaptar a direção criativa aprovada em peças concretas por canal/formato, carregando
  o best-practice de cada canal sob demanda em vez de ser um agente por canal.
  Materializa o asset visual de cada peça no filesystem (não apenas como
  especificação textual) antes de declarar o step completo.
applies_to_agents: [multichannel-producer]
# Concrete Vertical binding (state-machine ref, write location, output paths,
# content-piece contract ref) is OWNED by the consuming Vertical — see W6
# bindings layer. Studio does not encode any specific Vertical's state
# machine, run, path, or contract.
tool_capabilities:
  - tool_id: image-creator
    class: generate
    # É a capability primária para materializar arquivos físicos em assets/**
    # (renderiza HTML→PNG via Playwright, sem dependência de API externa).
    # Sem uma capability dessa classe o step 4 fica BLOCKED com
    # ASSET_GENERATION_CAPABILITY_UNAVAILABLE.
  - tool_id: image-ai-generator
    class: generate
    # Alternativa quando image-creator não é viável. Requer OPENROUTER_API_KEY
    # no ambiente. Sem a env var setada, é tratada como indisponível.
  - tool_id: template-designer
    class: generate
    # Auxiliar: define o template HTML. Não materializa sozinha — depende de
    # image-creator para renderizar.
  - tool_id: image-fetcher
    class: generate
    # Alternativa para assets vindos de fonte externa. Requer URL ou arquivo
    # fornecido. Para peças que declaram asset_ref primário, é caso especial.
  - tool_id: instagram-publisher
    class: publish
  - tool_id: blotato
    class: publish
changelog:
  - version: "0.4.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona os campos opcionais `sequence_id`, `sequence_position` e
      `exit_condition` à estrutura mínima de peça, para peças que
      pertencem a uma sequência coordenada de e-mails (ver seção
      "Sequências de e-mail" em
      `studio/references/channel-adaptation-principles.md`). Todos
      `null` quando a peça não pertence a uma sequência. Adiciona nota
      no step 7 sobre peças da mesma sequência compartilharem
      `sequence_id`. Não altera nenhuma regra de materialização de
      asset (v0.2.0) nem o caminho de fallback (v0.3.0).
    issue: "email-sequence skill gap analysis — bounded extension"
  - version: "0.3.0-experimental"
    date: "2026-09-22"
    change: >
      Documenta o caminho de fallback quando nenhum adapter de vendor
      vinculado resolve um best-practice para o `channel_id`/`format_id`
      pedido (step 2), com a referência Studio-owned
      `studio/references/channel-adaptation-principles.md`. Adiciona o
      campo de proveniência `guidance_source` na estrutura mínima de
      peça (seção "Estrutura mínima de uma peça"), obrigatório em toda
      peça produzida, distinguindo `vendor-adapter:<id>@<version>` de
      `fallback-generic:channel-adaptation-principles@<version>`. Não
      altera a regra de materialização de assets (v0.2.0), apenas
      estende o step 2 e a estrutura de peça.
    issue: "content-creation skill gap analysis — studio/references/ fallback"
  - version: "0.2.0-experimental"
    date: "2026-08-28"
    change: >
      Acoplamento obrigatório entre asset_ref, manifest entry, file_path e
      arquivo físico. Sem o arquivo em assets/<file_path>, o step 4 é
      declarado BLOCKED com um dos códigos:
        - ASSET_GENERATION_CAPABILITY_UNAVAILABLE (nenhuma tool capaz
          disponível no ambiente — incluindo a verificação de env vars
          exigidas por image-ai-generator).
        - ASSET_GENERATION_FAILED (tool invocada mas falhou; motivo registrado).
        - ASSET_GENERATION_NOT_ATTEMPTED (tool disponível mas não invocada;
          era o estado do E2E 2).
      Bloqueios impedem o avanço do pipeline para o step 5 e são
      registrados em pieces-summary.md e no frontmatter da peça afetada.
    issue: "finding::asset-completeness-gap::82152b34 (E2E 2 FAIL)"
---

## Framework operacional

1. Ler o `creative-brief.md` produzido pelo skill `creative-direction`
   (o path concreto é definido pelo Vertical que consome este skill).
   Este artefato ainda está `state: draft` neste ponto do workflow (só é
   promovido no checkpoint final) — isso é esperado: o produtor trabalha
   sobre o brief em draft, e o pacote inteiro do período é aprovado junto no
   final, não peça por peça.
2. Para cada canal em `target_channels` (parâmetro de instância), carregar
   apenas o best-practice correspondente de `_opensquad/core/best-practices/`
   (ex: `instagram-feed.md`, `instagram-reels.md`, `instagram-stories.md`,
   `linkedin-post.md`) — carregar só o(s) canal(is) desta instância, nunca os
   4 por padrão.
   - **Fallback**: se o adapter de vendor vinculado à instância não
     declarar `best_practice_file_exists` para o `channel_id`/`format_id`
     pedido, ou se nenhum adapter estiver vinculado, ou se o tipo de peça
     pedido estiver fora da cobertura de canais sociais de qualquer
     adapter (ex.: landing page, press release, case study), consultar
     `studio/references/channel-adaptation-principles.md` em vez de
     bloquear o step por ausência de best-practice. O adapter de vendor
     tem sempre precedência quando cobre o par canal/formato — a
     referência Studio nunca é usada nesse caso.
3. Consultar `channels/{canal}/*` se existir (histórico/particularidades
   daquele canal específico) — segue sendo contexto complementar, não
   bloqueante se ausente.
4. Para cada tema alocado a este canal na direção criativa, produzir uma peça
   completa seguindo a estrutura mínima abaixo, sempre rastreável ao tema e
   ao pilar de origem.
5. **Materialização obrigatória de assets visuais** (regra crítica, ver
   seção "Materialização de assets"): toda peça com `role: primary_visual`
   cuja referência de asset aponte para um `file_path` em `assets/**` só é
   considerada completa depois que o arquivo físico correspondente existe
   no filesystem. Não basta gravar a especificação textual nem um manifesto
   com um campo ad-hoc. Ferramentas de geração (`class: generate`) devem
   ser invocadas e o resultado deve estar em `assets/<file_path>` antes do
   step 4 ser declarado completo.
6. Ferramentas de geração podem ser usadas livremente dentro deste step,
   respeitando as ferramentas efetivamente concedidas pelo workflow
   `recurring-planning.workflow.yaml` (image-creator, image-ai-generator,
   template-designer, image-fetcher). Ferramentas de publicação
   (`class: publish`: instagram-publisher, blotato) **não são concedidas
   neste workflow** — produção aqui é sempre rascunho para revisão humana,
   nunca publicação direta.
7. Escrever cada peça em `pieces/{canal}/{NN}-{slug}.md` (o path base é
   definido pelo Vertical que consome este skill), `state: draft`.
   Atualizar `assets.manifest.yaml` com a entry correspondente. Após a
   materialização, atualizar o frontmatter da peça com `assets[].asset_ref`,
   `assets_manifest_ref` e o resultado da materialização.
   - Peças que fazem parte de uma sequência coordenada de e-mails (ver
     "Sequências de e-mail" em
     `studio/references/channel-adaptation-principles.md`) compartilham
     o mesmo `sequence_id` e declaram `sequence_position`/
     `exit_condition` conforme a "Estrutura mínima de uma peça" abaixo.

## Materialização de assets (regra crítica v0.2.0)

### Princípio

A fonte de verdade sobre a existência de um asset é o filesystem.
`assets.manifest.yaml` apenas **aponta** para o arquivo via `file_path`;
`piece.assets[].asset_ref` apenas **aponta** para a entry do manifest. A
existência física do arquivo em `assets/<file_path>` é a única condição
que conta para o step 4 ser considerado completo.

### Sequência obrigatória por peça

Para cada peça com asset primário:

1. Definir `logical_id` e `file_path` seguindo o pattern de asset
   `logical_asset_id_pattern` documentado no contrato de peça fornecido
   pelo Vertical que consome este skill.
2. Resolver a capability de geração disponível. Verificar nesta ordem:
   a. `image-creator` (sempre disponível se Playwright estiver
      configurado) — preferido por não depender de API key externa.
   b. `image-ai-generator` (requer `OPENROUTER_API_KEY` no ambiente; sem
      ela, tratada como indisponível).
   c. `template-designer` (intermediário, depende de `image-creator`).
   d. `image-fetcher` (apenas para assets de fonte externa; peça com
      asset primário autoral normalmente não se aplica).
3. Materializar: renderizar o asset em `assets/<file_path>` usando a
   capability selecionada. O conteúdo a renderizar vem da seção
   "Especificação visual" da própria peça (HTML self-contained para
   `image-creator`; prompt + referências para `image-ai-generator`).
4. Verificar pós-materialização: o arquivo em `assets/<file_path>` deve
   existir, deve ser não-vazio, e (quando aplicável) deve passar em uma
   validação mínima de tipo MIME coerente com `media_type` (ex: PNG para
   `media_type: image` em formatos visuais de Instagram).
5. Só após a verificação, o step 4 é considerado completo para aquela
   peça. Caso contrário, ver códigos de bloqueio abaixo.

### Códigos de bloqueio

Se a materialização não puder ser confirmada, o step 4 emite **um** dos
códigos abaixo no `pieces-summary.md` e no frontmatter da peça afetada
(`rework_reason` + `blocking_findings`), e o pipeline **não avança** para
o step 5 (Quality Review):

- `ASSET_GENERATION_CAPABILITY_UNAVAILABLE` — nenhuma das capabilities
  acima está realmente disponível no ambiente (image-creator sem
  Playwright, image-ai-generator sem `OPENROUTER_API_KEY`, sem
  template-designer+image-creator, sem fonte externa para image-fetcher).
  O Producer deve **abortar** o step 4 e devolver um relatório com
  exatamente quais capabilities foram tentadas e por que não servem.
- `ASSET_GENERATION_FAILED` — capability disponível, mas a invocação
  falhou (Playwright indisponível no momento, modelo recusou prompt,
  timeout, etc.). O Producer deve registrar a falha e o motivo
  objetivo; o step 4 é declarado BLOCKED.
- `ASSET_GENERATION_NOT_ATTEMPTED` — capability disponível, mas o
  Producer não a invocou. Era o estado exato do E2E 2 (o Producer
  declarou a peça completa após gravar apenas a especificação textual
  e o manifest com `file_exists: pending`, sem nunca invocar
  image-creator ou qualquer outra tool). **Este código não é mais
  aceitável em step 4**: sua emissão é uma falha explícita do
  Producer.

### Saída obrigatória do step 4

`pieces-summary.md` (runtime-only) deve listar, por peça:

- status: `complete` (asset materializado e verificado) **OU** um dos
  códigos de bloqueio acima.
- `asset_ref` resolvido.
- `file_path` resolvido.
- capability usada (`image-creator` / `image-ai-generator` /
  `template-designer` / `image-fetcher`).
- tamanho do arquivo em bytes (sanity check de não-vazio).

O `assets.manifest.yaml` **não** deve conter `file_exists` (campo ad-hoc
removido em 2026-08-28): a existência é dada pelo filesystem. Manifests
que ainda emitem o campo são inválidos.

## Estrutura mínima de uma peça

```yaml
---
state: draft
version: 1
approved_at: null
approved_by: null
source: "studio:skills/multichannel-adaptation"   # authorship source, not a vertical
supersedes: null
channel: <ex: instagram-feed>
theme_id: <referência ao tema em themes.md>
pillar_id: <referência ao pilar em strategy/content-pillars.md>
guidance_source: <"vendor-adapter:<id>@<version>" ou "fallback-generic:channel-adaptation-principles@<version>">
sequence_id: <null, ou identificador compartilhado por todas as peças da mesma sequência de e-mails>
sequence_position: <null, ou inteiro 1-based indicando a posição da peça na sequência>
exit_condition: <null, ou condição de saída desta peça específica, quando distinta da condição de sucesso/saída geral da sequência>
---
```

```markdown
# Peça — {canal} — {slug}

## Conteúdo
<texto/roteiro/estrutura da peça, conforme o best-practice do canal>

## Racional
<por que este formato/hook/estrutura, citando o brief criativo e o best-practice>
```

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
