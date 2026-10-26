# Campanha "IA para Negócios": Núcleo de Startups e Tecnologia Apevi

Status: **rascunho para checkpoint humano.** Nada foi publicado nem enviado.
Peças: `deliverables/ia-para-negocios-2026-11/export/` · Fonte editável: `deliverables/ia-para-negocios-2026-11/src/`
PDF de visualização rápida (16:9, 5 páginas: capa, WhatsApp, carrossel e textos): `deliverables/ia-para-negocios-2026-11/Campanha-IA-para-Negocios-Apevi.pdf`

## 1. Briefing

| Item | Valor |
|---|---|
| Evento | Palestra **IA para Negócios: aplicações reais, novas oportunidades e o futuro da inteligência artificial** |
| Data e hora | Quinta-feira, 05/11/2026, 19h |
| Palestrante | Marcelo Kelbert |
| Objetivo | Inspirar empresários e profissionais a descobrir, experimentar e aplicar a IA nos seus negócios |
| Problema da peça (DR-044) | Fazer quem tem um negócio confirmar presença e chegar ao dia 05/11 com uma pergunta na cabeça |
| Objetivo duplo Creatio | **Prospecção:** confirmações agora e novos membros para o Núcleo depois. **Autoridade:** o Núcleo como lugar onde a IA é tratada na prática |
| Local | CEJAS: R. Octaviano Lombardi, 100 - Czerniewicz, Jaraguá do Sul, 89255-055 |
| Entrada | Gratuita, limite de 40 vagas (confirmado pelo cliente em 26/10) |
| Link de inscrição | **Pendente.** Os textos mostram [LINK] |

## 2. Conceito: "a resposta é ao vivo"

Hoje, quem tem um negócio pergunta tudo para a IA. A campanha abre com essa cena: um campo de prompt com a pergunta **"Como a IA entra no meu negócio?"**. Logo abaixo, uma nota escrita à mão responde: **"a resposta é ao vivo"**, e uma seta aponta para o evento.

- O gesto à mão é a parte humana (DR-011), e aqui ele também carrega a mensagem: a máquina pergunta e as pessoas respondem, juntas e no mesmo lugar. É o motivo para ir a um evento presencial sobre IA.
- O fechamento usa os três verbos do objetivo: **Descubra. Experimente. Aplique.**
- Tom: sem hype, sem números sem fonte, sem promessa de resultado. A palavra-chave é "de verdade".

## 3. Sistema visual (fixo em todas as peças, DR-027)

- **Estilo dominante (DR-025/026):** tecnológico editorial. Fundos de marca e uma interface de IA (prompt, cursor, botão de envio) dão o sinal de inovação. O traço de marcador laranja dá a mão humana. A escolha vem do tema (tecnologia aplicada) e do público (empresários, que precisam de clareza e não de efeito).
- **Logos Apevi e Fampesc (rodapé):** recebidas em 26/10 só em versão colorida. Ficam lado a lado no canto inferior direito de todas as peças, sobre uma placa branca com um filete divisor, para manter a leitura no fundo escuro sem alterar as logos. Se houver versões brancas, elas podem substituir a placa nos fundos escuros.
- **Logo:** sem alteração. A branca vai sobre o fundo escuro e a escura sobre o fundo claro. Fica sempre no canto superior esquerdo, com 264 px (336 px na capa, no CTA e no convite).
- **Cores:** todas amostradas da logo. O laranja `#EF5226` é o único acento (DR-028) e o gradiente do símbolo aparece só nos numerais e na palavra-chave. Um véu na cor `#1F093B` protege o texto sobre as fitas de luz (DR-017), sem tocar na logo.
- **Tipografia (DR-029, 3 famílias):**
  - Montserrat 900/800, a geométrica pesada mais próxima da tipografia da logo;
  - JetBrains Mono nos metadados e na interface;
  - Caveat em uma nota manuscrita de no máximo 5 palavras (DR-015).
- **Malha:**
  - convite, capa e CTA usam malha hierárquica;
  - os slides de pauta usam coluna com template fixo (DR-008: cabeçalho, numeral gigante, nome em acento, frase verbo + efeito).
  - Margem de 72 px e unidade de 12 px (DR-049/052). Barra de progresso no carrossel (DR-045).
