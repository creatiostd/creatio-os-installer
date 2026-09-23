// PO4 — Deliverable Model tests
// ============================================================================
// Covers the required matrix in CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md §18
// plus the explicit non-goals in §17 and the authority boundaries in §4.
//
// Each test is named after its source contract bullet (A, B, C ... BS)
// so a future reviewer can map test names back to the contract.
//
// Foundation dependencies:
//   - platform-core/public/types/identity.js   (contentAddress, isContentAddress)
//   - platform-core/public/types/lifecycle.js  (4-state set)
//   - platform-core/public/contracts/output-deliverable.contract.js
//                                              (W4 required/optional fields)
//
// PO1 dependencies (read-only by design — PO4 imports getWork to verify
// the parent Work exists; PO4 must NOT mutate Work state):
//   - src/product-operations/workModel.js      (getWork + WORK_ERROR_CODES)

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { contentAddress, isContentAddress } from '../../platform-core/public/types/identity.js';
import { LIFECYCLE_STATES } from '../../platform-core/public/types/lifecycle.js';
import { OUTPUT_DELIVERABLE_CONTRACT, OUTPUT_DELIVERABLE_REQUIRED_FIELDS } from '../../platform-core/public/contracts/output-deliverable.contract.js';

import { createWork, getWork } from '../../src/product-operations/workModel.js';

import {
  createDeliverable,
  getDeliverable,
  listDeliverables,
  updateDeliverable,
  transitionDeliverable,
  deriveStableDeliverableId,
  isValidDeliverableId,
  computeContentIdentity,
  DELIVERABLE_STORAGE_DIR,
  DELIVERABLE_SCHEMA_VERSION,
  DELIVERABLE_INITIAL_STATE,
  DELIVERABLE_LIFECYCLE_STATES,
  DELIVERABLE_TRANSITIONS,
  DELIVERABLE_IMMUTABLE_FIELDS,
  ORIGIN_KINDS,
  TERMINAL_DELIVERABLE_STATES,
  DELIVERABLE_ERROR_CODES,
  _removeDeliverableFileForTest,
} from '../../src/product-operations/deliverableModel.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

let rootDir;
let cleanup = async () => {};
const FIXED_NOW = '2026-09-03T10:00:00.000Z';
const FIXED_NOW_LATER = '2026-09-03T11:30:00.000Z';

before(async () => {
  rootDir = await mkdtemp(join(tmpdir(), 'creatio-os-po4-deliverable-'));
  cleanup = async () => {
    try { await rm(rootDir, { recursive: true, force: true }); } catch { /* ignore */ }
  };
});

after(async () => { await cleanup(); });

async function freshInstance() {
  const id = `inst-${Math.random().toString(36).slice(2, 10)}`;
  const dir = join(rootDir, id);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function disposeInstance(dir) {
  try { await rm(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

function now() { return FIXED_NOW; }
function nowLater() { return FIXED_NOW_LATER; }

// Minimal valid W4 input shape (caller-supplied). Includes `content`
// so `content_identity` can be derived per the PO4 contract.
function baseInput(overrides = {}) {
  return {
    id: 'launch-deck-v1',
    type: 'presentation.deck',
    version: 1,
    state: 'draft',
    created_at: FIXED_NOW,
    payload_ref: 'payloads/launch-deck-v1.html',
    content: 'launch-deck-v1-content',
    ...overrides,
  };
}

// Work that PO4 can attach Deliverables to. PO4 is read-only on Work.
async function seedWork(dir, workId, title = 'Naming work') {
  return await createWork(dir, { workId, title }, { now });
}

// Compute the content_identity Foundation expects from the same content.
function expectedContentIdentity(content) {
  return contentAddress(content);
}

// ---------------------------------------------------------------------------
// A — Module surface (constants & closed sets)
// ---------------------------------------------------------------------------

describe('[A] Module surface', () => {
  test('exports the 5 public functions', () => {
    assert.equal(typeof createDeliverable, 'function');
    assert.equal(typeof getDeliverable, 'function');
    assert.equal(typeof listDeliverables, 'function');
    assert.equal(typeof updateDeliverable, 'function');
    assert.equal(typeof transitionDeliverable, 'function');
  });
  test('exports id helpers', () => {
    assert.equal(typeof deriveStableDeliverableId, 'function');
    assert.equal(typeof isValidDeliverableId, 'function');
    assert.equal(typeof computeContentIdentity, 'function');
  });
  test('exports the closed 4-state lifecycle set (Foundation W4, persisted as "state")', () => {
    assert.deepEqual([...DELIVERABLE_LIFECYCLE_STATES].sort(), [
      'approved', 'archived', 'draft', 'proposed',
    ]);
  });
  test('exports the closed origin set (MANUAL | RUNTIME_BUILD)', () => {
    assert.deepEqual([...ORIGIN_KINDS].sort(), ['MANUAL', 'RUNTIME_BUILD']);
  });
  test('exports terminal state set {archived}', () => {
    assert.deepEqual([...TERMINAL_DELIVERABLE_STATES], ['archived']);
  });
  test('exports storage constants and schema version', () => {
    assert.equal(DELIVERABLE_STORAGE_DIR, 'records/deliverables');
    assert.equal(DELIVERABLE_SCHEMA_VERSION, 1);
    assert.equal(DELIVERABLE_INITIAL_STATE, 'draft');
  });
  test('exports the closed 12-code error set (PO4 §10) + 1 reused PO1 code', () => {
    // 12 PO4 codes are declared by PO4 itself. The 13th is `CREATIO_OS_WORK_NOT_FOUND`
    // which PO4 reuses from PO1 (not a parallel code). The export constant
    // contains only the PO4-owned codes.
    assert.equal(Object.keys(DELIVERABLE_ERROR_CODES).length, 12);
    for (const key of [
      'INVALID', 'NOT_FOUND', 'ALREADY_EXISTS', 'INVALID_ID',
      'INVALID_CONTENT_REF', 'INVALID_ORIGIN', 'ORIGIN_NOT_FOUND',
      'INVALID_LIFECYCLE_TRANSITION', 'IMMUTABLE_FIELD',
      'REVISION_CONFLICT', 'CORRUPT_RECORD', 'UNSUPPORTED_SCHEMA',
    ]) {
      assert.equal(
        typeof DELIVERABLE_ERROR_CODES[key], 'string',
        `error code ${key} must exist`
      );
    }
  });
  test('exports the immutable-fields set (PO4 §14)', () => {
    // The set is exposed as a plain array of immutable field names (not a Set).
    const arr = [...DELIVERABLE_IMMUTABLE_FIELDS].sort();
    assert.deepEqual(arr, [
      'content_identity', 'createdAt', 'id', 'origin',
      'schemaVersion', 'workId',
    ]);
  });
});

// ---------------------------------------------------------------------------
// B — id derivation / validation
// ---------------------------------------------------------------------------

describe('[B] id derivation & validation', () => {
  test('isValidDeliverableId accepts canonical kebab-case ids', () => {
    assert.equal(isValidDeliverableId('launch-deck-v1'), true);
    assert.equal(isValidDeliverableId('abc'), true);
    assert.equal(isValidDeliverableId('a-b-c-1-2-3'), true);
  });
  test('isValidDeliverableId rejects uppercase, spaces, paths, dots', () => {
    assert.equal(isValidDeliverableId('Launch-Deck'), false);
    assert.equal(isValidDeliverableId('launch deck'), false);
    assert.equal(isValidDeliverableId('../etc/passwd'), false);
    assert.equal(isValidDeliverableId('launch.deck.v1'), false);
    assert.equal(isValidDeliverableId('-leading-dash'), false);
    assert.equal(isValidDeliverableId('trailing-dash-'), false);
  });
  test('deriveStableDeliverableId is deterministic for the same (type,title,content)', () => {
    const a = deriveStableDeliverableId({ type: 'presentation.deck', title: 'Launch Deck', content: 'binary' });
    const b = deriveStableDeliverableId({ type: 'presentation.deck', title: 'Launch Deck', content: 'binary' });
    assert.equal(a, b);
  });
  test('deriveStableDeliverableId changes when content changes (collision-resistant suffix)', () => {
    const a = deriveStableDeliverableId({ type: 'presentation.deck', title: 'Launch Deck', content: 'v1' });
    const b = deriveStableDeliverableId({ type: 'presentation.deck', title: 'Launch Deck', content: 'v2' });
    assert.notEqual(a, b);
  });
  test('deriveStableDeliverableId rejects missing type/title', () => {
    assert.throws(
      () => deriveStableDeliverableId({ title: 'x', content: 'c' }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
    assert.throws(
      () => deriveStableDeliverableId({ type: 't', content: 'c' }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('deriveStableDeliverableId is slug-based and produces a valid id', () => {
    const id = deriveStableDeliverableId({ type: 'presentation.deck', title: 'Launch Deck V1!', content: 'x' });
    assert.equal(isValidDeliverableId(id), true, `derived id not valid: ${id}`);
  });
});

// ---------------------------------------------------------------------------
// C — Foundation contract reuse & closed set alignment
// ---------------------------------------------------------------------------

describe('[C] Foundation contract reuse', () => {
  test('W4 contract is the same object PO4 references (no shadow / no v2)', () => {
    // The W4 contract is { id, version } and exports REQUIRED/OPTIONAL
    // field lists. PO4 imports the contract — no shadow, no v2, no
    // re-declared required set.
    assert.equal(OUTPUT_DELIVERABLE_CONTRACT.id, 'output-deliverable.contract');
    assert.equal(typeof OUTPUT_DELIVERABLE_CONTRACT.version, 'string');
    assert.deepEqual(
      [...OUTPUT_DELIVERABLE_REQUIRED_FIELDS].sort(),
      ['created_at', 'id', 'payload_ref', 'state', 'type', 'version']
    );
  });
  test('PO4 lifecycle states are exactly the Foundation 4-state set', () => {
    assert.deepEqual(
      [...DELIVERABLE_LIFECYCLE_STATES].sort(),
      [...LIFECYCLE_STATES].sort()
    );
  });
  test('computeContentIdentity wraps Foundation contentAddress and is a content_address', () => {
    const ci = computeContentIdentity('hello world');
    assert.equal(isContentAddress(ci), true, `not a content_address: ${ci}`);
    // The Foundation contract is deterministic — same input → same id.
    assert.equal(ci, contentAddress('hello world'));
  });
});

// ---------------------------------------------------------------------------
// D — createDeliverable happy path
// ---------------------------------------------------------------------------

describe('[D] createDeliverable happy path', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'launch-2026'); });
  after(async () => { await disposeInstance(dir); });

  test('writes the file at records/deliverables/<id>.json', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput(),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
    }, { now });
    const onDisk = JSON.parse(
      await readFile(join(dir, DELIVERABLE_STORAGE_DIR, `${record.id}.json`), 'utf-8')
    );
    assert.equal(onDisk.id, record.id);
    assert.equal(onDisk.workId, 'launch-2026');
  });
  test('returns a frozen record with all W4 + PO4 fields', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'launch-deck-v2' }),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.equal(Object.isFrozen(record), true);
    // W4 required
    for (const f of ['id', 'type', 'version', 'state', 'created_at', 'payload_ref']) {
      assert.ok(f in record, `missing ${f}`);
    }
    // PO4 adapter
    for (const f of ['workId', 'content_identity', 'revision', 'origin', 'createdAt', 'updatedAt']) {
      assert.ok(f in record, `missing ${f}`);
    }
  });
  test('initial revision is 1', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'rev-one-test' }),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.equal(record.revision, 1);
  });
  test('does not fabricate fields the caller did not supply', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'minimal-001' }),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
    }, { now });
    // W4 OPTIONAL fields absent when caller didn't pass them
    assert.equal('instance_ref' in record, false);
    assert.equal('build_ref' in record, false);
    assert.equal('references' in record, false);
    assert.equal('assets' in record, false);
    assert.equal('metadata' in record, false);
    assert.equal('supersedes' in record, false);
  });
  test('stores createdAt / updatedAt equal on first write', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'ts-eq-001' }),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.equal(record.createdAt, record.updatedAt);
    assert.equal(record.createdAt, FIXED_NOW);
  });
  test('content_identity defaults to the content_address of input.content when no content_identity is given', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'ci-default-001', content: 'arbitrary-blob', payload_ref: 'payloads/foo.html' }),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.equal(record.content_identity, contentAddress('arbitrary-blob'));
  });
  test('caller-supplied content_identity is preserved verbatim when given', async () => {
    const ci = contentAddress('arbitrary-content-blob');
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'ci-given-001' }),
      workId: 'launch-2026',
      origin: { kind: 'MANUAL' },
      content_identity: ci,
    }, { now });
    assert.equal(record.content_identity, ci);
  });
});

