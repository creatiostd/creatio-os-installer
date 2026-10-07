"""Finalize evidence from recorded native counters; never rerun an upgrade."""
import json
import hashlib
from pathlib import Path
from datetime import datetime

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent.parent.parent
def read(name): return json.loads((ROOT/name).read_text())
def save(name, data): (ROOT/name).write_text(json.dumps(data, indent=2, ensure_ascii=False)+'\n')
def ms(t): return int(datetime.fromisoformat(t.replace('Z','+00:00')).timestamp()*1000)
def num(n): return f'{n:,}'.replace(',','.')
u,a = read('usage.json'),read('actors.json')
review,verification = read('review.json'),read('review-f1-verification.json')
assert verification['recommendation']=='accept-for-decision'
assert not verification['unresolved_findings']
for f in read('candidate-v2.json')['files']:
    assert hashlib.sha256((REPO/f['path']).read_bytes()).hexdigest()==f['sha256']
assert u['actors']['reviewer']['completed_at']
start=u['actors']['coordinator']['started_at']
end=u['actors']['coordinator']['counter_checkpoint_at']
v1=read('candidate-v1.json')['frozen_at']
v2=read('candidate-v2.json')['frozen_at']
durations = {
    'total_through_native_checkpoint_ms':ms(end)-ms(start),
    'preparation_and_lean_candidate_ms':ms(v1)-ms(start),
    'initial_review_self_reported_ms':round(review['timing']['duration_seconds']*1000),
    'targeted_fix_verification_self_reported_ms':round(verification['timing']['duration_seconds']*1000),
}
save('timeline.json', {
    'started_at':start,'candidate_v1_frozen_at':v1,'review_dispatched_at':a['reviewer']['dispatched_at'],
    'candidate_v2_frozen_at':v2,'review_final_completion_at':u['actors']['reviewer']['completed_at'],
    'measurement_closed_at':end,'durations':durations,
    'scope':'Includes preparation, lean implementation, test-fixture correction, independent review, waits, F1 reproduction/correction, both full regressions and consolidation through pinned native counter. Final serialization/check/chat excluded.',
    'parallelism':'Review overlaps full regression and coordinator bookkeeping. Durations are not additive.',
})
keys=('input_tokens','cached_input_tokens','cache_write_input_tokens','output_tokens','reasoning_output_tokens','total_tokens')
totals={k:sum(x['usage'][k] for x in u['actors'].values()) for k in keys}
assert totals['input_tokens']+totals['output_tokens']==totals['total_tokens']
totals['uncached_input_tokens']=totals['input_tokens']-totals['cached_input_tokens']
save('consumption-total.json', {
    'actors':{k:v['usage'] for k,v in u['actors'].items()},'totals':totals,'cost':None,
    'semantics':'Native repeated-context counters, including cache; cached input belongs to input, reasoning output belongs to output. Not monetary billing. Reviewer includes initial review, coordination update and targeted fix verification.',
})
save('decision.json', {
    'work_id':'real-delivery-cycle-v4','state':'pending-human-acceptance',
    'technical_result':'Real warning propagation fix, including independently discovered F1 compound failure; 28 focused and 2675 full tests PASS.',
    'demonstrated_contribution':'One reproduced P2 defect absent from the green v1 regression; two regression tests and one correction round caused by independent review.',
    'causal_specialist_superiority_proven':False,'financial_savings_proven':False,
    'recommendation':'Lean implementation, targeted independent specialist review for partial effects across operation stages and API/CLI boundaries.',
    'production_policy_changed':False,'client_installation_performed':False,
})
models={k:sorted(set(c['model']+'/'+str(c['effort']) for c in v['model_contexts'])) for k,v in u['actors'].items()}
lines=[
    '# Entrega real — aviso de auditoria incompleta no upgrade',
    '',
    '**Entrega concluída no worktree do instalador; aceite humano pendente. A revisão especializada acrescentou um achado técnico reproduzido e corrigido.**',
    '',
    'Antes, o upgrade podia promover pacote e registro, falhar na escrita do histórico e terminar na CLI com apenas “Atualização aplicada”. Agora retorna UPGRADE_HISTORY_WRITE_FAILED, explica o estado aplicado/auditoria pendente e orienta a não repetir update --apply para recriar histórico. O caminho aplicado com aviso mantém exit 0.',
    '',
    'O primeiro candidato passou em 26 testes focados e 2673 testes completos. O revisor encontrou F1: depois do upgrade aplicado e da falha de histórico, uma falha ao escrever o índice do workspace descartava o resultado e o aviso. API e CLI reproduziram o problema com índice somente para leitura. A correção conserva error.partialUpdate e mostra o Studio aplicado junto ao erro posterior; exit 1 continua indicando atualização da instância incompleta.',
    '',
    '| Evidência | Resultado |',
    '| --- | --- |',
    '| Testes focados finais | 28/28, zero falhas/ignorados |',
    '| Regressão completa final | 2675/2675, zero falhas/ignorados |',
    '| F1 antes/depois | 2 falhas esperadas → 2 testes passam |',
    '| Verificação independente da correção | accept-for-decision; nenhum achado pendente |',
    '| Rodadas de correção solicitadas pela revisão | 1 |',
    '| Correção de preparação dos testes | 1, pelo coordenador, antes da implementação |',
    '',
    'Contribuição atribuível à revisão: contraexemplo novo, dois testes de regressão e correção adicional no candidato já verde. A implementação inicial foi do coordenador; a reprodução independente foi do revisor; a correção foi do coordenador e recebeu verificação independente pontual. Relatórios iniciais preservados. Não houve comparação com revisor generalista equivalente, portanto não se prova superioridade das skills nem economia.',
    '',
    'As duas skills da revisão foram installation-diagnostics e adversarial-review, aplicadas por agente nativo independente. Isso não ativa os agentes Studio em produção. A intervenção difere dos ciclos diagnósticos anteriores e o trabalho agora é código real, não apenas roteiro.',
    '',
    f"Tempo total até o checkpoint: {durations['total_through_native_checkpoint_ms']/60000:.2f} min. Preparação e candidato enxuto: {durations['preparation_and_lean_candidate_ms']/60000:.2f} min. Revisão inicial medida pelo revisor: {review['timing']['duration_seconds']:.3f} s; verificação pontual: {verification['timing']['duration_seconds']:.3f} s. Revisão/regressão/coordenação se sobrepõem; não somar esses tempos.",
    '',
    '| Ator | Tokens nativos totais | Entrada em cache, já incluída |',
    '| --- | ---: | ---: |',
]
lines += [f"| {k} | {num(v['usage']['total_tokens'])} | {num(v['usage']['cached_input_tokens'])} |" for k,v in u['actors'].items()]
lines += [
    '',
    f"Total {num(totals['total_tokens'])}; entrada sem cache {num(totals['uncached_input_tokens'])}; saída {num(totals['output_tokens'])}. Custo financeiro desconhecido. Esses contadores incluem contexto reenviado e preparação/coordenação do experimento; não são custo unitário de uma operação do instalador. Modelos/esforço: {json.dumps(models,ensure_ascii=False)}.",
    '',
    f"Checkpoint fixado em {end}. A serialização e verificação final posteriores e a resposta do chat estão excluídas explicitamente. Todas as revisões constam de revisions.json e os metadados reduzidos estão em evidence/.",
    '',
    'Roteamento proposto: manter execução enxuta; pedir revisão especializada delimitada quando uma etapa pode alterar estado antes de etapas posteriores falharem, sobretudo ao atravessar API/orquestração/CLI. Ver [DECISAO-DE-USO.md](DECISAO-DE-USO.md). Ganho observado é cobertura de um erro; incidência em produção, incidentes evitados e retorno financeiro são desconhecidos.',
    '',
    'Limitações: instâncias descartáveis locais, OpenSquad stubado somente na preparação, execução real do filesystem e da CLI. Testes de negação de permissão rodaram em Darwin sem root; são ignorados em Windows/root. Não foram testados Windows, disco cheio, crashes ou concorrência. A proteção contra declarar Studio aplicado sem upgrade foi inspecionada no ramo condicional pelo revisor, sem terceiro teste de runtime. Avisos são da invocação; não reconciliam histórico antigo. Nenhum rollback/replay/reparo automático foi adicionado.',
    '',
    'Arquivos: src/lib/studioUpgrader.js; src/lib/instanceUpdater.js; bin/creatio-os.js; dois arquivos de testes; guia operacional. candidate-v2.patch contém apenas a mudança desta entrega, comparada aos snapshots before/, preservando o trabalho anterior. Controle e plano foram atualizados.',
    '',
    'Publicação, merge, commit, instalação em cliente e ativação de produção não realizados. Work interno permanece active aguardando aceite. A recomendação de uso dos fluxos é proposta, sem mudança automática da política de produção.',
    '',
    'Auditoria: SPEC.md, initial-state.json, before/, candidate-v1/v2.json e .patch, evidence/red*.log, evidence/green.log, evidence/review-f1-*.log, evidence/full-regression*.log, review.json/.md, review-f1-verification.json, revisions.json, acceptance-map.json, timeline.json, usage.json, consumption-total.json, final-validation.json e delivery-report.json.',
]
(ROOT/'RESULTADO.md').write_text('\n'.join(lines)+'\n')