- **Regras SHOULD quebradas, com justificativa (DR-055):**
  - DR-012 (serifada itálica na palavra-chave) não foi aplicada. A identidade da Apevi é geométrica sem serifa e uma serifa diluiria a marca. A ênfase vem do gradiente e do marcador.
  - Quebra de malha (DR-004) em um único elemento: no slide 7, o laço em volta da data invade a margem.
- **Imagens (DR-039):** nenhuma imagem foi gerada pelo estúdio. Os dois fundos são ativos de marca enviados pelo cliente.

## 4. Peças entregues

| Arquivo | Formato | Fundo / logo |
|---|---|---|
| `whatsapp-convite-1080x1350.png` | Convite para conversa e grupos (4:5) | escuro / branca |
| `whatsapp-status-1080x1920.png` | Status do WhatsApp e Stories (9:16). O conteúdo fica entre 200 e 1650 px, longe da interface do app | escuro / branca |
| `instagram-carrossel-01-capa.png` | Capa: prompt + título | escuro / branca |
| `instagram-carrossel-02-gancho.png` | "Mas o que ela faz de verdade pelo seu negócio?" | claro / escura |
| `instagram-carrossel-03-aplicacoes-reais.png` | Pauta 01 | escuro / branca |
| `instagram-carrossel-04-novas-oportunidades.png` | Pauta 02 | claro / escura |
| `instagram-carrossel-05-futuro-da-ia.png` | Pauta 03 | escuro / branca |
| `instagram-carrossel-06-palestrante.png` | Palestrante | claro / escura |
| `instagram-carrossel-07-cta.png` | Data, chamada para ação e confirmação | escuro / branca |

**Para atualizar local, link ou data:** edite o objeto `EVENTO` em `src/marcas.js` e rode `NODE_PATH=$(npm root -g) node render.mjs` dentro de `src/`. As 9 peças e o PDF (`src/livro.html`) são exportados de novo.

## 5. Textos

### 5.1 WhatsApp: convite principal (listas de transmissão e conversas individuais)

```
Olá! 👋

O *Núcleo de Startups e Tecnologia da Apevi* convida você para uma noite sobre o que a inteligência artificial pode fazer, na prática, pelo seu negócio.

🤖 *IA para Negócios*
_Aplicações reais, novas oportunidades e o futuro da inteligência artificial._

🎤 Palestrante: *Marcelo Kelbert*
📅 Quinta-feira, *05/11*
🕖 *19h*
📍 CEJAS: R. Octaviano Lombardi, 100 - Czerniewicz, Jaraguá do Sul, 89255-055
🎟️ Entrada gratuita · apenas 40 vagas

👉 Garanta sua vaga: [LINK]

Conhece alguém que precisa estar nessa conversa? Encaminhe este convite. 🚀
```

### 5.2 WhatsApp: versão curta para grupos

```
🤖 *IA para Negócios* | 05/11, 19h
Aplicações reais, novas oportunidades e o futuro da IA, com *Marcelo Kelbert*.
Uma noite do Núcleo de Startups e Tecnologia da Apevi.
📍 CEJAS, Jaraguá do Sul · entrada gratuita, 40 vagas
Confirme: [LINK]
```

### 5.3 WhatsApp: lembretes

D-1 (quarta, 04/11), para quem confirmou:
```
⏰ É amanhã! *IA para Negócios* com Marcelo Kelbert.
📅 05/11, às 19h · 📍 CEJAS
Nos vemos lá!
```

D0 (quinta, 05/11, de manhã):
```
Hoje é dia de *IA para Negócios* 🚀
A partir das 19h, com Marcelo Kelbert.
📍 CEJAS: R. Octaviano Lombardi, 100 - Czerniewicz, Jaraguá do Sul
```

### 5.4 Instagram: legenda do carrossel

