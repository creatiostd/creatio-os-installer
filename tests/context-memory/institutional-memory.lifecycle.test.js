import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  INSTITUTIONAL_MEMORY_STATUS,
  validateInstitutionalMemoryRequest,
  validateInstitutionalMemoryView,
} from '../../platform-core/public/contracts/context-memory.contract.js';
import {
  buildApproval,
  buildCandidate,
  buildDecision,
  promoteApprovedCandidate,
  proposeCandidate,
  writeApprovalFile,
  writeCandidateFile,
  writeDecisionFile,
} from '../../src/governance/canonicalContextPromotion.js';
import {
  INSTITUTIONAL_MEMORY_ERROR_CODES,
  readInstitutionalMemory,
} from '../../src/context-memory/institutional-memory.js';

async function createClientInstance(t, slug = 'client-a') {
  const root = await mkdtemp(join(tmpdir(), `creatio-memory-${slug}-`));
  t.after(async () => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'client-identity.json'), JSON.stringify({ slug }, null, 2) + '\n');
  return root;
}

function request(slug, targets, candidateRefs = [], overrides = {}) {
  return {
    request_id: 'memory-request:test',
    client_slug: slug,
    task_ref: 'task:test',
    declared_at: '2026-09-24T18:00:00.000Z',
    provenance_ref: 'evidence:memory-request',
    semantic_targets: targets,
    candidate_refs: candidateRefs,
    budget: {
      max_targets: 8,
      max_candidates: 8,
      max_records_per_target: 4,
      max_total_records: 32,
      max_total_bytes: 64 * 1024,
      max_scan_records: 128,
      ...(overrides.budget ?? {}),
    },
  };
}

async function governedCandidate(root, target, body, version, now, { promote = true } = {}) {
  const draft = buildCandidate({
    semantic_target: target,
    body,
    version,
    author: 'human:owner',
    evidence_refs: [],
    now,
  });
  await writeCandidateFile(draft, { instanceRoot: root });
  const candidate = proposeCandidate(draft);
  await writeCandidateFile(candidate, { instanceRoot: root });
  const decision = buildDecision({
    subject: candidate.candidate_id,
    actor: 'human:owner',
    decision_type: 'approve',
    rationale: 'approved for test',
    now,
  });
  await writeDecisionFile(decision, { instanceRoot: root });
  const approval = buildApproval({
    candidate_id: candidate.candidate_id,
    content_identity: candidate.content_identity,
    actor: 'human:owner',
    scope: 'canonical-context-promotion',
    now,
  });
  await writeApprovalFile(approval, { instanceRoot: root });
  let promotion = null;
  if (promote) {
    const promoted = await promoteApprovedCandidate({
      candidate_id: candidate.candidate_id,
      approval_id: approval.approval_id,
      now,
      instanceRoot: root,
    });
    promotion = promoted.promotion;
  }
  return { candidate, decision, approval, promotion };
}

async function snapshotTree(root, relativePath = '') {
  const current = join(root, relativePath);
  const entries = await readdir(current, { withFileTypes: true });
  const snapshot = {};
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const childRelative = relativePath ? join(relativePath, entry.name) : entry.name;
    if (entry.isDirectory()) Object.assign(snapshot, await snapshotTree(root, childRelative));
    else snapshot[childRelative] = await readFile(join(root, childRelative), 'utf8');
  }
  return snapshot;
}

