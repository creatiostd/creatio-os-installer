# Performance Report (`performance-analysis` capability) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Studio `performance-analysis` capability. It has these parts:
- a new `performance-analyst` agent;
- the Skill `platform-performance-report`;
- the Method `platform-metrics-analysis`;
- report and insights templates, and QA criteria;
- standards enforcement;
- closing the loop into `content-strategy-formulation`.

**Architecture:** This is Studio methodology only (`.md`/`.yaml`), with no connector code.
- The Skill declares opaque `class: measure` tool ids. The consuming Vertical binds them later.
- The Skill writes two `draft` artifacts: a PO4 `performance-report` deliverable, and a compact `performance-insights` file.
- The next period's content strategist reads only *approved* insights.
- PO3 picks the capability up from `studio/MANIFEST.yaml` without code changes.

**Tech Stack:** Markdown + YAML Studio artifacts. The tests use Node `node:test` with `node:assert/strict` and `js-yaml`, and PO3 `buildCapabilityRegistry`. Execution goes through the AI-LOOP orchestrator (`node bin/creatio-os.js loop start`).

**Spec:** `docs/superpowers/specs/2026-09-22-performance-report-design.md` (committed `0668f3a`)

## Global Constraints

**Rules for every file under `studio/`** (enforced by `tests/studio/architecture.test.js`):
- Only `.md`, `.yaml` or `.yml` files (W5 [F]).
- Content never contains a `clients/<slug>/` path (W5 [I]).
- Content never contains `/.claude/` (W5 [U]).
- No line that is the YAML key `states:` alone.
- No YAML key `steps:` followed by list items.
- No `vertical-<x>-blueprint`, `vertical-<x>-workflow` or `vertical-<x>-registry` token (W5 [J]).
- No file path containing `monthly-content-planning` (W5 [L]).

**Extra rules for every `SKILL.md`** (W5-FINAL). None of these literal tokens may appear:
- `monthly-content-planning`, `monthly_content_planning`, `monthly content planning`, `monthlycontentplanning`
- `_creatio-core/state-machines/`, `state-machines/monthly-content-planning`, `monthly-content-planning.state-machine`, `state_machine_ref`
- `projects/monthly-planning/`, `_working/{run_id}`, `write_location`, `output_artifact`, `contract_ref`, `squad:monthly-content-planning`
- `_creatio-core/contracts/content-piece`, `content-piece.contract`, `content_piece_contract`

The spaced prose forms "write location" and "state-machine ref" are allowed. Every `SKILL.md` must contain a line matching `source: "studio:skills/`.

**Versions:** new Studio files are `"0.1.0-experimental"`. The bumps are:

| File | From | To |
|---|---|---|
| `evidence-before-assertion` | `0.2.0-experimental` | `0.3.0-experimental` |
| `context-grounded` | `0.1.0-experimental` | `0.2.0-experimental` |
| `human-checkpoint-always` | `0.1.0-experimental` | `0.2.0-experimental` |
| `content-strategy-formulation` | `0.1.0-experimental` | `0.2.0-experimental` |

Changelog date `"2026-09-22"`, newest entry first.

**Content rules:**
- Body language is Portuguese, matching the existing Studio skills and standards. Frontmatter comments are English, matching the existing convention.
- Neither new template may contain the text `state: approved` anywhere. Write "promovido a `approved`" instead.
- The Skill declares only `class: measure` tools. It never declares `class: publish`.

**Scope limits:**
- `studio/skills/multichannel-adaptation/SKILL.md` is **not** changed.
- Nothing under `src/`, `platform-core/` or `verticals/` is changed.
- No connector binding and no credentials (spec §10).

**Working rules:**
- The test runner is always `node --test --test-concurrency=1 <files>`.
- The worktree has many unrelated dirty files. Stage with explicit paths only; never `git add -A` or `git add .`.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Every AI-LOOP run is confirmed with the user first, because it consumes Codex API usage.

---

## File map

| File | Task | Responsibility |
|---|---|---|
| `studio/methods/platform-metrics-analysis.md` | 1 | Quantitative discipline: 6 rules, confidence rule, publication ledger contract |
| `studio/templates/performance-report.template.md` | 2 | PO4 deliverable skeleton, 9 body sections |
| `studio/templates/performance-insights.template.md` | 2 | Strategy-facing insights skeleton (`artifact_family: analytics-insight`) |
| `studio/skills/performance-analysis/SKILL.md` | 3 | Skill `platform-performance-report`: 8-step framework, blocking semantics, `METRICS_*` codes |
| `studio/agents/performance-analyst.agent.yaml` | 4 | 6th Studio agent |
| `studio/qa/performance-report-qa-criteria.md` | 5 | Closed set of 9 mechanical QA checks |
| `studio/standards/{evidence-before-assertion,context-grounded,human-checkpoint-always}.md` | 6 | Add `performance-analyst` to `enforced_by`, changelog; evidence table row |
| `studio/MANIFEST.yaml` | 7 | Register the 6 new files |
| `studio/skills/content-strategy-formulation/SKILL.md` | 9 | 0.2.0: consume approved insights |
| `tests/studio/performance-analysis.test.js` | 1–7, 9 | Contract test; each task appends one group |

## Execution routes

The spec (§9) routes execution through AI-LOOP in two work units:

| Work unit | Plan tasks | Gate at the end |
|---|---|---|
| **WU1** | Tasks 1–7 | Task 8 |
| **WU2** | Task 9 | Task 10 |

- **AI-LOOP route (spec default).** Task 0 runs by hand. Task 8 Step 1 creates the WU1 work-unit files, and the loop's Creator executes Tasks 1–7. Skip the per-task "Commit" steps inside the loop; commit once in Task 8 after the gate passes. WU2 follows the same pattern in Task 9 and Task 10.
- **Direct route (subagent-driven or inline).** Execute Tasks 1–7 in order with their per-task commits. Then run Task 8 Steps 3–4, skipping the loop steps. Task 9 and Task 10 work the same way.

---

### Task 0: Preflight and baseline

**Files:** none modified.

**Interfaces:**
- Consumes: nothing.
- Produces: the baseline numbers the later gates compare against:
  - regression gate 253/253;
  - neighbor tests 91/91.

- [ ] **Step 1: Run the regression gate (spec §8)**

Run:
```bash
node --test --test-concurrency=1 tests/studio/architecture.test.js tests/lib/capabilityRegistry.test.js tests/lib/capabilityRegistryClientMode.test.js tests/lib/capabilityModel.test.js tests/product-operations/v1c1StudioDistributionIntegration.test.js tests/product-operations/po7CrossDomainValidation.test.js tests/product-operations/v1c1CapabilityBinding.test.js tests/installer/v1c1StudioInstaller.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```
Expected: `ℹ tests 253`, `ℹ pass 253`, `ℹ fail 0`. This was verified on 2026-09-22.

- [ ] **Step 2: Run the neighbor tests**

These tests read the files this plan touches, but they are outside the spec gate.

Run:
```bash
node --test --test-concurrency=1 tests/studio/visual-inspection.test.js tests/studio/review-qa-separation.test.js tests/studio-intelligence/core-06-studio-intelligence.test.js tests/verticals/vertical.test.js tests/verticals/branding.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```
Expected: `ℹ tests 91`, `ℹ pass 91`, `ℹ fail 0`. This was verified on 2026-09-22.

- [ ] **Step 3: Isolate the pending email-sequence edits**

Run:
```bash
git status --short studio/MANIFEST.yaml studio/references studio/skills/multichannel-adaptation
```

If any of these files show as modified or untracked, they hold the earlier email-sequence work:
- the `references` family in the manifest;
- `channel-adaptation-principles.md` 0.2.0;
- `multichannel-adaptation` 0.4.0.

**STOP and ask the human** whether to commit them first. Task 7 edits `studio/MANIFEST.yaml`, and mixing the two changes in one diff makes review and rollback harder. If approved, commit them with:
```bash
git add studio/MANIFEST.yaml studio/references/channel-adaptation-principles.md studio/skills/multichannel-adaptation/SKILL.md
git commit -m "$(cat <<'EOF'
feat(studio): add references family and email-sequence guidance

Adds studio/references/channel-adaptation-principles.md (0.2.0, with the
email-sequence subsection) as the first inhabitant of the references
family, and multichannel-adaptation 0.4.0 sequence fields.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 4: Confirm the new test file does not exist yet**

Run: `ls tests/studio/performance-analysis.test.js`
Expected: `No such file or directory`.

---

### Task 1: Method `platform-metrics-analysis` + test scaffold

**Files:**
- Create: `studio/methods/platform-metrics-analysis.md`
- Create: `tests/studio/performance-analysis.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - Method id `platform-metrics-analysis`.
  - Confidence levels `alta`, `média`, `baixa`.
  - Ledger file name `publications.yaml`, with fields `piece_ref`, `channel`, `platform_post_ref`, `published_at`, `recorded_by`.
  - Test helpers `exists(p)`, `readText(rel)`, `frontmatter(text)`.
  - Path constants `METHOD_PATH`, `REPORT_TEMPLATE_PATH`, `INSIGHTS_TEMPLATE_PATH`, `SKILL_PATH`, `AGENT_PATH`, `QA_PATH`.
  - `UNIVERSAL_STANDARDS`.

- [ ] **Step 1: Write the test file with the scaffold and group [4b]**

Create `tests/studio/performance-analysis.test.js`:

