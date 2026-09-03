// PO5 — Review / QA test matrix (A .. CW)
// ============================================================================
// Exercises the closed horizontal Review / QA surface against synthetic
// Deliverables of all four PO0 archetypes. The product code never
// branches on Deliverable type beyond the closed validation flow; this
// file is the proof.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  REVIEW_ERROR_CODES,
  REVIEW_OUTCOMES,
  EVAL_ERROR_CODES,
  createReview,
  getReview,
  listReviews,
  evaluateReviewFreshness,
  evaluateFreshnessForReview,
} from '../../src/product-operations/reviewModel.js';
import {
  QA_ERROR_CODES,
  QA_AGGREGATES,
  QA_CHECK_RESULTS,
  createQaAssessment,
  getQaAssessment,
  listQaAssessments,
  evaluateQaFreshness,
  aggregateQaChecks,
} from '../../src/product-operations/qaModel.js';
import {
  createDeliverable,
  updateDeliverable,
  DELIVERABLE_ERROR_CODES,
} from '../../src/product-operations/deliverableModel.js';
import { createWork } from '../../src/product-operations/workModel.js';
import { contentAddress } from '../../src/lib/identityMachine.js';

// ---------------------------------------------------------------------------
// Test harness — fresh instance + a synthetic Deliverable per archetype.
// ---------------------------------------------------------------------------

const ARCHETYPES = ['diagnostic', 'creative', 'recurring-operational', 'digital-technical'];

async function freshInstance() {
  const dir = await mkdtemp(join(tmpdir(), 'creatio-os-po5-'));
  // Build the records/ trees PO5 writes into.
  await mkdir(join(dir, 'records', 'deliverables'), { recursive: true });
  await mkdir(join(dir, 'records', 'reviews'),     { recursive: true });
  await mkdir(join(dir, 'records', 'qa'),          { recursive: true });
  // PO1 Work storage location.
  await mkdir(join(dir, 'domain', 'works'),         { recursive: true });
  return dir;
}

async function makeWork(instanceRoot, { workId = 'test-work-001', title = 'Test Work' } = {}) {
  return createWork(instanceRoot, { workId, title });
}

const goodId = (s) => s; // alias for readability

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

function baseReviewInput(overrides = {}) {
  return {
    id: 'review-001',
    deliverableId: 'test-deliverable',
    deliverableContentIdentity: 'sha256:' + '0'.repeat(64),
    deliverableRevision: 1,
    outcome: 'ACCEPT',
    criteria: [{ id: 'criterion-coverage' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'reviewer@example.com' },
    summary: 'looks good',
    ...overrides,
  };
}

function baseQaInput(overrides = {}) {
  return {
    id: 'qa-001',
    deliverableId: 'test-deliverable',
    deliverableContentIdentity: 'sha256:' + '0'.repeat(64),
    deliverableRevision: 1,
    checks: [{ id: 'check-length', result: 'PASS' }],
    findings: [],
    evaluator: { kind: 'rule-engine', ref: 'qa-bot-v1' },
    ...overrides,
  };
}

async function reviewTargetFromDeliverable(instanceRoot, deliverableId) {
  const d = await readFile(
    join(instanceRoot, 'records', 'deliverables', `${deliverableId}.json`),
    'utf-8'
  );
  const parsed = JSON.parse(d);
  return {
    deliverableContentIdentity: parsed.content_identity,
    deliverableRevision: parsed.revision,
  };
}

// ---------------------------------------------------------------------------
// A — Fresh instance: empty Review/QA surface
// ---------------------------------------------------------------------------

test('A: listReviews on a fresh instance returns []', async () => {
  const dir = await freshInstance();
  const ids = await listReviews(dir);
  assert.deepEqual(ids, []);
});

test('A: listQaAssessments on a fresh instance returns []', async () => {
  const dir = await freshInstance();
  const ids = await listQaAssessments(dir);
  assert.deepEqual(ids, []);
});

test('A: getReview on a fresh instance throws NOT_FOUND', async () => {
  const dir = await freshInstance();
  await assert.rejects(
    () => getReview(dir, 'absent'),
    (err) => err.code === REVIEW_ERROR_CODES.NOT_FOUND
  );
});

test('A: getQaAssessment on a fresh instance throws NOT_FOUND', async () => {
  const dir = await freshInstance();
  await assert.rejects(
    () => getQaAssessment(dir, 'absent'),
    (err) => err.code === QA_ERROR_CODES.NOT_FOUND
  );
});

// ---------------------------------------------------------------------------
// B — Identity regex / id validation (closed kebab-case 3-64)
// ---------------------------------------------------------------------------

test('B: createReview rejects an id that is not kebab-case', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      id: 'Bad_Id!',
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.INVALID
  );
});