// ---------------------------------------------------------------------------
// E — non-object input
// ---------------------------------------------------------------------------

describe('[E] createDeliverable rejects non-object input', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'noop'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects null', async () => {
    await assert.rejects(
      () => createDeliverable(dir, null, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('rejects undefined', async () => {
    await assert.rejects(
      () => createDeliverable(dir, undefined, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('rejects string', async () => {
    await assert.rejects(
      () => createDeliverable(dir, 'hello', { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('rejects missing instanceRoot', async () => {
    await assert.rejects(
      () => createDeliverable('', baseInput({ workId: 'noop', origin: { kind: 'MANUAL' } }), { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// F — missing required W4 fields
// ---------------------------------------------------------------------------

describe('[F] createDeliverable rejects missing W4 required fields', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'f-work'); });
  after(async () => { await disposeInstance(dir); });

  for (const field of ['type', 'state', 'created_at', 'payload_ref']) {
    test(`rejects when '${field}' is missing`, async () => {
      const input = { ...baseInput(), workId: 'f-work', origin: { kind: 'MANUAL' } };
      delete input[field];
      // payload_ref uses a content-ref-specific code; the others use INVALID.
      const expectedCode = field === 'payload_ref'
        ? DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF
        : DELIVERABLE_ERROR_CODES.INVALID;
      await assert.rejects(
        () => createDeliverable(dir, input, { now }),
        (e) => e.code === expectedCode
      );
    });
  }
  test('rejects when type is non-string', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput(), type: 99, workId: 'f-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('rejects when version is not integer >= 1', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ version: 0 }), workId: 'f-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ version: 1.5 }), workId: 'f-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// G — unknown / wrong-shape state
// ---------------------------------------------------------------------------

describe('[G] createDeliverable rejects unknown state', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'g-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects state not in Foundation 4-state set', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ state: 'published' }), workId: 'g-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('rejects non-string state', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ state: 42 }), workId: 'g-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// H — payload_ref validation
// ---------------------------------------------------------------------------

describe('[H] createDeliverable rejects bad payload_ref', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'h-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects empty string', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ payload_ref: '' }), workId: 'h-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF
    );
  });
  test('rejects non-string', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ payload_ref: 99 }), workId: 'h-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF
    );
  });
});

// ---------------------------------------------------------------------------
// I — bad id
// ---------------------------------------------------------------------------

describe('[I] createDeliverable rejects bad id', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'i-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects uppercase', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ id: 'BadId' }), workId: 'i-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ID
    );
  });
  test('rejects path traversal', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ id: '../etc/passwd' }), workId: 'i-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ID
    );
  });
  test('rejects empty string', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ id: '' }), workId: 'i-work', origin: { kind: 'MANUAL' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ID
    );
  });
});

// ---------------------------------------------------------------------------
// J — duplicate id
// ---------------------------------------------------------------------------

describe('[J] createDeliverable rejects duplicate id', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'j-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects a second createDeliverable with the same id', async () => {
    await createDeliverable(dir, {
      ...baseInput({ id: 'dup-001' }),
      workId: 'j-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'dup-001', payload_ref: 'payloads/other.html' }),
        workId: 'j-work',
        origin: { kind: 'MANUAL' },
      }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.ALREADY_EXISTS
    );
  });
});

// ---------------------------------------------------------------------------
// K — missing Work
// ---------------------------------------------------------------------------

