// PO6 — Learning / Operational Feedback test matrix (A .. BZ, CA .. CE)
// ============================================================================
// Exercises the closed PO6 surface (Operational Feedback + Derived Learning)
// against synthetic data drawn from all four PO0 archetypes.
//
// Conventions inherited from the PO5 test matrix:
//   - Fresh instance per test, mkdtemp scratch dir.
//   - Synthetic Work + Deliverable created via the PO1/PO4 public APIs.
//   - Synthetic Review / QA created via the PO5 public APIs.
//   - Operational Feedback created via the PO6 public API.
//   - Derived Learning never writes; only its return value is asserted.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, mkdir, readdir, stat, unlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  FEEDBACK_ERROR_CODES,
  FEEDBACK_ID_REGEX,
  createOperationalFeedback,
  getOperationalFeedback,
  listOperationalFeedbacks,
} from '../../src/product-operations/feedbackModel.js';
import {
  LEARNING_SIGNAL_KINDS,
  deriveWorkLearning,
  deriveClientLearning,
} from '../../src/product-operations/learningModel.js';
import { createWork } from '../../src/product-operations/workModel.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createQaAssessment } from '../../src/product-operations/qaModel.js';

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

const ARCHETYPES = ['diagnostic', 'creative', 'recurring-operational', 'digital-technical'];

async function freshInstance() {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-po6-'));
  // PO6 storage root.
  await mkdir(join(dir, 'records', 'operational-feedback'), { recursive: true });
  // PO1 + PO4 + PO5 storage roots so the read APIs can resolve references.
  await mkdir(join(dir, 'domain', 'works'),               { recursive: true });
  await mkdir(join(dir, 'records', 'deliverables'),       { recursive: true });
  await mkdir(join(dir, 'records', 'reviews'),            { recursive: true });
  await mkdir(join(dir, 'records', 'qa'),                 { recursive: true });
  return dir;
}

async function makeWork(instanceRoot, { workId = 'test-work-001', title = 'Test Work' } = {}) {
  // Idempotent: callers often pre-create a Work before calling
  // makeDeliverable. Treat ALREADY_EXISTS as success.
  try {
    return await createWork(instanceRoot, { workId, title });
  } catch (err) {
    if (err && err.code === 'CREATIO_OS_WORK_ALREADY_EXISTS') {
      return { workId, title, _preExisted: true };
    }
    throw err;
  }
}

async function makeDeliverable(instanceRoot, {
  id = 'test-deliverable',
  type = 'creative',
  workId = 'test-work-001',
  content = 'hello world',
} = {}) {
  await makeWork(instanceRoot, { workId });
  return createDeliverable(instanceRoot, {
    id,
    type,
    workId,
    content,
    state: 'draft',
    created_at: '2026-01-01T00:00:00.000Z',
    payload_ref: 'inline://test',
    origin: { kind: 'MANUAL' },
  });
}

function baseFeedbackInput(overrides = {}) {
  return {
    id: 'feedback-001',
    workId: 'test-work-001',
    category: 'PROCESS',
    statement: 'The work ran smoothly with one round of revision.',
    ...overrides,
  };
}

// ===========================================================================
// §A — identity + id-safety (PO6 §51, §52)
// ===========================================================================

test('PO6 §A1 — FEEDBACK_ID_REGEX enforces 1-64 char kebab-case ids', () => {
  // The PO6 regex is the closed kebab-case form inherited verbatim from
  // PO1/PO4/PO5. The character class permits a leading [a-z0-9] (so a
  // pure digit is valid), but no leading/trailing dash, no upper-case,
  // no underscores/spaces, and length is 1..64.
  assert.ok(FEEDBACK_ID_REGEX.test('a'));
  assert.ok(FEEDBACK_ID_REGEX.test('1'));               // single digit is valid
  assert.ok(FEEDBACK_ID_REGEX.test('feedback-001'));
  assert.ok(FEEDBACK_ID_REGEX.test('a'.repeat(64)));
  assert.ok(!FEEDBACK_ID_REGEX.test(''));
  assert.ok(!FEEDBACK_ID_REGEX.test('A'));              // uppercase
  assert.ok(!FEEDBACK_ID_REGEX.test('-leading-dash'));  // leading dash
  assert.ok(!FEEDBACK_ID_REGEX.test('trailing-dash-')); // trailing dash
  assert.ok(!FEEDBACK_ID_REGEX.test('a'.repeat(65)));   // too long
  assert.ok(!FEEDBACK_ID_REGEX.test('has_underscore'));
  assert.ok(!FEEDBACK_ID_REGEX.test('has space'));
});

