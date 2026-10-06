# creatio-os

CLI interno da Creatio Studio. Transforma uma pasta vazia num ambiente de
cliente completo: OpenSquad inicializado + estrutura do Creative &
Marketing OS + skills homologadas.

## Requisitos

Node.js 20 ou superior (o `npx` correspondente é usado para inicializar o
OpenSquad).

## Uso

```bash
npm link   # disponibiliza `creatio-os` globalmente durante o desenvolvimento

mkdir nome-do-cliente
cd nome-do-cliente
creatio-os init
```

Execute `init` no diretório do cliente, nunca no repositório do instalador.
O comando mostra o destino e recusa o próprio código-fonte como alvo.

Depois da instalação, na pasta do cliente:

```bash
creatio-os doctor       # valida a instância sem escrever arquivos
creatio-os update       # mostra uma prévia da atualização gerenciada
creatio-os update --apply
creatio-os first-use    # mostra a jornada inicial e os pontos de decisão
```

`update --apply` aceita apenas a atualização do Studio gerenciado já prevista
pelo seu upgrader e a migração do índice operacional gerado conhecido. Alterações
desconhecidas no workspace ou no conteúdo do cliente bloqueiam a atualização.
O comando não reinstala o OpenSquad nem ativa conectores.

Para inspecionar uma raiz candidata a leitura em produção, sem ativá-la:

```bash
creatio-os verify-root --root "/caminho/absoluto/do/projeto" \
  --client-id creatio-studio --work-id work-aprovado-001 --path .
```

O resultado confirma apenas a contenção estrutural do caminho. A revisão de
conteúdo, o binding de credencial, o preflight e a decisão de ativação continuam
separados.

O wizard pede nome do cliente, marca principal e segmento/nicho
(obrigatórios), além de site, Instagram, LinkedIn e Facebook (opcionais).
Em seguida ele roda `npx opensquad init` (interativo, pode levar minutos).
Antes de rodar, o `creatio-os` avisa que o OpenSquad vai perguntar quais
IDEs configurar e que **Claude Code precisa ser marcado** (outras IDEs
podem ser marcadas também) — essa seleção é feita manualmente pelo
operador no próprio wizard do OpenSquad, o `creatio-os` não a automatiza.
Só depois de confirmar que o OpenSquad inicializou corretamente **e** que
a integração com Claude Code foi instalada (`.claude/skills/opensquad/SKILL.md`),
ele cria as 17 pastas do Creative & Marketing OS, instala o kernel validado do
Creatio Core (`_creatio-core/`) e o source do squad de planejamento mensal de
conteúdo (`squads/monthly-content-planning/`), e instala as skills homologadas
em `.claude/skills/`. O manifesto só recebe `status: "ready"` depois que a
validação final confirma que tudo foi criado — Claude Code é obrigatório,
então um projeto sem essa integração nunca fica `"ready"`.

### Creatio Core e o squad monthly-content-planning

Além do Creative & Marketing OS (pastas de conteúdo do cliente, preenchidas
pelo operador), toda instância recebe o kernel do Creatio Core em
`_creatio-core/` e o source do squad `monthly-content-planning` em
`squads/monthly-content-planning/` — ambos instalados como source vendorizado
pelo installer, byte a byte, nunca passando pelo mecanismo de `{{client.*}}`
usado nos templates. Os 15 documentos canônicos (`brand/*`, `strategy/*`,
`design-system/*`) nascem com `state: draft` no frontmatter; o Resolver do
Creatio Core (`_creatio-core/resolver/`) só materializa uma instância de
squad como `ready` quando esses documentos estiverem `state: approved` —
até lá, toda instância nasce `status: blocked`, exigindo aprovação humana
antes de produzir conteúdo real.

### Projeto `ready` sem a integração Claude Code

Se um diretório já marcado `"ready"` for detectado sem a integração Claude
Code do OpenSquad (por exemplo, um projeto inicializado antes desta
verificação existir, ou onde só outra IDE foi selecionada), o
`creatio-os init` não trata isso como "já inicializado" e não sai sem
fazer nada. Em vez disso, ele reconhece o ambiente como inconsistente e
reexecuta só a etapa do OpenSquad para dar a chance de selecionar Claude
Code — sem tocar em nada do Creative & Marketing OS ou de qualquer
conteúdo já existente no projeto (edições do operador em `brand/`,
`strategy/`, etc. são preservadas). Se o reparo funcionar, o diretório
volta a ficar `"ready"`; se não, o manifesto continua exatamente como
estava e o operador pode tentar de novo rodando `creatio-os init` outra
vez.

### Proteção contra sobrescrita

Antes de qualquer pergunta do wizard, o `creatio-os init` confere se algum
arquivo ou pasta que ele criaria já existe na pasta atual. Se existir, ele
lista os caminhos em conflito, não altera nada e encerra com erro — cabe a
você remover, renomear ou mover esses itens antes de rodar de novo. A
checagem cobre apenas os caminhos que o próprio creatio-os escreveria:
conteúdo não relacionado que já esteja na pasta nunca bloqueia a
instalação, e uma pasta que já exista (mas sem os arquivos que seriam
criados dentro dela) também não.

### Se algo falhar

Se o `npx opensquad init` falhar, o ambiente fica marcado como
`incomplete` em `.creatio-os.json` e nada do Creative & Marketing OS é
criado. A mensagem distingue os motivos possíveis: falha ao executar o
`npx`, OpenSquad encerrando com erro, OpenSquad aparentemente concluído
mas sem o arquivo `_opensquad/.opensquad-version`, ou OpenSquad concluído
mas sem a integração com Claude Code — nesse último caso a mensagem pede
para rodar `creatio-os init` de novo e marcar Claude Code quando o
OpenSquad perguntar quais IDEs configurar.

Rode `creatio-os init` novamente na mesma pasta para tentar de novo. O
wizard só é pulado se o `.creatio-os.json` da tentativa anterior existir —
ou seja, se a falha aconteceu depois que o wizard já tinha sido
respondido. Se o processo for interrompido antes disso (Ctrl-C durante o
wizard, por exemplo), nenhum manifesto foi gravado e a próxima execução
começa do zero, com o wizard novamente.

## Desenvolvimento

```bash
npm install
npm test
```

Ver `docs/superpowers/specs/2026-08-26-creatio-os-installer-design.md`
para o design completo.
