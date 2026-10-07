# Stone-vs-Opinion intake + Two-Views Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make strategic Skills classify client inputs as stone / opinion / diretriz, keep an unbiased v1 beside a client-validated v2, and record every divergence in a human-decided matrix.

**Architecture:** Methodology only (no code under `src/`). A new Studio Method (`client-input-discipline`) holds the rule, a new template (`client-input-register`) holds the shape, and the two existing strategic Skills plus the `strategic-brand-development` Method are updated to use them. Enforcement is by contract tests.

**Tech Stack:** Markdown + YAML frontmatter; tests with `node:test`, `node:assert/strict`, `js-yaml` (ESM, node ≥20).

**Spec:** `docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md`

## Global Constraints

- Worktree `.worktrees/stone-opinion`, branch `feat/stone-opinion-two-views`. Never edit the main checkout.
- Commit with explicit paths only; never `git add -A` / `git add .`. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No code under `src/` and no CLI in this plan.
- Studio file bodies (Method, template, Skill changes) are in Portuguese.
- Templates contain `state: draft` and never the string `state: approved`.
- Banned tokens in new Studio files: `adapters/`, `clients/`, `/.claude/`, `write_location`, `output_artifact`, `contract_ref`, `state_machine_ref`.
- Skill `source` is `"studio:skills/<id>"`.
- Version bumps get a changelog entry, newest first, with `issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"`.
- Versions: new Method and template `0.1.0-experimental`; `brand-strategy-formulation` → `0.3.0-experimental`; `content-strategy-formulation` → `0.4.0-experimental`; `strategic-brand-development` → `0.2.0-experimental`.
- Contract-test regexes match single-line phrases.
- Test command: `npm test` (= `node --test --test-concurrency=1`); summary lines are prefixed `ℹ`. Success = only the 7 known baseline failures (A1 repo is on main; calibration preflight ×2; captureState returns valid structure; complete analyzed evidence…; disagreement candidates…; git status is captured correctly).

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `studio/methods/client-input-discipline.md` | Create | Normative rule: three classes, classification, Two-Views, limits |
| `studio/templates/client-input-register.template.md` | Create | Register shape: inputs, research questions, Two-Views matrix + matrix rules |
| `studio/MANIFEST.yaml` | Modify | Register the new Method and template |
| `studio/skills/brand-strategy-formulation/SKILL.md` | Modify | Step 0 intake, v1, validation mode (0.3.0) |
| `studio/methods/strategic-brand-development.md` | Modify | Evidence row = stone; directive/opinion note (0.2.0) |
| `studio/skills/content-strategy-formulation/SKILL.md` | Modify | Period briefing intake, `in-NN` stone-only, v1, validation mode (0.4.0) |
| `tests/studio/client-input-discipline.test.js` | Create | Contract tests [1]–[14] |
| `tests/studio/competitive-analysis.test.js` | Modify | [10a]/[10b] stop pinning the exact current version |
| `docs/superpowers/backlog.md` | Modify | Item 2 status line |

---

### Task 1: Method, register template and manifest

**Files:**
- Create: `studio/methods/client-input-discipline.md`
- Create: `studio/templates/client-input-register.template.md`
- Modify: `studio/MANIFEST.yaml` (methods `files:` list ends with `- claim-verification-discipline.md`; templates `files:` list ends with `- benchmark-register.template.md`)
- Test: `tests/studio/client-input-discipline.test.js` (create)

**Interfaces:**
- Produces: Method id `client-input-discipline`; template id `client-input-register`; class names `stone` / `opinion` / `diretriz`; destinations `evidencia` / `suposicao` / `pergunta-pesquisa` / `restricao`; actions `manter-v1` / `adotar-v2` / `pesquisar` / `refazer-secao`; input ids `in-NN`; frontmatter fields `view: v1 | v2` and `validacao_cliente: pendente | realizada | nao-realizada`. Tasks 2 and 3 reference these names verbatim.
- Produces: test helpers `readText(rel)`, `frontmatter(text)`, constants `METHOD_PATH`, `TEMPLATE_PATH`, `BRAND_SKILL_PATH`, `CONTENT_SKILL_PATH`, `BRAND_METHOD_PATH`, `ISSUE` in the new test file; Tasks 2 and 3 append tests to this file using them.

- [ ] **Step 1: Write the failing tests**

Create `tests/studio/client-input-discipline.test.js`:

