# Claim Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Studio deliverable reaches its human checkpoint with a claim ledger: a deterministic extractor finds every verifiable claim, checks its citation (corpus, dated benchmark register, context docs), and the quality-reviewer judges sufficiency.

**Architecture:** A pure gate in `src/product-operations/claim-verification-gate.js` (FAST precedent: declarative Studio standard ↔ executable gate), a CLI subcommand `creatio-os claims check` in `src/commands/claims.js` registered in `bin/creatio-os.js`, and Studio methodology (Method, Skill, two templates, standard/skill/agent updates). Studio imports no code; the Skill only names the command.

**Tech Stack:** Node ≥ 20 ESM, `commander` 12, `js-yaml`, `node:crypto`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-09-23-claim-verification-design.md`

## Global Constraints

- Work only in the worktree `.worktrees/claim-verification`, branch `feat/claim-verification`. `node_modules` resolves from the repository root; do not install anything.
- Nothing changes under `platform-core/`, `adapters/`, `verticals/`. No executable code under `studio/`.
- Studio `.md`/`.yaml` files: no `adapters/`, `clients/` or `/.claude/` tokens; Skill frontmatter never uses `write_location`, `output_artifact(s)`, `contract_ref`, `state_machine_ref`; `source` is `"studio:skills/<id>"`.
- Templates never contain the literal `state: approved` (architecture regex `/state:\s*approved/`) and must contain a `state: draft` line. Write "passa a `approved`" instead.
- New versions: Method, Skill and both templates `0.1.0-experimental`; `evidence-before-assertion` → `0.5.0-experimental`; `quality-review` → `0.3.0-experimental`. Each bumped file gets a newest-first `changelog` entry with `date: "2026-09-23"` and `issue` pointing to the spec.
- Age rule: `< 60` days `BENCHMARK_FRESH`, `60–119` `BENCHMARK_AGING` (warning), `≥ 120` `BENCHMARK_STALE` (blocks).
- CLI exit codes: `0` nothing blocks, `1` at least one blocking verdict or judgment, `2` usage/I/O error with no ledger written.
- Every phrase a contract test matches sits on ONE source line (tests use single-line regexes).
- Tests: `node --test --test-concurrency=1 <explicit files>`; full suite: `node --test --test-concurrency=1` (no args).
- Baseline before this plan (clean worktree): 2325 tests, 7 failures unrelated to this work — `A1 … repo is on main`, two `calibration preflight …` tests, `captureState returns valid structure`, `complete analyzed evidence …`, `disagreement candidates …`, `git status is captured correctly` (git-state / branch-name / agency calibration tests). They must stay the only failures.
- Commit with explicit paths only; never `git add -A` / `git add .`. Never stage scratch files (`VERDICT_CREATOR_03_FINAL.md`, `check_imports.js`, `cycle-0-result.json`, `fix-composition.js`, `run_foundation_tests.sh`, `tmp_validator.js`, `verdict.txt`, `tests/lib/ai-loop-real-e2e-probe.txt`).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Rulings (made while writing the plan)

- **Ruling:** the gate exports two helpers beyond spec §5.8 — `toIsoDate(value)` (the CLI validates `--as-of` with it) and `claimKey(text)` (the ledger's `claim_keys` map uses it for carry-over). — Why: carry-over by normalized text needs a stable key that survives the 200-char excerpt cut. — Cost if wrong: two extra exports.
- **Ruling:** the ledger frontmatter carries `claim_keys: { clm-NNN: <16-hex> }` in addition to the §5.9 fields. — Why: the excerpt is truncated, so the text alone cannot be re-matched. — Cost if wrong: one frontmatter field to drop.
- **Ruling:** `tests/studio/competitive-analysis.test.js` [7] pins `evidence-before-assertion` to `0.4.0-experimental` and "newest changelog entry = version". Task 5 relaxes it to "changelog records the version" (the pattern of `performance-analysis.test.js` [8]). — Why: the spec mandates 0.5.0; each capability test should assert its own contribution, not freeze the standard. — Cost if wrong: one weaker assertion in an older test.
- **Ruling:** the blocking-codes table of the Skill lists all seven `CLAIM_BLOCKING_CODES` values; the contract test iterates the constant. `BENCHMARK_AGING` is documented as a warning below the table.

## File map

| Task | Create | Modify |
|---|---|---|
| 1 | `src/product-operations/claim-verification-gate.js` (extraction), `tests/studio/claim-verification-gate.test.js` ([1]–[11]) | — |
| 2 | — | gate (verification, judgments, ledger), gate test ([12]–[21]) |
| 3 | `src/commands/claims.js`, `tests/fixtures/claims/*` (5 files), `tests/studio/claims-cli.test.js` | `bin/creatio-os.js` |
| 4 | `studio/methods/claim-verification-discipline.md`, `studio/templates/claim-ledger.template.md`, `studio/templates/benchmark-register.template.md`, `tests/studio/claim-verification.test.js` ([1] [2] [3] [5]) | — |
| 5 | `studio/skills/claim-verification/SKILL.md` | `studio/standards/evidence-before-assertion.md`, `studio/skills/quality-review/SKILL.md`, `studio/agents/quality-reviewer.agent.yaml`, `studio/MANIFEST.yaml`, `tests/studio/competitive-analysis.test.js`, contract test (+[4] [6]–[10]) |
| 6 | — | `docs/superpowers/backlog.md`; full-suite verification |

---

### Task 1: Gate — claim extraction

**Files:**
- Create: `src/product-operations/claim-verification-gate.js`
- Test: `tests/studio/claim-verification-gate.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces (Tasks 2–5 rely on these exact names):
  - `CLAIM_VERDICTS` — frozen `{ CITED, ASSUMPTION_DECLARED, UNSUPPORTED, SOURCE_UNKNOWN, BENCHMARK_UNAPPROVED, BENCHMARK_FRESH, BENCHMARK_AGING, BENCHMARK_STALE }` (values equal keys).
  - `CLAIM_BLOCKING_CODES` — frozen `{ UNSUPPORTED: 'CLAIM_UNSUPPORTED', SOURCE_UNKNOWN: 'CLAIM_SOURCE_UNKNOWN', BENCHMARK_STALE, BENCHMARK_UNAPPROVED, JUDGMENT_INSUFFICIENT: 'CLAIM_JUDGMENT_INSUFFICIENT', LEDGER_STALE: 'CLAIM_LEDGER_STALE', CHECK_ERROR: 'CLAIM_CHECK_ERROR' }`.
  - `CLAIM_JUDGMENTS`, `COMPARISON_TERMS` (17), `GENERALIZATION_TERMS` (19), `BENCHMARK_AGE_DAYS = { aging: 60, stale: 120 }`.
  - `extractClaims(markdown) → [{ id: 'clm-NNN', text, kinds: string[], section, citations: string[], assumption: boolean }]`. Citations are the literal tokens (`src-001`, `brief:x`, `bench:x`, `brand/…`, `tool_id=…`, …) as the gate records them.

- [ ] **Step 1: Write the failing test**

Create `tests/studio/claim-verification-gate.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLAIM_BLOCKING_CODES,
  COMPARISON_TERMS,
  GENERALIZATION_TERMS,
  BENCHMARK_AGE_DAYS,
  extractClaims,
} from '../../src/product-operations/claim-verification-gate.js';

const texts = (md) => extractClaims(md).map((c) => c.text);
const kindsOf = (sentence) => extractClaims(sentence)[0]?.kinds ?? [];

test('[1] constants are frozen and match the spec', () => {
  assert.ok(Object.isFrozen(COMPARISON_TERMS) && Object.isFrozen(GENERALIZATION_TERMS));
  assert.equal(COMPARISON_TERMS.length, 17);
  assert.equal(GENERALIZATION_TERMS.length, 19);
  assert.deepEqual({ ...BENCHMARK_AGE_DAYS }, { aging: 60, stale: 120 });
  assert.equal(CLAIM_BLOCKING_CODES.UNSUPPORTED, 'CLAIM_UNSUPPORTED');
});

test('[2] percent followed by a space fires (DMP v3.31.1 regression)', () => {
  assert.deepEqual(kindsOf('98% dos clientes renovam.'), ['number']);
  assert.deepEqual(kindsOf('Cresceu 12,5 % no trimestre.'), ['number']);
});

test('[3] currency, multiplier, magnitude and bare numerals fire as number', () => {
  for (const s of ['Custa R$ 40 por lead.', 'O ROI foi 3x maior.', 'Alcançamos 3 vezes mais.', 'São 12 mil seguidores.', 'Temos 3 pilares.']) {
    assert.ok(kindsOf(s).includes('number'), s);
  }
});

test('[4] dates, years, versions, list markers, code, quotes and ids do not fire', () => {
  const md = [
    'Publicado em 2026-09-23 e revisado em 23/09/2026.',
    'O plano vale para 2027.',
    'Usamos a versão v1.2 e o pacote 0.5.0 aqui.',
    '1. Primeiro passo sem afirmação.',
    'Rode `npm test 42` agora.',
    'Ele disse "vendemos 90% mais" na reunião.',
    'Ver src-001 e gap-2 e clm-003 e bench:ctr-meta.',
    'Veja https://example.com/relatorio-2025-50 para contexto.',
  ].join('\n\n');
  assert.deepEqual(texts(md), []);
});

test('[5] pt-BR thousands grouping is a number, not a version', () => {
  assert.deepEqual(kindsOf('Foram 1.500.000 impressões.'), ['number']);
});

test('[6] comparison and generalization terms match on word boundaries, accents included', () => {
  assert.deepEqual(kindsOf('Somos líder no segmento.'), ['comparison']);
  assert.deepEqual(kindsOf('O público sempre prefere vídeo.'), ['generalization']);
  assert.deepEqual(texts('Todavia, o texto segue.'), []);
  assert.deepEqual(texts('A liderança é um tema.'), []);
});

test('[7] frontmatter, fenced code, headings and examples are skipped', () => {
  const md = ['---', 'title: 90% de tudo', '---', '# Título com 3 números', '```', 'const a = 42;', '```',
    'Exemplo: 50% dos leads convertem.', 'Um caso (exemplo) com 30% de ganho.', 'Real: 20% de ganho.'].join('\n\n');
  assert.deepEqual(texts(md), ['Real: 20% de ganho.']);
});

test('[8] each citation form is recognized', () => {
  const md = [
    '40% dos posts vêm de src-001.',
    'O CTR médio é 1,2% (bench:ctr-meta-br).',
    'A marca cresceu 20% segundo brief:cb-2026-09.',
    'O ticket médio é R$ 300 (analytics/kpis.md).',
  ].join('\n\n');
  assert.deepEqual(extractClaims(md).map((c) => c.citations.map((x) => x.type)), [['src'], ['bench'], ['brief'], ['context']]);
});

test('[9] a table row is one unit and a Fonte column cites it', () => {
  const md = ['| canal | alcance | fonte |', '|---|---|---|', '| Instagram | 12 mil | src-004 |', '| TikTok | 8 mil | |'].join('\n');
  const claims = extractClaims(md);
  assert.equal(claims.length, 2);
  assert.equal(claims[0].text, 'Instagram | 12 mil | src-004');
  assert.ok(claims[0].citations.some((c) => c.type === 'column'));
  assert.deepEqual(claims[1].citations, []);
});

test('[10] a > Fonte line with tool_id and pulled_at covers number claims of its section only', () => {
  const md = ['## Métricas', '> Fonte: tool_id=ga4 pulled_at=2026-09-20', 'Sessões subiram 18%.', 'Somos o melhor canal.',
    '## Outra', 'Sessões caíram 5%.'].join('\n\n');
  const [a, b, c] = extractClaims(md);
  assert.equal(a.citations[0].type, 'section-fonte');
  assert.deepEqual(b.citations, []);
  assert.deepEqual(c.citations, []);
});

test('[11] assumption heading and label mark the claim', () => {
  const md = ['## Suposições', 'O CPC fica em R$ 2.', '## Plano', 'O CPC cai 10% (suposição).', 'O CPC cai 20%.'].join('\n\n');
  assert.deepEqual(extractClaims(md).map((c) => c.assumption), [true, true, false]);
});

const register = (asOf, state = 'approved') => ({ state, benchmarks: [{ benchmark_id: 'ctr-meta-br', as_of: asOf }] });
const benchClaim = () => extractClaims('O CTR médio é 1,2% (bench:ctr-meta-br).');
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification-gate.test.js`
Expected: FAIL — `Cannot find module …/claim-verification-gate.js`.

- [ ] **Step 3: Write the implementation**

Create `src/product-operations/claim-verification-gate.js` (the `yaml` and `createHash` imports are used by Task 2; keep them):

```js
// Claim Verification Gate
// ============================================================================
// Executable mechanism behind studio/standards/evidence-before-assertion.md
// and studio/methods/claim-verification-discipline.md. Pure functions: no
// disk access, no knowledge of which Skill produced the text. The CLI
// (src/commands/claims.js) does the I/O.
// Spec: docs/superpowers/specs/2026-09-23-claim-verification-design.md
// ============================================================================

import { createHash } from 'node:crypto';
import yaml from 'js-yaml';

export const CLAIM_VERDICTS = Object.freeze({
  CITED: 'CITED',
  ASSUMPTION_DECLARED: 'ASSUMPTION_DECLARED',
  UNSUPPORTED: 'UNSUPPORTED',
  SOURCE_UNKNOWN: 'SOURCE_UNKNOWN',
  BENCHMARK_UNAPPROVED: 'BENCHMARK_UNAPPROVED',
  BENCHMARK_FRESH: 'BENCHMARK_FRESH',
  BENCHMARK_AGING: 'BENCHMARK_AGING',
  BENCHMARK_STALE: 'BENCHMARK_STALE',
});

export const CLAIM_BLOCKING_CODES = Object.freeze({
  UNSUPPORTED: 'CLAIM_UNSUPPORTED',
  SOURCE_UNKNOWN: 'CLAIM_SOURCE_UNKNOWN',
  BENCHMARK_STALE: 'BENCHMARK_STALE',
  BENCHMARK_UNAPPROVED: 'BENCHMARK_UNAPPROVED',
  JUDGMENT_INSUFFICIENT: 'CLAIM_JUDGMENT_INSUFFICIENT',
  LEDGER_STALE: 'CLAIM_LEDGER_STALE',
  CHECK_ERROR: 'CLAIM_CHECK_ERROR',
});

export const CLAIM_JUDGMENTS = Object.freeze({
  SUPPORTED: 'supported',
  INSUFFICIENT: 'insufficient',
  NOT_A_CLAIM: 'not_a_claim',
});

export const COMPARISON_TERMS = Object.freeze([
  'mais que', 'mais do que', 'menos que', 'menos do que', 'maior', 'menor', 'líder',
  'o melhor', 'a melhor', 'o primeiro', 'a primeira', 'único', 'única', 'supera',
  'à frente de', 'vs', 'versus',
]);

export const GENERALIZATION_TERMS = Object.freeze([
  'todo', 'toda', 'todos', 'todas', 'todo mundo', 'sempre', 'nunca', 'normalmente',
  'frequentemente', 'em geral', 'cada ciclo', 'todo mês', 'toda semana', 'tende a',
  'costuma', 'o público', 'os leitores', 'resultado previsível', 'consequência natural',
]);

export const BENCHMARK_AGE_DAYS = Object.freeze({ aging: 60, stale: 120 });

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

const KIND_ORDER = ['number', 'comparison', 'generalization'];
const CONTEXT_ROOTS = ['brand', 'strategy', 'analytics', 'channels', 'design-system'];
const CITATION_COLUMN = /fonte|tool_id|pulled_at/i;

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termsPattern(terms) {
  const alternation = [...terms].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternation})(?![\\p{L}\\p{N}_])`, 'iu');
}

const COMPARISON_RE = termsPattern(COMPARISON_TERMS);
const GENERALIZATION_RE = termsPattern(GENERALIZATION_TERMS);

const PERCENT_RE = /\d+(?:[.,]\d+)?\s?%(?!\w)/u;
const CURRENCY_RE = /(?:R\$|US\$|€|\$)\s?\d/u;
const MULTIPLIER_RE = /\d+(?:[.,]\d+)?\s?(?:x|vezes)(?![\p{L}\p{N}_])/iu;
const MAGNITUDE_RE = /\d+(?:[.,]\d+)?\s?(?:mil|mi|bi|k)(?![\p{L}\p{N}_])/iu;
const BARE_YEAR_RE = /(?<![\d.,])(?:19|20)\d{2}(?![\d%]|[.,]\d)/gu;

// Removes everything that must never count as claim text or as a number:
// code spans, URLs, double-quoted text, identifiers, context paths, dates
// and version strings.
function stripNonClaimText(text) {
  return text
    .replace(/`[^`]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/"[^"]*"|“[^”]*”/g, ' ')
    .replace(/\b(?:src|gap|clm)-\d+\b/g, ' ')
    .replace(/\b(?:bench|brief):[\w.-]+/g, ' ')
    .replace(new RegExp(`(?<![\\w/])(?:${CONTEXT_ROOTS.join('|')})\\/[\\w./-]+`, 'g'), ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.]+Z?)?\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, ' ')
    .replace(/\bv\d+(?:\.\d+)*\b/g, ' ')
    .replace(/\b\d+\.\d+\.\d+(?:-[\w.]+)?\b/g, (m) => (/^\d{1,3}(?:\.\d{3})+$/.test(m) ? m : ' '));
}

function detectKinds(text) {
  const clean = stripNonClaimText(text);
  const kinds = new Set();
  if ([PERCENT_RE, CURRENCY_RE, MULTIPLIER_RE, MAGNITUDE_RE].some((re) => re.test(clean))) {
    kinds.add('number');
  } else if (/\d/.test(clean.replace(BARE_YEAR_RE, ' '))) {
    kinds.add('number');
  }
  if (COMPARISON_RE.test(clean)) kinds.add('comparison');
  if (GENERALIZATION_RE.test(clean)) kinds.add('generalization');
  return KIND_ORDER.filter((k) => kinds.has(k));
}

function inlineCitations(text) {
  const out = [];
  const seen = new Set();
  const add = (type, ref) => {
    if (seen.has(ref)) return;
    seen.add(ref);
    out.push({ type, ref });
  };
  const scan = text.replace(/https?:\/\/\S+/g, ' ');
  for (const m of scan.matchAll(/\bsrc-\d{3,}\b/g)) add('src', m[0]);
  for (const m of scan.matchAll(/\bbrief:[\w.-]*[\w]/g)) add('brief', m[0]);
  for (const m of scan.matchAll(/\bbench:[\w-]*[\w]/g)) add('bench', m[0]);
  const ctx = new RegExp(`(?<![\\w/])(?:${CONTEXT_ROOTS.join('|')})\\/[\\w./-]*[\\w]`, 'g');
  for (const m of scan.matchAll(ctx)) add('context', m[0]);
  return out;
}

function splitCells(row) {
  const cells = row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/);
  return cells.map((c) => c.trim().replace(/\\\|/g, '|'));
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);
}

function splitSentences(paragraph) {
  return paragraph
    .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý0-9"“(\[*_])/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

const LIST_MARKER_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const FENCE_RE = /^\s*(```|~~~)/;
const FONTE_RE = /^\s*>\s*Fonte:/i;

export function extractClaims(markdown) {
  const lines = String(markdown).replace(/\r\n/g, '\n').split('\n');
  const units = [];
  const segmentFonte = [];
  const headings = [];
  let segment = 0;
  let i = 0;
  segmentFonte[0] = false;

  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) i = end + 1;
  }

  const currentSection = () => (headings.length ? headings[headings.length - 1].text : '');
  const underAssumptions = () => headings.some((h) => /suposi[çc][õo]es/i.test(h.text));

  let paragraph = [];
  let paragraphIsExample = false;
  const flushParagraph = () => {
    if (paragraph.length) {
      const joined = paragraph.join(' ').replace(/\s+/g, ' ').trim();
      if (!paragraphIsExample) {
        for (const sentence of splitSentences(joined)) {
          units.push({ text: sentence, segment, section: currentSection(), inAssumptions: underAssumptions(), row: null });
        }
      }
    }
    paragraph = [];
    paragraphIsExample = false;
  };

  let tableHeader = null;
  let inFence = false;

  for (; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE_RE.test(line)) {
      flushParagraph();
      tableHeader = null;
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const heading = line.match(HEADING_RE);
    if (heading) {
      flushParagraph();
      tableHeader = null;
      const level = heading[1].length;
      while (headings.length && headings[headings.length - 1].level >= level) headings.pop();
      headings.push({ level, text: heading[2].trim() });
      segment += 1;
      segmentFonte[segment] = false;
      continue;
    }

    if (FONTE_RE.test(line)) {
      flushParagraph();
      if (/tool_id/i.test(line) && /pulled_at/i.test(line)) segmentFonte[segment] = true;
      continue;
    }

    if (/^\s*\|/.test(line)) {
      flushParagraph();
      if (tableHeader === null) {
        if (i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          tableHeader = splitCells(line);
          i += 1;
          continue;
        }
      }
      const cells = splitCells(line);
      units.push({
        text: cells.join(' | '),
        segment,
        section: currentSection(),
        inAssumptions: underAssumptions(),
        row: { header: tableHeader || [], cells },
      });
      continue;
    }
    tableHeader = null;

    if (!line.trim()) {
      flushParagraph();
      continue;
    }

    if (LIST_MARKER_RE.test(line)) {
      flushParagraph();
      paragraph.push(line.replace(LIST_MARKER_RE, ''));
      paragraphIsExample = /^\s*exemplo:/i.test(line.replace(LIST_MARKER_RE, ''));
      continue;
    }

    const content = line.replace(/^\s*>\s?/, '');
    if (!paragraph.length) paragraphIsExample = /^\s*exemplo:/i.test(content);
    paragraph.push(content);
  }
  flushParagraph();

  const claims = [];
  for (const unit of units) {
    if (/\(exemplo\)/i.test(unit.text) || /^exemplo:/i.test(unit.text)) continue;
    const kinds = detectKinds(unit.text);
    if (!kinds.length) continue;
    const citations = inlineCitations(unit.text);
    if (unit.row) {
      unit.row.header.forEach((h, idx) => {
        const cell = unit.row.cells[idx] ?? '';
        if (CITATION_COLUMN.test(h) && cell.trim()) citations.push({ type: 'column', ref: `${h}: ${cell}` });
      });
    }
    if (segmentFonte[unit.segment] && kinds.length === 1 && kinds[0] === 'number') {
      citations.push({ type: 'section-fonte', ref: '> Fonte (seção)' });
    }
    claims.push({
      id: `clm-${String(claims.length + 1).padStart(3, '0')}`,
      text: unit.text,
      kinds,
      section: unit.section,
      citations,
      assumption: unit.inAssumptions || /\(suposi[çc][ãa]o\)/i.test(unit.text),
    });
  }
  return claims;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification-gate.test.js`
Expected: PASS, 11 tests.

- [ ] **Step 5: Commit**

```bash
git add src/product-operations/claim-verification-gate.js tests/studio/claim-verification-gate.test.js
git commit -m "feat(claims): gate extraction of verifiable claims

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Gate — verification, judgments and ledger

**Files:**
- Modify: `src/product-operations/claim-verification-gate.js` (append after `extractClaims`)
- Modify: `tests/studio/claim-verification-gate.test.js` (replace the import block; append tests [12]–[21])

**Interfaces:**
- Consumes: Task 1 exports.
- Produces (Task 3 relies on these):
  - `toIsoDate(value) → 'YYYY-MM-DD' | null` — accepts a `Date` or a round-trip-valid ISO date string.
  - `verifyClaims(claims, { corpusIds = null /* Set */, register = null /* parsed YAML */, asOf /* ISO */ }) → claims + { verdict, others: string[], note }`; throws `Error('invalid asOf date: …')`.
  - `normalizeClaimText(text)`, `sha256(text) → hex`, `claimKey(text) → 16 hex chars`.
  - `mergeJudgments(claims, previousClaims) → claims + { judgment: 'supported'|'insufficient'|'not_a_claim'|null, reason }` (matches on `.key`).
  - `claimStatus(claim) → { status: 'ok'|'warning'|'blocking'|'not_a_claim', code }`.
  - `summarize(claims) → { claims, blocking, warnings, not_a_claim }`.
  - `renderLedger(claims, meta) → markdown` (meta: `deliverable_ref`, `deliverable_sha256`, `as_of`, `benchmarks_ref`, `corpus_ref`).
  - `parseLedger(markdown) → { meta, claims: [{ id, excerpt, kinds, citations, verdict, judgment, reason, note, key }] }`; throws an `Error` with `code === 'CLAIM_LEDGER_UNPARSABLE'`.

- [ ] **Step 1: Write the failing tests**

In `tests/studio/claim-verification-gate.test.js`, replace the whole `import { … } from '../../src/product-operations/claim-verification-gate.js';` block with:

```js
import {
  CLAIM_VERDICTS as V,
  CLAIM_BLOCKING_CODES,
  COMPARISON_TERMS,
  GENERALIZATION_TERMS,
  BENCHMARK_AGE_DAYS,
  extractClaims,
  verifyClaims,
  mergeJudgments,
  summarize,
  renderLedger,
  parseLedger,
  sha256,
  claimKey,
} from '../../src/product-operations/claim-verification-gate.js';
```

Then append at the end of the file:

```js
test('[12] benchmark age boundaries 59/60/119/120', () => {
  const cases = [['2026-07-26', V.BENCHMARK_FRESH], ['2026-07-25', V.BENCHMARK_AGING], ['2026-05-27', V.BENCHMARK_AGING], ['2026-05-26', V.BENCHMARK_STALE]];
  for (const [asOf, verdict] of cases) {
    const [c] = verifyClaims(benchClaim(), { register: register(asOf), asOf: '2026-09-23' });
    assert.equal(c.verdict, verdict, asOf);
  }
});

