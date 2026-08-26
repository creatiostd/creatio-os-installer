# Creatio OS Installer — Design v1

Status: approved, implemented (v1 shipped on branch `implement-v1`), amended post-final-review and again for v0.1.1 — see `docs/superpowers/plans/2026-08-26-creatio-os-installer.md`'s "Post-Implementation Amendments" section
Date: 2026-08-26

**Emenda v0.1.1 (detecção de IDE).** Um piloto mostrou o `creatio-os init`
terminando como `ready` num projeto em que o OpenSquad tinha sido
configurado para **Antigravity**, não para **Claude Code** — porque o
checkbox de IDEs do `npx opensquad init` já vem com Antigravity marcado e
Claude Code desmarcado, e o OpenSquad não expõe nenhuma flag de CLI para
escolher a IDE. Esta versão do documento incorpora a correção: aviso ao
operador antes do OpenSquad, detecção das IDEs realmente configuradas a
partir dos artefatos em disco (seção 5.2), Claude Code como componente
obrigatório do estado `ready`, `opensquad.ides` no manifesto, e reparo
seguro de projetos legados marcados como prontos sem Claude Code. As
seções abaixo já descrevem o comportamento pós-0.1.1.

## 1. Overview

`creatio-os` é um CLI Node.js interno da Creatio Studio. Ele transforma uma
pasta vazia (uma pasta por cliente, criada manualmente pelo operador) num
ambiente de operação completo: framework de agentes (OpenSquad) + estrutura
proprietária de Design/Marketing/Comunicação (o "Creative & Marketing OS") +
recursos homologados (skills).

Fluxo alvo:

```
PASTA INDEPENDENTE DE CLIENTE
  → creatio-os init
  → OpenSquad
  → Creative & Marketing OS
  → recursos homologados
  → contexto inicial
  → ambiente pronto para operação
```

Uso:

```bash
mkdir nome-do-cliente
cd nome-do-cliente
creatio-os init
```

`creatio-os` é disponibilizado globalmente durante o desenvolvimento via
`npm link`. Publicação em registry, se necessária, fica fora do escopo v1.

## 2. Goals (v1)

- Um único comando, `creatio-os init`, idempotente o suficiente para ser
  reexecutado com segurança após uma falha.
- Estrutura de pastas do Creative & Marketing OS versionada e consistente
  entre todos os clientes.
- Skills homologadas (hoje: `creatio-studio`) vendorizadas no próprio
  instalador — nenhuma dependência silenciosa de `~/.claude/skills`.
- Integração com o framework externo OpenSquad (`npx opensquad init`).
- Um manifesto (`.creatio-os.json`) que registra o que foi instalado e com
  qual versão, servindo de base para um futuro `creatio-os update`.

## 3. Non-Goals (v1)

Fora de escopo nesta versão:

- `creatio-os update` funcional (o manifesto é preparado para viabilizá-lo,
  mas o comando em si não é implementado).
- Integrações com Figma, Canva, APIs Meta/LinkedIn, publicação social,
  analytics externo, geração de imagem.
- Automações avançadas ou um catálogo grande de agents/skills.
- Modo não-interativo / flags de CI (o CLI é interativo por design na v1).
- Rollback automático de artefatos parcialmente criados por dependências
  externas (ver seção 8).

## 4. Repositório do instalador

```
creatio-os-installer/
  package.json              # name: creatio-os, bin: creatio-os -> bin/creatio-os.js
  bin/
    creatio-os.js            # entrypoint (commander)
  src/
    commands/
      init.js                 # orquestra as etapas do init
    lib/
      preflight.js             # checagem de colisão antes de escrever qualquer coisa
      wizard.js                # perguntas via @inquirer/prompts
      scaffold.js                # cria o Creative & Marketing OS
      skills.js                    # copia resources/skills/** para os destinos corretos
      opensquad.js                  # spawn "npx opensquad init"; validação pós-init
      ideDetectors.js                # quais IDEs o OpenSquad realmente configurou
      manifest.js                     # leitura/escrita de .creatio-os.json
    templates/
      brand/, strategy/, design-system/, ...   # arquivos-fonte com {{placeholders}}
  resources/
    skills/
      claude/
        creatio-studio/        # cópia homologada e versionada (SKILL.md + references/)
      opensquad/                # reservado para skills nativas do OpenSquad (vazio na v1)
  docs/
    superpowers/specs/          # este documento
  README.md
```

