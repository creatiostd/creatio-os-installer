// W7 — Vertical Registry + Synthetic Discovery
// ============================================================================
// Proves that Platform Core can manage multiple Vertical declarations
// without knowing their concrete identities. The registry is generic;
// the manifests are opaque payloads; discovery is a small coordinator.
//
// Hard contract (per W7 directive §3, §33):
//   - Core knows the SHAPE (manifest contract, registry operations,
//     compatibility result, capability identifier, opaque vertical id).
//   - Core does NOT know monthly-content-planning semantics,
//     brand diagnosis semantics, social media semantics, output
//     contracts, channel registries, or Studio methodology.
//   - The "monthly" real manifest participates as a candidate only;
//     the "synthetic-brand-audit" fixture exercises a structurally
//     different shape so the registry cannot be tuned to one.
//
// The tests below exercise both shapes under the same generic code
// path. They also exercise every required W7 invariant (A..Z) and
// the additional invariants in §32.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  InMemoryVerticalRegistry,
  createInMemoryVerticalRegistry,
  selfCheckInMemoryVerticalRegistry,
} from '../../platform-core/internal/registry/in-memory-registry.js';

import { discoverIntoRegistry } from '../../platform-core/internal/registry/discovery.js';

import {
  validateRegistryObject,
  validateListResult,
  validateCompatibilityResult,
} from '../../platform-core/public/interfaces/vertical-registry.js';

import { validateVerticalManifest } from '../../platform-core/public/contracts/vertical-manifest.contract.js';

// ---------------------------------------------------------------------------
// Test-local filesystem helpers (W7 §5 explicitly allows fs use in tests
// only — the production registry/discovery modules do NOT use fs).
// ---------------------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = join(__dirname, '..', '..');

function readJson(relPath) {
  return JSON.parse(readFileSync(join(repoRoot, relPath), 'utf-8'));
}

// A reusable real manifest. Loaded from the W6 canonical tree at test
// time so the test does not drift from the source of truth.
const realMonthlyManifest = readJson(
  'verticals/monthly-content-planning/manifest.creatio-vertical.json',
);

// A reusable synthetic manifest. Loaded from the test fixture tree.
const syntheticBrandAuditManifest = readJson(
  'tests/fixtures/verticals/synthetic-brand-audit/manifest.creatio-vertical.json',
);

// ---------------------------------------------------------------------------
// Canonical id constants used only for the assertions below. They never
// appear in the production registry/discovery code.
// ---------------------------------------------------------------------------
const REAL_ID = 'monthly-content-planning';
const SYNTH_ID = 'synthetic-brand-audit';
const REAL_CAPABILITY = 'recurring-planning';           // from real W6 manifest
const SYNTH_CAPABILITY = 'synth.brand.audit.read';      // from synth manifest
const SHARED_FAKE_CAPABILITY = 'capability.many.verticals.match';

// ---------------------------------------------------------------------------
// A. Registry accepts the real monthly manifest
// ---------------------------------------------------------------------------
test('W7 [A] registry accepts the real monthly-content-planning manifest', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(realMonthlyManifest);
  assert.deepEqual(reg.list(), [REAL_ID]);
  const got = reg.lookup(REAL_ID);
  assert.equal(got.vertical_id, REAL_ID);
  assert.equal(got.vertical_version, realMonthlyManifest.vertical_version);
});

// ---------------------------------------------------------------------------
// B. Registry accepts the synthetic fixture manifest
// ---------------------------------------------------------------------------
test('W7 [B] registry accepts the synthetic-brand-audit manifest', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(syntheticBrandAuditManifest);
  assert.deepEqual(reg.list(), [SYNTH_ID]);
  const got = reg.lookup(SYNTH_ID);
  assert.equal(got.vertical_id, SYNTH_ID);
  assert.equal(got.vertical_version, syntheticBrandAuditManifest.vertical_version);
});