```js
// client-input-discipline — Stone-vs-Opinion intake + Two-Views contract test.
// Spec: docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const METHOD_PATH = 'studio/methods/client-input-discipline.md';
const TEMPLATE_PATH = 'studio/templates/client-input-register.template.md';
const BRAND_SKILL_PATH = 'studio/skills/brand-strategy-formulation/SKILL.md';
const CONTENT_SKILL_PATH = 'studio/skills/content-strategy-formulation/SKILL.md';
const BRAND_METHOD_PATH = 'studio/methods/strategic-brand-development.md';
const ISSUE = 'stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)';
const BANNED = ['adapters/', 'clients/', '/.claude/', 'write_location', 'output_artifact', 'contract_ref', 'state_machine_ref'];

async function exists(rel) {
  try {
    await access(join(repoRoot, rel));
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

test('[1] Method frontmatter', async () => {
  const fm = frontmatter(await readText(METHOD_PATH));
  assert.equal(fm.id, 'client-input-discipline');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['brand-strategy-formulation', 'content-strategy-formulation']);
  assert.deepEqual(fm.applies_to_agents, ['brand-strategist', 'content-strategist']);
});

test('[2] Method defines the three classes and their destinations', async () => {
  const text = await readText(METHOD_PATH);
  assert.match(text, /^\| `stone` \|.*\| \*\*Evidência\*\*/m, 'stone row → Evidência');
  assert.match(text, /^\| `opinion` \|.*\| Nunca é evidência; vira \*\*Suposição\*\* ou \*\*pergunta de pesquisa\*\*/m, 'opinion row');
  assert.match(text, /^\| `diretriz` \|.*\| \*\*Restrição obrigatória\*\*/m, 'diretriz row');
});

test('[3] Method classification rules', async () => {
  const text = await readText(METHOD_PATH);
  assert.match(text, /Uma afirmação sobre o mundo sem fonte checável é `opinion` por padrão/);
  assert.match(text, /nunca é promovida a `stone` sem fonte/);
  assert.match(text, /Uma `stone` com fonte inacessível ou desatualizada é rebaixada a `opinion`/);
  assert.match(text, /Uma frase que mistura fato e crença é dividida em itens separados/);
  assert.match(text, /O operador pode corrigir qualquer classificação no checkpoint/);
});

test('[4] Method Two-Views: v1 always, v2 and matrix only with validation', async () => {
  const text = await readText(METHOD_PATH);
  assert.match(text, /A \*\*v1\*\* sempre existe/);
  assert.match(text, /A \*\*v2\*\* e a matriz só existem quando há validação com o cliente/);
  assert.ok(text.includes('`validacao_cliente: nao-realizada`'), 'no-validation declaration missing');
});

test('[5] Method lists what it never does', async () => {
  const text = await readText(METHOD_PATH);
  for (const phrase of [
    'Nunca registra uma decisão humana',
    'Nunca descarta uma opinion em silêncio',
    'Nunca verifica na web a fonte de uma stone',
    'Nunca questiona uma diretriz',
  ]) {
    assert.ok(text.includes(phrase), `missing never-does: ${phrase}`);
  }
});

test('[6] Template frontmatter and draft state', async () => {
  const text = await readText(TEMPLATE_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'client-input-register');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.ok(text.includes('state: draft'));
  assert.ok(!text.includes('state: approved'), 'template must never ship state: approved');
  assert.ok(text.includes('approved_by: null'));
  assert.ok(text.includes('approved_at: null'));
  assert.ok(text.includes('source: "studio:skills/'));
  assert.ok(text.includes('validacao_cliente: pendente'));
});

test('[7] Template has three sections and every field', async () => {
  const text = await readText(TEMPLATE_PATH);
  assert.match(text, /^## 1\. Inputs classificados$/m);
  assert.match(text, /^## 2\. Perguntas de pesquisa$/m);
  assert.match(text, /^## 3\. Matriz Two-Views$/m);
  for (const field of [
    'id', 'afirmacao', 'classe', 'fonte', 'destino', 'motivo_rebaixamento', 'corrigido_por',
    'secao', 'v1', 'v2', 'inputs_origem', 'acao_sugerida', 'justificativa',
    'decisao_humana', 'decidido_por', 'decidido_em',
  ]) {
    assert.ok(text.includes('`' + field + '`'), `missing field ${field}`);
  }
});

test('[8] Template lists every suggested action', async () => {
  const text = await readText(TEMPLATE_PATH);
  for (const action of ['manter-v1', 'adotar-v2', 'pesquisar', 'refazer-secao']) {
    assert.ok(text.includes('`' + action + '`'), `missing action ${action}`);
  }
});

test('[9] Template states matrix rules 1–4', async () => {
  const text = await readText(TEMPLATE_PATH);
  assert.match(text, /causada \*\*somente por opinions\*\* nunca é sugerida como `adotar-v2`/);
  assert.match(text, /registrada como \*\*Suposição aceita\*\*, nunca como evidência/);
  assert.match(text, /causada por uma \*\*stone nova\*\* ou por uma \*\*diretriz\*\* pode ser sugerida como `adotar-v2`/);
  assert.match(text, /nenhuma proposta é promovida a `approved`/);
  assert.match(text, /a matriz nunca é omitida depois que a v2 existe/);
});

test('[10] New Studio files carry no banned tokens', async () => {
  for (const rel of [METHOD_PATH, TEMPLATE_PATH]) {
    const text = await readText(rel);
    for (const token of BANNED) {
      assert.ok(!text.includes(token), `${rel} contains banned token ${token}`);
    }
  }
});

test('[14] MANIFEST registers the Method and the template', async () => {
  const text = await readText('studio/MANIFEST.yaml');
  assert.match(text, /^ {8}- client-input-discipline\.md$/m);
  assert.match(text, /^ {8}- client-input-register\.template\.md$/m);
  assert.ok(await exists(METHOD_PATH));
  assert.ok(await exists(TEMPLATE_PATH));
});
```