Dependências de runtime: `commander` (parsing de comando), `@inquirer/prompts`
(mesma família usada pelo próprio OpenSquad). Substituição de `{{placeholder}}`
nos templates via um helper simples (regex), sem template engine externa.

Node.js 20+ (mesmo requisito do OpenSquad).

## 5. Fluxo do `init` — ordem das etapas

1. **Validar diretório.** Lê `.creatio-os.json` se existir.
   - Ausente → modo `fresh`, segue para a etapa 2.
   - Presente com `status: "ready"` → checa as IDEs realmente configuradas
     (seção 5.2) antes de aceitar o estado do manifesto:
     - Claude Code presente → aborta: "este diretório já foi
       inicializado". Nada é executado.
     - Claude Code ausente → o projeto está **inconsistente** (típico de
       ambientes criados antes desta checagem existir). Regrava o
       manifesto com `status: "incomplete"` e `opensquad.ides` igual ao
       que foi detectado de verdade, preservando `client`, `skills` e a
       `opensquad.version` que já estavam lá, reporta a inconsistência e
       **encerra**. Só o status muda: nenhum arquivo é apagado, o
       manifesto nunca é removido, nenhum conteúdo do cliente é tocado, e
       o wizard e o OpenSquad não chegam a rodar nesta execução. A
       execução seguinte encontra `status: "incomplete"` e cai no modo
       retomada normal — reparo é retomada, não um estado à parte.
   - Presente com `status: "incomplete"` → modo retomada (`resume`): pula
     as etapas 2 e 3 (reusa os dados do cliente já salvos no manifesto) e
     vai direto para a etapa 4.
2. **Checar colisão de caminhos (preflight, só em `fresh`).** Compara tudo
   que o Creative & Marketing OS e as skills gerenciadas escreveriam com o
   que já existe no diretório (seção 5.1). Havendo colisão, aborta
   imediatamente, lista os caminhos em conflito e **não escreve nada** —
   nem o manifesto. Nenhuma alteração destrutiva. Roda antes do wizard
   para não desperdiçar o tempo do operador respondendo perguntas para uma
   pasta que não pode ser usada.
3. **Executar wizard.** 7 perguntas (seção 6). Respostas ficam em memória
   (nada é gravado em disco ainda).
4. **Inicializar OpenSquad.** Imprime primeiro o **aviso de seleção de
   IDEs** (seção 5.2): o checkbox do OpenSquad já vem com Antigravity
   marcado e Claude Code desmarcado, então o operador é instruído a marcar
   "Claude Code" (e quantas outras IDEs usar) antes que o prompt apareça.
   Em seguida, `spawn('npx', ['opensquad', 'init'], { stdio: 'inherit',
   cwd })` — exatamente como antes, sem flags e sem nenhuma automação da
   interação. É interativo (o próprio OpenSquad pergunta idioma e IDEs) e
   pode demorar minutos — ele roda `npm install` (raiz e `dashboard/`) e
   baixa o browser do Playwright.
