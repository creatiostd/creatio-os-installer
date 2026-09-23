# Competitive Brief (`competitive-source-capture` + `competitive-analysis`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two Studio capabilities: `competitive-source-capture` captures a frozen competitor corpus, and `competitive-analysis` turns the approved corpus into a `competitive-brief`. The work also adds:
- a new `competitive-researcher` agent;
- a method, two templates and QA criteria;
- standards enforcement;
- optional consumption of the approved brief by `brand-strategy-formulation` and `content-strategy-formulation`.

**Architecture:** This is Studio methodology only (`.md`/`.yaml`), with no connector code.
- Capture is the only skill that declares a tool (`class: research`). Analysis never browses.
- A human approves the corpus (checkpoint 1) before analysis runs, and approves the brief (checkpoint 2) before consumers read it.
- PO3 picks up both capabilities from `studio/MANIFEST.yaml` with no code changes. Nothing in `src/` validates tool classes or skill frontmatter.

**Tech Stack:** Markdown + YAML Studio artifacts. Tests use Node `node:test`, `node:assert/strict`, `js-yaml` and PO3 `buildCapabilityRegistry`. Execution is inline, with TDD per task.

**Spec:** `docs/superpowers/specs/2026-09-23-competitive-brief-design.md` (committed `5e4bde1`)

## Global Constraints

**Rules for every file under `studio/`** (enforced by `tests/studio/architecture.test.js` and `tests/adapters/w8-architecture.test.js`):
- Only `.md`, `.yaml` or `.yml` files.
- No `clients/<slug>/` path and no `/.claude/`.
- No line that is the YAML key `states:` alone, and no `steps:` key followed by list items.
- No `vertical-<x>-blueprint`, `-workflow` or `-registry` token, and no `monthly-content-planning`.
- **No `.md` under `studio/` may contain the literal substring `adapters/`** (W8 BOUND-3). Write "o adapter X" instead.

**Extra rules for every `SKILL.md`:**
- None of these tokens may appear: `state_machine_ref`, `write_location`, `output_artifact`, `contract_ref`, `_working/{run_id}`.
- Every `SKILL.md` must contain a line matching `source: "studio:skills/`.

**Versions:** new Studio files are `"0.1.0-experimental"`. The bumps are:

| File | From | To |
|---|---|---|
| `evidence-before-assertion` | `0.3.0-experimental` | `0.4.0-experimental` |
| `context-grounded` | `0.2.0-experimental` | `0.3.0-experimental` |
| `human-checkpoint-always` | `0.2.0-experimental` | `0.3.0-experimental` |
| `brand-strategy-formulation` | `0.1.0-experimental` | `0.2.0-experimental` |
| `content-strategy-formulation` | `0.2.0-experimental` | `0.3.0-experimental` |

Changelog date `"2026-09-23"`, newest entry first. Changelog `issue:` value: `"competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"`.

**Content rules:**
- Body language is Portuguese; frontmatter comments are English.
- Neither new template may contain the text `state: approved`. Write "promovido a `approved`" instead.
- Uncertainty levels, verbatim: `OBSERVED`, `SUGGESTS`, `INDICATES`, `CANNOT_BE_DETERMINED_FROM_CORPUS`.
- Origins, verbatim: `public`, `client-supplied`.
- Blocking codes, verbatim: `COMPETITOR_SET_MISSING`, `RESEARCH_CAPABILITY_UNAVAILABLE`, `SOURCE_CAPTURE_FAILED`, `CORPUS_NOT_APPROVED`.

**Git hygiene:**
- Always use `git add <explicit paths>`, never `-A` or `.`.
- Never stage `VERDICT_CREATOR_03_FINAL.md`, `verdict.txt`, `cycle-0-result.json`, `check_imports.js`, `fix-composition.js`, `run_foundation_tests.sh`, `tmp_validator.js` or `tests/lib/ai-loop-real-e2e-probe.txt`.
- Never stage the uncommitted `studio/studio-intelligence/**` or agency test edits. Another process owns them.
- Every commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Scope limits:** nothing under `src/`, `platform-core/` or `verticals/` changes.

**Test command:** `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`. Pass files, not directories.

---

### Task 0: Branch

- [ ] **Step 1: Create the feature branch from main**

```bash
git checkout main
git checkout -b feat/competitive-brief
git log --oneline -1
```

Expected: HEAD is `0285e09` or later on `main`. The pre-existing uncommitted `studio-intelligence` edits travel along in the working tree. Leave them untouched.

---

### Task 1: Method `competitive-evidence-discipline`

**Files:**
- Create: `studio/methods/competitive-evidence-discipline.md`
- Create: `tests/studio/competitive-analysis.test.js`

**Interfaces:**
- Produces: method id `competitive-evidence-discipline`. Also the test-file helpers `readText(rel)`, `frontmatter(text)`, `exists(p)`, `repoRoot` and `UNIVERSAL_STANDARDS`, which Tasks 2–10 append to.

- [ ] **Step 1: Write the test file with helpers and the method test**

