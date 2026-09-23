---
id: competitive-brief-qa-criteria
version: "0.1.0-experimental"
scope: qa
applies_to_deliverable_type: competitive-brief
applies_to_skill: competitive-brief
# Studio QA criteria — deterministic, mechanical checks the competitive
# brief must pass. Results feed the closed-surface aggregate (PASS /
# PASS_WITH_WARNINGS / FAIL per aggregateQaChecks in qaModel.js).
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
---

# Competitive Brief — QA Criteria

## 1. O que é QA

QA verifica mecanicamente que o brief está bem-formado segundo o próprio
contrato (template + Method `competitive-evidence-discipline`). QA não
julga a qualidade da análise. Cada checagem resulta em `PASS`, `WARNING`,
`FAIL` ou `NOT_APPLICABLE`; um agregado `FAIL` bloqueia a aprovação.

## 2. Checagens

| id | Checagem | Falha quando |
|---|---|---|
| `required-sections-present` | As oito seções do template existem, na ordem | falta uma seção ou a ordem difere |
| `frontmatter-valid` | `deliverable_type`, `state`, `corpus_ref`, `reference_date` e `competitors` presentes | falta um campo |
| `corpus-ref-approved` | `corpus_ref` aponta para um corpus com `state: approved` | o corpus não existe ou não está aprovado |
| `source-ids-resolve` | Todo `source_id` citado existe no corpus referenciado | um `source_id` não resolve |
| `uncertainty-tag-present` | Toda afirmação interpretativa carrega um dos quatro níveis | uma afirmação sem nível |
| `client-supplied-ceiling` | Nenhuma afirmação sustentada apenas por `client-supplied` está acima de `INDICATES` | `OBSERVED` ou `SUGGESTS` com apenas itens `client-supplied` |
| `tensions-declared` | Toda contradição `client-supplied` × `public` aparece na seção 6 | uma contradição fora de Tensões |
| `uncaptured-sources-declared` | As fontes não capturadas do corpus são reconhecidas na seção 2 ou 7 | o corpus tem falhas e o brief as omite (`WARNING`) |
| `no-recommendations` | Nenhuma frase prescritiva ("deveria", "recomendamos", "o cliente precisa") | uma prescrição no corpo |