5. **Validar inicialização do OpenSquad.** Sucesso exige: exit code 0 **e**
   o arquivo `_opensquad/.opensquad-version` existir, ser legível e não
   estar vazio no cwd (confirmado lendo o pacote publicado — é assim que o
   próprio OpenSquad detecta reinicialização). O conteúdo desse arquivo é a
   versão real instalada, usada no manifesto — nunca inventada.
   - A falha distingue três causas, cada uma com sua própria mensagem para
     o operador: falha ao executar o `npx` (`spawn-error`), OpenSquad
     encerrando com erro (`exit-code`), ou OpenSquad aparentemente
     concluído porém com `_opensquad/.opensquad-version` ausente ou vazio
     (`version-file-missing` / `empty-version-file`). Ver seção 10.
   - Em qualquer uma delas → grava `.creatio-os.json` com
     `status: "incomplete"` e os dados do cliente da etapa 3, imprime o erro
     claramente, orienta a rodar `creatio-os init` novamente, e **encerra**.
     Nenhuma pasta do Creative & Marketing OS é criada neste caminho, e
     `opensquad.version` permanece vazio.
5b. **Validar a integração com o Claude Code.** Detecta as IDEs realmente
   configuradas (seção 5.2) e exige que o Claude Code esteja entre elas.
   Roda **antes** das etapas 6 e 7 — sem Claude Code não há ambiente
   Creatio OS, então nada nosso é criado.
   - Ausente → grava `.creatio-os.json` com `status: "incomplete"`,
     `opensquad.version` (a versão real já validada na etapa 5) e
     `opensquad.ides` com o que foi detectado, imprime as instruções de
     correção (rodar `npx opensquad init` de novo, marcar Claude Code,
     rodar `creatio-os init` de novo) e **encerra**. Nenhuma pasta do
     Creative & Marketing OS é criada e nenhuma skill é instalada.
6. **Criar Creative & Marketing OS.** Cria as 17 pastas e subestruturas
   (seção 7), populando templates com os dados do wizard onde aplicável.
   **Só roda se a estrutura ainda não existir** — se todas as pastas de
   topo já estiverem lá (retomada de um projeto que já passou por esta
   etapa, incluindo o reparo de um projeto legado), a etapa é pulada
   inteira, para nunca sobrescrever o que o cliente escreveu em
   `brand/context.md` e afins.
7. **Instalar recursos/skills gerenciados.**
   - `resources/skills/claude/*` → `.claude/skills/*` (convenção de skill
     de projeto do Claude Code).
   - `resources/skills/opensquad/*` → `skills/*` na raiz do projeto
     (convenção do próprio OpenSquad — é onde ele instala as skills dele
     mesmo, confirmado no código-fonte do pacote). Vazio na v1.
   - Diferente da etapa 6, esta etapa roda sempre: são diretórios de skill
     gerenciados pelo próprio instalador (não conteúdo autoral do
     cliente), e a cópia é idempotente — mantê-los sempre atualizados é o
     comportamento desejado quando uma skill homologada evolui.
8. **Validação final.** Confere que as 17 pastas de topo existem e que
   `.claude/skills/creatio-studio/SKILL.md` existe. Roda **antes** de o
   manifesto ser marcado como pronto — nesse ponto o manifesto ainda está
   ausente (`fresh`) ou `incomplete` (`resume`), então a checagem do
   próprio manifesto não se aplica aqui (é desligada via opção; ela
   continua valendo quando a validação é usada isoladamente sobre um
   projeto já pronto).
9. **Gravar manifesto.** `status: "ready"` (seção 9) **só é gravado se
   todos estes componentes estiverem válidos**: OpenSquad core válido
   (etapa 5); adapter do Claude Code válido (etapa 5b); scaffold válido;
   skills do Creatio OS válidas; validação final aprovada (etapa 8).
   Se falhar, o manifesto é gravado com `status: "incomplete"` —
   preservando `opensquad.version`, `opensquad.ides` e `skills`
   já obtidos, para que uma retomada não repita trabalho — as pendências
   são impressas, e o processo termina com exit code de erro. Nada já
   criado é desfeito.
