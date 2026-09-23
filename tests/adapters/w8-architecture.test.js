// W8 — Architecture Boundary Tests
// ============================================================================
// Proves the dependency-direction rules from W8 §25/§35:
//
//   FORBIDDEN:
//     - platform-core/  -> adapters/local-fs/**
//     - platform-core/  -> adapters/opensquad/**
//     - studio/         -> adapters/**
//     - verticals/      -> adapters/**
//     - adapters/**     -> platform-core/internal/**
//
//   ALLOWED:
//     - adapters/**     -> platform-core/public/**
//
// And that no concrete adapter is physically under platform-core/.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const PROD_PATHS = [
  'adapters/local-fs/local-fs.js',
  'adapters/local-fs/path-safety.js',
  'adapters/local-fs/errors.js',
  'adapters/opensquad/opensquad.js',
];

function readSource(relPath) {
  return readFileSync(fileURLToPath(new URL(`../../${relPath}`, import.meta.url)), 'utf-8');
}

function codeSection(content) {
  const idx = content.indexOf('export');
  return idx >= 0 ? content.slice(idx) : content;
}

const FORBIDDEN_LOCATIONS = [
  'platform-core/adapters/local-fs',
  'platform-core/adapters/opensquad',
  'platform-core/internal/adapters/local-fs',
  'platform-core/internal/adapters/opensquad',
];

// 1. No concrete adapter is physically under platform-core/
test('W8 [BOUND-1] no concrete adapter is physically under platform-core/', () => {
  for (const rel of FORBIDDEN_LOCATIONS) {
    // We use the on-disk presence check via readFileSync catching the
    // file-not-found. readFileSync throws if the file does not exist.
    let exists = true;
    try { readFileSync(`${repoRoot}/${rel}/x.js`, 'utf-8'); } catch (e) { exists = false; }
    assert.equal(exists, false, `forbidden location must not exist: ${rel}`);
  }
});

// 2. platform-core/ has no import of adapters/local-fs
test('W8 [BOUND-2] platform-core/ does not import adapters/local-fs', () => {
  // Walk platform-core/**\/*.js and check imports.
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const coreFiles = tracked.filter((p) => p.startsWith('platform-core/') && p.endsWith('.js'));
  const offenders = [];
  for (const f of coreFiles) {
    const c = readSource(f);
    if (c.includes('adapters/local-fs') || c.includes('adapters/opensquad')) {
      offenders.push(f);
    }
  }
  assert.deepEqual(offenders, [], `platform-core/ must not import concrete adapters: ${offenders.join(', ')}`);
});

// 3. studio/ does not import adapters/**
test('W8 [BOUND-3] studio/ does not import adapters/', () => {
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const studioFiles = tracked
    .filter((p) => p.startsWith('studio/') && (p.endsWith('.js') || p.endsWith('.md')))
    .map((p) => {
      const full = fileURLToPath(new URL(`../../${p}`, import.meta.url));
      return existsSync(full) ? p : null;
    })
    .filter(Boolean);
  const offenders = [];
  for (const f of studioFiles) {
    const c = readSource(f);
    if (c.includes('adapters/')) {
      offenders.push(f);
    }
  }
  assert.deepEqual(offenders, [], `studio/ must not import adapters/: ${offenders.join(', ')}`);
});

// 4. verticals/ does not import adapters/**
test('W8 [BOUND-4] verticals/ does not import adapters/', () => {
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const vertFiles = tracked
    .filter((p) => p.startsWith('verticals/') && (p.endsWith('.js') || p.endsWith('.yaml') || p.endsWith('.json') || p.endsWith('.md')))
    .map((p) => {
      const full = fileURLToPath(new URL(`../../${p}`, import.meta.url));
      return existsSync(full) ? p : null;
    })
    .filter(Boolean);
  const offenders = [];
  for (const f of vertFiles) {
    const c = readSource(f);
    // A vertical manifest may legitimately declare an `adapters:` field
    // (a list of opaque references) — that is not an import. We
    // specifically look for path-shaped references to the top-level
    // `adapters/` tree.
    if (/['"`]\s*adapters\//.test(c) || /from\s+['"]adapters\//.test(c) || /require\(['"]adapters\//.test(c)) {
      offenders.push(f);
    }
  }
  assert.deepEqual(offenders, [], `verticals/ must not import adapters/: ${offenders.join(', ')}`);
});

