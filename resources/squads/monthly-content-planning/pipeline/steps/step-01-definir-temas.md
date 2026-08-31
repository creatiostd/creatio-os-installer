---
execution: subagent
agent: content-strategist
model_tier: powerful
# CRITICAL: este path NAO comeca com squads/{name}/output/, portanto o Runner
# NAO aplica Output Path Transformation (run_id injection + version folder).
# Path ja contem {run_id} resolvido, e versionamento eh controlado pelo
# state machine (supersedes/approved_at), nao por pasta versionada do Runner.
outputFile: projects/monthly-planning/{period}/_working/{run_id}/themes.md
---

# Step 1 — Definir temas do período

Executar a skill `content-strategy-formulation` do agente Content Strategist
(ver `agents/content-strategist.agent.md`).

## Gate de contexto aprovado (protocolo experimental do Resolver)

Antes de gerar qualquer conteúdo, verificar se todos os arquivos abaixo têm
`state: approved` no frontmatter:

- `brand/context.md`, `brand/audience.md`, `brand/positioning.md`,
  `brand/messaging.md`, `brand/voice.md`
- `strategy/marketing-strategy.md`, `strategy/communication-strategy.md`,
  `strategy/objectives.md`, `strategy/content-pillars.md`

Se **qualquer um** não estiver `approved`, **não gerar temas**. Em vez disso, escrever
no `outputFile` um bloqueio explícito e marcar `squads/monthly-content-planning/instance.yaml`
com `status: blocked` (protocolo em `_creatio-core/resolver/RESOLVER.md`).

## Se o contexto estiver aprovado

Seguir o `operational_framework` da skill. O Runner **não** transforma este path
(ver comentário no outputFile acima), portanto o arquivo em
`projects/monthly-planning/{period}/_working/{run_id}/themes.md` é o artefato
diretamente consumido pelo checkpoint seguinte — sem cópia intermediária em
`squads/{name}/output/`.

### IDs de referência (regra rígida, pós-abort 36dc2275)

O tema gerado **DEVE** referenciar IDs estáveis exatamente como declarados nos
blocos canônicos:

- `pillar_id` deve ser um dos IDs do bloco `pillars:` em
  `strategy/content-pillars.md` (formato: `pillar-{stable-slug}`, ex:
  `pillar-{slug-do-cliente}`). **Não** emitir slug novo, descrição em
  linguagem natural, ou nome do pilar.
- `objective_id` deve ser um dos IDs do bloco `objectives:` em
  `strategy/objectives.md` (formato: `objective-{stable-slug}`, ex:
  `objective-{slug-do-cliente}`). **Não** emitir descrição em linguagem
  natural, ou citação do arquivo de origem.

Se o tema emitido tiver `pillar_id` ou `objective_id` que não casem com um ID
declarado nos blocos canônicos, o gate de resolução de referências em
`step-02-checkpoint-conteudo.md` vai falhar com
`REFERENTIAL_INTEGRITY_FAILURE` e o tema não chega à aprovação humana. O
problema é do input canônico ou do agente — não do framework.
