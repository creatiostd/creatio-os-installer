# Creatio Studio

Este diretório é a fonte canônica das competências compartilhadas da agência.
Ele está organizado por responsabilidade, não por fornecedor, modelo ou cliente.

## Mapa operacional

| Área | Responsabilidade | Entrada principal |
| --- | --- | --- |
| `agents/` | identidades profissionais executáveis | arquivos `*.agent.yaml` |
| `skills/` | procedimentos executáveis que realizam capacidades | `<capability>/SKILL.md` |
| `methods/` | modelos conceituais que disciplinam Skills | documentos de método |
| `standards/` | regras transversais obrigatórias | padrões em Markdown |
| `qa/` | verificações mecânicas e critérios determinísticos | critérios de QA |
| `templates/` | esqueletos de entregáveis | arquivos `*.template.md` |
| `context-templates/` | entradas canônicas para instâncias de clientes | grupos de contexto |
| `operator-surface/` | navegação e apresentação para o operador humano | `index.yaml` |
| `studio-intelligence/` | contratos, registros, raciocínio e avaliação | `MANIFEST.yaml` |

Dentro de `studio-intelligence/`, workflows de serviço apenas compõem
referências explícitas para as etapas, papéis, avaliação e checkpoints
definidos nas autoridades correspondentes; não duplicam essas definições.

## Fluxo de operação

```text
Service -> Capability -> Method -> Skill -> Role -> Agent
        -> Evaluation -> Human Decision -> Delivery
```

Use os registros em `studio-intelligence/registry/` para descobrir o que está
declarado, realizado, operacional ou ainda candidato. Não deduza disponibilidade
a partir da simples existência de uma pasta ou Agent.

## Regras de organização

- cliente e projeto não entram neste diretório;
- especialização de canal ou processo pertence a `verticals/`;
- mecanismos genéricos pertencem a `platform-core/`;
- execução e efeitos externos pertencem ao Runtime e seus adapters;
- referências canônicas são preservadas; arquivos não são copiados para criar
  uma segunda autoridade;
- novos serviços só são operacionais quando capacidades, papéis, avaliação e
  checkpoints humanos estiverem coerentes nos registros.
