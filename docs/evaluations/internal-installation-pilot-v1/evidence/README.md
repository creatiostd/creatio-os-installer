# Evidências do Work interno

O registro `commands.json` contém executável, argumentos, diretório, horários,
duração e código de saída de cada verificação. Os arquivos `*.stdout.txt` e
`*.stderr.txt` preservam as saídas; stderr vazio significa ausência de mensagem,
não ausência de resultado.

- **version:** CLI local `0.3.0-experimental`.
- **source-inventory:** 38 entradas da origem; não representa uma instalação de cliente.
- **empty-preflight:** saída 2, `blocked`, com manifestos ausentes. Esse bloqueio é
  o resultado correto para o diretório temporário vazio identificado no registro.
- **cli-help:** superfície real dos comandos disponíveis.
- **lifecycle-tests:** dois testes aprovados. Executam instalação/upgrade em
  diretórios descartáveis, com o runner externo OpenSquad substituído por fixture.
  Verificam preservação de conteúdo e rejeição de drift; não constituem uma
  instalação real do OpenSquad pela rede.

Essas durações medem verificações locais. Não são tempo de autoria do roteiro,
tempo total do Work, latência humana ou uma medição comparável ao README histórico.

A identidade em `../instance/` é exclusiva do produto interno. Esse diretório
contém o registro canônico do Work; não é uma instalação completa de cliente.
O planejamento usa explicitamente o catálogo de origem. A execução de rascunho
ocorre na superfície nativa do host e não abre uma sessão de Runtime.
