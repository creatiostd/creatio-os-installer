# Creatio OS Installer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build v1 of `creatio-os`, a Node.js CLI with one command (`creatio-os init`) that turns an empty client folder into a working Creative & Marketing OS environment: OpenSquad initialized, 17-folder proprietary structure scaffolded, vendored skills installed, and a manifest recorded.

**Architecture:** A thin `bin/creatio-os.js` (commander) delegates to `src/commands/init.js`, which orchestrates six independently-testable `src/lib/*.js` modules in the exact order the spec defines: directory state → wizard → OpenSquad → Creative & Marketing OS scaffold → skills install → manifest → final validation → next steps. Every module takes its dependencies as parameters (target directory, source directories, injectable functions) so it can be unit-tested against temp directories and fakes, with no network or real subprocess calls required except in manual verification.

**Tech Stack:** Node.js 20+, ESM (`"type": "module"`), `commander` for CLI parsing, `@inquirer/prompts` for the wizard, Node's built-in `node:test` runner — no other runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-08-26-creatio-os-installer-design.md`

## Global Constraints

- Node.js 20+ (matches OpenSquad's own requirement).
- Directory names inside the generated Creative & Marketing OS: lowercase + kebab-case only, no exceptions.
- No invented data: `installer.version` comes from this package's own `package.json`; `opensquad.version` comes from reading `_opensquad/.opensquad-version` written by `npx opensquad init`; skill versions come from the vendored `SKILL.md` front-matter.
- Template files may contain literal fill-in-later placeholders (e.g. blank fields under a heading) as part of their intended design — this is product content, not a plan placeholder.
- No destructive rollback on OpenSquad failure — a failed init leaves `status: "incomplete"` in the manifest and nothing else is created; retrying is safe.
- Claude Code Skills (`resources/skills/claude/`) and OpenSquad Skills (`resources/skills/opensquad/`) are never conflated — they install to different destinations (`.claude/skills/` vs `skills/` at the client project root).

---

## Task 1: Project scaffolding

**Files:**
- Create: `package.json`
- Create: `bin/creatio-os.js`
- Create: `.gitignore`
- Test: `tests/cli.test.js`

**Interfaces:**
- Produces: an executable `bin/creatio-os.js` supporting `--version` and `--help`. No `init` subcommand yet (added in Task 10).

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "creatio-os",
  "version": "0.1.0",
  "description": "CLI interno da Creatio Studio para inicializar ambientes de cliente (Creative & Marketing OS + OpenSquad).",
  "type": "module",
  "private": true,
  "license": "UNLICENSED",
  "bin": {
    "creatio-os": "bin/creatio-os.js"
  },
  "engines": {
    "node": ">=20"
  },
  "scripts": {
    "test": "node --test tests/"
  },
  "dependencies": {
    "commander": "^12.0.0",
    "@inquirer/prompts": "^5.0.0"
  }
}
```

- [ ] **Step 2: Write `.gitignore`**

```
node_modules/
```

- [ ] **Step 3: Install dependencies**

Run: `npm install`
Expected: `node_modules/` created, `package-lock.json` created, no errors.

- [ ] **Step 4: Write `bin/creatio-os.js`**

```js
#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Command } from 'commander';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

const program = new Command();
program
  .name('creatio-os')
  .description('CLI interno da Creatio Studio para inicializar ambientes de cliente')
  .version(pkg.version);

program.parse(process.argv);
```

- [ ] **Step 5: Make the entrypoint executable**

Run: `chmod +x bin/creatio-os.js`

- [ ] **Step 6: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const binPath = join(__dirname, '..', 'bin', 'creatio-os.js');
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

test('creatio-os --version prints the package version', () => {
  const output = execFileSync('node', [binPath, '--version']).toString().trim();
  assert.equal(output, pkg.version);
});

test('creatio-os --help mentions the program name', () => {
  const output = execFileSync('node', [binPath, '--help']).toString();
  assert.match(output, /creatio-os/);
});
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `node --test tests/cli.test.js`
Expected: both tests PASS (this is project setup, not a red/green cycle — verify it works, don't expect a prior failure).

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json .gitignore bin/creatio-os.js tests/cli.test.js
git commit -m "$(cat <<'EOF'
Scaffold creatio-os CLI project

Bare commander entrypoint with --version/--help; init command lands
in a later task once its dependencies exist.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Manifest module

**Files:**
- Create: `src/lib/manifest.js`
- Test: `tests/lib/manifest.test.js`

**Interfaces:**
- Consumes: nothing (pure module, only `node:fs/promises` and `node:path`).
- Produces:
  - `MANIFEST_FILENAME: string` (`.creatio-os.json`)
  - `createManifest({ installerVersion, client }) -> Manifest`
  - `markReady(manifest, { opensquadVersion, skills }) -> Manifest`
  - `readManifest(targetDir) -> Promise<Manifest | null>`
  - `writeManifest(targetDir, manifest) -> Promise<Manifest>` (returns the manifest actually written, with `updatedAt` refreshed)
  - `Manifest` shape: `{ schemaVersion, status: 'incomplete'|'ready', installer: {name, version}, client, opensquad: {version}, skills: {claude, opensquad}, createdAt, updatedAt }`

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MANIFEST_FILENAME,
  createManifest,
  markReady,
  readManifest,
  writeManifest,
} from '../../src/lib/manifest.js';

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

test('readManifest returns null when no manifest file exists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const result = await readManifest(dir);
  assert.equal(result, null);
});

test('createManifest starts as incomplete with the given client', () => {
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.installer.version, '0.1.0');
  assert.deepEqual(manifest.client, client);
  assert.equal(manifest.opensquad.version, '');
  assert.deepEqual(manifest.skills, { claude: {}, opensquad: {} });
});

test('writeManifest then readManifest round-trips and stamps updatedAt', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  const written = await writeManifest(dir, manifest);
  assert.ok(written.updatedAt);

  const raw = await readFile(join(dir, MANIFEST_FILENAME), 'utf-8');
  assert.match(raw, /"schemaVersion": 1/);

  const readBack = await readManifest(dir);
  assert.equal(readBack.status, 'incomplete');
  assert.equal(readBack.client.name, 'Acme');
});

test('markReady sets status ready and fills opensquad/skills without losing other fields', () => {
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  const ready = markReady(manifest, {
    opensquadVersion: '0.1.15',
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  assert.equal(ready.status, 'ready');
  assert.equal(ready.opensquad.version, '0.1.15');
  assert.deepEqual(ready.skills, { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} });
  assert.equal(ready.client.name, 'Acme');
  assert.equal(ready.installer.version, '0.1.0');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/manifest.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/manifest.js'`

- [ ] **Step 3: Write `src/lib/manifest.js`**

```js
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MANIFEST_FILENAME = '.creatio-os.json';

export function createManifest({ installerVersion, client }) {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    status: 'incomplete',
    installer: { name: 'creatio-os', version: installerVersion },
    client,
    opensquad: { version: '' },
    skills: { claude: {}, opensquad: {} },
    createdAt: now,
    updatedAt: now,
  };
}

export function markReady(manifest, { opensquadVersion, skills }) {
  return {
    ...manifest,
    status: 'ready',
    opensquad: { version: opensquadVersion },
    skills,
  };
}

export async function readManifest(targetDir) {
  try {
    const raw = await readFile(join(targetDir, MANIFEST_FILENAME), 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeManifest(targetDir, manifest) {
  const toWrite = { ...manifest, updatedAt: new Date().toISOString() };
  await writeFile(join(targetDir, MANIFEST_FILENAME), JSON.stringify(toWrite, null, 2) + '\n', 'utf-8');
  return toWrite;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/manifest.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/manifest.js tests/lib/manifest.test.js
git commit -m "$(cat <<'EOF'
Add manifest read/write/create/markReady module

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Directory state resolution

**Files:**
- Create: `src/lib/directoryState.js`
- Test: `tests/lib/directoryState.test.js`

**Interfaces:**
- Consumes: `readManifest` from `src/lib/manifest.js` (Task 2).
- Produces: `resolveDirectoryState(targetDir) -> Promise<{mode: 'fresh'} | {mode: 'resume', manifest} | {mode: 'already-initialized', manifest}>`

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { resolveDirectoryState } from '../../src/lib/directoryState.js';

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

test('fresh directory (no manifest) resolves to mode fresh', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'fresh');
});

test('directory with an incomplete manifest resolves to mode resume', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const manifest = createManifest({ installerVersion: '0.1.0', client });
  await writeManifest(dir, manifest);

  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'resume');
  assert.equal(state.manifest.client.name, 'Acme');
});

test('directory with a ready manifest resolves to mode already-initialized', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-'));
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    opensquadVersion: '0.1.15',
    skills: { claude: {}, opensquad: {} },
  });
  await writeManifest(dir, manifest);

  const state = await resolveDirectoryState(dir);
  assert.equal(state.mode, 'already-initialized');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/directoryState.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/directoryState.js'`

- [ ] **Step 3: Write `src/lib/directoryState.js`**

