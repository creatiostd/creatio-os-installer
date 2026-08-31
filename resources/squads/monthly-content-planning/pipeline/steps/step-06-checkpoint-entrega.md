---
type: checkpoint
checkpoint_kind: delivery-approval
state_machine_ref: "_creatio-core/state-machines/monthly-content-planning.state-machine.yaml#package_promotion"
---

# Checkpoint — Aprovação final de entrega do período (package_promotion)

Apresentar `projects/monthly-planning/{period}/_working/{run_id}/review.md`,
`creative-brief.md` e `pieces/**` (apenas peças com `state: proposed`) para
aprovação humana final.

## Validação do working package (precondição da promoção)

- `themes.md`: `(state: approved, location: working)` — herdado do step 2.
- `creative-brief.md`: `(state: draft, location: working)` — aceito, vai ser
  promovido junto.
- `pieces/**`: somente peças com `state: proposed` (mutadas pelo step 5).
  Peças com `state: draft` ou `qa_verdict: blocked` BLOQUEIAM a promoção.
- `assets.manifest.yaml` + `assets/**`: íntegros no working path.
- `run_ref` consistente em todos os frontmatters do package.

Se a validação falhar, listar exatamente quais peças/arquivos reprovaram e parar
o pipeline aqui.

## Operação atômica de promoção (package_promotion)

Após aprovação humana, executar — em uma única operação lógica:

1. **Se há active package anterior** (já houve promoção de um run anterior para
   o mesmo período): mover cada arquivo do active path para
   `projects/monthly-planning/{period}/_archive/{previous_run_id}/`, com
   `state: archived`, preservando `supersedes` e incrementando `version`.
2. **Mover working → active** (para cada membro do package):
   - `projects/monthly-planning/{period}/_working/{run_id}/themes.md` →
     `projects/monthly-planning/{period}/themes.md`
   - `.../creative-brief.md` → `.../creative-brief.md`
   - `.../pieces/{canal}/{seq}-{slug}.md` → `.../pieces/{canal}/{seq}-{slug}.md`
   - `.../review.md` → `.../review.md`
   - `.../assets.manifest.yaml` → `.../assets.manifest.yaml`
   - `.../assets/**` → `.../assets/**`
3. **Mutação do frontmatter** durante a promoção:
   - Peças: `(state: proposed, location: working)` → `(state: approved, location: active)`.
   - Brief: `(state: draft, location: working)` → `(state: approved, location: active)`.
   - Review: `(state: draft, location: working)` → `(state: approved, location: active)`.
   - Themes: `(state: approved, location: working)` → `(state: approved, location: active)`.
4. **Verificação run_ref**: `run_ref` consistente em todos os artefatos promovidos
   (todos referenciam `run::period::{period}::{run_id}`).

Nenhuma tool de publicação existe neste workflow — a entrega aqui é o pacote de
conteúdo aprovado, não a publicação em si.