```
Todo mundo fala de IA. Mas o que ela faz, de verdade, pelo seu negócio?

No dia 05/11, às 19h, o Núcleo de Startups e Tecnologia da Apevi recebe Marcelo Kelbert para a palestra "IA para Negócios: aplicações reais, novas oportunidades e o futuro da inteligência artificial".

Em pauta:
01 · Aplicações reais: como a IA já é usada no dia a dia das empresas
02 · Novas oportunidades: onde a IA abre espaço para inovar
03 · O futuro da IA: o que vem por aí e como se preparar desde já

Uma noite para empresários e profissionais que querem descobrir, experimentar e aplicar a inteligência artificial no próprio negócio.

📍 CEJAS: R. Octaviano Lombardi, 100 - Czerniewicz, Jaraguá do Sul
🎟️ Entrada gratuita · apenas 40 vagas
🔗 Garanta sua vaga pelo link na bio.

Marque quem precisa estar nessa conversa 👇

#InteligenciaArtificial #IAparaNegocios #Inovacao #Startups #Empreendedorismo #Tecnologia #Apevi #JaraguaDoSul #ValeDoItapocu
```
Com o limite de 40 vagas, a chamada das peças passou de "confirme presença" para "garanta sua vaga".

### 5.4b Legenda para Instagram e Facebook (versão "a resposta é ao vivo")

Base comum:
```
Você já perguntou para a IA como ela pode ajudar o seu negócio? 🤖
A gente tem uma sugestão melhor: venha ouvir a resposta ao vivo.

No dia 05/11, às 19h, o Núcleo de Startups e Tecnologia da Apevi recebe Marcelo Kelbert para a palestra "IA para Negócios: aplicações reais, novas oportunidades e o futuro da inteligência artificial".

O que vai estar em pauta:
✅ Aplicações reais: como a IA já é usada no dia a dia das empresas
✅ Novas oportunidades: onde ela abre espaço para inovar no seu negócio
✅ O futuro da IA: o que vem por aí e como se preparar desde já

Para empresários e profissionais que querem sair do discurso e partir para a prática. Descubra. Experimente. Aplique.

📅 Quinta-feira, 05/11 · 19h
📍 CEJAS: R. Octaviano Lombardi, 100 - Czerniewicz, Jaraguá do Sul
🎟️ Entrada gratuita · apenas 40 vagas
```

Fechamento no Instagram:
```
🔗 Garanta sua vaga pelo link na bio.
Marque aqui quem precisa estar nessa conversa 👇

#InteligenciaArtificial #IAparaNegocios #Inovacao #Startups #Empreendedorismo #Tecnologia #Apevi #JaraguaDoSul #ValeDoItapocu
```

Fechamento no Facebook (o link é clicável e menos hashtags funcionam melhor na leitura):
```
👉 Garanta sua vaga: [LINK]
Compartilhe com quem precisa estar nessa conversa.

#IAparaNegocios #JaraguaDoSul #Apevi
```

### 5.5 Texto alternativo (acessibilidade), slide 1

"Arte em roxo e laranja com a logo do Núcleo de Startups e Tecnologia Apevi. Um campo de pergunta de IA diz 'Como a IA entra no meu negócio?', e uma nota escrita à mão responde 'a resposta é ao vivo'. Título: IA para negócios. 05/11, quinta-feira, 19h."

## 6. Calendário (hoje é sexta, 23/10; faltam 13 dias)

| Data | Ação | Canal |
|---|---|---|
| Sex 23/10 | Aprovação das peças pelo Núcleo; definir local e link (local definido em 26/10) | interno |
| Seg 26/10 (D-10) | Lançamento: carrossel no feed, convite 5.1 nas listas, 5.2 nos grupos, status | Instagram, WhatsApp |
| Ter 27/10 | Stories com enquete "Você já usa IA no seu negócio?" e caixinha "O que você quer perguntar sobre IA?" (as respostas vão para o palestrante) | Instagram |
| Qui 29/10 (D-7) | Card do palestrante com foto e vídeo-convite curto do Marcelo | Instagram, WhatsApp |
| Seg 02/11 | **Finados (feriado nacional): não disparar** | — |
| Ter 03/11 (D-2) | Figurinha de contagem regressiva nos Stories; reenvio para quem ainda não confirmou | Instagram, WhatsApp |
| Qua 04/11 (D-1) | Lembrete 5.3 para quem confirmou | WhatsApp |
| Qui 05/11 (D0) | "É hoje" pela manhã; durante o evento, stories ao vivo e fotos | Instagram, WhatsApp |
| Sex 06/11 (D+1) | Agradecimento, pesquisa rápida e convite para conhecer o Núcleo | WhatsApp |
| Até 12/11 (D+7) | Carrossel de recapitulação e cortes da palestra | Instagram, LinkedIn |

## 7. Outros materiais sugeridos

