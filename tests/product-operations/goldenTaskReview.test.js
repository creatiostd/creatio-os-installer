import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createGoldenTaskReviewRequest,
  getGoldenTaskReview,
  GOLDEN_TASK_REVIEW_ERROR_CODES,
  recordGoldenTaskReviewDecision,
} from '../../src/product-operations/goldenTaskReview.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

function decisionFor(request, verdict = 'APPROVE', overrides = {}) {
  const defaultCriterionVerdict = verdict === 'APPROVE' ? 'PASS' : verdict;
  return {
    reviewerRef: 'human-reviewer-001',
    verdict,
    criteria: request.criteriaSnapshot.map((id) => ({ id, verdict: defaultCriterionVerdict, rationale: `${id} was inspected explicitly.` })),
    rationale: `Golden Task review concluded with ${verdict}.`,
    decidedAt: '2026-09-22T14:00:00.000Z',
    ...overrides,
  };
}

test('review request binds the exact task fingerprint and complete criteria snapshot', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-golden-review-'));
  try {
    const request = await createGoldenTaskReviewRequest({
      instanceRoot,
      intelligenceRoot,
      taskId: 'gt-brand-strategy-001',
      reviewId: 'review-brand-strategy-001',
      now: () => '2026-09-22T13:00:00.000Z',
    });
    assert.equal(request.status, 'PENDING');
    assert.match(request.taskFingerprint, /^sha256:[a-f0-9]{64}$/);
    assert.equal(request.criteriaSnapshot.length, 8);
    assert.equal(request.packageRef, 'evaluation/human-review/gt-brand-strategy-001.review.md');
    assert.deepEqual(await getGoldenTaskReview(instanceRoot, request.reviewId), request);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('incomplete or internally inconsistent human decision fails closed', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-golden-review-'));
  try {
    const request = await createGoldenTaskReviewRequest({ instanceRoot, intelligenceRoot, taskId: 'gt-brand-strategy-001', reviewId: 'review-invalid-001' });
    const missing = decisionFor(request);
    missing.criteria.pop();
    await assert.rejects(
      recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot, reviewId: request.reviewId, decision: missing }),
      (error) => error.code === GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID && error.detail.some((item) => item.startsWith('missing criterion:')),
    );
    const inconsistent = decisionFor(request, 'APPROVE');
    inconsistent.criteria[0].verdict = 'REVISE';
    await assert.rejects(
      recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot, reviewId: request.reviewId, decision: inconsistent }),
      (error) => error.code === GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID && error.detail.includes('APPROVE requires every criterion to PASS'),
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('REVISE records an append-only decision without creating a promotion candidate', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-golden-review-'));
  try {
    const request = await createGoldenTaskReviewRequest({ instanceRoot, intelligenceRoot, taskId: 'gt-recurring-content-001', reviewId: 'review-content-revise-001' });
    const record = await recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot, reviewId: request.reviewId, decision: decisionFor(request, 'REVISE') });
    assert.equal(record.verdict, 'REVISE');
    assert.equal(record.promotionCandidate, false);
    assert.equal(record.automaticPromotionPerformed, false);
    assert.equal((await getGoldenTaskReview(instanceRoot, request.reviewId)).status, 'REVISION_REQUIRED');
    await assert.rejects(
      recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot, reviewId: request.reviewId, decision: decisionFor(request, 'REVISE') }),
      (error) => error.code === GOLDEN_TASK_REVIEW_ERROR_CODES.INVALID_STATE,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('APPROVE creates only a promotion candidate and does not mutate Studio sources', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-golden-review-'));
  const registryPath = join(intelligenceRoot, 'registry', 'agency-golden-task-registry.yaml');
  const before = await readFile(registryPath, 'utf8');
  try {
    const request = await createGoldenTaskReviewRequest({ instanceRoot, intelligenceRoot, taskId: 'gt-brand-strategy-001', reviewId: 'review-brand-approve-001' });
    const record = await recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot, reviewId: request.reviewId, decision: decisionFor(request) });
    assert.equal(record.promotionCandidate, true);
    assert.equal(record.automaticPromotionPerformed, false);
    assert.equal((await getGoldenTaskReview(instanceRoot, request.reviewId)).status, 'APPROVED');
    assert.equal(await readFile(registryPath, 'utf8'), before);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('task edit after request invalidates the pending review by fingerprint', async () => {
  const sandbox = await mkdtemp(join(tmpdir(), 'creatio-golden-review-stale-'));
  const instanceRoot = join(sandbox, 'instance');
  const copiedIntelligence = join(sandbox, 'studio-intelligence');
  try {
    await cp(intelligenceRoot, copiedIntelligence, { recursive: true });
    const request = await createGoldenTaskReviewRequest({ instanceRoot, intelligenceRoot: copiedIntelligence, taskId: 'gt-brand-strategy-001', reviewId: 'review-stale-001' });
    const taskPath = join(copiedIntelligence, 'evaluation', 'golden-tasks', 'brand-strategy', 'gt-brand-strategy-001.yaml');
    await writeFile(taskPath, `${await readFile(taskPath, 'utf8')}\n# material edit after request\n`, 'utf8');
    await assert.rejects(
      recordGoldenTaskReviewDecision({ instanceRoot, intelligenceRoot: copiedIntelligence, reviewId: request.reviewId, decision: decisionFor(request) }),
      (error) => error.code === GOLDEN_TASK_REVIEW_ERROR_CODES.STALE_TASK,
    );
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});

test('adaptive-loop Golden Task uses the same fingerprint-bound review authority', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-golden-review-'));
  try {
    const request = await createGoldenTaskReviewRequest({
      instanceRoot,
      intelligenceRoot,
      taskId: 'gt-competitive-intelligence-001',
      reviewId: 'review-adaptive-competitive-001',
      now: () => '2026-09-23T15:00:00.000Z',
    });
    assert.equal(request.subjectType, 'adaptive-loop');
    assert.equal(request.serviceId, null);
    assert.equal(request.loopId, 'competitive-intelligence-loop-v1');
    assert.equal(request.status, 'PENDING');
    assert.match(request.taskFingerprint, /^sha256:[a-f0-9]{64}$/);
    assert.equal(request.criteriaSnapshot.length, 8);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