describe('P6-WU3 Institutional Memory lifecycle', () => {
  it('validates selective request and rejects traversal', () => {
    assert.deepEqual(validateInstitutionalMemoryRequest(request('client-a', ['brand/voice.md'])), { ok: true });
    const invalid = validateInstitutionalMemoryRequest(request('client-a', ['../other/secret.md']));
    assert.equal(invalid.ok, false);
  });

  it('joins current canonical promotion and preserves deterministic provenance', async (t) => {
    const root = await createClientInstance(t);
    const fixture = await governedCandidate(root, 'brand/voice.md', '# Voice v1\n', 'v1', '2026-09-24T12:00:00.000Z');
    const memoryRequest = request('client-a', ['brand/voice.md'], [fixture.candidate.candidate_id]);
    const first = await readInstitutionalMemory({ instanceRoot: root, request: memoryRequest });
    const second = await readInstitutionalMemory({ instanceRoot: root, request: memoryRequest });

    assert.equal(first.status, INSTITUTIONAL_MEMORY_STATUS.READY);
    assert.equal(first.targets[0].state, 'current');
    assert.equal(first.targets[0].current_promotion.promotion_id, fixture.promotion.promotion_id);
    assert.equal(first.candidates[0].lifecycle_state, 'promoted_current');
    assert.equal(first.provenance.auto_promotion, false);
    assert.deepEqual(validateInstitutionalMemoryView(first), { ok: true });
    assert.equal(first.view_id, second.view_id);
    assert.deepEqual(first, second);
    assert.equal(Object.isFrozen(first), true);
    assert.equal(Object.isFrozen(first.targets[0]), true);
  });

  it('fails closed on cross-client identity mismatch', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await assert.rejects(
      readInstitutionalMemory({ instanceRoot: root, request: request('client-b', ['brand/voice.md']) }),
      (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.CLIENT_IDENTITY_MISMATCH,
    );
  });

  it('shows superseded promotions without dumping unbounded history', async (t) => {
    const root = await createClientInstance(t);
    await governedCandidate(root, 'brand/voice.md', '# Voice v1\n', 'v1', '2026-09-24T12:00:00.000Z');
    await governedCandidate(root, 'brand/voice.md', '# Voice v2\n', 'v2', '2026-09-24T13:00:00.000Z');
    await governedCandidate(root, 'brand/voice.md', '# Voice v3\n', 'v3', '2026-09-24T14:00:00.000Z');

    const view = await readInstitutionalMemory({
      instanceRoot: root,
      request: request('client-a', ['brand/voice.md'], [], { budget: { max_records_per_target: 1 } }),
    });
    assert.equal(view.targets[0].state, 'current');
    assert.equal(view.targets[0].superseded_promotions.length, 1);
    assert.equal(view.targets[0].omitted_superseded_count, 1);
    assert.equal(view.targets[0].superseded_promotions[0].state, 'superseded');
  });

  it('detects canonical drift against latest immutable promotion record', async (t) => {
    const root = await createClientInstance(t);
    await governedCandidate(root, 'brand/voice.md', '# Voice governed\n', 'v1', '2026-09-24T12:00:00.000Z');
    await writeFile(join(root, 'domain/canonical-context/brand/voice.md'), '# Manual drift\n', 'utf8');

    const view = await readInstitutionalMemory({
      instanceRoot: root,
      request: request('client-a', ['brand/voice.md']),
    });
    assert.equal(view.status, INSTITUTIONAL_MEMORY_STATUS.ATTENTION);
    assert.equal(view.targets[0].state, 'drifted');
    assert.equal(view.targets[0].drift.reason, 'canonical_content_identity_mismatch');
  });

  it('shows pending decision/approval lifecycle without treating it as canonical', async (t) => {
    const root = await createClientInstance(t);
    const pending = await governedCandidate(
      root,
      'strategy/positioning.md',
      '# Pending strategy\n',
      'v1',
      '2026-09-24T12:00:00.000Z',
      { promote: false },
    );
    const view = await readInstitutionalMemory({
      instanceRoot: root,
      request: request('client-a', ['strategy/positioning.md'], [pending.candidate.candidate_id]),
    });
    assert.equal(view.targets[0].state, 'absent');
    assert.equal(view.targets[0].current_promotion, null);
    assert.equal(view.candidates[0].lifecycle_state, 'approved_pending_promotion');
    assert.equal(view.candidates[0].approvals.length, 1);
  });

  it('does not expose physical/provider/runtime locator fields', async (t) => {
    const root = await createClientInstance(t);
    const fixture = await governedCandidate(root, 'brand/voice.md', '# Voice\n', 'v1', '2026-09-24T12:00:00.000Z');
    const view = await readInstitutionalMemory({
      instanceRoot: root,
      request: request('client-a', ['brand/voice.md'], [fixture.candidate.candidate_id]),
    });
    const serialized = JSON.stringify(view);
    assert.equal(serialized.includes(root), false);
    for (const forbidden of ['relative_path', 'absolute_path', 'file_path', 'provider_local_id', 'runtime_id']) {
      assert.equal(Object.prototype.hasOwnProperty.call(view, forbidden), false);
      assert.equal(serialized.includes(`\"${forbidden}\"`), false);
    }
  });

  it('is read-only and ignores Runtime/Work/Deliverable artifacts as durable memory', async (t) => {
    const root = await createClientInstance(t);
    await mkdir(join(root, 'runtime'), { recursive: true });
    await mkdir(join(root, 'work'), { recursive: true });
    await mkdir(join(root, 'deliverables'), { recursive: true });
    await writeFile(join(root, 'runtime', 'agent-output.json'), '{"claim":"not memory"}\n');
    await writeFile(join(root, 'work', 'draft.md'), '# Draft\n');
    await writeFile(join(root, 'deliverables', 'output.md'), '# Output\n');
    const before = await snapshotTree(root);

    const view = await readInstitutionalMemory({
      instanceRoot: root,
      request: request('client-a', ['brand/voice.md']),
    });
    const after = await snapshotTree(root);

    assert.deepEqual(after, before);
    assert.equal(view.targets[0].current_promotion, null);
    assert.equal(view.targets[0].state, 'absent');
    assert.equal(view.provenance.auto_promotion, false);
  });

  it('fails closed when fixed governance scan exceeds explicit hard budget', async (t) => {
    const root = await createClientInstance(t);
    const fixture = await governedCandidate(
      root,
      'brand/voice.md',
      '# Voice v1\n',
      'v1',
      '2026-09-24T12:00:00.000Z',
    );
    await assert.rejects(
      readInstitutionalMemory({
        instanceRoot: root,
        request: request(
          'client-a',
          ['brand/voice.md'],
          [fixture.candidate.candidate_id],
          { budget: { max_scan_records: 1 } },
        ),
      }),
      (error) => error.code === INSTITUTIONAL_MEMORY_ERROR_CODES.SCAN_BUDGET_EXCEEDED,
    );
  });
});