10. **Próximos passos.** Só no caminho `ready`: imprime um resumo
    (estrutura criada, skills instaladas, versão do OpenSquad e IDEs
    detectadas) e sugestões (ex.: abrir o projeto no Claude Code,
    preencher `brand/context.md`).

### 5.1 Proteção contra sobrescrita (preflight)

`src/lib/preflight.js` implementa a etapa 2. O princípio é que **só os
caminhos que o próprio creatio-os escreveria são checados** — conteúdo
pré-existente não relacionado nunca bloqueia a instalação.

- `listIntendedPaths(skillIds)` monta a lista do que seria escrito a partir
  de `CREATIVE_MARKETING_OS_SPEC` (pastas, subpastas e arquivos) mais uma
  entrada por skill gerenciada (`.claude/skills/<id>` e `skills/<id>`).
- `listAvailableSkillIds(skillsSourceDir)` descobre os ids de skill reais
  no repositório do instalador; grupos ausentes viram lista vazia.
- `findCollisions(targetDir, intendedPaths)` classifica cada caminho:
  - `dir` — uma pasta que já exista é aceitável (`mkdir` recursivo é
    no-op); só é colisão se houver um **arquivo** ocupando o lugar da
    pasta.
  - `file` — qualquer coisa já existente ali é colisão (arquivo ou pasta),
    porque a escrita sobrescreveria.
  - `skill-root` — skills são instaladas como unidade (cópia recursiva),
    e não há como saber se o conteúdo pré-existente foi customizado pelo
    cliente; portanto **qualquer** coisa já existente ali é colisão, a ser
    resolvida manualmente pelo operador.

A checagem roda **apenas** em modo `fresh`, nunca em `resume`: uma vez que
o manifesto existe, o diretório já é um projeto creatio-os e os arquivos
anteriores pertencem a tentativas anteriores desta mesma ferramenta, não a
uma pasta pré-existente de terceiros.

### 5.2 Detecção de IDEs (`src/lib/ideDetectors.js`)

O `npx opensquad init` mostra um checkbox de IDEs/ferramentas em que
**Antigravity já vem marcado e Claude Code não**, e o `bin/opensquad.js`
publicado não parseia flag nenhuma — não existe forma oficial de
pré-selecionar uma IDE pela linha de comando (confirmado lendo o
`opensquad@0.1.15`). O único caminho programático seria `options._ides` /
`options._skipPrompts` na função `init()` do pacote: prefixado com
underscore, não documentado, não exposto no CLI e acoplado a pular a
instalação de dependências do próprio OpenSquad. **Não é usado.** Também
não automatizamos a interação com o checkbox (nada de `expect`, injeção de
stdin ou simulação de teclas): a chamada continua sendo exatamente
`spawn('npx', ['opensquad', 'init'], { cwd, stdio: 'inherit' })`.

A estratégia é outra: **avisar antes, conferir depois.** A conferência é
feita apenas sobre artefatos reais que o próprio OpenSquad gravou em
disco — nunca sobre o que o wizard respondeu, nunca sobre um padrão
assumido.

O módulo expõe uma lista de adapters:

```js
export const IDE_DETECTORS = [
  { id: 'claude-code', required: true,  detect: detectClaudeCode },
  { id: 'antigravity', required: false, detect: detectAntigravity },
];
```

- `detectClaudeCode` — exige `.claude/skills/opensquad/SKILL.md` **e** que
  o front-matter desse arquivo tenha `name: opensquad`. Um arquivo de
  mesmo nome com outro front-matter (ou sem front-matter) não conta.
- `detectAntigravity` — exige `.agent/rules/opensquad.md` **e**
  `.agent/workflows/opensquad.md`; só um dos dois não conta.
- `detectInstalledIdes(targetDir)` devolve os ids detectados **na ordem de
  declaração** de `IDE_DETECTORS` (ex.: `['claude-code', 'antigravity']`).
- `isRequiredIdePresent(detectedIdes)` é verdadeiro quando todo detector
  marcado `required: true` foi detectado. Hoje isso significa Claude Code.

