# Resolver — protocolo experimental

> **STATUS: EXPERIMENTAL.** Este documento é um protocolo em linguagem natural, seguido
> manualmente pelo agente Arquiteto no momento de instanciar um blueprint. Ele **não é**
> um validador determinístico. A versão definitiva do Resolver deve substituir a etapa
> de validação (passo 7 abaixo) por código que verifica os contratos programaticamente —
> nunca por um agente lendo regras e decidindo se elas foram cumpridas. Trate qualquer
> aprovação produzida por este protocolo como best-effort, não como garantia formal.

## Por que existe

Opensquad (`_opensquad/core/`) não conhece os contratos do Creatio Core — ele entende
apenas `squad.yaml`, `squad-party.csv` e `agents/*.agent.md` nativos, onde `skills: []`
significa lista de ferramentas, não a Skill (conhecimento operacional) da Creatio. O
Resolver traduz um Blueprint do Creatio Core nesses artefatos nativos, sem que o motor
externo precise saber que o Creatio Core existe.

## Protocolo (seguido pelo Arquiteto)

1. **Carregar** `blueprint.yaml` (id + version pedidos) de `_creatio-core/blueprints/`.
2. **Resolver agentes** — carregar cada `agent.yaml` listado em `blueprint.agents` de
   `_creatio-core/agents/`.
3. **Resolver skills** — para cada agente, carregar a(s) Skill(s) listada(s) em
   `invokes_skills` de `_creatio-core/skills/`.
4. **Resolver standards** — para cada agente, carregar os Standards listados em
   `satisfies_standards` de `_creatio-core/standards/`; extrair regra + critério de
   checagem de cada um.
5. **Resolver workflow** — carregar `workflow.yaml` referenciado por `blueprint.workflow`;
   obter ordem dos steps, `grants` (read/write/tools) de cada step, e checkpoints
   (`kind`, `after_step`, `promotes`).
6. **Coletar parâmetros de instância** — perguntar ao usuário cada item de
   `instance_parameters` (ex: `period`, `target_channels`); substituir esses valores nos
   `path_pattern` dos grants (ex: `projects/monthly-planning/{period}/...` →
   `projects/monthly-planning/2026-09/...`).
7. **Validar** (best-effort nesta fase experimental — leitura manual dos contratos pelo
   Arquiteto, não checagem codificada):
   - nenhum grant de escrita do workflow aponta para `brand/`, `strategy/` ou
     `design-system/` a menos que `blueprint.type == foundational`;
   - nenhum grant de leitura aponta para `_opensquad/_memory/company.md` (esse arquivo
     nunca é fonte para agentes Creatio — só espelho de compatibilidade do Opensquad);
   - toda tool concedida com `class: publish` só pode aparecer em um step posterior a um
     checkpoint com `kind: publication-approval` especificamente — não qualquer
     checkpoint anterior;
   - para cada path em `reads_context`, verificar se o arquivo existe e se seu
     frontmatter declara `state: approved`. Se qualquer path exigido não estiver
     aprovado, a instância **não é abortada** — ela é materializada com
     `status: blocked` (ver regra única abaixo).
8. **Materializar** — sempre emitir os artefatos nativos do Opensquad (ver tabela de
   tradução abaixo), independentemente do resultado da validação de contexto aprovado.
   A única coisa que muda com base na validação é o campo `status` do `instance.yaml` e
   do `_build/manifest.yaml`.
9. **Registrar rastreabilidade** — gravar em `_build/manifest.yaml`: `core_version`,
   `blueprint {id, version}`, `workflow {id, version}`, agentes/skills/standards
   resolvidos com suas versões, os `instance_parameters` usados, os grants concretos
   emitidos por step, e o hash (sha256) de cada arquivo emitido.

## Regra única: instância nunca fica em limbo

Não existe um caminho onde "nada é escrito". A compilação sempre produz uma instância
em `squads/{nome}/` com um status explícito:

| `status` | Quando | O que o Runner faz |
|---|---|---|
| `ready` | Todo `reads_context` exigido está `state: approved` | Executa o pipeline normalmente |
| `blocked` | Um ou mais paths de `reads_context` não estão `approved` (ausentes, `draft`, ou `proposed`) | Recusa-se a executar; imprime `blocked_reason` listando exatamente quais paths faltam e o que fazer (aprovar o documento correspondente) |

`status` vive tanto em `instance.yaml` (visível de imediato, sem abrir o manifest) quanto
em `_build/manifest.yaml` (com o detalhamento de `blocked_reason`).

## Tradução Creatio Core → Opensquad nativo

| Creatio Core | → | Artefato nativo Opensquad |
|---|---|---|
| `blueprint.agents` + `workflow.steps` (ordem) | → | `squad.yaml` (pipeline + checkpoints) |
| cada `agent.yaml` (persona/responsabilidade) | → | `agents/{id}.agent.md` |
| `skill.operational_framework` da Skill invocada | → | inlinado no `.agent.md`, como o `operational_framework`/tarefa que o Opensquad espera |
| regra + critério de cada Standard satisfeito | → | inlinado como `anti_patterns` / `quality_criteria` no `.agent.md` |
| `workflow.steps[].grants.tools` (só as concedidas neste step) | → | campo nativo `skills: []` do agente Opensquad (ferramentas — não confundir com a Skill da Creatio) |
| `instance_parameters` preenchidos | → | `squads/{nome}/instance.yaml` |
| versões resolvidas + hash de cada arquivo emitido | → | `squads/{nome}/_build/manifest.yaml` |

## Squads compilados são managed

Arquivos em `squads/{nome}/squad.yaml`, `agents/*.agent.md` e `squad-party.csv` são
gerados por este protocolo — edição direta neles é **drift**, não customização.
Customização entra por `squads/{nome}/overrides/` (mesclado numa recompilação futura,
quando essa etapa existir) ou por parâmetros em `instance.yaml`. O manifest grava hash
de cada arquivo emitido justamente para que drift seja detectável comparando o hash
atual do arquivo com o hash registrado na última materialização.