Note: `ISSUE`, `BRAND_SKILL_PATH`, `CONTENT_SKILL_PATH`, `BRAND_METHOD_PATH` are used by tests appended in Tasks 2 and 3; unused constants are fine meanwhile.

- [ ] **Step 2: Run to verify the tests fail**

Run: `node --test tests/studio/client-input-discipline.test.js 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: `ℹ fail 11` (files missing).

- [ ] **Step 3: Create the Method**

Create `studio/methods/client-input-discipline.md` with exactly:

````markdown
---
id: client-input-discipline
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [brand-strategy-formulation, content-strategy-formulation]
applies_to_agents: [brand-strategist, content-strategist]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
# A Studio Method is the discipline that justifies a Skill's steps. This
# one separates what the client knows from what the client believes, and
# keeps the unbiased first reading (v1) beside the client-validated one
# (v2). The register shape lives in
# `studio/templates/client-input-register.template.md`.
---

# Disciplina de input do cliente (Stone vs Opinion + Two-Views)

## 1. Propósito

Separar o que o cliente **sabe** do que o cliente **acredita**, para que
uma crença nunca entre como evidência numa proposta estratégica. Quando o
cliente valida uma proposta, preservar a leitura sem viés (v1) ao lado da
versão validada (v2) e tornar cada divergência uma decisão humana
explícita.

## 2. Três classes de input do cliente

| Classe | Definição | Destino |
|---|---|---|
| `stone` | Afirmação sobre o mundo (mercado, público, produto, resultados) com fonte checável: documento, dado com origem ou fato público | **Evidência**, citando a fonte |
| `opinion` | Afirmação sobre o mundo sem fonte checável ("nosso público é premium", "o concorrente X está perdendo força") | Nunca é evidência; vira **Suposição** ou **pergunta de pesquisa** |
| `diretriz` | Decisão ou restrição que o cliente já tomou (orçamento, escopo, segmentos excluídos, prazos obrigatórios) | **Restrição obrigatória** da proposta; não é evidência e não é questionada |

Os destinos no registro são `evidencia` (stone), `suposicao` ou
`pergunta-pesquisa` (opinion) e `restricao` (diretriz).

## 3. Regras de classificação

- Uma afirmação sobre o mundo sem fonte checável é `opinion` por padrão; ela nunca é promovida a `stone` sem fonte.
- Uma `stone` com fonte inacessível ou desatualizada é rebaixada a `opinion`, com o motivo registrado em `motivo_rebaixamento`.
- Uma frase que mistura fato e crença é dividida em itens separados, cada um com sua classe.
- Uma `opinion` de que a proposta precisa vira **Suposição**, citando seu `in-NN`. Uma `opinion` testável vira **pergunta de pesquisa**, com a fonte que a resolveria.
- O agente classifica. O operador pode corrigir qualquer classificação no checkpoint; a correção é registrada em `corrigido_por`.

## 4. Two-Views

- A **v1** sempre existe: é formulada somente com stones, diretrizes e evidência aprovada ou pública, antes de considerar qualquer opinion. A proposta leva `view: v1` no frontmatter.
- A **v2** e a matriz só existem quando há validação com o cliente. O feedback da validação é classificado como novos `in-NN`, a proposta validada leva `view: v2` e cada divergência entre v1 e v2 entra na seção 3 do registro (Matriz Two-Views).
- Sem validação, o registro declara `validacao_cliente: nao-realizada` e a v1 vai sozinha para o checkpoint.
- As regras da matriz (o que o agente pode sugerir e quando uma proposta pode ser promovida) estão no template `client-input-register`.

## 5. O que o método nunca faz

- Nunca registra uma decisão humana: a matriz só sugere ações; `decisao_humana`, `decidido_por` e `decidido_em` ficam nulos até o checkpoint.
- Nunca descarta uma opinion em silêncio: toda opinion aparece no registro.
- Nunca verifica na web a fonte de uma stone: isso é trabalho do `claim-verification`, pelo ledger da proposta.
- Nunca questiona uma diretriz: ela restringe a proposta; se a proposta não cabe na diretriz, isso vira uma decisão não resolvida.
````

- [ ] **Step 4: Create the template**

Create `studio/templates/client-input-register.template.md` with exactly:

````markdown
---
id: client-input-register
version: "0.1.0-experimental"
artifact_family: strategy-intake
deliverable_type: client-input-register
output_skill: brand-strategy-formulation   # also written by content-strategy-formulation
# Skeleton of the client input register: every client statement
# classified as stone / opinion / diretriz, the research questions it
# raised and, after client validation, the Two-Views matrix. Normative
# rules: `studio/methods/client-input-discipline.md`. Storage location is
# owned by the consuming Vertical.
---

# Client Input Register — template

Este é um template. A forma abaixo é obrigatória em todo registro; o
conteúdo segue o Method `studio/methods/client-input-discipline.md`.
O registro nasce em `draft` e só é promovido por decisão humana no
checkpoint da proposta.

## Frontmatter do registro

```yaml
id: client-input-register
state: draft
subject: "<marca ou projeto>"
applies_to: brand-strategy-formulation   # ou content-strategy-formulation
validacao_cliente: pendente              # pendente | realizada | nao-realizada
proposal_v1: "<referência da proposta v1>"
proposal_v2: null
approved_at: null
approved_by: null
source: "studio:skills/<skill que gerou>"
```

## 1. Inputs classificados

<Uma linha por afirmação do cliente.>

| Campo | Valores |
|---|---|
| `id` | `in-01`, `in-02`… |
| `afirmacao` | texto do cliente, resumido fielmente |
| `classe` | `stone` \| `opinion` \| `diretriz` |
| `fonte` | obrigatória para `stone`; vazia nas demais |
| `destino` | `evidencia` \| `suposicao` \| `pergunta-pesquisa` \| `restricao` |
| `motivo_rebaixamento` | preenchido quando uma `stone` virou `opinion` |
| `corrigido_por` | operador que corrigiu a classificação, se houve |

## 2. Perguntas de pesquisa

<Uma linha por opinion testável: a pergunta, o `in-NN` de origem e a
fonte que a resolveria.>

## 3. Matriz Two-Views

<Preenchida somente depois da v2. Uma linha por divergência entre v1 e v2.>

| Campo | Valores |
|---|---|
| `id` | `div-01`, `div-02`… |
| `secao` | seção da proposta (posicionamento, público, proposta de valor, tema…) |
| `v1` | o que a v1 diz, resumido |
| `v2` | o que a v2 diz, resumido |
| `inputs_origem` | ids `in-NN` que causaram a divergência |
| `acao_sugerida` | `manter-v1` \| `adotar-v2` \| `pesquisar` \| `refazer-secao` |
| `justificativa` | por que o agente sugere essa ação |
| `decisao_humana` | `null` até o checkpoint |
| `decidido_por` | `null` até o checkpoint |
| `decidido_em` | `null` até o checkpoint |

### Regras da matriz

1. Uma divergência causada **somente por opinions** nunca é sugerida como `adotar-v2`: o agente sugere `pesquisar` ou `manter-v1`. Se o humano adotar a v2 mesmo assim, a opinion é registrada como **Suposição aceita**, nunca como evidência.
2. Uma divergência causada por uma **stone nova** ou por uma **diretriz** pode ser sugerida como `adotar-v2`.
3. Enquanto houver linha com `decisao_humana` nula, ou decidida como `pesquisar` ou `refazer-secao`, nenhuma proposta é promovida a `approved`; `pesquisar` e `refazer-secao` abrem um novo ciclo.
4. v1 e v2 sem divergências geram a matriz vazia com a nota "sem divergências"; a matriz nunca é omitida depois que a v2 existe.
````

- [ ] **Step 5: Register both files in the manifest**

In `studio/MANIFEST.yaml`, after the line `        - claim-verification-discipline.md` add:

```yaml
        - client-input-discipline.md
