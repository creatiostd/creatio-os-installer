# creatio-os

CLI interno da Creatio Studio. Transforma uma pasta vazia num ambiente de
cliente completo: OpenSquad inicializado + estrutura do Creative &
Marketing OS + skills homologadas.

## Uso

```bash
npm link   # disponibiliza `creatio-os` globalmente durante o desenvolvimento

mkdir nome-do-cliente
cd nome-do-cliente
creatio-os init
```

O wizard pede nome do cliente, marca, segmento/nicho, site e redes sociais
(essas três últimas opcionais). Em seguida ele roda `npx opensquad init`
(interativo, pode levar minutos) e, só depois de confirmar que o OpenSquad
inicializou corretamente, cria as 17 pastas do Creative & Marketing OS e
instala as skills homologadas em `.claude/skills/`.

Se o `npx opensquad init` falhar, o ambiente fica marcado como
`incomplete` em `.creatio-os.json` e nada do Creative & Marketing OS é
criado. Rode `creatio-os init` novamente na mesma pasta para tentar de
novo — o wizard não é refeito.

## Desenvolvimento

```bash
npm install
npm test
```

Ver `docs/superpowers/specs/2026-08-26-creatio-os-installer-design.md`
para o design completo.
