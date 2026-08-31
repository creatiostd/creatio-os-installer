---
type: checkpoint
checkpoint_kind: content-approval
state_machine_ref: "_creatio-core/state-machines/monthly-content-planning.state-machine.yaml#themes.approve"
---

# Checkpoint — Aprovação de temas do período

Apresentar `projects/monthly-planning/{period}/_working/{run_id}/themes.md` para
revisão humana.

Se o step anterior gerou um bloqueio (contexto não aprovado), apresentar o bloqueio
em vez do checkpoint normal e **parar o pipeline aqui** — não avançar para o
Diretor Criativo enquanto o contexto canônico não estiver aprovado.

## Gate de resolução de referências (pré-aprovação humana)

**CRÍTICO — adicionado após abort 36dc2275 (REFERENTIAL_INTEGRITY_FAILURE).**
Antes de apresentar o tema para aprovação humana, o Runner **DEVE** validar que
toda referência declarada em `themes.md` resolve contra os documentos canônicos
em `state: approved`:

| Campo do tema | Resolve contra | Falha se |
|---|---|---|
| `pillar_id` | bloco canônico de `strategy/content-pillars.md` (chave `pillar_id`/`id` em `pillars:`) | `pillar_id` ausente do tema, ou ID não declarado no pillars block, ou pillars block semanticamente inválido |
| `objective_id` | bloco canônico de `strategy/objectives.md` (chave `id` em `objectives:`) | `objective_id` ausente do tema, ou ID não declarado no objectives block, ou objectives block semanticamente inválido |

### Política de falha — `state: blocked` NÃO é state de artefato

A state machine declara apenas 4 states válidos para artefatos
(`draft, proposed, approved, archived` —
`_creatio-core/state-machines/monthly-content-planning.state-machine.yaml#dimensions.state`).
**`blocked` é um status/resultado de gate, não um state de artefato.** O
artefato `themes.md` nunca recebe `state: blocked`.

Se qualquer referência não resolver:

1. **NÃO mutar o frontmatter de `themes.md`.** O arquivo permanece
   `state: draft, location: working` inalterado.
2. Escrever um **gate-result sidecar** em
   `projects/monthly-planning/{period}/_working/{run_id}/.gates/content-approval.reference-gate.md`
   com a estrutura canônica de falha:

   ```yaml
   ---
   gate_id: content-approval.reference-gate
   checkpoint_kind: content-approval
   run_id: {run_id}
   step: step-02-checkpoint-conteudo
   evaluated_at: {ISO8601}
   artifact: projects/monthly-planning/{period}/_working/{run_id}/themes.md
   artifact_state_unchanged: draft
   artifact_location_unchanged: working
   result: blocked
   code: REFERENTIAL_INTEGRITY_FAILURE
   sub_code: unresolved_reference
   field: {pillar_id | objective_id}
   declared_value: {valor literal declarado no themes.md}
   expected_namespace: {path do bloco canônico}
   canonical_ids: {lista de IDs válidos}
   ---
   ```

3. Apresentar o resultado ao humano (sem oferecer aprovação) e **parar o
   pipeline** até:
   - o input canônico ser corrigido (se o problema é lá), E
   - o Resolver ser recompilado (novo `build_ref`), E
   - o `themes.md` ser regenerado (porque o artefato pode ter sido
     gerado contra um canônico que mudou).
4. **Não tentar corrigir automaticamente** o tema — o problema é do input
   canônico ou do agente, não do framework.

Esta validação existe porque o gate semântico do Resolver (em
`_creatio-core/resolver/resolve.py::validate_canonical_context_semantics`)
gararante que o **input canônico** tem IDs estáveis, e este gate garante que
o **artefato gerado** os referencia corretamente. São dois lados do mesmo
contrato: input válido + referência válida = integridade referencial.

## Apresentação ao humano

Apenas se todas as referências resolverem, apresentar
`projects/monthly-planning/{period}/_working/{run_id}/themes.md` para revisão
humana.

Perguntar:
1. Aprovar os temas como estão
2. Pedir ajuste (especificar o quê)
3. Abortar o período

Se aprovado: mutar o frontmatter de
`projects/monthly-planning/{period}/_working/{run_id}/themes.md` em vigor:
- `state: draft` → `state: approved`
- `approved_at: {data ISO8601}`
- `approved_by: {quem aprovou}`
- `content_approval_ref: checkpoint::content-approval::{run_id}`

Esta é a transição `themes.approve` do state machine: o arquivo permanece em
`_working/{run_id}/` (location: working) com `state: approved` — o que é o par
válido `(approved, working)` para o passo seguinte (Creative Director).