```js
// competitive-analysis capabilities — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-23-competitive-brief-design.md §8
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
const METHOD_PATH = 'studio/methods/competitive-evidence-discipline.md';
const CORPUS_TEMPLATE_PATH = 'studio/templates/competitive-corpus.template.md';
const BRIEF_TEMPLATE_PATH = 'studio/templates/competitive-brief.template.md';
const CAPTURE_SKILL_PATH = 'studio/skills/competitive-source-capture/SKILL.md';
const ANALYSIS_SKILL_PATH = 'studio/skills/competitive-analysis/SKILL.md';
const AGENT_PATH = 'studio/agents/competitive-researcher.agent.yaml';
const QA_PATH = 'studio/qa/competitive-brief-qa-criteria.md';
const LEVELS = ['OBSERVED', 'SUGGESTS', 'INDICATES', 'CANNOT_BE_DETERMINED_FROM_CORPUS'];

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

test('[1] method competitive-evidence-discipline declares origins, levels and the INDICATES ceiling', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-evidence-discipline');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['competitive-source-capture', 'competitive-brief']);
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  for (const origin of ['public', 'client-supplied']) {
    assert.match(text, new RegExp('^\\|\\s*`' + origin + '`\\s*\\|', 'm'), `origin row "${origin}" missing`);
  }
  for (const level of LEVELS) {
    assert.match(text, new RegExp('^\\|\\s*`' + level + '`\\s*\\|', 'm'), `level row "${level}" missing`);
  }
  assert.match(text, /`client-supplied`[^\n]*nunca[^\n]*acima de `INDICATES`/, 'ceiling rule missing');
  for (const field of ['source_id', 'competitor', 'url', 'captured_at', 'origin', 'access_note', 'captured_by', 'excerpt']) {
    assert.match(text, new RegExp(`^\\s*-?\\s*${field}:`, 'm'), `corpus field "${field}" missing`);
  }
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: FAIL with `ENOENT` on `competitive-evidence-discipline.md`.

- [ ] **Step 3: Write the method**

Create `studio/methods/competitive-evidence-discipline.md`:

````markdown
---
id: competitive-evidence-discipline
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [competitive-source-capture, competitive-brief]
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
# A Studio Method is the discipline that justifies a Skill's steps. This
# one governs evidence about third parties (competitors): where it may
# come from, how it is frozen before analysis, and how far each claim
# may go. It reuses the four-level uncertainty model of
# public-source-brand-assessment, adapted to a captured corpus.
---

# Disciplina de evidência competitiva

## 1. Propósito

Afirmações sobre concorrentes são afirmações sobre terceiros, feitas a
partir de fontes que o cliente não controla. Este Method define de onde
essa evidência pode vir, como ela é congelada num corpus antes de
qualquer análise e até onde cada afirmação pode ir. Ele se aplica à
captura (`competitive-source-capture`) e à análise (`competitive-brief`).

## 2. Origens de evidência

| Origem | O que é | Teto de certeza sobre o concorrente |
|---|---|---|
| `public` | Trecho capturado de uma superfície pública (site, blog, rede social pública, vaga publicada, página de terceiros de acesso livre) | `OBSERVED` |
| `client-supplied` | Material fornecido pelo cliente: notas, battlecards, relatos de negócios perdidos, estudos próprios | `INDICATES` |

**Regra de teto:** uma afirmação sobre um concorrente sustentada apenas
por itens `client-supplied` nunca fica acima de `INDICATES`. É o relato
do cliente sobre o concorrente, não uma observação do concorrente.

**Regra de contradição:** quando um item `client-supplied` contradiz um
item `public`, a contradição é registrada como tensão no brief. Nenhuma
das duas versões é escolhida silenciosamente.

Estimativas de ferramentas de terceiros (tráfego, backlinks, audiência
estimada) não são uma origem aceita nesta versão.

## 3. Níveis de incerteza

| Nível | Quando usar |
|---|---|
| `OBSERVED` | O trecho do corpus mostra diretamente o que é afirmado |
| `SUGGESTS` | Dois ou mais trechos independentes apontam na mesma direção, sem afirmá-la diretamente |
| `INDICATES` | Um único trecho, ou apenas itens `client-supplied`, apontam na direção |
| `CANNOT_BE_DETERMINED_FROM_CORPUS` | O corpus não permite responder; a pergunta vai para Incertezas |

Toda afirmação interpretativa do brief carrega exatamente um destes
níveis, junto com os `source_id` que a sustentam.

## 4. Formato do corpus

Cada fonte do corpus é um item com os campos:

```yaml
- source_id: "src-001"          # único dentro do corpus
  competitor: "<nome>"
  url: "<URL ou caminho de acesso>"
  captured_at: "<ISO8601>"
  origin: public                 # public | client-supplied
  access_note: "<como foi acessada; barreiras encontradas>"
  captured_by: "tool:<tool_id>"  # tool:<tool_id> | manual
  excerpt: >
    <trecho curto e relevante — nunca a página inteira>
```

Itens `client-supplied` trocam `captured_by` por `supplied_by` e
`supplied_at`, mantendo os demais campos.

## 5. Regras de captura

- Nunca contornar paywall, login, bloqueio geográfico ou qualquer
  barreira de acesso. A fonte vai para "Fontes não capturadas" com o
  motivo.
- Guardar apenas trechos curtos e relevantes, nunca páginas inteiras.
- `captured_at` é a data de recuperação pela ferramenta ou a data da
  captura manual pelo operador.
- A captura nunca descobre concorrentes por conta própria. Concorrentes
  notados de passagem vão para "Concorrentes sugeridos, não incluídos".

## 6. O que a análise não pode inferir

- Estratégia interna ou motivações do concorrente.
- Dados financeiros não divulgados publicamente.
- Recepção do público (engajamento, satisfação) a partir de conteúdo
  publicado.
- Causalidade a partir de frequência ("publica muito sobre X, logo X
  funciona").
- Qualquer coisa posterior à data de referência do corpus.

## 7. Disciplina de saída

O brief contém observações, interpretações com nível declarado, tensões,
incertezas e perguntas. Ele nunca contém recomendações: lacunas são
descritas como observação ("nenhum concorrente do corpus publica X"),
nunca como prescrição ("o cliente deveria publicar X"). A decisão é
sempre humana, nos consumidores do brief aprovado.
````

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `ℹ pass 1`, `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add studio/methods/competitive-evidence-discipline.md tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): add competitive-evidence-discipline method

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Corpus and brief templates

**Files:**
- Create: `studio/templates/competitive-corpus.template.md`
- Create: `studio/templates/competitive-brief.template.md`
- Modify: `tests/studio/competitive-analysis.test.js` (append)

**Interfaces:**
- Consumes: `CORPUS_TEMPLATE_PATH`, `BRIEF_TEMPLATE_PATH` and the helpers from Task 1.
- Produces: `deliverable_type: competitive-corpus` and `deliverable_type: competitive-brief`, which the skills reference as `deliverable_template`.

- [ ] **Step 1: Append the failing test**

