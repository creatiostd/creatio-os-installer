# Resultado — primeiro Work interno do Creatio OS

**Work executado e entrega revisada tecnicamente. Aceite humano pendente.**

Em 07/10/2026, executamos `internal-installation-pilot-v1`: produzir um roteiro
de instalação e diagnóstico de um projeto novo, com atenção à localização da
arquitetura operacional no VS Code. O caso deriva de uma dificuldade real já
relatada, mas este ensaio é interno e documental, com verificações locais.

Entrega: [roteiro revisado](candidate/runbook-v2.md).
Identidade: `creatio-os-internal`; registro em
`instance/domain/works/internal-installation-pilot-v1.json`.
Essa raiz contém o Work interno; não é uma instalação completa de cliente.

## Resultado observado

| Medida | Referência anterior | Novo roteiro |
| --- | --- | --- |
| Qualidade documental | 6/12 | 12/12 |
| Aceite técnico pela rubrica | Não atingiu o mínimo 10/12 | Atingiu, sem falha eliminatória |
| Autoria medida | Desconhecida | 257.931 ms iniciais + 37.978 ms de correção = **295.909 ms, cerca de 4min56s** |
| Custo e tokens | Desconhecidos | Desconhecidos |
| Retrabalho observado | Desconhecido | **1 rodada**, solicitada pela coordenação; **0** solicitadas pelo revisor independente |
| Aceite humano | Pendente | Pendente |

O tempo novo inclui leitura de fontes e redação nos intervalos registrados pelo
autor. Exclui preparação do protocolo, coordenação, revisão independente, espera
e decisão humana. Portanto, **não é o tempo total do Work** nem uma medida de
custo de inferência. Os números são evidência local de relógio de parede, sem
telemetria independente de consumo ou cobrança.

A referência é o README preservado do commit
`afc4a81047d4d35edc3fd31c930f85d8f74003ed`. Sua avaliação é retrospectiva diante
da necessidade atual; não afirma que o documento falhava em seu escopo original.

## O que a nova entrega melhorou

| Critério da rubrica fixada antes da autoria | Anterior | Novo |
| --- | ---: | ---: |
| Destino e pré-requisitos | 1 | 2 |
| Arquitetura visível | 0 | 2 |
| Diagnóstico acionável | 1 | 2 |
| Atualização e recuperação | 1 | 2 |
| Autoridade e cenários | 2 | 2 |
| Evidência e clareza | 1 | 2 |

O roteiro explicita origem e destino da instalação, apresenta o mapa
`workspace/domain/managed`, informa como interpretar os diagnósticos e descreve
os limites de atualização e recuperação. Cada dimensão vale até dois pontos.

O especialista e o avaliador atuaram em contextos separados, registrados em
`execution.json`. A revisão inicial obteve 12/12. A coordenação solicitou C1 para
distinguir os testes que ela executou das atividades não realizadas pelo autor.
A revisão independente da versão 2 confirmou o ajuste e manteve 12/12.
Os arquivos originais foram preservados; `review/disposition.json` registra a
resolução sem alterar a evidência original do achado.

## Verificações realizadas

- CLI local `0.3.0-experimental`, catálogo de origem com 38 entradas e comandos
  disponíveis conferidos por execução somente leitura.
- Preflight em pasta vazia retornou `blocked` e saída 2, como esperado.
- Dois testes descartáveis de instalação/upgrade passaram, incluindo preservação
  de conteúdo local e rejeição de drift. O runner externo OpenSquad foi substituído
  por fixture; não houve instalação pela rede.
- Fontes fixadas, fontes complementares, referência anterior e revisões têm hashes
  verificáveis. O protocolo original permaneceu inalterado.
- O planejamento selecionou `installation-specialist` e `evaluation-engineer`.
  A execução foi mediada pela superfície nativa; nenhum Runtime ou conector de
  produção foi ativado, e nenhuma instalação de cliente foi alterada.

## Conclusão e limites

**Há melhor cobertura documental neste caso. Economia de tempo, custo e
retrabalho não foi demonstrada.**

O comando `agents evaluate` retornou **`not-comparable`**. A referência histórica
não tem instrumentação e foi criada em condições diferentes. O novo autor teve
acesso à rubrica e a fontes mais recentes; fontes complementares foram capturadas
durante o processo. A revisão B usou esses suplementos, enquanto a revisão A
retém as limitações de seu corpus original. Essa assimetria impede atribuição
causal da diferença aos especialistas.

Temos um caso exploratório, um avaliador, mascaramento apenas parcial e dois
exemplos mínimos de calibração da fronteira de autoridade. Isso não estabelece
confiabilidade entre avaliadores, eficácia geral ou calibração em produção.
Não foram exercitados instalação externa real, usabilidade no VS Code ou rollback.

O `rework_count` do analisador mantém a definição prévia mais estreita: rodadas
pedidas pelo avaliador independente, portanto zero. `metrics.json` e esta tabela
mostram também o ajuste solicitado pela coordenação, totalizando uma rodada.
Nenhum dado desconhecido foi convertido em custo zero ou ganho estimado.

## Decisão e próximo ciclo

O roteiro revisado está pronto para **avaliação do workspace-owner**. Sua
publicação/promoção e o aceite da entrega permanecem pendentes em `decision.json`;
o Work permanece ativo aguardando essa decisão. As instruções novas continuam
sem calibração de campo generalizável.

Para avaliar eficiência, o próximo ciclo deve executar referência e candidato
sobre casos equivalentes, com as mesmas entradas, versões e condições. É preciso
registrar tempo total por etapa, consumo de tokens quando disponível, base de
preço e todas as rodadas de revisão. Se o host não expuser consumo/custo confiável,
a comparação financeira continuará inconclusiva. Também convém reduzir a
repetição de metadados nos pareceres: a primeira revisão gerou um registro muito
mais extenso que o documento avaliado, uma hipótese de overhead a medir.

## Evidências e reprodução

- Protocolo e rubrica: `protocol.json` e `protocol.sha256`.
- Pareceres: `review/artifact-a-review.json`, `review/artifact-b-review.json`,
  `review/artifact-b-v2-review.json`.
- Medições: `candidate/authoring.json`, `candidate/revision.json`, `metrics.json`.
- Execuções: `evidence/commands.json` e saídas associadas.
- Comparação: `trials.json`, `evaluation.json`, `evaluation-cli.json`,
  `quality-comparison.json`.
- Integridade/entrega: `evidence/final-validation.json`, `delivery-request.json`,
  `delivery-report.json`. `needs-review` é esperado enquanto o aceite humano
  estiver pendente; não significa falha de integridade dos arquivos.

Na raiz deste checkout, reconstrua a análise documental com:

```sh
node docs/evaluations/internal-installation-pilot-v1/analyze.mjs
node bin/creatio-os.js agents evaluate --input docs/evaluations/internal-installation-pilot-v1/trials.json
```

Isso recalcula os relatórios a partir das evidências salvas; não executa novamente
autoria, revisão, instalação ou qualquer ação externa.
