---
execution: subagent
agent: creative-director
model_tier: powerful
# inputFile vem do step 1 (themes.md) — Runner valida existencia antes de dispatchar.
# Nao ha copia intermediária em squads/{name}/output/; o CD le diretamente do
# working path, garantindo o handoff pós-transformacao correto.
inputFile: projects/monthly-planning/{period}/_working/{run_id}/themes.md
# Mesmo principio: outputFile ja no working path, Runner NAO aplica versao.
outputFile: projects/monthly-planning/{period}/_working/{run_id}/creative-brief.md
---

# Step 3 — Definir direção criativa

Executar a skill `creative-direction` do agente Creative Director.

Pré-condição (state machine `creative-direction.start`):
`projects/monthly-planning/{period}/_working/{run_id}/themes.md` deve estar
`(state: approved, location: working)` (promovido no checkpoint anterior).
Se ainda `draft`/`proposed`, não executar — sinalizar que o checkpoint de
conteúdo não ocorreu.

Persistir o brief no `outputFile` com `state: draft`. Este artefato não tem
checkpoint próprio — é promovido junto com as peças e o review no checkpoint
final (step 6), como pacote único do período (state machine `package_promotion`).
