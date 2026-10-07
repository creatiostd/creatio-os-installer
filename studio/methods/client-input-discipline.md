---
id: client-input-discipline
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [brand-strategy-formulation, content-strategy-formulation]
applies_to_agents: [brand-strategist, content-strategist]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
# A Studio Method is the discipline that justifies a Skill's steps. This
# one separates what the client knows from what the client believes, and
# keeps the unbiased first reading (v1) beside the client-validated one
# (v2). The register shape lives in
# `studio/templates/client-input-register.template.md`.
---

# Disciplina de input do cliente (Stone vs Opinion + Two-Views)

## 1. Propósito

Separar o que o cliente **sabe** do que o cliente **acredita**, para que
uma crença nunca entre como evidência numa proposta estratégica. Quando o
cliente valida uma proposta, preservar a leitura sem viés (v1) ao lado da
versão validada (v2) e tornar cada divergência uma decisão humana
explícita.

## 2. Três classes de input do cliente

| Classe | Definição | Destino |
|---|---|---|
| `stone` | Afirmação sobre o mundo (mercado, público, produto, resultados) com fonte checável: documento, dado com origem ou fato público | **Evidência**, citando a fonte |
| `opinion` | Afirmação sobre o mundo sem fonte checável ("nosso público é premium", "o concorrente X está perdendo força") | Nunca é evidência; vira **Suposição** ou **pergunta de pesquisa** |
| `diretriz` | Decisão ou restrição que o cliente já tomou (orçamento, escopo, segmentos excluídos, prazos obrigatórios) | **Restrição obrigatória** da proposta; não é evidência e não é questionada |

Os destinos no registro são `evidencia` (stone), `suposicao` ou
`pergunta-pesquisa` (opinion) e `restricao` (diretriz).

## 3. Regras de classificação

- Uma afirmação sobre o mundo sem fonte checável é `opinion` por padrão; ela nunca é promovida a `stone` sem fonte.
- Uma `stone` com fonte inacessível ou desatualizada é rebaixada a `opinion`, com o motivo registrado em `motivo_rebaixamento`.
- Uma frase que mistura fato e crença é dividida em itens separados, cada um com sua classe.
- Uma `opinion` de que a proposta precisa vira **Suposição**, citando seu `in-NN`. Uma `opinion` testável vira **pergunta de pesquisa**, com a fonte que a resolveria.
- O agente classifica. O operador pode corrigir qualquer classificação no checkpoint; a correção é registrada em `corrigido_por`.

## 4. Two-Views

- A **v1** sempre existe: é formulada somente com stones, diretrizes e evidência aprovada ou pública; opinions entram na v1 somente como suposições ou perguntas de pesquisa, nunca como evidência nem como base de uma decisão proposta. A proposta leva `view: v1` no frontmatter.
- A **v2** e a matriz só existem quando há validação com o cliente. O feedback da validação é classificado como novos `in-NN`, a proposta validada leva `view: v2` e cada divergência entre v1 e v2 entra na seção 3 do registro (Matriz Two-Views). A v2 é um artefato separado: a v1 nunca é sobrescrita nem editada depois que a v2 existe; o registro aponta as duas em `proposal_v1` e `proposal_v2`.
- Sem validação, o registro declara `validacao_cliente: nao-realizada` e a v1 vai sozinha para o checkpoint.
- As regras da matriz (o que o agente pode sugerir e quando uma proposta pode ser promovida) estão no template `client-input-register`.

## 5. O que o método nunca faz

- Nunca registra uma decisão humana: a matriz só sugere ações; `decisao_humana`, `decidido_por` e `decidido_em` ficam nulos até o checkpoint.
- Nunca descarta uma opinion em silêncio: toda opinion aparece no registro.
- Nunca verifica na web a fonte de uma stone: isso é trabalho do `claim-verification`, pelo ledger da proposta.
- Nunca questiona uma diretriz: ela restringe a proposta; se a proposta não cabe na diretriz, isso vira uma decisão não resolvida.
