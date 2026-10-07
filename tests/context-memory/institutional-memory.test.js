import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import {
  GOVERNANCE_PATHS,
  buildApproval,
  buildCandidate,
  proposeCandidate,
  writeApprovalFile,
  writeCandidateFile,
} from '../../src/governance/canonicalContextPromotion.js';
import {
  INSTITUTIONAL_MEMORY_ERROR_CODES,
  acceptInstitutionalMemory,
  projectInstitutionalMemory,
  retireInstitutionalMemory,
  reviewInstitutionalMemory,
} from '../../src/context-memory/institutional-memory.js';

const T1 = '2026-09-26T12:00:00.000Z';
const T2 = '2026-09-26T12:01:00.000Z';
const T3 = '2026-09-26T12:02:00.000Z';
const T4 = '2026-09-26T12:03:00.000Z';

async function freshInstance(name = 'Phase Six Institutional Memory Client') {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p6-memory-'));
  const identity = buildClientIdentity({ client: { name } });
  await writeClientIdentity(instanceRoot, identity);
  return { instanceRoot, clientSlug: identity.slug };
}

async function proposedCandidate(instanceRoot, {
  target = 'brand/memory.md',
  body = 'Institutional memory body',
  version = 'v1',
  author = 'agent:memory-writer',
  now = T1,
} = {}) {
  const candidate = proposeCandidate(buildCandidate({
    semantic_target: target,
    body,
    version,
    author,
    evidence_refs: [],
    now,
  }));
  await writeCandidateFile(candidate, { instanceRoot });
  return candidate;
}

async function reviewedAndApproved(instanceRoot, clientSlug, candidate, {
  reviewer = 'human:memory-reviewer',
  approver = 'human:memory-approver',
  reviewNow = T2,
  approvalNow = T2,
} = {}) {
  const reviewed = await reviewInstitutionalMemory({
    client_slug: clientSlug,
    candidate_id: candidate.candidate_id,
    actor: reviewer,
    decision_type: 'approve',
    rationale: 'reviewed for institutional memory',
    now: reviewNow,
    instanceRoot,
  });
  const approval = buildApproval({
    candidate_id: candidate.candidate_id,
    content_identity: candidate.content_identity,
    actor: approver,
    scope: 'canonical-context-promotion',
    now: approvalNow,
  });
  await writeApprovalFile(approval, { instanceRoot });
  return { decision: reviewed.decision, approval };
}

async function acceptCandidate(instanceRoot, clientSlug, candidate, times = {}) {
  const { decision, approval } = await reviewedAndApproved(
    instanceRoot,
    clientSlug,
    candidate,
    times,
  );
  return acceptInstitutionalMemory({
    client_slug: clientSlug,
    candidate_id: candidate.candidate_id,
    decision_id: decision.decision_id,
    approval_id: approval.approval_id,
    now: times.acceptNow ?? T3,
    instanceRoot,
  });
}