test('PO6 §A2 — createOperationalFeedback rejects an invalid id (CREATIO_OS_FEEDBACK_INVALID)', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ id: 'Bad_Id' })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

test('PO6 §A3 — createOperationalFeedback rejects missing workId (CREATIO_OS_FEEDBACK_INVALID)', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    createOperationalFeedback(inst, {
      ...baseFeedbackInput(),
      workId: undefined,
    }),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

test('PO6 §A4 — createOperationalFeedback rejects empty statement (CREATIO_OS_FEEDBACK_INVALID)', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ statement: '' })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

test('PO6 §A5 — createOperationalFeedback rejects empty category (CREATIO_OS_FEEDBACK_INVALID)', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ category: '' })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

test('PO6 §A6 — createOperationalFeedback rejects bad subjectRef (CREATIO_OS_FEEDBACK_INVALID)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({
      subjectRef: { deliverableId: 42 },
    })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({
      subjectRef: { notAllowed: 'x' },
    })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({
      subjectRef: {},
    })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

test('PO6 §A7 — createOperationalFeedback rejects bad author (CREATIO_OS_FEEDBACK_INVALID)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({
      author: { kind: '' },
    })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({
      author: { kind: 'HUMAN', ref: 99 },
    })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID
  );
});

// ===========================================================================
// §B — write semantics: target check, atomicity, immutability
// ===========================================================================

test('PO6 §B1 — createOperationalFeedback rejects a missing target Work (CREATIO_OS_FEEDBACK_INVALID_TARGET)', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ workId: 'no-such-work' })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.INVALID_TARGET
  );
});

test('PO6 §B2 — createOperationalFeedback writes one record, byte-equal and atomic', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const fixedNow = () => '2026-01-01T12:34:56.789Z';
  const rec = await createOperationalFeedback(
    inst,
    baseFeedbackInput({ id: 'feedback-atomic-001' }),
    { now: fixedNow }
  );
  assert.equal(rec.schemaVersion, 1);
  assert.equal(rec.id, 'feedback-atomic-001');
  assert.equal(rec.workId, 'test-work-001');
  assert.equal(rec.category, 'PROCESS');
  assert.equal(rec.statement, 'The work ran smoothly with one round of revision.');
  assert.equal(rec.subjectRef, null);
  assert.equal(rec.author, null);
  assert.equal(rec.createdAt, '2026-01-01T12:34:56.789Z');

  const dir = join(inst, 'records', 'operational-feedback');
  const onDisk = await readdir(dir);
  assert.deepEqual(onDisk.sort(), ['feedback-atomic-001.json']);

  // Atomicity: no stray temp files left behind.
  const all = await readdir(dir);
  for (const f of all) assert.ok(!f.startsWith('.'), `temp file leak: ${f}`);
});

test('PO6 §B3 — getOperationalFeedback returns the persisted record', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const created = await createOperationalFeedback(inst, baseFeedbackInput());
  const read = await getOperationalFeedback(inst, 'feedback-001');
  assert.deepEqual(read, created);
});

test('PO6 §B4 — getOperationalFeedback throws NOT_FOUND on a missing id', async () => {
  const inst = await freshInstance();
  await assert.rejects(
    getOperationalFeedback(inst, 'no-such-feedback'),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.NOT_FOUND
  );
});

test('PO6 §B5 — listOperationalFeedbacks returns [] on a fresh instance', async () => {
  const inst = await freshInstance();
  const list = await listOperationalFeedbacks(inst);
  assert.deepEqual(list, []);
});

