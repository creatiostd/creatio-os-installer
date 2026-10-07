# Entrega real: avisar falha do histórico após upgrade aplicado

Cliente interno: creatio-os-internal. Work: real-delivery-cycle-v4.
Escopo: produto creatio-os-installer no worktree p10-rc.

Lacuna observada: o catch da etapa 9 de upgradeManagedStudio descarta o erro
de gravação do histórico depois de promover snapshot e registro. A CLI imprime
sucesso genérico. O comentário promete aviso, mas nenhum é entregue.

Aceite:
1. Falha real de escrita de histórico retorna historyFile=null e warnings
   com code=UPGRADE_HISTORY_WRITE_FAILED, causeCode do sistema de arquivos
   (ou null), mensagem afirmando aplicação sem rollback, auditoria pendente
   e proibição de repetir update --apply como recuperação de histórico.
2. Snapshot/registro novo permanecem coerentes; pacote anterior e conteúdo do
   cliente preservados. Nenhum replay, rollback ou reparo automático.
3. applyInstanceUpdate expõe warnings; CLI mostra aviso em stderr e resumo
   aplicado com avisos, mantendo exit 0 por ser aplicação concluída.
4. Caminho normal retorna warnings=[] e mantém histórico válido. Prévia,
   no-op e bloqueios anteriores preservam comportamento.
5. Testes reais de filesystem e processo CLI comprovam os dois caminhos.

Limites: resultado desta invocação; não implementa reconciliação persistente,
CLI de recovery, alteração de versão, instalação em cliente ou publicação.
OpenSquad será stubado somente na preparação da instância temporária.

Avaliação de especialistas: entrega sequencial, sem A/B causal. Primeiro uma
implementação enxuta e testada; congelar candidato; revisor independente com
foco em instalação/efeitos parciais procura falhas substantivas. Registrar
adições reproduzíveis, todas as revisões, tempo e consumo. Se nada acrescentar,
não atribuir ganho de correção ao especialista. Custo monetário desconhecido.
