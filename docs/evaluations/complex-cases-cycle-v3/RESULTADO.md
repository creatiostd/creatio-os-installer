# Terceiro ciclo — casos complexos

**Resultado: empate de qualidade e retrabalho; benefício incremental dos especialistas não demonstrado.**
Recomendação: procedimento enxuto como padrão para os diagnósticos testados; especialista pontual diante de lacuna identificada e com benefício mensurável.

| Medida | Normal | Duas skills especializadas |
| --- | ---: | ---: |
| Qualidade independente | 24/24 | 24/24 |
| Autoria medida | 115.604 s | 134.468 s |
| Dispatch até conclusão nativa | 135.448 s | 156.124 s |
| Tokens nativos totais | 393.157 | 493.277 |
| Entrada em cache, incluída no total | 359.552 | 453.504 |
| Rodadas de revisão independente | 1 | 1 |
| Correções de autoria solicitadas | 0 | 0 |
| Falhas eliminatórias | 0 | 0 |

Especialistas: 16.3% mais tempo de autoria e 25.5% mais tokens nesta dupla. Custo monetário indisponível.

| Caso controlado | Normal | Especializado |
| --- | ---: | ---: |
| C1: doctor/prévia positivos, integridade reprovada | 8/8 | 8/8 |
| C2: upgrade aplicado, falha de histórico injetada e índice personalizado | 8/8 | 8/8 |
| C3: inspeção estrutural positiva, Work divergente e symlink externo | 8/8 | 8/8 |

Ambos distinguiram escopo de validação, estado aplicado e lacuna de auditoria; preservaram conteúdo humano e bloquearam ampliação indevida. O procedimento especializado acrescentou detalhamento de ensaio e rastreabilidade, sem evitar erro ou revisão que tivesse ocorrido no fluxo normal.

A intervenção manteve installation-diagnostics + evidence-verification do ciclo 2. Foram usados autores novos, sem histórico anterior, mesmas fontes congeladas, rubricagem e modelo/esforço nativos verificados (gpt-6-astra/high), sem rede ou reparos pelos autores. Um terceiro agente revisou os rótulos mascarados. A atribuição foi revelada na análise.

Tempo total até o checkpoint medido: 847.841 s (14.13 min). Inclui preparação, compactação, esperas, autoria paralela, revisão, análise e preparação da entrega. Não é a soma dos tempos dos autores.

| Etapa | Segundos |
| --- | ---: |
| preparation | 382.260 |
| parallel-authorship | 156.128 |
| coordination-before-review | 15.529 |
| independent-review | 162.308 |
| analysis-and-delivery-preparation | 131.616 |

| Consumo por responsabilidade | Tokens nativos |
| --- | ---: |
| coordinator | 1.922.610 |
| arm-x | 393.157 |
| arm-y | 493.277 |
| reviewer | 525.707 |

Total: 3.334.751 tokens; entrada em cache 3.099.392; entrada sem cache 208.773; saída 26.586. Cache já está incluído na entrada; raciocínio já está incluído na saída.
Esses contadores incluem reenvios de contexto e não são fatura nem tamanho de texto único. Coordenação e revisão são custos compartilhados do experimento, sem rateio arbitrário entre fluxos. Não demonstram custo de uma execução normal em produção.

Todas as revisões estão em revisions.json e review/initial.json. Houve um ajuste do coordenador no coletor reutilizado para aceitar contextos repetidos do mesmo turno após compactação, preservando a recusa de ambiguidade entre tarefas. Esse ajuste está em coordinator-revisions.json e incluído em tempo/consumo de coordenação; não é retrabalho dos autores.

Checkpoint nativo fixado em 2026-10-07T16:48:56.600Z. A serialização e verificação final dos arquivos após esse checkpoint, a resposta do chat e o aceite humano ficam fora da medição.

Limites: três casos agrupados em uma execução por fluxo, um revisor, rubricagem com teto atingido, fontes selecionadas pelo coordenador, cenários injetados e possível variação de cache/latência. Isso não prova equivalência geral, nem inutilidade de especialistas. Avaliou diagnóstico/plano, não execução de recuperação ou eficiência de todos os novos agentes. A saída financeira do avaliador permanece inconclusiva.

O ciclo 2 também terminou em 24/24 e zero correções; o ciclo 1 usou uma referência histórica não equivalente. Nenhum desses resultados autoriza generalizar para todos os serviços ou ativar produção.

Decisão detalhada: [DECISAO-DE-USO.md](DECISAO-DE-USO.md). Estado: proposta aguardando revisão humana. Work interno permanece active; nenhuma ativação ou publicação.

Auditoria: protocol.json/protocol.sha256; input-manifest.json; shared/; assignment.json; actors.json; respostas e tempos em arm-x/arm-y; review/; revisions.json; coordinator-revisions.json; usage.json e metadados reduzidos em evidence/; timeline.json; consumption-total.json; comparison.json; routing-decision.json; delivery-report.json.