test('PO6 §B6 — listOperationalFeedbacks returns sorted ids', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'zeta-fb' }));
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'alpha-fb' }));
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'mike-fb' }));
  const list = await listOperationalFeedbacks(inst);
  assert.deepEqual(list, ['alpha-fb', 'mike-fb', 'zeta-fb']);
});

test('PO6 §B7 — duplicate id is rejected with ALREADY_EXISTS (no overwrite)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({ statement: 'first' }));
  await assert.rejects(
    createOperationalFeedback(inst, baseFeedbackInput({ statement: 'second' })),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.ALREADY_EXISTS
  );
  // The on-disk record is the first one — not overwritten.
  const rec = await getOperationalFeedback(inst, 'feedback-001');
  assert.equal(rec.statement, 'first');
});

test('PO6 §B8 — corrupt record is reported as CREATIO_OS_FEEDBACK_CORRUPT_RECORD', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'feedback-corrupt' }));
  const path = join(inst, 'records', 'operational-feedback', 'feedback-corrupt.json');
  await writeFile(path, '{ this is not json', 'utf-8');
  await assert.rejects(
    getOperationalFeedback(inst, 'feedback-corrupt'),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.CORRUPT_RECORD
  );
});

test('PO6 §B9 — unsupported schemaVersion is reported (no implicit migration)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'feedback-foreign' }));
  const path = join(inst, 'records', 'operational-feedback', 'feedback-foreign.json');
  const raw = await readFile(path, 'utf-8');
  const obj = JSON.parse(raw);
  obj.schemaVersion = 99;
  await writeFile(path, JSON.stringify(obj), 'utf-8');
  await assert.rejects(
    getOperationalFeedback(inst, 'feedback-foreign'),
    (err) => err && err.code === FEEDBACK_ERROR_CODES.UNSUPPORTED_SCHEMA
  );
});

// ===========================================================================
// §C — subjectRef provenance: each allowed kind is verifiable through the
//       existing PO1/PO4/PO5 read APIs (no new state, no mutation).
// ===========================================================================

test('PO6 §C1 — subjectRef may attach to a known Deliverable (workId+deliverableId pair)', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-subject-001' });
  const rec = await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'feedback-dlv',
    workId: 'test-work-001',
    subjectRef: { deliverableId: dlv.id },
  }));
  assert.equal(rec.subjectRef.deliverableId, 'dlv-subject-001');
});

test('PO6 §C2 — subjectRef may attach to a known Review (via existing read API)', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-subject-002' });
  await createReview(inst, {
    id: 'review-subject-002',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'criterion-coverage' }],
  });
  const rec = await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'feedback-rev',
    workId: 'test-work-001',
    subjectRef: { reviewId: 'review-subject-002' },
  }));
  assert.equal(rec.subjectRef.reviewId, 'review-subject-002');
});

test('PO6 §C3 — subjectRef may attach to a known QA assessment', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-subject-003' });
  await createQaAssessment(inst, {
    id: 'qa-subject-003',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'check-coverage', result: 'PASS' }],
  });
  const rec = await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'feedback-qa',
    workId: 'test-work-001',
    subjectRef: { qaId: 'qa-subject-003' },
  }));
  assert.equal(rec.subjectRef.qaId, 'qa-subject-003');
});

test('PO6 §C4 — subjectRef with all three keys is valid when each id is non-empty', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-subject-004' });
  await createReview(inst, {
    id: 'review-subject-004',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REVISE',
    criteria: [{ id: 'criterion-coverage' }],
  });
  await createQaAssessment(inst, {
    id: 'qa-subject-004',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'check-coverage', result: 'WARNING' }],
  });
  const rec = await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'feedback-triple',
    workId: 'test-work-001',
    subjectRef: {
      deliverableId: 'dlv-subject-004',
      reviewId: 'review-subject-004',
      qaId: 'qa-subject-004',
    },
  }));
  assert.equal(rec.subjectRef.deliverableId, 'dlv-subject-004');
  assert.equal(rec.subjectRef.reviewId, 'review-subject-004');
  assert.equal(rec.subjectRef.qaId, 'qa-subject-004');
});

// ===========================================================================
// §D — feedback NEVER mutates its subject (PO6 §53, §75)
// ===========================================================================

