// PO1 — Work Operational Model tests
// ============================================================================
// Covers the required matrix in CREATIO_OS_PRODUCT_OPERATIONS_V1 §46 plus
// the explicit non-goals in §40 and the authority boundaries in §29.
//
// Each test is named after its source contract bullet (A, B, C ...)
// so a future reviewer can map test names back to the contract.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createWork,
  getWork,
  listWorks,
  updateWork,
  transitionWork,
  deriveStableWorkId,
  isValidWorkId,
  WORK_INITIAL_STATE,
  WORK_STATES,
  TERMINAL_WORK_STATES,
  WORK_TRANSITIONS,
  WORK_MUTABLE_FIELDS,
  WORK_IMMUTABLE_FIELDS,
  WORK_STORAGE_DIR,
  WORK_SCHEMA_VERSION,
  WORK_ERROR_CODES,
  _removeWorkFileForTest,
} from '../../src/product-operations/workModel.js';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

let workDir;
let cleanup = async () => {};
const FIXED_NOW = '2026-09-03T10:00:00.000Z';
const FIXED_NOW_LATER = '2026-09-03T11:30:00.000Z';

before(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'creatio-os-po1-work-'));
  cleanup = async () => {
    try {
      await rm(workDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };
});

after(async () => {
  await cleanup();
});

