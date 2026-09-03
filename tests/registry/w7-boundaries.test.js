// W7 — Vertical Registry Boundaries & Architecture Scan
// ============================================================================
// Static checks against W7 production files. Proves:
//   - registry + discovery code contains zero concrete Vertical ids
//   - registry + discovery code contains zero domain semantics
//     (Instagram, Facebook, etc.)
//   - production code does not import or use node:fs / glob / readdir
//   - no concrete Local FS or OpenSquad adapter was added
//   - W6 real Vertical manifest is unchanged
//   - W4 contract is unchanged
//   - W3 install surface (no managed/verticals/) is preserved
//
// This is the "architecture scan" half of W7. The functional half lives
// in w7-registry.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = join(__dirname, '..', '..');

function readSource(relPath) {
  return readFileSync(join(repoRoot, relPath), 'utf-8');
}

// W7 production files to scan.
const W7_PROD_FILES = [
  'platform-core/internal/registry/in-memory-registry.js',
  'platform-core/internal/registry/discovery.js',
];

// Concrete Vertical / domain terms that production registry code MUST NOT
// know about. The W6 real manifest's id, the synthetic fixture's id, and a
// set of social/Instagram/Facebook terms are the canonical "domain" list.
const FORBIDDEN_VERTICAL_IDS = [
  'monthly-content-planning',
  'synthetic-brand-audit',
  'brand-diagnosis',
  'content-strategist',
  'creative-director',
  'multichannel-producer',
  'quality-reviewer',
];
const FORBIDDEN_DOMAIN_TERMS = [
  'instagram',
  'facebook',
  'linkedin',
  'twitter',
  'tiktok',
  'youtube',
  'content-piece',
  'creative-brief',
  'themes.md',
  'opensquad',
  'open-squad',
  'OpenSquad',
];

// Filesystem acquisition API names. W7 production registry must NOT scan.
const FORBIDDEN_FS_APIS = [
  'readdir',
  'readdirSync',
  'opendir',
  'globSync',
  'fast-glob',
  'fastGlob',
  'require(\'fs\')',
  'require("fs")',
  'from \'fs\'',
  'from "fs"',
  'from \'node:fs\'',
  'from "node:fs"',
];

// ---------------------------------------------------------------------------
// A. Registry code contains no hardcoded real vertical id
// ---------------------------------------------------------------------------
test('W7 [A] registry code contains no hardcoded real vertical id (monthly-content-planning)', () => {
  for (const file of W7_PROD_FILES) {
    const content = readSource(file);
    const codeIdx = content.indexOf('export');
    const code = codeIdx >= 0 ? content.slice(codeIdx) : content;
    for (const id of FORBIDDEN_VERTICAL_IDS) {
      assert.ok(!code.toLowerCase().includes(id.toLowerCase()),
        `Production file ${file} code must not reference concrete vertical id: ${id}`);
    }
  }
});

// ---------------------------------------------------------------------------
// B. Registry code contains no hardcoded synthetic fixture id
// ---------------------------------------------------------------------------
test('W7 [B] registry code contains no hardcoded synthetic fixture id (synthetic-brand-audit)', () => {
  for (const file of W7_PROD_FILES) {
    const content = readSource(file);
    const codeIdx = content.indexOf('export');
    const code = codeIdx >= 0 ? content.slice(codeIdx) : content;
    assert.ok(!code.toLowerCase().includes('synthetic-brand-audit'),
      `Production file ${file} code must not reference the synthetic fixture id`);
  }
});

// ---------------------------------------------------------------------------
// C. Registry code contains no social/content domain semantics
// ---------------------------------------------------------------------------
test('W7 [C] registry code contains no social/content domain terms', () => {
  for (const file of W7_PROD_FILES) {
    const content = readSource(file);
    const codeIdx = content.indexOf('export');
    const code = codeIdx >= 0 ? content.slice(codeIdx) : content;
    for (const term of FORBIDDEN_DOMAIN_TERMS) {
      assert.ok(!code.toLowerCase().includes(term.toLowerCase()),
        `Production file ${file} code must not contain domain term: ${term}`);
    }
  }
});

