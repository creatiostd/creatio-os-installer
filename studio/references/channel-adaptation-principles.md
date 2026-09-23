---
id: channel-adaptation-principles
version: "0.2.0-experimental"
scope: studio-reference
applies_to_skills: [multichannel-adaptation]
applies_to_agents: [multichannel-producer]
status: reference
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona a subseção "Sequências de e-mail" à seção 7 (estruturas
      fora da cobertura de adapters de canal social), distinguindo uma
      sequência coordenada de e-mails (arco narrativo, lógica de
      branching/supressão/reentrada) da newsletter avulsa já coberta
      pelo adapter OpenSquad. Não altera nenhuma seção existente.
    issue: "email-sequence skill gap analysis — fallback extension"
# A Studio reference is fallback/extension material — narrower in authority
# than a Method (does not justify a Skill's steps) and narrower in scope
# than a vendor adapter's best-practice files. It exists for the residual
# case: no bound vendor adapter resolves a best-practice for the requested
# channel_id/format_id, or the requested content type falls outside any
# adapter's declared coverage entirely. See section 1 for the precedence
# rule against resources/creatio-core/adapters/<vendor>/.
---

# Princípios de Adaptação por Canal — referência de fallback

## 1. Propósito, escopo e precedência

Este documento é uma referência **Studio-owned e vendor-agnostic**. Ele
não substitui nem duplica o best-practice de um adapter de vendor vinculado
(ex.: `resources/creatio-core/adapters/opensquad/`, que resolve
`channel_id`/`format_id` para arquivos de best-practice específicos e
testados por canal). Quando um adapter vinculado cobre o par
canal/formato solicitado, **o adapter tem precedência** — esta referência
não deve ser consultada nem citada como fonte naquele caso.

Esta referência existe para dois casos residuais:

- **Fallback**: um adapter está vinculado, mas não cobre o `channel_id`
  ou `format_id` específico solicitado (ou nenhum adapter está vinculado
  à instância).
- **Extensão**: o tipo de conteúdo solicitado está fora do domínio de
  cobertura de adapters de canal social existentes (ex.: landing page,
  press release, case study — ver seção 7).

Fora desses dois casos, esta referência não deve ser usada como fonte de
guidance primária.

## 2. Quando consultar este documento

1. O `multichannel-producer` resolveu o adapter vinculado à instância (se
   houver) e confirmou que ele **não** declara `best_practice_file_exists`
   para o `channel_id`/`format_id` pedido.
2. Ou nenhum adapter está vinculado à instância corrente.
3. Ou o tipo de peça pedido (landing page, press release, case study,
   etc.) não corresponde a nenhum canal/formato coberto por adapter.

Em qualquer um desses casos, o produtor consulta as seções relevantes
abaixo em vez de bloquear o step por ausência de best-practice.

## 3. Rastreabilidade de proveniência

Toda peça produzida deve registrar, no frontmatter, de onde veio a
guidance de canal usada — nunca implícito:

```yaml
guidance_source: "vendor-adapter:opensquad@0.1.15"
# ou, quando esta referência foi usada:
guidance_source: "fallback-generic:channel-adaptation-principles@0.1.0-experimental"
```

Isso permite auditoria posterior (ex.: identificar peças que usaram
fallback genérico e são candidatas a ganhar um adapter dedicado quando o
canal amadurecer).

## 4. Fórmulas de gancho e headline (agnósticas de canal)

Estruturas recorrentes que funcionam independente do canal, a adaptar ao
tom e formato de cada peça:

- **Número + benefício específico**: liderar com uma quantidade concreta
  ligada a um resultado desejável, em vez de uma afirmação vaga.
- **Pergunta que expõe uma lacuna**: uma pergunta que o público
  reconhece como sua própria dúvida, sem respondê-la no próprio gancho.
- **Antes/depois**: contrastar um estado indesejado com o estado
  alcançável, implicando o caminho entre os dois.
- **Contraintuitivo/quebra de mito**: abrir contestando uma crença comum
  do público-alvo, desde que sustentável com evidência no corpo da peça.
- **Problema → agitação → direção**: nomear o problema, intensificar a
  consequência de ignorá-lo, apontar (sem entregar tudo) o caminho de
  solução.
- **Instrucional direto**: prometer um resultado replicável em N passos
  ou em um tempo definido.

A escolha entre essas estruturas depende do pilar/tema de origem (ver
`creative-brief.md`) e da posição do público no funil — não é uma escolha
livre por peça.

## 5. Princípios de call-to-action (CTA)

- Uma peça carrega **uma** CTA principal; múltiplas CTAs concorrentes
  diluem a ação pretendida.
- Verbo no imperativo, sem ambiguidade sobre o que a pessoa faz a seguir.
- A urgência, quando usada, precisa ser real (prazo, quantidade, contexto
  do funil) — urgência fabricada corrói a credibilidade do canal.
- A CTA deve casar com o estágio de funil do tema (uma peça de
  descoberta não pede a mesma ação que uma peça de decisão).
- Posicionar a CTA onde a atenção do formato tende a estar mais alta
  (nem sempre é só o fechamento da peça — em formatos longos, uma CTA
  intermediária pode ser necessária).
- O próximo passo deve ser de fricção mínima: um link, uma resposta, uma
  ação de um toque — nunca uma sequência de decisões.

## 6. Eixos de calibração de tom (quando não há best-practice de canal)

Na ausência de um best-practice de canal específico, calibrar a peça
nestes quatro eixos, com base no que se sabe do canal-alvo e do público:

