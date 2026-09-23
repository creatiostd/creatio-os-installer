---
id: benchmark-register
version: "0.1.0-experimental"
artifact_family: evidence-register
deliverable_type: benchmark-register
output_skill: claim-verification
# Skeleton of the per-client market benchmark register cited as
# `bench:<benchmark_id>`. The consuming Vertical binds the concrete path;
# the suggested path is `analytics/benchmarks.yaml`.
---

# Benchmark Register — template

Este é um template. O registro de benchmarks guarda números de mercado
que o cliente aceita como referência. Um deliverable cita uma entrada
como `bench:<benchmark_id>`. As regras de uso estão no Method
`studio/methods/claim-verification-discipline.md`. O registro nasce em
`draft` e só passa a `approved` por decisão humana.

## Documento YAML do registro

```yaml
state: draft                 # draft | approved — context-grounded
approved_by: null
benchmarks:
  - benchmark_id: "<kebab-case>"
    metric: "<métrica>"
    value: <número>
    unit: "<unidade ou moeda>"
    scope: "<plataforma · região · setor>"
    source_name: "<publicação>"
    source_url: "<URL>"
    origin: public           # public | client-supplied
    as_of: "<ISO date do dado>"
    recorded_at: "<ISO date>"
    recorded_by: manual      # manual | tool:<tool_id>
```

## Regras

- Um dado com 120 dias ou mais na data de referência bloqueia a
  afirmação que o cita (`BENCHMARK_STALE`); de 60 a 119 dias gera aviso.
- Renovar um benchmark vencido exige fonte nova e `as_of` novo. Mudar só
  a data é proibido.
- Estimativas de ferramentas de terceiros não são aceitas.