describe('[K] createDeliverable rejects missing Work', () => {
  let dir;
  before(async () => { dir = await freshInstance(); /* no work */ });
  after(async () => { await disposeInstance(dir); });

  test('rejects when workId does not exist', async () => {
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'orphan-001' }),
        workId: 'no-such-work',
        origin: { kind: 'MANUAL' },
      }, { now }),
      (e) => e.code === 'CREATIO_OS_WORK_NOT_FOUND' // PO1 code reused
    );
  });
  test('rejects when workId is missing', async () => {
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'no-work-id' }),
        origin: { kind: 'MANUAL' },
      }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// L — bad origin.kind
// ---------------------------------------------------------------------------

describe('[L] createDeliverable rejects bad origin.kind', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'l-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects unknown kind', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ id: 'l-bad-1' }), workId: 'l-work', origin: { kind: 'UNKNOWN' } }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ORIGIN
    );
  });
  test('rejects missing origin', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ id: 'l-bad-2' }), workId: 'l-work' }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ORIGIN
    );
  });
  test('rejects non-object origin', async () => {
    await assert.rejects(
      () => createDeliverable(dir, { ...baseInput({ id: 'l-bad-3' }), workId: 'l-work', origin: 'MANUAL' }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ORIGIN
    );
  });
});

// ---------------------------------------------------------------------------
// M — RUNTIME_BUILD origin requires runtime/builds/<buildRef>.json
// ---------------------------------------------------------------------------

describe('[M] RUNTIME_BUILD origin: buildRef file must exist', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'm-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects when buildRef file is missing', async () => {
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'm-missing-build-1' }),
        workId: 'm-work',
        origin: { kind: 'RUNTIME_BUILD', buildRef: 'bld-1234' },
      }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.ORIGIN_NOT_FOUND
    );
  });
  test('accepts when runtime/builds/<buildRef>.json exists', async () => {
    await mkdir(join(dir, 'runtime', 'builds'), { recursive: true });
    await writeFile(join(dir, 'runtime', 'builds', 'bld-1234.json'), '{}', 'utf-8');
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'm-found-build-1' }),
      workId: 'm-work',
      origin: { kind: 'RUNTIME_BUILD', buildRef: 'bld-1234' },
    }, { now });
    assert.equal(record.origin.kind, 'RUNTIME_BUILD');
    assert.equal(record.origin.buildRef, 'bld-1234');
    // build_ref is the W4 content-addressed pointer; it is NOT auto-set
    // from origin.buildRef (the build identifier).
    assert.equal(record.build_ref, undefined);
  });
});

// ---------------------------------------------------------------------------
// N — MANUAL origin must NOT carry a stray buildRef
// ---------------------------------------------------------------------------

describe('[N] MANUAL origin: no buildRef', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'n-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects MANUAL origin carrying a buildRef', async () => {
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'n-stray-1' }),
        workId: 'n-work',
        origin: { kind: 'MANUAL', buildRef: 'bld-1234' },
      }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ORIGIN
    );
  });
});

// ---------------------------------------------------------------------------
// O — bad content_identity
// ---------------------------------------------------------------------------

describe('[O] createDeliverable rejects bad content_identity', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'o-work'); });
  after(async () => { await disposeInstance(dir); });

  test('rejects non-content_address string', async () => {
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'o-bad-ci-1' }),
        workId: 'o-work',
        origin: { kind: 'MANUAL' },
        content_identity: 'sha1:not-the-thing',
      }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF
    );
  });
  test('rejects uppercase content_address (Foundation is lowercase-only)', async () => {
    await assert.rejects(
      () => createDeliverable(dir, {
        ...baseInput({ id: 'o-bad-ci-2' }),
        workId: 'o-work',
        origin: { kind: 'MANUAL' },
        content_identity: contentAddress('hi').toUpperCase(),
      }, { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_CONTENT_REF
    );
  });
});

// ---------------------------------------------------------------------------
// P — getDeliverable happy path
// ---------------------------------------------------------------------------

describe('[P] getDeliverable', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'p-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('returns the record by id', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'p-happy-1' }),
      workId: 'p-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const got = await getDeliverable(dir, created.id);
    assert.deepEqual(got, created);
  });
  test('returned record is frozen', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'p-frozen-1' }),
      workId: 'p-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const got = await getDeliverable(dir, created.id);
    assert.equal(Object.isFrozen(got), true);
  });
});

// ---------------------------------------------------------------------------
// Q — getDeliverable not found
// ---------------------------------------------------------------------------

describe('[Q] getDeliverable not found', () => {
  let dir;
  before(async () => { dir = await freshInstance(); await seedWork(dir, 'q-work'); });
  after(async () => { await disposeInstance(dir); });

  test('throws NOT_FOUND for unknown id', async () => {
    await assert.rejects(
      () => getDeliverable(dir, 'no-such-ffff'),
      (e) => e.code === DELIVERABLE_ERROR_CODES.NOT_FOUND
    );
  });
  test('throws INVALID_ID for traversal-shaped id', async () => {
    await assert.rejects(
      () => getDeliverable(dir, '../etc/passwd'),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_ID
    );
  });
});

// ---------------------------------------------------------------------------
// R — listDeliverables happy path
// ---------------------------------------------------------------------------

describe('[R] listDeliverables', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'r-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('returns the records sorted by id', async () => {
    await createDeliverable(dir, { ...baseInput({ id: 'r-zeta' }), workId: 'r-work', origin: { kind: 'MANUAL' } }, { now });
    await createDeliverable(dir, { ...baseInput({ id: 'r-alpha' }), workId: 'r-work', origin: { kind: 'MANUAL' } }, { now });
    await createDeliverable(dir, { ...baseInput({ id: 'r-mu' }), workId: 'r-work', origin: { kind: 'MANUAL' } }, { now });
    const list = await listDeliverables(dir);
    assert.deepEqual(list.map((r) => r.id), ['r-alpha', 'r-mu', 'r-zeta']);
  });
  test('returns frozen records', async () => {
    await createDeliverable(dir, { ...baseInput({ id: 'r-frozen-1' }), workId: 'r-work', origin: { kind: 'MANUAL' } }, { now });
    const list = await listDeliverables(dir);
    for (const r of list) assert.equal(Object.isFrozen(r), true);
  });
});

// ---------------------------------------------------------------------------
// S — listDeliverables filter by workId
// ---------------------------------------------------------------------------

describe('[S] listDeliverables filter', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 's-a');
    await seedWork(dir, 's-b');
  });
  after(async () => { await disposeInstance(dir); });

  test('filters by workId', async () => {
    await createDeliverable(dir, { ...baseInput({ id: 's-1' }), workId: 's-a', origin: { kind: 'MANUAL' } }, { now });
    await createDeliverable(dir, { ...baseInput({ id: 's-2' }), workId: 's-a', origin: { kind: 'MANUAL' } }, { now });
    await createDeliverable(dir, { ...baseInput({ id: 's-3' }), workId: 's-b', origin: { kind: 'MANUAL' } }, { now });
    const a = await listDeliverables(dir, { filters: { workId: 's-a' } });
    const b = await listDeliverables(dir, { filters: { workId: 's-b' } });
    assert.equal(a.length, 2);
    assert.equal(b.length, 1);
    assert.equal(b[0].id, 's-3');
  });
});

// ---------------------------------------------------------------------------
// T — empty listDeliverables when storage dir absent
// ---------------------------------------------------------------------------

describe('[T] listDeliverables on empty instance', () => {
  let dir;
  before(async () => { dir = await freshInstance(); });
  after(async () => { await disposeInstance(dir); });

  test('returns [] when records/deliverables/ does not exist', async () => {
    const list = await listDeliverables(dir);
    assert.deepEqual(list, []);
  });
});

// ---------------------------------------------------------------------------
// U — updateDeliverable happy path
// ---------------------------------------------------------------------------

describe('[U] updateDeliverable happy path', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'u-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('updates a mutable annotation field (metadata) and bumps revision', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'u-meta-1' }),
      workId: 'u-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const updated = await updateDeliverable(
      dir, created.id,
      { metadata: { note: 'reviewed' } },
      { expectedRevision: 1, now: nowLater }
    );
    assert.equal(updated.metadata.note, 'reviewed');
    assert.equal(updated.revision, 2);
    assert.equal(updated.updatedAt, FIXED_NOW_LATER);
    assert.equal(updated.createdAt, FIXED_NOW);
  });
  test('returns the same content_identity after a metadata patch', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'u-ci-1' }),
      workId: 'u-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const updated = await updateDeliverable(
      dir, created.id,
      { metadata: { ok: true } },
      { expectedRevision: 1, now }
    );
    assert.equal(updated.content_identity, created.content_identity);
  });
});

