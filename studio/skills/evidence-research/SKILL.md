---
id: evidence-research
realizes_capability: evidence-research
version: "0.1.0-experimental"
purpose: >
  Reunir, qualificar e sintetizar evidencias para trabalhos estrategicos e
  criativos, preservando origem, limitacoes, contradicoes e incerteza.
applies_to_agents: [engagement-lead, research-evidence-specialist]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
source: "studio:skills/evidence-research"
---

# Evidence Research

## Quando invocar

Use quando um Work precisa transformar fontes fornecidas ou legitimamente
acessiveis em base auditavel para uma decisao. Nao use para inventar pesquisa,
substituir validacao de campo ou promover inferencias a fatos.

## Entradas minimas

- pergunta de decisao e escopo;
- fontes disponiveis e suas identidades;
- restricoes de privacidade, prazo e acesso;
- contexto aprovado e hipoteses declaradas.

Se a pergunta, a origem de uma fonte ou a permissao de uso estiver ausente, o
trabalho registra a lacuna antes de prosseguir.

## Procedimento

1. Formular as perguntas que a evidencia precisa esclarecer.
2. Inventariar fontes e classificar origem, recencia, cobertura e limitacoes.
3. Extrair observacoes rastreaveis sem misturar interpretacao.
4. Sintetizar convergencias, contradicoes, desconhecidos e hipoteses.
5. Relacionar cada conclusao candidata as fontes que a sustentam.
6. Declarar o que a evidencia nao permite concluir e as proximas validacoes.

## Saidas

- `evidence-map` com identidade e qualidade das fontes;
- `research-synthesis` com observacoes, interpretacoes e implicacoes separadas;
- `uncertainty-register` com lacunas, contradicoes e riscos de decisao.

As saidas nascem candidatas e nao se tornam contexto canonico sem decisao
humana de promocao.

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`

## Limites

- Nao fabrica dado ausente nem oculta fonte desfavoravel.
- Nao trata uma amostra limitada como representativa.
- Nao decide direcao, compromisso, risco, promocao canonica ou publicacao.
- Nao aciona coleta externa invasiva ou uso de dado sem autorizacao.