```

and after the line `        - benchmark-register.template.md` add:

```yaml
        - client-input-register.template.md
```

(8-space indentation, same as the neighbors.)

- [ ] **Step 6: Run the tests**

Run: `node --test tests/studio/client-input-discipline.test.js 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: `ℹ tests 11`, `ℹ pass 11`, `ℹ fail 0`.

- [ ] **Step 7: Run the full suite**

Run: `npm test 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: only the 7 baseline failures. If another test fails because it enumerates `studio/methods/` or `studio/templates/` with extra field rules, adapt the new file's frontmatter to that rule (do not weaken the other test) and note it in the commit message.

- [ ] **Step 8: Commit**

```bash
git add studio/methods/client-input-discipline.md studio/templates/client-input-register.template.md studio/MANIFEST.yaml tests/studio/client-input-discipline.test.js
git commit -m "feat(studio): client-input-discipline method and register template

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: brand-strategy-formulation 0.3.0 + strategic-brand-development 0.2.0

**Files:**
- Modify: `studio/skills/brand-strategy-formulation/SKILL.md` (frontmatter `version` l.21 and `changelog`; §2 Inputs l.91-93; §3 steps 1-10 l.102-145; §5 Quality gates l.165-174)
- Modify: `studio/methods/strategic-brand-development.md` (frontmatter; §2 table Evidence row; §6)
- Modify: `tests/studio/competitive-analysis.test.js:232-241` (test `[10a]`)
- Test: `tests/studio/client-input-discipline.test.js` (append [11], [13])

