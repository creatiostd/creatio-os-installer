# Decisão proposta após uma entrega real

**Manter implementação enxuta e usar revisão especializada pontual quando houver
efeitos parciais atravessando etapas da operação.**

Nesta entrega, o implementador corrigiu a perda do aviso entre upgrader, updater
e CLI. O primeiro candidato passou em 26 testes focados e 2673 testes totais.
O revisor independente, usando installation-diagnostics e adversarial-review,
reproduziu uma falha composta não coberta: Studio aplicado, histórico ausente,
escrita posterior do índice negada e aviso descartado pelo tratamento de erro.
O achado F1 provocou dois testes novos e uma correção adicional.

Isso demonstra contribuição concreta **desta revisão**. Não demonstra que as
skills sejam superiores a um revisor generalista competente, pois não houve
comparação equivalente sem elas. Também não prova economia: revisão, reprodução
e correção adicionaram tempo e consumo, registrados no relatório.

| Situação | Uso recomendado |
| --- | --- |
| Diagnóstico com fontes suficientes e operação simples | Responsável único, procedimento enxuto e validação pertinente |
| Alteração já aplicada antes de etapas posteriores terminarem | Revisor com capacidade de instalação/recuperação; verificar estado real, mensagens, auditoria e reexecução |
| Resultado passa por API, orquestração e CLI | Pedir um contraexemplo que comprove propagação de sucesso parcial e erros entre as camadas |
| Dúvida técnica concreta que persiste ou teste aponta perda de estado | Especialista delimitado à lacuna, com teste e critério de encerramento |
| Mais agentes apenas por a tarefa parecer complexa | Não justificado pelos três ciclos anteriores |

Contrato recomendado para essa revisão: candidato congelado, arquivos exatos,
invariantes, riscos observados, orçamento de tempo e um relatório curto com
reproducer. Encerrar após achados verificáveis; checar a correção apenas no
escopo do achado. Registrar custo total sem atribuir toda a eficiência à autoria.

O ganho observado aqui é reduzir a chance de entregar comunicação incorreta
de uma falha parcial. Frequência em produção, incidentes evitados e retorno
financeiro permanecem desconhecidos. Aprovação humana e publicação continuam
separadas da revisão técnica.