```js
import { readManifest } from './manifest.js';

export async function resolveDirectoryState(targetDir) {
  const manifest = await readManifest(targetDir);
  if (!manifest) return { mode: 'fresh' };
  if (manifest.status === 'ready') return { mode: 'already-initialized', manifest };
  return { mode: 'resume', manifest };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/directoryState.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/directoryState.js tests/lib/directoryState.test.js
git commit -m "$(cat <<'EOF'
Add directory state resolution (fresh/resume/already-initialized)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Wizard

**Files:**
- Create: `src/lib/wizard.js`
- Test: `tests/lib/wizard.test.js`

**Interfaces:**
- Consumes: `input` from `@inquirer/prompts` (only inside `runWizard`, not exercised by the automated test).
- Produces:
  - `buildClientFromAnswers(answers) -> Client` (pure)
  - `runWizard() -> Promise<Client>` (interactive; asks the 7 questions from spec section 6)
  - `Client` shape: `{ name, brand, industry, website, social: { instagram, linkedin, facebook } }`

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClientFromAnswers } from '../../src/lib/wizard.js';

test('buildClientFromAnswers trims values and nests social handles', () => {
  const client = buildClientFromAnswers({
    name: '  Acme  ',
    brand: 'Acme Co',
    industry: 'Varejo',
    website: 'https://acme.com',
    instagram: '@acme',
    linkedin: '',
    facebook: undefined,
  });

  assert.deepEqual(client, {
    name: 'Acme',
    brand: 'Acme Co',
    industry: 'Varejo',
    website: 'https://acme.com',
    social: { instagram: '@acme', linkedin: '', facebook: '' },
  });
});

test('buildClientFromAnswers defaults missing optional fields to empty strings', () => {
  const client = buildClientFromAnswers({ name: 'Acme', brand: 'Acme Co', industry: 'Varejo' });
  assert.equal(client.website, '');
  assert.deepEqual(client.social, { instagram: '', linkedin: '', facebook: '' });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/wizard.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/wizard.js'`

- [ ] **Step 3: Write `src/lib/wizard.js`**

```js
import { input } from '@inquirer/prompts';

export function buildClientFromAnswers(answers) {
  return {
    name: answers.name.trim(),
    brand: answers.brand.trim(),
    industry: answers.industry.trim(),
    website: (answers.website ?? '').trim(),
    social: {
      instagram: (answers.instagram ?? '').trim(),
      linkedin: (answers.linkedin ?? '').trim(),
      facebook: (answers.facebook ?? '').trim(),
    },
  };
}

const requireNonEmpty = (value) => (value.trim().length > 0 ? true : 'Campo obrigatório.');

export async function runWizard() {
  const name = await input({ message: 'Nome da empresa/cliente:', validate: requireNonEmpty });
  const brand = await input({ message: 'Marca principal:', validate: requireNonEmpty });
  const industry = await input({ message: 'Segmento/nicho:', validate: requireNonEmpty });
  const website = await input({ message: 'Site (opcional):' });
  const instagram = await input({ message: 'Instagram (opcional):' });
  const linkedin = await input({ message: 'LinkedIn (opcional):' });
  const facebook = await input({ message: 'Facebook (opcional):' });

  return buildClientFromAnswers({ name, brand, industry, website, instagram, linkedin, facebook });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/wizard.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/wizard.js tests/lib/wizard.test.js
git commit -m "$(cat <<'EOF'
Add client wizard (7 questions, no founder field)

buildClientFromAnswers is unit tested directly; runWizard's
@inquirer/prompts interaction is covered by manual verification only.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Vendor the `creatio-studio` skill

**Files:**
- Create: `resources/skills/claude/creatio-studio/SKILL.md`
- Create: `resources/skills/claude/creatio-studio/references/contexto-cliente.md`
- Create: `resources/skills/claude/creatio-studio/references/briefing-diario.md`
- Create: `resources/skills/claude/creatio-studio/references/checklist-qualidade.md`
- Create: `resources/skills/claude/creatio-studio/references/roteiro-autoridade.md`
- Create: `resources/skills/opensquad/.gitkeep`
- Test: `tests/vendored-skills.test.js`

**Interfaces:**
- Produces: a homologated, versioned copy of the skill at `resources/skills/claude/creatio-studio/`, consumed by Task 6 (`skills.js`, which copies it into `.claude/skills/`) and Task 8 (`creativeMarketingOsSpec.js`, which copies 3 of its reference files into `standards/`, `workflows/`, `templates/`). `resources/skills/opensquad/` exists but is empty — reserved for future OpenSquad-native skills.

This task vendors content, not new logic — content fidelity to the existing `~/.claude/skills/creatio-studio` skill matters more than TDD here. The "test" verifies the vendored copy is structurally correct (front-matter parses, version present, all 4 references exist) rather than driving new code.

- [ ] **Step 1: Create `resources/skills/claude/creatio-studio/SKILL.md`**

Same content as the existing global skill, with one addition: a `version: 1.0.0` field in the front-matter (the installer's own versioning of this vendored resource — not a claim about an external system).

```markdown
---
name: creatio-studio
version: 1.0.0
description: Aplica a identidade, filosofia de trabalho e padrão de qualidade da Creatio Studio — estúdio de marketing e design com dois sócios, focado em prospecção e autoridade digital — a qualquer tarefa de estratégia, conteúdo, roteiro de vídeo, briefing de tendências ou onboarding de cliente. Use sempre que o pedido envolver produção de conteúdo, posicionamento de marca, roteiro de autoridade, briefing diário ou qualquer entregável para um cliente do estúdio — mesmo que o usuário não diga "Creatio" explicitamente.
license: Uso interno — Creatio Studio
---

# Creatio Studio

## Quem somos

A Creatio Studio é um estúdio de marketing e design com dois sócios, especializado em **prospecção e autoridade digital**. Os clientes não procuram apenas visibilidade — procuram **relevância de mercado e propriedade de nicho**: serem reconhecidos como referência no que fazem, não mais uma opção entre várias.

## Princípio central

Todo entregável persegue dois objetivos de peso igual, sempre juntos:

1. **Autoridade** — construir a percepção duradoura do cliente/fundador como referência no nicho.
2. **Prospecção** — transformar essa autoridade em oportunidade comercial real.

Trate cada peça de conteúdo como investimento de posicionamento de longo prazo, não como campanha pontual. Se um entregável só cumpre um dos dois objetivos, sinalize isso antes de prosseguir.

## Padrão de qualidade — sem exceção

- **Evidência antes de afirmação.** Nunca cite tendência, dado, referência ou "o mercado está fazendo X" sem fonte real e verificável. Na dúvida, diga que está com dúvida em vez de inventar.
- **Zero genérico.** Todo entregável reflete o contexto real do cliente (ver `references/contexto-cliente.md` preenchido) — nunca um template raso que serviria pra qualquer marca.
- **Checkpoint humano sempre.** Nunca publique, envie ou finalize algo em nome de um cliente sozinho. O entregável vai para aprovação de um dos sócios antes de qualquer saída pública.

## Roteamento — o que carregar e quando

Não carregue tudo de uma vez. Leia só a referência relevante para a tarefa em questão:

| Situação | Carregar |
|---|---|
| Cliente novo, ou primeira vez produzindo algo pra ele | `references/contexto-cliente.md` — preencher antes de qualquer entregável |
| Roteiro de vídeo de autoridade (entrevista, depoimento, conteúdo de fundador) | `references/roteiro-autoridade.md` |
| Briefing diário interno / radar de tendências do estúdio | `references/briefing-diario.md` |
| Antes de entregar qualquer coisa a um cliente ou publicar algo | `references/checklist-qualidade.md` |

Se a tarefa não se encaixa em nenhuma linha acima, aplique só a seção "Quem somos" + "Padrão de qualidade" deste arquivo — isso já cobre o tom e os princípios gerais da Creatio.

## Uso em squads (OpenSquad ou similar)

Esta skill é conhecimento de domínio, não uma tarefa em si. Em um squad com papéis especializados (Pesquisador, Estrategista, Redator, Designer, Revisor), todo agente do pipeline deve carregar esta skill antes de agir — ela define o padrão comum que mantém consistência entre os agentes. O agente Revisor, especificamente, deve rodar `references/checklist-qualidade.md` como gate final antes de qualquer checkpoint de aprovação humana.
```

- [ ] **Step 2: Create `resources/skills/claude/creatio-studio/references/contexto-cliente.md`**

```markdown
# Contexto do Cliente

> Preencher antes de produzir qualquer entregável para um cliente novo. Sem isso preenchido, qualquer peça de conteúdo corre o risco de ser genérica — o que viola o padrão de qualidade da Creatio Studio.

## Identificação

- **Nome do cliente/fundador:**
- **Empresa/marca:**
- **Nicho de atuação:**
- **Site / redes sociais:**

## Posicionamento

- **O que o cliente faz, em uma frase:**
- **Para quem ele vende (público-alvo específico, não genérico):**
- **O que o torna diferente dos concorrentes do nicho:**
- **Que autoridade ele já tem hoje (prêmios, tempo de mercado, cases, formação):**
- **Que autoridade ele quer construir (onde quer ser referência em 12-24 meses):**

## Tom de voz

- **Como o cliente fala (formal, direto, técnico, provocador, etc.):**
- **Palavras/expressões que ele usa e que devem aparecer no conteúdo:**
- **Palavras/tom que devem ser evitados:**

## Objetivos comerciais

- **Meta de prospecção (ex: leads qualificados/mês, tipo de cliente ideal):**
- **Ticket médio / tipo de venda (recorrente, projeto, consultoria):**
- **Funil atual (como o cliente converte hoje, se já converte):**

## Provas e evidências disponíveis

- **Depoimentos, cases, números reais que podem sustentar afirmações:**
- **Fontes/dados de mercado que o cliente já usa ou confia:**

## Histórico com a Creatio

- **Data de início do trabalho:**
- **Entregáveis já produzidos:**
- **Feedback recorrente dos sócios sobre o que funciona/não funciona para esse cliente:**
```

- [ ] **Step 3: Create `resources/skills/claude/creatio-studio/references/briefing-diario.md`**

```markdown
# Briefing Diário / Radar de Tendências

> Uso interno do estúdio para acompanhar tendências relevantes aos nichos dos clientes ativos. Nunca reportar uma tendência sem fonte real e verificável — na dúvida, marcar como "não verificado" em vez de apresentar como fato.

## Estrutura do briefing

Para cada tendência/achado relevante:

- **Nicho/cliente afetado:**
- **O que está acontecendo:**
- **Fonte (link ou referência verificável):**
- **Por que importa para autoridade ou prospecção desse cliente especificamente:**
- **Ação sugerida (se houver):** conteúdo a produzir, ajuste de posicionamento, ou "só monitorar"