**Interfaces:**
- Consumes (Task 1): helpers `readText`, `frontmatter`; constants `BRAND_SKILL_PATH`, `BRAND_METHOD_PATH`, `ISSUE`; names `client-input-discipline`, `client-input-register`, `in-NN`, `view: v1`, `view: v2`, `validacao_cliente: nao-realizada`.

- [ ] **Step 1: Append the failing tests**

Append to `tests/studio/client-input-discipline.test.js`:

```js
test('[11] brand-strategy-formulation 0.3.0 adopts the client input discipline', async () => {
  const text = await readText(BRAND_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].issue, ISSUE);
  assert.ok(!text.includes('evidência de origem `WORK`/`CALLER`'), 'client inputs must no longer be evidence by origin');
  assert.ok(text.includes('studio/methods/client-input-discipline.md'), 'must reference the Method');
  assert.match(text, /^0\. \*\*Classificar os inputs do cliente\.\*\*/m, 'step 0 missing');
  assert.ok(text.includes('stone do registro (`in-NN`)'), 'step 3 must cite register stones');
  assert.match(text, /com `state: draft` e `view: v1`/, 'step 10 must write view: v1');
  assert.match(text, /^11\. \*\*Modo validação\*\*/m, 'validation mode step missing');
  assert.ok(text.includes('`view: v2`'), 'validation mode must write view: v2');
  assert.ok(text.includes('`validacao_cliente: nao-realizada`'), 'no-validation declaration missing');
});

test('[13] strategic-brand-development 0.2.0: evidence is a register stone', async () => {
  const text = await readText(BRAND_METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.2.0-experimental');
  assert.equal(fm.changelog[0].version, '0.2.0-experimental');
  assert.equal(fm.changelog[0].issue, ISSUE);
  assert.ok(!text.includes('explicit operator/Work input'), 'old evidence wording must be gone');
  assert.match(text, /^\| \*\*Evidence \/ Observation\*\* \|.*a `stone` from the `client-input-register`/m);
  assert.match(text, /A client `diretriz` is a binding constraint, not evidence; a client `opinion` is never evidence\./);
  assert.ok(text.includes('`client-input-discipline.md`'), '§6 must point at the Method');
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/studio/client-input-discipline.test.js 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: `ℹ fail 2`.

- [ ] **Step 3: Update the brand Skill frontmatter**

In `studio/skills/brand-strategy-formulation/SKILL.md` change `version: "0.2.0-experimental"` to `version: "0.3.0-experimental"` and insert as the first item under `changelog:`:

```yaml
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      Inputs do cliente deixam de ser evidência por origem: o novo passo 0
      os classifica em stone / opinion / diretriz conforme
      `client-input-discipline` e escreve o `client-input-register`.
      Somente stones são evidência; diretrizes são restrições; opinions
      viram suposições ou perguntas de pesquisa. A proposta passa a ser
      escrita como `view: v1`, e o novo passo 11 (modo validação) escreve a
      `view: v2` e a Matriz Two-Views quando há validação com o cliente.
    issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"