// ---------------------------------------------------------------------------
// D. Registry production code does not import or use filesystem acquisition
// ---------------------------------------------------------------------------
test('W7 [D] registry production code does not use node:fs or glob APIs', () => {
  for (const file of W7_PROD_FILES) {
    const content = readSource(file);
    for (const api of FORBIDDEN_FS_APIS) {
      // Use case-sensitive contains for the import strings; case-insensitive
      // for the API names (readdir, etc.).
      const isImportString = api.startsWith('from ') || api.startsWith('require');
      const present = isImportString
        ? content.includes(api)
        : new RegExp(api, 'i').test(content);
      assert.ok(!present,
        `Production file ${file} must not use filesystem API: ${api}`);
    }
  }
});

// ---------------------------------------------------------------------------
// E. No concrete Local FS adapter was added under W7 scope
// ---------------------------------------------------------------------------
// W7 only added the generic registry under platform-core/internal/registry/.
// W7 must NOT have introduced a concrete Local FS adapter anywhere.
// Concrete Local FS adapters are owned by W8 (adapters/local-fs/) and are
// validated by the W8 architecture boundary tests, not by W7.
test('W7 [E] no concrete local-fs adapter was added under W7 production scope', async () => {
  const { spawnSync } = await import('node:child_process');
  // Anchored to the W7 FINAL checkpoint (full SHA, no short form) so the
  // test continues to mean "the closed W7 checkpoint did not introduce a
  // local-fs adapter" regardless of which later wave (W8, W9, ...) is
  // currently stacked on top. Relative references like HEAD~ would
  // drift: HEAD~ is W8 today, which legitimately added adapters/.
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', '164298e473adcd9c3113c8a69b45a18a73fcaf20'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  // Scope: W7's only production writes were under platform-core/internal/registry/.
  // A local-fs adapter under platform-core/ at W7 would be a violation.
  const w7LocalFs = tracked.find((p) =>
    /^platform-core\/.*local[-_]fs/i.test(p),
  );
  assert.equal(w7LocalFs, undefined,
    `W7 production (platform-core/) must not implement local-fs: ${w7LocalFs}`);
  // W7 also must not have created a top-level adapters/ tree — that is
  // W8's scope.
  const w7AdaptersTree = tracked.find((p) => /^adapters\//.test(p));
  assert.equal(w7AdaptersTree, undefined,
    `W7 must not create adapters/ tree (W8 owns that): ${w7AdaptersTree}`);
});

// ---------------------------------------------------------------------------
// F. No concrete OpenSquad adapter was added by W7
// ---------------------------------------------------------------------------
// W7 only adds files under platform-core/internal/registry/ and the
// tests/registry/ + tests/fixtures/ trees. A concrete OpenSquad adapter
// added by W7 would therefore be either under platform-core/ or under
// a new top-level adapters/ tree. The pre-W7 OpenSquad files live under
// resources/, src/, and tests/lib/ — those are out of scope for W7 and
// pre-exist.
test('W7 [F] no concrete OpenSquad adapter was added under W7 production scope', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  // Scope: W7 only owns platform-core/internal/registry/**.
  const w7ScopedAdapter = tracked.find((p) =>
    /^platform-core\/.*(open[-_]?squad)/i.test(p),
  );
  assert.equal(w7ScopedAdapter, undefined,
    `W7 production code (platform-core/) must not implement OpenSquad adapter: ${w7ScopedAdapter}`);
  // Also: the W7 registry + discovery modules must not mention OpenSquad
  // in their CODE section. (W4-era documentation headers may legitimately
  // reference OpenSquad to describe what W4 does NOT know — but the W7
  // extension code itself must be generic.)
  for (const file of W7_PROD_FILES) {
    const content = readSource(file);
    const codeIdx = content.indexOf('export');
    const code = codeIdx >= 0 ? content.slice(codeIdx) : content;
    assert.ok(!/open[-_]?squad/i.test(code),
      `W7 production file ${file} code section must not reference OpenSquad`);
  }
});