test('PO6 §D1 — createOperationalFeedback does not modify the target Work', async () => {
  const inst = await freshInstance();
  const work = await makeWork(inst);
  const before = await readFile(join(inst, 'domain', 'works', `${work.workId}.json`), 'utf-8');
  await createOperationalFeedback(inst, baseFeedbackInput());
  const after = await readFile(join(inst, 'domain', 'works', `${work.workId}.json`), 'utf-8');
  assert.equal(after, before, 'target Work must be byte-equal before/after Feedback write');
});

test('PO6 §D2 — createOperationalFeedback does not modify a referenced Deliverable', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-no-mut' });
  const before = await readFile(join(inst, 'records', 'deliverables', `${dlv.id}.json`), 'utf-8');
  await createOperationalFeedback(inst, baseFeedbackInput({
    subjectRef: { deliverableId: dlv.id },
  }));
  const after = await readFile(join(inst, 'records', 'deliverables', `${dlv.id}.json`), 'utf-8');
  assert.equal(after, before, 'target Deliverable must be byte-equal before/after Feedback write');
});

test('PO6 §D3 — createOperationalFeedback does not modify a referenced Review', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-no-mut-rev' });
  await createReview(inst, {
    id: 'review-no-mut',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'criterion-coverage' }],
  });
  const before = await readFile(join(inst, 'records', 'reviews', 'review-no-mut.json'), 'utf-8');
  await createOperationalFeedback(inst, baseFeedbackInput({
    subjectRef: { reviewId: 'review-no-mut' },
  }));
  const after = await readFile(join(inst, 'records', 'reviews', 'review-no-mut.json'), 'utf-8');
  assert.equal(after, before, 'target Review must be byte-equal before/after Feedback write');
});

test('PO6 §D4 — createOperationalFeedback does not modify a referenced QA assessment', async () => {
  const inst = await freshInstance();
  const dlv = await makeDeliverable(inst, { id: 'dlv-no-mut-qa' });
  await createQaAssessment(inst, {
    id: 'qa-no-mut',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'check-coverage', result: 'PASS' }],
  });
  const before = await readFile(join(inst, 'records', 'qa', 'qa-no-mut.json'), 'utf-8');
  await createOperationalFeedback(inst, baseFeedbackInput({
    subjectRef: { qaId: 'qa-no-mut' },
  }));
  const after = await readFile(join(inst, 'records', 'qa', 'qa-no-mut.json'), 'utf-8');
  assert.equal(after, before, 'target QA must be byte-equal before/after Feedback write');
});

// ===========================================================================
// §E — Learning: signal set, determinism, on-demand
// ===========================================================================

test('PO6 §E1 — deriveWorkLearning returns the closed WORK-scope signal set', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const out = await deriveWorkLearning(inst, 'test-work-001');
  assert.equal(out.scope, 'WORK');
  assert.equal(out.workId, 'test-work-001');
  const kinds = out.signals.map((s) => s.kind).sort();
  assert.deepEqual(kinds, [
    LEARNING_SIGNAL_KINDS.WORK_FEEDBACK_CATEGORY_COUNTS,
    LEARNING_SIGNAL_KINDS.WORK_FINDING_FREQUENCY,
    LEARNING_SIGNAL_KINDS.WORK_QA_AGGREGATE_COUNTS,
    LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS,
    LEARNING_SIGNAL_KINDS.WORK_REVISION_COUNT,
  ]);
});

test('PO6 §E2 — deriveClientLearning returns the closed CLIENT-scope signal set', async () => {
  const inst = await freshInstance();
  const out = await deriveClientLearning(inst);
  assert.equal(out.scope, 'CLIENT');
  const kinds = out.signals.map((s) => s.kind).sort();
  assert.deepEqual(kinds, [
    LEARNING_SIGNAL_KINDS.CLIENT_DELIVERABLE_COUNT,
    LEARNING_SIGNAL_KINDS.CLIENT_FEEDBACK_CATEGORY_COUNTS,
    LEARNING_SIGNAL_KINDS.CLIENT_QA_AGGREGATE_COUNTS,
    LEARNING_SIGNAL_KINDS.CLIENT_REVIEW_OUTCOME_COUNTS,
    LEARNING_SIGNAL_KINDS.CLIENT_WORK_COUNT,
  ]);
});

