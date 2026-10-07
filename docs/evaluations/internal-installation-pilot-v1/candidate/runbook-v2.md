# Instalar e diagnosticar o Creatio OS no VS Code

Rascunho 2 do Work `internal-installation-pilot-v1`, por `installation-specialist`. Alvo: CLI **0.3.0-experimental** e Studio **0.2.0-experimental** deste worktree. Não representa uma release instalada em cliente. Observação documental: fontes fixadas em 2026-10-07T14:21:10.108Z; leituras complementares identificadas por hash em `authoring.json`. Todos os comandos abaixo são instruções para execução posterior pelo operador; nenhum foi executado nesta autoria.

## 1. Preparar origem e destino

Use Node.js **>=20**, npm/npx no PATH e VS Code. Separe a origem do instalador da pasta nova do projeto. Confira o caminho físico do destino e seus ancestrais; interrompa se houver symlink com destino inesperado, escopo ambíguo ou conteúdo de outro cliente. O destino ainda não foi escolhido: instalação, versão instalada e permissões locais permanecem desconhecidas. [E1; E11, “Minimum inputs” e “Procedure”]

No terminal, prepare a CLI **a partir desta origem**, não de um pacote publicado:

```sh
cd "/Users/eduardogomes/Documents/Projetos/creatio-os-installer/.worktrees/p10-rc"
pwd -P
node --version
npm --version
npm ci
npm link
command -v creatio-os
creatio-os --version
```

`npm ci` instala dependências da origem; `npm link` disponibiliza o binário no PATH e pode substituir o vínculo global anterior. Confirme que o executável resolve para este worktree e que a versão exibida é `0.3.0-experimental`. Se não resolver, pare e corrija o PATH/vínculo; a versão sozinha não identifica a origem. Esses passos são uma recomendação de preparação local baseada no pacote privado e no fluxo de link do guia. [E1; E2:16–23; E9:22–39]

Escolha um caminho absoluto **novo**, fora da origem. Substitua o exemplo antes de executar; `mkdir` sem `-p` deve falhar se a pasta já existir.

```sh
PROJECT_DIR="/caminho/absoluto/novo-projeto"
mkdir "$PROJECT_DIR" && cd "$PROJECT_DIR"
pwd -P
```

Só prossiga após confirmar que `pwd -P` é exatamente o projeto escolhido:

```sh
creatio-os init
```

Preencha empresa, marca e segmento; site e redes são opcionais. O fluxo chama `npx opensquad init`, podendo precisar de rede. Na seleção de IDEs, marque **Claude Code**, exigido pela implementação atual, mesmo usando VS Code. Aguarde a conclusão e guarde a saída. Não execute `init` na origem. [E2:27–58; L2:19–28; L3:5–45; L1:69–79,168–200]

## 2. Abrir a arquitetura operacional

No VS Code, use **File → Open Folder** e escolha a raiz absoluta do **novo projeto**. Abra o Explorer e `workspace/README.md`. Esta arquitetura é uma árvore de arquivos; abrir um painel de extensão não substitui abrir a pasta instalada.

| Superfície | Onde encontrar e como usar |
|---|---|
| Navegação operacional | `workspace/`: índice para o trabalho diário; não cria outra autoridade gravável. |
| Contexto e trabalho do cliente | `domain/canonical-context/`, `domain/works/`, `domain/assets/`; comece pelo contexto de marca e estratégia. |
| Metodologia distribuída | `managed/studio/studio/`; versão/identidade no registro `managed/manifests/studio.json`. Não personalize diretamente o snapshot. |
| Evidências e entregas | `records/deliverables/`, `records/reviews/`, `records/qa/`; entrada do briefing em `intake/`. |

`workspace/brand` e `workspace/strategy` são índices; `workspace/assets` é link para `domain/assets`. `workspace/deliverables` é projeção gerada, não depósito independente de entregáveis. **Agency Status** é virtual, apoiado por `records/agency` e `derived`; não espere uma pasta com esse nome. [E5:29–58; E6:22–97; E7:1–8; E8:28–41]

## 3. Diagnosticar antes de operar

No terminal integrado, confirme novamente a raiz e execute, um por vez:

```sh
pwd -P
creatio-os --version
creatio-os doctor
creatio-os first-use
creatio-os agents inventory --mode instance --root .
creatio-os agents preflight --root .
```

Resultados esperados pela leitura do código, **não observados pelo AUTHOR em instalação externa**:

- `doctor`: “Instância íntegra.” e saída 0; problemas ou exceções produzem saída 1. Confira também `.creatio-os.json` (`status`, `installer.version`) e `instance.json`, na raiz.
- `first-use`: lista os estados de quatro arquivos de contexto e a jornada. É bloqueado se o diagnóstico falhar.
- Inventário: JSON com `mode: instance`, raiz selecionada e `studio_version` esperado `0.2.0-experimental`. `instruction-ready` significa instruções carregáveis; `evaluation: unverified` não comprova calibração. `absent`, `declared` e `incomplete` exigem leitura das limitações.
- Preflight: `local-installation-verified` quando as verificações locais não apontam problemas; `blocked` caso contrário. `execution_authorized` e `connector_activation_authorized` continuam falsos. Falha de comando retorna 1; relatório bloqueado retorna 2. [E2:60–91; E3:5–15; E4:4–39; E9:41–55; E10:15–42; L4:93–116; L5:13–26,109–113; L6:9–32]

`doctor` não verifica toda a integridade do Studio nem todas as verticais; o inventário valida o snapshot Studio selecionado. Não substitua `--mode instance` por `source` para “resolver” uma capacidade ausente: isso inspecionaria outro escopo. [L4:45–49,173–182; L5:17–25; E9:41–55]

## 4. Interpretar cenários e iniciar o trabalho

**Manifesto ausente:** confirme a raiz. Se realmente for o projeto novo, siga a instalação; se já houver dados, preserve-os e investigue antes de inicializar. Manifesto inválido ou ilegível não prova ausência. [E3:7–11; L1:172–184]

**Sucesso local:** complete `domain/canonical-context/brand/context.md`, `positioning.md`, `voice.md` e `domain/canonical-context/strategy/objectives.md`. Contexto nasce como rascunho; `ready` descreve instalação, não aprovação do contexto. Depois: briefing em `intake/` → Work com cliente/objetivo/escopo → Job autorizado → admissão → continuação governada com auditoria → Runtime → Deliverable → revisão e decisão humana. O guia não inicia essa execução. [E4:4–38; E7:3–8]

**Instalação incompleta:** registre erro e arquivos existentes. Em falha confirmada do OpenSquad, corrija rede/PATH/seleção Claude Code; uma retomada deliberada por `creatio-os init` é prevista. Não faça tentativas automáticas após resultado incerto nem use `init` como atualização do Studio. [L1:114–164,168–200; E2:40–43]

**Drift ou limites de produção:** interrompa atualização se inventário/preflight falhar, preserve customizações e peça disposição do conflito ao responsável. Instalação, inventário e plano não ativam agentes, conectores ou produção. Publicação, gastos, promoção e execução protegida dependem de autoridade própria. [E9:54–84; E11, “Uncertainty and limits”]

## 5. Atualização e recuperação posterior

Com origem e projeto novamente confirmados, registre versões inicial/alvo, hashes dos arquivos locais e uma cópia de segurança verificável. Execute primeiro inventário/preflight e então:

```sh
creatio-os update
```

Espere ações como `upgrade-managed-studio: versão-antiga -> versão-alvo`, eventual `refresh-workspace-index`, bloqueio ou nenhuma alteração. A prévia não enumera todos os arquivos adicionados/removidos/modificados. Compare separadamente snapshot e conteúdo local antes de aceitar qualquer aplicação. [E2:93–118; E12:14–49]

Somente após resolver drift e revisar a prévia, o operador poderá executar:

```sh
creatio-os update --apply
creatio-os doctor
creatio-os agents inventory --mode instance --root .
creatio-os agents preflight --root .
```

O índice antigo só é substituído quando seu hash é reconhecido; conteúdo desconhecido bloqueia. A prévia compara versões do Studio e pode retornar “atual” sem comparar identidade da origem na mesma versão: não interprete isso como equivalência dos bytes. [E12:11–49]