```js
const CORPUS_SECTIONS = [
  'Escopo e concorrentes',
  'Fontes',
  'Fontes não capturadas',
  'Concorrentes sugeridos, não incluídos',
];

const BRIEF_SECTIONS = [
  'Resumo executivo',
  'Escopo, concorrentes e corpus',
  'Perfil por concorrente',
  'Posicionamento comparado',
  'Lacunas de conteúdo',
  'Tensões',
  'Incertezas',
  'Próximas perguntas',
];

test('[2] competitive templates ship as draft with their sections in order', async () => {
  const corpus = await readText(CORPUS_TEMPLATE_PATH);
  const brief = await readText(BRIEF_TEMPLATE_PATH);
  for (const [name, text] of [['corpus', corpus], ['brief', brief]]) {
    assert.doesNotMatch(text, /state:\s*approved/, `${name} template must not ship pre-approved`);
    assert.match(text, /^\s*state:\s*draft\b/m, `${name} template must declare state: draft`);
  }

  const cfm = frontmatter(corpus);
  assert.equal(cfm.artifact_family, 'evidence-corpus');
  assert.equal(cfm.deliverable_type, 'competitive-corpus');
  assert.equal(cfm.output_skill, 'competitive-source-capture');

  const bfm = frontmatter(brief);
  assert.equal(bfm.artifact_family, 'deliverable');
  assert.equal(bfm.deliverable_type, 'competitive-brief');
  assert.equal(bfm.output_skill, 'competitive-brief');
  assert.match(brief, /^\s*corpus_ref:/m, 'brief must declare corpus_ref');

  for (const [text, sections] of [[corpus, CORPUS_SECTIONS], [brief, BRIEF_SECTIONS]]) {
    let last = -1;
    sections.forEach((heading, i) => {
      const idx = text.indexOf(`## ${i + 1}. ${heading}`);
      assert.ok(idx > last, `section "${i + 1}. ${heading}" missing or out of order`);
      last = idx;
    });
  }
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: test `[2]` fails with `ENOENT`, and `[1]` passes.

- [ ] **Step 3: Write the corpus template**

Create `studio/templates/competitive-corpus.template.md`:

````markdown
---
id: competitive-corpus
version: "0.1.0-experimental"
artifact_family: evidence-corpus
deliverable_type: competitive-corpus
output_skill: competitive-source-capture
# Skeleton of the frozen evidence corpus written by the capture phase.
# The analysis phase reads ONLY a corpus that a human has approved at
# checkpoint 1. Storage location is owned by the consuming Vertical.
---

# Competitive Corpus — template

Este é um template. A forma abaixo é obrigatória em todo corpus; o
conteúdo segue o Method `studio/methods/competitive-evidence-discipline.md`.
O corpus nasce em `draft` e só é promovido a `approved` por decisão
humana no checkpoint 1.

## Frontmatter do corpus

```yaml
id: competitive-corpus
state: draft
reference_date: "<ISO8601>"
competitors:
  - name: "<nome>"
    domain: "<domínio>"
scope:
  in: [site, blog, social-publico, vagas]
  out: []
approved_at: null
approved_by: null
source: "studio:skills/competitive-source-capture"
```

## 1. Escopo e concorrentes

<Concorrentes informados pelo operador, data de referência, superfícies
dentro e fora do escopo.>

## 2. Fontes

<Um item por fonte, no formato da seção 4 do Method: `source_id`,
`competitor`, `url`, `captured_at`, `origin`, `access_note`,
`captured_by` (ou `supplied_by`/`supplied_at`) e `excerpt` curto.>

## 3. Fontes não capturadas

<Uma linha por fonte que falhou: concorrente, URL, motivo
(`SOURCE_CAPTURE_FAILED`: erro, paywall, login, bloqueio geográfico).>

## 4. Concorrentes sugeridos, não incluídos

<Concorrentes notados durante a captura que o operador não listou. Não
são capturados nem analisados sem inclusão explícita do operador.>
````

- [ ] **Step 4: Write the brief template**

Create `studio/templates/competitive-brief.template.md`:

````markdown
---
id: competitive-brief
version: "0.1.0-experimental"
artifact_family: deliverable
deliverable_type: competitive-brief
output_skill: competitive-brief
# Deliverable Template — skeleton the competitive-researcher fills from
# an approved competitive-corpus. Observations and interpretations only;
# never recommendations. A populated brief is a Deliverable record (PO4);
# storage location is owned by the consuming Vertical.
---

# Competitive Brief — template

Este é um template. Toda afirmação sobre concorrente cita `source_id` do
corpus referenciado e carrega um nível de incerteza (`OBSERVED`,
`SUGGESTS`, `INDICATES`, `CANNOT_BE_DETERMINED_FROM_CORPUS`), conforme
`studio/methods/competitive-evidence-discipline.md`. O brief nasce em
`draft` e só é promovido a `approved` por decisão humana no checkpoint 2.

## Frontmatter do brief

```yaml
deliverable_type: competitive-brief
state: draft
corpus_ref: "<id/versão do competitive-corpus aprovado>"
reference_date: "<ISO8601>"
competitors: ["<nome>"]
approved_at: null
approved_by: null
source: "studio:skills/competitive-analysis"
```

## 1. Resumo executivo

<Três a cinco observações principais, cada uma com nível e `source_id`.
Nenhuma recomendação.>

## 2. Escopo, concorrentes e corpus

<Concorrentes, data de referência, superfícies cobertas, número de
fontes por origem e as fontes não capturadas do corpus.>

## 3. Perfil por concorrente

<Por concorrente: oferta, público declarado, proposta de valor, tom,
superfícies ativas — cada item com `source_id` e nível.>

## 4. Posicionamento comparado

<Proposta de valor, diferenciação e narrativa lado a lado. Um mapa de
posicionamento só usa eixos derivados do corpus, e cada posição cita
fontes.>

## 5. Lacunas de conteúdo

<Matriz tema × concorrente e matriz formato × concorrente. Cada célula
não vazia cita `source_id`. Lacunas numeradas (`gap-1`, `gap-2`, …),
descritas como observação, nunca como prescrição.>

## 6. Tensões

<Contradições entre itens `client-supplied` e `public`, com os
`source_id` de cada lado. Nenhum lado é escolhido.>

## 7. Incertezas

<Perguntas marcadas `CANNOT_BE_DETERMINED_FROM_CORPUS` e o efeito das
fontes não capturadas sobre as conclusões.>