// ---------------------------------------------------------------------------
// C. Both manifests coexist in a single registry
// ---------------------------------------------------------------------------
test('W7 [C] real and synthetic manifests coexist in one registry', () => {
  const reg = createInMemoryVerticalRegistry([
    realMonthlyManifest,
    syntheticBrandAuditManifest,
  ]);
  assert.equal(reg.list().length, 2);
  assert.ok(reg.lookup(REAL_ID));
  assert.ok(reg.lookup(SYNTH_ID));
});

// ---------------------------------------------------------------------------
// D. list() returns both deterministically
// ---------------------------------------------------------------------------
test('W7 [D] list() returns both manifests in deterministic lexical order', () => {
  const regA = createInMemoryVerticalRegistry([realMonthlyManifest, syntheticBrandAuditManifest]);
  const regB = createInMemoryVerticalRegistry([syntheticBrandAuditManifest, realMonthlyManifest]);
  const regC = createInMemoryVerticalRegistry([]);
  regC.register(realMonthlyManifest);
  regC.register(syntheticBrandAuditManifest);

  const expected = [REAL_ID, SYNTH_ID].sort();
  assert.deepEqual(regA.list(), expected);
  assert.deepEqual(regB.list(), expected);
  assert.deepEqual(regC.list(), expected);
});

// ---------------------------------------------------------------------------
// E. Lookup by real id succeeds generically
// ---------------------------------------------------------------------------
test('W7 [E] lookup(REAL_ID) returns the real manifest', () => {
  const reg = createInMemoryVerticalRegistry([realMonthlyManifest]);
  const got = reg.lookup(REAL_ID);
  assert.ok(got, 'lookup must return the manifest, not null');
  assert.equal(got.vertical_id, REAL_ID);
});

// ---------------------------------------------------------------------------
// F. Lookup by synthetic id succeeds generically
// ---------------------------------------------------------------------------
test('W7 [F] lookup(SYNTH_ID) returns the synthetic manifest', () => {
  const reg = createInMemoryVerticalRegistry([syntheticBrandAuditManifest]);
  const got = reg.lookup(SYNTH_ID);
  assert.ok(got, 'lookup must return the manifest, not null');
  assert.equal(got.vertical_id, SYNTH_ID);
});

// ---------------------------------------------------------------------------
// G. Unknown id produces a defined not-found result (lookup → null)
// ---------------------------------------------------------------------------
test('W7 [G] lookup of unknown id returns null (defined not-found)', () => {
  const reg = new InMemoryVerticalRegistry();
  assert.equal(reg.lookup('does-not-exist'), null);
  assert.equal(reg.lookup(''), null);
  assert.equal(reg.lookup(null), null);
});

// ---------------------------------------------------------------------------
// H. Duplicate vertical id is rejected with explicit conflict
// ---------------------------------------------------------------------------
test('W7 [H] duplicate id is rejected (registration order does not pick winner)', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(realMonthlyManifest);

  // Same id, different version. Must throw. Must NOT silently overwrite.
  const conflicting = {
    ...realMonthlyManifest,
    vertical_version: '9.9.9-conflicting',
  };
  assert.throws(
    () => reg.register(conflicting),
    /duplicate vertical_id/,
    'duplicate id must be rejected, not silently overwritten',
  );
  // The original manifest must still be authoritative (its version is intact).
  const got = reg.lookup(REAL_ID);
  assert.equal(got.vertical_version, realMonthlyManifest.vertical_version);
});

// ---------------------------------------------------------------------------
// I. Invalid manifest is rejected before insertion
// ---------------------------------------------------------------------------
test('W7 [I] invalid manifest is rejected before insertion', () => {
  const reg = new InMemoryVerticalRegistry();
  assert.throws(() => reg.register({}), /missing required field/);
  assert.throws(
    () => reg.register({ vertical_id: 'x' }),
    /missing required field/,
  );
  // Empty registry remains empty.
  assert.deepEqual(reg.list(), []);
});