test('[13] a YAML Date as_of is accepted', () => {
  const [c] = verifyClaims(benchClaim(), { register: register(new Date('2026-09-01T00:00:00Z')), asOf: '2026-09-23' });
  assert.equal(c.verdict, V.BENCHMARK_FRESH);
  assert.match(c.note, /age=22d/);
});

test('[14] unknown src and bench ids, and missing as_of, give SOURCE_UNKNOWN', () => {
  const claims = extractClaims('40% vêm de src-009.\n\nO CTR é 2% (bench:nao-existe).');
  const out = verifyClaims(claims, { corpusIds: new Set(['src-001']), register: register('2026-09-01'), asOf: '2026-09-23' });
  assert.deepEqual(out.map((c) => c.verdict), [V.SOURCE_UNKNOWN, V.SOURCE_UNKNOWN]);
  const [noDate] = verifyClaims(benchClaim(), { register: { state: 'approved', benchmarks: [{ benchmark_id: 'ctr-meta-br' }] }, asOf: '2026-09-23' });
  assert.equal(noDate.verdict, V.SOURCE_UNKNOWN);
});

test('[15] unapproved register blocks, and precedence lists the others in the note', () => {
  const [c] = verifyClaims(benchClaim(), { register: register('2026-01-01', 'draft'), asOf: '2026-09-23' });
  assert.equal(c.verdict, V.BENCHMARK_UNAPPROVED);
  assert.deepEqual(c.others, [V.BENCHMARK_STALE, V.CITED]);
});

