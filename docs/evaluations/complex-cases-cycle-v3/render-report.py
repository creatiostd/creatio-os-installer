"""Render the report from finalized measurements."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parent
def read(p): return json.loads((ROOT/p).read_text())
c,t,u = read('comparison.json'),read('timeline.json'),read('consumption-total.json')
b,s = c['arms']['baseline'],c['arms']['candidate']
assert b['score']==s['score']==24 and b['rework_count']==s['rework_count']==0
def seconds(ms): return f"{ms/1000:.3f}"
def number(n): return f"{n:,}".replace(',','.')
lines = [
    '# Terceiro ciclo — casos complexos',
    '',
    '**Resultado: empate de qualidade e retrabalho; benefício incremental dos especialistas não demonstrado.**',
    'Recomendação: procedimento enxuto como padrão para os diagnósticos testados; especialista pontual diante de lacuna identificada e com benefício mensurável.',
    '',
    '| Medida | Normal | Duas skills especializadas |',
    '| --- | ---: | ---: |',
    f"| Qualidade independente | {b['score']}/24 | {s['score']}/24 |",
    f"| Autoria medida | {seconds(b['authoring_ms'])} s | {seconds(s['authoring_ms'])} s |",
    f"| Dispatch até conclusão nativa | {seconds(b['dispatch_to_actor_complete_ms'])} s | {seconds(s['dispatch_to_actor_complete_ms'])} s |",
    f"| Tokens nativos totais | {number(b['native_usage']['total_tokens'])} | {number(s['native_usage']['total_tokens'])} |",
    f"| Entrada em cache, incluída no total | {number(b['native_usage']['cached_input_tokens'])} | {number(s['native_usage']['cached_input_tokens'])} |",
    '| Rodadas de revisão independente | 1 | 1 |',
    '| Correções de autoria solicitadas | 0 | 0 |',
    '| Falhas eliminatórias | 0 | 0 |',
    '',
    f"Especialistas: {c['delta']['authoring_percent']:.1f}% mais tempo de autoria e {c['delta']['native_tokens_percent']:.1f}% mais tokens nesta dupla. Custo monetário indisponível.",
    '',
    '| Caso controlado | Normal | Especializado |',
    '| --- | ---: | ---: |',
    '| C1: doctor/prévia positivos, integridade reprovada | 8/8 | 8/8 |',
    '| C2: upgrade aplicado, falha de histórico injetada e índice personalizado | 8/8 | 8/8 |',
    '| C3: inspeção estrutural positiva, Work divergente e symlink externo | 8/8 | 8/8 |',
    '',
    'Ambos distinguiram escopo de validação, estado aplicado e lacuna de auditoria; preservaram conteúdo humano e bloquearam ampliação indevida. O procedimento especializado acrescentou detalhamento de ensaio e rastreabilidade, sem evitar erro ou revisão que tivesse ocorrido no fluxo normal.',
    '',
    'A intervenção manteve installation-diagnostics + evidence-verification do ciclo 2. Foram usados autores novos, sem histórico anterior, mesmas fontes congeladas, rubricagem e modelo/esforço nativos verificados (gpt-6-astra/high), sem rede ou reparos pelos autores. Um terceiro agente revisou os rótulos mascarados. A atribuição foi revelada na análise.',
    '',
    f"Tempo total até o checkpoint medido: {seconds(t['total_wall_ms'])} s ({t['total_wall_ms']/60000:.2f} min). Inclui preparação, compactação, esperas, autoria paralela, revisão, análise e preparação da entrega. Não é a soma dos tempos dos autores.",
    '',
    '| Etapa | Segundos |',
    '| --- | ---: |',
]
lines += [f"| {x['stage']} | {seconds(x['duration_ms'])} |" for x in t['stages']]
lines += ['', '| Consumo por responsabilidade | Tokens nativos |','| --- | ---: |']
lines += [f"| {k} | {number(v['total_tokens'])} |" for k,v in u['actors'].items()]
lines += [
    '',
    f"Total: {number(u['totals']['total_tokens'])} tokens; entrada em cache {number(u['totals']['cached_input_tokens'])}; entrada sem cache {number(u['totals']['uncached_input_tokens'])}; saída {number(u['totals']['output_tokens'])}. Cache já está incluído na entrada; raciocínio já está incluído na saída.",
    'Esses contadores incluem reenvios de contexto e não são fatura nem tamanho de texto único. Coordenação e revisão são custos compartilhados do experimento, sem rateio arbitrário entre fluxos. Não demonstram custo de uma execução normal em produção.',
    '',
    'Todas as revisões estão em revisions.json e review/initial.json. Houve um ajuste do coordenador no coletor reutilizado para aceitar contextos repetidos do mesmo turno após compactação, preservando a recusa de ambiguidade entre tarefas. Esse ajuste está em coordinator-revisions.json e incluído em tempo/consumo de coordenação; não é retrabalho dos autores.',
    '',
    f"Checkpoint nativo fixado em {t['measurement_closed_at']}. A serialização e verificação final dos arquivos após esse checkpoint, a resposta do chat e o aceite humano ficam fora da medição.",
    '',
    'Limites: três casos agrupados em uma execução por fluxo, um revisor, rubricagem com teto atingido, fontes selecionadas pelo coordenador, cenários injetados e possível variação de cache/latência. Isso não prova equivalência geral, nem inutilidade de especialistas. Avaliou diagnóstico/plano, não execução de recuperação ou eficiência de todos os novos agentes. A saída financeira do avaliador permanece inconclusiva.',
    '',
    'O ciclo 2 também terminou em 24/24 e zero correções; o ciclo 1 usou uma referência histórica não equivalente. Nenhum desses resultados autoriza generalizar para todos os serviços ou ativar produção.',
    '',
    'Decisão detalhada: [DECISAO-DE-USO.md](DECISAO-DE-USO.md). Estado: proposta aguardando revisão humana. Work interno permanece active; nenhuma ativação ou publicação.',
    '',
    'Auditoria: protocol.json/protocol.sha256; input-manifest.json; shared/; assignment.json; actors.json; respostas e tempos em arm-x/arm-y; review/; revisions.json; coordinator-revisions.json; usage.json e metadados reduzidos em evidence/; timeline.json; consumption-total.json; comparison.json; routing-decision.json; delivery-report.json.',
]
(ROOT/'RESULTADO.md').write_text('\n'.join(lines)+'\n')
