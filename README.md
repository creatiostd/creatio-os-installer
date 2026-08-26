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
e, só depois de confirmar que o OpenSquad inicializou corretamente **e que
o Claude Code foi configurado**, cria as 17 pastas do Creative & Marketing
OS e instala as skills homologadas em `.claude/skills/`. O manifesto só
recebe `status: "ready"` depois que a validação final confirma que tudo foi
criado.

### Claude Code é obrigatório

O `npx opensquad init` abre uma seleção de IDEs/ferramentas em que o
**Antigravity já vem marcado e o Claude Code não** — e o OpenSquad não
oferece nenhuma opção de linha de comando para escolher a IDE. Por isso o
`creatio-os init` imprime um aviso logo antes de chamá-lo:

> ⚠️  Marque "Claude Code" — é o ambiente principal e obrigatório para o
> Creatio OS. Você pode marcar outras IDEs também, se usar.

Depois que o OpenSquad termina, o `creatio-os` confere nos arquivos reais
gravados em disco quais IDEs foram de fato configuradas
(`.claude/skills/opensquad/SKILL.md` para o Claude Code,
`.agent/rules/opensquad.md` + `.agent/workflows/opensquad.md` para o
Antigravity) e registra exatamente essa lista em `opensquad.ides` no
manifesto — nunca o que foi respondido no wizard, nunca um valor padrão.

Se o OpenSquad concluir sem o Claude Code configurado, o ambiente fica com
`status: "incomplete"` (nunca `ready`), **nenhuma pasta do Creative &
Marketing OS é criada e nenhuma skill é instalada**. Para corrigir: rode
`npx opensquad init` novamente, marque "Claude Code" na seleção de IDEs
(pode marcar outras também) e rode `creatio-os init` novamente na mesma
pasta.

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

Numa retomada, o Creative & Marketing OS só é criado se ainda não existir:
uma pasta já montada em execução anterior nunca é recriada por cima, então
o que você já escreveu em `brand/context.md` e nos demais arquivos é
preservado.

### Projeto antigo marcado como pronto sem Claude Code

Uma pasta com `status: "ready"` no manifesto mas sem a integração do Claude
Code em disco (situação possível em ambientes criados pela v0.1.0, antes
desta checagem existir) não é mais tratada como "já inicializada". O
`creatio-os init` reporta a inconsistência e rebaixa o manifesto para
`status: "incomplete"`, para que a execução seguinte retome e conserte a
instalação do OpenSquad.

Só o status muda: nenhum arquivo é apagado, o manifesto nunca é removido, e
todo o conteúdo do cliente (pastas do Creative & Marketing OS, skills já
instaladas, versão real do OpenSquad já registrada) permanece intacto.

## Desenvolvimento

```bash
npm install
npm test
```

Ver `docs/superpowers/specs/2026-08-26-creatio-os-installer-design.md`
para o design completo.
