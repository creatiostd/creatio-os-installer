# Decisão de uso dos fluxos — proposta após o terceiro ciclo

**Recomendação: usar o procedimento enxuto como padrão nos diagnósticos testados.**
Os ciclos equivalentes simples e complexos empataram em qualidade e retrabalho.
No terceiro ciclo, os especialistas adicionaram 16,3% ao tempo de autoria e
25,5% aos tokens nativos. Não identificamos uma classe testada em que essas duas
skills tenham produzido benefício incremental demonstrável.

O fluxo normal já é um agente competente com instruções do repositório, fontes,
critérios de aceite e limites de autoridade. Enxuto não significa dispensar
evidência, integridade, contenção, revisão exigida ou decisão humana.

| Situação | Fluxo recomendado | Evidência para avançar |
| --- | --- | --- |
| Diagnóstico rotineiro, escopo conhecido e fontes suficientes | Um responsável, procedimento enxuto | Diagnóstico fundamentado, próxima ação, bloqueios e verificação pertinente |
| Contradição entre doctor, prévia e integridade | Mesmo fluxo, comparando o que cada verificação prova | Predicados reconciliados; causa desconhecida explicitada; bloqueio preservado |
| Upgrade aplicado com auditoria incompleta e conteúdo personalizado | Mesmo fluxo para diagnóstico; recuperação condicionada ao plano e à autoridade | Estado real verificado; preservação e disposição dos conflitos; nenhuma repetição cega |
| Divergência cliente/Work/raiz/caminhos | Mesmo fluxo para diagnóstico e bloqueio | Identidades coerentes, contenção e decisões específicas; pronto estruturalmente não autoriza produção |
| Lacuna técnica persiste após uma passagem fundamentada ou revisão encontra erro relevante | Acionar um especialista com pergunta e entrega delimitadas | Resolução documentada da lacuna ou correção do erro; medir esforço adicional |
| Nova capacidade fora da competência demonstrada do responsável | Avaliar especialista pela capacidade exigida | Exemplo verificado da capacidade, saída testável e comparação no contexto real |
| Ação com decisão humana obrigatória | Preservar decisão humana e revisão exigida em qualquer fluxo | Autoridade específica e evidência correspondente; especialistas não substituem aprovação |

Os gatilhos de escalonamento são uma proposta de operação, **não uma eficácia
já comprovada pelo experimento**. Complexidade, quantidade de agentes ou riqueza
do texto não bastam para justificar escalonamento.

Na seleção pontual:

- Instalação: installation-specialist quando faltar uma solução verificável de
  migração, preservação ou recuperação.
- Integração: integration-engineer quando houver lacuna de contrato, contenção
  ou vínculo que o diagnóstico comum não conseguiu resolver.
- Arquitetura: systems-architect quando for preciso decidir entre alternativas
  com dependências e restrições ainda não resolvidas.
- Avaliação/qualidade: evaluation-engineer ou quality-reviewer para discriminar
  resultados e revisar de forma independente quando isso for exigido.

Somente installation-diagnostics + evidence-verification foram testadas como
intervenção neste ciclo. Os demais papéis acima são hipóteses de seleção, não
agentes cuja eficiência tenha sido demonstrada aqui.

Cada escalonamento deve registrar: lacuna concreta, critério de sucesso,
evidência anterior, especialista/capacidade escolhidos, limite de esforço,
resultado, tempo, tokens e revisões. Manter o especialista quando evitar falha
relevante, aumentar pelo menos dois pontos no caso ou reduzir retrabalho com
qualidade preservada. Em empate, exigir benefício conjunto de tempo e consumo;
custo financeiro requer dados de preço e faturamento.

**Próxima avaliação útil:** uma entrega real delimitada que tenha encontrado
uma lacuna técnica, comparando capacidade de resolver e validar o problema.
Este ciclo mediu diagnóstico e plano de ação, não a execução das recuperações.
Evitar outra rodada ampla apenas aumentando a dificuldade textual.

Status: proposta aguardando revisão humana. Nenhuma política de roteamento,
ativação de produção, instalação de cliente ou autoridade foi alterada.