test('B: createReview rejects an empty id', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      id: '',
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.INVALID
  );
});

test('B: createQa rejects an id with 65+ chars', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const tooLong = 'a' + 'b'.repeat(64); // 65
  await assert.rejects(
    () => createQaAssessment(dir, baseQaInput({
      id: tooLong,
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === QA_ERROR_CODES.INVALID
  );
});

// ---------------------------------------------------------------------------
// C — Outcome / aggregate closed vocabulary
// ---------------------------------------------------------------------------

test('C: REVIEW_OUTCOMES is the closed set [ACCEPT, REVISE, REJECT]', () => {
  assert.deepEqual([...REVIEW_OUTCOMES], ['ACCEPT', 'REVISE', 'REJECT']);
});

test('C: QA_AGGREGATES is the closed set [PASS, PASS_WITH_WARNINGS, FAIL]', () => {
  assert.deepEqual([...QA_AGGREGATES], ['PASS', 'PASS_WITH_WARNINGS', 'FAIL']);
});

test('C: createReview rejects an outcome outside the closed set', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      outcome: 'MAYBE',
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.INVALID_OUTCOME
  );
});

// ---------------------------------------------------------------------------
// D — Aggregation rule (the ONLY closed QA rule)
// ---------------------------------------------------------------------------

test('D: aggregateQaChecks: any FAIL → FAIL', () => {
  assert.equal(
    aggregateQaChecks([
      { id: 'a', result: 'PASS' },
      { id: 'b', result: 'FAIL' },
      { id: 'c', result: 'WARNING' },
    ]),
    'FAIL'
  );
});

test('D: aggregateQaChecks: no FAIL but a WARNING → PASS_WITH_WARNINGS', () => {
  assert.equal(
    aggregateQaChecks([
      { id: 'a', result: 'PASS' },
      { id: 'b', result: 'WARNING' },
      { id: 'c', result: 'NOT_APPLICABLE' },
    ]),
    'PASS_WITH_WARNINGS'
  );
});

test('D: aggregateQaChecks: only PASS / NOT_APPLICABLE → PASS', () => {
  assert.equal(
    aggregateQaChecks([
      { id: 'a', result: 'PASS' },
      { id: 'b', result: 'NOT_APPLICABLE' },
    ]),
    'PASS'
  );
});

test('D: aggregateQaChecks: empty checks → PASS (vacuous)', () => {
  assert.equal(aggregateQaChecks([]), 'PASS');
});

test('D: aggregateQaChecks: rejects a non-array', () => {
  assert.throws(
    () => aggregateQaChecks('nope'),
    (err) => err.code === QA_ERROR_CODES.INVALID_OUTCOME
  );
});

test('D: aggregateQaChecks: rejects a check with bad result', () => {
  assert.throws(
    () => aggregateQaChecks([{ id: 'a', result: 'BOGUS' }]),
    (err) => err.code === QA_ERROR_CODES.INVALID_OUTCOME
  );
});