test('[16] UNSUPPORTED without citation; unresolved notes without corpus/register', () => {
  const out = verifyClaims(extractClaims('Vendemos 30% mais.\n\n40% vêm de src-001.\n\nCTR 2% (bench:x).'), { asOf: '2026-09-23' });
  assert.deepEqual(out.map((c) => c.verdict), [V.UNSUPPORTED, V.CITED, V.CITED]);
  assert.equal(out[1].note, 'unresolved: no corpus');
  assert.equal(out[2].note, 'unresolved: no register');
  assert.throws(() => verifyClaims([], { asOf: '2026-02-30' }), /invalid asOf/);
});

test('[17] sha256 and claimKey are stable; claimKey normalizes whitespace and case', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(claimKey('Vendemos  30%\nmais.'), claimKey('vendemos 30% MAIS.'));
});

test('[18] judgments carry over by normalized text; invalid ones are dropped', () => {
  const claims = verifyClaims(extractClaims('Temos 3 pilares.\n\nVendemos 30% mais.'), { asOf: '2026-09-23' });
  const prev = [
    { key: claimKey('temos   3 PILARES.'), judgment: 'not_a_claim', reason: 'contagem interna' },
    { key: claimKey('Vendemos 30% mais.'), judgment: 'not_a_claim', reason: '' },
  ];
  const merged = mergeJudgments(claims, prev);
  assert.deepEqual(merged.map((c) => c.judgment), ['not_a_claim', null]);
  assert.deepEqual(summarize(merged), { claims: 2, blocking: 1, warnings: 0, not_a_claim: 1 });
});

test('[19] insufficient blocks even a cited claim; AGING warns', () => {
  const [c] = verifyClaims(extractClaims('40% vêm de src-001.'), { asOf: '2026-09-23' });
  assert.equal(summarize([{ ...c, judgment: 'insufficient', reason: 'um trecho só' }]).blocking, 1);
  const [aging] = verifyClaims(benchClaim(), { register: register('2026-07-01'), asOf: '2026-09-23' });
  assert.deepEqual(summarize([aging]), { claims: 1, blocking: 0, warnings: 1, not_a_claim: 0 });
});

test('[20] renderLedger → parseLedger round trip', () => {
  const long = `Vendemos 30% mais | com pipe ${'x'.repeat(250)}.`;
  const claims = mergeJudgments(
    verifyClaims(extractClaims(`Temos 3 pilares.\n\n${long}`), { asOf: '2026-09-23' }),
    [{ key: claimKey('Temos 3 pilares.'), judgment: 'not_a_claim', reason: 'contagem interna' }],
  );
  const md = renderLedger(claims, { deliverable_ref: 'plan.md', deliverable_sha256: 'abc', as_of: '2026-09-23' });
  assert.match(md, /^state: draft$/m);
  assert.match(md, /^summary: \{ claims: 2, blocking: 1, warnings: 0, not_a_claim: 1 \}$/m);
  assert.match(md, /^- `clm-002` CLAIM_UNSUPPORTED — /m);
  assert.match(md, /^- `clm-001` — contagem interna$/m);
  const parsed = parseLedger(md);
  assert.equal(parsed.meta.as_of, '2026-09-23');
  assert.equal(parsed.meta.benchmarks_ref, null);
  assert.deepEqual(parsed.claims.map((c) => [c.id, c.verdict, c.judgment, c.reason]), [
    ['clm-001', V.UNSUPPORTED, 'not_a_claim', 'contagem interna'],
    ['clm-002', V.UNSUPPORTED, null, ''],
  ]);
  assert.ok(parsed.claims[1].excerpt.length <= 200 && parsed.claims[1].excerpt.endsWith('…'));
  assert.ok(parsed.claims[1].excerpt.includes('| com pipe'));
  assert.equal(mergeJudgments(claims, parsed.claims)[0].judgment, 'not_a_claim');
});