## 8. Próximas perguntas

<Que captura adicional mudaria as conclusões.>
````

- [ ] **Step 5: Run the test and confirm it passes**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `ℹ pass 2`, `ℹ fail 0`.

- [ ] **Step 6: Commit**

```bash
git add studio/templates/competitive-corpus.template.md studio/templates/competitive-brief.template.md tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): add competitive corpus and brief templates

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Capture skill `competitive-source-capture`

**Files:**
- Create: `studio/skills/competitive-source-capture/SKILL.md`
- Modify: `tests/studio/competitive-analysis.test.js` (append)

**Interfaces:**
- Consumes: the method id and `CORPUS_TEMPLATE_PATH`.
- Produces: capability `competitive-source-capture` and skill id `competitive-source-capture`.

- [ ] **Step 1: Append the failing test**

```js
test('[3] skill competitive-source-capture declares research-only tools and its blocking codes', async () => {
  const text = await readText(CAPTURE_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-source-capture');
  assert.equal(fm.realizes_capability, basename(dirname(CAPTURE_SKILL_PATH)));
  assert.equal(fm.source, 'studio:skills/competitive-source-capture');
  assert.equal(fm.applies_to_method, 'competitive-evidence-discipline');
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.equal(fm.deliverable_template, CORPUS_TEMPLATE_PATH);
  assert.ok(await exists(join(repoRoot, fm.deliverable_template)), 'deliverable_template must resolve');
  const classes = fm.tool_capabilities.map((t) => t.class);
  assert.ok(classes.length > 0, 'at least one tool');
  assert.ok(classes.every((c) => c === 'research'), 'capture declares only class: research tools');
  for (const code of ['COMPETITOR_SET_MISSING', 'RESEARCH_CAPABILITY_UNAVAILABLE', 'SOURCE_CAPTURE_FAILED']) {
    assert.ok(text.includes(code), `blocking code ${code} missing`);
  }
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[3]` fails with `ENOENT`.

- [ ] **Step 3: Write the skill**

Create `studio/skills/competitive-source-capture/SKILL.md`:

````markdown
---
# SKILL frontmatter — `id` is the Skill (procedure); `realizes_capability`
# is the Capability and must equal this directory name (PO3 reads the
# directory name via studio/MANIFEST.yaml capability_families.skills.files).
id: competitive-source-capture
realizes_capability: competitive-source-capture
applies_to_method: competitive-evidence-discipline
version: "0.1.0-experimental"
purpose: >
  Capturar, para os concorrentes informados pelo operador, um corpus
  congelado de trechos de fontes públicas e de material fornecido pelo
  cliente, com proveniência por fonte. Não analisa, não descobre
  concorrentes, não contorna barreiras de acesso. Cliente-agnóstico e
  vertical-agnóstico.
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: competitive-corpus
deliverable_template: studio/templates/competitive-corpus.template.md
input_kind: competitor-set
source: "studio:skills/competitive-source-capture"
tool_capabilities:
  - tool_id: web-research
    class: research
    # Busca e leitura de páginas públicas, somente leitura. O tool_id
    # concreto é vinculado pelo Vertical consumidor. Sem ferramenta
    # vinculada e autenticada: RESEARCH_CAPABILITY_UNAVAILABLE.
# Concrete Vertical binding (state-machine ref, write location, output
# path, connector credentials) is OWNED by the consuming Vertical — see
# W6 bindings layer.
---

# Competitive Source Capture — framework operacional da Skill

Esta Skill realiza a Capability `competitive-source-capture`. Ela produz
o corpus que a Skill `competitive-brief` analisa depois do checkpoint
humano. A disciplina de evidência está em
`studio/methods/competitive-evidence-discipline.md`.

## 1. Inputs (do Work)

- **Conjunto de concorrentes** — obrigatório: 1..N itens `{name, domain}`.
- **Data de referência** (ISO8601) — obrigatória.
- **Escopo** — obrigatório: superfícies dentro do escopo (site, blog,
  rede social pública, vagas publicadas) e as explicitamente fora.
- **Pesquisa do cliente** — opcional: arquivos ou notas, registrados
  com `origin: client-supplied`.

## 2. Framework operacional

1. Verificar os inputs. Sem conjunto de concorrentes, parar com
   `COMPETITOR_SET_MISSING`. A Skill nunca escolhe concorrentes.
2. Resolver uma ferramenta `class: research` vinculada e autenticada.
   Sem ela, parar a captura ao vivo com `RESEARCH_CAPABILITY_UNAVAILABLE`.
   O operador pode então anexar capturas manuais no formato do corpus
   (`captured_by: manual`); o restante do fluxo não muda.
3. Para cada concorrente × superfície do escopo, capturar fontes. Cada
   fonte registra `source_id`, `competitor`, `url`, `captured_at`,
   `origin: public`, `access_note`, `captured_by` e um `excerpt` curto
   do trecho relevante — nunca a página inteira.
4. Uma fonte que falha (erro, paywall, login, bloqueio geográfico) vai
   para "Fontes não capturadas" com o motivo (`SOURCE_CAPTURE_FAILED`,
   por fonte, não bloqueante). Barreiras de acesso nunca são contornadas.
5. Registrar os itens da pesquisa do cliente com `origin: client-supplied`,
   `supplied_by`, `supplied_at` e o trecho.
6. Concorrentes notados de passagem e não listados pelo operador vão
   para "Concorrentes sugeridos, não incluídos". Nunca são capturados.
7. Escrever o corpus com `state: draft`. Ele é o insumo do checkpoint 1.

## 3. Códigos de bloqueio

| Código | Bloqueia | Ação do operador |
|---|---|---|
| `COMPETITOR_SET_MISSING` | captura inteira | informar os concorrentes |
| `RESEARCH_CAPABILITY_UNAVAILABLE` | captura ao vivo | autorizar uma ferramenta de pesquisa ou anexar capturas manuais |
| `SOURCE_CAPTURE_FAILED` | apenas a fonte | nenhuma; a falha fica registrada |

## 4. O que esta Skill não faz

- Não analisa nem interpreta: isso é da Skill `competitive-brief`.
- Não descobre concorrentes.
- Não contorna barreiras de acesso nem guarda páginas inteiras.
- Não aprova o próprio corpus.

## 5. Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
````

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `ℹ pass 3`, `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add studio/skills/competitive-source-capture/SKILL.md tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): add competitive-source-capture skill

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Analysis skill `competitive-analysis` (`competitive-brief`)

**Files:**
- Create: `studio/skills/competitive-analysis/SKILL.md`
- Modify: `tests/studio/competitive-analysis.test.js` (append)

**Interfaces:**
- Consumes: the method id and `BRIEF_TEMPLATE_PATH`.
- Produces: capability `competitive-analysis` and skill id `competitive-brief`.

- [ ] **Step 1: Append the failing test**

```js
test('[4] skill competitive-brief realizes competitive-analysis with no tools and gates on the approved corpus', async () => {
  const text = await readText(ANALYSIS_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'competitive-brief');
  assert.equal(fm.realizes_capability, basename(dirname(ANALYSIS_SKILL_PATH)));
  assert.equal(fm.source, 'studio:skills/competitive-analysis');
  assert.equal(fm.applies_to_method, 'competitive-evidence-discipline');
  assert.deepEqual(fm.applies_to_agents, ['competitive-researcher']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.equal(fm.input_kind, 'competitive-corpus');
  assert.equal(fm.deliverable_template, BRIEF_TEMPLATE_PATH);
  assert.equal(fm.tool_capabilities, undefined, 'analysis never declares tools');
  assert.ok(text.includes('CORPUS_NOT_APPROVED'), 'blocking code CORPUS_NOT_APPROVED missing');
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[4]` fails with `ENOENT`.

- [ ] **Step 3: Write the skill**

Create `studio/skills/competitive-analysis/SKILL.md`:

````markdown
---
# SKILL frontmatter — `id` is the Skill (procedure); `realizes_capability`
# is the Capability and must equal this directory name.
id: competitive-brief
realizes_capability: competitive-analysis
applies_to_method: competitive-evidence-discipline
version: "0.1.0-experimental"
purpose: >
  Produzir um brief competitivo — perfil por concorrente, posicionamento
  comparado e lacunas de conteúdo — exclusivamente a partir de um
  competitive-corpus aprovado. Observa e interpreta com nível de incerteza
  declarado; nunca navega, nunca descobre concorrentes, nunca recomenda.
  Cliente-agnóstico e vertical-agnóstico.
applies_to_agents: [competitive-researcher]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: competitive-brief
deliverable_template: studio/templates/competitive-brief.template.md
input_kind: competitive-corpus
source: "studio:skills/competitive-analysis"
# No tool_capabilities: this Skill never browses. The corpus is provided.
# Concrete Vertical binding is OWNED by the consuming Vertical — see W6
# bindings layer.
---

# Competitive Brief — framework operacional da Skill

Esta Skill realiza a Capability `competitive-analysis`. Ela lê apenas o
corpus produzido por `competitive-source-capture` e aprovado no
checkpoint 1, conforme `studio/methods/competitive-evidence-discipline.md`.

## 1. Framework operacional

1. Ler o corpus. Se ele não estiver `state: approved`, parar com
   `CORPUS_NOT_APPROVED`.
2. Ler o Method antes de qualquer afirmação interpretativa.
3. Por concorrente, escrever observações citando `source_id`, cada uma
   com um nível: `OBSERVED`, `SUGGESTS`, `INDICATES` ou
   `CANNOT_BE_DETERMINED_FROM_CORPUS`. Afirmações sustentadas apenas por
   itens `client-supplied` nunca passam de `INDICATES`.
4. Escrever o posicionamento comparado (proposta de valor,
   diferenciação, narrativa). Um mapa de posicionamento só usa eixos
   derivados do corpus, e cada posição cita fontes.
5. Escrever as lacunas de conteúdo: matriz tema × concorrente e matriz
   formato × concorrente, cada célula não vazia com `source_id`. Numerar
   as lacunas (`gap-1`, `gap-2`, …). Uma lacuna é uma observação
   ("nenhum concorrente do corpus publica X"), nunca uma prescrição.
6. Registrar em Tensões toda contradição entre `client-supplied` e
   `public`, sem escolher lado.
7. Listar as Incertezas (`CANNOT_BE_DETERMINED_FROM_CORPUS` e o efeito
   das fontes não capturadas) e as Próximas perguntas.
8. Escrever o brief com `state: draft`, com `corpus_ref` apontando para
   o corpus aprovado. Ele é o insumo do checkpoint 2.

## 2. Códigos de bloqueio

| Código | Bloqueia | Ação do operador |
|---|---|---|
| `CORPUS_NOT_APPROVED` | a análise inteira | aprovar o corpus no checkpoint 1 |

## 3. O que esta Skill não faz

- Não navega nem busca fontes; o corpus é fornecido.
- Não descobre concorrentes nem analisa concorrentes fora do corpus.
- Não recomenda, não pontua e não ranqueia concorrentes.
- Não trata a marca do próprio cliente como sujeito do brief.
- Não aprova o próprio brief.

## 4. Consumidores

O brief aprovado pode ser lido, de forma opcional e não bloqueante, por
`brand-strategy-formulation` (posicionamento) e por
`content-strategy-formulation` (seção 5, lacunas de conteúdo).

## 5. Quality gates

- `evidence-before-assertion`
- `context-grounded`
- `human-checkpoint-always`
````

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `ℹ pass 4`, `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add studio/skills/competitive-analysis/SKILL.md tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): add competitive-analysis skill (competitive-brief)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Agent `competitive-researcher`

**Files:**
- Create: `studio/agents/competitive-researcher.agent.yaml`
- Modify: `tests/studio/competitive-analysis.test.js` (append)

**Interfaces:**
- Consumes: the capability ids `competitive-source-capture` and `competitive-analysis` from Tasks 3–4.
- Produces: agent id `competitive-researcher`, used in the standards' `enforced_by` in Task 7.

- [ ] **Step 1: Append the failing test**

```js
test('[5] agent competitive-researcher invokes both capabilities under the universal standards', async () => {
  const { agent } = yaml.load(await readText(AGENT_PATH));
  assert.equal(agent.id, 'competitive-researcher');
  assert.deepEqual(agent.invokes_skills, ['competitive-source-capture', 'competitive-analysis']);
  for (const standard of UNIVERSAL_STANDARDS) {
    assert.ok(agent.satisfies_standards.includes(standard), `agent must satisfy ${standard}`);
  }
  assert.deepEqual(agent.context_capabilities.can_read, ['brand', 'strategy', 'project-period']);
  assert.deepEqual(agent.context_capabilities.can_write, ['project-period']);
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[5]` fails with `ENOENT`.

- [ ] **Step 3: Write the agent**

Create `studio/agents/competitive-researcher.agent.yaml`:

```yaml
agent:
  id: competitive-researcher
  version: "0.1.0-experimental"
  name: "Pesquisador de Mercado"
  title: "Competitive Researcher"
  icon: "🔭"
  responsibility: >
    Capturar fontes sobre os concorrentes informados pelo operador e
    produzir um brief competitivo apenas a partir do corpus aprovado.
    Observa e interpreta com nível de incerteza declarado; nunca
    descobre concorrentes por conta própria, nunca recomenda e nunca
    aprova sozinho — produz o insumo para o checkpoint humano.
  invokes_skills: [competitive-source-capture, competitive-analysis]
  satisfies_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
  context_capabilities:
    can_read: [brand, strategy, project-period]
    can_write: [project-period]
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `ℹ pass 5`, `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add studio/agents/competitive-researcher.agent.yaml tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): add competitive-researcher agent

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: QA criteria

**Files:**
- Create: `studio/qa/competitive-brief-qa-criteria.md`
- Modify: `tests/studio/competitive-analysis.test.js` (append)

- [ ] **Step 1: Append the failing test**

```js
const QA_CHECK_IDS = [
  'required-sections-present',
  'frontmatter-valid',
  'corpus-ref-approved',
  'source-ids-resolve',
  'uncertainty-tag-present',
  'client-supplied-ceiling',
  'tensions-declared',
  'uncaptured-sources-declared',
  'no-recommendations',
];

test('[6] QA criteria declare the closed check surface for competitive-brief', async () => {
  const text = await readText(QA_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.scope, 'qa');
  assert.equal(fm.applies_to_deliverable_type, 'competitive-brief');
  assert.equal(fm.applies_to_skill, 'competitive-brief');
  for (const id of QA_CHECK_IDS) {
    assert.match(text, new RegExp('^\\|\\s*`' + id + '`', 'm'), `QA check "${id}" missing from the summary table`);
  }
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[6]` fails with `ENOENT`.

- [ ] **Step 3: Write the QA criteria**

Create `studio/qa/competitive-brief-qa-criteria.md`:

````markdown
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
````

- [ ] **Step 4: Run the test and confirm it passes**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `ℹ pass 6`, `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add studio/qa/competitive-brief-qa-criteria.md tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): add competitive-brief QA criteria

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Standards bumps (and unpin the performance test)

**Files:**
- Modify: `studio/standards/evidence-before-assertion.md` (frontmatter + semantic table)
- Modify: `studio/standards/context-grounded.md` (frontmatter)
- Modify: `studio/standards/human-checkpoint-always.md` (frontmatter)
- Modify: `tests/studio/performance-analysis.test.js` (test `[8]`)
- Modify: `tests/studio/competitive-analysis.test.js` (append)

- [ ] **Step 1: Append the failing test**

```js
test('[7] universal standards enforce competitive-researcher; evidence standard gates competitor claims', async () => {
  const expectedVersions = {
    'evidence-before-assertion': '0.4.0-experimental',
    'context-grounded': '0.3.0-experimental',
    'human-checkpoint-always': '0.3.0-experimental',
  };
  for (const [id, version] of Object.entries(expectedVersions)) {
    const fm = frontmatter(await readText(`studio/standards/${id}.md`));
    assert.equal(fm.version, version, `${id} version`);
    assert.ok(fm.enforced_by.includes('competitive-researcher'), `${id} enforced_by must list competitive-researcher`);
    assert.equal(fm.changelog[0].version, version, `${id} newest changelog entry must be ${version}`);
  }
  const evidence = await readText('studio/standards/evidence-before-assertion.md');
  assert.match(
    evidence,
    /^\|[^\n]*concorrente[^\n]*competitive-corpus[^\n]*INDICATES[^\n]*\|$/m,
    'semantic table must gate competitor claims on an approved competitive-corpus',
  );
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[7]` fails with `evidence-before-assertion version` (actual `0.3.0-experimental`).

- [ ] **Step 3: Bump `evidence-before-assertion`**

In `studio/standards/evidence-before-assertion.md`, make three changes:
- Replace `version: "0.3.0-experimental"` with `version: "0.4.0-experimental"`.
- Replace the `enforced_by` line with:

```yaml
enforced_by: [content-strategist, creative-director, multichannel-producer, quality-reviewer, performance-analyst, competitive-researcher]
```

- Insert this as the first item under `changelog:`:

```yaml
  - version: "0.4.0-experimental"
    date: "2026-09-23"
    change: >
      Adiciona `competitive-researcher` a `enforced_by` (novo agente Studio
      dono das capabilities `competitive-source-capture` e
      `competitive-analysis`) e uma linha à tabela semântica: afirmação
      sobre concorrente só é evidência com `source_id` de um
      `competitive-corpus` aprovado, conforme
      `studio/methods/competitive-evidence-discipline.md`.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
```

Append this row directly after the "número de performance de plataforma" row of the semantic table:

```markdown
| afirmação sobre concorrente (posicionamento, oferta, conteúdo, preço) | observação real do concorrente | `source_id` de um `competitive-corpus` aprovado, com nível de incerteza; origem `client-supplied` isolada nunca acima de `INDICATES`, conforme `studio/methods/competitive-evidence-discipline.md` |
```

- [ ] **Step 4: Bump `context-grounded` and `human-checkpoint-always`**

In each file, make three changes:
- Replace `version: "0.2.0-experimental"` with `version: "0.3.0-experimental"`.
- Append `, competitive-researcher` inside the `enforced_by` list, so it ends `performance-analyst, competitive-researcher]`.
- Insert this as the first item under `changelog:`:

```yaml
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      Adiciona `competitive-researcher` a `enforced_by` (novo agente Studio
      dono das capabilities `competitive-source-capture` e
      `competitive-analysis`). Nenhuma regra ou critério de checagem muda.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
```

- [ ] **Step 5: Unpin performance test `[8]`**

In `tests/studio/performance-analysis.test.js`, replace the `expectedVersions` loop in test `[8]` with:

```js
  const performanceVersions = {
    'evidence-before-assertion': '0.3.0-experimental',
    'context-grounded': '0.2.0-experimental',
    'human-checkpoint-always': '0.2.0-experimental',
  };
  for (const [id, version] of Object.entries(performanceVersions)) {
    const fm = frontmatter(await readText(`studio/standards/${id}.md`));
    assert.ok(fm.enforced_by.includes('performance-analyst'), `${id} enforced_by must list performance-analyst`);
    assert.ok(
      Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === version),
      `${id} changelog must record ${version}`,
    );
  }
```

The `pulled_at` semantic-row assertion below it stays unchanged.

- [ ] **Step 6: Run both test files and confirm they pass**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js tests/studio/performance-analysis.test.js`
Expected: `ℹ fail 0` (7 + 10 tests).

- [ ] **Step 7: Commit**

```bash
git add studio/standards/evidence-before-assertion.md studio/standards/context-grounded.md studio/standards/human-checkpoint-always.md tests/studio/performance-analysis.test.js tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): enforce universal standards on competitive-researcher

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: MANIFEST registration and the PO3 registry

**Files:**
- Modify: `studio/MANIFEST.yaml`
- Modify: `tests/studio/competitive-analysis.test.js` (append)

- [ ] **Step 1: Append the failing tests**

```js
const EXPECTED_MANIFEST_ENTRIES = {
  agents: ['competitive-researcher.agent.yaml'],
  skills: ['competitive-source-capture/SKILL.md', 'competitive-analysis/SKILL.md'],
  methods: ['competitive-evidence-discipline.md'],
  templates: ['competitive-corpus.template.md', 'competitive-brief.template.md'],
  qa: ['competitive-brief-qa-criteria.md'],
};

test('[8] studio MANIFEST registers the competitive files, and they exist', async () => {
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

test('[9] PO3 capability registry exposes both competitive capabilities as Studio capabilities', async () => {
  const registry = await buildCapabilityRegistry({ instanceRoot: repoRoot });
  assert.equal(registry.ok, true, 'capability registry must build');
  for (const id of ['competitive-source-capture', 'competitive-analysis']) {
    const entry = getCapabilityEntry(registry, id);
    assert.ok(entry, `${id} must be a registered capability`);
    assert.equal(entry.declaredByStudio, true);
  }
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[8]` fails with `agents.files must list competitive-researcher.agent.yaml`, and `[9]` fails with `competitive-source-capture must be a registered capability`.

- [ ] **Step 3: Register the files**

In `studio/MANIFEST.yaml`, append each entry at the end of its family's `files:` list, with the same indentation as the neighbouring entries:
- `agents.files`: `- competitive-researcher.agent.yaml`
- `skills.files`: `- competitive-source-capture/SKILL.md` and `- competitive-analysis/SKILL.md`
- `methods.files`: `- competitive-evidence-discipline.md`
- `templates.files`: `- competitive-corpus.template.md` and `- competitive-brief.template.md`
- `qa.files`: `- competitive-brief-qa-criteria.md`

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js tests/studio/architecture.test.js tests/studio/performance-analysis.test.js`
Expected: `ℹ fail 0`.

- [ ] **Step 5: Commit**

```bash
git add studio/MANIFEST.yaml tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): register competitive capabilities in manifest

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Consumer — `brand-strategy-formulation` 0.2.0

**Files:**
- Modify: `studio/skills/brand-strategy-formulation/SKILL.md` (frontmatter, §2 Inputs, §3 step 2, §7)
- Modify: `tests/studio/competitive-analysis.test.js` (append)

- [ ] **Step 1: Append the failing test**

```js
test('[10a] brand-strategy-formulation optionally consumes only an approved competitive-brief', async () => {
  const text = await readText('studio/skills/brand-strategy-formulation/SKILL.md');
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.2.0-experimental');
  assert.equal(fm.changelog[0].version, '0.2.0-experimental');
  assert.match(text, /competitive-brief[^\n]*`state: approved`/, 'must require an approved brief');
  assert.ok(text.includes('brief:{reference_date}#{section}'), 'brief citation format missing');
  assert.match(text, /apenas por item `INDICATES`/, 'INDICATES-only differentiation guard missing');
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[10a]` fails with `version` (actual `0.1.0-experimental`).

- [ ] **Step 3: Edit the frontmatter**

Replace `version: "0.1.0-experimental"` with `version: "0.2.0-experimental"`. Then insert a new `changelog:` block directly after the `source: "studio:skills/brand-strategy-formulation"` line:

```yaml
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Passa a ler, de forma opcional e não bloqueante, o competitive-brief
      aprovado mais recente como evidência de posicionamento e
      diferenciação, preservando seus níveis de incerteza. Define o
      formato de citação `brief:{reference_date}#{section}` e exige
      Contexto aprovado junto de qualquer diferenciação sustentada apenas
      por item `INDICATES` do brief.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
```

- [ ] **Step 4: Edit §2 Inputs**

Insert this bullet directly after the "brand-audit-report aprovado" bullet:

```markdown
- **competitive-brief aprovado** — **opcional**: o `competitive-brief` mais recente com `state: approved`.
  Produzido pelo skill `competitive-brief`. Lido como
  evidência de posicionamento e diferenciação relativos aos concorrentes.
  Briefs em `draft` são ignorados; sua ausência nunca bloqueia esta
  formulação.
```

- [ ] **Step 5: Edit §3 step 2**

Replace step 2 with:

```markdown
2. **Ler o brand-audit-report aprovado e o competitive-brief aprovado,
   se existirem.** Tratá-los como evidência de apoio (upstream,
   opcional), preservando suas categorias de observação/interpretação e
   o nível de incerteza atribuído — este skill não reclassifica uma
   interpretação como fato nem sobe o nível de um item do brief. Um item
   do brief é citado como `brief:{reference_date}#{section}`.
   Uma diferenciação sustentada apenas por item `INDICATES` do brief precisa citar
   também um documento de Contexto aprovado.
```

- [ ] **Step 6: Edit §7 Composition**

Append this paragraph at the end of §7:

```markdown
It is also **downstream** of `competitive-analysis`: an approved
`competitive-brief` MAY be read as optional evidence for differentiation
and positioning, never as a requirement.
```

- [ ] **Step 7: Run the tests and confirm they pass**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js tests/studio/architecture.test.js`
Expected: `ℹ fail 0`.

- [ ] **Step 8: Commit**

```bash
git add studio/skills/brand-strategy-formulation/SKILL.md tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): brand-strategy-formulation reads approved competitive-brief

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Consumer — `content-strategy-formulation` 0.3.0 + `content-strategist` read scope

**Files:**
- Modify: `studio/skills/content-strategy-formulation/SKILL.md` (frontmatter, steps 2–4, `themes.md` template line)
- Modify: `studio/agents/content-strategist.agent.yaml` (`can_read`)
- Modify: `tests/studio/performance-analysis.test.js` (test `[6]`)
- Modify: `tests/studio/competitive-analysis.test.js` (append)

- [ ] **Step 1: Append the failing test**

```js
test('[10b] content-strategy-formulation reads approved brief gaps; content-strategist reads project-period', async () => {
  const text = await readText('studio/skills/content-strategy-formulation/SKILL.md');
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].version, '0.3.0-experimental');
  assert.match(text, /competitive-brief[^\n]*`state: approved`/, 'step 2 must require an approved brief');
  assert.ok(text.includes('brief:{reference_date}#gap-{n}'), 'gap citation format missing');
  assert.ok(text.includes('Lacunas competitivas nunca criam nem removem pilares'), 'gap pillar guard missing');
  const { agent } = yaml.load(await readText('studio/agents/content-strategist.agent.yaml'));
  assert.ok(agent.context_capabilities.can_read.includes('project-period'), 'content-strategist must read project-period');
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js`
Expected: `[10b]` fails with `version` (actual `0.2.0-experimental`).

- [ ] **Step 3: Edit the frontmatter**

Replace `version: "0.2.0-experimental"` with `version: "0.3.0-experimental"`. Then insert this as the first item under `changelog:`:

```yaml
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      O passo 2 passa a ler a seção 5 (Lacunas de conteúdo) do
      competitive-brief aprovado mais recente (não bloqueante; briefs em
      rascunho são ignorados; ausência declarada em "Suposições e lacunas
      assumidas"). O passo 3 explicita que lacunas competitivas nunca
      criam nem removem pilares. O passo 4 aceita uma lacuna como
      evidência citável no formato `brief:{reference_date}#gap-{n}`.
    issue: "competitive-brief design spec (docs/superpowers/specs/2026-09-23-competitive-brief-design.md)"
```

- [ ] **Step 4: Edit steps 2, 3 and 4**

At the end of step 2, after `lacunas assumidas".`, append these lines, keeping the three-space indentation:

```markdown
   Ler também a seção 5 (Lacunas de conteúdo) do `competitive-brief` mais recente com `state: approved`,
   se existir; briefs em `draft` são ignorados e a ausência é declarada em "Suposições e lacunas
   assumidas".
```

At the end of step 3, after `o content-strategist não age sobre ele.`, append:

```markdown
   Lacunas competitivas nunca criam nem removem pilares: uma lacuna só pode orientar a
   escolha de tema dentro de um pilar já aprovado.
```

At the end of step 4, after `precisa vir acompanhado de um documento de contexto aprovado.`, append:

```markdown
   Uma lacuna do brief aprovado pode ser citada como evidência no formato
   `brief:{reference_date}#gap-{n}`, preservando o nível de incerteza atribuído no brief.
```

In the `themes.md` markdown example, replace the evidence line with:

```markdown
- Evidência/racional: <fonte citável: documento de contexto, insight:{period}#{pillar_id} ou brief:{reference_date}#gap-{n}>
```

- [ ] **Step 5: Edit the content-strategist read scope**

In `studio/agents/content-strategist.agent.yaml`, replace the `can_read` line with:

```yaml
    can_read: [brand, strategy, design-system, analytics, channel-history, project-period]
```

- [ ] **Step 6: Unpin performance test `[6]`**

In `tests/studio/performance-analysis.test.js`, test `[6]`, delete the line `assert.equal(fm.version, '0.2.0-experimental');`. Keep the changelog assertion and all text assertions below it.

- [ ] **Step 7: Run the tests and confirm they pass**

Run: `node --test --test-concurrency=1 tests/studio/competitive-analysis.test.js tests/studio/performance-analysis.test.js tests/studio/architecture.test.js`
Expected: `ℹ fail 0`.

- [ ] **Step 8: Commit**

```bash
git add studio/skills/content-strategy-formulation/SKILL.md studio/agents/content-strategist.agent.yaml tests/studio/performance-analysis.test.js tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): content-strategy-formulation reads approved competitive gaps

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Full verification

- [ ] **Step 1: Run the boundary guard for the `adapters/` literal**

Run: `git grep -n "adapters/" -- 'studio/*.md' 'studio/**/*.md'`
Expected: no output.

- [ ] **Step 2: Run the full suite**

Run: `npm test 2>&1 | grep -E "^ℹ (tests|pass|fail)"`
Expected: `ℹ fail 0`. The pass count is the `main` baseline plus the 11 new tests in `competitive-analysis.test.js`. If the uncommitted `studio-intelligence` edits from the other process cause a failure, verify it also fails on `main` via `git stash` of **only** your files — never stash or modify theirs. Then report the failure instead of fixing it.

- [ ] **Step 3: Hand off to finishing-a-development-branch**

Announce, then follow `superpowers:finishing-a-development-branch` (merge locally / PR / keep).