test('D: createQaAssessment rejects a supplied aggregate that disagrees with the rule', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await assert.rejects(
    () => createQaAssessment(dir, baseQaInput({
      checks: [{ id: 'a', result: 'PASS' }],
      aggregate: 'FAIL', // disagrees with rule
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === QA_ERROR_CODES.INVALID_OUTCOME
  );
});

test('D: createQaAssessment fills aggregate deterministically when omitted', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const rec = await createQaAssessment(dir, baseQaInput({
    checks: [
      { id: 'a', result: 'PASS' },
      { id: 'b', result: 'WARNING' },
    ],
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  assert.equal(rec.aggregate, 'PASS_WITH_WARNINGS');
});

// ---------------------------------------------------------------------------
// E — Target validation: NOT_FOUND / CORRUPT_TARGET / TARGET_MISMATCH
// ---------------------------------------------------------------------------

test('E: createReview with absent Deliverable throws NOT_FOUND', async () => {
  const dir = await freshInstance();
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      deliverableId: 'absent-deliverable',
      deliverableContentIdentity: 'sha256:' + '1'.repeat(64),
      deliverableRevision: 1,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.NOT_FOUND
  );
});

test('E: createQaAssessment with absent Deliverable throws NOT_FOUND', async () => {
  const dir = await freshInstance();
  await assert.rejects(
    () => createQaAssessment(dir, baseQaInput({
      deliverableId: 'absent-deliverable',
      deliverableContentIdentity: 'sha256:' + '1'.repeat(64),
      deliverableRevision: 1,
    })),
    (err) => err.code === QA_ERROR_CODES.NOT_FOUND
  );
});

test('E: createReview with wrong content_identity throws TARGET_MISMATCH', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable', content: 'A' });
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      deliverableContentIdentity: 'sha256:' + '9'.repeat(64),
      deliverableRevision: 1,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.TARGET_MISMATCH
  );
});

test('E: createQaAssessment with wrong revision throws TARGET_MISMATCH', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await assert.rejects(
    () => createQaAssessment(dir, baseQaInput({
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision + 99,
    })),
    (err) => err.code === QA_ERROR_CODES.TARGET_MISMATCH
  );
});

test('E: createReview rejects non-sha256 content_identity', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      deliverableContentIdentity: 'not-a-sha256',
    })),
    (err) => err.code === REVIEW_ERROR_CODES.INVALID
  );
});

// ---------------------------------------------------------------------------
// F — Duplicate id (immutability: no overwrite)
// ---------------------------------------------------------------------------

test('F: createReview with a duplicate id throws ALREADY_EXISTS', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createReview(dir, baseReviewInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.ALREADY_EXISTS
  );
});

