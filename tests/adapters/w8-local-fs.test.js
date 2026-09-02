// W8 — Local FS Adapter Tests (A–O)
// ============================================================================
// Concrete adapter tests for `adapters/local-fs/`. Each test maps to one
// of the W8 §32 required assertions. The fixture filesystem is created
// in a fresh tmpdir per test (no real client workspace is touched).

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as localFs from '../../adapters/local-fs/local-fs.js';
import { resolveWithinRoot, isInsideRoot } from '../../adapters/local-fs/path-safety.js';
import { ERROR_CODES } from '../../adapters/local-fs/errors.js';

function freshRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'w8-locafs-'));
  return dir;
}

function writeJson(p, obj) {
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, JSON.stringify(obj, null, 2), 'utf-8');
}

const REAL_ROOT = fileURLToPath(new URL('../../verticals', import.meta.url));
const REAL_MANIFEST_PATH = fileURLToPath(new URL(
  '../../verticals/monthly-content-planning/manifest.creatio-vertical.json',
  import.meta.url,
));
const SYNTH_ROOT = fileURLToPath(new URL('../fixtures/verticals', import.meta.url));

// A. local-fs adapter exists under top-level adapters/local-fs/
test('W8 [A] local-fs adapter exists under top-level adapters/local-fs/', () => {
  const adapterPath = fileURLToPath(new URL('../../adapters/local-fs/local-fs.js', import.meta.url));
  const manifestPath = fileURLToPath(new URL('../../adapters/local-fs/manifest.creatio-adapter.json', import.meta.url));
  assert.ok(existsSync(adapterPath), 'local-fs.js must exist');
  assert.ok(existsSync(manifestPath), 'manifest.creatio-adapter.json must exist');
});

// B. conforms to W4 adapter interface
test('W8 [B] local-fs adapter manifest validates against W4 contract', async () => {
  const { validateAdapterManifest } = await import('../../platform-core/public/interfaces/adapter.js');
  const m = localFs.getManifest();
  const result = validateAdapterManifest(m);
  assert.deepEqual(result, { ok: true });
});

// C. stable id = local-fs
test('W8 [C] local-fs adapter id is the stable string "local-fs"', () => {
  assert.equal(localFs.ADAPTER_ID, 'local-fs');
  assert.equal(localFs.getManifest().adapter_id, 'local-fs');
  assert.equal(localFs.health().adapter_id, 'local-fs');
});

// D. health returns deterministic supported result
test('W8 [D] health() returns deterministic available result', () => {
  const h = localFs.health();
  assert.equal(h.state, 'available');
  assert.equal(h.adapter_id, 'local-fs');
  // deterministic: two calls produce equivalent shape (frozen by Object.freeze).
  const h2 = localFs.health();
  assert.equal(h2.state, h.state);
  assert.equal(h2.adapter_id, h.adapter_id);
});