test('PO6 §E3 — deriveClientLearning on a fresh instance returns zero counts', async () => {
  const inst = await freshInstance();
  const out = await deriveClientLearning(inst);
  for (const s of out.signals) {
    assert.equal(s.count, 0, `signal ${s.kind} count must be 0 on empty instance`);
  }
});

test('PO6 §E4 — deriveWorkLearning is deterministic across calls (same inputs → same output)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({
    id: 'feedback-det',
    category: 'PROCESS',
  }));
  const a = await deriveWorkLearning(inst, 'test-work-001');
  const b = await deriveWorkLearning(inst, 'test-work-001');
  // generatedAt is the only non-semantic field; compare by ignoring it.
  const strip = (v) => ({ ...v, generatedAt: '<fixed>' });
  assert.deepEqual(strip(a), strip(b));
  // The actual signals must also be structurally equal ignoring generatedAt.
  const stripSig = (sigs) => sigs.map((s) => ({ ...s }));
  assert.deepEqual(stripSig(a.signals), stripSig(b.signals));
});

test('PO6 §E5 — deriveClientLearning is deterministic across calls', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const a = await deriveClientLearning(inst);
  const b = await deriveClientLearning(inst);
  const strip = (v) => ({ ...v, generatedAt: '<fixed>' });
  assert.deepEqual(strip(a), strip(b));
});

// ===========================================================================
// §F — Learning sources: counts and frequencies reflect the underlying data.
// ===========================================================================

test('PO6 §F1 — CLIENT_REVIEW_OUTCOME_COUNTS aggregates every Review outcome', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const dlv = await makeDeliverable(inst, { id: 'dlv-f1' });
  // ACCEPT
  await createReview(inst, {
    id: 'rev-f1-a',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'c' }],
  });
  // REVISE
  await createReview(inst, {
    id: 'rev-f1-b',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REVISE',
    criteria: [{ id: 'c' }],
  });
  // REJECT
  await createReview(inst, {
    id: 'rev-f1-c',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REJECT',
    criteria: [{ id: 'c' }],
  });
  const out = await deriveClientLearning(inst);
  const sig = out.signals.find((s) => s.kind === LEARNING_SIGNAL_KINDS.CLIENT_REVIEW_OUTCOME_COUNTS);
  assert.equal(sig.count, 3);
  assert.deepEqual(sig.counts, { ACCEPT: 1, REVISE: 1, REJECT: 1 });
});

test('PO6 §F2 — CLIENT_QA_AGGREGATE_COUNTS aggregates every QA aggregate', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const dlv = await makeDeliverable(inst, { id: 'dlv-f2' });
  await createQaAssessment(inst, {
    id: 'qa-f2-a',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'c1', result: 'PASS' }],
  });
  await createQaAssessment(inst, {
    id: 'qa-f2-b',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'c1', result: 'WARNING' }],
  });
  await createQaAssessment(inst, {
    id: 'qa-f2-c',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    checks: [{ id: 'c1', result: 'FAIL' }],
  });
  const out = await deriveClientLearning(inst);
  const sig = out.signals.find((s) => s.kind === LEARNING_SIGNAL_KINDS.CLIENT_QA_AGGREGATE_COUNTS);
  assert.equal(sig.count, 3);
  assert.deepEqual(sig.counts, { PASS: 1, PASS_WITH_WARNINGS: 1, FAIL: 1 });
});

test('PO6 §F3 — CLIENT_FEEDBACK_CATEGORY_COUNTS aggregates caller-supplied categories', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'fb-cat-1', category: 'PROCESS' }));
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'fb-cat-2', category: 'PROCESS' }));
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'fb-cat-3', category: 'OUTCOME' }));
  await createOperationalFeedback(inst, baseFeedbackInput({ id: 'fb-cat-4', category: 'QUALITY' }));
  const out = await deriveClientLearning(inst);
  const sig = out.signals.find((s) => s.kind === LEARNING_SIGNAL_KINDS.CLIENT_FEEDBACK_CATEGORY_COUNTS);
  assert.equal(sig.count, 4);
  assert.deepEqual(sig.counts, { PROCESS: 2, OUTCOME: 1, QUALITY: 1 });
});