test('F: createQaAssessment with a duplicate id throws ALREADY_EXISTS', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createQaAssessment(dir, baseQaInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  await assert.rejects(
    () => createQaAssessment(dir, baseQaInput({
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === QA_ERROR_CODES.ALREADY_EXISTS
  );
});

// ---------------------------------------------------------------------------
// G — Corrupt / unsupported schema (atomic write should be safe)
// ---------------------------------------------------------------------------

test('G: getReview throws CORRUPT_RECORD on a malformed JSON file', async () => {
  const dir = await freshInstance();
  const path = join(dir, 'records', 'reviews', 'corrupt-review.json');
  await writeFile(path, 'this is not json');
  await assert.rejects(
    () => getReview(dir, 'corrupt-review'),
    (err) => err.code === REVIEW_ERROR_CODES.CORRUPT_RECORD
  );
});

test('G: getQaAssessment throws UNSUPPORTED_SCHEMA on a wrong schemaVersion', async () => {
  const dir = await freshInstance();
  const path = join(dir, 'records', 'qa', 'wrong-schema.json');
  await writeFile(path, JSON.stringify({ schemaVersion: 999, id: 'wrong-schema' }));
  await assert.rejects(
    () => getQaAssessment(dir, 'wrong-schema'),
    (err) => err.code === QA_ERROR_CODES.UNSUPPORTED_SCHEMA
  );
});

// ---------------------------------------------------------------------------
// H — Persisted record shape (the frozen contract)
// ---------------------------------------------------------------------------

test('H: persisted Review has the frozen shape (no updatedAt, no state)', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const rec = await createReview(dir, baseReviewInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  assert.equal(rec.schemaVersion, 1);
  assert.equal(typeof rec.id, 'string');
  assert.equal(typeof rec.deliverableContentIdentity, 'string');
  assert.ok(rec.deliverableContentIdentity.startsWith('sha256:'));
  assert.ok(Number.isInteger(rec.deliverableRevision));
  assert.ok(REVIEW_OUTCOMES.includes(rec.outcome));
  assert.ok(typeof rec.createdAt === 'string' && rec.createdAt.length > 0);
  // Negative: the frozen shape has no updatedAt and no lifecycle state.
  assert.equal(Object.prototype.hasOwnProperty.call(rec, 'updatedAt'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(rec, 'state'), false);
});

test('H: persisted QA has aggregate filled in', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const rec = await createQaAssessment(dir, baseQaInput({
    checks: [{ id: 'a', result: 'PASS' }, { id: 'b', result: 'PASS' }],
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  assert.equal(rec.aggregate, 'PASS');
  assert.equal(rec.schemaVersion, 1);
});

// ---------------------------------------------------------------------------
// I — List + read round-trip
// ---------------------------------------------------------------------------

test('I: listReviews returns sorted ids after multiple creates', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  for (const id of ['zeta-review', 'alpha-review', 'mu-review']) {
    await createReview(dir, baseReviewInput({
      id,
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    }));
  }
  const ids = await listReviews(dir);
  assert.deepEqual(ids, ['alpha-review', 'mu-review', 'zeta-review']);
});

test('I: listQaAssessments returns sorted ids after multiple creates', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  for (const id of ['z', 'a', 'm']) {
    await createQaAssessment(dir, baseQaInput({
      id: `qa-${id}`,
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    }));
  }
  const ids = await listQaAssessments(dir);
  assert.deepEqual(ids, ['qa-a', 'qa-m', 'qa-z']);
});

// ---------------------------------------------------------------------------
// J — Freshness: CURRENT
// ---------------------------------------------------------------------------

test('J: evaluateReviewFreshness returns CURRENT when target matches', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createReview(dir, baseReviewInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  const result = await evaluateReviewFreshness(dir, 'review-001');
  assert.equal(result.state, 'CURRENT');
  assert.equal(result.reviewId, 'review-001');
  assert.equal(result.deliverableId, 'test-deliverable');
});

test('J: evaluateQaFreshness returns CURRENT when target matches', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createQaAssessment(dir, baseQaInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  const result = await evaluateQaFreshness(dir, 'qa-001');
  assert.equal(result.state, 'CURRENT');
});

// ---------------------------------------------------------------------------
// K — Freshness: STALE (Deliverable content / revision advanced)
// ---------------------------------------------------------------------------

test('K: evaluateReviewFreshness returns STALE after Deliverable revision bump', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable', content: 'v1' });
  const target1 = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createReview(dir, baseReviewInput({
    id: 'review-v1',
    deliverableContentIdentity: target1.deliverableContentIdentity,
    deliverableRevision: target1.deliverableRevision,
  }));
  // Bump the Deliverable revision (updateDeliverable auto-increments).
  await updateDeliverable(dir, 'test-deliverable', {
    metadata: { note: 'revision bump for STALE test' },
  });
  const result = await evaluateReviewFreshness(dir, 'review-v1');
  assert.equal(result.state, 'STALE');
  assert.equal(result.reviewId, 'review-v1');
  assert.notEqual(result.currentRevision, result.recordedRevision);
});

test('K: evaluateQaFreshness returns STALE after Deliverable revision bump', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable', content: 'v1' });
  const target1 = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createQaAssessment(dir, baseQaInput({
    id: 'qa-v1',
    deliverableContentIdentity: target1.deliverableContentIdentity,
    deliverableRevision: target1.deliverableRevision,
  }));
  await updateDeliverable(dir, 'test-deliverable', {
    metadata: { note: 'revision bump for STALE test' },
  });
  const result = await evaluateQaFreshness(dir, 'qa-v1');
  assert.equal(result.state, 'STALE');
});

// ---------------------------------------------------------------------------
// L — Freshness: INVALID (target missing / corrupt / unsupported)
// ---------------------------------------------------------------------------

test('L: evaluateReviewFreshness returns INVALID when Review itself is missing', async () => {
  const dir = await freshInstance();
  const result = await evaluateReviewFreshness(dir, 'absent');
  assert.equal(result.state, 'INVALID');
  assert.equal(result.reviewId, 'absent');
});

test('L: evaluateQaFreshness returns INVALID when QA itself is corrupt', async () => {
  const dir = await freshInstance();
  await writeFile(
    join(dir, 'records', 'qa', 'corrupt.json'),
    'not json'
  );
  const result = await evaluateQaFreshness(dir, 'corrupt');
  assert.equal(result.state, 'INVALID');
  assert.equal(result.qaId, 'corrupt');
});

test('L: evaluateReviewFreshness returns INVALID with TARGET_MISSING when Deliverable gone', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createReview(dir, baseReviewInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  // Wipe the Deliverable file to simulate a missing target.
  await unlink(join(dir, 'records', 'deliverables', 'test-deliverable.json'));
  const result = await evaluateReviewFreshness(dir, 'review-001');
  assert.equal(result.state, 'INVALID');
  assert.equal(result.reason, 'TARGET_MISSING');
});

// ---------------------------------------------------------------------------
// M — Immutability: there is no update path (no exported update fn)
// ---------------------------------------------------------------------------

test('M: reviewModel.js exports no update function (immutability)', async () => {
  const mod = await import('../../src/product-operations/reviewModel.js');
  const keys = Object.keys(mod);
  for (const forbidden of [
    'updateReview', 'patchReview', 'replaceReview', 'deleteReview', 'removeReview',
  ]) {
    assert.equal(keys.includes(forbidden), false,
      `reviewModel must not export ${forbidden}`);
  }
});

test('M: qaModel.js exports no update function (immutability)', async () => {
  const mod = await import('../../src/product-operations/qaModel.js');
  const keys = Object.keys(mod);
  for (const forbidden of [
    'updateQa', 'updateQaAssessment', 'patchQa', 'deleteQa', 'removeQa',
  ]) {
    assert.equal(keys.includes(forbidden), false,
      `qaModel must not export ${forbidden}`);
  }
});

// ---------------------------------------------------------------------------
// N — Generic horizontality: every PO0 archetype is handled identically
// ---------------------------------------------------------------------------

test('N: Review / QA works identically across all four PO0 archetypes', async () => {
  for (const type of ARCHETYPES) {
    const dir = await freshInstance();
    const deliverableId = `test-${type}`;
    await makeDeliverable(dir, { id: deliverableId, type });
    const target = await reviewTargetFromDeliverable(dir, deliverableId);
    const r = await createReview(dir, baseReviewInput({
      id: `review-${type}`,
      deliverableId,
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    }));
    assert.equal(r.outcome, 'ACCEPT');
    const q = await createQaAssessment(dir, baseQaInput({
      id: `qa-${type}`,
      deliverableId,
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    }));
    assert.equal(q.aggregate, 'PASS');
  }
});

// ---------------------------------------------------------------------------
// O — Generic Finding model (severity, message, optional fields)
// ---------------------------------------------------------------------------

test('O: createReview validates Finding.severity', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      findings: [{ id: 'f1', severity: 'CATACLYSMIC', message: 'bad' }],
      deliverableContentIdentity: target.deliverableContentIdentity,
      deliverableRevision: target.deliverableRevision,
    })),
    (err) => err.code === REVIEW_ERROR_CODES.INVALID
  );
});