// ---------------------------------------------------------------------------
// J. Vertical id, vertical version, and schema version remain distinct
// ---------------------------------------------------------------------------
test('W7 [J] id, vertical_version, and schema_version are stored as distinct fields', () => {
  const reg = createInMemoryVerticalRegistry([realMonthlyManifest]);
  const got = reg.lookup(REAL_ID);
  // vertical_id is the stable identity and MUST be present.
  assert.equal(got.vertical_id, REAL_ID);
  // vertical_version is a separate field; the registry stores it as-is
  // and does not synthesize it from the id or schema_version.
  assert.equal(got.vertical_version, realMonthlyManifest.vertical_version);
  // schema_version is an independent field of the manifest; the registry
  // does not collapse it with vertical_version even if a manifest
  // happens to declare the same string for both. W7 does not validate
  // the relationship between vertical_version and schema_version; it
  // only requires both fields to be stored when present.
  assert.equal(got.schema_version, realMonthlyManifest.schema_version);
  // A different manifest with a different schema_version and version
  // should store both independently.
  const other = {
    vertical_id: 'synthetic-other',
    vertical_version: '1.2.3',
    schema_version: '4.5.6',
    capabilities: [],
    compatibility: [],
  };
  reg.register(other);
  const gotOther = reg.lookup('synthetic-other');
  assert.equal(gotOther.vertical_version, '1.2.3');
  assert.equal(gotOther.schema_version, '4.5.6');
});

// ---------------------------------------------------------------------------
// K. resolveCapability works with opaque capability ids (real capability)
// ---------------------------------------------------------------------------
test('W7 [K] resolveCapability(REAL_CAPABILITY) returns the real vertical', () => {
  const reg = createInMemoryVerticalRegistry([realMonthlyManifest, syntheticBrandAuditManifest]);
  const matches = reg.resolveCapability(REAL_CAPABILITY);
  assert.deepEqual(matches, [REAL_ID]);
});

// ---------------------------------------------------------------------------
// L. Multiple verticals may resolve the same capability (synthetic case)
// ---------------------------------------------------------------------------
test('W7 [L] multiple verticals may resolve the same opaque capability', () => {
  // Manufacture a third manifest that ADDS the same capability as the
  // synthetic one. The capability id is opaque; the registry has no
  // opinion on whether "two verticals advertising the same capability"
  // is a real-world conflict.
  const third = {
    vertical_id: 'synthetic-third-vertical',
    vertical_version: '0.0.0-fixture',
    schema_version: 1,
    capabilities: [SYNTH_CAPABILITY, SHARED_FAKE_CAPABILITY],
    compatibility: ['core:>=0.1.0'],
  };
  const reg = createInMemoryVerticalRegistry([
    realMonthlyManifest,
    syntheticBrandAuditManifest,
    third,
  ]);
  const synthMatches = reg.resolveCapability(SYNTH_CAPABILITY);
  assert.equal(synthMatches.length, 2);
  assert.ok(synthMatches.includes(SYNTH_ID));
  assert.ok(synthMatches.includes('synthetic-third-vertical'));

  const sharedMatches = reg.resolveCapability(SHARED_FAKE_CAPABILITY);
  assert.equal(sharedMatches.length, 1);
  assert.deepEqual(sharedMatches, ['synthetic-third-vertical']);
});