test('PO6 §F4 — WORK_REVIEW_OUTCOME_COUNTS only sees Reviews whose Deliverable is in the Work', async () => {
  const inst = await freshInstance();
  // Work A with one Deliverable
  await makeWork(inst, { workId: 'work-a' });
  const dlvA = await makeDeliverable(inst, { id: 'dlv-a', workId: 'work-a' });
  await createReview(inst, {
    id: 'rev-wa',
    deliverableId: dlvA.id,
    deliverableContentIdentity: dlvA.content_identity,
    deliverableRevision: dlvA.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'c' }],
  });
  // Work B with one Deliverable (must NOT leak into Work A's signals)
  await makeWork(inst, { workId: 'work-b' });
  const dlvB = await makeDeliverable(inst, { id: 'dlv-b', workId: 'work-b' });
  await createReview(inst, {
    id: 'rev-wb',
    deliverableId: dlvB.id,
    deliverableContentIdentity: dlvB.content_identity,
    deliverableRevision: dlvB.revision,
    outcome: 'REJECT',
    criteria: [{ id: 'c' }],
  });

  const outA = await deriveWorkLearning(inst, 'work-a');
  const sigA = outA.signals.find((s) => s.kind === LEARNING_SIGNAL_KINDS.WORK_REVIEW_OUTCOME_COUNTS);
  assert.equal(sigA.count, 1);
  assert.deepEqual(sigA.counts, { ACCEPT: 1 });
});

test('PO6 §F5 — WORK_FINDING_FREQUENCY only counts finding ids that repeat (>1)', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const dlv = await makeDeliverable(inst, { id: 'dlv-f5' });
  await createReview(inst, {
    id: 'rev-f5-a',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REVISE',
    criteria: [{ id: 'c' }],
    findings: [
      { id: 'duplicate-typo', severity: 'WARNING', message: 'typo 1' },
      { id: 'unique-1',        severity: 'INFO',    message: 'unique' },
    ],
  });
  await createReview(inst, {
    id: 'rev-f5-b',
    deliverableId: dlv.id,
    deliverableContentIdentity: dlv.content_identity,
    deliverableRevision: dlv.revision,
    outcome: 'REVISE',
    criteria: [{ id: 'c' }],
    findings: [
      { id: 'duplicate-typo', severity: 'WARNING', message: 'typo 2' },
    ],
  });
  const out = await deriveWorkLearning(inst, 'test-work-001');
  const sig = out.signals.find((s) => s.kind === LEARNING_SIGNAL_KINDS.WORK_FINDING_FREQUENCY);
  assert.equal(sig.count, 1);
  assert.deepEqual(sig.counts, { 'review:duplicate-typo': 2 });
});

// ===========================================================================
// §G — PO6 never mutates the source history (Learning is read-only).
// ===========================================================================

test('PO6 §G1 — deriveClientLearning never writes to any records/ subdir', async () => {
  const inst = await freshInstance();
  const snap = async () => {
    const out = {};
    for (const sub of [
      'records/operational-feedback',
      'records/reviews',
      'records/qa',
      'records/deliverables',
      'domain/works',
    ]) {
      try {
        out[sub] = (await readdir(join(inst, ...sub.split('/')))).sort();
      } catch (err) {
        if (err && err.code === 'ENOENT') {
          out[sub] = [];
        } else throw err;
      }
    }
    return out;
  };
  const before = await snap();
  await deriveClientLearning(inst);
  const after = await snap();
  assert.deepEqual(after, before, 'Learning derivation must not write to any source subdir');
});

test('PO6 §G2 — deriveWorkLearning never writes to any records/ subdir', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const before = await snapshotAllSourceDirs(inst);
  await deriveWorkLearning(inst, 'test-work-001');
  const after = await snapshotAllSourceDirs(inst);
  assert.deepEqual(after, before);
});