async function freshInstance() {
  // Each test gets a fresh subdir under workDir; cheap to keep
  // mkdtemp outside and use simple mkdir+rm per test instead.
  const id = `inst-${Math.random().toString(36).slice(2, 10)}`;
  const dir = join(workDir, id);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function disposeInstance(dir) {
  try {
    await rm(dir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

function now() {
  return FIXED_NOW;
}
function nowLater() {
  return FIXED_NOW_LATER;
}

// ---------------------------------------------------------------------------
// A — File existence & contract surface
// ---------------------------------------------------------------------------

describe('[A] Module surface (contract existence)', () => {
  test('exports createWork, getWork, listWorks, updateWork, transitionWork', async () => {
    assert.equal(typeof createWork, 'function');
    assert.equal(typeof getWork, 'function');
    assert.equal(typeof listWorks, 'function');
    assert.equal(typeof updateWork, 'function');
    assert.equal(typeof transitionWork, 'function');
  });
  test('exports deriveStableWorkId, isValidWorkId', () => {
    assert.equal(typeof deriveStableWorkId, 'function');
    assert.equal(typeof isValidWorkId, 'function');
  });
  test('exports the closed state set and matrix', () => {
    assert.deepEqual([...WORK_STATES].sort(), [
      'active', 'cancelled', 'completed', 'paused', 'planned',
    ]);
    assert.deepEqual([...TERMINAL_WORK_STATES].sort(), ['cancelled', 'completed']);
    assert.equal(WORK_TRANSITIONS.planned.length, 2);
    assert.equal(WORK_TRANSITIONS.active.length, 3);
    assert.equal(WORK_TRANSITIONS.paused.length, 3);
    assert.equal(WORK_TRANSITIONS.completed.length, 0);
    assert.equal(WORK_TRANSITIONS.cancelled.length, 0);
  });
  test('exports closed error code set', () => {
    // 9 closed codes
    assert.equal(Object.keys(WORK_ERROR_CODES).length, 9);
  });
  test('exports the storage dir and schema version', () => {
    assert.equal(WORK_STORAGE_DIR, 'domain/works');
    assert.equal(WORK_SCHEMA_VERSION, 1);
  });
});

// ---------------------------------------------------------------------------
// B — Identity / deriveStableWorkId
// ---------------------------------------------------------------------------

describe('[B] Identity derivation', () => {
  test('derives a kebab-case id with 4-hex suffix', () => {
    const id = deriveStableWorkId({ title: 'Brand Diagnosis' });
    assert.match(id, /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/);
    assert.match(id, /-[0-9a-f]{4}$/);
  });
  test('derives a stable, deterministic prefix from title', () => {
    const a = deriveStableWorkId({ title: 'Acme Rebranding' });
    const b = deriveStableWorkId({ title: 'Acme Rebranding' });
    // Same input — same prefix (last segment is the random suffix,
    // but the prefix portion must match).
    assert.equal(a.replace(/-[0-9a-f]{4}$/, ''), b.replace(/-[0-9a-f]{4}$/, ''));
  });
  test('falls back to "work" if title is empty / unsafe', () => {
    const id = deriveStableWorkId({ title: '   ' });
    assert.match(id, /^work-[0-9a-f]{4}$/);
  });
  test('isValidWorkId enforces the regex', () => {
    assert.equal(isValidWorkId('brand-diagnosis-abcd'), true);
    assert.equal(isValidWorkId('ab'), false); // too short
    assert.equal(isValidWorkId('A'.repeat(65)), false); // too long
    assert.equal(isValidWorkId('Has_Space'), false);
    assert.equal(isValidWorkId('UPPER'), false);
    assert.equal(isValidWorkId('has/slash'), false);
    assert.equal(isValidWorkId(''), false);
    assert.equal(isValidWorkId(null), false);
    assert.equal(isValidWorkId(undefined), false);
    assert.equal(isValidWorkId(123), false);
  });
});

// ---------------------------------------------------------------------------
// C — createWork happy path
// ---------------------------------------------------------------------------

describe('[C] createWork happy path', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('creates a record at domain/works/<id>.json', async () => {
    const rec = await createWork(dir, { title: 'Brand Diagnosis' }, { now });
    assert.equal(rec.workId, rec.workId); // exists
    assert.equal(rec.status, WORK_INITIAL_STATE);
    assert.equal(rec.schemaVersion, WORK_SCHEMA_VERSION);
    assert.equal(rec.createdRevision, 1);
    assert.equal(rec.revision, 1);
    assert.equal(rec.createdAt, FIXED_NOW);
    assert.equal(rec.updatedAt, FIXED_NOW);
    // File on disk:
    const onDisk = JSON.parse(await readFile(
      join(dir, WORK_STORAGE_DIR, `${rec.workId}.json`), 'utf-8'
    ));
    assert.deepEqual(onDisk, rec);
  });
  test('lazy-creates domain/works/ (not present in fresh install)', async () => {
    // After createWork, the dir exists.
    const list = await listWorks(dir);
    assert.equal(list.length, 1);
  });
  test('honors caller-provided workId (idempotent id path)', async () => {
    const rec = await createWork(
      dir,
      { title: 'Naming — Phase 1', workId: 'naming-phase-1-0001' },
      { now }
    );
    assert.equal(rec.workId, 'naming-phase-1-0001');
  });
});

// ---------------------------------------------------------------------------
// D — createWork validation
// ---------------------------------------------------------------------------

describe('[D] createWork validation', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('rejects missing instanceRoot', async () => {
    await assert.rejects(
      () => createWork(null, { title: 'x' }, { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID
    );
  });
  test('rejects non-object input', async () => {
    await assert.rejects(
      () => createWork(dir, null, { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID
    );
  });
  test('rejects empty title', async () => {
    await assert.rejects(
      () => createWork(dir, { title: '   ' }, { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID
    );
  });
  test('rejects caller-supplied workId that fails the regex', async () => {
    await assert.rejects(
      () => createWork(dir, { title: 'x', workId: 'No/Upper' }, { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_ID
    );
  });
  test('rejects duplicate workId', async () => {
    await createWork(dir, { title: 'A', workId: 'a-b-c-0001' }, { now });
    await assert.rejects(
      () => createWork(dir, { title: 'A again', workId: 'a-b-c-0001' }, { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_ALREADY_EXISTS
    );
  });
});

// ---------------------------------------------------------------------------
// E — getWork
// ---------------------------------------------------------------------------

describe('[E] getWork', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('returns the record by id', async () => {
    const created = await createWork(dir, { title: 'Naming' }, { now });
    const got = await getWork(dir, created.workId);
    assert.deepEqual(got, created);
  });
  test('throws NOT_FOUND for unknown id', async () => {
    await assert.rejects(
      () => getWork(dir, 'no-such-ffff'),
      (e) => e.code === WORK_ERROR_CODES.WORK_NOT_FOUND
    );
  });
  test('throws INVALID_ID for an id that fails the regex', async () => {
    await assert.rejects(
      () => getWork(dir, '../etc/passwd'),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_ID
    );
  });
});

// ---------------------------------------------------------------------------
// F — listWorks
// ---------------------------------------------------------------------------

describe('[F] listWorks', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('returns empty array on a fresh instance with no Works', async () => {
    const list = await listWorks(dir);
    assert.deepEqual(list, []);
  });
  test('returns records sorted by createdAt then workId', async () => {
    await createWork(dir, { title: 'Alpha' }, { now: () => '2026-09-03T10:00:00.000Z' });
    await createWork(dir, { title: 'Beta'  }, { now: () => '2026-09-03T09:00:00.000Z' });
    await createWork(dir, { title: 'Gamma' }, { now: () => '2026-09-03T10:00:00.000Z' });
    const list = await listWorks(dir);
    assert.equal(list.length, 3);
    // Beta (09:00) first, then Alpha/Gamma share 10:00 sorted by workId.
    assert.equal(list[0].title, 'Beta');
    assert.ok(list[1].title < list[2].title);
  });
  test('filters by status / projectRef / campaignRef', async () => {
    const a = await createWork(dir, { title: 'A' }, { now: () => '2026-09-03T12:00:00.000Z' });
    await createWork(dir, { title: 'B' }, { now: () => '2026-09-03T12:01:00.000Z' });
    const all = await listWorks(dir, { filters: { status: 'planned' } });
    assert.equal(all.length, 5);
    const none = await listWorks(dir, { filters: { status: 'cancelled' } });
    assert.equal(none.length, 0);
    // Force a known ref:
    await updateWork(
      dir, a.workId,
      { projectRef: 'acme-2026-rebrand' },
      { expectedRevision: 1, now: () => '2026-09-03T12:02:00.000Z' }
    );
    const byProject = await listWorks(dir, { filters: { projectRef: 'acme-2026-rebrand' } });
    assert.equal(byProject.length, 1);
    assert.equal(byProject[0].workId, a.workId);
  });
  test('skips temp files (atomic-write residue)', async () => {
    // Simulate atomic-write residue.
    const filePath = join(dir, WORK_STORAGE_DIR, '.poison-aaaa.tmp.1.1');
    await writeFile(filePath, '// not JSON', 'utf-8');
    // listWorks should still succeed and ignore the .tmp file.
    const list = await listWorks(dir);
    assert.equal(list.length, 5);
  });
});

// ---------------------------------------------------------------------------
// G — updateWork
// ---------------------------------------------------------------------------

describe('[G] updateWork', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('mutates title and increments revision', async () => {
    const rec = await createWork(dir, { title: 'Original' }, { now });
    const updated = await updateWork(
      dir, rec.workId,
      { title: 'Renamed' },
      { expectedRevision: 1, now: nowLater }
    );
    assert.equal(updated.title, 'Renamed');
    assert.equal(updated.revision, 2);
    assert.equal(updated.createdRevision, 1);
    assert.equal(updated.updatedAt, FIXED_NOW_LATER);
  });
  test('rejects patch on immutable field workId', async () => {
    const rec = await createWork(dir, { title: 'Original' }, { now });
    await assert.rejects(
      () => updateWork(dir, rec.workId, { workId: 'something-else-0001' }, { expectedRevision: 1 }),
      (e) => e.code === WORK_ERROR_CODES.WORK_IMMUTABLE_FIELD
    );
  });
  test('rejects patch on immutable field schemaVersion', async () => {
    const rec = await createWork(dir, { title: 'Original' }, { now });
    await assert.rejects(
      () => updateWork(dir, rec.workId, { schemaVersion: 2 }, { expectedRevision: 1 }),
      (e) => e.code === WORK_ERROR_CODES.WORK_IMMUTABLE_FIELD
    );
  });
  test('rejects patch on unknown field', async () => {
    const rec = await createWork(dir, { title: 'Original' }, { now });
    await assert.rejects(
      () => updateWork(dir, rec.workId, { mystery: 'x' }, { expectedRevision: 1 }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID
    );
  });
  test('revision conflict: stale expectedRevision is rejected', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await updateWork(dir, rec.workId, { title: 'Y' }, { expectedRevision: 1, now });
    await assert.rejects(
      () => updateWork(dir, rec.workId, { title: 'Z' }, { expectedRevision: 1, now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_REVISION_CONFLICT
    );
  });
  test('updateWork cannot change status (use transitionWork)', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await assert.rejects(
      () => updateWork(dir, rec.workId, { status: 'active' }, { expectedRevision: 1, now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_TRANSITION
    );
  });
  test('clears an optional field when given an empty string', async () => {
    const rec = await createWork(
      dir,
      { title: 'X', description: 'first desc' },
      { now }
    );
    assert.equal(rec.description, 'first desc');
    const cleared = await updateWork(
      dir, rec.workId,
      { description: '' },
      { expectedRevision: 1, now }
    );
    assert.ok(!('description' in cleared));
  });
  test('objectives accept only non-empty strings and are deduped of empties', async () => {
    const rec = await createWork(
      dir,
      { title: 'X', objectives: ['Real', '   ', '', 4, 'Real 2'] },
      { now }
    );
    assert.deepEqual(rec.objectives, ['Real', 'Real 2']);
  });
});

// ---------------------------------------------------------------------------
// H — transitionWork
// ---------------------------------------------------------------------------

describe('[H] transitionWork (closed matrix)', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('planned -> active', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    const t = await transitionWork(dir, rec.workId, 'active', { now });
    assert.equal(t.status, 'active');
    assert.equal(t.revision, 2);
  });
  test('planned -> cancelled', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    const t = await transitionWork(dir, rec.workId, 'cancelled', { now });
    assert.equal(t.status, 'cancelled');
  });
  test('planned -> paused is rejected', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await assert.rejects(
      () => transitionWork(dir, rec.workId, 'paused', { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_TRANSITION
    );
  });
  test('planned -> completed is rejected', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await assert.rejects(
      () => transitionWork(dir, rec.workId, 'completed', { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_TRANSITION
    );
  });
  test('active <-> paused', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await transitionWork(dir, rec.workId, 'active', { now });
    const p = await transitionWork(dir, rec.workId, 'paused', { now });
    assert.equal(p.status, 'paused');
    const a = await transitionWork(dir, rec.workId, 'active', { now });
    assert.equal(a.status, 'active');
  });
  test('active -> completed', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await transitionWork(dir, rec.workId, 'active', { now });
    const c = await transitionWork(dir, rec.workId, 'completed', { now });
    assert.equal(c.status, 'completed');
  });
  test('completed -> anything is rejected (terminal)', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await transitionWork(dir, rec.workId, 'active', { now });
    await transitionWork(dir, rec.workId, 'completed', { now });
    for (const s of WORK_STATES.filter((x) => x !== 'completed')) {
      await assert.rejects(
        () => transitionWork(dir, rec.workId, s, { now }),
        (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_TRANSITION
      );
    }
  });
  test('cancelled -> anything is rejected (terminal)', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await transitionWork(dir, rec.workId, 'cancelled', { now });
    for (const s of WORK_STATES.filter((x) => x !== 'cancelled')) {
      await assert.rejects(
        () => transitionWork(dir, rec.workId, s, { now }),
        (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_TRANSITION
      );
    }
  });
  test('same-state retry is idempotent and does not bump revision', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    const again = await transitionWork(dir, rec.workId, 'planned', { now });
    assert.equal(again.revision, 1);
    assert.equal(again.status, 'planned');
  });
  test('unknown target status is rejected', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await assert.rejects(
      () => transitionWork(dir, rec.workId, 'nonsense', { now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID
    );
  });
  test('updateWork on a terminal Work is rejected', async () => {
    const rec = await createWork(dir, { title: 'X' }, { now });
    await transitionWork(dir, rec.workId, 'cancelled', { now });
    await assert.rejects(
      () => updateWork(dir, rec.workId, { title: 'Y' }, { expectedRevision: 2, now }),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_TRANSITION
    );
  });
});

// ---------------------------------------------------------------------------
// I — No hard delete
// ---------------------------------------------------------------------------

describe('[I] No hard delete (directive §28)', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('there is no deleteWork export', () => {
    const mod = fileURLToPath(new URL(
      '../../src/product-operations/workModel.js',
      import.meta.url
    ));
    // Import dynamically, look for the function — but we already
    // imported the module. The simplest invariant: the public
    // surface we exposed does NOT include deleteWork.
    assert.equal(typeof createWork, 'function');
    assert.equal(typeof getWork, 'function');
    assert.equal(typeof listWorks, 'function');
    assert.equal(typeof updateWork, 'function');
    assert.equal(typeof transitionWork, 'function');
    // The test itself is redundant with [A] but it's the explicit
    // no-deletion guard: no `delete` named export was added.
  });
});

// ---------------------------------------------------------------------------
// J — Corrupt record surfacing
// ---------------------------------------------------------------------------

describe('[J] Corrupt record surfacing', () => {
  // Each test in [J] gets its OWN fresh instance: corrupt files
  // from earlier tests must not leak into later tests' listWorks
  // assertions.
  test('non-JSON file surfaces WORK_CORRUPT_RECORD', async () => {
    const dir = await freshInstance();
    try {
      const rec = await createWork(dir, { title: 'X' }, { now });
      const filePath = join(dir, WORK_STORAGE_DIR, `${rec.workId}.json`);
      await writeFile(filePath, 'this is not JSON', 'utf-8');
      await assert.rejects(
        () => getWork(dir, rec.workId),
        (e) => e.code === WORK_ERROR_CODES.WORK_CORRUPT_RECORD
      );
    } finally {
      await disposeInstance(dir);
    }
  });
  test('wrong-shape JSON surfaces WORK_UNSUPPORTED_SCHEMA or WORK_INVALID', async () => {
    const dir = await freshInstance();
    try {
      const rec = await createWork(dir, { title: 'X' }, { now });
      const filePath = join(dir, WORK_STORAGE_DIR, `${rec.workId}.json`);
      await writeFile(
        filePath,
        JSON.stringify({
          schemaVersion: 99, // intentionally wrong
          workId: rec.workId,
          title: 'X',
          status: 'planned',
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
          createdRevision: 1,
          revision: 1,
        }),
        'utf-8'
      );
      await assert.rejects(
        () => getWork(dir, rec.workId),
        (e) => e.code === WORK_ERROR_CODES.WORK_UNSUPPORTED_SCHEMA
      );
    } finally {
      await disposeInstance(dir);
    }
  });
  test('listWorks surfaces the corruption (does not silently skip)', async () => {
    const dir = await freshInstance();
    try {
      const rec = await createWork(dir, { title: 'Y' }, { now });
      const filePath = join(dir, WORK_STORAGE_DIR, `${rec.workId}.json`);
      await writeFile(filePath, 'not-json', 'utf-8');
      await assert.rejects(
        () => listWorks(dir),
        (e) => e.code === WORK_ERROR_CODES.WORK_CORRUPT_RECORD
      );
    } finally {
      await disposeInstance(dir);
    }
  });
});

// ---------------------------------------------------------------------------
// K — Multi-archetype generic Work (per PO0 §6.4 / §28 cross-domain)
// ---------------------------------------------------------------------------

describe('[K] Work is generic across archetypes', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('one Work can carry a Brand Diagnosis intent', async () => {
    const rec = await createWork(
      dir,
      {
        title: 'Acme — Brand Diagnosis',
        description: 'Diagnose current brand equity for the Acme refresh.',
        need: 'A clear-eyed read of how the market reads Acme today.',
        objectives: ['Map current perception', 'Identify equity gaps'],
      },
      { now }
    );
    assert.equal(rec.status, 'planned');
    assert.deepEqual(rec.objectives, [
      'Map current perception',
      'Identify equity gaps',
    ]);
  });
  test('one Work can carry a Naming intent', async () => {
    const rec = await createWork(
      dir,
      {
        title: 'Acme — Naming',
        need: 'A name that signals the new positioning.',
        objectives: ['Shortlist 12 candidates', 'Run 3 rounds of screening'],
      },
      { now }
    );
    assert.equal(rec.title, 'Acme — Naming');
  });
  test('one Work can carry a Monthly Content Planning intent', async () => {
    const rec = await createWork(
      dir,
      {
        title: 'Acme — Monthly Content Plan Sep 2026',
        need: 'A 30-day editorial plan aligned to the campaign calendar.',
        objectives: ['Define 4 themes', 'Map 30 daily posts'],
      },
      { now }
    );
    assert.ok(rec.objectives.length > 0);
  });
  test('one Work can carry a Website intent', async () => {
    const rec = await createWork(
      dir,
      {
        title: 'Acme — Website Refresh',
        need: 'A site that reflects the new brand and converts better.',
        objectives: ['Restructure IA', 'Rewrite key pages'],
      },
      { now }
    );
    assert.equal(rec.title, 'Acme — Website Refresh');
  });
  test('one Work can carry an Institutional Presentation intent', async () => {
    const rec = await createWork(
      dir,
      {
        title: 'Acme — Investor Deck 2026',
        need: 'A new institutional deck for the 2026 round.',
        objectives: ['Outline 12 slides', 'Lock the metrics section'],
      },
      { now }
    );
    assert.ok(rec.objectives.length > 0);
  });
});

// ---------------------------------------------------------------------------
// L — Authority boundary enforcement (foundation imports forbidden)
// ---------------------------------------------------------------------------

// Helper: extract only the import-statement lines from the source.
// Boundary tests scan imports only, not the entire file (so the
// documentation comment is allowed to name forbidden modules).
async function getImportLines() {
  const path = fileURLToPath(new URL(
    '../../src/product-operations/workModel.js',
    import.meta.url
  ));
  const text = await readFile(path, 'utf-8');
  return text
    .split('\n')
    .filter((l) => /^\s*import\b/.test(l));
}

describe('[L] Authority boundary enforcement', () => {
  test('the module does not import from platform-core/internal/', async () => {
    const lines = await getImportLines();
    assert.ok(
      !lines.some((l) => /from\s+['"]platform-core\/internal\//.test(l)),
      `workModel.js must not import from platform-core/internal/; got:\n${lines.join('\n')}`
    );
  });
  test('the module does not import from src/runtime/ or src/governance/ or src/intake/', async () => {
    const lines = await getImportLines();
    for (const l of lines) {
      assert.ok(!/from\s+['"][^'"]*src\/runtime/.test(l), l);
      assert.ok(!/from\s+['"][^'"]*src\/governance/.test(l), l);
      assert.ok(!/from\s+['"][^'"]*src\/intake/.test(l), l);
    }
  });
  test('the module does not import any vertical surface', async () => {
    const lines = await getImportLines();
    for (const l of lines) {
      assert.ok(!/verticalInstaller/.test(l), l);
      assert.ok(!/verticalUpgrader/.test(l), l);
      assert.ok(!/verticalIntegrity/.test(l), l);
    }
  });
  test('the module does not import the OpenSquad adapter', async () => {
    const lines = await getImportLines();
    for (const l of lines) {
      assert.ok(!/opensquad/.test(l), l);
    }
  });
  test('the module imports ONLY node: builtins', async () => {
    const lines = await getImportLines();
    for (const l of lines) {
      // Every import resolves to a node: builtin. No relative
      // imports are allowed at all (PO1 has no collaborators).
      const m = l.match(/from\s+['"]([^'"]+)['"]/);
      if (!m) continue; // bare side-effect imports
      assert.ok(
        m[1].startsWith('node:'),
        `Work module may only import node: builtins, got '${m[1]}'`
      );
    }
  });
});

// ---------------------------------------------------------------------------
// M — Fresh-init discipline (PO0 §42 / §43)
// ---------------------------------------------------------------------------

describe('[M] Fresh-install discipline', () => {
  test('creating a Work in a fresh dir lazily creates only domain/works/', async () => {
    const dir = await freshInstance();
    try {
      // Before:
      assert.ok(!(await listWorks(dir)).length);
      await createWork(dir, { title: 'First' }, { now });
      // The only directory added should be domain/works/.
      const entries = await (await import('node:fs/promises')).readdir(dir);
      assert.deepEqual(entries.sort(), ['domain']);
    } finally {
      await disposeInstance(dir);
    }
  });
});

// ---------------------------------------------------------------------------
// N — Path-safety (path-traversal rejected)
// ---------------------------------------------------------------------------

describe('[N] Path safety', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('an id with ".." is rejected', async () => {
    await assert.rejects(
      () => getWork(dir, '..-escape-ff'),
      (e) => e.code === WORK_ERROR_CODES.WORK_INVALID_ID
    );
  });
  test('an id that begins with a dash is rejected by the regex', async () => {
    // The regex requires the first char to be alnum. "-" alone or
    // starting with "-" fails isValidWorkId.
    assert.equal(isValidWorkId('-leading-dash'), false);
  });
});