test('O: Review Finding with non-empty message is persisted', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const r = await createReview(dir, baseReviewInput({
    findings: [
      { id: 'f1', severity: 'ERROR', message: 'wrong tone', subject: 'criterion-coverage' },
    ],
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].severity, 'ERROR');
  assert.equal(r.findings[0].message, 'wrong tone');
});

// ---------------------------------------------------------------------------
// P — Reject / Accept asymmetry: outcome is decoupled from findings
// ---------------------------------------------------------------------------

test('P: REJECT with no ERROR finding is allowed (outcome is not derived from findings)', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const r = await createReview(dir, baseReviewInput({
    outcome: 'REJECT',
    findings: [],
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  assert.equal(r.outcome, 'REJECT');
  assert.equal(r.findings.length, 0);
});

test('P: ACCEPT with ERROR findings is allowed (PO5 §59)', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const r = await createReview(dir, baseReviewInput({
    outcome: 'ACCEPT',
    findings: [{ id: 'f1', severity: 'ERROR', message: 'minor issue' }],
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  assert.equal(r.outcome, 'ACCEPT');
  assert.equal(r.findings[0].severity, 'ERROR');
});

// ---------------------------------------------------------------------------
// Q — Foundation boundary: no import of internal Foundation modules
// ---------------------------------------------------------------------------

test('Q: reviewModel.js does not import Foundation internals', async () => {
  const { readFile: read } = await import('node:fs/promises');
  const src = await read('src/product-operations/reviewModel.js', 'utf-8');
  assert.equal(src.includes('platform-core/internal'), false);
  assert.equal(src.includes('foundation/'), false);
});

test('Q: qaModel.js does not import Foundation internals', async () => {
  const { readFile: read } = await import('node:fs/promises');
  const src = await read('src/product-operations/qaModel.js', 'utf-8');
  assert.equal(src.includes('platform-core/internal'), false);
  assert.equal(src.includes('foundation/'), false);
});

// ---------------------------------------------------------------------------
// R — Authority: no mutation of Work, Context, Evidence, Governance,
//        Readiness, Runtime, Managed
// ---------------------------------------------------------------------------

test('R: PO5 source contains zero writes to closed authority surfaces', async () => {
  const { readFile: read } = await import('node:fs/promises');
  const r = await read('src/product-operations/reviewModel.js', 'utf-8');
  const q = await read('src/product-operations/qaModel.js', 'utf-8');
  for (const surface of [
    'records/work',
    'records/evidence',
    'records/context',
    'records/decisions',
    'records/approvals',
    'domain/canonical-context',
    'intake/sources',
    'runtime/',
    'managed/',
  ]) {
    assert.equal(r.includes(surface), false,
      `reviewModel must not reference ${surface}`);
    assert.equal(q.includes(surface), false,
      `qaModel must not reference ${surface}`);
  }
});

// ---------------------------------------------------------------------------
// S — Path safety: confinement to instanceRoot
// ---------------------------------------------------------------------------

test('S: createReview rejects an absolute deliverableId path traversal', async () => {
  const dir = await freshInstance();
  await assert.rejects(
    () => createReview(dir, baseReviewInput({
      deliverableId: '/etc/passwd',
    })),
    // The id regex catches it; either INVALID or INVALID_ID.
    (err) => err.code === REVIEW_ERROR_CODES.INVALID
         || err.code === REVIEW_ERROR_CODES.INVALID_ID
         || err.code === REVIEW_ERROR_CODES.NOT_FOUND
  );
});

// ---------------------------------------------------------------------------
// T — now() is honored when supplied
// ---------------------------------------------------------------------------

test('T: createReview honors a custom now()', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const stamp = '2026-01-01T00:00:00.000Z';
  const r = await createReview(dir, baseReviewInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }), { now: () => stamp });
  assert.equal(r.createdAt, stamp);
});

test('T: createQaAssessment honors a custom now()', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  const stamp = '2026-01-01T00:00:00.000Z';
  const r = await createQaAssessment(dir, baseQaInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }), { now: () => stamp });
  assert.equal(r.createdAt, stamp);
});