test('[21] parseLedger rejects text that is not a ledger', () => {
  assert.throws(() => parseLedger('# nada'), (err) => err.code === 'CLAIM_LEDGER_UNPARSABLE');
  assert.throws(() => parseLedger('---\nstate: draft\n---\n# x\n'), (err) => err.code === 'CLAIM_LEDGER_UNPARSABLE');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification-gate.test.js`
Expected: FAIL — `SyntaxError: The requested module … does not provide an export named 'verifyClaims'`.

- [ ] **Step 3: Write the implementation**

Append to `src/product-operations/claim-verification-gate.js`, after `extractClaims`:

```js
// ---------------------------------------------------------------------------
// Mechanical verification
// ---------------------------------------------------------------------------

const V = CLAIM_VERDICTS;
const VERDICT_PRECEDENCE = [
  V.SOURCE_UNKNOWN,
  V.BENCHMARK_UNAPPROVED,
  V.BENCHMARK_STALE,
  V.UNSUPPORTED,
  V.BENCHMARK_AGING,
  V.BENCHMARK_FRESH,
  V.ASSUMPTION_DECLARED,
  V.CITED,
];
const BLOCKING_VERDICT_CODES = {
  [V.UNSUPPORTED]: CLAIM_BLOCKING_CODES.UNSUPPORTED,
  [V.SOURCE_UNKNOWN]: CLAIM_BLOCKING_CODES.SOURCE_UNKNOWN,
  [V.BENCHMARK_UNAPPROVED]: CLAIM_BLOCKING_CODES.BENCHMARK_UNAPPROVED,
  [V.BENCHMARK_STALE]: CLAIM_BLOCKING_CODES.BENCHMARK_STALE,
};
const WARNING_VERDICTS = new Set([V.BENCHMARK_AGING]);
const DAY_MS = 86_400_000;

export function toIsoDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== 'string') return null;
  const candidate = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return null;
  const parsed = new Date(`${candidate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate) return null;
  return candidate;
}

function ageInDays(asOf, dataDate) {
  return Math.floor((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${dataDate}T00:00:00Z`)) / DAY_MS);
}

export function verifyClaims(claims, { corpusIds = null, register = null, asOf } = {}) {
  const asOfDate = toIsoDate(asOf);
  if (!asOfDate) throw new Error(`invalid asOf date: ${asOf}`);
  const benchmarks = Array.isArray(register?.benchmarks) ? register.benchmarks : [];

  return claims.map((claim) => {
    const applicable = new Set();
    const notes = [];
    if (claim.assumption) applicable.add(V.ASSUMPTION_DECLARED);
    if (claim.citations.length) applicable.add(V.CITED);
    if (!claim.citations.length && !claim.assumption) applicable.add(V.UNSUPPORTED);

    for (const citation of claim.citations) {
      if (citation.type === 'src') {
        if (!corpusIds) {
          if (!notes.includes('unresolved: no corpus')) notes.push('unresolved: no corpus');
        } else if (!corpusIds.has(citation.ref)) {
          applicable.add(V.SOURCE_UNKNOWN);
          notes.push(`unknown: ${citation.ref}`);
        }
      }
      if (citation.type === 'bench') {
        if (!register) {
          if (!notes.includes('unresolved: no register')) notes.push('unresolved: no register');
          continue;
        }
        const id = citation.ref.slice('bench:'.length);
        const entry = benchmarks.find((b) => b && b.benchmark_id === id);
        const dataDate = entry ? toIsoDate(entry.as_of) : null;
        if (!dataDate) {
          applicable.add(V.SOURCE_UNKNOWN);
          notes.push(`unknown: ${citation.ref}`);
          continue;
        }
        if (register.state !== 'approved') applicable.add(V.BENCHMARK_UNAPPROVED);
        const age = ageInDays(asOfDate, dataDate);
        if (age >= BENCHMARK_AGE_DAYS.stale) applicable.add(V.BENCHMARK_STALE);
        else if (age >= BENCHMARK_AGE_DAYS.aging) applicable.add(V.BENCHMARK_AGING);
        else applicable.add(V.BENCHMARK_FRESH);
        notes.push(`${citation.ref} age=${age}d`);
      }
    }

    const ordered = VERDICT_PRECEDENCE.filter((v) => applicable.has(v));
    return { ...claim, verdict: ordered[0], others: ordered.slice(1), note: notes.join('; ') };
  });
}

// ---------------------------------------------------------------------------
// Judgments, status and summary
// ---------------------------------------------------------------------------

const JUDGMENT_VALUES = new Set(Object.values(CLAIM_JUDGMENTS));

export function normalizeClaimText(text) {
  return String(text).replace(/\s+/g, ' ').trim().toLowerCase();
}

export function sha256(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

export function claimKey(text) {
  return sha256(normalizeClaimText(text)).slice(0, 16);
}

// A judgment is valid only when it is one of the three values, and a
// not_a_claim only with a written reason.
function validJudgment(judgment, reason) {
  if (!JUDGMENT_VALUES.has(judgment)) return false;
  if (judgment === CLAIM_JUDGMENTS.NOT_A_CLAIM && !String(reason ?? '').trim()) return false;
  return true;
}

export function mergeJudgments(claims, previousLedgerClaims = []) {
  const carried = new Map();
  for (const prev of previousLedgerClaims) {
    if (prev?.key && validJudgment(prev.judgment, prev.reason)) {
      carried.set(prev.key, { judgment: prev.judgment, reason: String(prev.reason ?? '').trim() });
    }
  }
  return claims.map((claim) => {
    const hit = carried.get(claimKey(claim.text));
    return { ...claim, judgment: hit ? hit.judgment : null, reason: hit ? hit.reason : '' };
  });
}

// 'not_a_claim' | 'blocking' | 'warning' | 'ok', plus the blocking code.
export function claimStatus(claim) {
  if (claim.judgment === CLAIM_JUDGMENTS.NOT_A_CLAIM) return { status: 'not_a_claim', code: null };
  if (claim.judgment === CLAIM_JUDGMENTS.INSUFFICIENT) {
    return { status: 'blocking', code: CLAIM_BLOCKING_CODES.JUDGMENT_INSUFFICIENT };
  }
  if (BLOCKING_VERDICT_CODES[claim.verdict]) return { status: 'blocking', code: BLOCKING_VERDICT_CODES[claim.verdict] };
  if (WARNING_VERDICTS.has(claim.verdict)) return { status: 'warning', code: claim.verdict };
  return { status: 'ok', code: null };
}

export function summarize(claims) {
  const summary = { claims: claims.length, blocking: 0, warnings: 0, not_a_claim: 0 };
  for (const claim of claims) {
    const { status } = claimStatus(claim);
    if (status === 'blocking') summary.blocking += 1;
    else if (status === 'warning') summary.warnings += 1;
    else if (status === 'not_a_claim') summary.not_a_claim += 1;
  }
  return summary;
}

// ---------------------------------------------------------------------------
// Ledger render / parse
// ---------------------------------------------------------------------------

const EXCERPT_MAX = 200;
const LEDGER_COLUMNS = ['id', 'trecho', 'tipos', 'citação', 'veredito', 'julgamento', 'nota'];

function excerpt(text) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > EXCERPT_MAX ? `${flat.slice(0, EXCERPT_MAX - 1)}…` : flat;
}

function cell(value) {
  return String(value ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
}

function yamlScalar(value) {
  return value === null || value === undefined ? 'null' : JSON.stringify(String(value));
}

function judgmentCell(claim) {
  if (!claim.judgment) return '';
  return claim.reason ? `${claim.judgment} — ${claim.reason}` : claim.judgment;
}

function noteCell(claim) {
  const parts = [];
  if (claim.others?.length) parts.push(`também: ${claim.others.join(', ')}`);
  if (claim.note) parts.push(claim.note);
  return parts.join('; ');
}

export function renderLedger(claims, meta) {
  const summary = summarize(claims);
  const out = [];
  out.push('---');
  out.push('state: draft');
  out.push(`deliverable_ref: ${yamlScalar(meta.deliverable_ref)}`);
  out.push(`deliverable_sha256: ${yamlScalar(meta.deliverable_sha256)}`);
  out.push(`as_of: ${yamlScalar(meta.as_of)}`);
  out.push(`benchmarks_ref: ${yamlScalar(meta.benchmarks_ref ?? null)}`);
  out.push(`corpus_ref: ${yamlScalar(meta.corpus_ref ?? null)}`);
  out.push('generated_by: "creatio-os claims check"');
  out.push(
    `summary: { claims: ${summary.claims}, blocking: ${summary.blocking}, warnings: ${summary.warnings}, not_a_claim: ${summary.not_a_claim} }`,
  );
  if (claims.length) {
    out.push('claim_keys:');
    for (const claim of claims) out.push(`  ${claim.id}: "${claimKey(claim.text)}"`);
  } else {
    out.push('claim_keys: {}');
  }
  out.push('---', '', `# Registro de afirmações — ${meta.deliverable_ref}`, '');

  const withStatus = claims.map((claim) => ({ claim, ...claimStatus(claim) }));
  const listOrNone = (items) => (items.length ? items : ['Nenhum.']);

  out.push('## Bloqueios', '');
  out.push(
    ...listOrNone(
      withStatus
        .filter((c) => c.status === 'blocking')
        .map((c) => `- \`${c.claim.id}\` ${c.code} — ${excerpt(c.claim.text)}`),
    ),
  );
  out.push('', '## Avisos', '');
  out.push(
    ...listOrNone(
      withStatus
        .filter((c) => c.status === 'warning')
        .map((c) => `- \`${c.claim.id}\` ${c.code} — ${c.claim.note}`),
    ),
  );
  out.push('', '## Afirmações', '');
  out.push(`| ${LEDGER_COLUMNS.join(' | ')} |`);
  out.push(`|${LEDGER_COLUMNS.map(() => '---').join('|')}|`);
  for (const claim of claims) {
    const row = [
      claim.id,
      excerpt(claim.text),
      claim.kinds.join(', '),
      claim.citations.map((c) => c.ref).join(', '),
      claim.verdict,
      judgmentCell(claim),
      noteCell(claim),
    ];
    out.push(`| ${row.map(cell).join(' | ')} |`);
  }
  out.push('', '## Descartadas como not_a_claim', '');
  out.push(
    ...listOrNone(
      withStatus
        .filter((c) => c.status === 'not_a_claim')
        .map((c) => `- \`${c.claim.id}\` — ${c.claim.reason}`),
    ),
  );
  out.push('');
  return out.join('\n');
}

function ledgerError(message) {
  const err = new Error(message);
  err.code = 'CLAIM_LEDGER_UNPARSABLE';
  return err;
}

export function parseLedger(markdown) {
  const text = String(markdown).replace(/\r\n/g, '\n');
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) throw ledgerError('ledger has no frontmatter');
  let meta;
  try {
    meta = yaml.load(fm[1]);
  } catch (err) {
    throw ledgerError(`ledger frontmatter is not valid YAML: ${err.message}`);
  }
  if (!meta || typeof meta !== 'object') throw ledgerError('ledger frontmatter is empty');
  const keys = meta.claim_keys && typeof meta.claim_keys === 'object' ? meta.claim_keys : {};

  const lines = text.slice(fm[0].length).split('\n');
  const start = lines.findIndex((l) => /^##\s+Afirmações\s*$/.test(l));
  if (start < 0) throw ledgerError('ledger has no "## Afirmações" section');

  const claims = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s/.test(line)) break;
    if (!/^\s*\|/.test(line) || isTableSeparator(line)) continue;
    const cells = splitCells(line);
    if (cells[0] === 'id') continue;
    const [id, trecho, tipos, citacao, veredito, julgamento = '', nota = ''] = cells;
    const sep = julgamento.indexOf(' — ');
    const judgment = (sep >= 0 ? julgamento.slice(0, sep) : julgamento).trim() || null;
    const reason = sep >= 0 ? julgamento.slice(sep + 3).trim() : '';
    claims.push({
      id,
      excerpt: trecho,
      kinds: tipos ? tipos.split(',').map((k) => k.trim()).filter(Boolean) : [],
      citations: citacao,
      verdict: veredito,
      judgment,
      reason,
      note: nota,
      key: keys[id] ?? null,
    });
  }
  return { meta, claims };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification-gate.test.js`
Expected: PASS, 21 tests.

- [ ] **Step 5: Commit**

```bash
git add src/product-operations/claim-verification-gate.js tests/studio/claim-verification-gate.test.js
git commit -m "feat(claims): verdicts, judgment carry-over and claim ledger render/parse

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: CLI `creatio-os claims check`

