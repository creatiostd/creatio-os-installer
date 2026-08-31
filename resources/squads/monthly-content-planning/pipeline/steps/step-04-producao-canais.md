---
execution: subagent
agent: multichannel-producer
model_tier: powerful
# inputFile: brief do step 3 — handoff direto, sem transformacao de path.
inputFile: projects/monthly-planning/{period}/_working/{run_id}/creative-brief.md
# outputFile: sumario de execucao no working path.
# As pecas individuais sao gravadas em pieces/{canal}/{NN}-{slug}.md,
# e o assets.manifest.yaml separado — todos sob _working/{run_id}/.
outputFile: projects/monthly-planning/{period}/_working/{run_id}/pieces-summary.md
---

# Step 4 — Produzir peças por canal

Executar a skill `multichannel-adaptation` (v0.2.0) do agente Multichannel
Producer, para cada canal em `target_channels` (parâmetro de
`instance.yaml`).

Persistir:
- `outputFile` (sumario de execucao, working path — Runner NAO aplica versao)
- `projects/monthly-planning/{period}/_working/{run_id}/pieces/{canal}/{NN}-{slug}.md`
  (peça por arquivo, `state: draft`, conforme `content-piece.contract.md`)
- `projects/monthly-planning/{period}/_working/{run_id}/assets.manifest.yaml`
  (manifest que **aponta** para os arquivos via `file_path`; **não**
  contém `file_exists` — campo ad-hoc removido em 2026-08-28)
- `projects/monthly-planning/{period}/_working/{run_id}/assets/**`
  (arquivos binarios **materializados** pelo Producer — o step 4 só é
  considerado completo após o arquivo físico correspondente existir
  aqui)

Tools disponíveis neste step (concedidas só aqui pelo workflow): image-creator,
image-ai-generator, template-designer, image-fetcher. Nenhuma tool de publicação
disponível.

## Materialização obrigatória de assets (regra crítica v0.2.0)

Antes de declarar o step 4 completo para uma peça, o Producer deve:

1. Resolver `asset_ref` → manifest entry → `file_path`.
2. Invocar uma capability de geração de verdade (preferência:
   `image-creator` por não depender de API key externa; alternar para
   `image-ai-generator` apenas se `OPENROUTER_API_KEY` estiver setada e
   `image-creator` for inviável).
3. Verificar que o arquivo em `assets/<file_path>` existe, é não-vazio
   e tem tipo MIME coerente com `media_type`.
4. Registrar no `pieces-summary.md`: status, capability usada, tamanho
   em bytes.

Se a materialização falhar, o step 4 é declarado **BLOCKED** com um
dos códigos:

- `ASSET_GENERATION_CAPABILITY_UNAVAILABLE` — nenhuma capability capaz
  no ambiente.
- `ASSET_GENERATION_FAILED` — capability invocada, mas falhou.
- `ASSET_GENERATION_NOT_ATTEMPTED` — capability disponível, mas não
  invocada (estado do E2E 2; **não aceitável** em v0.2.0).

Bloqueios emitem `blocking_findings` no `pieces-summary.md` e no
frontmatter da peça afetada, e impedem o avanço do pipeline para o
step 5. O Quality Reviewer não deve aceitar peças bloqueadas como
`proposed`.