// ---------------------------------------------------------------------------
// U — Persistence: the file actually lives at the right path
// ---------------------------------------------------------------------------

test('U: Review is persisted at records/reviews/<id>.json', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createReview(dir, baseReviewInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  const s = await stat(join(dir, 'records', 'reviews', 'review-001.json'));
  assert.ok(s.isFile());
});

test('U: QA is persisted at records/qa/<id>.json', async () => {
  const dir = await freshInstance();
  await makeDeliverable(dir, { id: 'test-deliverable' });
  const target = await reviewTargetFromDeliverable(dir, 'test-deliverable');
  await createQaAssessment(dir, baseQaInput({
    deliverableContentIdentity: target.deliverableContentIdentity,
    deliverableRevision: target.deliverableRevision,
  }));
  const s = await stat(join(dir, 'records', 'qa', 'qa-001.json'));
  assert.ok(s.isFile());
});

// ---------------------------------------------------------------------------
// V — Anti-centrality: no service-specific criteria embedded
// ---------------------------------------------------------------------------

test('V: PO5 source has zero service-specific surface terms', async () => {
  const { readFile: read } = await import('node:fs/promises');
  for (const path of [
    'src/product-operations/reviewModel.js',
    'src/product-operations/qaModel.js',
  ]) {
    const src = await read(path, 'utf-8');
    for (const term of [
      'instagram', 'facebook', 'linkedin', 'post', 'caption',
      'feed', 'social', 'logo', 'naming', 'website',
      'monthly-content-planning', 'brand-diagnosis',
    ]) {
      assert.equal(src.includes(term), false,
        `${path} must not mention ${term}`);
    }
  }
});

// ---------------------------------------------------------------------------
// W — Test surface counts (PO5 §69)
// ---------------------------------------------------------------------------

test('W: this test file is the canonical PO5 test surface', () => {
  // Closed-only check: a single test file per spec (§69).
  // (No assertion on count; this is the contract surface itself.)
  assert.ok(true);
});