// E. explicit file read works
test('W8 [E] readFile(root, relPath) returns utf-8 content of an explicit file', async () => {
  const root = freshRoot();
  try {
    writeFileSync(join(root, 'hello.txt'), 'hi there', 'utf-8');
    const got = await localFs.readFile(root, 'hello.txt');
    assert.equal(got, 'hi there');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// F. explicit directory listing works
test('W8 [F] listDir(root) returns lexically sorted directory entries with kind', async () => {
  const root = freshRoot();
  try {
    writeFileSync(join(root, 'b.txt'), 'b', 'utf-8');
    writeFileSync(join(root, 'a.txt'), 'a', 'utf-8');
    mkdirSync(join(root, 'd-dir'));
    mkdirSync(join(root, 'c-dir'));
    const list = await localFs.listDir(root);
    assert.deepEqual(list.map((e) => e.name), ['a.txt', 'b.txt', 'c-dir', 'd-dir']);
    assert.equal(list.find((e) => e.name === 'a.txt').kind, 'file');
    assert.equal(list.find((e) => e.name === 'c-dir').kind, 'directory');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// G. not-found behavior is deterministic
test('W8 [G] readFile on a missing path throws deterministic path_not_found', async () => {
  const root = freshRoot();
  try {
    let caught = null;
    try {
      await localFs.readFile(root, 'nope.txt');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught, 'readFile on missing path must throw');
    assert.equal(caught.code, ERROR_CODES.PATH_NOT_FOUND);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// H. file-vs-directory misuse is deterministic
test('W8 [H] readFile on a directory throws deterministic not_a_file', async () => {
  const root = freshRoot();
  try {
    mkdirSync(join(root, 'a-dir'));
    let caught = null;
    try {
      await localFs.readFile(root, 'a-dir');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught, 'readFile on a directory must throw');
    assert.equal(caught.code, ERROR_CODES.NOT_A_FILE);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('W8 [H-2] listDir on a file throws deterministic not_a_directory', async () => {
  const root = freshRoot();
  try {
    writeFileSync(join(root, 'a.txt'), 'a', 'utf-8');
    let caught = null;
    try {
      await localFs.listDir(root, 'a.txt');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught, 'listDir on a file must throw');
    assert.equal(caught.code, ERROR_CODES.NOT_A_DIRECTORY);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// I. configured root escape is blocked
test('W8 [I] resolveWithinRoot blocks ".." traversal escape', () => {
  const root = freshRoot();
  try {
    let caught = null;
    try {
      resolveWithinRoot(root, '..' + sep + 'etc' + sep + 'passwd');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught, 'parent traversal must be rejected');
    assert.equal(caught.code, ERROR_CODES.ROOT_ESCAPE);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('W8 [I-2] resolveWithinRoot blocks absolute-path override escape', () => {
  const root = freshRoot();
  try {
    let caught = null;
    try {
      // /etc/passwd is an absolute path; even if the root is somewhere
      // else, the absolute target must not be reachable.
      resolveWithinRoot(root, '/etc/passwd');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught, 'absolute-path override must be rejected when target is outside root');
    assert.equal(caught.code, ERROR_CODES.ROOT_ESCAPE);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('W8 [I-3] isInsideRoot returns true for safe paths and false for escapes', () => {
  const root = freshRoot();
  try {
    assert.equal(isInsideRoot(root, 'foo/bar'), true);
    assert.equal(isInsideRoot(root, '..' + sep + 'escape'), false);
    assert.equal(isInsideRoot(root, '/etc/passwd'), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// J. no global machine scan
test('W8 [J] adapter code does not perform any global machine scan', () => {
  // Reading the file content for forbidden APIs. We disallow:
  //   - homedir(), userInfo(), env-based root fallbacks that imply a global scan
  //   - reading from /Users, /home, or the user's HOME by default
  const adapterSrc = fileURLToPath(new URL('../../adapters/local-fs/local-fs.js', import.meta.url));
  const safetySrc = fileURLToPath(new URL('../../adapters/local-fs/path-safety.js', import.meta.url));
  // The adapter MUST require the caller to pass a `root`. It MUST NOT
  // default to the user's home directory, to ~/Documents, or to
  // process.cwd(). We grep the source to prove it.
  const a = readFileSync(adapterSrc, 'utf-8');
  const s = readFileSync(safetySrc, 'utf-8');
  for (const banned of ['homedir', 'os.homedir', 'HOME', '/Users', '/home', 'Documents', 'process.cwd()', 'env.HOME']) {
    assert.ok(!a.includes(banned), `local-fs.js must not reference ${banned}`);
    assert.ok(!s.includes(banned), `path-safety.js must not reference ${banned}`);
  }
});

// K. local FS Vertical provider discovers real canonical Vertical from explicit verticals/ root
test('W8 [K] acquireVerticalCandidates discovers the W6 real Vertical from explicit root', async () => {
  const cands = await localFs.acquireVerticalCandidates(REAL_ROOT);
  // The W6 real vertical source tree contains monthly-content-planning
  // (with a valid manifest at the expected location).
  const realMonthly = cands.find((c) => c.manifest && c.manifest.vertical_id === 'monthly-content-planning');
  assert.ok(realMonthly, 'must discover monthly-content-planning from explicit verticals/ root');
  assert.equal(realMonthly.manifest.vertical_version, '0.1.0-experimental');
  assert.ok(typeof realMonthly.source_ref === 'string' && realMonthly.source_ref.startsWith('local-fs://'));
  assert.ok(realMonthly.source_ref.endsWith('manifest.creatio-vertical.json'));
});

test('W8 [K-2] acquireVerticalCandidates works when passed the synthetic fixture root as an explicit argument', async () => {
  const cands = await localFs.acquireVerticalCandidates(SYNTH_ROOT);
  const synth = cands.find((c) => c.manifest && c.manifest.vertical_id === 'synthetic-brand-audit');
  assert.ok(synth, 'must discover the synthetic fixture from the explicit tests/fixtures/ root');
});

// L. provider contains no hardcoded monthly-content-planning id
test('W8 [L] acquireVerticalCandidates code contains no hardcoded monthly-content-planning id', () => {
  const adapterSrc = readFileSync(fileURLToPath(new URL('../../adapters/local-fs/local-fs.js', import.meta.url)), 'utf-8');
  const codeIdx = adapterSrc.indexOf('export');
  const code = codeIdx >= 0 ? adapterSrc.slice(codeIdx) : adapterSrc;
  assert.ok(!code.includes('monthly-content-planning'),
    'acquireVerticalCandidates code section must not hardcode any vertical id');
  assert.ok(!code.includes('synthetic-brand-audit'),
    'acquireVerticalCandidates code section must not hardcode the synthetic fixture id');
});

// M. candidate works with W7 generic discovery
test('W8 [M] candidates produced by acquireVerticalCandidates work with W7 generic discovery', async () => {
  const { discoverIntoRegistry } = await import('../../platform-core/internal/registry/discovery.js');
  const { InMemoryVerticalRegistry } = await import('../../platform-core/internal/registry/in-memory-registry.js');
  const cands = await localFs.acquireVerticalCandidates(REAL_ROOT);
  const reg = new InMemoryVerticalRegistry();
  const result = discoverIntoRegistry(cands, reg);
  assert.ok(result.summary.accepted_count >= 1, 'at least one real Vertical must be accepted');
  assert.equal(result.summary.rejected_count, 0, 'no candidate from the canonical root should be rejected');
});

// N. registry receives real Vertical successfully
test('W8 [N] registry.lookup() finds the real W6 vertical after Local FS acquisition + W7 discovery', async () => {
  const { discoverIntoRegistry } = await import('../../platform-core/internal/registry/discovery.js');
  const { InMemoryVerticalRegistry } = await import('../../platform-core/internal/registry/in-memory-registry.js');
  const cands = await localFs.acquireVerticalCandidates(REAL_ROOT);
  const reg = new InMemoryVerticalRegistry();
  discoverIntoRegistry(cands, reg);
  const got = reg.lookup('monthly-content-planning');
  assert.ok(got, 'registry must hold the real W6 vertical');
  assert.equal(got.vertical_id, 'monthly-content-planning');
});

// O. local FS code contains no Intake/Evidence semantics
test('W8 [O] local-fs code contains no intake/evidence/classification semantics', () => {
  const adapterSrc = readFileSync(fileURLToPath(new URL('../../adapters/local-fs/local-fs.js', import.meta.url)), 'utf-8');
  const codeIdx = adapterSrc.indexOf('export');
  const code = codeIdx >= 0 ? adapterSrc.slice(codeIdx) : adapterSrc;
  for (const banned of [
    'evidence', 'intake', 'approve', 'classification', 'snapshot',
    'content-piece', 'creative-brief', 'monthly', 'pillar',
  ]) {
    assert.ok(!code.toLowerCase().includes(banned.toLowerCase()),
      `local-fs code section must not contain ${banned}`);
  }
});
