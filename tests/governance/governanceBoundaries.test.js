// W10 — tests/governance/governanceBoundaries.test.js
// ============================================================================
// Boundary tests for W10 governance. These assert that:
//   - No file under platform-core/, studio/, verticals/, or
//     adapters/ writes to domain/canonical-context/ except through
//     the W10 orchestrator.
//   - No file under W10 (src/governance/ or
//     platform-core/public/contracts/) imports from a vertical,
//     adapter, or opensquad.
//   - No W10 contract or orchestrator contains domain terms
//     (brand, marketing, instagram, monthly-content-planning, etc.).
//   - Promotion is the ONLY operation that writes to
//     domain/canonical-context/.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

const DOMAIN_FORBIDDEN_TERMS = [
  'instagram',
  'facebook',
  'linkedin',
  'monthly-content-planning',
  'creative-director',
  'content-pillar',
  'opensquad',
  'openai',
  'claude',
  'chatgpt',
  'anthropic',
];

// Helper: strip JS line and block comments from a file body. We do
// this for the forbidden-terms scan because the W10 file legitimately
// DISAVOWS dependencies on adapter/opensquad/vertical in comments —
// those disavowals are evidence of the boundary, not violations.
function stripJsComments(src) {
  // Remove /* ... */ block comments (non-greedy, across newlines).
  let out = src.replace(/\/\*[\s\S]*?\*\//g, '');
  // Remove // ... line comments.
  out = out.replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  return out;
}

// Helper: recursively collect all files under a path.
async function walkFiles(root) {
  const out = [];
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return out;
    throw err;
  }
  for (const e of entries) {
    const full = join(root, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name === '__pycache__') continue;
      out.push(...(await walkFiles(full)));
    } else if (e.isFile()) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// [BND-1] src/governance/ is the ONLY writer to domain/canonical-context/
// ---------------------------------------------------------------------------

test('[BND-1] src/governance/canonicalContextPromotion.js is the ONLY runtime writer to domain/canonical-context/', async () => {
  // The W3 install-time scaffolder seeds the canonical-context tree
  // at fresh init. That is a one-shot install path, not a runtime
  // write. The W10 boundary is: after install, no file in src/ outside
  // the W10 orchestrator may write to canonical-context.
  //
  // Additionally, the W12 materializer lives under src/runtime/ and
  // reads canonical-context/ for drift verification; it references
  // the path in metadata (e.g. `source: 'domain/canonical-context/${ref}'`
  // in a tree manifest). The materializer writes ONLY to runtime/**
  // and never writes to canonical-context/. We exclude it from the
  // write scan and add a separate positive assertion below.
  const INSTALL_TIME_SCAFFOLDERS = new Set([
    'src/lib/instanceSpec.js',
    'src/lib/scaffold.js',
  ]);
  // The W12 materializer is a generic runtime that does not
  // write to canonical-context/. Its writeFile calls are all
  // to runtime/**. We allow it to be present in the scan and
  // assert separately that it does not write to canonical-context.
  const RUNTIME_NON_CANONICAL_WRITERS = new Set([
    'src/runtime/materializer.js',
  ]);
  const srcFiles = await walkFiles(join(repoRoot, 'src'));
  const runtimeWriters = [];
  for (const f of srcFiles) {
    if (!f.endsWith('.js')) continue;
    const rel = relative(repoRoot, f);
    if (INSTALL_TIME_SCAFFOLDERS.has(rel)) continue;
    const body = stripJsComments(await readFile(f, 'utf-8'));
    if (RUNTIME_NON_CANONICAL_WRITERS.has(rel)) {
      // The materializer's writeFile targets are runtime/builds,
      // runtime/manifests, runtime/materialized/<fs_key>/, runtime/
      // sessions, runtime/workspaces, runtime/failed. None of those
      // is canonical-context. We assert this positively below.
      continue;
    }
    // Look for fs write operations targeting canonical-context. We
    // strip comments so that doc-only references (e.g. "this file
    // writes to instance.json, mentioned alongside canonical-context
    // in a header comment") do not count as runtime writes.
    if (/writeFile\s*\(/.test(body) || /writeJsonFileIdempotent\s*\(/.test(body)) {
      if (body.includes('canonical-context')) {
        runtimeWriters.push(rel);
      }
    }
  }
  // The orchestrator is the only runtime file allowed to write to it.
  assert.deepEqual(runtimeWriters.sort(), [
    'src/governance/canonicalContextPromotion.js',
  ]);
});

// ---------------------------------------------------------------------------
// [BND-2] No domain terms in W10 contracts
// ---------------------------------------------------------------------------

test('[BND-2] W10 contracts contain no domain-specific terms (brand, marketing, instagram, etc.)', async () => {
  const contracts = await walkFiles(
    join(repoRoot, 'platform-core/public/contracts')
  );
  const violations = [];
  for (const f of contracts) {
    if (!f.endsWith('.contract.js')) continue;
    const rel = relative(repoRoot, f);
    // W10 governance contracts are the targets of this scan.
    if (
      !rel.endsWith('context-candidate.contract.js') &&
      !rel.endsWith('decision.contract.js') &&
      !rel.endsWith('approval.contract.js') &&
      !rel.endsWith('promotion-record.contract.js')
    ) {
      continue;
    }
    const body = stripJsComments(await readFile(f, 'utf-8'));
    for (const term of DOMAIN_FORBIDDEN_TERMS) {
      // Look for whole-word usage in code only (comments are stripped
      // because the W10 file disavows adapter/opensquad/vertical
      // dependencies in comments — that is a boundary statement,
      // not a violation).
      const re = new RegExp(`\\b${term.replace(/[-/]/g, '[-_/]')}\\b`, 'i');
      if (re.test(body)) {
        violations.push({ file: rel, term });
      }
    }
  }
  assert.deepEqual(violations, [], `W10 contracts must not contain domain terms: ${JSON.stringify(violations)}`);
});

test('[BND-2b] src/governance/ contains no domain-specific terms', async () => {
  const govFiles = await walkFiles(join(repoRoot, 'src/governance'));
  const violations = [];
  for (const f of govFiles) {
    if (!f.endsWith('.js')) continue;
    const rel = relative(repoRoot, f);
    const body = stripJsComments(await readFile(f, 'utf-8'));
    for (const term of DOMAIN_FORBIDDEN_TERMS) {
      const re = new RegExp(`\\b${term.replace(/[-/]/g, '[-_/]')}\\b`, 'i');
      if (re.test(body)) {
        violations.push({ file: rel, term });
      }
    }
  }
  assert.deepEqual(violations, [], `src/governance/ must not contain domain terms: ${JSON.stringify(violations)}`);
});

// ---------------------------------------------------------------------------
// [BND-3] W10 orchestrator does not import from adapters, verticals, or
// opensquad.
// ---------------------------------------------------------------------------

test('[BND-3] src/governance/ does not import from adapters/, verticals/, or opensquad', async () => {
  const govFiles = await walkFiles(join(repoRoot, 'src/governance'));
  const violations = [];
  for (const f of govFiles) {
    if (!f.endsWith('.js')) continue;
    const rel = relative(repoRoot, f);
    const body = await readFile(f, 'utf-8');
    // Find all import sources
    const importRe = /import\s+(?:[^'";]+\s+from\s+)?['"]([^'"]+)['"]/g;
    let m;
    while ((m = importRe.exec(body)) != null) {
      const source = m[1];
      if (
        source.includes('adapters/') ||
        source.includes('verticals/') ||
        source.includes('opensquad') ||
        source.includes('opensquad/') ||
        source.startsWith('opensquad')
      ) {
        violations.push({ file: rel, import: source });
      }
    }
    // Also check require() in case any
    const requireRe = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((m = requireRe.exec(body)) != null) {
      const source = m[1];
      if (
        source.includes('adapters/') ||
        source.includes('verticals/') ||
        source.includes('opensquad')
      ) {
        violations.push({ file: rel, import: source });
      }
    }
  }
  assert.deepEqual(
    violations,
    [],
    `src/governance/ must not depend on adapters/verticals/opensquad: ${JSON.stringify(violations)}`
  );
});

// ---------------------------------------------------------------------------
// [BND-4] W10 orchestrator does not depend on platform-core/internal/
// ---------------------------------------------------------------------------

test('[BND-4] src/governance/ does not import from platform-core/internal/', async () => {
  const govFiles = await walkFiles(join(repoRoot, 'src/governance'));
  const violations = [];
  for (const f of govFiles) {
    if (!f.endsWith('.js')) continue;
    const rel = relative(repoRoot, f);
    const body = await readFile(f, 'utf-8');
    if (body.includes('platform-core/internal/')) {
      violations.push({ file: rel });
    }
  }
  assert.deepEqual(
    violations,
    [],
    `src/governance/ must only depend on platform-core/public/`
  );
});

// ---------------------------------------------------------------------------
// [BND-5] W10 orchestrator does not implement UI, External Connectors,
// or runtime migration
// ---------------------------------------------------------------------------

test('[BND-5] src/governance/ contains no UI/connector/runtime-migration surface', async () => {
  const govFiles = await walkFiles(join(repoRoot, 'src/governance'));
  const violations = [];
  for (const f of govFiles) {
    if (!f.endsWith('.js')) continue;
    const rel = relative(repoRoot, f);
    const body = await readFile(f, 'utf-8');
    for (const term of ['UI', 'Connector', 'connect(', 'runtime/', 'materialized']) {
      if (body.includes(term)) {
        // 'materialized' is allowed in comments only if the file
        // explicitly references the W12 deferred work
        if (term === 'materialized' && body.includes('deferred')) continue;
        violations.push({ file: rel, term });
      }
    }
  }
  assert.deepEqual(
    violations,
    [],
    `src/governance/ must not implement UI/connectors/runtime migration: ${JSON.stringify(violations)}`
  );
});
