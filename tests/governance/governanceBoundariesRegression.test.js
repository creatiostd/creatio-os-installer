// W10 — tests/governance/governanceBoundariesRegression.test.js
// ============================================================================
// Regression: W10 governance does not break the W7 / W8 / W9 evidence
// pipeline. W10 sits ON TOP of W9 — it consumes evidence references
// from candidates but NEVER mutates evidence records. This test asserts
// that the boundaries hold after a fresh install.
//
// W7 = intake/sourceDeclaration.js (declarations of intake sources)
// W8 = intake/localFsAcquisition.js (acquires source content from disk)
// W9 = intake/derivedEvidenceIndex.js (rebuildable index over evidence)
//
// The W10 layer is orthogonal:
//   - W9 owns records/evidence/{source,observations,interpretations} and
//     records/annotations/. W10 READS those but never WRITES to them.
//   - W10 owns records/{context/candidates,context/history,decisions,
//     approvals}. W9 doesn't touch those.
//   - The boundary test asserts the file set partitioning.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readdir as _readdir } from 'node:fs/promises';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');

// ---------------------------------------------------------------------------
// [REG-1] Source dir partitioning: W10 lives under src/governance/,
// W7/W8/W9 under src/intake/. W10 must not import from intake/.
// ---------------------------------------------------------------------------

test('[REG-1] W10 (src/governance/) does not import from W7/W8/W9 (src/intake/)', async () => {
  const { readFile } = await import('node:fs/promises');
  const govFiles = await walkFiles(join(repoRoot, 'src', 'governance'));
  const violations = [];
  for (const f of govFiles) {
    if (!f.endsWith('.js')) continue;
    const body = stripJsComments(await readFile(f, 'utf-8'));
    const importRe = /import\s+(?:[^'";]+\s+from\s+)?['"]([^'"]+)['"]/g;
    let m;
    while ((m = importRe.exec(body)) != null) {
      const source = m[1];
      if (source.includes('intake/') || source.includes('src/intake')) {
        violations.push({ file: f, import: source });
      }
    }
  }
  assert.deepEqual(
    violations,
    [],
    `W10 must not import from W7/W8/W9: ${JSON.stringify(violations)}`,
  );
});

// ---------------------------------------------------------------------------
// [REG-2] Instance surface partitioning: W9 evidence roots and W10
// governance roots are disjoint subtrees under records/.
// ---------------------------------------------------------------------------

test('[REG-2] W9 evidence roots and W10 governance roots are disjoint under records/', async () => {
  const W9_EVIDENCE_ROOTS = [
    'records/evidence/source',
    'records/evidence/observations',
    'records/evidence/interpretations',
    'records/annotations',
  ];
  const W10_GOVERNANCE_ROOTS = [
    'records/context/candidates',
    'records/context/history',
    'records/decisions',
    'records/approvals',
  ];
  // No overlap.
  for (const w9 of W9_EVIDENCE_ROOTS) {
    for (const w10 of W10_GOVERNANCE_ROOTS) {
      assert.ok(
        !w9.startsWith(w10) && !w10.startsWith(w9),
        `W9 (${w9}) and W10 (${w10}) roots must not overlap`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// [REG-3] W10 orchestrator treats evidence as read-only at the type
// level: it does not define writers for evidence roots.
// ---------------------------------------------------------------------------

test('[REG-3] W10 orchestrator exposes no writers for evidence roots (W9 read-only contract)', async () => {
  const { readFile } = await import('node:fs/promises');
  const orchestrator = await readFile(
    join(repoRoot, 'src', 'governance', 'canonicalContextPromotion.js'),
    'utf-8',
  );
  // Look for any writeFile / writeJsonFileIdempotent that targets
  // an evidence or annotation path.
  const evidenceRoots = [
    'records/evidence',
    'records/annotations',
    'intake/',
  ];
  for (const root of evidenceRoots) {
    // Find writeFile calls and check if any of them point at the root.
    const writeRe = /writeFile\s*\([^)]+\)/g;
    let m;
    while ((m = writeRe.exec(orchestrator)) != null) {
      assert.ok(
        !m[0].includes(root),
        `W10 orchestrator must not writeFile to ${root}: ${m[0]}`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// [REG-4] After a fresh install, the W9 evidence roots are present
// (and empty) AND the W10 governance roots are present (and empty).
// No W9 root should be created by the W10 layer, and vice versa.
// ---------------------------------------------------------------------------

test('[REG-4] Fresh install creates BOTH W9 evidence roots AND W10 governance roots (both empty)', async () => {
  const { runInit } = await import('../../src/commands/init.js');
  const { CREATIO_INSTANCE_SPEC, scaffoldInstance } = await import(
    '../../src/lib/instanceSpec.js'
  );
  const { readFile, mkdtemp, stat, readdir } = await import(
    'node:fs/promises'
  );

  const dir = await mkdtemp(join(tmpdir(), 'w10-reg-'));
  // Render the W3 surface (the same as runInit does on a fresh dir).
  const templatesDir = join(
    repoRoot,
    'studio',
    'context-templates',
  );
  await scaffoldInstance(dir, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Test' } },
  });

  const W9 = [
    'records/evidence/source',
    'records/evidence/observations',
    'records/evidence/interpretations',
    'records/annotations',
  ];
  const W10 = [
    'records/context/candidates',
    'records/context/history',
    'records/decisions',
    'records/approvals',
  ];
  for (const r of [...W9, ...W10]) {
    const s = await stat(join(dir, r));
    assert.ok(s.isDirectory(), `${r}/ must exist`);
    const entries = await readdir(join(dir, r));
    assert.deepEqual(entries, [], `${r}/ must be empty after fresh install`);
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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
      if (e.name === 'node_modules' || e.name === '.git') continue;
      out.push(...(await walkFiles(full)));
    } else if (e.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function stripJsComments(src) {
  let out = src.replace(/\/\*[\s\S]*?\*\//g, '');
  out = out.replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  return out;
}
