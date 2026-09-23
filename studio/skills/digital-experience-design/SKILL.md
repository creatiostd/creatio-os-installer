---
id: digital-experience-design
realizes_capability: digital-experience-design
version: "0.1.0-experimental"
purpose: >
  Projetar jornadas e interfaces digitais utilizaveis, acessiveis e coerentes
  com a marca, com estados, conteudo e criterios de aceite verificaveis.
applies_to_agents: [digital-experience-designer]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
source: "studio:skills/digital-experience-design"
---

# Digital Experience Design

## Quando invocar

Use para transformar uma necessidade de usuario e um objetivo de negocio em
uma experiencia digital especificada e inspecionavel. O skill nao presume que
uma interface visualmente refinada seja usavel, acessivel ou pronta para
implementacao.

## Entradas minimas

- usuarios, tarefas e resultados desejados;
- estrategia de marca e direcao aprovadas;
- requisitos funcionais, conteudo, restricoes tecnicas e riscos;
- evidencias existentes e hipoteses a validar.

## Procedimento

1. Delimitar atores, tarefas prioritarias, contexto de uso e metricas de exito.
2. Mapear jornada, arquitetura da informacao e fluxos criticos.
3. Definir hierarquia, conteudo, componentes e estados: vazio, carregamento,
   sucesso, erro, permissao e recuperacao.
4. Aplicar marca sem prejudicar compreensao, consistencia ou desempenho.
5. Verificar navegacao por teclado, semantica, contraste, ampliacao, foco e
   alternativas para conteudo nao textual.
6. Preparar prototipo ou especificacao e testar tarefas criticas com evidencia.
7. Registrar decisoes, hipoteses, divida, riscos e criterios de aceite.

## Saidas

- `experience-definition` e mapa de jornada;
- fluxos, wireframes ou prototipo inspecionavel;
- inventario de componentes, estados e conteudo;
- `design-handoff` com criterios de aceite e pendencias.

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`

## Limites

- Nao afirma validacao de usuario sem sessao ou evidencia observavel.
- Nao declara conformidade de acessibilidade apenas por intencao.
- Nao decide compromisso de implementacao, gosto final ou publicacao.
- Nao substitui engenharia, seguranca, privacidade ou QA independente.