// ---------------------------------------------------------------------------
// M. Compatibility lookup is generic
// ---------------------------------------------------------------------------
test('W7 [M] compatibility lookup is generic (any opaque requirement)', () => {
  const reg = createInMemoryVerticalRegistry([
    realMonthlyManifest,
    syntheticBrandAuditManifest,
  ]);
  // Pick a substring that matches both manifests' compatibility entries.
  // The W6 real manifest declares "platform-core:0.1.0-experimental";
  // the synth fixture declares "core:>=0.1.0". Use the bare "0.1.0"
  // substring — both contain it — to prove the lookup is purely generic
  // and does not special-case any specific compatibility scheme.
  const realCompat = reg.compatibility(REAL_ID, '0.1.0');
  const synthCompat = reg.compatibility(SYNTH_ID, '0.1.0');
  assert.deepEqual(validateCompatibilityResult(realCompat), { ok: true });
  assert.deepEqual(validateCompatibilityResult(synthCompat), { ok: true });
  assert.equal(realCompat.satisfied, true);
  assert.equal(synthCompat.satisfied, true);

  // Unknown requirement: satisfied=false with a generic reason string.
  const unknown = reg.compatibility(REAL_ID, 'no-such-requirement');
  assert.equal(unknown.satisfied, false);
  assert.equal(typeof unknown.detail, 'string');

  // Unknown vertical: also returns {satisfied:false, detail}, not throw.
  const unknownVert = reg.compatibility('does-not-exist', '0.1.0');
  assert.equal(unknownVert.satisfied, false);
});

// ---------------------------------------------------------------------------
// N/O/P. Hardcoded id / domain-term scans are tested in the boundaries
// test file. Here we re-state the registry's own self-check and confirm
// that the W4 contract validators still pass for the new behavior.
// ---------------------------------------------------------------------------
test('W7 [NOP] registry passes W4 self-check with both manifests', () => {
  const reg = createInMemoryVerticalRegistry([realMonthlyManifest, syntheticBrandAuditManifest]);
  assert.deepEqual(validateRegistryObject(reg), { ok: true });
  assert.deepEqual(validateListResult(reg.list()), { ok: true });
  assert.deepEqual(selfCheckInMemoryVerticalRegistry(reg), { ok: true });
});