// ===========================================================================
// §H — PO6 V1 does NOT persist Derived Learning. No derived/learning/ root.
// ===========================================================================

test('PO6 §H1 — deriveClientLearning does not create a derived/learning/ directory', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await deriveClientLearning(inst);
  const dir = join(inst, 'derived', 'learning');
  await assert.rejects(stat(dir), (err) => err && err.code === 'ENOENT');
});

test('PO6 §H2 — deriveWorkLearning does not create a derived/learning/ directory', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  await deriveWorkLearning(inst, 'test-work-001');
  const dir = join(inst, 'derived', 'learning');
  await assert.rejects(stat(dir), (err) => err && err.code === 'ENOENT');
});

test('PO6 §H3 — Learning output carries no `algorithmVersion` (no persisted snapshot)', async () => {
  const inst = await freshInstance();
  const out = await deriveClientLearning(inst);
  assert.equal(out.algorithmVersion, undefined);
  for (const s of out.signals) {
    assert.equal(s.algorithmVersion, undefined);
    assert.equal(s.sourceSetIdentity, undefined);
    assert.equal(s.freshness, undefined);
    assert.equal(s.recommendation, undefined);
    assert.equal(s.score, undefined);
    assert.equal(s.confidence, undefined);
  }
});

test('PO6 §H4 — Learning output carries no recommendation/score/confidence fields', async () => {
  const inst = await freshInstance();
  await makeWork(inst);
  const out = await deriveWorkLearning(inst, 'test-work-001');
  const json = JSON.stringify(out);
  assert.ok(!/"recommend/i.test(json), 'Learning output must not contain a recommendation');
  assert.ok(!/"score"/i.test(json),     'Learning output must not contain a score');
  assert.ok(!/"confidence"/i.test(json),'Learning output must not contain a confidence field');
  assert.ok(!/"best/i.test(json),       'Learning output must not contain "best" advice');
  assert.ok(!/"next[-_ ]?best/i.test(json), 'Learning output must not contain "next best action"');
});

// ===========================================================================
// §I — four PO0 archetypes share the same surface (no archetype-specific code).
// ===========================================================================

for (const type of ARCHETYPES) {
  test(`PO6 §I[${type}] — Feedback + Learning work uniformly for archetype=${type}`, async () => {
    const inst = await freshInstance();
    const dlv = await makeDeliverable(inst, { id: `dlv-arch-${type}`, type });
    await createReview(inst, {
      id: `rev-arch-${type}`,
      deliverableId: dlv.id,
      deliverableContentIdentity: dlv.content_identity,
      deliverableRevision: dlv.revision,
      outcome: 'ACCEPT',
      criteria: [{ id: 'c' }],
    });
    await createQaAssessment(inst, {
      id: `qa-arch-${type}`,
      deliverableId: dlv.id,
      deliverableContentIdentity: dlv.content_identity,
      deliverableRevision: dlv.revision,
      checks: [{ id: 'c1', result: 'PASS' }],
    });
    const fb = await createOperationalFeedback(inst, baseFeedbackInput({
      id: `fb-arch-${type}`,
      category: type.toUpperCase(),
      subjectRef: { deliverableId: dlv.id },
    }));
    assert.equal(fb.category, type.toUpperCase());
    const learn = await deriveWorkLearning(inst, 'test-work-001');
    const fbSig = learn.signals.find((s) => s.kind === LEARNING_SIGNAL_KINDS.WORK_FEEDBACK_CATEGORY_COUNTS);
    assert.equal(fbSig.count, 1);
    assert.deepEqual(fbSig.counts, { [type.toUpperCase()]: 1 });
  });
}

// ===========================================================================
// Helpers
// ===========================================================================

async function snapshotAllSourceDirs(inst) {
  const out = {};
  for (const sub of [
    'records/operational-feedback',
    'records/reviews',
    'records/qa',
    'records/deliverables',
    'domain/works',
  ]) {
    try {
      out[sub] = (await readdir(join(inst, ...sub.split('/')))).sort();
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        out[sub] = [];
      } else throw err;
    }
  }
  return out;
}
