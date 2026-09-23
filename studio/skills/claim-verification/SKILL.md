---
# SKILL frontmatter — `id` is the Skill (procedure); `realizes_capability`
# is the Capability and must equal this directory name (PO3 reads the
# directory name via studio/MANIFEST.yaml capability_families.skills.files).
id: claim-verification
realizes_capability: claim-verification
applies_to_method: claim-verification-discipline
version: "0.1.0-experimental"
purpose: >
  Verificar, antes do checkpoint humano, cada afirmação verificável de um
  deliverable do Studio: a checagem mecânica encontra as afirmações e
  confere as citações; o agente julga se cada citação sustenta a
  afirmação. Produz o registro de afirmações. Não edita o deliverable e
  não aprova. Cliente-agnóstico e vertical-agnóstico.
applies_to_agents: [quality-reviewer]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: claim-ledger
deliverable_template: studio/templates/claim-ledger.template.md
input_kind: studio-deliverable
source: "studio:skills/claim-verification"
# Concrete Vertical binding (state-machine ref, write location, register
# path) is OWNED by the consuming Vertical — see W6 bindings layer.
---

# Claim Verification — framework operacional da Skill

Esta Skill realiza a Capability `claim-verification`. Ela torna
verificável o standard `evidence-before-assertion` para qualquer
deliverable do Studio. A disciplina está em
`studio/methods/claim-verification-discipline.md`.

## 1. Inputs (do Work)

- **Deliverable** — obrigatório: o markdown que vai ao checkpoint humano.
- **Registro de benchmarks do cliente** — quando o deliverable cita
  `bench:<id>`.
- **Corpus** — quando o deliverable cita `src-NNN` de um corpus aprovado.
- **Data de referência** — opcional; o padrão é a data de hoje (UTC).

## 2. Framework operacional

1. Rodar a checagem com o registro e o corpus que o deliverable usou:

   ```
   creatio-os claims check <deliverable.md> --benchmarks <registro> --corpus <corpus> [--as-of <data>]
   ```

   O comando escreve o registro de afirmações (padrão:
   `<deliverable>.claims.md`) em `draft` e imprime
   `claims=<n> blocking=<n> warnings=<n> not_a_claim=<n>`.
2. Saída `2` (arquivo ausente, YAML ilegível, data inválida): parar com
   `CLAIM_CHECK_ERROR` e corrigir a chamada. Nenhum registro é escrito.
3. Julgar cada linha da tabela de afirmações: `supported`,
   `insufficient` ou `not_a_claim — <motivo>`. O motivo é obrigatório
   para `not_a_claim`. Os critérios estão na seção 6 do Method.
4. Havendo bloqueio (saída `1` ou `insufficient`): devolver ao agente
   produtor a lista de `clm-NNN` com código e motivo. O revisor nunca
   edita o deliverable. O produtor corrige, e a checagem roda de novo; os
   julgamentos de afirmações com texto inalterado são mantidos.
5. Registro limpo: passar o `state` do registro a `proposed` e anexá-lo ao
   checkpoint junto com o deliverable. Quem aprova é o humano.

## 3. Códigos de bloqueio

| Código | Bloqueia | Ação do operador |
|---|---|---|
| `CLAIM_UNSUPPORTED` | a afirmação | citar fonte, reescrever ou mover para as suposições |
| `CLAIM_SOURCE_UNKNOWN` | a afirmação | corrigir o id citado ou informar o corpus/registro certo |
| `BENCHMARK_STALE` | a afirmação | renovar o benchmark com fonte nova e `as_of` novo |
| `BENCHMARK_UNAPPROVED` | a afirmação | aprovar o registro de benchmarks no checkpoint humano |
| `CLAIM_JUDGMENT_INSUFFICIENT` | a afirmação | trazer evidência que sustente o tipo de afirmação ou rebaixá-la |
| `CLAIM_LEDGER_STALE` | o checkpoint | rodar a checagem de novo: o `deliverable_sha256` não bate com o texto |
| `CLAIM_CHECK_ERROR` | a checagem | corrigir arquivo, YAML ou data e rodar de novo |

`BENCHMARK_AGING` é aviso: aparece no registro e não bloqueia.

## 4. O que esta Skill não faz

- Não edita o deliverable nem reescreve afirmações.
- Não aprova o deliverable nem o registro de afirmações.
- Não apaga uma afirmação em silêncio: descartes são `not_a_claim` com
  motivo, visíveis ao humano.
- Não aceita estimativas de ferramentas de terceiros como benchmark.

## 5. Quality gates

- Toda linha da tabela de afirmações tem julgamento.
- Todo `not_a_claim` tem motivo.
- `summary.blocking` é 0 antes de o registro passar a `proposed`.
- O `deliverable_sha256` do registro bate com o texto entregue.