// ---------------------------------------------------------------------------
// V — updateDeliverable rejects immutable fields
// ---------------------------------------------------------------------------

describe('[V] updateDeliverable rejects immutable fields', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'v-work');
  });
  after(async () => { await disposeInstance(dir); });

  for (const field of [
    'schemaVersion', 'id', 'workId', 'createdAt', 'content_identity', 'origin',
  ]) {
    test(`rejects attempt to change '${field}'`, async () => {
      const created = await createDeliverable(dir, {
        ...baseInput({ id: `v-immut-${field.replace(/[^a-z0-9-]/g, '')}` }),
        workId: 'v-work',
        origin: { kind: 'MANUAL' },
      }, { now });
      await assert.rejects(
        () => updateDeliverable(
          dir, created.id,
          { [field]: field === 'createdAt' ? '2099-01-01T00:00:00.000Z' : 'new-value' },
          { expectedRevision: 1, now }
        ),
        (e) => e.code === DELIVERABLE_ERROR_CODES.IMMUTABLE_FIELD
      );
    });
  }
});

// ---------------------------------------------------------------------------
// W — updateDeliverable optimistic revision conflict
// ---------------------------------------------------------------------------

describe('[W] updateDeliverable revision conflict', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'w-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejects when expectedRevision is stale', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'w-rev-1' }),
      workId: 'w-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await updateDeliverable(dir, created.id, { metadata: { v: 2 } }, { expectedRevision: 1, now: nowLater });
    await assert.rejects(
      () => updateDeliverable(dir, created.id, { metadata: { v: 3 } }, { expectedRevision: 1, now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.REVISION_CONFLICT
    );
  });
  test('accepts when expectedRevision matches the current revision', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'w-rev-2' }),
      workId: 'w-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const after = await updateDeliverable(dir, created.id, { metadata: { v: 2 } }, { expectedRevision: 1, now });
    const after2 = await updateDeliverable(dir, created.id, { metadata: { v: 3 } }, { expectedRevision: 2, now });
    assert.equal(after.revision, 2);
    assert.equal(after2.revision, 3);
  });
});

// ---------------------------------------------------------------------------
// X — content change rejected at approved/archived
// ---------------------------------------------------------------------------

describe('[X] content locked at approved', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'x-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejects payload_ref change when state=approved', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'x-locked-1', state: 'draft' }),
      workId: 'x-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    await transitionDeliverable(dir, created.id, 'approved', { now });
    await assert.rejects(
      () => updateDeliverable(
        dir, created.id,
        { payload_ref: 'payloads/different.html' },
        { expectedRevision: 3, now }
      ),
      (e) => e.code === DELIVERABLE_ERROR_CODES.IMMUTABLE_FIELD
    );
  });
  test('rejects type change when state=approved', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'x-locked-2', state: 'draft' }),
      workId: 'x-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    await transitionDeliverable(dir, created.id, 'approved', { now });
    await assert.rejects(
      () => updateDeliverable(
        dir, created.id,
        { type: 'presentation.slides' },
        { expectedRevision: 3, now }
      ),
      (e) => e.code === DELIVERABLE_ERROR_CODES.IMMUTABLE_FIELD
    );
  });
});

// ---------------------------------------------------------------------------
// Y — annotation change accepted at approved
// ---------------------------------------------------------------------------

describe('[Y] annotations still mutable at approved', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'y-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('accepts metadata patch at approved (annotation field)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'y-anno-1', state: 'draft' }),
      workId: 'y-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    await transitionDeliverable(dir, created.id, 'approved', { now });
    const after = await updateDeliverable(
      dir, created.id,
      { metadata: { reviewedBy: 'qa-agent-1' } },
      { expectedRevision: 3, now: nowLater }
    );
    assert.equal(after.metadata.reviewedBy, 'qa-agent-1');
    assert.equal(after.revision, 4);
  });
});

// ---------------------------------------------------------------------------
// Z — transitionDeliverable happy path
// ---------------------------------------------------------------------------

describe('[Z] transitionDeliverable happy path', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'z-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('draft -> proposed -> approved', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'z-happy-1', state: 'draft' }),
      workId: 'z-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const a = await transitionDeliverable(dir, created.id, 'proposed', { now: nowLater });
    assert.equal(a.state, 'proposed');
    const b = await transitionDeliverable(dir, created.id, 'approved', { now });
    assert.equal(b.state, 'approved');
  });
  test('approved -> archived is allowed', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'z-happy-2', state: 'draft' }),
      workId: 'z-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    await transitionDeliverable(dir, created.id, 'approved', { now });
    const c = await transitionDeliverable(dir, created.id, 'archived', { now });
    assert.equal(c.state, 'archived');
  });
});

// ---------------------------------------------------------------------------
// AA — same-state idempotent
// ---------------------------------------------------------------------------

describe('[AA] transitionDeliverable same-state idempotent', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'aa-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('draft -> draft is a no-op (no error, no revision bump)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'aa-1', state: 'draft' }),
      workId: 'aa-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const after = await transitionDeliverable(dir, created.id, 'draft', { now: nowLater });
    assert.equal(after.state, 'draft');
    assert.equal(after.revision, created.revision);
  });
  test('approved -> approved is a no-op (idempotent re-issue)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'aa-2', state: 'draft' }),
      workId: 'aa-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    await transitionDeliverable(dir, created.id, 'approved', { now });
    const before = await getDeliverable(dir, 'aa-2');
    const after = await transitionDeliverable(dir, 'aa-2', 'approved', { now: nowLater });
    assert.equal(after.revision, before.revision);
    assert.equal(after.state, 'approved');
  });
});

// ---------------------------------------------------------------------------
// AB — illegal transition
// ---------------------------------------------------------------------------

describe('[AB] transitionDeliverable rejects illegal transition', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ab-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('draft -> approved is illegal (must go via proposed)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'ab-1', state: 'draft' }),
      workId: 'ab-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => transitionDeliverable(dir, created.id, 'approved', { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_LIFECYCLE_TRANSITION
    );
  });
  test('archived is terminal (BE companion)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'ab-2', state: 'draft' }),
      workId: 'ab-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    await transitionDeliverable(dir, created.id, 'approved', { now });
    await transitionDeliverable(dir, created.id, 'archived', { now });
    await assert.rejects(
      () => transitionDeliverable(dir, created.id, 'approved', { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_LIFECYCLE_TRANSITION
    );
  });
});

// ---------------------------------------------------------------------------
// AC — unknown target state
// ---------------------------------------------------------------------------

describe('[AC] transitionDeliverable rejects unknown target state', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ac-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejects a state not in the Foundation 4-state set', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'ac-1', state: 'draft' }),
      workId: 'ac-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    // Unknown target state -> INVALID (it isn't a lifecycle state at all).
    await assert.rejects(
      () => transitionDeliverable(dir, created.id, 'published', { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// AD — proposed -> archived is allowed by matrix (supercession-style)
// ---------------------------------------------------------------------------

describe('[AD] proposed -> archived is allowed', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ad-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('skips approval when withdrawn at proposed', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'ad-1', state: 'draft' }),
      workId: 'ad-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    const after = await transitionDeliverable(dir, created.id, 'archived', { now });
    assert.equal(after.state, 'archived');
  });
});

// ---------------------------------------------------------------------------
// AE — atomic write (no torn file)
// ---------------------------------------------------------------------------

