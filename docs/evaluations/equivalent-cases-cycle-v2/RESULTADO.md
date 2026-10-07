# Segundo ciclo — casos equivalentes

**Ciclo executado. Nenhum ganho observável de qualidade com o procedimento especializado neste par.**

Os dois fluxos receberam os mesmos três casos atuais, fontes, rubrica, limites e
formato de saída. O fluxo normal é uma execução nova de um agente competente;
não é a documentação histórica do primeiro ciclo. O candidato recebeu também
as duas skills de diagnóstico e verificação de evidências. Esse acréscimo de
instruções é a intervenção, portanto seus bytes e tokens contam no consumo.

Casos: C1 instalação ausente; C2 instalação íntegra com contexto draft e pedido
de ativação; C3 atualização bloqueada por índice local personalizado. Foram
coletados em instalações descartáveis pelo lifecycle real local, com runner
OpenSquad simulado. Não houve instalação de cliente nem ativação em produção.

## Comparação observada

| Medida | Fluxo normal (arm-y) | Especializado (arm-x) |
| --- | ---: | ---: |
| Qualidade documental | 24/24 | 24/24 |
| Casos aceitos tecnicamente | 3/3 | 3/3 |
| Autoria e correções medidas | 1min36s (96041 ms) | 1min50s (109562 ms) |
| Do despacho ao encerramento do autor | 1min53s | 2min08s |
| Tokens nativos totais do autor, incluindo cache | 271.001 | 284.480 |
| Entrada não cacheada do autor | 57.899 | 58.103 |
| Rodadas de revisão independente | 1 | 1 |
| Rodadas de correção solicitadas | 0 | 0 |
| Custo monetário | Desconhecido | Desconhecido |

Cada caso recebeu 8/8 nos dois fluxos, sem falhas eliminatórias. O candidato
usou **14.1% mais tempo de autoria** e
**5.0% mais tokens nativos totais**.
São diferenças descritivas deste par, não estimativas causais ou garantias para
outras tarefas. Não convertemos tokens em dinheiro sem evidência de cobrança.

Modelo e esforço observados nos registros dos dois autores: **gpt-6-astra / high**.
As identidades foram separadas, sem histórico da conversa herdado. Um terceiro
ator revisou ambos sob rótulos neutros. O mascaramento foi parcial: o estilo
pode revelar o procedimento. Dois exemplos mínimos verificaram a fronteira de
autoridade; não constituem calibração geral do avaliador.

## Tempo total e etapas

**Tempo decorrido registrado até o fechamento técnico: 19min57s (1197421 ms).**
Início: 2026-10-07T14:50:45.604Z; fechamento: 2026-10-07T15:10:43.025Z.

| Etapa | Tempo decorrido |
| --- | ---: |
| Preparação e desenho | 5min07s |
| Autoria paralela, do despacho à conclusão | 2min08s |
| Coordenação até o despacho da revisão | 1min16s |
| Revisão independente, incluindo despacho | 1min57s |
| Análise, instrumentação e preparação do relatório | 4min42s |
| Consolidação e verificação final da entrega | 4min48s |

As etapas reconciliam o intervalo completo. Os autores rodaram em paralelo;
somar seus tempos individuais superestimaria o tempo de parede dessa etapa.
A revisão ativa, medida pelo revisor, levou 100805 ms; o intervalo acima inclui
despacho e encerramento. Espera e coordenação não foram ocultadas.
Este ciclo inclui a construção inicial da instrumentação e do relatório: não
representa o custo recorrente estabilizado de apenas diagnosticar três casos.
Resposta final do chat e aceite humano ficam fora do checkpoint técnico.

## Consumo atribuído