```js
// performance-analysis capability — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-22-performance-report-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  buildCapabilityRegistry,
  getCapabilityEntry,
} from '../../src/product-operations/capabilityRegistry.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const UNIVERSAL_STANDARDS = ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always'];
const METHOD_PATH = 'studio/methods/platform-metrics-analysis.md';
const REPORT_TEMPLATE_PATH = 'studio/templates/performance-report.template.md';
const INSIGHTS_TEMPLATE_PATH = 'studio/templates/performance-insights.template.md';
const SKILL_PATH = 'studio/skills/performance-analysis/SKILL.md';
const AGENT_PATH = 'studio/agents/performance-analyst.agent.yaml';
const QA_PATH = 'studio/qa/performance-report-qa-criteria.md';

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function readText(rel) {
  return readFile(join(repoRoot, rel), 'utf-8');
}

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(m, 'file must open with a YAML frontmatter block');
  return yaml.load(m[1]);
}

test('[4b] method platform-metrics-analysis declares the confidence rule and the publication ledger', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'platform-metrics-analysis');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['platform-performance-report']);
  assert.deepEqual(fm.applies_to_agents, ['performance-analyst']);
  for (const level of ['alta', 'média', 'baixa']) {
    assert.match(text, new RegExp(`^\\|\\s*${level}\\s*\\|`, 'm'), `confidence row "${level}" missing`);
  }
  assert.ok(text.includes('publications.yaml'), 'ledger file name must be declared');
  for (const field of ['piece_ref', 'channel', 'platform_post_ref', 'published_at', 'recorded_by']) {
    assert.match(text, new RegExp(`^\\s*-?\\s*${field}:`, 'm'), `ledger field "${field}" missing`);
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[4b]` fails with `ENOENT: no such file or directory` on `studio/methods/platform-metrics-analysis.md`. The totals are `ℹ pass 0`, `ℹ fail 1`.

- [ ] **Step 3: Create the Method**

Create `studio/methods/platform-metrics-analysis.md`:

````markdown
---
id: platform-metrics-analysis
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [platform-performance-report]
applies_to_agents: [performance-analyst]
status: methodology
# A Studio method is a methodology document — broader than a Skill.
# It is the discipline that justifies the steps of the Skill
# `platform-performance-report` (studio/skills/performance-analysis/SKILL.md)
# and the limits that Skill must respect. It is not a deliverable
# template (see studio/templates/performance-report.template.md and
# studio/templates/performance-insights.template.md) and not a procedure.
---

# Análise de Métricas de Plataforma — metodologia

## 1. Propósito

Definir a disciplina que um agente Studio obedece ao medir o desempenho
de conteúdo já publicado a partir de dados reais de plataforma (redes
sociais, e-mail, analytics de produto ou site) e ao condensar esses
dados em sinais para o próximo ciclo de estratégia de conteúdo.

Este documento é **metodologia**, não template nem procedimento. A
estrutura dos entregáveis está em
`studio/templates/performance-report.template.md` e
`studio/templates/performance-insights.template.md`. O framework
operacional que aplica este método é a Skill
`platform-performance-report`, em
`studio/skills/performance-analysis/SKILL.md` (o diretório é a
realização; a Capability é `performance-analysis`).

## 2. Regras de disciplina

1. **Integridade de janela.** Todo número cobre exatamente a janela
   que o relatório declara. A janela solicitada e a janela efetivamente
   retornada pela ferramenta são registradas por dataset. Se a
   retornada for mais estreita que a solicitada (ex.: limite de
   retenção da plataforma), o canal é `partial` e a janela real é
   declarada — nunca se apresenta um número de janela parcial como se
   cobrisse o período inteiro.
2. **Definições específicas de plataforma.** "Alcance", "impressões",
   "engajamento" e afins têm definições diferentes em cada plataforma.
   A definição de cada métrica é registrada junto do dataset. Nunca se
   compara, por exemplo, alcance no Meta com alcance no LinkedIn como
   se fossem a mesma grandeza; comparação entre canais usa somente
   métricas cujas definições foram registradas como comparáveis.
3. **Sem imputação.** Um valor que a plataforma não retornou é
   `not_available` e fica declarado como ausente. Nenhum valor é
   estimado, interpolado, extrapolado ou preenchido por média.
4. **Correlação não é causalidade.** O relatório pode afirmar que um
   formato ou pilar coocorreu com um resultado, nunca que o causou.
   Toda explicação é uma hipótese rotulada como tal.
5. **Atribuição somente via ledger.** Um post da plataforma só é
   atribuído a uma peça (e, por ela, a um tema e a um pilar) se houver
   uma entrada correspondente no ledger de publicações (seção 4).
   Nenhuma atribuição por data, semelhança de legenda ou qualquer
   outra heurística. Posts sem entrada no ledger são "não atribuídos".
6. **Proveniência em todo número.** Todo número carrega `tool_id` +
   `pulled_at` + janela. Um número sem proveniência é suposição, não
   medição (ver `studio/standards/evidence-before-assertion.md`).

## 3. Regra de confiança dos insights

Cada sinal do arquivo `performance-insights` declara uma confiança. A
confiança é derivada mecanicamente destas condições — nunca por
julgamento livre — para que o QA possa verificá-la:

| Confiança | Condição |
|---|---|
| alta | mesma direção em ≥2 períodos consecutivos, com cobertura `complete` nos canais envolvidos |
| média | 1 período, cobertura `complete`, ≥3 posts atribuídos sustentando o sinal |
| baixa | qualquer outro caso |

Um sinal de confiança `baixa` pode ser registrado, mas nunca é, sozinho,
evidência de uma decisão de estratégia: quem o consome precisa
acompanhá-lo de um documento de contexto aprovado.

## 4. Ledger de publicações

A ligação entre uma peça aprovada e o post que foi ao ar numa
plataforma é registrada num ledger `publications.yaml`, um por período.
O path concreto é definido pelo Vertical que consome a Skill. Hoje o
ledger é preenchido por um humano; no futuro, por uma ferramenta
`class: publish` após um checkpoint `kind: publication-approval`.

```yaml
- piece_ref: <path da peça relativo à raiz do período>@v<versão>
  channel: <id do canal>
  platform_post_ref: <id ou URL do post na plataforma>
  published_at: <ISO8601>
  recorded_by: <"human:<nome>" | "tool:<tool_id>">
```

Regras do ledger:

- **Append-only.** Entradas nunca são editadas nem removidas. Uma
  correção é uma nova entrada.
- **A peça aprovada não muda.** O vínculo peça ↔ post vive no ledger,
  nunca como campo acrescentado a uma peça já aprovada.
- **Ausência declarada.** Sem ledger no período, todo post é não
  atribuído e os sinais por pilar são omitidos, com declaração
  explícita no relatório e nos insights.

## 5. O que este método não cobre

- Vínculo concreto de ferramentas `class: measure` e credenciais —
  responsabilidade do Vertical/adapter.
- A decisão de estratégia: o método produz observações, hipóteses e
  sugestões; quem decide é o `content-strategist` no ciclo seguinte.
- Publicação de conteúdo e preenchimento do ledger.
````

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: PASS. `ℹ pass 1`, `ℹ fail 0`.

- [ ] **Step 5: Commit** (direct route only)

```bash
git add studio/methods/platform-metrics-analysis.md tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): add platform-metrics-analysis method

Quantitative discipline for the performance-analysis capability: six
rules (window integrity, platform-specific definitions, no imputation,
correlation != causation, ledger-only attribution, provenance on every
number), the mechanical confidence rule, and the append-only
publications.yaml ledger contract.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Report and insights templates

**Files:**
- Create: `studio/templates/performance-report.template.md`
- Create: `studio/templates/performance-insights.template.md`
- Modify: `tests/studio/performance-analysis.test.js` (append group [5])

**Interfaces:**
- Consumes:
  - `readText`, `frontmatter`, `REPORT_TEMPLATE_PATH` and `INSIGHTS_TEMPLATE_PATH` (Task 1).
  - The Method path and confidence rule (Task 1).
- Produces:
  - Template id `performance-report` (`deliverable_type: performance-report`) and template id `performance-insights` (`artifact_family: analytics-insight`).
  - Report frontmatter field `performance.insightsRef`, and insights frontmatter field `derived_from_report`. The QA (Task 5) and the Skill (Task 3) rely on both.
  - `REPORT_SECTIONS` test constant.

- [ ] **Step 1: Append test group [5]**

Append to `tests/studio/performance-analysis.test.js`:

```js
const REPORT_SECTIONS = [
  'Resumo executivo',
  'Escopo e janela',
  'Cobertura',
  'Resultados por canal',
  'Resultados por pilar/tema',
  'Posts não atribuídos',
  'Comparação com período anterior e com objetivos',
  'Observações e hipóteses',
  'Limitações',
];

