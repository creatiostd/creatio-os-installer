---
id: quality-review
version: "0.3.0-experimental"
purpose: >
  Auditar temas, brief criativo e peças produzidas do período contra os standards
  universais do Core antes da aprovação final humana — nunca deixar passar lacuna
  silenciosamente. Inclui filesystem validation obrigatória por
  piece.assets[].asset_ref.
applies_to_agents: [quality-reviewer]
# Concrete Vertical binding (state-machine ref, write location, output path)
# is OWNED by the consuming Vertical — see W6 bindings layer. Studio
# does not encode any specific Vertical's state machine, run, or path.
transitions_emitted:
  - "piece: draft -> proposed (qa_verdict: pass)"
  - "piece: draft -> draft (qa_verdict: blocked, asset FILE_MISSING — peça não transiciona)"
  - "piece: proposed -> draft (qa_verdict: blocked + rework_reason + blocking_findings)"
  - "brief: proposed -> draft (only when piece reprove truly invalidates brief premises)"
changelog:
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      O passo 3 passa a invocar a Skill `claim-verification` por peça
      (comando `creatio-os claims check` mais julgamento por linha) em vez
      de repetir o critério textual de `evidence-before-assertion`. A
      tabela de cobertura semântica continua como referência do
      julgamento.
    issue: "claim-verification design spec (docs/superpowers/specs/2026-09-23-claim-verification-design.md)"
  - version: "0.2.0-experimental"
    date: "2026-08-28"
    change: >
      Adicionada filesystem validation obrigatória: por peça, para cada
      asset_ref em piece.assets[], resolve a entry do manifest, resolve
      file_path, e verifica que o arquivo existe em assets/<file_path>.
      Se algum asset estiver ausente, qa_verdict: blocked, peça permanece
      draft+working, e blocking_findings inclui ASSET_FILE_MISSING
      apontando exatamente qual file_path. O state machine
      validate_package continua intacto como última defesa em
      delivery-approval.promote; este gate no QA é a defesa precoce.
    issue: "finding::asset-completeness-gap::82152b34 (E2E 2 FAIL)"
---

## Framework operacional

1. Ler os artefatos do período produzido pelos skills anteriores
   (`themes.md` approved, `creative-brief.md` draft, `assets.manifest.yaml`
   e todo `pieces/**/*.md` draft) — os paths concretos são definidos pelo
   Vertical que consome este skill.
2. **Filesystem validation por peça (obrigatória, antes de qualquer outra
   checagem):**
   - Para cada peça, ler `piece.assets[]` no frontmatter.
   - Para cada `asset_ref` em `piece.assets[]`:
     - Resolver a entry correspondente em `assets.manifest.yaml` pelo
       `logical_id` (= `asset_ref`).
     - Da entry, ler `file_path`.
     - Verificar que o arquivo existe no caminho resolvido pelo Vertical
       (path concreto definido pelo Vertical que consome este skill), é
       não-vazio, e seu tipo MIME (ou primeiro byte mágico, no caso de
       imagem: PNG, JPEG, etc.) é coerente com o `media_type` declarado
       na entry.
   - Se qualquer asset estiver ausente, vazio ou tipo incorreto:
     - `qa_verdict: blocked`.
     - Peça permanece em `(state: draft, location: working)` — **não**
       transiciona para `proposed`.
     - `blocking_findings` deve incluir
       `{ "code": "ASSET_FILE_MISSING", "asset_ref": ..., "file_path": ... }`
       (ou `ASSET_FILE_EMPTY` / `ASSET_FILE_TYPE_MISMATCH` conforme o
       caso).
     - O `rework_reason` deve apontar o caminho de retorno (Producer
       deve re-invocar a capability de materialização).
   - **Não** emitir `qa_verdict: pass` enquanto algum asset estiver
     faltando. O Quality Reviewer é a **defesa precoce**; o
     `validate_package` do state machine (L96-100) continua sendo a
     última defesa em `delivery-approval.promote`, mas isso não
     isenta o QA de fazer a checagem.
3. Verificar contra os 3 standards: `evidence-before-assertion`
   (invocar a Skill `claim-verification` por peça: `creatio-os claims
   check` encontra e confere as afirmações, e o julgamento de cada linha
   do registro usa a seção "Cobertura semântica de generalizações"
   abaixo; um registro com bloqueio reprova a peça), `context-grounded` (toda decisão é
   rastreável a um documento de contexto aprovado ou sinaliza lacuna
   explicitamente), `human-checkpoint-always` (nenhuma peça foi
   publicada sem aprovação — nesta instância, nenhuma tool de publish
   foi sequer concedida, então este critério é sempre satisfeito por
   construção neste workflow).