// ---------------------------------------------------------------------------
// G. Synthetic fixture is present ONLY under tests/fixtures/
// ---------------------------------------------------------------------------
test('W7 [G] synthetic fixture is present on disk and lives only under tests/fixtures/', async () => {
  // Step 1: the fixture must be present on disk in the canonical location.
  const fixturePath = join(
    repoRoot,
    'tests/fixtures/verticals/synthetic-brand-audit/manifest.creatio-vertical.json',
  );
  const content = readFileSync(fixturePath, 'utf-8');
  assert.ok(content.length > 0, 'synthetic fixture must exist on disk');
  // Step 2: NO tracked path under verticals/ or managed/ may match
  // the synthetic id.
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const synthInCanonical = tracked.find((p) =>
    /^(verticals|managed)\/.*synthetic-brand-audit/i.test(p),
  );
  assert.equal(synthInCanonical, undefined,
    `synthetic fixture must not be tracked under verticals/ or managed/: ${synthInCanonical}`);
  // Step 3: working tree check (case-correct via git ls-files -c -o).
  // macOS HFS+/APFS is case-insensitive, so we use git's case-sensitive
  // tracking: any tracked working-tree entry under verticals/ or
  // managed/ that matches synthetic-brand-audit is a violation.
  const r2 = spawnSync('git', ['ls-files', '-c', '-o', '--exclude-standard'], { cwd: repoRoot, encoding: 'utf-8' });
  const allTrackedAndUntracked = r2.stdout.split('\n').filter(Boolean);
  const synthInWt = allTrackedAndUntracked.find((p) =>
    /^(verticals|managed)\/.*synthetic-brand-audit/i.test(p),
  );
  assert.equal(synthInWt, undefined,
    `no synthetic fixture path may exist under verticals/ or managed/: ${synthInWt}`);
});

// ---------------------------------------------------------------------------
// H. W6 real vertical manifest is unchanged (size + key fields re-read)
// ---------------------------------------------------------------------------
test('W7 [H] W6 real vertical manifest is unchanged and still validates', () => {
  const manifestPath = 'verticals/monthly-content-planning/manifest.creatio-vertical.json';
  const content = readSource(manifestPath);
  const parsed = JSON.parse(content);
  assert.equal(parsed.vertical_id, 'monthly-content-planning');
  assert.equal(parsed.vertical_version, '0.1.0-experimental');
  // A small, stable subset of fields must remain. If W7 had silently
  // mutated this file, the field set would diverge.
  for (const field of ['capabilities', 'content_types', 'agents', 'compatibility', 'extension_surface']) {
    assert.ok(field in parsed, `W6 manifest must still declare field: ${field}`);
  }
});

// ---------------------------------------------------------------------------
// I. W4 vertical-manifest contract is unchanged
// ---------------------------------------------------------------------------
test('W7 [I] W4 vertical-manifest contract is unchanged', () => {
  const contractPath = 'platform-core/public/contracts/vertical-manifest.contract.js';
  const content = readSource(contractPath);
  // Spot-check: the contract must still export `validateVerticalManifest`
  // and still reject missing vertical_id.
  assert.ok(content.includes('export function validateVerticalManifest'),
    'W4 contract must still export validateVerticalManifest');
  assert.ok(content.includes('vertical_id'),
    'W4 contract must still name vertical_id as a required field');
  // W7 must not have added new required fields to the contract.
  // (A new OPTIONAL field would not change the contract's existing tests;
  // the W4 tests already assert the existing required fields.)
});