test('[5] performance templates ship as draft; insights declare derivation and coverage', async () => {
  const report = await readText(REPORT_TEMPLATE_PATH);
  const insights = await readText(INSIGHTS_TEMPLATE_PATH);
  for (const [name, text] of [['report', report], ['insights', insights]]) {
    assert.doesNotMatch(text, /state:\s*approved/, `${name} template must not ship pre-approved`);
    assert.match(text, /^\s*state:\s*draft\b/m, `${name} template must declare state: draft`);
  }

  const rfm = frontmatter(report);
  assert.equal(rfm.artifact_family, 'deliverable');
  assert.equal(rfm.deliverable_type, 'performance-report');
  assert.equal(rfm.output_skill, 'platform-performance-report');
  REPORT_SECTIONS.forEach((heading, i) => {
    assert.ok(report.includes(`## ${i + 1}. ${heading}`), `report section "${i + 1}. ${heading}" missing`);
  });

  const ifm = frontmatter(insights);
  assert.equal(ifm.artifact_family, 'analytics-insight');
  assert.match(insights, /^\s*derived_from_report:/m, 'insights must declare derived_from_report');
  assert.match(insights, /^\s*coverage:/m, 'insights must declare coverage');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[5]` fails with `ENOENT` on `studio/templates/performance-report.template.md`. The totals are `ℹ pass 1`, `ℹ fail 1`.

- [ ] **Step 3: Create the report template**

Create `studio/templates/performance-report.template.md`:

````markdown
---
id: performance-report
version: "0.1.0-experimental"
artifact_family: deliverable
deliverable_type: performance-report
output_skill: platform-performance-report
# This is a Deliverable Template — a Studio-owned skeleton an agent fills
# when producing a performance report for one measurement window. It is
# methodology (the shape every report must take), not a report itself.
# A populated report is a Deliverable record (PO4); the storage location
# and write semantics are defined by `createDeliverable` in PO4
# (`deliverableModel.js`). The Studio template is concerned only with
# the *content* of the record.
---

# Performance Report — template

Este é um template. O deliverable do relatório embute o conteúdo
preenchido em `deliverable.content`. A forma abaixo é obrigatória em
todo relatório; os números e a redação são responsabilidade do agente,
conforme o Method `studio/methods/platform-metrics-analysis.md`.

---

## Frontmatter (deliverable.record fields, not body)

```yaml
deliverable:
  id: <content-addressed, sha256>
  workId: <workId, from Work>
  type: performance-report
  title: <"Relatório de performance — {period}">
  summary: <um parágrafo; período + janela + canais medidos>
  state: draft   # Closed Foundation W4 / PO4 lifecycle: draft -> proposed -> approved -> archived.
                   # (See platform-core/public/types/lifecycle.js — LIFECYCLE_STATES.)
                   # Promotion happens only at the human checkpoint
                   # (kind: content-approval), together with the insights
                   # file derived from this report.
  revision: 1
  createdAt: <ISO timestamp>
  updatedAt: <ISO timestamp>
  performance:
    period: <período medido>
    window:
      start: <ISO8601>
      end: <ISO8601>
    targetChannels: [<ids de canal>]
    ledgerRef: <path do publications.yaml do período, ou null>
    priorReportRef: <id do performance-report aprovado anterior, ou null>
    insightsRef: <id do performance-insights derivado deste relatório>
  authorship:
    skill: platform-performance-report
    method: platform-metrics-analysis
    agent: performance-analyst
    operator: <operador humano responsável pelo Work>
```

---

## 1. Resumo executivo

<3 a 5 frases: o que foi medido, a cobertura (quantos canais
`complete`, `partial` e bloqueados) e as observações principais. Todo
número citado aqui aparece, com proveniência, na seção 4 ou 5.>

## 2. Escopo e janela

- Período: <period>
- Janela solicitada: <start> – <end>
- Canais-alvo: <target_channels>
- Ledger de publicações: <ledgerRef, ou "ausente — todos os posts são não atribuídos (ver seção 6)">
- Relatório anterior de referência: <priorReportRef, ou "nenhum relatório anterior aprovado">

## 3. Cobertura

Seção obrigatória, mesmo quando todos os canais estão `complete`.

| Canal | Status | Janela efetiva | tool_id | pulled_at |
|---|---|---|---|---|
| <canal> | `complete` / `partial` / `blocked:<CÓDIGO>` | <start> – <end> | <tool_id> | <ISO8601> |

Códigos válidos para canal bloqueado: `METRICS_CAPABILITY_UNAVAILABLE`,
`METRICS_FETCH_FAILED` (com o motivo) e `METRICS_FETCH_NOT_ATTEMPTED`.
Um canal bloqueado tem janela efetiva, `tool_id` e `pulled_at` como
`—`. Um canal `partial` declara a janela efetiva, mais estreita que a
solicitada.

## 4. Resultados por canal

Uma tabela por canal medido, precedida da linha de proveniência:

> Fonte: `<tool_id>` · extraído em `<pulled_at>` · janela `<start>` – `<end>`

| Métrica | Definição na plataforma | Valor |
|---|---|---|
| <nome da métrica> | <definição registrada no dataset> | <valor, ou `not_available`> |

Comparação entre canais somente para métricas com definição registrada
como comparável (Method, regra 2).

## 5. Resultados por pilar/tema

Somente posts atribuídos via ledger. Sem ledger, esta seção contém
apenas: "Sem ledger de publicações neste período — resultados por
pilar/tema omitidos."

| Pilar | Tema | Posts atribuídos | Métrica | Valor | Fonte (`tool_id` · `pulled_at` · janela) |
|---|---|---|---|---|---|

## 6. Posts não atribuídos

Todo post retornado pela plataforma sem entrada correspondente no
ledger.

| Canal | platform_post_ref | Publicado em | Métrica principal | Valor | Fonte (`tool_id` · `pulled_at` · janela) |
|---|---|---|---|---|---|

## 7. Comparação com período anterior e com objetivos

- Contra o relatório anterior aprovado (`priorReportRef`): <variações,
  com proveniência dos dois lados> — ou "Nenhum relatório anterior
  aprovado; comparação temporal não disponível."
- Contra `strategy/objectives.md`: <para cada objetivo com métrica
  mensurável, o valor observado e sua fonte>.

## 8. Observações e hipóteses

Cada item é uma **observação** ancorada numa seção acima, seguida, se
houver, de uma **hipótese** rotulada como tal. Nunca uma afirmação
causal (Method, regra 4).

- Observação (§<n>): <o que os dados mostram>
  - Hipótese: <explicação possível, não verificada>

## 9. Limitações

<janelas parciais, canais bloqueados, métricas `not_available`,
ausência de ledger ou de relatório anterior, e qualquer outro limite
que impeça uma conclusão.>
````

- [ ] **Step 4: Create the insights template**

Create `studio/templates/performance-insights.template.md`:

````markdown
---
id: performance-insights
version: "0.1.0-experimental"
artifact_family: analytics-insight
output_skill: platform-performance-report
# This is an analytics-insight template — NOT a PO4 deliverable. It is the
# compact, strategy-facing condensation of one performance report, written
# by the performance-analyst and read by the content-strategist in the next
# period (content-strategy-formulation, step 2). It carries signals and
# suggestions only; the numbers live in the report.
---

# Performance Insights — template

Este é um template. Um arquivo de insights preenchido vive na área
`analytics/` da instância (o path concreto é definido pelo Vertical que
consome a Skill) e tem o frontmatter abaixo, seguido do corpo.

## Frontmatter da instância

```yaml
---
id: performance-insights
state: draft
version: 1
period: "{period}"
window: { start: "{ISO8601}", end: "{ISO8601}" }
derived_from_report: <performance-report deliverable id>
coverage:
  channels_measured: []
  channels_blocked: []        # [{ channel, code }]
  attributed_posts: 0
  unattributed_posts: 0
generated_by: "agent:performance-analyst"
approved_at: null
approved_by: null
source: "studio:skills/performance-analysis"
supersedes: null
---
```

## Corpo

```markdown
# Insights de performance — {period}

## Sinais por pilar

### <pillar_id>
- Observação: <o que o relatório mostra> (relatório §5)
- Hipótese: <explicação possível, rotulada como hipótese>
- Confiança: <alta | média | baixa> — <razão, conforme a regra de confiança do Method>
- Sugestão: <manter | reforçar | testar variação | revisar>

## Sinais por canal/formato

### <canal>/<formato>
- Observação: <o que o relatório mostra> (relatório §4)
- Hipótese: <explicação possível, rotulada como hipótese>
- Confiança: <alta | média | baixa> — <razão, conforme a regra de confiança do Method>
- Sugestão: <manter | reforçar | testar variação | revisar>

## O que não dá para concluir
- <o que os dados deste período não sustentam: canais bloqueados, janelas parciais, posts não atribuídos, ausência de comparação>
```

## Regras

- **Sem tabelas brutas.** Os números vivem no relatório; cada
  observação aponta a seção do relatório de onde vem.
- **Sem ledger, sem sinais por pilar.** A seção "Sinais por pilar"
  contém apenas: "Sem ledger de publicações neste período — sinais por
  pilar omitidos."
- **Confiança mecânica.** A confiança segue a regra da seção 3 de
  `studio/methods/platform-metrics-analysis.md`, nunca julgamento livre.
- **O analista sugere; o `content-strategist` decide.** Um sinal
  `revisar` nunca cria nem remove pilar — vira um item de revisão
  estratégica no ciclo seguinte.
- **Promoção conjunta.** Este arquivo só pode ser promovido a
  `approved` no mesmo checkpoint humano (`kind: content-approval`) que
  aprova o relatório referenciado em `derived_from_report`.
````

- [ ] **Step 5: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: PASS. `ℹ pass 2`, `ℹ fail 0`.

- [ ] **Step 6: Commit** (direct route only)

```bash
git add studio/templates/performance-report.template.md studio/templates/performance-insights.template.md tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): add performance report and insights templates

performance-report is a PO4 deliverable skeleton with nine sections
(mandatory Cobertura, provenance line on every table). performance-insights
is an analytics-insight file (not PO4) carrying signals, labelled
hypotheses, mechanical confidence and suggestions for content strategy.
Both ship as draft.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Skill `platform-performance-report` (Capability `performance-analysis`)

**Files:**
- Create: `studio/skills/performance-analysis/SKILL.md`
- Modify: `tests/studio/performance-analysis.test.js` (append groups [3] and [4a])

**Interfaces:**
- Consumes:
  - Method id `platform-metrics-analysis` (Task 1).
  - Template path `studio/templates/performance-report.template.md` (Task 2).
  - Insights field `derived_from_report` (Task 2).
- Produces:
  - Skill id `platform-performance-report` and Capability id `performance-analysis`.
  - Blocking codes `METRICS_CAPABILITY_UNAVAILABLE`, `METRICS_FETCH_FAILED`, `METRICS_FETCH_NOT_ATTEMPTED`.
  - `measure` tool ids `supermetrics`, `amplitude`, `hubspot`, `klaviyo`.

- [ ] **Step 1: Append test groups [3] and [4a]**

Append to `tests/studio/performance-analysis.test.js`:

```js
test('[3] skill platform-performance-report realizes performance-analysis with measure-only tools', async () => {
  const fm = frontmatter(await readText(SKILL_PATH));
  assert.equal(fm.id, 'platform-performance-report');
  assert.equal(fm.realizes_capability, basename(dirname(SKILL_PATH)), 'realizes_capability must equal the directory name');
  assert.equal(fm.source, 'studio:skills/performance-analysis');
  assert.deepEqual(fm.applies_to_agents, ['performance-analyst']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.ok(
    await exists(join(repoRoot, 'studio', 'methods', `${fm.applies_to_method}.md`)),
    `applies_to_method "${fm.applies_to_method}" must resolve to a Studio method`,
  );
  assert.ok(await exists(join(repoRoot, fm.deliverable_template)), 'deliverable_template must resolve');
  const classes = fm.tool_capabilities.map((t) => t.class);
  assert.ok(classes.includes('measure'), 'at least one class: measure tool');
  assert.ok(!classes.includes('publish'), 'the performance analyst never publishes');
});

test('[4a] skill declares the three METRICS_* blocking codes', async () => {
  const text = await readText(SKILL_PATH);
  for (const code of ['METRICS_CAPABILITY_UNAVAILABLE', 'METRICS_FETCH_FAILED', 'METRICS_FETCH_NOT_ATTEMPTED']) {
    assert.ok(text.includes(code), `blocking code ${code} missing`);
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[3]` and `[4a]` fail with `ENOENT` on `studio/skills/performance-analysis/SKILL.md`. The totals are `ℹ pass 2`, `ℹ fail 2`.

- [ ] **Step 3: Create the Skill**

Create `studio/skills/performance-analysis/SKILL.md`:

````markdown
---
# SKILL frontmatter — semantic distinctions preserved against PO3.
#
# `id` is the SKILL id (the procedural framework). A Skill is one
# realization of a Capability. The Capability is the named competence;
# the Skill is the procedure that performs it.
#
# `realizes_capability` names the Capability this Skill realizes.
# The Capability id must equal the directory name in which this
# SKILL.md lives (PO3 reads the directory name as the Capability id
# via `studio/MANIFEST.yaml` `capability_families.skills.files`).
#
# `applies_to_method` names the Method (Studio-level discipline)
# the Skill conforms to.
id: platform-performance-report
realizes_capability: performance-analysis
applies_to_method: platform-metrics-analysis
version: "0.1.0-experimental"
purpose: >
  Medir o desempenho do conteúdo publicado num período a partir de dados
  reais de plataforma, produzir o relatório de performance para o cliente
  e condensar sinais estratégicos para o próximo ciclo de estratégia de
  conteúdo. Não decide estratégia, não publica e não estima dado ausente.
  Cliente-agnóstico e vertical-agnóstico.
applies_to_agents: [performance-analyst]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: performance-report
deliverable_template: studio/templates/performance-report.template.md
input_kind: platform-metrics
source: "studio:skills/performance-analysis"   # realization directory; auth source is the Skill
tool_capabilities:
  - tool_id: supermetrics
    class: measure
    # Agregador multi-plataforma (redes sociais e mídia paga).
  - tool_id: amplitude
    class: measure
    # Analytics de produto/site — quando a CTA das peças leva a uma
    # superfície instrumentada.
  - tool_id: hubspot
    class: measure
    # Métricas de e-mail e de funil em CRM.
  - tool_id: klaviyo
    class: measure
    # Métricas de e-mail e de sequências.
  # Nenhuma ferramenta de publicação é declarada: o performance-analyst
  # nunca publica. Sem ferramenta de medição vinculada e autenticada para
  # um canal, aquele canal fica blocked:METRICS_CAPABILITY_UNAVAILABLE.
# Concrete Vertical binding (state-machine ref, write location, output path,
# connector credentials) is OWNED by the consuming Vertical — see W6
# bindings layer. Studio does not encode any specific Vertical's state
# machine, run, or path.
---

# Platform Performance Report — framework operacional da Skill

Este arquivo é a realização da Capability `performance-analysis` (ver
`realizes_capability` no frontmatter). A Capability é a competência
nomeada — medir o desempenho do conteúdo publicado e devolver sinais à
estratégia; esta Skill é o framework que a realiza a partir de dados
reais de plataforma. Uma realização futura (ex.: métricas enviadas
manualmente pelo cliente) pode ser outra Skill sob a mesma Capability,
sem renomear nada. PO3 lê o nome do diretório `performance-analysis`
como id da Capability; o id da Skill é o `id` do frontmatter.

A disciplina que justifica cada passo abaixo está no Method
`studio/methods/platform-metrics-analysis.md`.

## 1. Quando invocar

Ao fim da janela de medição de um período cujo conteúdo já foi
publicado, quando o Vertical consumidor abre o step de análise de
performance. A Skill não participa da produção: ela olha para o que já
foi ao ar.

## 2. Entradas

- Janela de medição (`start`/`end`, ISO8601) e `target_channels` do período.
- `themes.md` do período, aprovado.
- `strategy/content-pillars.md` e `strategy/objectives.md`, aprovados.
- Ledger de publicações do período (`publications.yaml`, formato na
  seção 4 do Method), se existir.
- O `performance-report` aprovado mais recente em `analytics/`, se existir.

## 3. Framework operacional

1. **Fixar escopo.** Registrar a janela de medição, os canais
   (`target_channels`), o `themes.md` aprovado do período,
   `strategy/content-pillars.md` e `strategy/objectives.md` aprovados e
   o ledger de publicações do período, se existir. Somente versões
   aprovadas são usadas; a ausência de uma delas é declarada em
   "Limitações" e a parte da análise que dependia dela é omitida —
   nunca substituída por versão não aprovada.
2. **Resolver a capability `measure` por canal.** Para cada canal,
   encontrar uma ferramenta `class: measure` vinculada e autenticada.
   Sem ferramenta: o canal fica `blocked:METRICS_CAPABILITY_UNAVAILABLE`.
3. **Extrair métricas.** Por dataset, registrar `tool_id`, `pulled_at`,
   janela solicitada, janela retornada e a definição de cada métrica na
   plataforma. Erro de invocação: `blocked:METRICS_FETCH_FAILED`, com o
   motivo. Ferramenta disponível mas não invocada:
   `blocked:METRICS_FETCH_NOT_ATTEMPTED`.
4. **Normalizar** por canal. O que a plataforma não retornou é
   `not_available` — nunca imputado, interpolado ou estimado. Janela
   retornada mais estreita que a solicitada (ex.: limite de retenção da
   plataforma): o canal fica `partial`, com a janela real declarada.
5. **Atribuir.** Somente posts presentes no ledger são atribuídos a
   pilar/tema (via a peça referenciada em `piece_ref`). Todos os outros
   posts são listados como "não atribuídos". Sem ledger: todo post é não
   atribuído e os sinais por pilar são omitidos, com declaração
   explícita.
6. **Comparar** com o `performance-report` aprovado mais recente em
   `analytics/` (se houver) e com `strategy/objectives.md`. Sem
   relatório anterior aprovado: declarar a ausência — nunca pular a
   comparação em silêncio.
7. **Escrever** o relatório de performance (deliverable PO4,
   `state: draft`, template
   `studio/templates/performance-report.template.md`) e o arquivo de
   insights (`state: draft`, template
   `studio/templates/performance-insights.template.md`) na área
   `analytics/` da instância. O path concreto é definido pelo Vertical
   que consome esta Skill.
8. **Checkpoint humano** (`kind: content-approval`). Os dois artefatos
   são promovidos juntos: o arquivo de insights não pode ser aprovado a
   menos que o relatório referenciado em `derived_from_report` seja
   aprovado no mesmo checkpoint.

## 4. Semântica de bloqueio

O bloqueio é por canal, não por relatório:

| Condição | Resultado |
|---|---|
| ≥1 canal `complete` ou `partial` | O relatório segue; canais bloqueados listados na seção obrigatória "Cobertura", cada um com seu código |
| 0 canais com dados | Skill `BLOCKED`; nenhum relatório, nenhum insight; o código de cada canal é registrado |

Códigos de bloqueio por canal (mesmo padrão dos códigos
`ASSET_GENERATION_*` de `multichannel-adaptation`):

| Código | Quando |
|---|---|
| `METRICS_CAPABILITY_UNAVAILABLE` | nenhuma ferramenta `class: measure` vinculada e autenticada para o canal |
| `METRICS_FETCH_FAILED` | a ferramenta foi invocada e falhou; o motivo é registrado |
| `METRICS_FETCH_NOT_ATTEMPTED` | a ferramenta estava disponível mas não foi invocada |

## 5. O que esta Skill não faz

- Não decide estratégia: sugere (`manter`, `reforçar`, `testar
  variação`, `revisar`); quem decide é o `content-strategist` no ciclo
  seguinte.
- Não cria nem remove pilares.
- Não publica e não preenche o ledger.
- Não atribui post a peça sem entrada no ledger.
- Não altera nenhuma peça aprovada.

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
````

- [ ] **Step 4: Run the new test and the architecture test**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/architecture.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)|✖"`
Expected: PASS. The new file has 4 pass. `architecture.test.js` still passes: no banned SKILL.md token, and `source: "studio:skills/performance-analysis"` is present. `ℹ fail 0`.