| Eixo | Extremos | Como decidir |
|---|---|---|
| Formalidade | institucional ↔ conversacional | tom de voz aprovado + expectativa do canal |
| Densidade | uma ideia por peça ↔ argumentação completa | limite de atenção típico do formato |
| Dependência visual | texto autossuficiente ↔ texto-legenda de um visual | se a peça tem `role: primary_visual` |
| Direção | transmissão (broadcast) ↔ conversa (resposta esperada) | se o canal tem historicamente engajamento bidirecional |

Essa calibração não substitui um best-practice quando ele existe — é o
critério a aplicar apenas na ausência de um.

## 7. Estruturas de tipo de conteúdo fora da cobertura de adapters de canal social

Os adapters de canal social cobrem formatos de feed/story/post/thread.
Os tipos abaixo não têm best-practice de adapter equivalente hoje e usam
o esqueleto genérico desta seção até que um adapter os cubra:

**Landing page**
1. Proposta de valor (o que muda para quem chega, em uma frase).
2. Benefícios concretos (não features) que sustentam a proposta.
3. Prova social (evidência de que a promessa já se cumpriu para outros).
4. Tratamento de objeção (a dúvida mais provável de quem não converte).
5. CTA única, repetida no topo e no fechamento.

**Press release**
1. Manchete factual, sem adjetivação promocional.
2. Lide (5W: quem, o quê, quando, onde, por quê) no primeiro parágrafo.
3. Corpo com uma citação atribuída a uma pessoa nomeada.
4. Boilerplate institucional padronizado.
5. Contato para apuração.

**Case study**
1. Desafio do cliente, em termos do próprio cliente (não da solução).
2. Solução aplicada, descrita em nível de decisão, não de feature.
3. Resultado com métrica verificável.
4. Citação do cliente.
5. CTA para o próximo passo de quem se identifica com o desafio.

**Sequências de e-mail** (distinta de newsletter avulsa)

O adapter cobre `email-newsletter` como peça única e independente — essa
cobertura segue valendo para o conteúdo de cada e-mail individual. Uma
**sequência** é um conjunto coordenado de e-mails ligados por uma lógica
compartilhada de progressão, saída e supressão, que o adapter não
modela. Use esta subseção além do best-practice de newsletter sempre que
o pedido for uma série, não uma peça avulsa.

- *Estratégia da sequência* (definida uma vez, vale para toda a série):
  arco narrativo (a jornada entre o primeiro e o último e-mail),
  objetivo de sucesso (a ação que encerra a sequência), objetivo de
  saída sem sucesso (quando parar de enviar mesmo sem a ação de
  sucesso — ex.: N e-mails sem abertura, cancelamento, prazo expirado).
- *Estrutura por e-mail dentro da série* (além dos campos padrão da
  peça): a posição no arco e o que ela precisa cumprir sozinha (nenhum
  e-mail pode depender de o destinatário ter lido o anterior para fazer
  sentido); uma CTA principal coerente com essa posição (mesma regra da
  seção 5); a condição de disparo (tempo fixo desde o e-mail anterior,
  ou um evento como abertura/clique/não-abertura).
- *Lógica de fluxo*: branching (comportamento em um e-mail muda qual é
  o próximo enviado), supressão (condições que retiram o destinatário
  da sequência antes do fim — converteu por outro canal, pediu
  remoção, deixou de ser elegível), reentrada (se e quando a mesma
  pessoa pode voltar a entrar na mesma sequência).
- *Tipos recorrentes* (o tipo determina o arco e a cadência, não o
  conteúdo peça a peça): onboarding, nutrição de lead, reengajamento,
  win-back, lançamento faseado, aprofundamento pós-evento,
  upsell/upgrade orientado a uso, drip educacional sem oferta direta.

Toda peça pertencente a uma sequência carrega os campos
`sequence_id`/`sequence_position`/`exit_condition` no frontmatter (ver
`multichannel-adaptation/SKILL.md`, "Estrutura mínima de uma peça").

## 8. Fundamentos de SEO (apenas para peças indexáveis)

Aplica-se somente a peças em canais indexáveis por busca (ex.: blog,
landing page) — não a posts efêmeros de rede social:

- Alinhar a peça a uma intenção de busca identificável, não apenas a uma
  palavra-chave isolada.
- Estruturar com hierarquia escaneável (um H1, subtítulos que resumem a
  seção abaixo deles).
- Meta description (quando o formato do canal expõe uma) deve resumir o
  valor da peça, não repetir o título.

## 9. Relação com o adapter Creatio Core (OpenSquad)

O adapter em `resources/creatio-core/adapters/opensquad/` cobre, na
versão testada `0.1.15`, 12 canais e 20 mapeamentos de formato (feed,
reels e stories de Instagram; post e artigo de LinkedIn; post e thread de
Twitter; vídeo longo e shorts de YouTube; blog post; newsletter de
e-mail; broadcast de WhatsApp), cada um com um arquivo de best-practice
próprio e testado. Esta referência **nunca** substitui esse adapter
dentro da cobertura declarada por ele — apenas preenche a lacuna fora
dela.

## 10. Manutenção

Este documento nasce na versão `0.1.0-experimental`, sem changelog prévio.
Revisões devem seguir o mesmo padrão de `changelog:` usado em
`studio/skills/multichannel-adaptation/SKILL.md` (version, date, change,
issue), registrado no frontmatter quando o conteúdo mudar de forma
material.