**Files:**
- Create: `src/commands/claims.js`
- Modify: `bin/creatio-os.js` (one import; one command registration before `program.parse(process.argv);`)
- Create: `tests/fixtures/claims/clean.md`, `blocked.md`, `benchmarks.yaml`, `corpus.md`, `bad-register.yaml`
- Test: `tests/studio/claims-cli.test.js`

**Interfaces:**
- Consumes: `extractClaims`, `verifyClaims`, `mergeJudgments`, `summarize`, `renderLedger`, `parseLedger`, `sha256`, `toIsoDate` from Task 2.
- Produces: `runClaimsCheck(deliverable, opts, { cwd, today, log, error }) → Promise<0|1|2>`; the command line `creatio-os claims check <deliverable.md> [--benchmarks <yaml>] [--corpus <md>] [--as-of <ISO>] [--out <path>]`; summary line `claims=<n> blocking=<n> warnings=<n> not_a_claim=<n>`; default ledger path `<dir>/<basename>.claims.md`. The Skill (Task 5) names this command verbatim.

- [ ] **Step 1: Create the fixtures**

`tests/fixtures/claims/clean.md`:

```markdown
# Plano de conteúdo — fixture limpa

## Diagnóstico

O concorrente publica 3 posts por semana (src-001).
O CTR médio do setor é 1,2% (bench:ctr-meta-br).

## Suposições

O CPC fica em R$ 2 no primeiro mês.
```

`tests/fixtures/claims/blocked.md`:

```markdown
# Plano de conteúdo — fixture bloqueada

## Diagnóstico

Vendemos 30% mais que a média.
O concorrente cresceu 12% (src-009).
```

`tests/fixtures/claims/benchmarks.yaml`:

```yaml
state: approved
approved_by: "operador"
benchmarks:
  - benchmark_id: "ctr-meta-br"
    metric: "CTR médio de anúncios"
    value: 1.2
    unit: "%"
    scope: "Meta · Brasil · varejo"
    source_name: "Relatório setorial (fixture)"
    source_url: "https://example.com/relatorio"
    origin: public
    as_of: "2026-09-01"
    recorded_at: "2026-09-02"
    recorded_by: manual
```

`tests/fixtures/claims/corpus.md`:

```markdown
---
state: approved
---

# Corpus — fixture

## 2. Fontes

- `source_id`: src-001 — `competitor`: Exemplo SA — `url`: https://example.com — `excerpt`: "3 posts por semana"
```

`tests/fixtures/claims/bad-register.yaml`:

```yaml
state: approved
benchmarks: [unclosed
```

- [ ] **Step 2: Write the failing test**

Create `tests/studio/claims-cli.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = join(ROOT, 'bin', 'creatio-os.js');
const FIXTURES = join(ROOT, 'tests', 'fixtures', 'claims');

function workdir() {
  const dir = mkdtempSync(join(tmpdir(), 'claims-cli-'));
  cpSync(FIXTURES, dir, { recursive: true });
  return dir;
}

function run(cwd, ...args) {
  return spawnSync(process.execPath, [BIN, 'claims', 'check', ...args], { cwd, encoding: 'utf8' });
}

function ledgerMeta(path) {
  return yaml.load(readFileSync(path, 'utf8').match(/^---\n([\s\S]*?)\n---\n/)[1]);
}

const WITH_SOURCES = ['--benchmarks', 'benchmarks.yaml', '--corpus', 'corpus.md', '--as-of', '2026-09-23'];

test('[1] clean deliverable exits 0 and writes a draft ledger next to it', () => {
  const dir = workdir();
  const r = run(dir, 'clean.md', ...WITH_SOURCES);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^claims=3 blocking=0 warnings=0 not_a_claim=0$/m);
  const meta = ledgerMeta(join(dir, 'clean.claims.md'));
  assert.equal(meta.state, 'draft');
  assert.equal(meta.deliverable_ref, 'clean.md');
  assert.equal(meta.deliverable_sha256.length, 64);
  assert.equal(meta.benchmarks_ref, 'benchmarks.yaml');
  assert.equal(meta.corpus_ref, 'corpus.md');
  assert.equal(meta.generated_by, 'creatio-os claims check');
});

test('[2] blocked deliverable exits 1 and lists the blocks', () => {
  const dir = workdir();
  const r = run(dir, 'blocked.md', ...WITH_SOURCES, '--out', 'out/ledger.md');
  assert.equal(r.status, 2, 'missing out dir is an I/O error');
  const ok = run(dir, 'blocked.md', ...WITH_SOURCES, '--out', 'ledger.md');
  assert.equal(ok.status, 1, ok.stderr);
  assert.match(ok.stdout, /^claims=2 blocking=2 warnings=0 not_a_claim=0$/m);
  const md = readFileSync(join(dir, 'ledger.md'), 'utf8');
  assert.match(md, /^- `clm-001` CLAIM_UNSUPPORTED — /m);
  assert.match(md, /^- `clm-002` CLAIM_SOURCE_UNKNOWN — /m);
});

test('[3] a judgment written in the ledger carries over on re-run', () => {
  const dir = workdir();
  assert.equal(run(dir, 'blocked.md', ...WITH_SOURCES).status, 1);
  const path = join(dir, 'blocked.claims.md');
  const edited = readFileSync(path, 'utf8').replace(
    /^(\| clm-001 \|(?:[^|]*\|){4}) *\|/m,
    '$1 not_a_claim — frase de teste da fixture |',
  );
  writeFileSync(path, edited);
  const r = run(dir, 'blocked.md', ...WITH_SOURCES);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^claims=2 blocking=1 warnings=0 not_a_claim=1$/m);
});

test('[4] an unparsable previous ledger is overwritten with a note', () => {
  const dir = workdir();
  writeFileSync(join(dir, 'clean.claims.md'), 'lixo sem frontmatter');
  const r = run(dir, 'clean.md', ...WITH_SOURCES);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /ledger_note=previous-ledger-unparsable/);
  assert.equal(ledgerMeta(join(dir, 'clean.claims.md')).state, 'draft');
});

test('[5] usage and I/O errors exit 2 and write no ledger', () => {
  const dir = workdir();
  const cases = [
    [],
    ['nao-existe.md'],
    ['clean.md', '--as-of', '2026-02-30'],
    ['clean.md', '--as-of', '23/09/2026'],
    ['clean.md', '--benchmarks', 'bad-register.yaml'],
    ['clean.md', '--corpus', 'clean.md'],
    ['clean.md', '--bogus'],
  ];
  for (const args of cases) {
    const r = run(dir, ...args);
    assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stderr}`);
  }
  assert.equal(existsSync(join(dir, 'clean.claims.md')), false);
  assert.match(run(dir, 'nao-existe.md').stderr, /CLAIM_CHECK_ERROR/);
});

test('[6] without register and corpus, cited ids stay CITED with unresolved notes', () => {
  const dir = workdir();
  const r = run(dir, 'clean.md', '--as-of', '2026-09-23');
  assert.equal(r.status, 0, r.stderr);
  const md = readFileSync(join(dir, 'clean.claims.md'), 'utf8');
  assert.match(md, /unresolved: no corpus/);
  assert.match(md, /unresolved: no register/);
});
```

- [ ] **Step 3: Run to verify failure**

Run: `node --test --test-concurrency=1 tests/studio/claims-cli.test.js`
Expected: FAIL — commander prints `error: unknown command 'claims'` and every exit-code assertion fails.

- [ ] **Step 4: Write `src/commands/claims.js`**

```js
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, relative, dirname, basename, extname, join } from 'node:path';
import yaml from 'js-yaml';
import {
  CLAIM_BLOCKING_CODES,
  extractClaims,
  verifyClaims,
  mergeJudgments,
  summarize,
  renderLedger,
  parseLedger,
  sha256,
  toIsoDate,
} from '../product-operations/claim-verification-gate.js';