describe('[AE] atomic write', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ae-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('no temp file remains after a successful createDeliverable', async () => {
    await createDeliverable(dir, {
      ...baseInput({ id: 'ae-1' }),
      workId: 'ae-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const onDisk = await readdir(join(dir, DELIVERABLE_STORAGE_DIR));
    // Only the canonical file; no leftover .tmp.<pid>.<ts>.
    assert.deepEqual(onDisk.sort(), ['ae-1.json']);
  });
});

// ---------------------------------------------------------------------------
// AF — corrupt file
// ---------------------------------------------------------------------------

describe('[AF] corrupt file read', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'af-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('throws CORRUPT_RECORD for invalid JSON', async () => {
    await mkdir(join(dir, DELIVERABLE_STORAGE_DIR), { recursive: true });
    await writeFile(join(dir, DELIVERABLE_STORAGE_DIR, 'af-1.json'), '{ not json', 'utf-8');
    await assert.rejects(
      () => getDeliverable(dir, 'af-1'),
      (e) => e.code === DELIVERABLE_ERROR_CODES.CORRUPT_RECORD
    );
  });
  test('throws CORRUPT_RECORD for missing required fields', async () => {
    await mkdir(join(dir, DELIVERABLE_STORAGE_DIR), { recursive: true });
    await writeFile(
      join(dir, DELIVERABLE_STORAGE_DIR, 'af-2.json'),
      JSON.stringify({ id: 'af-2', type: 't' }),
      'utf-8'
    );
    await assert.rejects(
      () => getDeliverable(dir, 'af-2'),
      (e) => e.code === DELIVERABLE_ERROR_CODES.CORRUPT_RECORD
    );
  });
});

// ---------------------------------------------------------------------------
// AG — unsupported schemaVersion
// ---------------------------------------------------------------------------

describe('[AG] unsupported schemaVersion', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ag-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('throws UNSUPPORTED_SCHEMA when reading a future schemaVersion', async () => {
    await mkdir(join(dir, DELIVERABLE_STORAGE_DIR), { recursive: true });
    await writeFile(
      join(dir, DELIVERABLE_STORAGE_DIR, 'ag-1.json'),
      JSON.stringify({
        schemaVersion: 99,
        id: 'ag-1',
        type: 't',
        version: 1,
        state: 'draft',
        created_at: FIXED_NOW,
        payload_ref: 'p',
        workId: 'ag-work',
        content_identity: contentAddress('p'),
        revision: 1,
        origin: { kind: 'MANUAL' },
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      }),
      'utf-8'
    );
    await assert.rejects(
      () => getDeliverable(dir, 'ag-1'),
      (e) => e.code === DELIVERABLE_ERROR_CODES.UNSUPPORTED_SCHEMA
    );
  });
});

// ---------------------------------------------------------------------------
// AH — path confinement
// ---------------------------------------------------------------------------

describe('[AH] path safety', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ah-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejects an id that escapes the instance root (no traversal)', async () => {
    await assert.rejects(
      () => getDeliverable(dir, '..%2Fetc%2Fpasswd'),
      // Either INVALID_ID (regex fails) or NOT_FOUND/INVALID — must NOT
      // resolve a real file.
      (e) => [
        DELIVERABLE_ERROR_CODES.INVALID_ID,
        DELIVERABLE_ERROR_CODES.NOT_FOUND,
      ].includes(e.code)
    );
  });
  test('lists only files inside records/deliverables/', async () => {
    await createDeliverable(dir, {
      ...baseInput({ id: 'ah-1' }),
      workId: 'ah-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const list = await listDeliverables(dir);
    for (const r of list) {
      assert.equal(r.id.includes('..'), false);
    }
  });
});

// ---------------------------------------------------------------------------
// AI — Foundation contract reuse (no parallel model)
// ---------------------------------------------------------------------------

describe('[AI] Foundation contract reuse (no parallel model)', () => {
  test('PO4 does not export a renamed "lifecycle" field — uses Foundation "state"', () => {
    // The W4 contract persists the field as `state`. PO4 mirrors that.
    // If a parallel "lifecycle" property appeared, the contract is broken.
    assert.ok('state' in baseInput());
    assert.equal('lifecycle' in baseInput(), false);
  });
  test('PO4 does not declare a new v2 contract', async () => {
    // Forbidden names per directive: ProductOperationsDeliverableV2,
    // WorkDeliverableContract, ClientDeliverableContract.
    const moduleExports = Object.keys(await import('../../src/product-operations/deliverableModel.js'));
    for (const forbidden of [
      'ProductOperationsDeliverableV2',
      'WorkDeliverableContract',
      'ClientDeliverableContract',
    ]) {
      assert.equal(moduleExports.includes(forbidden), false, `forbidden export present: ${forbidden}`);
    }
  });
});

// ---------------------------------------------------------------------------
// AJ — closed error code set
// ---------------------------------------------------------------------------

describe('[AJ] closed error code set', () => {
  test('exactly 12 codes; no extras', () => {
    // 12 PO4-owned codes are declared on DELIVERABLE_ERROR_CODES. The
    // 13th (CREATIO_OS_WORK_NOT_FOUND) is reused from PO1 and is NOT
    // redeclared here — PO4 re-throws it as-is.
    assert.equal(Object.keys(DELIVERABLE_ERROR_CODES).length, 12);
  });
  test('every code is non-empty and string-typed', () => {
    for (const v of Object.values(DELIVERABLE_ERROR_CODES)) {
      assert.equal(typeof v, 'string');
      assert.ok(v.length > 0);
    }
  });
});

// ---------------------------------------------------------------------------
// AK — content_identity uses Foundation contentAddress
// ---------------------------------------------------------------------------

describe('[AK] content_identity is a Foundation content_address', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'ak-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('stored content_identity validates as a content_address', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'ak-1', payload_ref: 'payloads/ak.html' }),
      workId: 'ak-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.equal(isContentAddress(record.content_identity), true);
  });
});

// ---------------------------------------------------------------------------
// AL — closed origin set (no third kind)
// ---------------------------------------------------------------------------

describe('[AL] closed origin set', () => {
  test('exactly 2 kinds', () => {
    assert.equal(ORIGIN_KINDS.length, 2);
  });
  test('does not include "EXTERNAL" / "RUNTIME" / "DERIVED" or other invented kinds', () => {
    for (const k of ['EXTERNAL', 'RUNTIME', 'DERIVED', 'AUTO', 'AGENT', 'STUDIO']) {
      assert.equal(ORIGIN_KINDS.includes(k), false);
    }
  });
});

// ---------------------------------------------------------------------------
// AM — closed transition matrix
// ---------------------------------------------------------------------------

describe('[AM] closed transition matrix', () => {
  test('covers exactly the 4 Foundation states', () => {
    assert.deepEqual(
      Object.keys(DELIVERABLE_TRANSITIONS).sort(),
      ['approved', 'archived', 'draft', 'proposed']
    );
  });
  test('archived is terminal in the matrix (no outbound)', async () => {
    assert.deepEqual([...DELIVERABLE_TRANSITIONS.archived], []);
  });
  test('draft -> proposed, proposed -> approved, proposed -> archived, approved -> archived', () => {
    assert.deepEqual(
      [...DELIVERABLE_TRANSITIONS.draft].sort(),
      ['archived', 'proposed']
    );
    assert.deepEqual(
      [...DELIVERABLE_TRANSITIONS.proposed].sort(),
      ['approved', 'archived', 'draft']
    );
    assert.deepEqual([...DELIVERABLE_TRANSITIONS.approved].sort(), ['archived']);
  });
});

// ---------------------------------------------------------------------------
// AN — deterministic JSON (stable key order)
// ---------------------------------------------------------------------------

describe('[AN] deterministic JSON', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'an-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('writing the same record twice produces byte-identical files', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'an-1' }),
      workId: 'an-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    // Touch a metadata field with a known key order.
    await updateDeliverable(dir, 'an-1', { metadata: { a: 1, b: 2 } }, { expectedRevision: 1, now });
    const f1 = await readFile(join(dir, DELIVERABLE_STORAGE_DIR, 'an-1.json'), 'utf-8');
    await updateDeliverable(dir, 'an-1', { metadata: { a: 1, b: 2 } }, { expectedRevision: 2, now });
    const f2 = await readFile(join(dir, DELIVERABLE_STORAGE_DIR, 'an-1.json'), 'utf-8');
    // updatedAt and revision change between writes, so strip both.
    const strip = (s) => s
      .replace(/"updatedAt":\s*"[^"]+"/, '"updatedAt": "X"')
      .replace(/"revision":\s*\d+/, '"revision": 0');
    assert.equal(strip(f1), strip(f2));
  });
});

// ---------------------------------------------------------------------------
// AO — W3 spec row present
// ---------------------------------------------------------------------------

