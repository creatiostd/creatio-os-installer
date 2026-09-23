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