- [ ] **Step 5: Commit** (direct route only)

```bash
git add studio/skills/performance-analysis/SKILL.md tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): add platform-performance-report skill

Realizes the performance-analysis capability from real platform data:
eight-step framework, per-channel blocking with METRICS_* codes,
measure-only tool_capabilities (supermetrics, amplitude, hubspot,
klaviyo), ledger-only attribution, joint human checkpoint for report
and insights.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Agent `performance-analyst`

**Files:**
- Create: `studio/agents/performance-analyst.agent.yaml`
- Modify: `tests/studio/performance-analysis.test.js` (append group [2])

**Interfaces:**
- Consumes: Capability id `performance-analysis` (Task 3) and `UNIVERSAL_STANDARDS` (Task 1).
- Produces: agent id `performance-analyst`. Task 6 adds it to `enforced_by`.

- [ ] **Step 1: Append test group [2]**

Append to `tests/studio/performance-analysis.test.js`:

```js
test('[2] agent performance-analyst invokes performance-analysis under the universal standards', async () => {
  const { agent } = yaml.load(await readText(AGENT_PATH));
  assert.equal(agent.id, 'performance-analyst');
  assert.deepEqual(agent.invokes_skills, ['performance-analysis']);
  for (const standard of UNIVERSAL_STANDARDS) {
    assert.ok(agent.satisfies_standards.includes(standard), `agent must satisfy ${standard}`);
  }
  assert.ok(agent.context_capabilities.can_read.includes('analytics'), 'agent must read analytics');
  assert.ok(agent.context_capabilities.can_write.includes('analytics'), 'agent must write analytics');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[2]` fails with `ENOENT` on `studio/agents/performance-analyst.agent.yaml`. The totals are `ℹ pass 4`, `ℹ fail 1`.

- [ ] **Step 3: Create the agent (spec §5.2, verbatim)**

Create `studio/agents/performance-analyst.agent.yaml`:

```yaml
agent:
  id: performance-analyst
  version: "0.1.0-experimental"
  name: "Analista de Performance"
  title: "Performance Analyst"
  icon: "📊"
  responsibility: >
    Medir o desempenho do conteúdo publicado num período a partir de dados
    reais de plataforma, produzir o relatório de performance para o cliente
    e condensar sinais estratégicos para o próximo ciclo de estratégia de
    conteúdo — sem decidir a estratégia e sem publicar.
  invokes_skills: [performance-analysis]
  satisfies_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
  context_capabilities:
    can_read: [brand, strategy, project-period, channel-history, analytics]
    can_write: [project-period, analytics]
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: PASS. `ℹ pass 5`, `ℹ fail 0`.

- [ ] **Step 5: Commit** (direct route only)

```bash
git add studio/agents/performance-analyst.agent.yaml tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): add performance-analyst agent

Sixth Studio agent; owns the performance-analysis capability, reads and
writes analytics, satisfies the three universal standards, never
decides strategy and never publishes.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: QA criteria `performance-report-qa-criteria`

**Files:**
- Create: `studio/qa/performance-report-qa-criteria.md`
- Modify: `tests/studio/performance-analysis.test.js` (append group [5b])

**Interfaces:**
- Consumes:
  - Report sections §1–§9 and frontmatter fields `performance.*` (Task 2).
  - Insights `derived_from_report` (Task 2).
  - Confidence rule (Task 1).
  - `METRICS_*` codes (Task 3).
- Produces: the 9 closed check ids in `QA_CHECK_IDS`, listed in Step 1.

- [ ] **Step 1: Append test group [5b]**

Append to `tests/studio/performance-analysis.test.js`:

```js
const QA_CHECK_IDS = [
  'required-sections-present',
  'frontmatter-valid',
  'metric-provenance-present',
  'window-integrity',
  'no-imputed-values',
  'blocked-channels-declared',
  'attribution-via-ledger',
  'insight-confidence-matches-rule',
  'insights-derivation-resolves',
];

test('[5b] QA criteria declare the closed check surface for performance-report', async () => {
  const text = await readText(QA_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.scope, 'qa');
  assert.equal(fm.applies_to_deliverable_type, 'performance-report');
  assert.equal(fm.applies_to_skill, 'platform-performance-report');
  for (const id of QA_CHECK_IDS) {
    assert.match(text, new RegExp('^\\|\\s*`' + id + '`', 'm'), `QA check "${id}" missing from the summary table`);
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[5b]` fails with `ENOENT` on `studio/qa/performance-report-qa-criteria.md`. The totals are `ℹ pass 5`, `ℹ fail 1`.

- [ ] **Step 3: Create the QA criteria**

Create `studio/qa/performance-report-qa-criteria.md`:

````markdown
---
id: performance-report-qa-criteria
version: "0.1.0-experimental"
scope: qa
applies_to_deliverable_type: performance-report
applies_to_skill: platform-performance-report
# This is a Studio QA criteria document — a deterministic, mechanical
# check the performance report (and the insights file derived from it)
# must pass. QA is the closed-surface aggregate (PASS /
# PASS_WITH_WARNINGS / FAIL per aggregateQaChecks in qaModel.js). The
# criteria here are the individual checks that feed the aggregate.
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
---

# Performance Report — QA Criteria

## 1. O que é QA

QA é uma checagem determinística e mecânica de que o relatório de
performance satisfaz um conjunto fechado de requisitos estruturais e de
proveniência. QA **não** julga a qualidade da análise; verifica que o
relatório está *bem-formado* segundo o próprio contrato (template +
Method `platform-metrics-analysis`).

Cada checagem produz um resultado:

| Resultado | Significado |
|---|---|
| `PASS` | a checagem passou; nenhum problema. |
| `WARNING` | passou com um problema menor; o operador pode seguir, ciente. |
| `FAIL` | a checagem falhou; o relatório não é aprovado. |
| `NOT_APPLICABLE` | a checagem não se aplica a este relatório. |

O agregado, por `aggregateQaChecks`, é:

- `PASS` — todas as checagens `PASS` (ou `NOT_APPLICABLE`).
- `PASS_WITH_WARNINGS` — nenhum `FAIL`, ao menos um `WARNING`.
- `FAIL` — ao menos um `FAIL`.

Um agregado `FAIL` bloqueia a aprovação do relatório e, por
consequência, a do arquivo de insights derivado dele (os dois são
promovidos juntos).

## 2. O conjunto fechado de checagens

### 2.1 Seções obrigatórias presentes

O relatório inclui todas as seções do template (§1 a §9). Seção
ausente: `FAIL`. Seção vazia: `WARNING` — exceto §3 (Cobertura), que
vazia é `FAIL`.

### 2.2 Frontmatter válido

O frontmatter (campos de deliverable.record) é parseável e contém:

- `id`, `workId`, `type` (`'performance-report'`), `state` (um dos
  estados fechados do ciclo de vida PO4), `revision`, `createdAt`,
  `updatedAt`.
- `performance.period`, `performance.window.start`,
  `performance.window.end`, `performance.targetChannels`,
  `performance.insightsRef` — presentes e não vazios.
- `performance.ledgerRef` e `performance.priorReportRef` — presentes
  (podem ser `null`).
- `authorship.skill` igual a `platform-performance-report`.

Campo ausente, timestamp malformado ou `type` diferente: `FAIL`.

### 2.3 Proveniência em todo número

Todo número em §1, §4, §5, §6 e §7 é rastreável a uma proveniência
`tool_id` + `pulled_at` + janela (linha de proveniência da tabela ou
coluna "Fonte"). Número sem proveniência: `FAIL`.

### 2.4 Integridade de janela

A janela efetiva de cada canal em §3 é igual à janela declarada em
`performance.window` — ou o canal está `partial`, com a janela efetiva
declarada. Divergência sem `partial`: `FAIL`.

### 2.5 Nenhum valor imputado

Nenhum valor aparece marcado como estimado, interpolado, projetado ou
imputado; dado ausente aparece como `not_available`. Qualquer valor
imputado: `FAIL`.

### 2.6 Canais bloqueados declarados

Todo canal de `performance.targetChannels` aparece em §3. Todo canal
bloqueado traz um dos códigos `METRICS_CAPABILITY_UNAVAILABLE`,
`METRICS_FETCH_FAILED` ou `METRICS_FETCH_NOT_ATTEMPTED`. Canal ausente
de §3 ou código fora desse conjunto: `FAIL`. `METRICS_FETCH_FAILED`
sem motivo registrado: `WARNING`.

### 2.7 Atribuição via ledger

Todo post atribuído em §5 tem entrada no ledger (mesmo `channel` e
`platform_post_ref`). Todo post retornado sem entrada no ledger aparece
em §6. Sem ledger (`performance.ledgerRef: null`): §5 contém a
declaração de omissão e nenhum post atribuído. Qualquer desvio: `FAIL`.

### 2.8 Confiança dos insights segue a regra

Para cada sinal do arquivo de insights derivado, a confiança declarada
é exatamente a que a regra da seção 3 do Method produz, dadas a
cobertura dos canais envolvidos, o número de posts atribuídos e o
histórico de períodos. Qualquer divergência: `FAIL`.

### 2.9 Derivação dos insights resolve

O `derived_from_report` do arquivo de insights é o `id` deste
relatório, e `performance.insightsRef` deste relatório aponta para esse
arquivo de insights. Qualquer lado que não resolva: `FAIL`.

## 3. O que QA não faz

- Não julga a qualidade das hipóteses nem das sugestões — isso é
  Review.
- Não verifica se o número da plataforma está correto; verifica que ele
  carrega proveniência.
- Não pontua numericamente.
- Não substitui a Review. As duas precisam passar.

## 4. Como QA é registrado

- A avaliação de QA é criada via `createQaAssessment(instanceRoot, {…})`
  conforme `qaModel.js`.
- O campo `checks` é o array de resultados acima, cada um com `id`,
  `result` (`PASS` / `WARNING` / `FAIL` / `NOT_APPLICABLE`) e `message`.
- O agregado é `aggregateQaChecks(checks)` e é o resultado efetivo do
  registro de QA.
- Um agregado `FAIL` bloqueia a promoção a `approved`.
- Um agregado `PASS_WITH_WARNINGS` não bloqueia, mas os avisos ficam
  registrados e visíveis.
- Uma nova revisão do relatório invalida o QA; a avaliação precisa ser
  refeita contra a nova revisão.

## 5. A superfície fechada de QA, em resumo

| Check ID | Seção | Modo de falha | Resultado |
|---|---|---|---|
| `required-sections-present` | §1–§9 | seção ausente ou vazia (§3 vazia) | FAIL / WARNING |
| `frontmatter-valid` | frontmatter | campo ausente, timestamp inválido, tipo errado | FAIL |
| `metric-provenance-present` | §1, §4–§7 | número sem `tool_id` + `pulled_at` + janela | FAIL |
| `window-integrity` | §2, §3 | janela efetiva divergente sem `partial` | FAIL |
| `no-imputed-values` | §4–§7 | valor estimado ou imputado | FAIL |
| `blocked-channels-declared` | §3 | canal ausente, código inválido; motivo ausente | FAIL / WARNING |
| `attribution-via-ledger` | §5, §6 | post atribuído sem ledger; post omitido de §6 | FAIL |
| `insight-confidence-matches-rule` | insights | confiança diverge da regra do Method | FAIL |
| `insights-derivation-resolves` | frontmatter, insights | `derived_from_report` / `insightsRef` não resolvem | FAIL |

Os IDs acima são o conjunto fechado. Adicionar uma checagem exige uma
nova versão deste arquivo; nenhuma checagem é adicionada ad hoc por
relatório.
````

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: PASS. `ℹ pass 6`, `ℹ fail 0`.

- [ ] **Step 5: Commit** (direct route only)

```bash
git add studio/qa/performance-report-qa-criteria.md tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): add performance-report QA criteria

Closed set of nine mechanical checks: seven from the spec (provenance,
window integrity, no imputation, blocked channels declared, ledger-only
attribution, insight confidence rule, insights derivation) plus the two
structural checks every Studio QA carries (sections, frontmatter).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Universal standards enforce `performance-analyst`

**Files:**
- Modify: `studio/standards/evidence-before-assertion.md:3-16` (frontmatter) and `:59` (append a table row after it)
- Modify: `studio/standards/context-grounded.md:3-5` (frontmatter)
- Modify: `studio/standards/human-checkpoint-always.md:3-5` (frontmatter)
- Modify: `tests/studio/performance-analysis.test.js` (append group [8])

**Interfaces:**
- Consumes: agent id `performance-analyst` (Task 4) and Method path `studio/methods/platform-metrics-analysis.md` (Task 1).
- Produces: the standard versions `evidence-before-assertion@0.3.0-experimental`, `context-grounded@0.2.0-experimental` and `human-checkpoint-always@0.2.0-experimental`.

- [ ] **Step 1: Append test group [8]**

Append to `tests/studio/performance-analysis.test.js`:

```js
test('[8] universal standards enforce performance-analyst; evidence standard requires metric provenance', async () => {
  const expectedVersions = {
    'evidence-before-assertion': '0.3.0-experimental',
    'context-grounded': '0.2.0-experimental',
    'human-checkpoint-always': '0.2.0-experimental',
  };
  for (const [id, version] of Object.entries(expectedVersions)) {
    const fm = frontmatter(await readText(`studio/standards/${id}.md`));
    assert.equal(fm.version, version, `${id} version`);
    assert.ok(fm.enforced_by.includes('performance-analyst'), `${id} enforced_by must list performance-analyst`);
    assert.ok(
      Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === version),
      `${id} changelog must record ${version}`,
    );
  }
  const evidence = await readText('studio/standards/evidence-before-assertion.md');
  assert.match(
    evidence,
    /^\|[^\n]*performance de plataforma[^\n]*pulled_at[^\n]*\|$/m,
    'semantic table must require tool_id + pulled_at + window for platform metrics',
  );
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[8]` fails with `evidence-before-assertion version`: actual `'0.2.0-experimental'`, expected `'0.3.0-experimental'`. The totals are `ℹ pass 6`, `ℹ fail 1`.

- [ ] **Step 3: Edit `evidence-before-assertion.md` frontmatter**

Replace lines 3–6 (the three frontmatter lines from `version:` through `changelog:`):

```yaml
version: "0.2.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer]
changelog:
```

with:

```yaml
version: "0.3.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer, performance-analyst]
changelog:
  - version: "0.3.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona `performance-analyst` a `enforced_by` (novo agente Studio
      dono da capability `performance-analysis`) e uma linha à tabela
      semântica: número de performance de plataforma só é evidência com
      proveniência `tool_id` + `pulled_at` + janela, conforme
      `studio/methods/platform-metrics-analysis.md`.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
```

The existing `0.2.0-experimental` entry stays below the new one, unchanged.

- [ ] **Step 4: Add the semantic-table row to `evidence-before-assertion.md`**

Right after the existing row that begins `| "o público", "os leitores" (sem qualificador) |`, and before the blank line that precedes `**Regra:**`, insert this line:

```markdown
| número de performance de plataforma (alcance, impressões, cliques, taxa de engajamento etc.) | medição real da plataforma na janela declarada | proveniência `tool_id` + `pulled_at` + janela, conforme `studio/methods/platform-metrics-analysis.md`; sem ela o número é suposição |
```

- [ ] **Step 5: Edit `context-grounded.md` frontmatter**

Replace:

```yaml
version: "0.1.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer]
---
```

with:

```yaml
version: "0.2.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer, performance-analyst]
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona `performance-analyst` a `enforced_by` (novo agente Studio
      dono da capability `performance-analysis`). Nenhuma regra ou
      critério de checagem muda.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
---
```

- [ ] **Step 6: Edit `human-checkpoint-always.md` frontmatter**

Make the identical replacement to Step 5 in `studio/standards/human-checkpoint-always.md`. Replace:

```yaml
version: "0.1.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer]
---
```

with:

```yaml
version: "0.2.0-experimental"
scope: universal
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer, performance-analyst]
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-22"
    change: >
      Adiciona `performance-analyst` a `enforced_by` (novo agente Studio
      dono da capability `performance-analysis`). Nenhuma regra ou
      critério de checagem muda.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
---
```

- [ ] **Step 7: Run the new test and the standards neighbors**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/visual-inspection.test.js tests/studio/review-qa-separation.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)|✖"`
Expected: PASS, `ℹ fail 0`. The new file has 7 pass. The two neighbors only read the standards' bodies, which are unchanged apart from the table row.

- [ ] **Step 8: Commit** (direct route only)

```bash
git add studio/standards/evidence-before-assertion.md studio/standards/context-grounded.md studio/standards/human-checkpoint-always.md tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): enforce universal standards on performance-analyst

Adds performance-analyst to enforced_by of the three universal
standards with changelog entries (evidence-before-assertion 0.3.0,
context-grounded 0.2.0, human-checkpoint-always 0.2.0), and a
semantic-table row requiring tool_id + pulled_at + window for any
platform performance number.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Register in `studio/MANIFEST.yaml` and expose via PO3

**Files:**
- Modify: `studio/MANIFEST.yaml`, in five families:

  | Family | Lines |
  |---|---|
  | `agents.files` | 48-53 |
  | `skills.files` | 87-93 |
  | `methods.files` | 107-109 |
  | `templates.files` | 123-124 |
  | `qa.files` | 134-135 |

- Modify: `tests/studio/performance-analysis.test.js` (append groups [1] and [7])

**Interfaces:**
- Consumes: all six files from Tasks 1–5, and `buildCapabilityRegistry` / `getCapabilityEntry` from `src/product-operations/capabilityRegistry.js`.
  - `buildCapabilityRegistry({ instanceRoot })` is async and returns `{ ok, entries, … }`.
  - `getCapabilityEntry(registry, name)` returns the entry whose `targetCapability === name`, or `null`.
- Produces: the PO3 entry `performance-analysis` with `declaredByStudio: true`.

- [ ] **Step 1: Append test groups [1] and [7]**

Append to `tests/studio/performance-analysis.test.js`:

```js
const EXPECTED_MANIFEST_ENTRIES = {
  agents: ['performance-analyst.agent.yaml'],
  skills: ['performance-analysis/SKILL.md'],
  methods: ['platform-metrics-analysis.md'],
  templates: ['performance-report.template.md', 'performance-insights.template.md'],
  qa: ['performance-report-qa-criteria.md'],
};

test('[1] studio MANIFEST registers the performance-analysis files, and they exist', async () => {
  const { manifest } = yaml.load(await readText('studio/MANIFEST.yaml'));
  for (const [family, files] of Object.entries(EXPECTED_MANIFEST_ENTRIES)) {
    const entry = manifest.capability_families[family];
    assert.ok(entry, `capability family "${family}" missing`);
    for (const file of files) {
      assert.ok(entry.files.includes(file), `${family}.files must list ${file}`);
      assert.ok(await exists(join(repoRoot, entry.source, file)), `${entry.source}${file} must exist`);
    }
  }
});

test('[7] PO3 capability registry exposes performance-analysis as a Studio capability', async () => {
  const registry = await buildCapabilityRegistry({ instanceRoot: repoRoot });
  assert.equal(registry.ok, true, 'capability registry must build');
  const entry = getCapabilityEntry(registry, 'performance-analysis');
  assert.ok(entry, 'performance-analysis must be a registered capability');
  assert.equal(entry.declaredByStudio, true);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL.
- `[1]` fails with `agents.files must list performance-analyst.agent.yaml`.
- `[7]` fails with `performance-analysis must be a registered capability`.
- The totals are `ℹ pass 7`, `ℹ fail 2`.

- [ ] **Step 3: Register the files in `studio/MANIFEST.yaml`**

Five edits, each appending to the end of the family's `files:` list:

In `agents.files`, after `- brand-strategist.agent.yaml`:
```yaml
        - performance-analyst.agent.yaml
```

In `skills.files`, after `- brand-strategy-formulation/SKILL.md`:
```yaml
        - performance-analysis/SKILL.md
```

In `methods.files`, after `- strategic-brand-development.md`:
```yaml
        - platform-metrics-analysis.md
```

In `templates.files`, after `- brand-audit-report.template.md`:
```yaml
        - performance-report.template.md
        - performance-insights.template.md
```

In `qa.files`, after `- brand-audit-qa-criteria.md`:
```yaml
        - performance-report-qa-criteria.md
```

Do not touch any other part of the manifest. In particular:
- leave the `references` family as it is;
- leave the `standards.files` drift noted in spec §10 as it is;
- leave the family `description` texts as they are.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: PASS. `ℹ pass 9`, `ℹ fail 0`.

- [ ] **Step 5: Commit** (direct route only)

```bash
git add studio/MANIFEST.yaml tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): register performance-analysis capability in manifest

Registers the performance-analyst agent, performance-analysis skill,
platform-metrics-analysis method, the two performance templates and
the QA criteria; PO3 now exposes performance-analysis as a
Studio-declared capability.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: WU1 gate (and the AI-LOOP run on the loop route)

**Files:**
- Create (loop route only, gitignored): `.ai-loop/work-units/perf-report-wu1-studio-artifacts.md`, `.ai-loop/work-units/perf-report-wu1.scope.json`

**Interfaces:**
- Consumes: everything Tasks 1–7 produced.
- Produces: the committed WU1 state that Task 9 builds on.

- [ ] **Step 1 (loop route): Write the WU1 work unit and scope**

Create `.ai-loop/work-units/perf-report-wu1-studio-artifacts.md`:

```markdown
# PERF-REPORT-WU1 — Studio artifacts for the performance-analysis capability

## ROLE

Creator implements; Critic reviews against the plan and the spec. Inspect and edit the CURRENT LIVE worktree.

## BUILD UNIT

Implement Tasks 1–7 of `docs/superpowers/plans/2026-09-22-performance-report.md` exactly, in order, including every test group each task appends to `tests/studio/performance-analysis.test.js`. The design source of truth is `docs/superpowers/specs/2026-09-22-performance-report-design.md`. Obey the plan's "Global Constraints" section.

Skip the plan's per-task "Commit" steps: do NOT commit, stage, or run any git write command.

## ALLOWED FILES (and only these)

- studio/methods/platform-metrics-analysis.md (new)
- studio/templates/performance-report.template.md (new)
- studio/templates/performance-insights.template.md (new)
- studio/skills/performance-analysis/SKILL.md (new)
- studio/agents/performance-analyst.agent.yaml (new)
- studio/qa/performance-report-qa-criteria.md (new)
- studio/standards/evidence-before-assertion.md
- studio/standards/context-grounded.md
- studio/standards/human-checkpoint-always.md
- studio/MANIFEST.yaml
- tests/studio/performance-analysis.test.js (new)

## CRITIC FOCUS

- No SKILL.md banned token (plan Global Constraints); `source: "studio:skills/performance-analysis"` present.
- Neither template contains `state: approved`.
- Skill declares only `class: measure` tools.
- Standards: only frontmatter + the one evidence-table row changed; existing changelog entries untouched.
- MANIFEST: only the five `files:` appends.

## ACCEPTANCE

The test gate reports `ℹ tests 262`, `ℹ pass 262`, `ℹ fail 0`.
```

Create `.ai-loop/work-units/perf-report-wu1.scope.json` (single line):

```json
{"mode":"PRODUCT_ARCHITECTURE_AND_IMPLEMENTATION","productionEdits":true,"sourceOfTruth":"live-worktree","workUnit":"PERF-REPORT-WU1-STUDIO-ARTIFACTS","creator":"claude","critic":"codex","architectureChangesRequireHuman":true,"mutationPolicy":"required","testGate":{"required":true,"commands":[{"command":"sh","args":["-lc","node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/architecture.test.js tests/lib/capabilityRegistry.test.js tests/lib/capabilityRegistryClientMode.test.js tests/lib/capabilityModel.test.js tests/product-operations/v1c1StudioDistributionIntegration.test.js tests/product-operations/po7CrossDomainValidation.test.js tests/product-operations/v1c1CapabilityBinding.test.js tests/installer/v1c1StudioInstaller.test.js"]}]}}
```

- [ ] **Step 2 (loop route): Confirm with the user, then run WU1**

**Ask the user for explicit confirmation first** (spec §9: the run consumes Codex API usage). Only after a clear yes, run:

```bash
node bin/creatio-os.js loop start --task-id perf-report-wu1-studio-artifacts --objective "$(cat .ai-loop/work-units/perf-report-wu1-studio-artifacts.md)" --scope "$(cat .ai-loop/work-units/perf-report-wu1.scope.json)" --allowed-paths '["studio/methods/platform-metrics-analysis.md","studio/templates/performance-report.template.md","studio/templates/performance-insights.template.md","studio/skills/performance-analysis/SKILL.md","studio/agents/performance-analyst.agent.yaml","studio/qa/performance-report-qa-criteria.md","studio/standards/evidence-before-assertion.md","studio/standards/context-grounded.md","studio/standards/human-checkpoint-always.md","studio/MANIFEST.yaml","tests/studio/performance-analysis.test.js"]' --forbidden-paths '["src/","platform-core/","verticals/","studio/skills/content-strategy-formulation/","studio/skills/multichannel-adaptation/","studio/skills/brand-assessment/","studio/skills/brand-strategy-formulation/","studio/skills/creative-direction/","studio/skills/quality-review/","studio/references/"]' --max-iterations 3
```

Forbidden paths are **prefixes**, not globs. The orchestrator matches an exact path or `path + '/'` children (`scripts/ai-loop/orchestrator.js:461-489`), so `src/` is correct and `src/**` would not match.

Expected: the loop ends with a passing Critic verdict and a passing test gate. If it ends BLOCKED or exhausts 3 iterations, stop and report the verdict to the user. Do not re-run without their confirmation.

- [ ] **Step 3 (both routes): Run the full WU1 gate**

Run:
```bash
node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/architecture.test.js tests/lib/capabilityRegistry.test.js tests/lib/capabilityRegistryClientMode.test.js tests/lib/capabilityModel.test.js tests/product-operations/v1c1StudioDistributionIntegration.test.js tests/product-operations/po7CrossDomainValidation.test.js tests/product-operations/v1c1CapabilityBinding.test.js tests/installer/v1c1StudioInstaller.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```
Expected: `ℹ tests 262`, `ℹ pass 262`, `ℹ fail 0`. That is the 253 baseline plus 9 new groups.

Then run the neighbors:
```bash
node --test --test-concurrency=1 tests/studio/visual-inspection.test.js tests/studio/review-qa-separation.test.js tests/studio-intelligence/core-06-studio-intelligence.test.js tests/verticals/vertical.test.js tests/verticals/branding.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```
Expected: `ℹ tests 91`, `ℹ pass 91`, `ℹ fail 0`, unchanged from Task 0.

Then confirm that nothing outside the allowed files changed. Run:
```bash
git status --short studio tests/studio/performance-analysis.test.js
```

Expected: only the 11 WU1 files. The pre-existing dirty `studio/studio-intelligence/**` entries from before this plan are also listed and are not ours; leave them.

- [ ] **Step 4 (loop route): Commit WU1**

Ask the user before committing. On yes:
```bash
git add studio/methods/platform-metrics-analysis.md studio/templates/performance-report.template.md studio/templates/performance-insights.template.md studio/skills/performance-analysis/SKILL.md studio/agents/performance-analyst.agent.yaml studio/qa/performance-report-qa-criteria.md studio/standards/evidence-before-assertion.md studio/standards/context-grounded.md studio/standards/human-checkpoint-always.md studio/MANIFEST.yaml tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): add performance-analysis capability (WU1)

New performance-analyst agent and platform-performance-report skill
(capability performance-analysis) with the platform-metrics-analysis
method, performance report and insights templates, QA criteria,
universal-standard enforcement, manifest registration, and contract
test. Measure-only tool classes; no connector code.

Spec: docs/superpowers/specs/2026-09-22-performance-report-design.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: `content-strategy-formulation` 0.2.0 — consume approved insights (WU2)

**Files:**
- Modify: `studio/skills/content-strategy-formulation/SKILL.md`. This is a full rewrite of the 76-line file, shown below. Only the frontmatter, steps 2–4 and one `themes.md` line change.
- Modify: `tests/studio/performance-analysis.test.js` (append group [6])
- Create (loop route only, gitignored): `.ai-loop/work-units/perf-report-wu2-content-strategy.md`, `.ai-loop/work-units/perf-report-wu2.scope.json`

**Interfaces:**
- Consumes:
  - Insights template id `performance-insights` and its `state` lifecycle (Task 2).
  - Confidence levels (Task 1).
  - Suggestion `revisar` (Task 2).
- Produces: the consumption rule. The citation format is `insight:{period}#{pillar_id}`.

- [ ] **Step 1: Append test group [6]**

Append to `tests/studio/performance-analysis.test.js`:

```js
test('[6] content-strategy-formulation consumes only approved performance-insights', async () => {
  const text = await readText('studio/skills/content-strategy-formulation/SKILL.md');
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.2.0-experimental');
  assert.ok(
    Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === '0.2.0-experimental'),
    'changelog must record 0.2.0-experimental',
  );
  assert.match(text, /performance-insights[^\n]*state: approved/, 'step 2 must require approved insights');
  assert.ok(text.includes('insight:{period}#{pillar_id}'), 'step 4 must define the insight citation format');
  assert.match(text, /confiança `baixa` nunca é a única/, 'baixa insight is never sole evidence');
  assert.ok(text.includes('sinal `revisar`'), 'pillar guard for revisar signals');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js`
Expected: FAIL. `[6]` fails with `actual '0.1.0-experimental'`, `expected '0.2.0-experimental'`. The totals are `ℹ pass 9`, `ℹ fail 1`.

- [ ] **Step 3 (loop route): Write the WU2 work unit and scope; confirm; run**

Create `.ai-loop/work-units/perf-report-wu2-content-strategy.md`:

```markdown
# PERF-REPORT-WU2 — content-strategy-formulation 0.2.0 consumes approved performance insights

## ROLE

Creator implements; Critic reviews against the plan and the spec. Inspect and edit the CURRENT LIVE worktree.

## BUILD UNIT

Implement Task 9 of `docs/superpowers/plans/2026-09-22-performance-report.md` (Steps 1 and 4), exactly, following spec §5.8 of `docs/superpowers/specs/2026-09-22-performance-report-design.md`. WU1 is already committed; its artifact names are fixed. Do NOT commit, stage, or run any git write command.

## ALLOWED FILES (and only these)

- studio/skills/content-strategy-formulation/SKILL.md
- tests/studio/performance-analysis.test.js

## CRITIC FOCUS

- Steps 1, 5, 6, the Quality gates and the Vertical-binding comment are unchanged.
- No SKILL.md banned token; `source: "studio:skills/content-strategy-formulation"` still present.
- Insights never create or remove pillars; a `revisar` signal is only flagged.

## ACCEPTANCE

The test gate reports `ℹ tests 263`, `ℹ pass 263`, `ℹ fail 0`.
```

Create `.ai-loop/work-units/perf-report-wu2.scope.json` (single line):

```json
{"mode":"PRODUCT_ARCHITECTURE_AND_IMPLEMENTATION","productionEdits":true,"sourceOfTruth":"live-worktree","workUnit":"PERF-REPORT-WU2-CONTENT-STRATEGY","creator":"claude","critic":"codex","architectureChangesRequireHuman":true,"mutationPolicy":"required","testGate":{"required":true,"commands":[{"command":"sh","args":["-lc","node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/architecture.test.js tests/lib/capabilityRegistry.test.js tests/lib/capabilityRegistryClientMode.test.js tests/lib/capabilityModel.test.js tests/product-operations/v1c1StudioDistributionIntegration.test.js tests/product-operations/po7CrossDomainValidation.test.js tests/product-operations/v1c1CapabilityBinding.test.js tests/installer/v1c1StudioInstaller.test.js"]}]}}
```

**Ask the user for explicit confirmation first.** Only after a clear yes, run:

```bash
node bin/creatio-os.js loop start --task-id perf-report-wu2-content-strategy --objective "$(cat .ai-loop/work-units/perf-report-wu2-content-strategy.md)" --scope "$(cat .ai-loop/work-units/perf-report-wu2.scope.json)" --allowed-paths '["studio/skills/content-strategy-formulation/SKILL.md","tests/studio/performance-analysis.test.js"]' --forbidden-paths '["src/","platform-core/","verticals/","studio/agents/","studio/standards/","studio/methods/","studio/templates/","studio/qa/","studio/references/","studio/MANIFEST.yaml","studio/skills/performance-analysis/","studio/skills/multichannel-adaptation/"]' --max-iterations 3
```

Expected: a passing Critic verdict and test gate. If it ends BLOCKED or exhausts 3 iterations, stop and report the verdict to the user.

- [ ] **Step 4: Rewrite `content-strategy-formulation/SKILL.md` to 0.2.0**

On the direct route, apply this change directly. On the loop route, the loop's Creator applies it. Replace the whole file with:

````markdown
---
id: content-strategy-formulation
version: "0.2.0-experimental"
purpose: >
  Traduzir estratégia de marca/marketing/comunicação já aprovada em temas e pautas
  para um período específico (mês, ou escopo de campanha), sem redefinir pilares
  editoriais duráveis nem a estratégia de marca, marketing ou comunicação.
applies_to_agents: [content-strategist]
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-22"
    change: >
      Fecha o loop de performance. O passo 2 passa a ler o
      `performance-insights` aprovado mais recente em `analytics/` (não
      bloqueante; insights em rascunho são ignorados; ausência ou
      defasagem declaradas em "Suposições e lacunas assumidas"). O passo 4
      aceita um insight aprovado como evidência citável, nunca como única
      evidência quando a confiança é baixa. O passo 3 explicita que
      insights nunca criam nem removem pilares. Nenhum outro passo muda.
    issue: "performance-report design spec (docs/superpowers/specs/2026-09-22-performance-report-design.md)"
# Concrete Vertical binding (state-machine ref, write location, output path)
# is OWNED by the consuming Vertical — see W6 bindings layer. Studio
# does not encode any specific Vertical's state machine, run, or path.
---

## Framework operacional

1. Ler o contexto canônico aprovado do projeto: `brand/context.md`, `brand/audience.md`,
   `brand/positioning.md`, `brand/messaging.md`, `brand/voice.md`,
   `strategy/marketing-strategy.md`, `strategy/communication-strategy.md`,
   `strategy/objectives.md`, `strategy/content-pillars.md`. Se qualquer um destes não
   estiver `state: approved`, parar e sinalizar exatamente quais faltam — nunca seguir
   com contexto não aprovado ou inventar equivalente.
2. Ler contexto complementar, se existir (não bloqueia se ausente): `analytics/*` e
   `channels/{canal}/*` (histórico e particularidades de cada canal já ativo).
   Em `analytics/`, usar somente o `performance-insights` mais recente com `state: approved`;
   insights em `draft` são ignorados. Se não houver insights aprovados, ou se o mais
   recente não for do período imediatamente anterior, declarar isso em "Suposições e
   lacunas assumidas".
3. A partir dos pilares editoriais duráveis (`strategy/content-pillars.md`, aprovado),
   selecionar quais se aplicam neste período específico e traduzir cada um em 1-3 temas
   ou pautas concretas do período — o tema é sempre uma instância temporária de um
   pilar durável, nunca um pilar novo. Insights de performance nunca criam nem removem
   pilares: um sinal `revisar` sobre um pilar vira um item em "Suposições e lacunas
   assumidas", sinalizado para revisão estratégica — o content-strategist não age sobre ele.
4. Para cada tema, declarar: a qual pilar durável ele se conecta, qual objetivo de
   `strategy/objectives.md` ele serve, e qual evidência (documento de contexto ou dado
   com fonte) sustenta a escolha — nunca um tema sem rastreabilidade a pilar e a fonte.
   Um insight aprovado pode ser citado como evidência no formato
   `insight:{period}#{pillar_id}`. Um insight de confiança `baixa` nunca é a única evidência
   de um tema: precisa vir acompanhado de um documento de contexto aprovado.
5. Selecionar quais canais (`target_channels`, parâmetro de instância) recebem qual
   tema, dimensionando ao que o histórico de `channels/*` (se existir) sugerir como
   volume sustentável.
6. Escrever o resultado em `themes.md` (o path concreto é definido pelo Vertical que
   consome este skill) com `state: draft` — este artefato é o insumo do checkpoint de
   aprovação de conteúdo antes de qualquer trabalho criativo começar.

## Estrutura mínima de `themes.md`

```yaml
---
id: themes
state: draft
version: 1
created_at: "{ISO8601}"
generated_by: "agent:content-strategist"   # concrete agent identity comes from the Vertical binding
run_ref: "run::{period}::{run_id}"          # concrete run identity comes from the Vertical binding
instance_ref: "instance::{vertical}::period::{period}"   # vertical slug comes from the binding
build_ref: "build::sha256:{build_ref}"
period: "{period}"
approved_at: null
approved_by: null
content_approval_ref: null
source: "studio:skills/content-strategy-formulation"     # authorship source, not a vertical
supersedes: null
---
```

```markdown
# Temas do período — {period}

## Tema 1
- Pilar durável: <referência a strategy/content-pillars.md>
- Objetivo: <referência a strategy/objectives.md>
- Evidência/racional: <fonte citável: documento de contexto ou insight:{period}#{pillar_id}>
- Canais: <subconjunto de target_channels>

## Suposições e lacunas assumidas
- <declarar explicitamente o que não pôde ser confirmado pelo contexto disponível>
```

## Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
````

- [ ] **Step 5: Verify the diff is limited to the intended lines**

Run: `git diff --stat studio/skills/content-strategy-formulation/SKILL.md && git diff studio/skills/content-strategy-formulation/SKILL.md`

Expected hunks, and no others:
- frontmatter: `version` plus the new `changelog` block;
- step 2: four added lines;
- step 3: the last line is extended, plus two more;
- step 4: three added lines;
- the `Evidência/racional` line.

- [ ] **Step 6: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/architecture.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)|✖"`
Expected: PASS, `ℹ fail 0`. The new file has 10 pass.

- [ ] **Step 7: Commit**

Ask the user first on the loop route. On the direct route, just commit.
```bash
git add studio/skills/content-strategy-formulation/SKILL.md tests/studio/performance-analysis.test.js
git commit -m "$(cat <<'EOF'
feat(studio): close the performance loop in content-strategy-formulation

0.2.0: step 2 reads only the latest approved performance-insights
(draft ignored; absence or staleness declared as a gap); step 4 accepts
insight:{period}#{pillar_id} as evidence, never as sole evidence at
baixa confidence; step 3 guards pillars against insight-driven changes
(a revisar signal is flagged, not acted on).

Spec: docs/superpowers/specs/2026-09-22-performance-report-design.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 10: Final gate

**Files:** none modified.

**Interfaces:**
- Consumes: the committed WU1 and WU2 work.
- Produces: the verified final state, 263/263 plus 91/91.

- [ ] **Step 1: Run the regression gate**

Run:
```bash
node --test --test-concurrency=1 tests/studio/performance-analysis.test.js tests/studio/architecture.test.js tests/lib/capabilityRegistry.test.js tests/lib/capabilityRegistryClientMode.test.js tests/lib/capabilityModel.test.js tests/product-operations/v1c1StudioDistributionIntegration.test.js tests/product-operations/po7CrossDomainValidation.test.js tests/product-operations/v1c1CapabilityBinding.test.js tests/installer/v1c1StudioInstaller.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```
Expected: `ℹ tests 263`, `ℹ pass 263`, `ℹ fail 0`.

- [ ] **Step 2: Run the neighbors**

Run:
```bash
node --test --test-concurrency=1 tests/studio/visual-inspection.test.js tests/studio/review-qa-separation.test.js tests/studio-intelligence/core-06-studio-intelligence.test.js tests/verticals/vertical.test.js tests/verticals/branding.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```
Expected: `ℹ tests 91`, `ℹ pass 91`, `ℹ fail 0`.

- [ ] **Step 3: Confirm the commit trail**

Run: `git log --oneline -10`

Expected commits:
- **Direct route:** the per-task commits from Tasks 1–7 and Task 9.
- **Loop route:** the WU1 commit and the WU2 commit.

In both routes they sit on top of `0668f3a` (plus the optional Task 0 commit).

- [ ] **Step 4: Report to the user**

Report both gate numbers and the commit list. Also state the follow-ups (spec §10), none of which this plan implements:
- The `measure` connectors (supermetrics, amplitude, hubspot, klaviyo) are configured but unauthenticated. The user must authorize them via claude.ai connector settings, or `/mcp` in an interactive session, before any real run.
- The consuming Vertical still needs a post-publication step and `publications.yaml` population.
- Pre-existing drift: `brand-strategist` is missing from the universal standards' `enforced_by`, and `studio/standards/` has more files than `standards.files` lists.