## Fontes aceitas

- Dados de plataformas (relatórios oficiais de Meta, Google, LinkedIn, TikTok, etc.)
- Notícias de veículos de mercado reconhecidos, com link
- Movimentos observáveis diretamente (ex: mudança de algoritmo documentada, concorrente lançando algo público)
- Pesquisas e estudos com metodologia disponível

## Fontes NÃO aceitas sem verificação adicional

- "Ouvi dizer que..." sem fonte rastreável
- Posts de opinião sem dado por trás
- Extrapolação de um caso único como tendência de mercado

## Frequência

- **Periodicidade do briefing:**
- **Responsável por consolidar:**
- **Onde é compartilhado com os sócios:**
```

- [ ] **Step 4: Create `resources/skills/claude/creatio-studio/references/checklist-qualidade.md`**

```markdown
# Checklist de Qualidade — Gate Final

> Rodar antes de qualquer entregável ir para aprovação de um sócio ou ser publicado/enviado em nome de um cliente. Em squads (OpenSquad ou similar), este é o gate obrigatório do agente Revisor.

## Autoridade + Prospecção

- [ ] O entregável constrói percepção de referência no nicho do cliente (autoridade)?
- [ ] O entregável cria ou avança uma oportunidade comercial real (prospecção)?
- [ ] Se cumpre só um dos dois, isso foi sinalizado explicitamente antes de prosseguir?

## Evidência

- [ ] Toda tendência, dado ou "o mercado está fazendo X" citada tem fonte real e verificável?
- [ ] Nenhuma afirmação foi inventada ou apresentada com confiança maior do que a evidência sustenta?

## Especificidade do cliente

- [ ] O conteúdo reflete o contexto real do cliente (`contexto-cliente.md`) — nicho, tom de voz, diferencial?
- [ ] Este entregável serviria só para este cliente, ou poderia ser copiado e colado para qualquer outra marca? (Se a segunda opção for verdadeira, refazer.)

## Checkpoint humano

- [ ] Este entregável NÃO foi publicado, enviado ou finalizado em nome do cliente sem passar por um dos sócios?
- [ ] Está claro para quem vai aprovar o que precisa ser revisado (não é só "está pronto, manda")?

## Resultado do checklist

- **Aprovado para seguir aos sócios:** Sim / Não
- **Pontos a ajustar antes da aprovação:**
```

- [ ] **Step 5: Create `resources/skills/claude/creatio-studio/references/roteiro-autoridade.md`**

```markdown
# Roteiro de Vídeo de Autoridade

> Para entrevistas, depoimentos e conteúdo de fundador que constroem percepção de referência no nicho. Ler `contexto-cliente.md` preenchido antes de escrever qualquer roteiro — sem contexto real, o roteiro fica genérico.

## Objetivo do vídeo

- **Que autoridade específica este vídeo constrói (não "autoridade" em geral — qual crença/percepção exata muda na cabeça de quem assiste):**
- **Que ação de prospecção esse vídeo deve gerar (comentário, DM, agendamento, etc.):**

## Estrutura padrão

1. **Gancho (0-5s):** afirmação, pergunta ou contradição que para o scroll — específica do nicho do cliente, nunca genérica.
2. **Contexto/problema:** a dor real que o público do cliente reconhece imediatamente.
3. **Virada de autoridade:** o que o cliente sabe/fez que a maioria do nicho não sabe/não fez — apoiado em evidência real (case, número, experiência), nunca em afirmação vaga.
4. **Prova:** exemplo concreto, dado ou resultado que sustenta a virada.
5. **Fechamento com prospecção:** call-to-action natural, alinhado ao funil real do cliente — não um CTA genérico de "manda mensagem".

## Checklist antes de gravar/entregar

- [ ] O gancho é específico do nicho, não serviria para qualquer outro cliente da Creatio?
- [ ] Toda afirmação de autoridade tem evidência real por trás (ver `contexto-cliente.md`)?
- [ ] O tom de voz bate com o que está documentado para esse cliente?
- [ ] O CTA de prospecção é coerente com o funil/objetivo comercial real do cliente?
- [ ] Passou pelo `checklist-qualidade.md` antes de ir para aprovação do sócio?

## Notas de produção

- **Duração-alvo:**
- **Formato (talking head, entrevista, depoimento de cliente, etc.):**
- **Onde será publicado:**
```

- [ ] **Step 6: Create `resources/skills/opensquad/.gitkeep`**

Empty file — reserves the directory for future OpenSquad-native skills without populating it in v1.

- [ ] **Step 7: Write and run the structural verification test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillDir = join(__dirname, '..', 'resources', 'skills', 'claude', 'creatio-studio');

test('vendored creatio-studio SKILL.md has name and version in front-matter', async () => {
  const content = await readFile(join(skillDir, 'SKILL.md'), 'utf-8');
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fmMatch, 'front-matter block not found');
  assert.match(fmMatch[1], /^name:\s*creatio-studio$/m);
  assert.match(fmMatch[1], /^version:\s*1\.0\.0$/m);
});

test('vendored creatio-studio has all 4 reference files', async () => {
  const files = await readdir(join(skillDir, 'references'));
  assert.deepEqual(
    files.sort(),
    ['briefing-diario.md', 'checklist-qualidade.md', 'contexto-cliente.md', 'roteiro-autoridade.md']
  );
});
```

Run: `node --test tests/vendored-skills.test.js`
Expected: PASS (2 tests)

- [ ] **Step 8: Commit**

