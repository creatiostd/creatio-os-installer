// P5-WU3 — canonical authorization decomposition acceptance tests

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  AUTHORIZATION_DENIAL_CODES,
  createCanonicalAuthorizationProvider,
  evaluateExecutionAuthorization,
  isCanonicalAuthorizationResult,
} from '../../src/execution-control/authorization/authorization-evaluator.js';
import { createWork } from '../../src/product-operations/workModel.js';
import {
  createDeliverable,
  updateDeliverable,
} from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';

async function freshInstance() {
  const root = await mkdtemp(join(tmpdir(), 'creatio-p5wu3-auth-'));
  await mkdir(join(root, 'records', 'reviews'), { recursive: true });
  return root;
}

async function seedReviewedDeliverable(root, {
  workId = 'auth-work-001',
  deliverableId = 'auth-deliverable-001',
  reviewId = 'auth-review-001',
  outcome = 'ACCEPT',
  evaluator = { kind: 'human', ref: 'workspace-owner' },
} = {}) {
  const work = await createWork(root, { workId, title: `Work ${workId}` });
  const deliverable = await createDeliverable(root, {
    id: deliverableId,
    type: 'creative',
    state: 'draft',
    created_at: '2026-09-24T12:00:00.000Z',
    payload_ref: `inline://${deliverableId}`,
    workId,
    content: `content:${deliverableId}`,
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(root, {
    id: reviewId,
    deliverableId,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome,
    criteria: [{ id: 'authorization-readiness' }],
    findings: [],
    evaluator,
  });
  return { work, deliverable, review };
}

function operation(deliverableId, overrides = {}) {
  return {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId,
    reviewRequired: true,
    humanRequired: true,
    ...overrides,
  };
}

function readiness(workId, status = 'READY') {
  return Object.freeze({ schemaVersion: 1, workId, status });
}

function trustedHumanVerifier(expectedRef = 'human-gate:workspace-owner') {
  return async ({ provenanceRef }) => ({
    verified: provenanceRef === expectedRef,
    provenanceRef,
  });
}

function authArgs(root, seeded, overrides = {}) {
  return {
    instanceRoot: root,
    workId: seeded.work.workId,
    protectedOperationRef: operation(seeded.deliverable.id),
    readinessProjection: readiness(seeded.work.workId),
    readinessRef: `readiness:${seeded.work.workId}`,
    reviewRef: seeded.review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: trustedHumanVerifier(),
    ...overrides,
  };
}

test('P5-WU3 happy path: ACCEPT + CURRENT + matching Deliverable/Work + trusted human provenance allows', async () => {
  const root = await freshInstance();
  try {
    const seeded = await seedReviewedDeliverable(root);
    const result = await evaluateExecutionAuthorization(authArgs(root, seeded));

    assert.equal(result.allowed, true);
    assert.equal(result.decision, 'APPROVED');
    assert.equal(result.workId, seeded.work.workId);
    assert.equal(result.workRevision, seeded.work.revision);
    assert.equal(result.evidenceRef, seeded.review.id);
    assert.equal(result.reviewTarget.deliverableId, seeded.deliverable.id);
    assert.equal(result.deciderKind, 'human');
    assert.equal(isCanonicalAuthorizationResult(result), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P5-WU3 REVISE and REJECT canonical Reviews deny authorization', async () => {
  for (const outcome of ['REVISE', 'REJECT']) {
    const root = await freshInstance();
    try {
      const seeded = await seedReviewedDeliverable(root, {
        workId: `work-${outcome.toLowerCase()}`,
        deliverableId: `deliverable-${outcome.toLowerCase()}`,
        reviewId: `review-${outcome.toLowerCase()}`,
        outcome,
      });
      const result = await evaluateExecutionAuthorization(authArgs(root, seeded));
      assert.equal(result.allowed, false);
      assert.equal(result.denialCode, AUTHORIZATION_DENIAL_CODES.REVIEW_NOT_ACCEPTED);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test('P5-WU3 STALE Review denies; missing/corrupt Review refs fail closed', async () => {
  const root = await freshInstance();
  try {
    const seeded = await seedReviewedDeliverable(root);
    await updateDeliverable(root, seeded.deliverable.id, { metadata: { revisionBump: true } });

    const stale = await evaluateExecutionAuthorization(authArgs(root, seeded));
    assert.equal(stale.allowed, false);
    assert.equal(stale.denialCode, AUTHORIZATION_DENIAL_CODES.REVIEW_STALE);

    const missing = await evaluateExecutionAuthorization(authArgs(root, seeded, { reviewRef: 'missing-review' }));
    assert.equal(missing.allowed, false);
    assert.equal(missing.denialCode, AUTHORIZATION_DENIAL_CODES.REVIEW_INVALID);

    await writeFile(join(root, 'records', 'reviews', 'corrupt-review.json'), '{bad-json');
    const corrupt = await evaluateExecutionAuthorization(authArgs(root, seeded, { reviewRef: 'corrupt-review' }));
    assert.equal(corrupt.allowed, false);
    assert.equal(corrupt.denialCode, AUTHORIZATION_DENIAL_CODES.REVIEW_INVALID);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P5-WU3 protected operation must target the reviewed Deliverable and its immutable Work binding', async () => {
  const root = await freshInstance();
  try {
    const seeded = await seedReviewedDeliverable(root);
    const targetMismatch = await evaluateExecutionAuthorization(authArgs(root, seeded, {
      protectedOperationRef: operation('different-deliverable'),
    }));
    assert.equal(targetMismatch.allowed, false);
    assert.equal(targetMismatch.denialCode, AUTHORIZATION_DENIAL_CODES.OPERATION_TARGET_MISMATCH);

    const otherWork = await createWork(root, { workId: 'other-work-001', title: 'Other Work' });
    const wrongWork = await evaluateExecutionAuthorization(authArgs(root, seeded, {
      workId: otherWork.workId,
      readinessProjection: readiness(otherWork.workId),
    }));
    assert.equal(wrongWork.allowed, false);
    assert.equal(wrongWork.denialCode, AUTHORIZATION_DENIAL_CODES.WORK_BINDING_MISMATCH);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P5-WU3 human semantic label is necessary but never sufficient without trusted provenance', async () => {
  const root = await freshInstance();
  try {
    const nonHuman = await seedReviewedDeliverable(root, {
      workId: 'agent-work-001',
      deliverableId: 'agent-deliverable-001',
      reviewId: 'agent-review-001',
      evaluator: { kind: 'agent', ref: 'creative-agent' },
    });
    const semanticFailure = await evaluateExecutionAuthorization(authArgs(root, nonHuman));
    assert.equal(semanticFailure.allowed, false);
    assert.equal(semanticFailure.denialCode, AUTHORIZATION_DENIAL_CODES.HUMAN_EVALUATOR_REQUIRED);

    const human = await seedReviewedDeliverable(root, {
      workId: 'human-work-001',
      deliverableId: 'human-deliverable-001',
      reviewId: 'human-review-001',
    });
    const missingProvenance = await evaluateExecutionAuthorization(authArgs(root, human, {
      humanGateProvenanceRef: undefined,
      trustedHumanGateVerifier: undefined,
    }));
    assert.equal(missingProvenance.allowed, false);
    assert.equal(missingProvenance.denialCode, AUTHORIZATION_DENIAL_CODES.HUMAN_PROVENANCE_REQUIRED);

    const unverified = await evaluateExecutionAuthorization(authArgs(root, human, {
      trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: false, provenanceRef }),
    }));
    assert.equal(unverified.allowed, false);
    assert.equal(unverified.denialCode, AUTHORIZATION_DENIAL_CODES.HUMAN_PROVENANCE_UNVERIFIED);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P5-WU3 arbitrary inline Review-shaped authority is rejected', async () => {
  const root = await freshInstance();
  try {
    const seeded = await seedReviewedDeliverable(root);
    const result = await evaluateExecutionAuthorization(authArgs(root, seeded, {
      reviewRef: {
        id: seeded.review.id,
        outcome: 'ACCEPT',
        evaluator: { kind: 'human' },
      },
    }));
    assert.equal(result.allowed, false);
    assert.equal(result.denialCode, AUTHORIZATION_DENIAL_CODES.REVIEW_REQUIRED);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P5-WU3 Governance evidence is conditional and scoped, never universalized', async () => {
  const root = await freshInstance();
  try {
    const seeded = await seedReviewedDeliverable(root);
    const unscoped = await evaluateExecutionAuthorization(authArgs(root, seeded, {
      governanceRef: 'w10-context-approval-001',
    }));
    assert.equal(unscoped.allowed, false);
    assert.equal(unscoped.denialCode, AUTHORIZATION_DENIAL_CODES.GOVERNANCE_SCOPE_MISMATCH);

    const scopedOperation = operation(seeded.deliverable.id, {
      governanceAuthority: 'canonical-context-promotion',
    });
    const missingVerifier = await evaluateExecutionAuthorization(authArgs(root, seeded, {
      protectedOperationRef: scopedOperation,
      governanceRef: 'w10-context-approval-001',
    }));
    assert.equal(missingVerifier.allowed, false);
    assert.equal(missingVerifier.denialCode, AUTHORIZATION_DENIAL_CODES.GOVERNANCE_EVIDENCE_REQUIRED);

    const verified = await evaluateExecutionAuthorization(authArgs(root, seeded, {
      protectedOperationRef: scopedOperation,
      governanceRef: 'w10-context-approval-001',
      trustedGovernanceVerifier: async ({ governanceRef, authority }) => ({
        verified: true,
        governanceRef,
        authority,
      }),
    }));
    assert.equal(verified.allowed, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('P5-WU3 evaluator is non-persistent and provider emits the same canonical projection family', async () => {
  const root = await freshInstance();
  try {
    const seeded = await seedReviewedDeliverable(root);
    const paths = [
      join(root, 'domain', 'works', `${seeded.work.workId}.json`),
      join(root, 'records', 'deliverables', `${seeded.deliverable.id}.json`),
      join(root, 'records', 'reviews', `${seeded.review.id}.json`),
    ];
    const before = await Promise.all(paths.map((path) => readFile(path, 'utf8')));
    const beforeRecords = await readdir(join(root, 'records'));

    const provider = createCanonicalAuthorizationProvider({
      instanceRoot: root,
      protectedOperationRef: operation(seeded.deliverable.id),
      readinessRef: `readiness:${seeded.work.workId}`,
      reviewRef: seeded.review.id,
      humanGateProvenanceRef: 'human-gate:workspace-owner',
      trustedHumanGateVerifier: trustedHumanVerifier(),
    });
    const result = await provider({
      work: seeded.work,
      readiness: readiness(seeded.work.workId),
    });
    assert.equal(result.allowed, true);
    assert.equal(isCanonicalAuthorizationResult(result), true);

    const after = await Promise.all(paths.map((path) => readFile(path, 'utf8')));
    const afterRecords = await readdir(join(root, 'records'));
    assert.deepEqual(after, before);
    assert.deepEqual(afterRecords.sort(), beforeRecords.sort());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
