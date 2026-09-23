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