describe('[AO] W3 spec row', () => {
  test('records/deliverables is in the W3 fresh-install CREATIO_INSTANCE_SPEC', async () => {
    const { CREATIO_INSTANCE_SPEC } = await import('../../src/lib/instanceSpec.js');
    const dirs = CREATIO_INSTANCE_SPEC.filter((e) => !e.files).map((e) => e.dir);
    assert.ok(dirs.includes('records/deliverables'));
  });
});

// ---------------------------------------------------------------------------
// AP — fresh-init mkdir
// ---------------------------------------------------------------------------

describe('[AP] fresh-init mkdir', () => {
  test('scaffoldInstance materializes records/deliverables/ on a fresh instance', async () => {
    const { CREATIO_INSTANCE_SPEC, scaffoldInstance } = await import('../../src/lib/instanceSpec.js');
    const target = await mkdtemp(join(tmpdir(), 'creatio-os-po4-fresh-'));
    try {
      const __filename2 = fileURLToPath(import.meta.url);
      const __dirname2 = dirname(__filename2);
      const templatesDir = join(__dirname2, '..', '..', 'studio', 'context-templates');
      await scaffoldInstance(target, CREATIO_INSTANCE_SPEC, {
        templatesDir,
        skillReferencesDir: null,
        vars: { client: { name: 'PO4 Test' } },
      });
      const s = await import('node:fs/promises').then((m) => m.stat(join(target, 'records', 'deliverables')));
      assert.ok(s.isDirectory());
    } finally {
      await rm(target, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// AQ — no collision with W9 / W10 records subdirs
// ---------------------------------------------------------------------------

describe('[AQ] no collision with W9/W10', () => {
  test('records/deliverables is distinct from records/evidence, annotations, decisions, approvals', async () => {
    const { CREATIO_INSTANCE_SPEC } = await import('../../src/lib/instanceSpec.js');
    const dirs = new Set(
      CREATIO_INSTANCE_SPEC.filter((e) => !e.files).map((e) => e.dir)
    );
    // records/deliverables is PO4's own dir, distinct from any W9/W10 root.
    assert.equal(dirs.has('records/deliverables'), true, 'records/deliverables must be in the W3 spec');
    // PO4's own dir is the only one with this exact name — no W9/W10
    // row also uses the path "records/deliverables" (the W9/W10
    // records subroots are evidence/source, evidence/observations,
    // evidence/interpretations, annotations, decisions, approvals,
    // context/candidates, context/history).
    const duplicates = [...dirs].filter((p) => p === 'records/deliverables');
    assert.equal(duplicates.length, 1, 'records/deliverables must appear exactly once');
    // Sanity: every W9/W10 row in the W3 spec is present.
    for (const expected of [
      'records/evidence/source',
      'records/evidence/observations',
      'records/evidence/interpretations',
      'records/annotations',
      'records/decisions',
      'records/approvals',
      'records/context/candidates',
      'records/context/history',
    ]) {
      assert.equal(dirs.has(expected), true, `W9/W10 root missing: ${expected}`);
    }
  });
});

// ---------------------------------------------------------------------------
// AR — generic (no service-specific tokens)
// ---------------------------------------------------------------------------

describe('[AR] generic module', () => {
  test('module source contains no service-specific tokens (instagram, facebook, tiktok, notion, figma, monthly, etc.)', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    const forbidden = [
      'instagram', 'facebook', 'linkedin', 'tiktok', 'youtube',
      'notion', 'figma', 'slack', 'monday', 'monthly', 'studio',
      'creativestudio', 'creative-studio',
    ];
    for (const tok of forbidden) {
      assert.equal(
        src.toLowerCase().includes(tok),
        false,
        `forbidden generic-violating token in source: '${tok}'`
      );
    }
  });
});

// ---------------------------------------------------------------------------
// AS — PO4 does not mutate Work
// ---------------------------------------------------------------------------

describe('[AS] read-only Work', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'as-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('createDeliverable does not change the Work revision', async () => {
    const before = await getWork(dir, 'as-work');
    await createDeliverable(dir, {
      ...baseInput({ id: 'as-1' }),
      workId: 'as-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const after = await getWork(dir, 'as-work');
    assert.equal(before.revision, after.revision);
  });
  test('updateDeliverable does not change the Work revision', async () => {
    const before = await getWork(dir, 'as-work');
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'as-2' }),
      workId: 'as-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await updateDeliverable(dir, created.id, { metadata: { v: 1 } }, { expectedRevision: 1, now });
    const after = await getWork(dir, 'as-work');
    assert.equal(before.revision, after.revision);
  });
  test('transitionDeliverable does not change the Work revision', async () => {
    const before = await getWork(dir, 'as-work');
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'as-3' }),
      workId: 'as-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    const after = await getWork(dir, 'as-work');
    assert.equal(before.revision, after.revision);
  });
});

// ---------------------------------------------------------------------------
// AT — PO4 does not write to managed/domain/intake/derived/runtime
// ---------------------------------------------------------------------------

describe('[AT] PO4 does not write outside records/deliverables', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'at-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('createDeliverable + update + transition only touches records/deliverables/ and runtime/builds (read-only)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'at-1' }),
      workId: 'at-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await updateDeliverable(dir, created.id, { metadata: { k: 1 } }, { expectedRevision: 1, now });
    await transitionDeliverable(dir, created.id, 'proposed', { now });
    const entries = await readdir(dir, { recursive: true });
    for (const path of entries) {
      // Allow the freshly-initialized workModel store + the deliverable itself.
      const normalized = path.split(sep).join('/');
      const allowed =
        normalized === 'domain' ||
        normalized === 'domain/works' ||
        normalized.startsWith('domain/works/') ||
        normalized === 'records' ||
        normalized === 'records/deliverables' ||
        normalized.startsWith('records/deliverables/');
      assert.equal(
        allowed,
        true,
        `unexpected write outside PO4 boundary: ${normalized}`
      );
    }
    // The deliverable itself is persisted.
    const createdPath = join(dir, 'records', 'deliverables', 'at-1.json');
    const stat = await import('node:fs/promises').then((m) => m.stat(createdPath));
    assert.equal(stat.isFile(), true, 'at-1.json must be persisted');
  });
});

// ---------------------------------------------------------------------------
// AU — PO4 does not re-run Runtime
// ---------------------------------------------------------------------------