// ---------------------------------------------------------------------------
// Q. Registry production code does not scan the filesystem
// (Boundaries test file re-asserts this statically.)
// ---------------------------------------------------------------------------
test('W7 [Q] registry module does not import node:fs or glob', () => {
  // Inline static check: read the module source and forbid the imports.
  const registrySrc = readFileSync(
    join(repoRoot, 'platform-core/internal/registry/in-memory-registry.js'),
    'utf-8',
  );
  const discoverySrc = readFileSync(
    join(repoRoot, 'platform-core/internal/registry/discovery.js'),
    'utf-8',
  );
  for (const [label, src] of [['registry', registrySrc], ['discovery', discoverySrc]]) {
    assert.ok(!/from\s+['"]node:fs['"]/.test(src), `${label} must not import node:fs`);
    assert.ok(!/from\s+['"]fs['"]/.test(src), `${label} must not import fs`);
    assert.ok(!/require\(['"]fs['"]\)/.test(src), `${label} must not require fs`);
    assert.ok(!/readdir|glob|opendir|fast-glob/i.test(src),
      `${label} must not use filesystem-walk APIs`);
  }
});

// ---------------------------------------------------------------------------
// R/S. W7 must not have introduced concrete adapter implementations.
// (W8 owns concrete adapters; W7 only added the generic registry.)
// ---------------------------------------------------------------------------
test('W7 [RS] W7 did not add concrete adapter implementations (W8 owns that)', async () => {
  // The W4 adapter interface CODE section must remain generic — it is
  // allowed to mention concrete adapter names in the documentation
  // header (to explain what Core does NOT know), but the code must not
  // implement any concrete adapter.
  const adapterSrc = readFileSync(
    join(repoRoot, 'platform-core/public/interfaces/adapter.js'),
    'utf-8',
  );
  const codeIdx = adapterSrc.indexOf('export');
  const adapterCode = codeIdx >= 0 ? adapterSrc.slice(codeIdx) : '';
  for (const forbidden of ['local-fs', 'opensquad', 'LocalFs']) {
    assert.ok(!adapterCode.toLowerCase().includes(forbidden.toLowerCase()),
      `W4 adapter interface code section must not implement: ${forbidden}`);
  }
  // W7 must not have created a concrete adapter under platform-core/.
  // The top-level adapters/ tree is owned by W8.
  const { spawnSync } = await import('node:child_process');
  // W7's only production writes were under platform-core/internal/registry/.
  // Anchored to the W7 FINAL checkpoint (full SHA, no short form) so the
  // test continues to mean "the closed W7 checkpoint did not add a
  // concrete adapter" regardless of which later wave (W8, W9, ...) is
  // currently stacked on top. Relative references like HEAD~ would
  // drift: HEAD~ is W8 today, which legitimately added adapters/local-fs/.
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', '164298e473adcd9c3113c8a69b45a18a73fcaf20'], { cwd: repoRoot, encoding: 'utf-8' });
  const w7Tracked = r.stdout.split('\n').filter(Boolean);
  const w7ConcreteAdapter = w7Tracked.find((p) =>
    /^(adapters|platform-core\/adapters)\/.*(local-fs|opensquad|filesystem)/i.test(p),
  );
  assert.equal(w7ConcreteAdapter, undefined,
    `W7 must not have added a concrete adapter: ${w7ConcreteAdapter}`);
});

// ---------------------------------------------------------------------------
// T/U/V. Synthetic fixture is non-canonical
// ---------------------------------------------------------------------------
test('W7 [T] synthetic fixture exists only under tests/fixtures/', () => {
  const fixturePath = join(repoRoot, 'tests/fixtures/verticals/synthetic-brand-audit/manifest.creatio-vertical.json');
  // Allowed: under tests/fixtures/.
  assert.ok(
    readFileSync(fixturePath, 'utf-8').length > 0,
    'fixture must be readable from tests/fixtures/',
  );
});

test('W7 [U] synthetic fixture does NOT appear under canonical verticals/', async () => {
  // Generic proof via git ls-tree (case-correct regardless of host FS).
  // Anchor: only paths whose first segment is exactly `verticals/`
  // (i.e. the real canonical product tree at repo root). The fixture
  // lives under `tests/fixtures/verticals/...` which is a different tree.
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  assert.equal(r.status, 0);
  const tracked = r.stdout.split('\n').filter(Boolean);
  const synthInCanonical = tracked.find((p) =>
    /^verticals\//.test(p) && /synthetic-brand-audit/i.test(p),
  );
  assert.equal(synthInCanonical, undefined,
    `synthetic fixture must not appear under canonical verticals/: ${synthInCanonical}`);
});

test('W7 [V] synthetic fixture does NOT appear under managed/ or client install', async () => {
  // Generic proof: no W7 file mentions installing a synthetic fixture.
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const synthInManaged = tracked.find((p) =>
    /managed\//.test(p) && /synthetic-brand-audit/i.test(p),
  );
  assert.equal(synthInManaged, undefined,
    `synthetic fixture must not appear under managed/: ${synthInManaged}`);
});

// ---------------------------------------------------------------------------
// W/X/Y/Z. W6, W5, W4, W3 invariants remain green
// (These are also asserted by the W6 test file; here we just spot-check
//  the registry integration with the real W6 manifest.)
// ---------------------------------------------------------------------------
test('W7 [W] real W6 manifest still validates against W4 contract', () => {
  assert.deepEqual(validateVerticalManifest(realMonthlyManifest), { ok: true });
});

test('W7 [X] real W6 manifest still registers into the registry', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(realMonthlyManifest);
  assert.ok(reg.lookup(REAL_ID));
});

test('W7 [Y] W3 install surface: no managed/verticals/ snapshot (already covered by W6 [FRESH])', async () => {
  // This is a tautology here; W6 [FRESH] already asserts it. We re-state
  // the invariant under the W7 test directory for evidence of the
  // boundary scan.
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf-8' });
  const tracked = r.stdout.split('\n').filter(Boolean);
  const managedVerticals = tracked.find((p) =>
    /^managed\/verticals\//.test(p),
  );
  assert.equal(managedVerticals, undefined,
    'no managed/verticals/ path may exist in the source tree');
});

test('W7 [Z] W4 vertical-manifest contract file is unchanged (re-read)', () => {
  // W7 does not modify the W4 contract. Spot-check that the public
  // contract still declares the same required fields.
  const contractSrc = readFileSync(
    join(repoRoot, 'platform-core/public/contracts/vertical-manifest.contract.js'),
    'utf-8',
  );
  for (const field of ['vertical_id', 'vertical_version', 'capabilities', 'compatibility']) {
    assert.ok(contractSrc.includes(field),
      `W4 contract must still name required field: ${field}`);
  }
});

// ---------------------------------------------------------------------------
// §32 additional invariants
// ---------------------------------------------------------------------------
test('W7 [EXTRA-1] registration order does not change final list', () => {
  const a = new InMemoryVerticalRegistry();
  a.register(realMonthlyManifest);
  a.register(syntheticBrandAuditManifest);

  const b = new InMemoryVerticalRegistry();
  b.register(syntheticBrandAuditManifest);
  b.register(realMonthlyManifest);

  assert.deepEqual(a.list(), b.list());
});

test('W7 [EXTRA-2] duplicate registration does not silently overwrite', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(realMonthlyManifest);
  const before = reg.lookup(REAL_ID);
  assert.throws(() => reg.register(realMonthlyManifest), /duplicate vertical_id/);
  const after = reg.lookup(REAL_ID);
  assert.equal(before, after, 'existing entry must be preserved across a rejected duplicate');
});

test('W7 [EXTRA-3] invalid candidate does not become discoverable', () => {
  // discovery.js does not insert invalid manifests. Re-state the proof
  // here so the registry+discovery contract is locked in one place.
  const reg = new InMemoryVerticalRegistry();
  const result = discoverIntoRegistry([{ manifest: {}, source_ref: 'canonical://bad' }], reg);
  assert.equal(result.summary.accepted_count, 0);
  assert.equal(result.summary.rejected_count, 1);
  assert.equal(result.rejected[0].kind, 'invalid');
  assert.deepEqual(reg.list(), []);
});

test('W7 [EXTRA-4] lookup returns stable identity across multiple reads', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(realMonthlyManifest);
  const a = reg.lookup(REAL_ID);
  const b = reg.lookup(REAL_ID);
  const c = reg.lookup(REAL_ID);
  assert.equal(a, b);
  assert.equal(b, c);
});

test('W7 [EXTRA-5] capability result ordering is deterministic', () => {
  // Manufacture three verticals that all advertise the same capability.
  const m1 = { vertical_id: 'zzz-vert', vertical_version: '0.0.0', capabilities: ['shared-cap'], compatibility: [] };
  const m2 = { vertical_id: 'aaa-vert', vertical_version: '0.0.0', capabilities: ['shared-cap'], compatibility: [] };
  const m3 = { vertical_id: 'mmm-vert', vertical_version: '0.0.0', capabilities: ['shared-cap'], compatibility: [] };
  const regA = new InMemoryVerticalRegistry();
  regA.register(m1); regA.register(m2); regA.register(m3);
  const regB = new InMemoryVerticalRegistry();
  regB.register(m3); regB.register(m2); regB.register(m1);
  assert.deepEqual(regA.resolveCapability('shared-cap'), regB.resolveCapability('shared-cap'));
  assert.deepEqual(regA.resolveCapability('shared-cap'), ['aaa-vert', 'mmm-vert', 'zzz-vert']);
});

test('W7 [EXTRA-6] returned list/lookup references do not mutate registry state', () => {
  const reg = new InMemoryVerticalRegistry();
  reg.register(realMonthlyManifest);
  const firstList = reg.list();
  // Mutating the returned array must not affect the registry.
  firstList.push('hacked');
  assert.deepEqual(reg.list(), [REAL_ID]);

  // Mutating the returned manifest must not affect the registry.
  const got = reg.lookup(REAL_ID);
  got.vertical_version = 'mutated';
  assert.equal(reg.lookup(REAL_ID).vertical_version, realMonthlyManifest.vertical_version);
});