4. Verificar rastreabilidade: toda peça referencia um tema válido de
   `themes.md`, e todo tema referencia um pilar válido de
   `strategy/content-pillars.md`.
5. Compilar os achados — aprovações e reprovações — em `review.md`,
   `state: draft`, sem decidir sozinho a aprovação final: o review é o
   insumo para o checkpoint humano `kind: delivery-approval`, não um
   substituto dele.
6. **Mutação obrigatória do frontmatter de cada peça revisada** (peça no
   diretório `pieces/{canal}/` produzido pelo Vertical que consome este
   skill):
   - Aprovada: setar `state: proposed`, `proposed_at: <ISO8601>`,
     `qa_verdict: pass`.
   - Reprovada por filesystem: permanece `state: draft` (não
     transiciona), `qa_verdict: blocked`, `rework_reason: <texto curto>`,
     `blocking_findings: [{code: ASSET_FILE_MISSING, ...}]`.
   - Reprovada por standard: volta `state: draft` (ou mantém draft, sem
     mudar), `qa_verdict: blocked`, `rework_reason: <texto curto>`,
     `blocking_findings: [<lista de standards falhos>]`.
   - Esta mutação é o que materializa a transição `piece: draft → proposed`
     (ou `proposed → draft`) do state machine; sem ela a transição não
     é executável.
7. Se algum item reprovar, sinalizar exatamente qual peça e qual
   standard/código falhou — nunca aprovar implicitamente por omissão.

## Cobertura semântica de generalizações (evidence-before-assertion)

Além da checagem textual de "tem fonte citada?" exigida pelo standard
`evidence-before-assertion` v0.1.0, o Quality Reviewer deve aplicar
também uma checagem **semântica** do tipo de afirmação. As construções
abaixo **não** devem ser aceitas automaticamente como "argumento
conceitual" sem que o contexto aprovado (`brand/`, `strategy/`,
`design-system/`, `analytics/`, `channels/`) sustente o que elas
implicitamente afirmam:

| Construção | Pressupõe | Exige no contexto |
|---|---|---|
| "todo time", "toda empresa", "todo mundo" | universalidade | nenhum trecho sustenta que TODOS os casos são assim |
| "sempre", "nunca" | frequência absoluta | nenhum trecho sustenta SEMPRE/NUNCA |
| "normalmente", "frequentemente", "em geral" | alta frequência | nenhum trecho sustenta uma frequência > 50% |
| "cada ciclo", "todo mês", "toda semana" | periodicidade universal | nenhum trecho sustenta a periodicidade como invariante |
| "tende a", "costuma" | tendência (>50% dos casos) | nenhum trecho sustenta a tendência |
| "resultado previsível é X", "consequência natural é Y" | causalidade determinística | nenhum trecho sustenta a relação causal |
| "o público", "os leitores" (sem qualificador) | comportamento único do público | o público é definido em `brand/audience.md`; se o trecho não cita esse doc, é generalização |

**Regra:** se uma dessas construções aparece em uma peça e o trecho
apontado da peça não cita o documento de contexto que sustentaria o
pressuposto, o veredito é `evidence-before-assertion: falha, e onde`
apontando a construção exata e o trecho.

**Não** se aplica a: citações entre aspas de um cliente fictício, exemplos
rotulados como exemplo, e a formulação de problema/questão ("antes de
produzir, qual versão vale como referência?"), que descrevem a
situação, não afirmam frequência.

## Estrutura mínima de `review.md`

```yaml
---
state: draft
version: 1
approved_at: null
approved_by: null
source: "studio:skills/quality-review"   # authorship source, not a vertical
supersedes: null
---
```

```markdown
# Revisão de qualidade — {period}

## Resumo
<aprovado / aprovado com ressalvas / reprovado, e por quê>

## Filesystem validation (pré-condição)
<por peça: cada asset_ref → manifest entry → file_path → filesystem;
ok ou blocking_finding code>

## Por peça
### {canal}/{slug}
- evidence-before-assertion: <ok | falha, e onde>
- context-grounded: <ok | falha, e onde>
- filesystem (assets): <ok | blocking_finding code>
- rastreabilidade a tema/pilar: <ok | falha>
```

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
