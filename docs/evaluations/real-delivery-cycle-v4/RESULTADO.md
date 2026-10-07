# Entrega real — aviso de auditoria incompleta no upgrade

**Entrega concluída no worktree do instalador; aceite humano pendente. A revisão especializada acrescentou um achado técnico reproduzido e corrigido.**

Antes, o upgrade podia promover pacote e registro, falhar na escrita do histórico e terminar na CLI com apenas “Atualização aplicada”. Agora retorna UPGRADE_HISTORY_WRITE_FAILED, explica o estado aplicado/auditoria pendente e orienta a não repetir update --apply para recriar histórico. O caminho aplicado com aviso mantém exit 0.

O primeiro candidato passou em 26 testes focados e 2673 testes completos. O revisor encontrou F1: depois do upgrade aplicado e da falha de histórico, uma falha ao escrever o índice do workspace descartava o resultado e o aviso. API e CLI reproduziram o problema com índice somente para leitura. A correção conserva error.partialUpdate e mostra o Studio aplicado junto ao erro posterior; exit 1 continua indicando atualização da instância incompleta.

| Evidência | Resultado |
| --- | --- |
| Testes focados finais | 28/28, zero falhas/ignorados |
| Regressão completa final | 2675/2675, zero falhas/ignorados |
| F1 antes/depois | 2 falhas esperadas → 2 testes passam |
| Verificação independente da correção | accept-for-decision; nenhum achado pendente |
| Rodadas de correção solicitadas pela revisão | 1 |
| Correção de preparação dos testes | 1, pelo coordenador, antes da implementação |

Contribuição atribuível à revisão: contraexemplo novo, dois testes de regressão e correção adicional no candidato já verde. A implementação inicial foi do coordenador; a reprodução independente foi do revisor; a correção foi do coordenador e recebeu verificação independente pontual. Relatórios iniciais preservados. Não houve comparação com revisor generalista equivalente, portanto não se prova superioridade das skills nem economia.

As duas skills da revisão foram installation-diagnostics e adversarial-review, aplicadas por agente nativo independente. Isso não ativa os agentes Studio em produção. A intervenção difere dos ciclos diagnósticos anteriores e o trabalho agora é código real, não apenas roteiro.

Tempo total até o checkpoint: 19.14 min. Preparação e candidato enxuto: 5.84 min. Revisão inicial medida pelo revisor: 411.479 s; verificação pontual: 70.388 s. Revisão/regressão/coordenação se sobrepõem; não somar esses tempos.

| Ator | Tokens nativos totais | Entrada em cache, já incluída |
| --- | ---: | ---: |
| coordinator | 4.601.665 | 4.507.008 |
| reviewer | 1.748.853 | 1.656.576 |

Total 6.350.518; entrada sem cache 153.348; saída 33.586. Custo financeiro desconhecido. Esses contadores incluem contexto reenviado e preparação/coordenação do experimento; não são custo unitário de uma operação do instalador. Modelos/esforço: {"coordinator": ["gpt-6-astra/high"], "reviewer": ["gpt-6-astra/high"]}.

Checkpoint fixado em 2026-10-07T17:15:18.948Z. A serialização e verificação final posteriores e a resposta do chat estão excluídas explicitamente. Todas as revisões constam de revisions.json e os metadados reduzidos estão em evidence/.

Roteamento proposto: manter execução enxuta; pedir revisão especializada delimitada quando uma etapa pode alterar estado antes de etapas posteriores falharem, sobretudo ao atravessar API/orquestração/CLI. Ver [DECISAO-DE-USO.md](DECISAO-DE-USO.md). Ganho observado é cobertura de um erro; incidência em produção, incidentes evitados e retorno financeiro são desconhecidos.

Limitações: instâncias descartáveis locais, OpenSquad stubado somente na preparação, execução real do filesystem e da CLI. Testes de negação de permissão rodaram em Darwin sem root; são ignorados em Windows/root. Não foram testados Windows, disco cheio, crashes ou concorrência. A proteção contra declarar Studio aplicado sem upgrade foi inspecionada no ramo condicional pelo revisor, sem terceiro teste de runtime. Avisos são da invocação; não reconciliam histórico antigo. Nenhum rollback/replay/reparo automático foi adicionado.

Arquivos: src/lib/studioUpgrader.js; src/lib/instanceUpdater.js; bin/creatio-os.js; dois arquivos de testes; guia operacional. candidate-v2.patch contém apenas a mudança desta entrega, comparada aos snapshots before/, preservando o trabalho anterior. Controle e plano foram atualizados.

Publicação, merge, commit, instalação em cliente e ativação de produção não realizados. Work interno permanece active aguardando aceite. A recomendação de uso dos fluxos é proposta, sem mudança automática da política de produção.

Auditoria: SPEC.md, initial-state.json, before/, candidate-v1/v2.json e .patch, evidence/red*.log, evidence/green.log, evidence/review-f1-*.log, evidence/full-regression*.log, review.json/.md, review-f1-verification.json, revisions.json, acceptance-map.json, timeline.json, usage.json, consumption-total.json, final-validation.json e delivery-report.json.