O upgrader preserva bytes anteriores em `managed/studio/_prev_*` e tenta rollback em falhas específicas. Isso não é backup integral do projeto: falha ao gravar histórico pode deixar a atualização aplicada, e rollback pode falhar. A atualização do índice ocorre depois do Studio, sem transação conjunta demonstrada. Preserve marcadores, registros e logs; não apague nem repita automaticamente. Não há comando CLI de rollback exposto neste snapshot. [E8:575–684; E12:52–62; E2, comandos registrados]

No pacote **AUTHOR**, não foram executados comandos de instalação, ensaios de ciclo de vida, verificações CLI, testes de usabilidade no VS Code ou recuperação por rollback. Essa limitação descreve a autoria, não todas as atividades deste Work; o registro original em `authoring.json` permanece preservado.

O coordenador executou **dois testes de ciclo de vida aprovados**, com instalação/upgrade em diretórios descartáveis e runner externo OpenSquad substituído por fixture. Eles verificaram preservação de conteúdo e rejeição de drift. O registro `lifecycle-tests` em [evidence/commands.json](../evidence/commands.json) informa saída 0 e duração de 880 ms; [evidence/README.md](../evidence/README.md), item `lifecycle-tests`, documenta os dois testes e seus limites.

Também foram realizadas verificações CLI locais somente leitura: `version`, `source-inventory` e `cli-help` encerraram com saída 0; `empty-preflight` encerrou com saída 2, bloqueio esperado para a raiz temporária vazia. O inventário é da origem, não de uma instalação de cliente. Consulte esses IDs em [evidence/commands.json](../evidence/commands.json) e sua interpretação em [evidence/README.md](../evidence/README.md). Essas durações medem verificações locais, não autoria ou tempo total do Work.

**Instalação externa real, usabilidade no VS Code e recuperação por rollback permanecem não executadas.** Os ensaios com fixture não comprovam esses resultados. Esta alteração reconcilia o escopo conforme C1 de [review/coordinator-findings.json](../review/coordinator-findings.json), sem nova auditoria.

A revisão 1 recebeu **12/12 na avaliação técnica independente, sem falhas eliminatórias**, conforme resultado comunicado pelo coordenador nesta solicitação. **A revisão 2 aguarda o revisor; o aceite humano permanece pendente.**

## Referências

Caminhos E relativos à raiz deste Work; intervalos são linhas, salvo seções nomeadas. Caminhos L relativos ao worktree; hashes em `authoring.json`.

- E1 — `inputs/package.json.txt`:1–21.
- E2 — `inputs/bin/creatio-os.js.txt`:16–141,143–232.
- E3 — `inputs/src/lib/instanceDoctor.js.txt`:5–15.
- E4 — `inputs/src/lib/firstUseGuide.js.txt`:4–39.
- E5 — `inputs/src/lib/operationalWorkspaceSpec.js.txt`:29–58,83–145.
- E6 — `inputs/src/lib/operationalWorkspaceSurfaces.js.txt`:22–97.
- E7 — `inputs/src/lib/operationalWorkspaceGuidance.js.txt`:1–8.
- E8 — `inputs/src/lib/studioUpgrader.js.txt`:11–51,472–489,575–684.
- E9 — `inputs/docs/architecture/creatio-system-evolution-operator-guide.md.txt`:22–84,125–132.
- E10 — `inputs/src/commands/agents.js.txt`:15–42.
- E11 — `inputs/studio/skills/installation-diagnostics/SKILL.md.txt`: “Minimum inputs”, “Procedure”, “Uncertainty and limits”.
- E12 — `inputs/src/lib/instanceUpdater.js.txt`:11–62.
- E13 — `inputs/studio/skills/evidence-verification/SKILL.md.txt`: “Procedure”, “Evidence and independent review gates”; orienta separação entre observação documental e recomendação.
- L1 — `src/commands/init.js`; L2 — `src/lib/wizard.js`; L3 — `src/lib/opensquad.js`.
- L4 — `src/lib/finalCheck.js`; L5 — `src/agent-operations/catalog.js`; L6 — `src/agent-operations/preflight.js`.
- Alvo Studio: `studio/MANIFEST.yaml`:19–23. Versão observada na origem, não em cliente.

