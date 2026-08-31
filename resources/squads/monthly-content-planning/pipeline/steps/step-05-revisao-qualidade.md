---
execution: subagent
agent: quality-reviewer
model_tier: powerful
# inputFile: sumario de execucao do step 4 (working path, sem transformacao).
# O QR tambem le cada peca diretamente em _working/{run_id}/pieces/**;
# o inputFile abaixo eh o ponto de entrada canonico, nao a unica fonte.
inputFile: projects/monthly-planning/{period}/_working/{run_id}/pieces-summary.md
# outputFile: review consolidado no working path.
outputFile: projects/monthly-planning/{period}/_working/{run_id}/review.md
---

# Step 5 — Revisar qualidade do período

Executar a skill `quality-review` (v0.2.0) do agente Quality Reviewer
sobre `projects/monthly-planning/{period}/_working/{run_id}/themes.md`
(approved), `creative-brief.md` (draft), `assets.manifest.yaml` e todo
`pieces/**/*.md` (draft).

## Filesystem validation (pré-condição obrigatória)

**Antes** de qualquer outra checagem, o Quality Reviewer deve validar
o filesystem por peça, conforme `quality-review` v0.2.0 framework
operacional item 2:

- Para cada `piece.assets[].asset_ref`:
  - Resolver a entry em `assets.manifest.yaml` pelo `logical_id`.
  - Da entry, ler `file_path`.
  - Verificar que `assets/<file_path>` existe, é não-vazio, e tem tipo
    coerente com `media_type`.
- Se qualquer asset estiver ausente, vazio ou com tipo incorreto:
  - `qa_verdict: blocked`.
  - Peça permanece em `(state: draft, location: working)` — **não**
    transiciona para `proposed`.
  - `blocking_findings` deve incluir
    `{ "code": "ASSET_FILE_MISSING" | "ASSET_FILE_EMPTY" | "ASSET_FILE_TYPE_MISMATCH", "asset_ref": ..., "file_path": ... }`.

Não emitir `qa_verdict: pass` enquanto algum asset estiver faltando.
O `validate_package` do state machine (L96-100) continua sendo a
última defesa em `delivery-approval.promote`, mas isso não isenta o
QA de fazer a checagem precoce.

## MUTAÇÃO OBRIGATÓRIA DO FRONTMATTER DE CADA PEÇA

Esta é a peça central do `piece.review-pass` (state machine). Para cada
`projects/monthly-planning/{period}/_working/{run_id}/pieces/{canal}/{seq}-{slug}.md`:

**Aprovada** (transição `draft → proposed`, location permanece `working`):
- `state: draft` → `state: proposed`
- `proposed_at: {data ISO8601}`
- `qa_verdict: pass`

**Reprovada por filesystem** (peça permanece em `draft`, **não**
transiciona):
- `state: draft` (mantém; não muda para `proposed`)
- `qa_verdict: blocked`
- `rework_reason: {texto curto explicando o motivo}`
- `blocking_findings: [{code: ASSET_FILE_MISSING, asset_ref, file_path}, ...]`

**Reprovada por standard** (transição `proposed → draft`, location
permanece `working`):
- `state: proposed` → `state: draft` (ou mantém draft, sem mudar)
- `qa_verdict: blocked`
- `rework_reason: {texto curto}`
- `blocking_findings: [{standard, location, description}, ...]`

**Comportamento do par `(state, location)`**:
- Aprovada → `(proposed, working)` — par válido, segue para o checkpoint final.
- Reprovada por filesystem → `(draft, working)` — par válido, peça volta
  para o Multichannel Producer re-trabalhar (próximo loop de step 4 →
  step 5).
- Reprovada por standard → `(draft, working)` — par válido, peça volta
  para o Multichannel Producer re-trabalhar.

Persistir:
- `outputFile` (review consolidado, working path)
- Cada peça mutada (frontmatter apenas — corpo intocado)

Sem a mutação do frontmatter, a transição `piece: draft → proposed` não
é materializada, e o checkpoint final (step 6) não tem peças `proposed`
para promover.