```

- [ ] **Step 4: Replace §2 client inputs**

Replace lines 91-93:

```markdown
- **Inputs estratégicos explícitos** fornecidos pelo operador (briefing,
  decisões de negócio já tomadas, restrições declaradas) — tratados como
  evidência de origem `WORK`/`CALLER`, nunca inferidos.
```

with:

```markdown
- **Inputs do cliente** fornecidos pelo operador (briefing, decisões de
  negócio já tomadas, restrições declaradas) — classificados em `stone` /
  `opinion` / `diretriz` conforme `studio/methods/client-input-discipline.md`:
  somente stones são evidência, diretrizes são restrições obrigatórias e
  opinions nunca são evidência. Nunca inferidos.
```

- [ ] **Step 5: Add step 0 and update steps 3, 4 and 10; add step 11**

Immediately after the line `## 3. Framework operacional` and its blank line, insert (before `1. **Ler o Contexto canônico aprovado disponível.**`):

```markdown
0. **Classificar os inputs do cliente.** Cada afirmação do cliente vira
   uma linha `in-NN` do `client-input-register` (template
   `studio/templates/client-input-register.template.md`), classificada
   como `stone`, `opinion` ou `diretriz` conforme o Method
   `client-input-discipline`. O registro é escrito com `state: draft` e
   `validacao_cliente: pendente`.
```

In step 3 replace `competitive-brief aprovado, input explícito do operador) é **evidência**/**observação**. Qualquer` with:

```markdown
   competitive-brief aprovado, stone do registro (`in-NN`)) é **evidência**/**observação**. Qualquer
```

At the end of step 4 (after `observação.`) append the lines:

```markdown
   Toda opinion de que a formulação precise entra como suposição citando
   seu `in-NN`; diretrizes entram como restrições, nunca como evidência.
```

Replace step 10 with:

```markdown
10. **Escrever a proposta candidata** (`brand-strategy-proposal`) com `state: draft` e `view: v1`.
    A v1 é formulada somente com stones, diretrizes e evidência aprovada
    ou pública, antes de considerar qualquer opinion. O path concreto de
    escrita é definido pelo Vertical que consome este skill (W6 bindings
    layer); este skill não o encodifica.
11. **Modo validação** — somente quando existe feedback do cliente sobre a
    v1. Classificar o feedback como novos `in-NN` no registro, escrever a
    proposta validada com `state: draft` e `view: v2`, marcar
    `validacao_cliente: realizada` e preencher a seção 3 do registro
    (Matriz Two-Views) seguindo as regras da matriz do template. Sem
    validação, o registro declara `validacao_cliente: nao-realizada` e a
    v1 vai sozinha para o checkpoint.
```

- [ ] **Step 6: Update §5 Quality gates**

Replace:

```markdown
- `evidence-before-assertion` — todo diagnóstico e toda interpretação
  cita a evidência (Contexto aprovado, brand-audit-report aprovado, ou
  input explícito do operador) que a sustenta; suposições são marcadas
  como tal, nunca misturadas com fato.
```

with:

```markdown
- `evidence-before-assertion` — todo diagnóstico e toda interpretação
  cita a evidência (Contexto aprovado, brand-audit-report aprovado, ou
  stone do registro) que a sustenta; suposições (incluindo opinions do
  cliente) são marcadas como tal, nunca misturadas com fato.
```

and replace:

```markdown
- `human-checkpoint-always` — a proposta não avança de `draft`/`proposed`
  para `approved` sem um checkpoint humano explícito.
```

with:

```markdown
- `human-checkpoint-always` — a proposta não avança de `draft`/`proposed`
  para `approved` sem um checkpoint humano explícito, nem com linha da
  Matriz Two-Views sem decisão humana.
```

- [ ] **Step 7: Update the strategic-brand-development Method**