**Ponto de extensão:** suportar uma IDE nova (ex.: Codex) é acrescentar uma
entrada `{ id, required, detect }` a `IDE_DETECTORS` — nem o restante do
módulo nem o fluxo do `init.js` mudam. Tornar outra IDE obrigatória é
mudar um booleano.

Note que o `.claude/skills/opensquad/SKILL.md` checado aqui é a skill do
**próprio OpenSquad**, instalada por ele; não tem relação com o
`.claude/skills/creatio-studio/SKILL.md` conferido na etapa 8, que é a
nossa skill homologada. São checagens independentes, de arquivos
diferentes e com propósitos diferentes.

## 6. Wizard v1 — perguntas

1. Nome da empresa/cliente (obrigatório)
2. Marca principal (obrigatório)
3. Segmento/nicho (obrigatório)
4. Site (opcional)
5. Instagram (opcional)
6. LinkedIn (opcional)
7. Facebook (opcional)

Sem campo de fundador. Os valores preenchem `client.*` no manifesto e os
placeholders correspondentes em `brand/context.md`.

## 7. Creative & Marketing OS — estrutura de pastas

Nomenclatura: lowercase + kebab-case em todos os diretórios, sem exceção.

```
brand/
├── README.md
├── context.md            # identificação do cliente — prefundido pelo wizard
├── positioning.md         # placeholders orientativos, sem conteúdo inventado
├── audience.md
├── voice.md
└── messaging.md

strategy/
├── README.md
├── objectives.md
├── marketing-strategy.md
├── communication-strategy.md
└── content-pillars.md

marketing/
└── README.md

communication/
└── README.md

channels/
├── README.md
├── instagram/
├── facebook/
├── linkedin/
└── other/

design-system/
├── README.md
├── foundations.md
├── colors.md
├── typography.md
├── composition.md
├── photography.md
└── visual-language.md
                            # todos com estrutura orientativa e placeholders —
                            # nenhuma decisão de marca inexistente é preenchida

references/
├── README.md
├── graphic/
├── photography/
├── typography/
├── editorial/
├── social/
├── campaigns/
└── competitors/

moodboards/
├── README.md
└── moodboard-template.md   # template reutilizável (ver seção 7.1)

assets/
├── README.md
├── logos/
├── images/
├── icons/
├── fonts-reference/
└── other/

campaigns/     README.md apenas
projects/      README.md apenas
analytics/     README.md apenas
memory/        README.md apenas
knowledge/     README.md apenas
standards/     README.md apenas — reaproveita checklist-qualidade.md da skill
workflows/     README.md apenas — reaproveita briefing-diario.md da skill
templates/     README.md apenas — reaproveita roteiro-autoridade.md da skill
```

**Decisão fechada:** `assets/` é o nome canônico (não `shared-assets/`).
`assets/` guarda recursos próprios e persistentes de um cliente,
compartilhados entre os projetos/campanhas/canais *daquele* cliente.
Recursos realmente compartilhados entre clientes diferentes pertencem ao
instalador (`resources/` no repositório do `creatio-os`), não à raiz do
projeto do cliente. Não existe `shared-assets/` na v1.

### 7.1 Template de moodboard

`moodboards/moodboard-template.md` contém, como estrutura fixa (sem
conteúdo preenchido):

- Projeto
- Objetivo
- Conceito
- Direção desejada
- Características visuais
- Características a evitar
- Referências selecionadas
- Observações de direção criativa

Tratado como curadoria intencional — o operador duplica esse arquivo por
moodboard criado (ex.: `moodboards/lancamento-q1.md`), não como uma pasta
solta de imagens.

## 8. Vendorização de recursos (skills)

Claude Code Skills e OpenSquad Skills são conceitos distintos com destinos
distintos — não são tratados como a mesma coisa em nenhum ponto do fluxo:

- **Claude Code Skills** vivem em `resources/skills/claude/` no repositório
  do instalador e são copiadas para `.claude/skills/` no projeto do
  cliente. V1 inclui uma: `creatio-studio`, promovida a recurso homologado
  e versionado pelo instalador (cópia estática do que hoje existe em
  `~/.claude/skills/creatio-studio` — usada como referência de conteúdo
  para construir a v1, mas sem virar dependência em runtime; o instalador
  nunca lê `~/.claude/skills` em tempo de execução).
- **OpenSquad Skills** vivem em `resources/skills/opensquad/` e são
  copiadas para `skills/` na raiz do projeto do cliente — mesmo destino
  onde o próprio `opensquad init` instala as skills que ele traz
  embutidas (confirmado lendo `src/skills.js` do pacote publicado). V1
  não inclui nenhuma; a pasta existe vazia, reservada.

Cada skill vendorizada carrega um campo `version` no front-matter do seu
`SKILL.md`, mantido pelos mantenedores do instalador quando a cópia é
atualizada. `creatio-studio` começa em `1.0.0` — versionamento próprio do
instalador sobre um recurso que ele agora possui, não um dado inventado
sobre um sistema externo.

## 9. Manifesto — `.creatio-os.json`

```json
{
  "schemaVersion": 1,
  "status": "ready",
  "installer": {
    "name": "creatio-os",
    "version": "0.1.1"
  },
  "client": {
    "name": "",
    "brand": "",
    "industry": "",
    "website": "",
    "social": {
      "instagram": "",
      "linkedin": "",
      "facebook": ""
    }
  },
  "opensquad": {
    "version": "",
    "ides": ["claude-code"]
  },
  "skills": {
    "claude": { "creatio-studio": "1.0.0" },
    "opensquad": {}
  },
  "createdAt": "",
  "updatedAt": ""
}
```

Origem de cada valor (nenhum é inventado em tempo de execução):

- `installer.version` — lido do `package.json` do próprio `creatio-os`.
- `client.*` — respostas do wizard (etapa 3).
- `opensquad.version` — conteúdo de `_opensquad/.opensquad-version` no
  projeto do cliente, escrito pelo próprio `opensquad init`.
- `opensquad.ides` — resultado de `detectInstalledIdes` (seção 5.2), ou
  seja, os adapters de IDE realmente encontrados em disco no projeto do
  cliente. **Nunca vem do wizard, nunca é um valor fixo ou padrão, e
  nunca é inferido do que o operador disse ter marcado.** Começa como `[]`
  em `createManifest` e só recebe conteúdo depois de uma detecção real. Um
  manifesto gravado antes da v0.1.1 não tem esse campo; ao reparar um
  projeto assim, o campo é criado com o que a detecção encontrou naquele
  momento e a `opensquad.version` já existente é carregada adiante como
  está.
- `skills.claude.creatio-studio` — campo `version` do front-matter da skill
  vendorizada em `resources/skills/claude/creatio-studio/SKILL.md`.
- `status` — `"ready"` só na etapa 9, e só depois que a validação do
  OpenSquad (etapa 5), a validação do adapter do Claude Code (etapa 5b) e
  a validação final (etapa 8) passaram. `"incomplete"` quando qualquer uma
  delas falha, e também quando a etapa 1 encontra um manifesto `ready`
  cujo adapter do Claude Code não existe mais (rebaixamento para reparo).
- `createdAt` — gravado na primeira escrita do manifesto (seja no caminho
  de falha, `status: "incomplete"`, seja no de sucesso).
- `updatedAt` — atualizado a cada escrita subsequente (ex.: quando uma
  retomada leva o `status` de `"incomplete"` para `"ready"`).

## 10. Tratamento de falha do OpenSquad

Uma falha em `npx opensquad init` é classificada em uma de três causas
distintas, cada uma com sua própria mensagem
(`describeOpenSquadFailure` em `src/lib/opensquad.js`):