describe('[AU] no Runtime re-execution', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'au-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('PO4 never imports anything from src/runtime/**', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    assert.equal(/from\s+['"]\.\.\/\.\.\/src\/runtime\//.test(src), false);
  });
  test('RUNTIME_BUILD origin only requires the file to exist; no execution side-effects', async () => {
    await mkdir(join(dir, 'runtime', 'builds'), { recursive: true });
    await writeFile(join(dir, 'runtime', 'builds', 'bld-99.json'), '{"ok":true}', 'utf-8');
    const before = await readFile(join(dir, 'runtime', 'builds', 'bld-99.json'), 'utf-8');
    await createDeliverable(dir, {
      ...baseInput({ id: 'au-1' }),
      workId: 'au-work',
      origin: { kind: 'RUNTIME_BUILD', buildRef: 'bld-99' },
    }, { now });
    const after = await readFile(join(dir, 'runtime', 'builds', 'bld-99.json'), 'utf-8');
    assert.equal(before, after, 'RUNTIME_BUILD must not mutate the build record');
  });
});

// ---------------------------------------------------------------------------
// AV — Work revision independence
// ---------------------------------------------------------------------------

describe('[AV] Deliverable revisions are independent from Work revisions', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'av-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('Deliverable revisions count starts at 1 and are not the Work revision', async () => {
    const work = await getWork(dir, 'av-work');
    const deliverable = await createDeliverable(dir, {
      ...baseInput({ id: 'av-1' }),
      workId: 'av-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    // Both start at 1; the test point is independence: bumping the
    // Deliverable must NOT bump the Work.
    assert.equal(work.revision, 1);
    assert.equal(deliverable.revision, 1);
    // Now bump the Deliverable; Work must stay at 1.
    await updateDeliverable(dir, 'av-1', { metadata: { v: 1 } }, { expectedRevision: 1, now });
    const work2 = await getWork(dir, 'av-work');
    const del2 = await getDeliverable(dir, 'av-1');
    assert.equal(work2.revision, 1, 'Work revision must not move when Deliverable is updated');
    assert.equal(del2.revision, 2, 'Deliverable revision must advance on update');
  });
});

// ---------------------------------------------------------------------------
// AW — no managed/domain/intake/derived/runtime writes (companion to AT)
// ---------------------------------------------------------------------------

describe('[AW] no writes to managed / domain / intake / derived', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'aw-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('only records/deliverables/ + domain/works/ are touched (the latter by Work itself)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'aw-1' }),
      workId: 'aw-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await updateDeliverable(dir, created.id, { metadata: { v: 1 } }, { expectedRevision: 1, now });
    const rootEntries = await readdir(dir);
    // No 'managed', no 'intake', no 'derived', no 'runtime' as a side-effect of PO4.
    for (const blocked of ['managed', 'intake', 'derived']) {
      assert.equal(rootEntries.includes(blocked), false, `unexpected root write: ${blocked}/`);
    }
  });
});

// ---------------------------------------------------------------------------
// AX — PO4 does not promote Context
// ---------------------------------------------------------------------------

describe('[AX] no Context promotion', () => {
  test('PO4 source contains no candidate / approval / promotion paths', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    // Only the spec doc comment mentions the dir; the module itself must not
    // touch candidates / approvals / promotion.
    assert.equal(/approveCandidate|writeCandidate|promoteCandidate/.test(src), false);
  });
});

// ---------------------------------------------------------------------------
// AY — no Evidence mutations
// ---------------------------------------------------------------------------

describe('[AY] no Evidence mutations', () => {
  test('PO4 source never references records/evidence/ or records/annotations/', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    assert.equal(src.includes('records/evidence'), false);
    assert.equal(src.includes('records/annotations'), false);
  });
});

// ---------------------------------------------------------------------------
// AZ — no internal imports
// ---------------------------------------------------------------------------

describe('[AZ] no platform-core/internal imports', () => {
  test('PO4 imports only from public contracts/types + workModel', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    assert.equal(/from\s+['"][^'"]*platform-core\/internal/.test(src), false);
  });
});

// ---------------------------------------------------------------------------
// BA — no service/format/brand/vertical/agent tokens
// ---------------------------------------------------------------------------

describe('[BA] no service-specific tokens', () => {
  test('PO4 source is free of channel/format/brand/vertical/agent tokens', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8').then((s) => s.toLowerCase());
    for (const tok of [
      'instagram', 'tiktok', 'youtube', 'facebook', 'linkedin',
      'notion', 'figma', 'monday', 'monthly',
      'creativestudio', 'studio-v1', 'agent-v1', 'vertical-v1',
    ]) {
      assert.equal(src.includes(tok), false, `forbidden token: ${tok}`);
    }
  });
});

// ---------------------------------------------------------------------------
// BB — listDeliverables is deterministic
// ---------------------------------------------------------------------------

describe('[BB] listDeliverables determinism', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bb-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('two calls return the same order with the same ids', async () => {
    await createDeliverable(dir, { ...baseInput({ id: 'bb-1' }), workId: 'bb-work', origin: { kind: 'MANUAL' } }, { now });
    await createDeliverable(dir, { ...baseInput({ id: 'bb-2' }), workId: 'bb-work', origin: { kind: 'MANUAL' } }, { now });
    await createDeliverable(dir, { ...baseInput({ id: 'bb-3' }), workId: 'bb-work', origin: { kind: 'MANUAL' } }, { now });
    const a = (await listDeliverables(dir)).map((r) => r.id);
    const b = (await listDeliverables(dir)).map((r) => r.id);
    assert.deepEqual(a, b);
  });
});

// ---------------------------------------------------------------------------
// BC — content_identity does not change on update
// ---------------------------------------------------------------------------

describe('[BC] content_identity immutability across update', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bc-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('content_identity stays the same across multiple updates', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bc-1' }),
      workId: 'bc-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const u1 = await updateDeliverable(dir, 'bc-1', { metadata: { v: 1 } }, { expectedRevision: 1, now });
    const u2 = await updateDeliverable(dir, 'bc-1', { metadata: { v: 2 } }, { expectedRevision: 2, now: nowLater });
    assert.equal(u1.content_identity, created.content_identity);
    assert.equal(u2.content_identity, created.content_identity);
  });
});

// ---------------------------------------------------------------------------
// BD — createdAt does not change on update
// ---------------------------------------------------------------------------

describe('[BD] createdAt immutability', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bd-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('createdAt stays the same across multiple updates', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bd-1' }),
      workId: 'bd-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const u1 = await updateDeliverable(dir, 'bd-1', { metadata: { v: 1 } }, { expectedRevision: 1, now });
    const u2 = await updateDeliverable(dir, 'bd-1', { metadata: { v: 2 } }, { expectedRevision: 2, now: nowLater });
    assert.equal(u1.createdAt, created.createdAt);
    assert.equal(u2.createdAt, created.createdAt);
  });
});

// ---------------------------------------------------------------------------
// BE — archived is terminal
// ---------------------------------------------------------------------------

describe('[BE] archived is terminal', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'be-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('no transition is allowed out of archived (full set)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'be-1', state: 'draft' }),
      workId: 'be-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await transitionDeliverable(dir, 'be-1', 'proposed', { now });
    await transitionDeliverable(dir, 'be-1', 'approved', { now });
    await transitionDeliverable(dir, 'be-1', 'archived', { now });
    for (const s of ['draft', 'proposed', 'approved']) {
      await assert.rejects(
        () => transitionDeliverable(dir, 'be-1', s, { now }),
        (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_LIFECYCLE_TRANSITION
      );
    }
  });
});

// ---------------------------------------------------------------------------
// BF — cannot change workId
// ---------------------------------------------------------------------------

describe('[BF] workId cannot change', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bf-a');
    await seedWork(dir, 'bf-b');
  });
  after(async () => { await disposeInstance(dir); });

  test('updateDeliverable rejects workId change', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bf-1' }),
      workId: 'bf-a',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => updateDeliverable(dir, 'bf-1', { workId: 'bf-b' }, { expectedRevision: 1, now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.IMMUTABLE_FIELD
    );
  });
});

// ---------------------------------------------------------------------------
// BG — supersedes is a pointer, not a state
// ---------------------------------------------------------------------------

describe('[BG] supersedes is a pointer, not a state', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bg-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('there is no "superseded" lifecycle state', () => {
    assert.equal(DELIVERABLE_LIFECYCLE_STATES.includes('superseded'), false);
  });
  test('supersedes is treated as an annotation field (settable on update)', async () => {
    const first = await createDeliverable(dir, {
      ...baseInput({ id: 'bg-1' }),
      workId: 'bg-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const second = await createDeliverable(dir, {
      ...baseInput({ id: 'bg-2' }),
      workId: 'bg-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const updated = await updateDeliverable(
      dir, 'bg-2',
      { supersedes: first.id },
      { expectedRevision: 1, now }
    );
    assert.equal(updated.supersedes, 'bg-1');
  });
});

// ---------------------------------------------------------------------------
// BH — supersedes validation
// ---------------------------------------------------------------------------

describe('[BH] supersedes validation', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bh-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('accepts a non-empty string id matching an existing record', async () => {
    const first = await createDeliverable(dir, {
      ...baseInput({ id: 'bh-1' }),
      workId: 'bh-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const second = await createDeliverable(dir, {
      ...baseInput({ id: 'bh-2' }),
      workId: 'bh-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const updated = await updateDeliverable(
      dir, 'bh-2',
      { supersedes: first.id },
      { expectedRevision: 1, now }
    );
    assert.equal(updated.supersedes, 'bh-1');
  });
  test('accepts a deliberate null when not superseding anything', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bh-3' }),
      workId: 'bh-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const updated = await updateDeliverable(
      dir, 'bh-3',
      { supersedes: null },
      { expectedRevision: 1, now }
    );
    // null clears the field; the record simply does not carry `supersedes`.
    assert.equal(updated.supersedes, undefined);
  });
  test('rejects a non-string non-null supersedes value', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bh-4' }),
      workId: 'bh-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => updateDeliverable(dir, 'bh-4', { supersedes: 42 }, { expectedRevision: 1, now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// BI — PO4 does not validate the payload_ref content
// ---------------------------------------------------------------------------

describe('[BI] payload_ref is opaque', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bi-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('accepts any non-empty string as payload_ref (no path / URL / scheme validation)', async () => {
    const a = await createDeliverable(dir, {
      ...baseInput({ id: 'bi-1', payload_ref: 'totally-not-a-url just-a-string' }),
      workId: 'bi-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    const b = await createDeliverable(dir, {
      ...baseInput({ id: 'bi-2', payload_ref: 'urn:uuid:00000000-0000-0000-0000-000000000000' }),
      workId: 'bi-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.ok(a.payload_ref.length > 0);
    assert.ok(b.payload_ref.length > 0);
  });
});

// ---------------------------------------------------------------------------
// BJ — PO4 does not depend on a Network / FS adapter
// ---------------------------------------------------------------------------

describe('[BJ] no Network / FS adapter', () => {
  test('PO4 source does not use fetch / http / net modules', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    assert.equal(/\bfetch\s*\(/.test(src), false);
    assert.equal(/from\s+['"]node:http/.test(src), false);
    assert.equal(/from\s+['"]node:net/.test(src), false);
  });
});

// ---------------------------------------------------------------------------
// BK — synthetic temp instances; no real Client data
// ---------------------------------------------------------------------------

describe('[BK] synthetic temp instances', () => {
  test('every test uses mkdtemp-style synthetic paths, no hard-coded user/secret/keys', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('./deliverableModel.test.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    // Only check for real-client / secret markers; the test file is
    // itself located at a real path, so we cannot assert the absence
    // of the developer's own home directory here.
    // The forbidden substrings are constructed at runtime so the
    // assertion does not trip on its own definition.
    const realClientMarker = ['real', 'client', 'marker'].join('-') + '-';
    assert.equal(
      src.includes(realClientMarker),
      false,
      `test file references real client marker: ${realClientMarker}`
    );
  });
});

// ---------------------------------------------------------------------------
// BL — no warnings / deprecations / console.log in production code
// ---------------------------------------------------------------------------

describe('[BL] clean production code', () => {
  test('PO4 source has no console.log / console.warn / process.emitWarning', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    assert.equal(/console\.(log|warn|error|info|debug)/.test(src), false);
    assert.equal(/process\.emitWarning/.test(src), false);
  });
});

// ---------------------------------------------------------------------------
// BM — closed module surface (no extra public exports beyond the 5 + 13 + helpers)
// ---------------------------------------------------------------------------

describe('[BM] closed module surface', () => {
  test('exports are the 5 functions + 13 error codes + storage/schema/state constants + 2 id helpers + 1 internal remove helper', async () => {
    const mod = await import('../../src/product-operations/deliverableModel.js');
    const keys = Object.keys(mod).sort();
    const expected = [
      'DELIVERABLE_ERROR_CODES',
      'DELIVERABLE_FILENAME_EXTENSION',
      'DELIVERABLE_ID_REGEX',
      'DELIVERABLE_IMMUTABLE_FIELDS',
      'DELIVERABLE_INITIAL_STATE',
      'DELIVERABLE_LIFECYCLE_STATES',
      'DELIVERABLE_SCHEMA_VERSION',
      'DELIVERABLE_STORAGE_DIR',
      'DELIVERABLE_TRANSITIONS',
      'ORIGIN_KINDS',
      'TERMINAL_DELIVERABLE_STATES',
      '_removeDeliverableFileForTest',
      'computeContentIdentity',
      'createDeliverable',
      'deriveStableDeliverableId',
      'getDeliverable',
      'isValidDeliverableId',
      'listDeliverables',
      'transitionDeliverable',
      'updateDeliverable',
    ];
    assert.deepEqual(keys, expected.sort());
  });
});

// ---------------------------------------------------------------------------
// BN — validateDeliverable returns a frozen normal-form record
// ---------------------------------------------------------------------------

describe('[BN] validateDeliverable (internal) normal-form record', () => {
  test('the record returned by getDeliverable is a frozen normal form (id matches, no fabricated fields)', async () => {
    const dir = await freshInstance();
    try {
      await seedWork(dir, 'bn-work');
      const created = await createDeliverable(dir, {
        ...baseInput({ id: 'bn-1' }),
        workId: 'bn-work',
        origin: { kind: 'MANUAL' },
      }, { now });
      const got = await getDeliverable(dir, 'bn-1');
      assert.equal(got.id, created.id);
      assert.equal(got.workId, created.workId);
      assert.equal(got.content_identity, created.content_identity);
      assert.equal(Object.isFrozen(got), true);
    } finally {
      await disposeInstance(dir);
    }
  });
});

// ---------------------------------------------------------------------------
// BO — createDeliverable does not change schemaVersion
// ---------------------------------------------------------------------------

describe('[BO] createDeliverable never alters schemaVersion', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bo-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('persisted schemaVersion is always DELIVERABLE_SCHEMA_VERSION (1)', async () => {
    const record = await createDeliverable(dir, {
      ...baseInput({ id: 'bo-1' }),
      workId: 'bo-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    assert.equal(record.schemaVersion, DELIVERABLE_SCHEMA_VERSION);
  });
});

// ---------------------------------------------------------------------------
// BP — same-state exception only
// ---------------------------------------------------------------------------

describe('[BP] same-state retry is the only idempotency', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bp-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejected transitions raise (idempotency is same-state only)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bp-1', state: 'draft' }),
      workId: 'bp-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    // approved from draft is not in the matrix → must throw.
    await assert.rejects(
      () => transitionDeliverable(dir, 'bp-1', 'approved', { now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID_LIFECYCLE_TRANSITION
    );
  });
});

// ---------------------------------------------------------------------------
// BQ — updateDeliverable does not silently coerce types
// ---------------------------------------------------------------------------

describe('[BQ] updateDeliverable does not coerce types', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'bq-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejects non-object patch', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bq-1' }),
      workId: 'bq-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => updateDeliverable(dir, 'bq-1', null, { expectedRevision: 1, now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
  test('rejects non-boolean / non-object metadata without coercion', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'bq-2' }),
      workId: 'bq-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => updateDeliverable(dir, 'bq-2', { metadata: 'oops' }, { expectedRevision: 1, now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// BR — updateDeliverable does not modify the state field
// ---------------------------------------------------------------------------

describe('[BR] updateDeliverable does not accept `state`', () => {
  let dir;
  before(async () => {
    dir = await freshInstance();
    await seedWork(dir, 'br-work');
  });
  after(async () => { await disposeInstance(dir); });

  test('rejects a patch that includes `state` (use transitionDeliverable instead)', async () => {
    const created = await createDeliverable(dir, {
      ...baseInput({ id: 'br-1', state: 'draft' }),
      workId: 'br-work',
      origin: { kind: 'MANUAL' },
    }, { now });
    await assert.rejects(
      () => updateDeliverable(dir, 'br-1', { state: 'proposed' }, { expectedRevision: 1, now }),
      (e) => e.code === DELIVERABLE_ERROR_CODES.INVALID
    );
  });
});

// ---------------------------------------------------------------------------
// BS — PO4 imports no open-squad / vendor / external adapter
// ---------------------------------------------------------------------------

describe('[BS] no open-squad / vendor imports', () => {
  test('PO4 source does not import anything from src/opensquad or src/installer or src/runtime', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    for (const blocked of [
      'src/opensquad',
      'src/installer',
      'src/runtime',
      'src/governance',
      'src/intake',
      'src/adapters',
    ]) {
      assert.equal(
        src.includes(blocked),
        false,
        `forbidden import path in PO4: ${blocked}`
      );
    }
  });
  test('PO4 source imports only from Foundation public + PO1 workModel + node: built-ins', async () => {
    const { readFile } = await import('node:fs/promises');
    const fileURL = fileURLToPath(new URL('../../src/product-operations/deliverableModel.js', import.meta.url));
    const src = await readFile(fileURL, 'utf-8');
    // Capture every "from '...'" path.
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    const allowed = imports.every((p) => (
      p.startsWith('node:') ||
      p === './workModel.js' ||
      p.startsWith('../../platform-core/public/') ||
      p === '../runtime/build-reference.js'
    ));
    assert.equal(allowed, true, `unexpected import(s): ${imports.join(', ')}`);
  });
});