const CORPUS_ID_RE = /source_id[`"'*:\s]*(src-\d{3,})/g;

class UsageError extends Error {}

function defaultLedgerPath(deliverablePath) {
  const ext = extname(deliverablePath);
  return join(dirname(deliverablePath), `${basename(deliverablePath, ext)}.claims.md`);
}

async function readOrFail(path, label) {
  try {
    return await readFile(path, 'utf8');
  } catch (err) {
    throw new UsageError(`cannot read ${label} ${path}: ${err.code ?? err.message}`);
  }
}

async function loadRegister(path) {
  const text = await readOrFail(path, 'benchmark register');
  let register;
  try {
    register = yaml.load(text);
  } catch (err) {
    throw new UsageError(`benchmark register ${path} is not valid YAML: ${err.message}`);
  }
  if (!register || typeof register !== 'object' || !Array.isArray(register.benchmarks)) {
    throw new UsageError(`benchmark register ${path} has no benchmarks list`);
  }
  return register;
}

async function loadCorpusIds(path) {
  const text = await readOrFail(path, 'corpus');
  const ids = new Set([...text.matchAll(CORPUS_ID_RE)].map((m) => m[1]));
  if (!ids.size) throw new UsageError(`corpus ${path} declares no source_id`);
  return ids;
}

function displayPath(path, cwd) {
  const rel = relative(cwd, path);
  return rel && !rel.startsWith('..') ? rel : path;
}

// Returns the process exit code: 0 nothing blocks, 1 something blocks,
// 2 usage or I/O error (no ledger written).
export async function runClaimsCheck(
  deliverable,
  opts = {},
  { cwd = process.cwd(), today = new Date(), log = console.log, error = console.error } = {},
) {
  try {
    if (!deliverable) throw new UsageError('missing <deliverable.md> argument');
    const asOf = opts.asOf === undefined ? today.toISOString().slice(0, 10) : toIsoDate(opts.asOf);
    if (!asOf || (opts.asOf !== undefined && opts.asOf !== asOf)) {
      throw new UsageError(`invalid --as-of date: ${opts.asOf} (expected YYYY-MM-DD)`);
    }

    const deliverablePath = resolve(cwd, deliverable);
    const markdown = await readOrFail(deliverablePath, 'deliverable');
    const benchmarksPath = opts.benchmarks ? resolve(cwd, opts.benchmarks) : null;
    const corpusPath = opts.corpus ? resolve(cwd, opts.corpus) : null;
    const register = benchmarksPath ? await loadRegister(benchmarksPath) : null;
    const corpusIds = corpusPath ? await loadCorpusIds(corpusPath) : null;
    const outPath = opts.out ? resolve(cwd, opts.out) : defaultLedgerPath(deliverablePath);

    let previous = [];
    let ledgerNote = '';
    if (existsSync(outPath)) {
      try {
        previous = parseLedger(await readFile(outPath, 'utf8')).claims;
      } catch {
        ledgerNote = ' ledger_note=previous-ledger-unparsable';
      }
    }

    const claims = mergeJudgments(
      verifyClaims(extractClaims(markdown), { corpusIds, register, asOf }),
      previous,
    );
    const ledger = renderLedger(claims, {
      deliverable_ref: displayPath(deliverablePath, cwd),
      deliverable_sha256: sha256(markdown),
      as_of: asOf,
      benchmarks_ref: benchmarksPath ? displayPath(benchmarksPath, cwd) : null,
      corpus_ref: corpusPath ? displayPath(corpusPath, cwd) : null,
    });
    try {
      await writeFile(outPath, ledger, 'utf8');
    } catch (err) {
      throw new UsageError(`cannot write ledger ${outPath}: ${err.code ?? err.message}`);
    }

    const s = summarize(claims);
    log(`claims=${s.claims} blocking=${s.blocking} warnings=${s.warnings} not_a_claim=${s.not_a_claim}${ledgerNote}`);
    log(`ledger: ${displayPath(outPath, cwd)}`);
    return s.blocking > 0 ? 1 : 0;
  } catch (err) {
    if (err instanceof UsageError) {
      error(`${CLAIM_BLOCKING_CODES.CHECK_ERROR}: ${err.message}`);
      return 2;
    }
    throw err;
  }
}
```

- [ ] **Step 5: Register the command in `bin/creatio-os.js`**

After the line `import { runExecutionBridge } from '../src/lib/loopExecution.js';` add:

```js
import { runClaimsCheck } from '../src/commands/claims.js';
```

Immediately before the final `program.parse(process.argv);` add:

```js
program
  .command('claims')
  .description('Verificação de afirmações em deliverables do Studio')
  .addCommand(
    new Command('check')
      .description('Extrai e verifica afirmações; escreve o registro de afirmações (ledger)')
      .argument('[deliverable]', 'deliverable markdown a verificar')
      .option('--benchmarks <yaml>', 'registro de benchmarks do cliente')
      .option('--corpus <md>', 'competitive-corpus que o deliverable citou')
      .option('--as-of <date>', 'data de referência ISO (padrão: hoje, UTC)')
      .option('--out <path>', 'caminho do ledger (padrão: <deliverable>.claims.md)')
      // Usage errors exit 2, not commander's default 1: exit 1 means "a claim blocks".
      .exitOverride((err) => process.exit(err.exitCode === 0 ? 0 : 2))
      .action(async (deliverable, opts) => {
        process.exitCode = await runClaimsCheck(deliverable, opts);
      }),
  );
```

- [ ] **Step 6: Run to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/claims-cli.test.js tests/studio/claim-verification-gate.test.js`
Expected: PASS, 27 tests. Also run `node bin/creatio-os.js claims check --help` and confirm the four options are listed.

- [ ] **Step 7: Commit**

```bash
git add src/commands/claims.js bin/creatio-os.js tests/studio/claims-cli.test.js tests/fixtures/claims/clean.md tests/fixtures/claims/blocked.md tests/fixtures/claims/benchmarks.yaml tests/fixtures/claims/corpus.md tests/fixtures/claims/bad-register.yaml
git commit -m "feat(cli): creatio-os claims check writes the claim ledger

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Studio Method and templates

**Files:**
- Create: `studio/methods/claim-verification-discipline.md`
- Create: `studio/templates/claim-ledger.template.md`
- Create: `studio/templates/benchmark-register.template.md`
- Test: `tests/studio/claim-verification.test.js` (tests [1], [2], [3], [5])

**Interfaces:**
- Consumes: `COMPARISON_TERMS`, `GENERALIZATION_TERMS`, `CLAIM_BLOCKING_CODES` from Task 1 (the Method's term lines must equal the constants, in order).
- Produces: Method id `claim-verification-discipline`; template paths `studio/templates/claim-ledger.template.md` (Skill `deliverable_template` in Task 5) and `studio/templates/benchmark-register.template.md`.

- [ ] **Step 1: Write the failing test**

Create `tests/studio/claim-verification.test.js`:

```js
// claim-verification capability — Studio artifacts contract test.
// Spec: docs/superpowers/specs/2026-09-23-claim-verification-design.md §8
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  buildCapabilityRegistry,
  getCapabilityEntry,
} from '../../src/product-operations/capabilityRegistry.js';
import {
  CLAIM_BLOCKING_CODES,
  COMPARISON_TERMS,
  GENERALIZATION_TERMS,
} from '../../src/product-operations/claim-verification-gate.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const UNIVERSAL_STANDARDS = ['evidence-before-assertion', 'context-grounded', 'human-checkpoint-always'];
const METHOD_PATH = 'studio/methods/claim-verification-discipline.md';
const SKILL_PATH = 'studio/skills/claim-verification/SKILL.md';
const LEDGER_TEMPLATE_PATH = 'studio/templates/claim-ledger.template.md';
const REGISTER_TEMPLATE_PATH = 'studio/templates/benchmark-register.template.md';
const EVIDENCE_PATH = 'studio/standards/evidence-before-assertion.md';
const QUALITY_REVIEW_PATH = 'studio/skills/quality-review/SKILL.md';
const AGENT_PATH = 'studio/agents/quality-reviewer.agent.yaml';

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

function termLine(text, label) {
  const m = text.match(new RegExp('^\\*\\*' + label + ':\\*\\* (.+)$', 'm'));
  assert.ok(m, `Method must list "${label}" on one line`);
  return [...m[1].matchAll(/`([^`]+)`/g)].map((x) => x[1]);
}

test('[1] Method frontmatter and sections', async () => {
  const text = await readText(METHOD_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'claim-verification-discipline');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.equal(fm.scope, 'studio-method');
  assert.deepEqual(fm.applies_to_skills, ['claim-verification', 'quality-review']);
  assert.deepEqual(fm.applies_to_agents, ['quality-reviewer']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  for (const heading of [
    '## 1. Propósito',
    '## 2. O que é uma afirmação verificável',
    '## 3. Formas de citação reconhecidas',
    '## 4. Vereditos e precedência',
    '## 5. Registro de benchmarks e regra de idade',
    '## 6. Julgamento do agente',
    '## 7. O que a checagem nunca faz',
  ]) {
    assert.ok(text.includes(heading), `Method must contain "${heading}"`);
  }
});

test('[2] Method term lists equal the gate constants', async () => {
  const text = await readText(METHOD_PATH);
  assert.deepEqual(termLine(text, 'Termos de comparação'), [...COMPARISON_TERMS]);
  assert.deepEqual(termLine(text, 'Termos de generalização'), [...GENERALIZATION_TERMS]);
});

test('[3] Method states the verdict table, precedence and age rule', async () => {
  const text = await readText(METHOD_PATH);
  for (const verdict of [
    'CITED', 'ASSUMPTION_DECLARED', 'UNSUPPORTED', 'SOURCE_UNKNOWN',
    'BENCHMARK_UNAPPROVED', 'BENCHMARK_FRESH', 'BENCHMARK_AGING', 'BENCHMARK_STALE',
  ]) {
    assert.match(text, new RegExp('^\\|\\s*`' + verdict + '`', 'm'), `verdict row "${verdict}" missing`);
  }
  assert.match(
    text,
    /^\*\*Precedência:\*\* `SOURCE_UNKNOWN` > `BENCHMARK_UNAPPROVED` > `BENCHMARK_STALE` > `UNSUPPORTED` > `BENCHMARK_AGING` > `BENCHMARK_FRESH` > `ASSUMPTION_DECLARED` > `CITED`$/m,
  );
  assert.match(text, /Menos de 60 dias: vale\. De 60 a 119: vale, com aviso\. 120 ou mais:/);
  assert.match(text, /Estimativas de ferramentas de terceiros não entram no registro/);
});

test('[5] templates: fields and draft state', async () => {
  const ledger = await readText(LEDGER_TEMPLATE_PATH);
  const lfm = frontmatter(ledger);
  assert.equal(lfm.id, 'claim-ledger');
  assert.equal(lfm.output_skill, 'claim-verification');
  assert.match(ledger, /^\s*state:\s*draft\b/m);
  for (const field of ['deliverable_ref', 'deliverable_sha256', 'as_of', 'benchmarks_ref', 'corpus_ref', 'generated_by', 'summary']) {
    assert.match(ledger, new RegExp('^' + field + ':', 'm'), `ledger field "${field}" missing`);
  }
  for (const heading of ['## Bloqueios', '## Avisos', '## Afirmações', '## Descartadas como not_a_claim']) {
    assert.ok(ledger.includes(heading), `ledger section "${heading}" missing`);
  }
  assert.match(ledger, /^\| id \| trecho \| tipos \| citação \| veredito \| julgamento \| nota \|$/m);

  const register = await readText(REGISTER_TEMPLATE_PATH);
  const rfm = frontmatter(register);
  assert.equal(rfm.id, 'benchmark-register');
  assert.equal(rfm.output_skill, 'claim-verification');
  assert.match(register, /^\s*state:\s*draft\b/m);
  for (const field of ['benchmark_id', 'metric', 'value', 'unit', 'scope', 'source_name', 'source_url', 'origin', 'as_of', 'recorded_at', 'recorded_by']) {
    assert.match(register, new RegExp('^\\s+(- )?' + field + ':', 'm'), `register field "${field}" missing`);
  }
  assert.match(register, /Mudar só\s+a data é proibido/);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification.test.js`
Expected: FAIL — `ENOENT` on `studio/methods/claim-verification-discipline.md`.

- [ ] **Step 3: Create the Method**

`studio/methods/claim-verification-discipline.md` (the two `**Termos …:**` lines and the `**Precedência:**` line must each stay on one line):

````markdown
---
id: claim-verification-discipline
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [claim-verification, quality-review]
applies_to_agents: [quality-reviewer]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
# A Studio Method is the discipline that justifies a Skill's steps. This
# one makes `evidence-before-assertion` checkable: what counts as a
# verifiable claim, which citations cover it, which verdicts block, and
# where the agent's judgment starts. The executable part is the command
# `creatio-os claims check`; this document is its normative description.
---

# Disciplina de verificação de afirmações

## 1. Propósito

O standard `evidence-before-assertion` exige fonte para toda afirmação de
dado, tendência, comparação ou generalização. Ler o texto e julgar não
garante que nenhuma afirmação escape. Este Method divide o trabalho em
duas camadas. A checagem mecânica encontra toda afirmação verificável e
confere se há citação. O agente julga se a citação sustenta o tipo de
afirmação. Nenhuma das duas aprova: quem aprova é o checkpoint humano.

## 2. O que é uma afirmação verificável

A unidade de análise é uma frase de prosa ou uma linha de tabela. Cada
unidade em que pelo menos um detector dispara vira **uma** afirmação,
com id `clm-NNN` na ordem do documento e o conjunto de tipos que
dispararam.

Ficam de fora: frontmatter YAML, blocos de código, código inline, URLs,
títulos, linhas `> Fonte:`, identificadores (`src-NNN`, `gap-N`,
`bench:<id>`, `brief:<id>`, `clm-NNN`), texto entre aspas duplas e
unidades rotuladas como exemplo (`Exemplo:` ou `(exemplo)`).

| Tipo | Dispara em | Não dispara em |
|---|---|---|
| `number` | percentual (inclusive `98 %`, com espaço); moeda (`R$`, `US$`, `€`, `$`); multiplicador (`3x`, `3 vezes`); grandeza (`mil`, `mi`, `bi`, `k`); qualquer outro numeral na prosa | datas ISO, `dd/mm/aaaa`, ano isolado 1900–2099, marcadores de lista, versões (`v1.2`, `0.5.0`) |
| `comparison` | termos de comparação abaixo | — |
| `generalization` | termos de generalização abaixo | — |

A comparação de termos ignora maiúsculas e respeita limites de palavra.

**Termos de comparação:** `mais que`, `mais do que`, `menos que`, `menos do que`, `maior`, `menor`, `líder`, `o melhor`, `a melhor`, `o primeiro`, `a primeira`, `único`, `única`, `supera`, `à frente de`, `vs`, `versus`

**Termos de generalização:** `todo`, `toda`, `todos`, `todas`, `todo mundo`, `sempre`, `nunca`, `normalmente`, `frequentemente`, `em geral`, `cada ciclo`, `todo mês`, `toda semana`, `tende a`, `costuma`, `o público`, `os leitores`, `resultado previsível`, `consequência natural`

O numeral isolado dispara de propósito: prefere-se encontrar demais a
deixar passar. Uma contagem como "3 pilares" é resolvida pelo agente como
`not_a_claim`, com motivo escrito, visível para o humano.

## 3. Formas de citação reconhecidas

Na mesma unidade:

- id de corpus `src-NNN`;
- `brief:<id>`;
- `bench:<benchmark_id>`;
- caminho de documento de contexto que começa com `brand/`, `strategy/`,
  `analytics/`, `channels/` ou `design-system/`;
- numa linha de tabela, uma coluna cujo cabeçalho contém `Fonte`,
  `tool_id` ou `pulled_at`, com a célula preenchida.

Na mesma seção (entre dois títulos): uma linha `> Fonte:` com `tool_id` e
`pulled_at` cobre as afirmações só de tipo `number` daquela seção.

Suposição: a unidade está sob um título que contém `Suposições` ou traz o
rótulo `(suposição)`.

## 4. Vereditos e precedência

| Veredito | Condição | Bloqueia |
|---|---|---|
| `CITED` | uma citação reconhecida cobre a unidade | não |
| `ASSUMPTION_DECLARED` | seção ou rótulo de suposição | não |
| `UNSUPPORTED` | nenhuma das duas anteriores | sim |
| `SOURCE_UNKNOWN` | um `src-NNN` citado não está no corpus informado, ou um `bench:` citado não está no registro informado | sim |
| `BENCHMARK_UNAPPROVED` | citação `bench:` com o registro fora de `approved` | sim |
| `BENCHMARK_FRESH` | dado do benchmark com menos de 60 dias na data de referência | não |
| `BENCHMARK_AGING` | de 60 a 119 dias | não (aviso) |
| `BENCHMARK_STALE` | 120 dias ou mais | sim |

**Precedência:** `SOURCE_UNKNOWN` > `BENCHMARK_UNAPPROVED` > `BENCHMARK_STALE` > `UNSUPPORTED` > `BENCHMARK_AGING` > `BENCHMARK_FRESH` > `ASSUMPTION_DECLARED` > `CITED`

O registro de afirmações guarda o veredito que vence e lista os demais na
nota. Sem corpus ou sem registro informado, ids citados ficam `CITED` com
a nota `unresolved: no corpus` ou `unresolved: no register`.

## 5. Registro de benchmarks e regra de idade

Benchmark de mercado é um número de terceiros (CTR médio de um setor,
custo por lead de uma plataforma). Ele só é evidência quando vem do
registro de benchmarks do cliente, no formato de
`studio/templates/benchmark-register.template.md`, com o `state` do
registro igual a `approved`. O caminho concreto do registro é definido
pelo Vertical; a sugestão é `analytics/benchmarks.yaml`.

- A idade é contada entre o `as_of` do dado e a data de referência da
  checagem.
- Menos de 60 dias: vale. De 60 a 119: vale, com aviso. 120 ou mais:
  bloqueia.
- Uma entrada sem `as_of` é tratada como desconhecida.
- Renovar um benchmark vencido exige fonte nova e `as_of` novo. Mudar só
  a data é proibido.
- Estimativas de ferramentas de terceiros não entram no registro.

## 6. Julgamento do agente

Depois da checagem mecânica, o agente julga cada linha do registro de
afirmações:

| Julgamento | Quando | Efeito |
|---|---|---|
| `supported` | a citação sustenta o tipo de afirmação | nenhum |
| `insufficient` | há citação, mas ela não basta (uma generalização apoiada num único trecho; um item `client-supplied` usado acima de `INDICATES`) | bloqueia com `CLAIM_JUDGMENT_INSUFFICIENT` |
| `not_a_claim` | falso positivo do detector; exige motivo escrito | a linha vai para a seção própria, para o humano ver |

`not_a_claim` é a única forma de neutralizar um veredito mecânico sem
mudar o texto. Um `UNSUPPORTED` verdadeiro só se resolve com fonte nova,
reescrita ou movendo a afirmação para as suposições, e rodando a
checagem de novo. Na nova rodada, julgamentos de afirmações com o mesmo
texto normalizado são mantidos; afirmações alteradas voltam sem
julgamento.

## 7. O que a checagem nunca faz

- Não edita o deliverable.
- Não aprova o deliverable nem o registro de afirmações.
- Não apaga uma afirmação em silêncio.
- Não aceita estimativas de ferramentas de terceiros como benchmark.
````

- [ ] **Step 4: Create the claim-ledger template**

`studio/templates/claim-ledger.template.md`:

````markdown
---
id: claim-ledger
version: "0.1.0-experimental"
artifact_family: evidence-ledger
deliverable_type: claim-ledger
output_skill: claim-verification
# Skeleton of the claim ledger written by `creatio-os claims check` and
# judged by the quality-reviewer. Storage location is owned by the
# consuming Vertical; the CLI default is `<deliverable>.claims.md`.
---

# Claim Ledger — template

Este é um template. O registro de afirmações é gerado pelo comando
`creatio-os claims check` e segue o Method
`studio/methods/claim-verification-discipline.md`. Ele nasce em `draft`.
O agente preenche a coluna `julgamento` e, com o registro limpo, passa o
`state` a `proposed` e o anexa ao checkpoint humano.

## Frontmatter do registro

```yaml
state: draft                 # draft | proposed
deliverable_ref: "<caminho>"
deliverable_sha256: "<hash>"
as_of: "<ISO date>"
benchmarks_ref: null
corpus_ref: null
generated_by: "creatio-os claims check"
summary: { claims: 0, blocking: 0, warnings: 0, not_a_claim: 0 }
claim_keys: {}               # clm-NNN → chave do texto normalizado, usada na re-execução
```

Se o `deliverable_sha256` não bate com o texto entregue, o registro está
vencido (`CLAIM_LEDGER_STALE`) e a checagem roda de novo.

## Bloqueios

<Uma linha por afirmação que bloqueia: `clm-NNN`, código, trecho.
"Nenhum." quando vazio.>

## Avisos

<Uma linha por `BENCHMARK_AGING`: `clm-NNN`, benchmark e idade.
"Nenhum." quando vazio.>

## Afirmações

| id | trecho | tipos | citação | veredito | julgamento | nota |
|---|---|---|---|---|---|---|
| clm-001 | <trecho, até 200 caracteres> | number | src-001 | CITED | supported | |

A coluna `julgamento` recebe `supported`, `insufficient` ou
`not_a_claim — <motivo>`. O motivo é obrigatório para `not_a_claim`.

## Descartadas como not_a_claim

<Uma linha por afirmação descartada: `clm-NNN` e o motivo. "Nenhum."
quando vazio.>
````

- [ ] **Step 5: Create the benchmark-register template**

`studio/templates/benchmark-register.template.md`:

````markdown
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
````

- [ ] **Step 6: Run to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification.test.js tests/studio/architecture.test.js`
Expected: PASS (4 contract tests; architecture unchanged).

- [ ] **Step 7: Commit**

```bash
git add studio/methods/claim-verification-discipline.md studio/templates/claim-ledger.template.md studio/templates/benchmark-register.template.md tests/studio/claim-verification.test.js
git commit -m "feat(studio): claim-verification-discipline method and ledger/register templates

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Skill, standard 0.5.0, quality-review 0.3.0, agent, MANIFEST

**Files:**
- Create: `studio/skills/claim-verification/SKILL.md`
- Modify: `studio/standards/evidence-before-assertion.md` (version, changelog, one table row, one section)
- Modify: `studio/skills/quality-review/SKILL.md` (version, changelog, step 3)
- Modify: `studio/agents/quality-reviewer.agent.yaml` (`invokes_skills`)
- Modify: `studio/MANIFEST.yaml` (four file entries)
- Modify: `tests/studio/competitive-analysis.test.js` ([7] relaxation — see Rulings)
- Test: `tests/studio/claim-verification.test.js` (append [4], [6]–[10])

**Interfaces:**
- Consumes: the command line from Task 3; Method and templates from Task 4; `CLAIM_BLOCKING_CODES` from Task 1.
- Produces: capability `claim-verification` registered in PO3 (`declaredByStudio: true`) through `studio/MANIFEST.yaml`.

- [ ] **Step 1: Write the failing tests**

Append to `tests/studio/claim-verification.test.js`:

```js
test('[4] Skill frontmatter, command and blocking codes', async () => {
  const text = await readText(SKILL_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.id, 'claim-verification');
  assert.equal(fm.realizes_capability, 'claim-verification');
  assert.equal(fm.applies_to_method, 'claim-verification-discipline');
  assert.equal(fm.version, '0.1.0-experimental');
  assert.deepEqual(fm.applies_to_agents, ['quality-reviewer']);
  assert.deepEqual(fm.enforced_by_standards, UNIVERSAL_STANDARDS);
  assert.equal(fm.deliverable_kind, 'claim-ledger');
  assert.equal(fm.deliverable_template, LEDGER_TEMPLATE_PATH);
  assert.equal(fm.input_kind, 'studio-deliverable');
  assert.equal(fm.source, 'studio:skills/claim-verification');
  assert.equal(fm.tool_capabilities, undefined, 'the Skill binds no tool');
  assert.ok(await exists(join(repoRoot, fm.deliverable_template)));
  assert.match(text, /^\s*creatio-os claims check <deliverable\.md>/m);
  for (const code of Object.values(CLAIM_BLOCKING_CODES)) {
    assert.match(text, new RegExp('^\\|\\s*`' + code + '`', 'm'), `blocking code row "${code}" missing`);
  }
});

test('[6] evidence standard 0.5.0: benchmark row and claim-ledger rule', async () => {
  const text = await readText(EVIDENCE_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.5.0-experimental');
  assert.equal(fm.changelog[0].version, '0.5.0-experimental');
  assert.match(
    text,
    /^\|[^\n]*benchmark de mercado[^\n]*`bench:<benchmark_id>`[^\n]*120 dias[^\n]*claim-verification-discipline[^\n]*\|$/m,
  );
  assert.match(text, /registro de afirmações em `state: proposed` cujo `deliverable_sha256`/);
});

test('[7] quality-review 0.3.0 invokes claim-verification; the agent lists it', async () => {
  const text = await readText(QUALITY_REVIEW_PATH);
  const fm = frontmatter(text);
  assert.equal(fm.version, '0.3.0-experimental');
  assert.equal(fm.changelog[0].version, '0.3.0-experimental');
  assert.match(text, /invocar a Skill `claim-verification` por peça/);
  assert.ok(text.includes('## Cobertura semântica de generalizações'), 'semantic table stays as judgment reference');

  const { agent } = yaml.load(await readText(AGENT_PATH));
  assert.deepEqual(agent.invokes_skills, ['quality-review', 'claim-verification']);
});

const EXPECTED_MANIFEST_ENTRIES = {
  skills: ['claim-verification/SKILL.md'],
  methods: ['claim-verification-discipline.md'],
  templates: ['claim-ledger.template.md', 'benchmark-register.template.md'],
};

test('[8] studio MANIFEST registers the claim-verification files, and they exist', async () => {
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

test('[9] PO3 capability registry exposes claim-verification as a Studio capability', async () => {
  const registry = await buildCapabilityRegistry({ instanceRoot: repoRoot });
  assert.equal(registry.ok, true, 'capability registry must build');
  const entry = getCapabilityEntry(registry, 'claim-verification');
  assert.ok(entry, 'claim-verification must be a registered capability');
  assert.equal(entry.declaredByStudio, true);
});

test('[10] new Studio files carry no banned tokens', async () => {
  for (const rel of [METHOD_PATH, SKILL_PATH, LEDGER_TEMPLATE_PATH, REGISTER_TEMPLATE_PATH]) {
    const text = await readText(rel);
    for (const token of ['adapters/', 'clients/', '/.claude/', 'write_location', 'output_artifact', 'contract_ref', 'state_machine_ref']) {
      assert.ok(!text.includes(token), `${rel} must not contain "${token}"`);
    }
    assert.doesNotMatch(text, /state:\s*approved/, `${rel} must not contain an approved state literal`);
  }
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification.test.js`
Expected: FAIL on [4] (`ENOENT` Skill), [6] (version `0.4.0-experimental`), [7], [8], [9].

- [ ] **Step 3: Create the Skill**

`studio/skills/claim-verification/SKILL.md`:

````markdown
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
````

- [ ] **Step 4: Update `evidence-before-assertion` to 0.5.0**

In `studio/standards/evidence-before-assertion.md`:

1. `version: "0.4.0-experimental"` → `version: "0.5.0-experimental"`.
2. Insert as the first entry under `changelog:`:

```yaml
  - version: "0.5.0-experimental"
    date: "2026-09-23"
    change: >
      Torna o standard verificável em todo deliverable do Studio: adiciona
      uma linha à tabela semântica (benchmark de mercado só é evidência
      com `bench:<id>` de um registro de benchmarks aprovado, com dado de
      menos de 120 dias, conforme
      `studio/methods/claim-verification-discipline.md`) e a regra do
      registro de afirmações antes do checkpoint humano.
    issue: "claim-verification design spec (docs/superpowers/specs/2026-09-23-claim-verification-design.md)"
```

3. Add this row directly after the last row of the semantic table (the row that starts with `| afirmação sobre concorrente`), on one line:

```markdown
| benchmark de mercado (média de setor, CPM, CTR, custo por lead de terceiros) | referência de mercado vigente | `bench:<benchmark_id>` de um registro de benchmarks do cliente aprovado, com `as_of` de menos de 120 dias na data da checagem, conforme `studio/methods/claim-verification-discipline.md`; estimativa de ferramenta de terceiros não conta |
```

4. Insert this section immediately before `## Exemplo de falha (abstrato)`:

```markdown
## Registro de afirmações antes do checkpoint

Todo deliverable do Studio chega ao checkpoint humano acompanhado de um
registro de afirmações em `state: proposed` cujo `deliverable_sha256`
bate com o texto entregue. O registro é produzido pela Skill
`claim-verification` (comando `creatio-os claims check` mais o
julgamento do agente), conforme
`studio/methods/claim-verification-discipline.md`. Registro com
bloqueio, ausente ou com hash diferente impede o checkpoint.

```

- [ ] **Step 5: Update `quality-review` to 0.3.0**

In `studio/skills/quality-review/SKILL.md`:

1. `version: "0.2.0-experimental"` → `version: "0.3.0-experimental"`.
2. Insert as the first entry under `changelog:`:

```yaml
  - version: "0.3.0-experimental"
    date: "2026-09-23"
    change: >
      O passo 3 passa a invocar a Skill `claim-verification` por peça
      (comando `creatio-os claims check` mais julgamento por linha) em vez
      de repetir o critério textual de `evidence-before-assertion`. A
      tabela de cobertura semântica continua como referência do
      julgamento.
    issue: "claim-verification design spec (docs/superpowers/specs/2026-09-23-claim-verification-design.md)"
```

3. Replace the opening of step 3 — these four lines:

```markdown
3. Verificar contra os 3 standards: `evidence-before-assertion`
   (toda afirmação de dado/tendência tem fonte, E o tipo de afirmação é
   sustentável pelo contexto — ver seção "Cobertura semântica de
   generalizações" abaixo), `context-grounded` (toda decisão é
```

with:

```markdown
3. Verificar contra os 3 standards: `evidence-before-assertion`
   (invocar a Skill `claim-verification` por peça: `creatio-os claims
   check` encontra e confere as afirmações, e o julgamento de cada linha
   do registro usa a seção "Cobertura semântica de generalizações"
   abaixo; um registro com bloqueio reprova a peça), `context-grounded` (toda decisão é
```

Keep the section `## Cobertura semântica de generalizações` unchanged.

- [ ] **Step 6: Update the agent and MANIFEST**

`studio/agents/quality-reviewer.agent.yaml`: `  invokes_skills: [quality-review]` → `  invokes_skills: [quality-review, claim-verification]`.

`studio/MANIFEST.yaml`:
- under `skills` → `files`, after `        - competitive-analysis/SKILL.md` add `        - claim-verification/SKILL.md`;
- under `methods` → `files`, after `        - competitive-evidence-discipline.md` add `        - claim-verification-discipline.md`;
- under `templates` → `files`, after `        - competitive-brief.template.md` add `        - claim-ledger.template.md` and `        - benchmark-register.template.md`.

- [ ] **Step 7: Relax `competitive-analysis` [7]**

In `tests/studio/competitive-analysis.test.js`, inside the loop of test `[7]`, replace:

```js
    assert.equal(fm.version, version, `${id} version`);
    assert.ok(fm.enforced_by.includes('competitive-researcher'), `${id} enforced_by must list competitive-researcher`);
    assert.equal(fm.changelog[0].version, version, `${id} newest changelog entry must be ${version}`);
```

with:

```js
    assert.ok(fm.enforced_by.includes('competitive-researcher'), `${id} enforced_by must list competitive-researcher`);
    assert.ok(
      Array.isArray(fm.changelog) && fm.changelog.some((entry) => entry.version === version),
      `${id} changelog must record ${version}`,
    );
```

- [ ] **Step 8: Run to verify it passes**

Run: `node --test --test-concurrency=1 tests/studio/claim-verification.test.js tests/studio/competitive-analysis.test.js tests/studio/performance-analysis.test.js tests/studio/architecture.test.js`
Expected: PASS (claim-verification: 10 tests).

- [ ] **Step 9: Commit**

```bash
git add studio/skills/claim-verification/SKILL.md studio/standards/evidence-before-assertion.md studio/skills/quality-review/SKILL.md studio/agents/quality-reviewer.agent.yaml studio/MANIFEST.yaml tests/studio/competitive-analysis.test.js tests/studio/claim-verification.test.js
git commit -m "feat(studio): claim-verification skill; evidence standard 0.5.0 and quality-review 0.3.0

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Backlog status and full-suite verification

**Files:**
- Modify: `docs/superpowers/backlog.md`

**Interfaces:**
- Consumes: everything above. Produces: nothing new.

- [ ] **Step 1: Add the status line**

Append after the last line of `docs/superpowers/backlog.md` (`Proposed order: 1 → 2 → 3, then 4–7 as the gap analyses dictate.`), separated by a blank line:

```markdown
Item 2 status (2026-09-23): claim verification implemented on `feat/claim-verification` (spec `docs/superpowers/specs/2026-09-23-claim-verification-design.md`, command `creatio-os claims check`). Stone-vs-Opinion intake + Two-Views is pending its own spec.
```

- [ ] **Step 2: Run the full suite**

Run: `node --test --test-concurrency=1`
Expected: the only failures are the 7 baseline failures listed in Global Constraints; 37 new tests pass (21 gate, 6 CLI, 10 contract).

- [ ] **Step 3: Smoke-test the command by hand**

Run: `node bin/creatio-os.js claims check tests/fixtures/claims/clean.md --benchmarks tests/fixtures/claims/benchmarks.yaml --corpus tests/fixtures/claims/corpus.md --as-of 2026-09-23 --out /tmp/claims-smoke.md; echo "exit=$?"`
Expected: `claims=3 blocking=0 warnings=0 not_a_claim=0`, `exit=0`; the ledger at `/tmp/claims-smoke.md` opens with `state: draft`.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/backlog.md
git commit -m "docs(backlog): item 2 claim verification status

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
