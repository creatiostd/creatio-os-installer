---
name: vidiq
version: 1.0.0
description: Usa o vidIQ como ferramenta de apoio à estratégia de YouTube da Creatio Studio — pesquisa de palavras-chave, ângulo e título de vídeo, análise de canais concorrentes, auditoria de canal e leitura de métricas. Use sempre que o pedido envolver YouTube (ideia de vídeo, título, descrição, tags, thumbnail, benchmark de concorrente, desempenho de canal), mesmo que o usuário não diga "vidIQ" explicitamente.
license: Uso interno — Creatio Studio
---

# vidIQ

O vidIQ é uma ferramenta de inteligência para YouTube. Esta skill define **como usar seus dados** nos entregáveis da Creatio Studio. Ela complementa a skill `creatio-studio` (autoridade + prospecção, evidência antes de afirmação, checkpoint humano) e não a substitui.

## Regras que não mudam

- **Dado do vidIQ é evidência; opinião não é.** Volume, concorrência, score, views e tendências só entram no entregável se vieram de uma leitura real da ferramenta (tela, export ou resposta de MCP/API) fornecida na conversa. Nunca estime, arredonde "de cabeça" ou invente um número do vidIQ. Sem acesso aos dados, diga isso e entregue apenas o método e as perguntas a verificar.
- **Cite a origem.** Todo número vem com: canal/palavra-chave, métrica, período e data da leitura.
- **Escopo do cliente.** Um cliente por vez. Nunca misture dados, canais ou palavras-chave de clientes diferentes.
- **Sem ação em nome do cliente.** Não publique, não altere metadados de vídeo, não conecte contas e não rode ações no canal sem aprovação humana de um dos sócios. Esta skill produz recomendações, não publicações.
- **Autoridade antes de volume.** Palavra-chave com muito volume e nenhuma aderência ao posicionamento do cliente é descartada ou sinalizada — não buscamos tráfego qualquer, buscamos referência de nicho e oportunidade comercial.

## Roteamento — o que fazer e quando

| Situação | Fluxo |
|---|---|
| Ideia de vídeo / pauta | Pesquisa de palavra-chave → ângulo → título |
| Otimizar vídeo existente | Auditoria de metadados |
| Entender o nicho | Benchmark de concorrentes |
| Revisar desempenho | Leitura de métricas do canal |

Antes de qualquer fluxo, carregue o contexto do cliente (`creatio-studio/references/contexto-cliente.md`). Se estiver vazio, preencha primeiro.

## Fluxo 1 — Palavra-chave, ângulo e título

1. Partir do posicionamento do cliente, não da ferramenta: qual autoridade esse vídeo constrói?
2. Levantar no vidIQ 3–5 palavras-chave candidatas e registrar para cada: volume, concorrência e score, como a ferramenta os apresenta.
3. Priorizar o equilíbrio entre **demanda real, concorrência alcançável e aderência ao nicho do cliente**. Justificar a escolha com os dados lidos.
4. Propor 3 títulos com ângulos distintos, cada um com a palavra-chave principal e uma promessa verificável (sem clickbait que o vídeo não cumpre).
5. Indicar o gancho dos primeiros segundos e a ideia de thumbnail em uma linha cada.

## Fluxo 2 — Auditoria de metadados

Para título, descrição, tags, thumbnail e capítulos de um vídeo existente: listar o estado atual, o que o vidIQ aponta (quando houver leitura), e a mudança sugerida com o motivo. Entregar como lista de alterações para aprovação, nunca aplicadas diretamente.

## Fluxo 3 — Benchmark de concorrentes

1. Definir com o sócio responsável a lista de canais (3–5). Não adicionar canais por conta própria.
2. Para cada canal: frequência de postagem, vídeos de melhor desempenho no período, temas e formatos recorrentes — somente com dados lidos.
3. Concluir com **lacunas** (o que ninguém cobre bem) e **oportunidades de posicionamento** para o cliente. Separar fato observado de interpretação.

## Fluxo 4 — Leitura de métricas do canal

Reportar o que mudou (views, retenção, inscritos, origem de tráfego — o que a leitura contiver) comparando períodos iguais. Distinguir correlação de causa; uma hipótese é rotulada como hipótese. Terminar com no máximo 3 ações priorizadas.

## Formato de entrega

- Resumo em 3 linhas: recomendação, principal evidência, risco.
- Tabela de dados com fonte e data da leitura.
- Itens "não verificado" explicitamente marcados.
- Linha final: **"Aguardando aprovação de um dos sócios."**

## Limites

- vidIQ mede YouTube. Não extrapole para Instagram, TikTok ou LinkedIn.
- Scores e estimativas do vidIQ são estimativas da ferramenta, não dados oficiais do YouTube; quando a decisão for importante, cruzar com o YouTube Studio do cliente.
- Se o acesso ao vidIQ (conta, MCP, export) não estiver disponível, pare e peça o dado — não preencha lacunas.