In `studio/methods/strategic-brand-development.md`:

1. Frontmatter: change `version: "0.1.0-experimental"` to `version: "0.2.0-experimental"` and add, directly after the `status: methodology` line:

```yaml
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Evidence from the client is now a `stone` recorded in the
      `client-input-register` (Method `client-input-discipline`) instead
      of any operator-supplied input. Client directives are binding
      constraints and client opinions are never evidence.
    issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"
```

   (The changelog text deliberately avoids the old phrase `explicit operator/Work input`, because test [13] checks the whole file for its absence.)

2. §2 table: replace the Evidence row cell `A direct reading from approved Context, an approved `brand-audit-report`, or explicit operator/Work input.` with `A direct reading from approved Context, an approved `brand-audit-report`, or a `stone` from the `client-input-register`.` (the row stays on one line).

3. Directly after the table (before the paragraph `The formulation must not produce...`), insert:

```markdown
A client `diretriz` is a binding constraint, not evidence; a client `opinion` is never evidence.
```

4. §6: append as the last bullet:

```markdown
- Client inputs are classified per `client-input-discipline.md` before
  they are used: only a `stone` is cited as evidence.
```

- [ ] **Step 8: Stop [10a] pinning the current brand version**

In `tests/studio/competitive-analysis.test.js`, test `[10a]`, replace:

```js
  assert.equal(fm.version, '0.2.0-experimental');
  assert.equal(fm.changelog[0].version, '0.2.0-experimental');
```

with:

```js
  assert.ok(fm.changelog.some((entry) => entry.version === '0.2.0-experimental'), 'changelog must record 0.2.0-experimental');
```

- [ ] **Step 9: Run the tests**

Run: `node --test tests/studio/client-input-discipline.test.js tests/studio/competitive-analysis.test.js 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: `ℹ fail 0`.

- [ ] **Step 10: Run the full suite**

Run: `npm test 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: only the 7 baseline failures.

- [ ] **Step 11: Commit**

