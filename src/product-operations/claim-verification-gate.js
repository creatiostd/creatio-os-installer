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