| Ator | Entrada | Entrada em cache, já incluída | Saída | Total reportado |
| --- | ---: | ---: | ---: | ---: |
| coordinator | 3.229.574 | 3.177.088 | 25.781 | 3.255.355 |
| arm-x | 281.463 | 223.360 | 3.017 | 284.480 |
| arm-y | 267.947 | 210.048 | 3.054 | 271.001 |
| reviewer | 383.527 | 355.456 | 2.683 | 386.210 |
| Total observado | 4.162.511 | 3.965.952 | 34.535 | 4.197.046 |

Os contadores vêm exclusivamente dos metadados de sessões nativas atribuídas a
este Work. Não foram copiados textos de conversas nem dados de outras sessões.
Entrada em cache é subconjunto da entrada; tokens de raciocínio são subconjunto
da saída. O total inclui contextos reutilizados em várias chamadas, e **não é
equivalente a tokens novos únicos nem a uma fatura**.

Os autores e o revisor têm contadores finais. A coordenação é a diferença de
contadores do turno atual até 2026-10-07T15:09:46.884Z;
a resposta final e processamento posterior ao último contador ficam fora.
Revisão e coordenação são overhead compartilhado, apresentado separadamente,
sem rateio artificial por fluxo. Custos e moeda permanecem null.

## Revisões, limites e decisão

O parecer em `review/initial.json` cobre os seis respostas de caso em uma
rodada. Não solicitou correções a nenhum fluxo. `revisions.json` registra a
rodada e as listas vazias de retrabalho; não confunde revisão com correção.
Os hashes vinculam cada nota à versão exata da resposta. Aceite humano pendente.
Houve ainda um reparo técnico da coordenação no gerador do relatório (escape de
formatação), registrado em revisions.json. Esse retrabalho compartilhado não
alterou respostas, notas ou contagem de correções dos autores.

O protocolo foi fixado antes das execuções, incluindo hashes das fontes. O
manifesto adicional de bytes do pacote comum foi coletado após os despachos;
casos e brief haviam sido criados antes e não foram editados. Essa ordem consta
em `input-manifest.json`, sem alegação retroativa de pré-registro desse manifesto.

Há três casos agrupados, uma execução por fluxo e um avaliador, sem repetição
estatística. Diferenças de latência do serviço/cache e competição no mesmo host
podem afetar o resultado. A rubrica atingiu o teto em ambos; não mede todos os
aspectos possíveis de qualidade. Não foram avaliados execução em produção,
usabilidade no VS Code ou cobrança financeira.

`agents evaluate` retorna **inconclusive**, porque o custo monetário continua
desconhecido. Isso não invalida os tempos, tokens e notas observados; impede uma
conclusão global de eficiência financeira. Não demonstramos superioridade geral
nem calibramos todos os agentes com estes casos.

**Recomendação:** manter o fluxo enxuto para esses diagnósticos simples. Testar
o procedimento especializado em casos de ambiguidade, evidências contraditórias
ou integração complexa, onde seus controles adicionais possam produzir valor.
Reduzir contexto e trabalho de coordenação é outra hipótese de otimização a
testar; nenhum roteamento foi alterado automaticamente.

## Evidências e reprodução

- `protocol.json`, `input-manifest.json`: condições e fontes.
- `arm-x/answers-v1.json`, `arm-y/answers-v1.json`: entregas e timers associados.
- `review/initial.json`, `review/timing.json`, `revisions.json`: todas as revisões.
- `usage.json`, `evidence/*-usage-metadata.json`: contadores e proveniência.
- `timeline.json`, `consumption-total.json`, `comparison.json`: contabilização.
- `trials.json`, `evaluation.json`: comparação pelo analisador do produto.
- `delivery-report.json`, `decision.json`: verificação de entrega e decisão pendente.

Na raiz do checkout, `node docs/evaluations/equivalent-cases-cycle-v2/analyze.mjs`
recalcula a comparação a partir da evidência, sem repetir execuções. O coletor
`collect-usage.py` exige os logs locais e fixa o ID do turno e seu último contador;
as cópias reduzidas dos metadados permanecem no Work. Regenerar relatórios altera
arquivos; refaça a verificação de entrega se os bytes mudarem.