```bash
git add studio/skills/brand-strategy-formulation/SKILL.md studio/methods/strategic-brand-development.md tests/studio/client-input-discipline.test.js tests/studio/competitive-analysis.test.js
git commit -m "feat(studio): brand strategy classifies client inputs and writes two views

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: content-strategy-formulation 0.4.0 + backlog status

**Files:**
- Modify: `studio/skills/content-strategy-formulation/SKILL.md` (frontmatter l.3 and `changelog`; steps 2, 4, 6 l.44-73; `themes.md` structure l.77-106)
- Modify: `tests/studio/competitive-analysis.test.js` (test `[10b]`)
- Modify: `docs/superpowers/backlog.md:17`
- Test: `tests/studio/client-input-discipline.test.js` (append [12])

**Interfaces:**
- Consumes (Task 1): helpers `readText`, `frontmatter`; constants `CONTENT_SKILL_PATH`, `ISSUE`; names `client-input-register`, `in-NN`, `view: v1`, `view: v2`, `validacao_cliente: nao-realizada`.

- [ ] **Step 1: Append the failing test**

Append to `tests/studio/client-input-discipline.test.js`:

```js
test('[12] content-strategy-formulation 0.4.0 classifies the period briefing', async () => {
  const text = await readText(CONTENT_SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.4.0-experimental');
  assert.equal(fm.changelog[0].version, '0.4.0-experimental');
  assert.equal(fm.changelog[0].issue, ISSUE);
  assert.ok(text.includes('studio/methods/client-input-discipline.md'), 'must reference the Method');
  assert.match(text, /Somente uma `stone` do registro pode ser citada como evidência, no formato `in-NN`/);
  assert.match(text, /uma `opinion` nunca é evidência de tema/);
  assert.match(text, /com `state: draft` e `view: v1`/, 'step 6 must write view: v1');
  assert.match(text, /^7\. \*\*Modo validação\*\*/m, 'validation mode step missing');
  assert.ok(text.includes('`view: v2`'));
  assert.ok(text.includes('`validacao_cliente: nao-realizada`'));
  assert.match(text, /^view: v1 {2,}# v1 \| v2/m, 'themes.md frontmatter must carry view');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/studio/client-input-discipline.test.js 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: `ℹ fail 1`.

- [ ] **Step 3: Update the content Skill frontmatter**

Change `version: "0.3.0-experimental"` (l.3) to `version: "0.4.0-experimental"` and insert as the first item under `changelog:`:

```yaml
  - version: "0.4.0-experimental"
    date: "2026-09-23"
    change: >
      O briefing do período trazido pelo cliente passa a ser classificado
      em stone / opinion / diretriz conforme `client-input-discipline` e
      registrado no `client-input-register` (passo 2). Somente uma stone
      do registro pode ser citada como evidência de tema (passo 4). O
      `themes.md` passa a ser escrito como `view: v1` (passo 6), e o novo
      passo 7 (modo validação) escreve a `view: v2` e a Matriz Two-Views.
      O contexto aprovado não muda.
    issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"
```

- [ ] **Step 4: Update steps 2, 4 and 6; add step 7**

At the end of step 2 (after the line ending `são declaradas em "Suposições e lacunas assumidas".`) append:

```markdown
   Se o cliente trouxer um briefing do período, classificar cada afirmação em `stone` / `opinion` / `diretriz`
   conforme `studio/methods/client-input-discipline.md` e escrevê-las no `client-input-register` com
   `state: draft`. O contexto aprovado do passo 1 não é reclassificado.
```

At the end of step 4 (after the line ending `preservando o nível de incerteza atribuído no brief.`) append:

```markdown
   Somente uma `stone` do registro pode ser citada como evidência, no formato `in-NN`;
   uma `opinion` nunca é evidência de tema e vai para "Suposições e lacunas assumidas";
   uma `diretriz` restringe a seleção de temas e canais.
```

Replace step 6 with:

```markdown
6. Escrever o resultado em `themes.md` (o path concreto é definido pelo Vertical que
   consome este skill) com `state: draft` e `view: v1` — este artefato é o insumo do checkpoint de
   aprovação de conteúdo antes de qualquer trabalho criativo começar.
7. **Modo validação** — somente quando existe feedback do cliente sobre a v1. Classificar o
   feedback como novos `in-NN` no registro, escrever o `themes.md` validado com `state: draft` e
   `view: v2`, marcar `validacao_cliente: realizada` e preencher a seção 3 do registro (Matriz
   Two-Views) seguindo as regras da matriz do template. Sem validação, o registro declara
   `validacao_cliente: nao-realizada` e a v1 vai sozinha para o checkpoint.
```

- [ ] **Step 5: Update the `themes.md` structure**

In the yaml block of "Estrutura mínima de `themes.md`", after the line `period: "{period}"` add:

```yaml
view: v1                                     # v1 | v2 (client-input-discipline Two-Views)
```

In the markdown block, replace:

```markdown
- Evidência/racional: <fonte citável: documento de contexto, insight:{period}#{pillar_id} ou brief:{reference_date}#gap-{n}>
```

with:

```markdown
- Evidência/racional: <fonte citável: documento de contexto, insight:{period}#{pillar_id}, brief:{reference_date}#gap-{n} ou in-NN (somente stone)>
```

- [ ] **Step 6: Stop [10b] pinning the current content version**

In `tests/studio/competitive-analysis.test.js`, test `[10b]`, replace:

```js
  assert.equal(fm.version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].version, '0.3.0-experimental');
```

with:

```js
  assert.ok(fm.changelog.some((entry) => entry.version === '0.3.0-experimental'), 'changelog must record 0.3.0-experimental');
```

- [ ] **Step 7: Update the backlog status line**

In `docs/superpowers/backlog.md` replace the sentence `Stone-vs-Opinion intake + Two-Views is pending its own spec.` with:

```markdown
Stone-vs-Opinion intake + Two-Views implemented on `feat/stone-opinion-two-views` (spec `docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md`, Method `client-input-discipline`); executable `intake check` gate deferred.
```

- [ ] **Step 8: Run the tests**

Run: `node --test tests/studio/client-input-discipline.test.js tests/studio/competitive-analysis.test.js tests/studio/performance-analysis.test.js 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: `ℹ fail 0` (`[6]` of performance-analysis still finds `0.2.0-experimental` in the changelog and its step-2/step-4 phrases unchanged).

- [ ] **Step 9: Run the full suite**

Run: `npm test 2>&1 | grep -E "ℹ (tests|pass|fail)"`
Expected: only the 7 baseline failures.

- [ ] **Step 10: Commit**

```bash
git add studio/skills/content-strategy-formulation/SKILL.md tests/studio/client-input-discipline.test.js tests/studio/competitive-analysis.test.js docs/superpowers/backlog.md
git commit -m "feat(studio): content strategy classifies period briefing and writes two views

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