1. **`spawn-error`** — o processo `npx` nem chegou a rodar (`child.on
   ('error')`, ex.: `npx` fora do PATH). A mensagem cita o `npx` e orienta
   a verificar a instalação do Node.js/npm.
2. **`exit-code`** — o `npx opensquad init` rodou mas encerrou com código
   ≠ 0 (rede, erro interno do OpenSquad, cancelamento). A mensagem cita o
   exit code e remete à saída do próprio OpenSquad, que foi impressa no
   terminal (`stdio: 'inherit'`).
3. **`version-file-missing` / `empty-version-file`** — o OpenSquad
   aparentemente concluiu (exit 0), mas `_opensquad/.opensquad-version`
   não existe ou está vazio. Pode indicar uma versão diferente do
   OpenSquad; a mensagem pede verificação manual.

Uma quarta mensagem genérica cobre qualquer motivo desconhecido futuro,
sem mascarar o motivo bruto.

Em todas elas:

- **`opensquad.version` nunca é inventado.** A versão só aparece no
  manifesto quando veio de uma leitura real e bem-sucedida de
  `_opensquad/.opensquad-version`; em qualquer caminho de falha ela
  permanece a string vazia do manifesto inicial.
- É reportada claramente no terminal (motivo + próxima ação sugerida).
- Nunca resulta em `status: "ready"` no manifesto.
- Não desfaz nada — nem os artefatos parciais que o próprio OpenSquad possa
  ter gravado, nem nada nosso (porque, pela ordem da seção 5, nada nosso
  existe ainda nesse ponto). Sem rollback destrutivo na v1.
- Permite nova tentativa seguindo o modo retomada da etapa 1: `creatio-os
  init` detecta `status: "incomplete"`, pula o wizard e tenta o OpenSquad de
  novo. Isso é seguro porque o próprio `opensquad init` já é preparado para
  reinicialização (ele mesmo detecta e pula arquivos que já existem).

## 11. Testes

- **Lógica pura** (`scaffold.js`, `manifest.js`, resolução de templates):
  testada com `node:test` contra um diretório temporário — sem tocar rede
  ou processos externos.
- **`skills.js`**: testado copiando `resources/skills/**` fixture para um
  diretório temporário e checando os destinos corretos por tipo (claude vs
  opensquad).
- **`ideDetectors.js` e os gates do `init.js`**: testados contra
  diretórios temporários com os arquivos de adapter criados de verdade
  (o `openSquadRun` injetado nos testes grava os mesmos arquivos que o
  subprocesso real gravaria). Os detectores nunca são mockados.
- **Wizard e integração com OpenSquad**: verificação manual — rodar
  `creatio-os init` de fato numa pasta de teste vazia, incluindo o caminho
  de falha (ex.: derrubar a rede antes da etapa 4) para confirmar que o
  manifesto fica `incomplete` e a retomada funciona.

## 12. Riscos / notas operacionais

- `npx opensquad init` roda `npm install` duas vezes e baixa um browser do
  Playwright — a etapa 4 pode levar minutos e exige rede. Isso é do
  OpenSquad, fora do nosso controle; só reportamos.
- O comportamento de `opensquad init` foi confirmado lendo o código-fonte
  publicado do pacote `opensquad@0.1.15` (não documentado no README) — uma
  versão futura do OpenSquad pode mudar o nome/local de
  `.opensquad-version` ou o destino de `skills/`. Se isso quebrar a
  validação da etapa 5, é o primeiro lugar a checar.
- Pelo mesmo motivo, os caminhos dos adapters de IDE (seção 5.2) são
  acoplados ao layout do OpenSquad publicado. Se uma versão futura mudar
  onde grava o adapter do Claude Code, a etapa 5b passa a acusar Claude
  Code ausente num projeto correto — `src/lib/ideDetectors.js` é o único
  lugar a ajustar.
