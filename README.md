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

O wizard pede nome do cliente, marca principal e segmento/nicho
(obrigatórios), além de site, Instagram, LinkedIn e Facebook (opcionais).
Em seguida ele roda `npx opensquad init` (interativo, pode levar minutos)
e, só depois de confirmar que o OpenSquad inicializou corretamente, cria
as 17 pastas do Creative & Marketing OS e instala as skills homologadas em
`.claude/skills/`. O manifesto só recebe `status: "ready"` depois que a
validação final confirma que tudo foi criado.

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
`npx`, OpenSquad encerrando com erro, ou OpenSquad aparentemente concluído
mas sem o arquivo `_opensquad/.opensquad-version`.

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