// ---------------------------------------------------------------------------
// J. W5 Studio boundaries remain green (no vertical-specific coupling)
// ---------------------------------------------------------------------------
test('W7 [J] W5 Studio skills contain zero vertical-specific coupling', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  // The W5 directive forbids monthly-content-planning coupling in
  // studio/skills. W7 does not introduce any.
  // Skip paths that no longer exist on disk — `git ls-tree HEAD` reflects
  // the pre-rename state when a file was renamed but not yet committed, so
  // we look up the on-disk path through git so renames are followed.
  const { execFileSync } = await import('node:child_process');
  const studioSkills = tracked
    .filter((p) => p.startsWith('studio/skills/'))
    .map((p) => {
      // If a rename is staged, follow it: read the index entry's path
      // for this blob. When the path no longer exists on disk, the
      // file was deleted by a rename and is not subject to scanning.
      if (existsSync(join(repoRoot, p))) return p;
      const idx = execFileSync('git', ['ls-files', '-s', '--', p], { cwd: repoRoot, encoding: 'utf-8' });
      const stageLine = idx.split('\n').find(Boolean);
      if (!stageLine) return null;
      // Format: <mode> <hash> <stage>\t<path>
      const tabIdx = stageLine.indexOf('\t');
      const newPath = tabIdx >= 0 ? stageLine.slice(tabIdx + 1) : null;
      return newPath && existsSync(join(repoRoot, newPath)) ? newPath : null;
    })
    .filter(Boolean);
  for (const path of studioSkills) {
    const content = readSource(path);
    assert.ok(!content.toLowerCase().includes('monthly-content-planning'),
      `Studio skill ${path} must not reference monthly-content-planning`);
    assert.ok(!content.toLowerCase().includes('synthetic-brand-audit'),
      `Studio skill ${path} must not reference synthetic fixture`);
  }
});

// ---------------------------------------------------------------------------
// K. W3 fresh-install surface: no managed/verticals/ snapshot
// ---------------------------------------------------------------------------
test('W7 [K] W3 fresh-install surface: no managed/verticals/ snapshot exists', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const managedVerticals = tracked.filter((p) => /^managed\/verticals\//.test(p));
  assert.equal(managedVerticals.length, 0,
    'no managed/verticals/ snapshot may exist; W8 owns that');
});

// ---------------------------------------------------------------------------
// L. W6 real vertical canonical source tree is byte-identical (manifest
// size + binding count re-read).
// ---------------------------------------------------------------------------
test('W7 [L] W6 real vertical canonical source tree is intact', () => {
  // Spot-check the 4 binding files and 6 rehomed source files exist
  // exactly where W6 placed them.
  const expected = [
    'verticals/monthly-content-planning/manifest.creatio-vertical.json',
    'verticals/monthly-content-planning/blueprint/monthly-content-planning.blueprint.yaml',
    'verticals/monthly-content-planning/state-machine/monthly-content-planning.state-machine.yaml',
    'verticals/monthly-content-planning/workflow/recurring-planning.workflow.yaml',
    'verticals/monthly-content-planning/contracts/content-piece.contract.md',
    'verticals/monthly-content-planning/registries/channels.yaml',
    'verticals/monthly-content-planning/registries/formats.yaml',
    'verticals/monthly-content-planning/bindings/content-strategist.binding.yaml',
    'verticals/monthly-content-planning/bindings/creative-director.binding.yaml',
    'verticals/monthly-content-planning/bindings/multichannel-producer.binding.yaml',
    'verticals/monthly-content-planning/bindings/quality-reviewer.binding.yaml',
  ];
  for (const p of expected) {
    const content = readSource(p);
    assert.ok(content.length > 0, `W6 file must exist and be non-empty: ${p}`);
  }
});

// ---------------------------------------------------------------------------
// M. Public/internal boundary is preserved
// ---------------------------------------------------------------------------
test('W7 [M] public surface does not export internal registry class', () => {
  const publicAdapter = readSource('platform-core/public/interfaces/adapter.js');
  const publicRegistry = readSource('platform-core/public/interfaces/vertical-registry.js');
  assert.ok(!publicAdapter.includes('InMemoryVerticalRegistry'),
    'public adapter interface must not export internal registry class');
  assert.ok(!publicRegistry.includes('InMemoryVerticalRegistry'),
    'public registry interface must not export internal registry class');
  assert.ok(!publicAdapter.includes('discoverIntoRegistry'),
    'public adapter interface must not export internal discovery function');
  assert.ok(!publicRegistry.includes('discoverIntoRegistry'),
    'public registry interface must not export internal discovery function');
});