test('P6 Institutional Memory keeps agent output as candidate and denies self-promotion', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const candidate = await proposedCandidate(instanceRoot);
    const initial = await projectInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: candidate.candidate_id,
      instanceRoot,
    });
    assert.equal(initial.state, 'candidate');
    assert.equal(initial.retrievable, false);
    assert.equal(initial.constraints.does_not_auto_promote_agent_output, true);

    await assert.rejects(
      () => reviewInstitutionalMemory({
        client_slug: clientSlug,
        candidate_id: candidate.candidate_id,
        actor: candidate.author,
        decision_type: 'approve',
        rationale: 'self approval attempt',
        now: T2,
        instanceRoot,
      }),
      (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.SELF_APPROVAL_DENIED,
    );

    const reviewed = await reviewInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: candidate.candidate_id,
      actor: 'human:memory-reviewer',
      decision_type: 'approve',
      rationale: 'human review',
      now: T2,
      instanceRoot,
    });
    assert.equal(reviewed.state, 'reviewed');

    const selfApproval = buildApproval({
      candidate_id: candidate.candidate_id,
      content_identity: candidate.content_identity,
      actor: candidate.author,
      scope: 'canonical-context-promotion',
      now: T2,
    });
    await writeApprovalFile(selfApproval, { instanceRoot });

    await assert.rejects(
      () => acceptInstitutionalMemory({
        client_slug: clientSlug,
        candidate_id: candidate.candidate_id,
        decision_id: reviewed.decision.decision_id,
        approval_id: selfApproval.approval_id,
        now: T3,
        instanceRoot,
      }),
      (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.SELF_APPROVAL_DENIED,
    );
    const after = await projectInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: candidate.candidate_id,
      instanceRoot,
    });
    assert.equal(after.state, 'reviewed');
    assert.equal(after.promotion, null);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Institutional Memory rejects a wrong client before reading lifecycle state', async () => {
  const { instanceRoot } = await freshInstance();
  try {
    const candidate = await proposedCandidate(instanceRoot);
    const wrongClientOperations = [
      () => projectInstitutionalMemory({
        client_slug: 'another-client',
        candidate_id: candidate.candidate_id,
        instanceRoot,
      }),
      () => reviewInstitutionalMemory({
        client_slug: 'another-client',
        candidate_id: candidate.candidate_id,
        actor: 'human:reviewer',
        decision_type: 'approve',
        now: T2,
        instanceRoot,
      }),
      () => acceptInstitutionalMemory({
        client_slug: 'another-client',
        candidate_id: candidate.candidate_id,
        decision_id: 'decision:any',
        approval_id: 'approval:any',
        now: T3,
        instanceRoot,
      }),
      () => retireInstitutionalMemory({
        client_slug: 'another-client',
        candidate_id: candidate.candidate_id,
        actor: 'human:memory-owner',
        now: T4,
        instanceRoot,
      }),
    ];
    for (const operation of wrongClientOperations) {
      await assert.rejects(
        operation,
        (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.WRONG_CLIENT,
      );
    }
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Institutional Memory makes duplicate acceptance idempotent even with a later retry time', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const candidate = await proposedCandidate(instanceRoot, { author: 'agent:writer' });
    const { decision, approval } = await reviewedAndApproved(instanceRoot, clientSlug, candidate);
    const first = await acceptInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: candidate.candidate_id,
      decision_id: decision.decision_id,
      approval_id: approval.approval_id,
      now: T3,
      instanceRoot,
    });
    const second = await acceptInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: candidate.candidate_id,
      decision_id: decision.decision_id,
      approval_id: approval.approval_id,
      now: T4,
      instanceRoot,
    });

    assert.equal(first.state, 'accepted');
    assert.equal(first.created, true);
    assert.equal(second.state, 'accepted');
    assert.equal(second.created, false);
    assert.equal(second.idempotent, true);
    assert.equal(second.promotion.promotion_id, first.promotion.promotion_id);

    const historyDir = join(instanceRoot, GOVERNANCE_PATHS.HISTORY_DIR);
    const historyFiles = (await readdir(historyDir)).filter((name) => name.endsWith('.json'));
    assert.equal(historyFiles.length, 1);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Institutional Memory projects an older accepted memory as superseded without erasing history', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const firstCandidate = await proposedCandidate(instanceRoot, {
      body: 'Memory version one',
      version: 'v1',
      author: 'agent:writer-a',
      now: T1,
    });
    const firstAccepted = await acceptCandidate(instanceRoot, clientSlug, firstCandidate, {
      reviewNow: T1,
      approvalNow: T1,
      acceptNow: T2,
    });

    const secondCandidate = await proposedCandidate(instanceRoot, {
      body: 'Memory version two',
      version: 'v2',
      author: 'agent:writer-b',
      now: T2,
    });
    const secondAccepted = await acceptCandidate(instanceRoot, clientSlug, secondCandidate, {
      reviewNow: T2,
      approvalNow: T2,
      acceptNow: T3,
    });

    const oldMemory = await projectInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: firstCandidate.candidate_id,
      instanceRoot,
    });
    assert.equal(oldMemory.state, 'superseded');
    assert.equal(oldMemory.retrievable, false);
    assert.equal(oldMemory.promotion.promotion_id, firstAccepted.promotion.promotion_id);
    assert.equal(oldMemory.superseded_by.promotion_id, secondAccepted.promotion.promotion_id);
    assert.equal(
      secondAccepted.promotion.prior_content_identity,
      firstAccepted.promotion.content_identity,
    );
    assert.ok(oldMemory.history.some((event) => event.state === 'accepted'));
    assert.ok(oldMemory.history.some((event) => event.state === 'superseded'));
    await assert.rejects(
      () => acceptInstitutionalMemory({
        client_slug: clientSlug,
        candidate_id: firstCandidate.candidate_id,
        decision_id: 'decision:already-superseded',
        approval_id: 'approval:already-superseded',
        now: T4,
        instanceRoot,
      }),
      (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.LIFECYCLE_INVALID,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Institutional Memory retires by append-only decision and preserves accepted canonical history', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const candidate = await proposedCandidate(instanceRoot, {
      body: 'Memory that will be retired',
      author: 'agent:writer',
    });
    const accepted = await acceptCandidate(instanceRoot, clientSlug, candidate);
    const canonicalPath = join(
      instanceRoot,
      GOVERNANCE_PATHS.CANONICAL_CONTEXT_DIR,
      candidate.semantic_target,
    );
    const canonicalBefore = await readFile(canonicalPath, 'utf8');

    const retired = await retireInstitutionalMemory({
      client_slug: clientSlug,
      candidate_id: candidate.candidate_id,
      actor: 'human:memory-owner',
      rationale: 'institutional knowledge is no longer active',
      now: T4,
      instanceRoot,
    });

    assert.equal(retired.state, 'retired');
    assert.equal(retired.retrievable, false);
    assert.equal(retired.promotion.promotion_id, accepted.promotion.promotion_id);
    assert.equal(retired.provenance.promotion_id, accepted.promotion.promotion_id);
    assert.ok(retired.provenance.retirement_decision_id);
    assert.equal(await readFile(canonicalPath, 'utf8'), canonicalBefore);
    assert.ok(retired.history.some((event) => event.state === 'accepted'));
    assert.ok(retired.history.some((event) => event.state === 'retired'));
    await assert.rejects(
      () => acceptInstitutionalMemory({
        client_slug: clientSlug,
        candidate_id: candidate.candidate_id,
        decision_id: 'decision:already-retired',
        approval_id: 'approval:already-retired',
        now: T4,
        instanceRoot,
      }),
      (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.LIFECYCLE_INVALID,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