Prioridade: **A** = alto impacto com pouco esforço; **B** = vale fazer; **C** = se houver orçamento e tempo.

**Antes do evento**
1. **(A) Card do palestrante com foto**, para feed e story. Rosto gera confiança. Basta a foto em alta e uma minibio aprovada.
2. **(A) Vídeo-convite do Marcelo** (Reels/status, 15 a 30 s, gravado no celular), respondendo "por que vale ir na quinta?". Constrói autoridade para ele e para o Núcleo.
3. **(A) Arte "Faltam X dias" e "É hoje"** (9:16) no mesmo sistema, para status e stories.
4. **(A) Página de inscrição com QR code.** O Núcleo já usou o Sympla no evento de 14/10. Assim dá para medir confirmações e montar a lista para o pós-evento.
5. **(B) Reels animado:** o cursor digita a pergunta no prompt, as fitas de luz se movem e a nota manuscrita aparece. É a mesma linguagem da campanha em movimento.
6. **(B) Post e capa para LinkedIn** (do Núcleo e do palestrante), porque o público empresarial está lá.
7. **(B) E-mail para a base de associados da Apevi**, reaproveitando a legenda e o convite.
8. **(C) Cartaz A3 com QR code** para a sede da Apevi e parceiros.

**No dia**
9. **(A) Telão de abertura e intervalo (16:9)** com a identidade da campanha e um QR code para a pesquisa ou para entrar no Núcleo.
10. **(B) Moldura de story "Eu fui ao IA para Negócios"** e um backdrop ou roll-up para fotos. Gera conteúdo orgânico dos participantes, com menção ao Núcleo.
11. **(C) Crachás e sinalização de entrada.**

**Depois do evento** (é onde a autoridade se consolida e a prospecção acontece)
12. **(A) Mensagem de agradecimento com pesquisa** de 3 perguntas e convite para o próximo encontro ou para fazer parte do Núcleo.
13. **(A) Carrossel "O que levamos da noite"**, com 3 a 5 ideias validadas pelo palestrante.
14. **(B) Cortes de vídeo da palestra** (Reels de 30 a 60 s). É conteúdo de autoridade para semanas.
15. **(C) Certificado digital de participação**, se fizer sentido para o público.

## 8. Pendências para o checkpoint humano

- [x] Local do evento: CEJAS (aplicado em 26/10).
- [ ] **Link de confirmação/inscrição** e @ oficial do Instagram do Núcleo.
- [ ] **Foto e minibio do palestrante.** O slide 6 está sem foto e sem afirmações sobre a carreira dele, porque nenhuma foi fornecida.
- [x] Entrada gratuita, 40 vagas (aplicado em 26/10).
- [x] Cidade: Jaraguá do Sul.
- [ ] Com 40 vagas, definir como controlar as inscrições (formulário com limite ou lista manual) e quando avisar "vagas esgotadas".
- [ ] Validar com o Núcleo as hipóteses de `contexto-cliente.md` (tom, ICP, posicionamento).
- [ ] Revisão de um sócio com o `checklist-qualidade.md` antes de qualquer envio.

## 9. Checklist de qualidade Creatio

1. **Evidência real:** sem números, tendências ou afirmações de mercado. Local, gratuidade e número de vagas foram informados pelo cliente. ✔
2. **Zero genérico:** as peças partem do tema, dos três verbos do objetivo e dos ativos reais da marca. O conceito "a resposta é ao vivo" responde ao dilema específico de um evento presencial sobre IA. ✔
3. **Voz e posicionamento:** coerentes com o briefing ("aplicações reais"). O tom ainda é hipótese e precisa ser validado. ◐
4. **Objetivo duplo:** as peças de agora servem à prospecção (confirmações). A autoridade se completa com os itens 2, 13 e 14 da seção 7. ◐ (sinalizado)
5. **Checkpoint humano:** nada publicado. Pronto para revisão de um sócio. ✔

## 10. Proveniência

- Logos e fundos: enviados pelo cliente em 2026-10-23. As logos foram só recortadas na margem transparente, com o original preservado em pixels.
- Tipografia: Google Fonts (Montserrat, JetBrains Mono, Caveat), licença OFL.
- Peças: HTML/CSS autoral renderizado com Playwright/Chromium. Nenhuma imagem de IA foi gerada.