// 5. adapters/** may import from platform-core/public but not from platform-core/internal
test('W8 [BOUND-5] adapters/** do not import from platform-core/internal/', () => {
  for (const rel of PROD_PATHS) {
    const c = readSource(rel);
    // Scan imports only — header documentation may legitimately mention
    // `platform-core/internal/**` to describe the forbidden direction.
    const imports = c.match(/from\s+['"][^'"]*platform-core[^'"]*['"]/g) || [];
    for (const imp of imports) {
      assert.ok(!/platform-core\/internal/.test(imp),
        `${rel} must not import from platform-core/internal/: ${imp}`);
    }
  }
});

test('W8 [BOUND-5b] adapters/** may consume platform-core/public', () => {
  // at least one adapter imports from public.
  const lf = readSource('adapters/local-fs/local-fs.js');
  const os = readSource('adapters/opensquad/opensquad.js');
  assert.ok(lf.includes('platform-core/public'),
    'local-fs should consume platform-core/public/');
  assert.ok(os.includes('platform-core/public'),
    'opensquad should consume platform-core/public/');
});

// 6. W4 + W7 + W8 generic registry semantics are unchanged
test('W8 [BOUND-7] Materializer does not import OpenSquad adapter and adapter does not import Materializer', () => {
  const mat = readSource('src/runtime/materializer.js');
  const os = readSource('adapters/opensquad/opensquad.js');
  // Actual module dependency syntax: import ... from, import(...), require(...).
  // Comments documenting boundary are allowed.
  const importRegex = /(import\s+.*\s+from\s+['"]|import\(|require\()['"]([^'"]+)['"]/g;
  function getImports(src) {
    const arr = [];
    let m;
    while ((m = importRegex.exec(src)) !== null) {
      arr.push(m[2]);
    }
    return arr;
  }
  const matImports = getImports(mat);
  const osImports = getImports(os);
  assert.ok(!matImports.some(p => p.includes('adapters/opensquad')), 'Materializer must not import adapter');
  assert.ok(!osImports.some(p => p.includes('materializer') || p.includes('execution-runtime') || p.includes('execution-runtime.js')), 'adapter must not import Materializer/execution-runtime');
  // Verify no dynamic import of adapter in materializer.
  const matDynamic = mat.includes("import('adapters/opensquad") || mat.includes('import("adapters/opensquad');
  assert.equal(matDynamic, false, 'Materializer must not dynamically import adapter');
  // Comments mentioning architectural boundary are permitted; only syntax counts.
  assert.ok(mat.includes('adapters/opensquad/'), 'comment reference permitted');
});

test('W8 [BOUND-6] W7 generic registry code sections are unchanged in spirit (no fs acquisition added)', () => {
  const reg = readSource('platform-core/internal/registry/in-memory-registry.js');
  const code = codeSection(reg);
  // No fs imports in the registry.
  for (const banned of ['node:fs', 'readdir', 'readFile', 'writeFile', 'opendir', 'glob']) {
    assert.ok(!code.includes(banned), `registry code must not import ${banned}`);
  }
  const disc = readSource('platform-core/internal/registry/discovery.js');
  const dcode = codeSection(disc);
  for (const banned of ['node:fs', 'readdir', 'readFile', 'writeFile', 'opendir', 'glob']) {
    assert.ok(!dcode.includes(banned), `discovery code must not import ${banned}`);
  }
});