```bash
git add resources/skills tests/vendored-skills.test.js
git commit -m "$(cat <<'EOF'
Vendor creatio-studio skill as a homologated, versioned resource

Copies the current ~/.claude/skills/creatio-studio content into the
installer's own resources/skills/claude/, with an installer-owned
version field. resources/skills/opensquad/ is reserved and empty.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 6: Skills installer

**Files:**
- Create: `src/lib/skills.js`
- Test: `tests/lib/skills.test.js`

**Interfaces:**
- Consumes: nothing from earlier tasks (uses fixtures in its test, not the real vendored resource from Task 5).
- Produces:
  - `parseSkillVersion(skillMdContent) -> string | null`
  - `copySkillGroup(srcDir, destDir) -> Promise<Record<string, string|null>>` — copies every subdirectory of `srcDir` into `destDir`, returns a map of skill id → version (or `null` if no version found). Returns `{}` if `srcDir` doesn't exist.
  - `installSkills(targetDir, skillsSourceDir) -> Promise<{claude: Record<string,string|null>, opensquad: Record<string,string|null>}>` — copies `skillsSourceDir/claude/*` into `targetDir/.claude/skills/*` and `skillsSourceDir/opensquad/*` into `targetDir/skills/*`.

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSkillVersion, copySkillGroup, installSkills } from '../../src/lib/skills.js';

test('parseSkillVersion reads the version field from front-matter', () => {
  const content = '---\nname: foo\nversion: 2.3.4\n---\n\n# Foo\n';
  assert.equal(parseSkillVersion(content), '2.3.4');
});

test('parseSkillVersion returns null when there is no version field', () => {
  const content = '---\nname: foo\n---\n\n# Foo\n';
  assert.equal(parseSkillVersion(content), null);
});

test('copySkillGroup returns {} for a source directory that does not exist', async () => {
  const dest = await mkdtemp(join(tmpdir(), 'creatio-os-dest-'));
  const result = await copySkillGroup(join(dest, 'does-not-exist'), dest);
  assert.deepEqual(result, {});
});

test('installSkills copies claude skills to .claude/skills and opensquad skills to skills/', async () => {
  const src = await mkdtemp(join(tmpdir(), 'creatio-os-src-'));
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-target-'));

  await mkdir(join(src, 'claude', 'fake-skill'), { recursive: true });
  await writeFile(join(src, 'claude', 'fake-skill', 'SKILL.md'), '---\nname: fake-skill\nversion: 2.3.4\n---\n\n# Fake\n');
  await mkdir(join(src, 'opensquad'), { recursive: true });

  const result = await installSkills(target, src);

  assert.deepEqual(result, { claude: { 'fake-skill': '2.3.4' }, opensquad: {} });
  const copied = await readFile(join(target, '.claude', 'skills', 'fake-skill', 'SKILL.md'), 'utf-8');
  assert.match(copied, /version: 2\.3\.4/);
  await assert.rejects(access(join(target, 'skills')));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/skills.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/skills.js'`

- [ ] **Step 3: Write `src/lib/skills.js`**

```js
import { cp, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function parseSkillVersion(skillMdContent) {
  const fmMatch = skillMdContent.match(/^---\n([\s\S]*?)\n---/);
  if (!fmMatch) return null;
  const versionMatch = fmMatch[1].match(/^version:\s*(.+)$/m);
  return versionMatch ? versionMatch[1].trim() : null;
}

export async function copySkillGroup(srcDir, destDir) {
  const versions = {};
  let entries;
  try {
    entries = await readdir(srcDir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return versions;
    throw err;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = entry.name;
    await cp(join(srcDir, id), join(destDir, id), { recursive: true });

    let version = null;
    try {
      const skillMd = await readFile(join(srcDir, id, 'SKILL.md'), 'utf-8');
      version = parseSkillVersion(skillMd);
    } catch {
      // no SKILL.md for this entry — leave version as null
    }
    versions[id] = version;
  }

  return versions;
}

export async function installSkills(targetDir, skillsSourceDir) {
  const claude = await copySkillGroup(join(skillsSourceDir, 'claude'), join(targetDir, '.claude', 'skills'));
  const opensquad = await copySkillGroup(join(skillsSourceDir, 'opensquad'), join(targetDir, 'skills'));
  return { claude, opensquad };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/skills.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/skills.js tests/lib/skills.test.js
git commit -m "$(cat <<'EOF'
Add skills installer (Claude -> .claude/skills, OpenSquad -> skills/)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 7: Scaffold engine

**Files:**
- Create: `src/lib/scaffold.js`
- Test: `tests/lib/scaffold.test.js`

**Interfaces:**
- Consumes: nothing from earlier tasks — generic engine, takes an arbitrary spec array as a parameter.
- Produces:
  - `renderTemplate(content, vars) -> string` — replaces `{{a.b.c}}` tokens by walking `vars`, missing values render as `''`.
  - `scaffoldFromSpec(targetDir, spec, { templatesDir, skillReferencesDir, vars }) -> Promise<void>` — for each `{ dir, subdirs?, files? }` entry, creates `targetDir/dir` and its `subdirs`, and writes each file (string name → read from `templatesDir/dir/name`; `{name, source:'skill'}` → read from `skillReferencesDir/name`), rendered through `renderTemplate`.

This is the reusable mechanism; Task 8 supplies the real Creative & Marketing OS spec and template content.

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderTemplate, scaffoldFromSpec } from '../../src/lib/scaffold.js';

test('renderTemplate substitutes nested paths and blanks missing values', () => {
  const result = renderTemplate('Olá {{client.name}}, site: {{client.website}}', {
    client: { name: 'Acme' },
  });
  assert.equal(result, 'Olá Acme, site: ');
});

test('scaffoldFromSpec creates dirs, subdirs, and renders both template and skill-sourced files', async () => {
  const templatesDir = await mkdtemp(join(tmpdir(), 'creatio-os-templates-'));
  const skillReferencesDir = await mkdtemp(join(tmpdir(), 'creatio-os-skillrefs-'));
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-target-'));

  await mkdir(join(templatesDir, 'greeting'), { recursive: true });
  await writeFile(join(templatesDir, 'greeting', 'hello.md'), 'Olá {{client.name}}');
  await writeFile(join(skillReferencesDir, 'quote.md'), 'Fixture quote');

  const spec = [
    { dir: 'greeting', files: ['hello.md'] },
    { dir: 'quotes', files: [{ name: 'quote.md', source: 'skill' }] },
    { dir: 'channels', subdirs: ['instagram', 'other'], files: [] },
  ];

  await scaffoldFromSpec(target, spec, {
    templatesDir,
    skillReferencesDir,
    vars: { client: { name: 'Acme' } },
  });

  assert.equal(await readFile(join(target, 'greeting', 'hello.md'), 'utf-8'), 'Olá Acme');
  assert.equal(await readFile(join(target, 'quotes', 'quote.md'), 'utf-8'), 'Fixture quote');
  assert.ok((await stat(join(target, 'channels', 'instagram'))).isDirectory());
  assert.ok((await stat(join(target, 'channels', 'other'))).isDirectory());
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/scaffold.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/scaffold.js'`

- [ ] **Step 3: Write `src/lib/scaffold.js`**

```js
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function renderTemplate(content, vars) {
  return content.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
    const value = path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), vars);
    return value == null ? '' : String(value);
  });
}

export async function scaffoldFromSpec(targetDir, spec, { templatesDir, skillReferencesDir, vars }) {
  for (const entry of spec) {
    const dirPath = join(targetDir, entry.dir);
    await mkdir(dirPath, { recursive: true });

    for (const sub of entry.subdirs ?? []) {
      await mkdir(join(dirPath, sub), { recursive: true });
    }

    for (const file of entry.files ?? []) {
      const name = typeof file === 'string' ? file : file.name;
      const source = typeof file === 'string' ? 'template' : (file.source ?? 'template');
      const sourcePath = source === 'skill'
        ? join(skillReferencesDir, name)
        : join(templatesDir, entry.dir, name);

      const raw = await readFile(sourcePath, 'utf-8');
      await writeFile(join(dirPath, name), renderTemplate(raw, vars), 'utf-8');
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/scaffold.test.js`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/scaffold.js tests/lib/scaffold.test.js
git commit -m "$(cat <<'EOF'
Add generic scaffold engine (spec-driven folder/file creation)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 8: Creative & Marketing OS content

**Files:**
- Create: `src/templates/brand/README.md`, `context.md`, `positioning.md`, `audience.md`, `voice.md`, `messaging.md`
- Create: `src/templates/strategy/README.md`, `objectives.md`, `marketing-strategy.md`, `communication-strategy.md`, `content-pillars.md`
- Create: `src/templates/marketing/README.md`
- Create: `src/templates/communication/README.md`
- Create: `src/templates/channels/README.md`
- Create: `src/templates/design-system/README.md`, `foundations.md`, `colors.md`, `typography.md`, `composition.md`, `photography.md`, `visual-language.md`
- Create: `src/templates/references/README.md`
- Create: `src/templates/moodboards/README.md`, `moodboard-template.md`
- Create: `src/templates/assets/README.md`
- Create: `src/templates/campaigns/README.md`
- Create: `src/templates/projects/README.md`
- Create: `src/templates/analytics/README.md`
- Create: `src/templates/memory/README.md`
- Create: `src/templates/knowledge/README.md`
- Create: `src/templates/standards/README.md`
- Create: `src/templates/workflows/README.md`
- Create: `src/templates/templates/README.md`
- Create: `src/lib/creativeMarketingOsSpec.js`
- Test: `tests/lib/creativeMarketingOsSpec.test.js`

**Interfaces:**
- Consumes: `scaffoldFromSpec` from `src/lib/scaffold.js` (Task 7); reads `resources/skills/claude/creatio-studio/references/*` from Task 5 for the 3 skill-sourced files.
- Produces: `CREATIVE_MARKETING_OS_SPEC` (array, the 17-folder spec) and `scaffoldCreativeMarketingOS(targetDir, { client, templatesDir, skillReferencesDir }) -> Promise<void>`, consumed by Task 10's orchestrator and by Task 9's `finalCheck.js`.

- [ ] **Step 1: Create the 6 `brand/` template files**

`src/templates/brand/README.md`:
```markdown
# Brand

Identidade e posicionamento da marca do cliente: quem ela é, para quem fala, e como se expressa.

- `context.md` — identificação básica do cliente
- `positioning.md` — o que a marca faz, para quem, e o que a diferencia
- `audience.md` — público-alvo detalhado
- `voice.md` — tom de voz: como a marca fala e o que evitar
- `messaging.md` — pilares de mensagem e frases-chave

Preencher antes de produzir qualquer entregável para este cliente.
```

`src/templates/brand/context.md`:
```markdown
# Contexto do Cliente

- **Nome do cliente/empresa:** {{client.name}}
- **Marca principal:** {{client.brand}}
- **Segmento/nicho:** {{client.industry}}
- **Site:** {{client.website}}
- **Instagram:** {{client.social.instagram}}
- **LinkedIn:** {{client.social.linkedin}}
- **Facebook:** {{client.social.facebook}}
```

`src/templates/brand/positioning.md`:
```markdown
# Posicionamento

- **O que o cliente faz, em uma frase:**
- **Para quem ele vende (público-alvo específico, não genérico):**
- **O que o torna diferente dos concorrentes do nicho:**
- **Que autoridade ele já tem hoje (prêmios, tempo de mercado, cases, formação):**
- **Que autoridade ele quer construir (onde quer ser referência em 12-24 meses):**
```

`src/templates/brand/audience.md`:
```markdown
# Público-alvo

- **Quem é o cliente ideal (perfil demográfico/profissional):**
- **Que problema ele tem que o cliente resolve:**
- **Onde esse público está presente (canais, comunidades, eventos):**
- **O que esse público já tentou antes e não funcionou:**
- **O que faria esse público confiar e comprar:**
```

`src/templates/brand/voice.md`:
```markdown
# Tom de voz

- **Como o cliente fala (formal, direto, técnico, provocador, etc.):**
- **Palavras/expressões que ele usa e que devem aparecer no conteúdo:**
- **Palavras/tom que devem ser evitados:**
```

`src/templates/brand/messaging.md`:
```markdown
# Mensagens-chave

- **Pilares de mensagem (2-4 temas centrais que sustentam toda comunicação):**
- **Frase de posicionamento (uma frase que resume a proposta de valor):**
- **Provas e evidências disponíveis (depoimentos, cases, números reais):**
- **Fontes/dados de mercado que o cliente já usa ou confia:**
```

- [ ] **Step 2: Create the 5 `strategy/` template files**

`src/templates/strategy/README.md`:
```markdown
# Strategy

Objetivos comerciais e estratégia de marketing/comunicação do cliente.

- `objectives.md` — metas comerciais e funil atual
- `marketing-strategy.md` — abordagem geral de marketing
- `communication-strategy.md` — abordagem geral de comunicação
- `content-pillars.md` — pilares de conteúdo
```

`src/templates/strategy/objectives.md`:
```markdown
# Objetivos comerciais

- **Meta de prospecção (ex: leads qualificados/mês, tipo de cliente ideal):**
- **Ticket médio / tipo de venda (recorrente, projeto, consultoria):**
- **Funil atual (como o cliente converte hoje, se já converte):**
```

`src/templates/strategy/marketing-strategy.md`:
```markdown
# Estratégia de marketing

- **Canais prioritários e por quê:**
- **Abordagem principal (autoridade, performance, inbound, etc.):**
- **Orçamento e recursos disponíveis:**
- **Métricas que definem sucesso:**
```

`src/templates/strategy/communication-strategy.md`:
```markdown
# Estratégia de comunicação

- **Mensagem central por canal:**
- **Frequência de publicação planejada:**
- **Momentos-chave do calendário do cliente (lançamentos, sazonalidade):**
```

`src/templates/strategy/content-pillars.md`:
```markdown
# Pilares de conteúdo

Liste os 3-5 temas centrais que vão sustentar a produção de conteúdo deste cliente.

1. **Pilar:**
   - Objetivo:
   - Formatos:
2. **Pilar:**
   - Objetivo:
   - Formatos:
```

- [ ] **Step 3: Create the remaining single-file folders' README.md (marketing, communication, channels)**

`src/templates/marketing/README.md`:
```markdown
# Marketing

Planos, campanhas e materiais de marketing do cliente que não pertencem à estratégia de alto nível (ver `strategy/`) nem a uma campanha específica (ver `campaigns/`).
```

`src/templates/communication/README.md`:
```markdown
# Communication

Guidelines e materiais de comunicação do cliente que não pertencem ao tom de voz da marca (ver `brand/voice.md`) nem à estratégia de comunicação (ver `strategy/communication-strategy.md`).
```

`src/templates/channels/README.md`:
```markdown
# Channels

Um subdiretório por canal ativo do cliente (`instagram/`, `facebook/`, `linkedin/`, `other/`). Cada um guarda o histórico e as particularidades daquele canal: formatos que funcionam, horários de melhor engajamento, restrições específicas da plataforma.
```

- [ ] **Step 4: Create the 7 `design-system/` template files**

`src/templates/design-system/README.md`:
```markdown
# Design System

Fundamentos visuais do cliente. Design é parte central do produto da Creatio Studio — esta pasta não deve ser preenchida com decisões que a marca ainda não tomou.

- `foundations.md` — princípios visuais gerais
- `colors.md` — paleta de cores
- `typography.md` — tipografia
- `composition.md` — grid, espaçamento, composição
- `photography.md` — direção de fotografia
- `visual-language.md` — linguagem visual geral (ícones, ilustração, texturas)
```

`src/templates/design-system/foundations.md`:
```markdown
# Fundamentos

- **Princípios visuais definidos pelo cliente (se houver):**
- **Referências de marca que já existem (manual de marca, style guide):**
- **O que NÃO preencher aqui:** decisões visuais que o cliente ainda não tomou. Deixe em branco até haver definição real.
```

`src/templates/design-system/colors.md`:
```markdown
# Cores

- **Paleta primária:**
- **Paleta secundária:**
- **Uso e proporção (onde cada cor aparece):**
- **Contraste e acessibilidade:**
```

`src/templates/design-system/typography.md`:
```markdown
# Tipografia

- **Fonte primária:**
- **Fonte secundária:**
- **Hierarquia (títulos, corpo, legendas):**
- **Licenciamento (onde a fonte está licenciada para uso):**
```

`src/templates/design-system/composition.md`:
```markdown
# Composição

- **Grid e proporções:**
- **Espaçamento padrão:**
- **Regras de layout por formato (feed, stories, carrossel):**
```

`src/templates/design-system/photography.md`:
```markdown
# Fotografia

- **Estilo de fotografia (natural, estúdio, still, lifestyle):**
- **Tratamento de cor/edição:**
- **O que evitar (estilos que não combinam com a marca):**
```

`src/templates/design-system/visual-language.md`:
```markdown
# Linguagem visual

- **Uso de ícones:**
- **Uso de ilustração:**
- **Texturas e padrões:**
- **Elementos gráficos recorrentes:**
```

- [ ] **Step 5: Create `references/README.md`**

`src/templates/references/README.md`:
```markdown
# References

Curadoria de referências visuais e de mercado do cliente, organizada por tipo:

- `graphic/` — referências gráficas gerais
- `photography/` — referências de fotografia
- `typography/` — referências de tipografia
- `editorial/` — referências editoriais (revistas, layouts, publicações)
- `social/` — referências de redes sociais
- `campaigns/` — referências de campanhas (do cliente ou de mercado)
- `competitors/` — o que os concorrentes do nicho estão fazendo
```

- [ ] **Step 6: Create the 2 `moodboards/` template files**

`src/templates/moodboards/README.md`:
```markdown
# Moodboards

Cada moodboard é um exercício de curadoria intencional, não uma pasta solta de imagens. Duplique `moodboard-template.md` para cada moodboard novo (ex.: `lancamento-q1.md`) e preencha os campos antes de reunir as referências visuais.
```

`src/templates/moodboards/moodboard-template.md`:
```markdown
# Moodboard: [nome do projeto]

- **Projeto:**
- **Objetivo:**
- **Conceito:**
- **Direção desejada:**
- **Características visuais:**
- **Características a evitar:**
- **Referências selecionadas:**
- **Observações de direção criativa:**
```

- [ ] **Step 7: Create `assets/README.md`**

`src/templates/assets/README.md`:
```markdown
# Assets

Arquivos de marca prontos para uso, organizados por tipo:

- `logos/` — variações do logo (cores, formatos, versões)
- `images/` — imagens de uso corrente (produto, equipe, ambiente)
- `icons/` — ícones da marca ou licenciados para uso
- `fonts-reference/` — referência das fontes usadas (arquivo de fonte, se licenciado, ou link/instruções de licenciamento)
- `other/` — qualquer outro asset que não se encaixe acima
```

- [ ] **Step 8: Create the remaining single-README folders (campaigns, projects, analytics, memory, knowledge)**

`src/templates/campaigns/README.md`:
```markdown
# Campaigns

Uma subpasta por campanha do cliente, com briefing, cronograma e materiais produzidos para aquela campanha específica.
```

`src/templates/projects/README.md`:
```markdown
# Projects

Projetos pontuais do cliente que não são campanhas recorrentes nem parte da operação contínua (ex.: um rebranding, o lançamento de um site).
```

`src/templates/analytics/README.md`:
```markdown
# Analytics

Relatórios e métricas de performance do cliente: resultados de campanhas, crescimento de canais, e aprendizados que devem alimentar a estratégia (`strategy/`).
```

`src/templates/memory/README.md`:
```markdown
# Memory

Memória operacional do squad para este cliente: decisões tomadas, preferências recorrentes dos sócios sobre o que funciona ou não para este cliente específico, e contexto que não deve se perder entre execuções.
```

`src/templates/knowledge/README.md`:
```markdown
# Knowledge

Conhecimento de domínio específico deste cliente ou do seu mercado: glossário do nicho, regulamentações relevantes, particularidades do setor que os agentes precisam saber para não produzir conteúdo genérico.
```

- [ ] **Step 9: Create the README.md for the 3 folders that reuse vendored skill content (standards, workflows, templates)**

`src/templates/standards/README.md`:
```markdown
# Standards

Padrões de qualidade aplicados a todo entregável deste cliente antes de qualquer checkpoint de aprovação humana.

- `checklist-qualidade.md` — checklist de qualidade da Creatio Studio (recurso homologado, ver `resources/skills/claude/creatio-studio` no instalador)
```

`src/templates/workflows/README.md`:
```markdown
# Workflows

Fluxos de trabalho internos recorrentes para este cliente.

- `briefing-diario.md` — briefing diário / radar de tendências (recurso homologado, ver `resources/skills/claude/creatio-studio` no instalador)
```

`src/templates/templates/README.md`:
```markdown
# Templates

Templates de entregáveis reutilizáveis para este cliente.

- `roteiro-autoridade.md` — roteiro de vídeo de autoridade (recurso homologado, ver `resources/skills/claude/creatio-studio` no instalador)
```

- [ ] **Step 10: Write `src/lib/creativeMarketingOsSpec.js`**

```js
import { join } from 'node:path';
import { scaffoldFromSpec } from './scaffold.js';

export const CREATIVE_MARKETING_OS_SPEC = [
  { dir: 'brand', files: ['README.md', 'context.md', 'positioning.md', 'audience.md', 'voice.md', 'messaging.md'] },
  { dir: 'strategy', files: ['README.md', 'objectives.md', 'marketing-strategy.md', 'communication-strategy.md', 'content-pillars.md'] },
  { dir: 'marketing', files: ['README.md'] },
  { dir: 'communication', files: ['README.md'] },
  { dir: 'channels', files: ['README.md'], subdirs: ['instagram', 'facebook', 'linkedin', 'other'] },
  { dir: 'design-system', files: ['README.md', 'foundations.md', 'colors.md', 'typography.md', 'composition.md', 'photography.md', 'visual-language.md'] },
  { dir: 'references', files: ['README.md'], subdirs: ['graphic', 'photography', 'typography', 'editorial', 'social', 'campaigns', 'competitors'] },
  { dir: 'moodboards', files: ['README.md', 'moodboard-template.md'] },
  { dir: 'assets', files: ['README.md'], subdirs: ['logos', 'images', 'icons', 'fonts-reference', 'other'] },
  { dir: 'campaigns', files: ['README.md'] },
  { dir: 'projects', files: ['README.md'] },
  { dir: 'analytics', files: ['README.md'] },
  { dir: 'memory', files: ['README.md'] },
  { dir: 'knowledge', files: ['README.md'] },
  { dir: 'standards', files: ['README.md', { name: 'checklist-qualidade.md', source: 'skill' }] },
  { dir: 'workflows', files: ['README.md', { name: 'briefing-diario.md', source: 'skill' }] },
  { dir: 'templates', files: ['README.md', { name: 'roteiro-autoridade.md', source: 'skill' }] },
];

export async function scaffoldCreativeMarketingOS(targetDir, { client, templatesDir, skillReferencesDir }) {
  await scaffoldFromSpec(targetDir, CREATIVE_MARKETING_OS_SPEC, {
    templatesDir,
    skillReferencesDir,
    vars: { client },
  });
}
```

- [ ] **Step 11: Write the integration test against the real templates and vendored skill**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC, scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const skillReferencesDir = join(__dirname, '..', '..', 'resources', 'skills', 'claude', 'creatio-studio', 'references');

const client = {
  name: 'Acme',
  brand: 'Acme Co',
  industry: 'Varejo',
  website: 'https://acme.com',
  social: { instagram: '@acme', linkedin: 'acme-co', facebook: 'acmeco' },
};

test('scaffoldCreativeMarketingOS creates all 17 top-level folders', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    const s = await stat(join(target, entry.dir));
    assert.ok(s.isDirectory(), `${entry.dir}/ should exist`);
  }
});

test('scaffoldCreativeMarketingOS creates the channels/references/assets subdirectories', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  for (const sub of ['instagram', 'facebook', 'linkedin', 'other']) {
    assert.ok((await stat(join(target, 'channels', sub))).isDirectory());
  }
  for (const sub of ['graphic', 'photography', 'typography', 'editorial', 'social', 'campaigns', 'competitors']) {
    assert.ok((await stat(join(target, 'references', sub))).isDirectory());
  }
  for (const sub of ['logos', 'images', 'icons', 'fonts-reference', 'other']) {
    assert.ok((await stat(join(target, 'assets', sub))).isDirectory());
  }
});

test('brand/context.md is rendered with the real client data', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const content = await readFile(join(target, 'brand', 'context.md'), 'utf-8');
  assert.match(content, /Acme Co/);
  assert.match(content, /Varejo/);
  assert.match(content, /@acme/);
});

test('standards/checklist-qualidade.md matches the vendored skill reference file verbatim', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const scaffolded = await readFile(join(target, 'standards', 'checklist-qualidade.md'), 'utf-8');
  const source = await readFile(join(skillReferencesDir, 'checklist-qualidade.md'), 'utf-8');
  assert.equal(scaffolded, source);
});

test('moodboards/moodboard-template.md has the 8 required fields', async () => {
  const target = await mkdtemp(join(tmpdir(), 'creatio-os-cmos-'));
  await scaffoldCreativeMarketingOS(target, { client, templatesDir, skillReferencesDir });

  const content = await readFile(join(target, 'moodboards', 'moodboard-template.md'), 'utf-8');
  for (const field of ['Projeto', 'Objetivo', 'Conceito', 'Direção desejada', 'Características visuais', 'Características a evitar', 'Referências selecionadas', 'Observações de direção criativa']) {
    assert.match(content, new RegExp(field));
  }
});
```

- [ ] **Step 12: Run the test to verify it passes**

Run: `node --test tests/lib/creativeMarketingOsSpec.test.js`
Expected: PASS (5 tests)

- [ ] **Step 13: Commit**

```bash
git add src/templates src/lib/creativeMarketingOsSpec.js tests/lib/creativeMarketingOsSpec.test.js
git commit -m "$(cat <<'EOF'
Add Creative & Marketing OS content: 17 folders, kebab-case, full spec

Reuses vendored creatio-studio reference files for
standards/checklist-qualidade.md, workflows/briefing-diario.md and
templates/roteiro-autoridade.md instead of duplicating their content.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 9: OpenSquad integration

**Files:**
- Create: `src/lib/opensquad.js`
- Test: `tests/lib/opensquad.test.js`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  - `runOpenSquadInit(targetDir, { spawnFn }?) -> Promise<{success: boolean, exitCode?: number, error?: string}>` — spawns `npx opensquad init` with `stdio: 'inherit'` in `targetDir`. `spawnFn` defaults to `node:child_process`'s `spawn`, injectable for tests.
  - `validateOpenSquadInit(targetDir) -> Promise<{valid: true, version: string} | {valid: false, reason: string}>` — reads `targetDir/_opensquad/.opensquad-version`. This file's existence and content is how the real `opensquad init` marks a target as initialized (confirmed by reading the published `opensquad@0.1.15` source).

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runOpenSquadInit, validateOpenSquadInit } from '../../src/lib/opensquad.js';

function fakeSpawn({ closeCode = null, emitError = null } = {}) {
  return () => {
    const child = new EventEmitter();
    process.nextTick(() => {
      if (emitError) child.emit('error', emitError);
      else child.emit('close', closeCode);
    });
    return child;
  };
}

test('runOpenSquadInit resolves success:true on exit code 0', async () => {
  const result = await runOpenSquadInit('/tmp/whatever', { spawnFn: fakeSpawn({ closeCode: 0 }) });
  assert.deepEqual(result, { success: true, exitCode: 0 });
});

test('runOpenSquadInit resolves success:false on non-zero exit code', async () => {
  const result = await runOpenSquadInit('/tmp/whatever', { spawnFn: fakeSpawn({ closeCode: 1 }) });
  assert.deepEqual(result, { success: false, exitCode: 1 });
});

test('runOpenSquadInit resolves success:false when the process errors (e.g. npx not found)', async () => {
  const result = await runOpenSquadInit('/tmp/whatever', {
    spawnFn: fakeSpawn({ emitError: new Error('spawn npx ENOENT') }),
  });
  assert.equal(result.success, false);
  assert.match(result.error, /ENOENT/);
});

test('validateOpenSquadInit returns valid:true with the version when the marker file exists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-osq-'));
  await mkdir(join(dir, '_opensquad'), { recursive: true });
  await writeFile(join(dir, '_opensquad', '.opensquad-version'), '0.1.15\n');

  const result = await validateOpenSquadInit(dir);
  assert.deepEqual(result, { valid: true, version: '0.1.15' });
});

test('validateOpenSquadInit returns valid:false when the marker file is missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-osq-'));
  const result = await validateOpenSquadInit(dir);
  assert.equal(result.valid, false);
  assert.equal(result.reason, 'version-file-missing');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/opensquad.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/opensquad.js'`

- [ ] **Step 3: Write `src/lib/opensquad.js`**

```js
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export function runOpenSquadInit(targetDir, { spawnFn = spawn } = {}) {
  return new Promise((resolve) => {
    const child = spawnFn('npx', ['opensquad', 'init'], { cwd: targetDir, stdio: 'inherit' });

    child.on('error', (err) => {
      resolve({ success: false, error: err.message });
    });

    child.on('close', (code) => {
      resolve({ success: code === 0, exitCode: code });
    });
  });
}

export async function validateOpenSquadInit(targetDir) {
  const versionPath = join(targetDir, '_opensquad', '.opensquad-version');
  try {
    const content = await readFile(versionPath, 'utf-8');
    const version = content.trim();
    if (!version) return { valid: false, reason: 'empty-version-file' };
    return { valid: true, version };
  } catch (err) {
    if (err.code === 'ENOENT') return { valid: false, reason: 'version-file-missing' };
    throw err;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/opensquad.test.js`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/opensquad.js tests/lib/opensquad.test.js
git commit -m "$(cat <<'EOF'
Add OpenSquad spawn wrapper and post-init validation

Validation reads _opensquad/.opensquad-version, the marker file
opensquad init itself uses to detect re-initialization (confirmed by
reading the published opensquad@0.1.15 source).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 10: Init orchestrator, CLI wiring, and README

**Files:**
- Create: `src/lib/finalCheck.js`
- Create: `src/lib/nextSteps.js`
- Create: `src/commands/init.js`
- Modify: `bin/creatio-os.js`
- Create: `README.md`
- Test: `tests/lib/finalCheck.test.js`
- Test: `tests/lib/nextSteps.test.js`
- Test: `tests/commands/init.test.js`

**Interfaces:**
- Consumes: every module from Tasks 2–9 (`manifest.js`, `directoryState.js`, `wizard.js`, `creativeMarketingOsSpec.js`, `skills.js`, `opensquad.js`).
- Produces: `runInit(targetDir, options) -> Promise<{status: 'ready'|'incomplete'|'already-initialized', issues?: string[]}>`, wired into the CLI as `creatio-os init`.

- [ ] **Step 1: Write the failing test for `finalCheck.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManifest, markReady, writeManifest } from '../../src/lib/manifest.js';
import { CREATIVE_MARKETING_OS_SPEC, scaffoldCreativeMarketingOS } from '../../src/lib/creativeMarketingOsSpec.js';
import { runFinalValidation } from '../../src/lib/finalCheck.js';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const skillReferencesDir = join(__dirname, '..', '..', 'resources', 'skills', 'claude', 'creatio-studio', 'references');

const client = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };

async function buildReadyProject(dir) {
  await scaffoldCreativeMarketingOS(dir, { client, templatesDir, skillReferencesDir });
  await mkdir(join(dir, '.claude', 'skills', 'creatio-studio'), { recursive: true });
  await writeFile(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'), '---\nname: creatio-studio\nversion: 1.0.0\n---\n');
  const manifest = markReady(createManifest({ installerVersion: '0.1.0', client }), {
    opensquadVersion: '0.1.15',
    skills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });
  await writeManifest(dir, manifest);
}

test('runFinalValidation reports ok:true for a fully-scaffolded ready project', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);

  const result = await runFinalValidation(dir);
  assert.deepEqual(result, { ok: true, issues: [] });
});

test('runFinalValidation reports a missing top-level folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, 'brand'), { recursive: true, force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes('brand/')));
});

test('runFinalValidation reports a missing manifest', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-final-'));
  await buildReadyProject(dir);
  await rm(join(dir, '.creatio-os.json'), { force: true });

  const result = await runFinalValidation(dir);
  assert.equal(result.ok, false);
  assert.ok(result.issues.includes('manifesto ausente'));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/lib/finalCheck.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/finalCheck.js'`

- [ ] **Step 3: Write `src/lib/finalCheck.js`**

```js
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { CREATIVE_MARKETING_OS_SPEC } from './creativeMarketingOsSpec.js';
import { readManifest } from './manifest.js';

export async function runFinalValidation(targetDir) {
  const issues = [];

  for (const entry of CREATIVE_MARKETING_OS_SPEC) {
    try {
      await access(join(targetDir, entry.dir));
    } catch {
      issues.push(`pasta ausente: ${entry.dir}/`);
    }
  }

  const manifest = await readManifest(targetDir);
  if (!manifest) {
    issues.push('manifesto ausente');
  } else if (manifest.status !== 'ready') {
    issues.push(`manifesto com status inesperado: ${manifest.status}`);
  }

  try {
    await access(join(targetDir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));
  } catch {
    issues.push('.claude/skills/creatio-studio/SKILL.md ausente');
  }

  return { ok: issues.length === 0, issues };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/lib/finalCheck.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Write the failing test for `nextSteps.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNextStepsMessage } from '../../src/lib/nextSteps.js';

test('buildNextStepsMessage mentions client, opensquad version, and installed skills', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: { 'creatio-studio': '1.0.0' }, opensquad: {} },
  });

  assert.match(message, /Acme Co/);
  assert.match(message, /0\.1\.15/);
  assert.match(message, /creatio-studio/);
});

test('buildNextStepsMessage handles no installed claude skills gracefully', () => {
  const message = buildNextStepsMessage({
    client: { name: 'Acme', brand: 'Acme Co' },
    opensquadVersion: '0.1.15',
    installedSkills: { claude: {}, opensquad: {} },
  });

  assert.match(message, /nenhuma/);
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `node --test tests/lib/nextSteps.test.js`
Expected: FAIL — `Cannot find module '../../src/lib/nextSteps.js'`

- [ ] **Step 7: Write `src/lib/nextSteps.js`**

```js
export function buildNextStepsMessage({ client, opensquadVersion, installedSkills }) {
  const claudeSkills = Object.keys(installedSkills?.claude ?? {});

  return [
    '',
    `✅ Ambiente pronto para ${client.name} (${client.brand}).`,
    '',
    'Criado:',
    '  - Creative & Marketing OS (17 pastas)',
    `  - OpenSquad v${opensquadVersion}`,
    claudeSkills.length
      ? `  - Skills Claude: ${claudeSkills.join(', ')}`
      : '  - Skills Claude: nenhuma',
    '',
    'Próximos passos:',
    '  1. Abra esta pasta no Claude Code.',
    '  2. Preencha brand/context.md, brand/positioning.md e brand/voice.md com dados reais do cliente.',
    '  3. Rode /opensquad para conhecer os squads disponíveis.',
    '',
  ].join('\n');
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `node --test tests/lib/nextSteps.test.js`
Expected: PASS (2 tests)

- [ ] **Step 9: Write the failing test for the `runInit` orchestrator**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runInit } from '../../src/commands/init.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'src', 'templates');
const skillsSourceDir = join(__dirname, '..', '..', 'resources', 'skills');

const fakeClient = { name: 'Acme', brand: 'Acme Co', industry: 'Varejo', website: '', social: { instagram: '', linkedin: '', facebook: '' } };
const silentLogger = { log: () => {}, error: () => {} };

function baseOptions(overrides = {}) {
  return {
    installerVersion: '0.1.0',
    templatesDir,
    skillsSourceDir,
    wizard: async () => fakeClient,
    logger: silentLogger,
    ...overrides,
  };
}

test('runInit: fresh directory, successful OpenSquad, ends ready with all artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  await access(join(dir, 'brand', 'context.md'));
  await access(join(dir, '.claude', 'skills', 'creatio-studio', 'SKILL.md'));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'ready');
  assert.equal(manifest.opensquad.version, '0.1.15');
  assert.equal(manifest.client.name, 'Acme');
});

test('runInit: OpenSquad exit failure leaves status incomplete and creates no Creative & Marketing OS folders', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('should not be called on exit failure'); },
  }));

  assert.equal(result.status, 'incomplete');
  await assert.rejects(access(join(dir, 'brand')));

  const manifest = JSON.parse(await readFile(join(dir, '.creatio-os.json'), 'utf-8'));
  assert.equal(manifest.status, 'incomplete');
  assert.equal(manifest.client.name, 'Acme');
});

test('runInit: OpenSquad exits 0 but validation marker is missing also leaves status incomplete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  const result = await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: false, reason: 'version-file-missing' }),
  }));

  assert.equal(result.status, 'incomplete');
  await assert.rejects(access(join(dir, 'brand')));
});

test('runInit: resume skips the wizard and reuses the stored client', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));
  let wizardCalls = 0;

  await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => ({ success: false, exitCode: 1 }),
    openSquadValidate: async () => { throw new Error('unreachable'); },
  }));
  assert.equal(wizardCalls, 1);

  const result = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  assert.equal(result.status, 'ready');
  assert.equal(wizardCalls, 1, 'wizard must not be called again on resume');
});

test('runInit: already-ready directory aborts without touching anything', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-init-'));

  await runInit(dir, baseOptions({
    openSquadRun: async () => ({ success: true, exitCode: 0 }),
    openSquadValidate: async () => ({ valid: true, version: '0.1.15' }),
  }));

  let wizardCalls = 0;
  const result = await runInit(dir, baseOptions({
    wizard: async () => { wizardCalls += 1; return fakeClient; },
    openSquadRun: async () => { throw new Error('should not run OpenSquad again'); },
  }));

  assert.equal(result.status, 'already-initialized');
  assert.equal(wizardCalls, 0);
});
```

- [ ] **Step 10: Run test to verify it fails**

Run: `node --test tests/commands/init.test.js`
Expected: FAIL — `Cannot find module '../../src/commands/init.js'`

- [ ] **Step 11: Write `src/commands/init.js`**

```js
import { join } from 'node:path';
import { resolveDirectoryState } from '../lib/directoryState.js';
import { runWizard } from '../lib/wizard.js';
import { createManifest, markReady, writeManifest } from '../lib/manifest.js';
import { runOpenSquadInit, validateOpenSquadInit } from '../lib/opensquad.js';
import { scaffoldCreativeMarketingOS } from '../lib/creativeMarketingOsSpec.js';
import { installSkills } from '../lib/skills.js';
import { runFinalValidation } from '../lib/finalCheck.js';
import { buildNextStepsMessage } from '../lib/nextSteps.js';

export async function runInit(targetDir, {
  installerVersion,
  templatesDir,
  skillsSourceDir,
  wizard = runWizard,
  openSquadRun = runOpenSquadInit,
  openSquadValidate = validateOpenSquadInit,
  logger = console,
} = {}) {
  const state = await resolveDirectoryState(targetDir);

  if (state.mode === 'already-initialized') {
    logger.log('Este diretório já foi inicializado (.creatio-os.json tem status "ready").');
    return { status: 'already-initialized' };
  }

  let manifest;
  if (state.mode === 'resume') {
    manifest = state.manifest;
    logger.log(`Retomando inicialização incompleta para ${manifest.client.name}.`);
  } else {
    const client = await wizard();
    manifest = createManifest({ installerVersion, client });
  }

  const opensquadResult = await openSquadRun(targetDir);
  const validation = opensquadResult.success
    ? await openSquadValidate(targetDir)
    : { valid: false, reason: 'exit-code' };

  if (!validation.valid) {
    await writeManifest(targetDir, manifest);
    logger.error(
      `Falha ao inicializar o OpenSquad (${validation.reason}). ` +
      'O ambiente ficou marcado como incompleto. Rode "creatio-os init" novamente para tentar de novo.'
    );
    return { status: 'incomplete' };
  }

  await scaffoldCreativeMarketingOS(targetDir, {
    client: manifest.client,
    templatesDir,
    skillReferencesDir: join(skillsSourceDir, 'claude', 'creatio-studio', 'references'),
  });

  const installedSkills = await installSkills(targetDir, skillsSourceDir);

  const readyManifest = markReady(manifest, {
    opensquadVersion: validation.version,
    skills: installedSkills,
  });
  await writeManifest(targetDir, readyManifest);

  const check = await runFinalValidation(targetDir);
  if (!check.ok) {
    logger.error(`Validação final encontrou pendências: ${check.issues.join('; ')}`);
  }

  logger.log(buildNextStepsMessage({
    client: manifest.client,
    opensquadVersion: validation.version,
    installedSkills,
  }));

  return { status: 'ready', issues: check.issues };
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `node --test tests/commands/init.test.js`
Expected: PASS (5 tests)

- [ ] **Step 13: Wire `init` into `bin/creatio-os.js`**

Replace the full contents of `bin/creatio-os.js` with:

```js
#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Command } from 'commander';
import { runInit } from '../src/commands/init.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));

const program = new Command();
program
  .name('creatio-os')
  .description('CLI interno da Creatio Studio para inicializar ambientes de cliente')
  .version(pkg.version);

program
  .command('init')
  .description('Inicializa o Creative & Marketing OS e o OpenSquad na pasta atual')
  .action(async () => {
    const result = await runInit(process.cwd(), {
      installerVersion: pkg.version,
      templatesDir: join(__dirname, '..', 'src', 'templates'),
      skillsSourceDir: join(__dirname, '..', 'resources', 'skills'),
    });

    if (result.status !== 'ready') {
      process.exitCode = 1;
    }
  });

program.parse(process.argv);
```

- [ ] **Step 14: Run the full test suite**

Run: `npm test`
Expected: PASS — all tests across every task pass together.

- [ ] **Step 15: Write `README.md`**

```markdown
# creatio-os

CLI interno da Creatio Studio. Transforma uma pasta vazia num ambiente de
cliente completo: OpenSquad inicializado + estrutura do Creative &
Marketing OS + skills homologadas.

## Uso

```bash
npm link   # disponibiliza `creatio-os` globalmente durante o desenvolvimento

mkdir nome-do-cliente
cd nome-do-cliente
creatio-os init
```

O wizard pede nome do cliente, marca, segmento/nicho, site e redes sociais
(essas três últimas opcionais). Em seguida ele roda `npx opensquad init`
(interativo, pode levar minutos) e, só depois de confirmar que o OpenSquad
inicializou corretamente, cria as 17 pastas do Creative & Marketing OS e
instala as skills homologadas em `.claude/skills/`.

Se o `npx opensquad init` falhar, o ambiente fica marcado como
`incomplete` em `.creatio-os.json` e nada do Creative & Marketing OS é
criado. Rode `creatio-os init` novamente na mesma pasta para tentar de
novo — o wizard não é refeito.

## Desenvolvimento

```bash
npm install
npm test
```

Ver `docs/superpowers/specs/2026-08-26-creatio-os-installer-design.md`
para o design completo.
```

- [ ] **Step 16: Commit**

```bash
git add src/lib/finalCheck.js src/lib/nextSteps.js src/commands/init.js bin/creatio-os.js README.md \
        tests/lib/finalCheck.test.js tests/lib/nextSteps.test.js tests/commands/init.test.js
git commit -m "$(cat <<'EOF'
Wire up creatio-os init: full 9-step orchestrator + CLI + README

Implements the spec's exact ordering (validate dir, wizard, OpenSquad,
validate OpenSquad, scaffold, install skills, manifest, final check,
next steps), with resume-on-failure and abort-if-already-ready.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 17: Manual verification**

This is the one path automated tests can't cover — real `@inquirer/prompts` interaction and a real `npx opensquad init` subprocess (network + `npm install` + Playwright browser download, can take minutes).

Run: `npm link`, then in a scratch directory:

```bash
mkdir /tmp/creatio-os-manual-test && cd /tmp/creatio-os-manual-test
creatio-os init
```

Expected: wizard prompts appear; OpenSquad's own prompts (language, IDEs) appear and complete; afterwards all 17 folders exist, `.claude/skills/creatio-studio/SKILL.md` exists, `.creatio-os.json` has `status: "ready"`. Then re-run `creatio-os init` in the same folder and confirm it aborts with the "already initialized" message.

Optionally verify the failure path by interrupting the network before the OpenSquad step, confirming `.creatio-os.json` has `status: "incomplete"` and no Creative & Marketing OS folders were created, then restoring the network and re-running to confirm it resumes without re-asking the wizard.

---

## Self-Review Notes

- **Spec coverage:** all 12 sections of the design doc map to a task — folder naming/subtrees (Task 8), skills split (Tasks 5–6), 9-step order (Task 10), OpenSquad failure handling (Tasks 9–10), manifest shape (Task 2), wizard fields (Task 4), moodboard template (Task 8), out-of-scope items are simply not built.
- **Placeholder scan:** no task step says "add error handling" or "similar to Task N" without code — every step ships the literal file content or command.
- **Type/signature consistency:** `Client` shape (`name, brand, industry, website, social:{instagram,linkedin,facebook}`) is identical across `wizard.js`, `manifest.js`, and the template's `{{client.*}}` tokens. `installSkills`'s `{claude, opensquad}` return shape matches `manifest.skills` and `markReady`'s expected `skills` argument. `runInit`'s injectable `openSquadRun`/`openSquadValidate` names match `opensquad.js`'s exports.

---

## Post-Implementation Amendments (Final Review Fix Wave)

Applied after the whole-branch final review, before merge. See the updated
spec (`docs/superpowers/specs/2026-08-26-creatio-os-installer-design.md`)
for the authoritative current behavior. Summary of what changed vs. the
original Task 8/10 design above:

- Added `src/lib/preflight.js` — a collision check between what
  creatio-os is about to write and what already exists in the target
  directory, gating the `fresh` path before the wizard runs.
- `runInit`'s step order changed: final validation now runs BEFORE the
  manifest is marked `ready` (previously ready was written first, then
  validated after — a validation failure could leave a `ready` manifest
  the tooling itself couldn't repair).
- OpenSquad failure reporting now distinguishes spawn failure, non-zero
  exit, and post-success marker-file problems, each with its own message,
  instead of collapsing all non-success cases into one generic reason.
- `readManifest` now distinguishes corrupt JSON from other I/O errors and
  guides the operator to review/restore/rename the manifest — never to
  delete it, and the tool never deletes it automatically.
- `bin/creatio-os.js` now catches unexpected exceptions at the entrypoint
  instead of letting them surface as raw stack traces.

---

## Post-Implementation Amendments (v0.1.1 — Claude Code Integration Gate)

A local pilot (`npm link`) surfaced a gap: OpenSquad's own interactive
wizard lets the operator pick which IDEs to configure, and it was
possible to complete `creatio-os init` — reaching `status: "ready"` —
with OpenSquad installed only for Antigravity, never for Claude Code.
Claude Code is required for Creatio OS's main flow in the v0.1.x line.
Applied without touching OpenSquad internals: no `_ides`/`_skipPrompts`,
no copying OpenSquad's own templates, no changes to `_opensquad/core`.

- **Pre-run notice** (`buildOpenSquadIdeNotice` in `src/lib/opensquad.js`):
  printed right before every `npx opensquad init` invocation (fresh,
  resume, and repair), telling the operator that OpenSquad will ask which
  IDEs to configure, that Claude Code must be checked, and that other
  IDEs may be checked too. The checkbox itself is never automated.
- **Reusable IDE detection** (`detectOpenSquadIdes` in
  `src/lib/opensquad.js`): reads only real filesystem artifacts in the
  client project — `.claude/skills/opensquad/SKILL.md` with front-matter
  `name: opensquad` for `claude-code`, and both
  `.agent/rules/opensquad.md` + `.agent/workflows/opensquad.md` for
  `antigravity`. `validateClaudeCodeIntegration` wraps it to require
  `claude-code` specifically, and is the single source of truth reused by
  `runInit`'s gate, `runFinalValidation`, and `resolveDirectoryState`.
- **Manifest schema**: `opensquad.version` became
  `opensquad: { version, ides }`, where `ides` holds only the IDEs
  `detectOpenSquadIdes` actually found — never invented from wizard
  answers the installer doesn't read. `markReady` defaults `ides` to `[]`
  for backward-compatible callers.
- **`runInit` gate**: the shared `runAndValidateOpenSquad` helper now
  requires `validateClaudeCodeIntegration` to pass, in addition to the
  existing exit-code and version-file checks, before scaffolding starts.
  A new failure reason, `claude-code-integration-missing`, joins the
  existing three in `describeOpenSquadFailure` — worded operationally
  ("run `creatio-os init` again and check Claude Code"), never exposing
  OpenSquad-internal names or the absence of a public IDE-selection flag.
- **`runFinalValidation`**: gained the same Claude Code check as a fourth
  issue type, so it also works as a standalone audit of an existing
  `"ready"` project (exactly the shape of the pilot's broken directory).
- **Legacy `"ready"` repair path**: `resolveDirectoryState` no longer
  treats every `status: "ready"` manifest as `already-initialized` — it
  re-checks `validateClaudeCodeIntegration` against the live filesystem
  first. A `"ready"` manifest without the integration resolves to a new
  `ready-needs-repair` mode. `runInit` handles it as its own branch,
  deliberately narrower than `resume`: it re-runs only the OpenSquad step
  (via the same `runAndValidateOpenSquad` helper) and, on success,
  rewrites the manifest with the freshly detected `ides` — it never calls
  `scaffoldCreativeMarketingOS` or `installSkills` again, because by
  definition a previously-`"ready"` project already has that content, and
  the operator may have hand-edited it since (`brand/positioning.md`,
  etc.). Re-running the full resume path would have overwritten that
  client-owned work. If the repair attempt still fails,
  `runInit` returns `{ status: 'ready-repair-failed' }` and the on-disk
  manifest is left untouched (still says `"ready"`), so a later run
  re-enters the same repair path rather than falling into the general
  `incomplete`/`resume` handling.
- **Tests**: `tests/lib/opensquad.test.js` covers IDE detection (Claude
  Code only, Antigravity only, both, neither, partial Antigravity
  artifacts, wrong front-matter name) and the new failure message.
  `tests/lib/directoryState.test.js` and `tests/lib/finalCheck.test.js`
  cover the legacy-ready-without-Claude-Code case directly.
  `tests/commands/init.test.js` reproduces the actual pilot scenario end
  to end: a fully scaffolded `"ready"` project with Antigravity-only
  OpenSquad artifacts and a hand-edited `brand/positioning.md`, verifying
  that repair reaches `"ready"` again with `opensquad.ides` including
  `claude-code`, without touching the client's edit, and that a failed
  repair attempt leaves the manifest byte-for-byte untouched.

**Follow-up fix (same v0.1.1, not yet published):** a real pilot run on
`creatio-os-pilot` showed `.creatio-os.json` ending as
`opensquad: { version: "0.1.15" }` — no `ides` key — even though Claude
Code was genuinely configured and working. Root cause: `already-initialized`
(the branch `resolveDirectoryState` returns when `status: "ready"` **and**
`validateClaudeCodeIntegration` already passes) never calls `markReady`/
`writeManifest` — it only ever *read* the manifest. Any manifest that
reaches "Claude Code valid" by a route other than this patch's own
`markReady` call (e.g. an operator running `npx opensquad init` by hand
before ever re-running the patched `creatio-os init`) stays on the
pre-v0.1.1 schema forever. Confirmed by direct reproduction: a legacy
`{version}`-only manifest plus a real `.claude/skills/opensquad/SKILL.md`
on disk reproduced the exact reported output byte-for-byte.
No existing test caught this because every `already-initialized` fixture
built its starting manifest via the current `markReady()` (schema-current
by construction) — none modeled a schema-stale-but-valid manifest, which
is what a real pre-v0.1.1 "ready" project looks like once Claude Code is
fixed by any means.

Fix: `already-initialized` now also compares `state.manifest.opensquad.ides`
against a fresh `detectOpenSquadIdes(targetDir)` read using a new
order-independent `sameIdeSet` helper (`src/lib/opensquad.js`), and — only
when they differ — rewrites just the `opensquad` field via `writeManifest`,
preserving every other field (`client`, `skills`, `createdAt`, etc.)
untouched. OpenSquad itself is never rerun in this branch; this is a
manifest-only, idempotent resync. Covered in `tests/lib/opensquad.test.js`
(`sameIdeSet`, order-independent) and `tests/commands/init.test.js`
(backfill happens without rerunning OpenSquad, all other fields and
client-owned content preserved, idempotent on a second run, no rewrite
when stored order merely differs, resync when a newly-added IDE appears).
