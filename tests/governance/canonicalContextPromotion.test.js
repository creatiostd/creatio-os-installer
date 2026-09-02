// W10 — tests/governance/canonicalContextPromotion.test.js
// ============================================================================
// E2E flow tests for the canonical-context promotion orchestrator.
// Covers the FULL W10 governance flow:
//   - candidate build, write, propose
//   - decision record
//   - approval record (binds to content_identity)
//   - promote (writes canonical + history; archives prior)
//   - stale-approval protection
//   - evidence ref resolution
//   - idempotency on retry (same content, same time)
//   - boundary cases (draft cannot be promoted; missing approval; etc.)
//
// Uses real tmpdir filesystem I/O. No mocks.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildCandidate,
  buildDecision,
  buildApproval,
  proposeCandidate,
  writeCandidateFile,
  writeDecisionFile,
  writeApprovalFile,
  readCandidateFile,
  readApprovalFile,
  readCanonicalFile,
  promoteApprovedCandidate,
  resolveEvidenceRefs,
  GOVERNANCE_PATHS,
  GOVERNANCE_ERROR_CODES,
  isValidSemanticTarget,
  isCanonicalContextTarget,
} from '../../src/governance/canonicalContextPromotion.js';

import { contentAddress } from '../../platform-core/public/types/identity.js';

async function makeInstance() {
  const root = await mkdtemp(join(tmpdir(), 'creatio-os-w10-'));
  for (const dir of [
    GOVERNANCE_PATHS.CANDIDATES_DIR,
    GOVERNANCE_PATHS.DECISIONS_DIR,
    GOVERNANCE_PATHS.APPROVALS_DIR,
    GOVERNANCE_PATHS.HISTORY_DIR,
    GOVERNANCE_PATHS.CANONICAL_CONTEXT_DIR,
    'records/evidence/source',
    'records/evidence/observations',
    'records/evidence/interpretations',
    'records/annotations',
  ]) {
    await import('node:fs/promises').then((m) =>
      m.mkdir(join(root, dir), { recursive: true })
    );
  }
  return root;
}

async function writeSourceRecord(root, id) {
  const record = {
    source_record_id: id,
    adapter_id: 'local-fs',
    source_ref: 'local-fs:///test/' + id + '.txt',
    source_type: 'reference-material',
    declared_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const file = join(root, 'records/evidence/source', id + '.json');
  await writeFile(file, JSON.stringify(record, null, 2));
  return record;
}

async function writeAnnotation(root, id) {
  const record = {
    annotation_id: id,
    target_kind: 'observation',
    target_id: 'obs-1',
    author: 'human:alice',
    payload: { note: 'looks good' },
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const file = join(root, 'records/annotations', id + '.json');
  await writeFile(file, JSON.stringify(record, null, 2));
  return record;
}

const NOW = '2026-01-01T00:00:00Z';
const NOW2 = '2026-01-02T00:00:00Z';

// ---------------------------------------------------------------------------
// [A] buildCandidate: pure factory, content-derived identity
// ---------------------------------------------------------------------------

test('[A] buildCandidate produces a valid draft candidate with content-derived id', () => {
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# brand context',
    version: 'v1',
    author: 'human:alice',
    evidence_refs: [],
    now: NOW,
  });
  assert.equal(c.state, 'draft');
  assert.equal(c.author, 'human:alice');
  assert.equal(c.content_identity, contentAddress('# brand context'));
  assert.ok(c.candidate_id.startsWith('cand-'));
});

test('[A] buildCandidate rejects an invalid semantic_target', () => {
  assert.throws(
    () =>
      buildCandidate({
        semantic_target: '../escape.md',
        body: 'x',
        version: 'v1',
        author: 'a',
        now: NOW,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID
  );
});

test('[A] buildCandidate rejects an absolute semantic_target', () => {
  assert.throws(
    () =>
      buildCandidate({
        semantic_target: '/abs/path.md',
        body: 'x',
        version: 'v1',
        author: 'a',
        now: NOW,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID
  );
});

test('[A] buildCandidate rejects an empty body or non-string body', () => {
  assert.throws(
    () =>
      buildCandidate({
        semantic_target: 'brand/context.md',
        body: null,
        version: 'v1',
        author: 'a',
        now: NOW,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID
  );
});

test('[A] buildCandidate is content-derived: same body -> same id, different body -> different id', () => {
  const a = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# a',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  const b = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# a',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# b',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  assert.equal(a.candidate_id, b.candidate_id);
  assert.notEqual(a.candidate_id, c.candidate_id);
});

// ---------------------------------------------------------------------------
// [B] proposeCandidate: state transition draft -> proposed
// ---------------------------------------------------------------------------

test('[B] proposeCandidate transitions a draft to proposed', () => {
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  const p = proposeCandidate(c);
  assert.equal(p.state, 'proposed');
  assert.equal(p.candidate_id, c.candidate_id, 'id MUST be preserved across the transition');
});

test('[B] proposeCandidate refuses a non-draft candidate', () => {
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  const proposed = proposeCandidate(c);
  assert.throws(
    () => proposeCandidate(proposed),
    (err) => err.code === GOVERNANCE_ERROR_CODES.CANDIDATE_NOT_PROPOSED
  );
});

// ---------------------------------------------------------------------------
// [C] buildDecision: subject is opaque (Core does not know what it is)
// ---------------------------------------------------------------------------

test('[C] buildDecision produces a well-formed decision with content-derived id', () => {
  const d = buildDecision({
    subject: 'cand-' + '0'.repeat(64),
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: 'looks good',
    now: NOW,
  });
  assert.ok(d.decision_id.startsWith('dec-'));
  assert.equal(d.subject, 'cand-' + '0'.repeat(64));
  assert.equal(d.actor, 'human:alice');
  assert.equal(d.decision_type, 'approve');
  assert.equal(d.rationale, 'looks good');
});

test('[C] buildDecision accepts a null rationale', () => {
  const d = buildDecision({
    subject: 'cand-' + '0'.repeat(64),
    actor: 'a',
    decision_type: 'reject',
    rationale: null,
    now: NOW,
  });
  assert.equal(d.rationale, null);
});

// ---------------------------------------------------------------------------
// [D] buildApproval: Binds candidate_id + content_identity
// ---------------------------------------------------------------------------

test('[D] buildApproval produces a well-formed approval bound to candidate_id + content_identity', () => {
  const a = buildApproval({
    candidate_id: 'cand-' + '0'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    actor: 'human:alice',
    scope: 'canonical-context-promotion',
    now: NOW,
  });
  assert.ok(a.approval_id.startsWith('appr-'));
  assert.equal(a.candidate_id, 'cand-' + '0'.repeat(64));
  assert.equal(a.content_identity, 'sha256:' + 'a'.repeat(64));
});

test('[D] buildApproval throws on non-sha256 content_identity (stale-approval protection requires strict shape)', () => {
  // buildApproval must enforce the sha256:<64hex> shape at the
  // factory level so that a stale approval cannot be smuggled in
  // by passing a different content format.
  assert.throws(
    () =>
      buildApproval({
        candidate_id: 'cand-' + '0'.repeat(64),
        content_identity: 'not-a-sha',
        actor: 'a',
        now: NOW,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.APPROVAL_INVALID
  );
});

// ---------------------------------------------------------------------------
// [E] Promotion HAPPY PATH: build -> write -> propose -> approve -> promote
// ---------------------------------------------------------------------------

test('[E] Happy path: build candidate, write, propose, approve, promote — produces canonical body and history record', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# brand context v1',
    version: 'v1',
    author: 'human:alice',
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  const proposed = proposeCandidate(c);
  // Update the candidate file to reflect the proposed state. The
  // orchestrator writes a new file with the proposed state; in W10
  // this is a state transition that produces a new file at the
  // SAME id. We rewrite the file with the proposed state.
  await writeCandidateFile(proposed, { instanceRoot: root });

  // Approval binds to (candidate_id, content_identity).
  const appr = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'human:bob',
    scope: 'canonical-context-promotion',
    now: NOW,
  });
  await writeApprovalFile(appr, { instanceRoot: root });

  // Promote.
  const res = await promoteApprovedCandidate({
    candidate_id: c.candidate_id,
    approval_id: appr.approval_id,
    now: NOW,
    instanceRoot: root,
  });
  assert.equal(res.ok, true);
  assert.equal(res.created, true);
  assert.equal(res.idempotent, false);
  assert.equal(res.prior_content_identity, null, 'first version has no prior');

  // Canonical file written.
  const canon = await readFile(join(root, 'domain/canonical-context/brand/context.md'), 'utf-8');
  assert.equal(canon, '# brand context v1');

  // History file written.
  const histDir = join(root, 'records/context/history');
  const histStat = await stat(histDir);
  assert.ok(histStat.isDirectory());
  const histFile = join(histDir, res.promotion.promotion_id + '.json');
  const hist = JSON.parse(await readFile(histFile, 'utf-8'));
  assert.equal(hist.candidate_id, c.candidate_id);
  assert.equal(hist.content_identity, c.content_identity);
  assert.equal(hist.approval_id, appr.approval_id);
  assert.equal(hist.target, 'brand/context.md');
  assert.equal(hist.prior_content_identity, null);
  assert.equal(hist.promoted_at, NOW);
});

test('[E-2] Second promotion overwrites canonical and archives prior_content_identity', async () => {
  const root = await makeInstance();
  // v1
  const c1 = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# v1',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  await writeCandidateFile(c1, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c1), { instanceRoot: root });
  const a1 = buildApproval({
    candidate_id: c1.candidate_id,
    content_identity: c1.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a1, { instanceRoot: root });
  const r1 = await promoteApprovedCandidate({
    candidate_id: c1.candidate_id,
    approval_id: a1.approval_id,
    now: NOW,
    instanceRoot: root,
  });
  assert.equal(r1.prior_content_identity, null);

  // v2
  const c2 = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# v2',
    version: 'v2',
    author: 'a',
    now: NOW2,
  });
  await writeCandidateFile(c2, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c2), { instanceRoot: root });
  const a2 = buildApproval({
    candidate_id: c2.candidate_id,
    content_identity: c2.content_identity,
    actor: 'a',
    now: NOW2,
  });
  await writeApprovalFile(a2, { instanceRoot: root });
  const r2 = await promoteApprovedCandidate({
    candidate_id: c2.candidate_id,
    approval_id: a2.approval_id,
    now: NOW2,
    instanceRoot: root,
  });
  assert.equal(r2.prior_content_identity, c1.content_identity);
  const canon = await readFile(join(root, 'domain/canonical-context/brand/context.md'), 'utf-8');
  assert.equal(canon, '# v2');
});

// ---------------------------------------------------------------------------
// [F] Stale-approval protection: approval for OLD content_identity is refused
// ---------------------------------------------------------------------------

test('[F] Stale-approval protection: approval content_identity mismatch is REJECTED', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# v2',
    version: 'v2',
    author: 'a',
    now: NOW2,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  // Build approval for v1's content_identity (the stale approval).
  const staleCi = c1contentIdentityStub();
  const appr = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: staleCi,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(appr, { instanceRoot: root });
  await assert.rejects(
    () =>
      promoteApprovedCandidate({
        candidate_id: c.candidate_id,
        approval_id: appr.approval_id,
        now: NOW2,
        instanceRoot: root,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.APPROVAL_STALE
  );
});

function c1contentIdentityStub() {
  // Distinct from any "sha256:..." of "# v2". Use a fixed fake.
  return 'sha256:' + 'f'.repeat(64);
}

// ---------------------------------------------------------------------------
// [G] State gate: a Draft candidate MUST NOT be promotable
// ---------------------------------------------------------------------------

test('[G] A draft candidate cannot be promoted (state must be "proposed")', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  // (do NOT propose)
  const appr = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(appr, { instanceRoot: root });
  await assert.rejects(
    () =>
      promoteApprovedCandidate({
        candidate_id: c.candidate_id,
        approval_id: appr.approval_id,
        now: NOW,
        instanceRoot: root,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.CANDIDATE_NOT_PROPOSED
  );
});

// ---------------------------------------------------------------------------
// [H] Missing approval
// ---------------------------------------------------------------------------

test('[H] Promotion refuses when approval file is missing', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  const fakeApprId = 'appr-' + '0'.repeat(64);
  await assert.rejects(
    () =>
      promoteApprovedCandidate({
        candidate_id: c.candidate_id,
        approval_id: fakeApprId,
        now: NOW,
        instanceRoot: root,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.APPROVAL_NOT_FOUND
  );
});

// ---------------------------------------------------------------------------
// [I] Idempotency: re-running the SAME promotion is a no-op
// ---------------------------------------------------------------------------

test('[I] Idempotency: re-running the same promotion (same time) is a no-op', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: '# v1',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  const a = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  const r1 = await promoteApprovedCandidate({
    candidate_id: c.candidate_id,
    approval_id: a.approval_id,
    now: NOW,
    instanceRoot: root,
  });
  assert.equal(r1.created, true);
  const r2 = await promoteApprovedCandidate({
    candidate_id: c.candidate_id,
    approval_id: a.approval_id,
    now: NOW,
    instanceRoot: root,
  });
  assert.equal(r2.created, false);
  assert.equal(r2.idempotent, true);
  // The canonical body is unchanged.
  const canon = await readFile(join(root, 'domain/canonical-context/brand/context.md'), 'utf-8');
  assert.equal(canon, '# v1');
});

// ---------------------------------------------------------------------------
// [J] Evidence resolution: unresolved ref is rejected
// ---------------------------------------------------------------------------

test('[J] Evidence resolution: an unresolved ref blocks promotion', async () => {
  const root = await makeInstance();
  // We deliberately do NOT write the source record referenced.
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    evidence_refs: [{ kind: 'source_record', id: 'sr-missing' }],
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  const a = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  await assert.rejects(
    () =>
      promoteApprovedCandidate({
        candidate_id: c.candidate_id,
        approval_id: a.approval_id,
        now: NOW,
        instanceRoot: root,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.EVIDENCE_UNRESOLVED
  );
});

test('[J-2] Evidence resolution: a resolved source_record ref allows promotion', async () => {
  const root = await makeInstance();
  await writeSourceRecord(root, 'sr-1');
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    evidence_refs: [{ kind: 'source_record', id: 'sr-1' }],
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  const a = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  const r = await promoteApprovedCandidate({
    candidate_id: c.candidate_id,
    approval_id: a.approval_id,
    now: NOW,
    instanceRoot: root,
  });
  assert.equal(r.ok, true);
});

test('[J-3] Evidence resolution: a resolved annotation ref allows promotion', async () => {
  const root = await makeInstance();
  await writeAnnotation(root, 'ann-1');
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    evidence_refs: [{ kind: 'annotation', id: 'ann-1' }],
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  const a = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  const r = await promoteApprovedCandidate({
    candidate_id: c.candidate_id,
    approval_id: a.approval_id,
    now: NOW,
    instanceRoot: root,
  });
  assert.equal(r.ok, true);
});

test('[J-4] resolveEvidenceRefs returns ok:false for malformed evidence file', async () => {
  const root = await makeInstance();
  const file = join(root, 'records/evidence/source/sr-bad.json');
  await writeFile(file, '{ not valid json');
  const res = await resolveEvidenceRefs(
    [{ kind: 'source_record', id: 'sr-bad' }],
    { instanceRoot: root }
  );
  assert.equal(res.ok, false);
});

// ---------------------------------------------------------------------------
// [K] Cross-candidate approval: approval for a DIFFERENT candidate is refused
// ---------------------------------------------------------------------------

test('[K] Approval for a different candidate_id is refused (approval.candidate_id mismatch)', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  await writeCandidateFile(proposeCandidate(c), { instanceRoot: root });
  // Build an approval bound to a DIFFERENT candidate.
  const otherCandId = 'cand-' + 'f'.repeat(64);
  const a = buildApproval({
    candidate_id: otherCandId,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  await assert.rejects(
    () =>
      promoteApprovedCandidate({
        candidate_id: c.candidate_id,
        approval_id: a.approval_id,
        now: NOW,
        instanceRoot: root,
      }),
    (err) => err.code === GOVERNANCE_ERROR_CODES.APPROVAL_STALE
  );
});

// ---------------------------------------------------------------------------
// [L] Path-traversal guard: target is rejected
// ---------------------------------------------------------------------------

test('[L] A candidate with path-traversal semantic_target cannot be promoted', async () => {
  const root = await makeInstance();
  // We bypass buildCandidate to inject a malformed target.
  const c = {
    candidate_id: 'cand-' + '0'.repeat(64),
    semantic_target: '../escape.md',
    content_identity: 'sha256:' + 'a'.repeat(64),
    body: 'x',
    version: 'v1',
    author: 'a',
    state: 'proposed',
    evidence_refs: [],
    created_at: NOW,
    record_version: 1,
    schema_version: 1,
  };
  // Manually write the candidate file.
  const { writeFile: wf } = await import('node:fs/promises');
  await wf(join(root, 'records/context/candidates', c.candidate_id + '.json'), JSON.stringify(c));
  const a = buildApproval({
    candidate_id: c.candidate_id,
    content_identity: c.content_identity,
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  await assert.rejects(
    () =>
      promoteApprovedCandidate({
        candidate_id: c.candidate_id,
        approval_id: a.approval_id,
        now: NOW,
        instanceRoot: root,
      }),
    (err) =>
      err.code === GOVERNANCE_ERROR_CODES.CANDIDATE_INVALID ||
      err.code === GOVERNANCE_ERROR_CODES.TARGET_INVALID
  );
});

test('[L-2] isValidSemanticTarget accepts a normal path', () => {
  assert.equal(isValidSemanticTarget('brand/context.md'), true);
  assert.equal(isValidSemanticTarget('design-system/colors.md'), true);
  assert.equal(isValidSemanticTarget('strategy/content-pillars.md'), true);
});

test('[L-3] isValidSemanticTarget rejects ../ traversal, absolute paths, and empty strings', () => {
  assert.equal(isValidSemanticTarget('../escape.md'), false);
  assert.equal(isValidSemanticTarget('a/../../escape.md'), false);
  assert.equal(isValidSemanticTarget('/abs/path.md'), false);
  assert.equal(isValidSemanticTarget(''), false);
  assert.equal(isValidSemanticTarget('..'), false);
  assert.equal(isValidSemanticTarget(null), false);
});

test('[L-4] isCanonicalContextTarget detects any path that traverses canonical-context', () => {
  assert.equal(isCanonicalContextTarget('domain/canonical-context/brand/context.md'), true);
  assert.equal(isCanonicalContextTarget('a/domain/canonical-context/x.md'), true);
  assert.equal(isCanonicalContextTarget('managed/x.json'), false);
  assert.equal(isCanonicalContextTarget('records/evidence/x.json'), false);
});

// ---------------------------------------------------------------------------
// [M] Roundtrip: readCandidateFile, readApprovalFile
// ---------------------------------------------------------------------------

test('[M] readCandidateFile round-trips a written candidate', async () => {
  const root = await makeInstance();
  const c = buildCandidate({
    semantic_target: 'brand/context.md',
    body: 'x',
    version: 'v1',
    author: 'a',
    now: NOW,
  });
  await writeCandidateFile(c, { instanceRoot: root });
  const r = await readCandidateFile(c.candidate_id, { instanceRoot: root });
  assert.equal(r.ok, true);
  assert.equal(r.record.candidate_id, c.candidate_id);
});

test('[M-2] readApprovalFile round-trips a written approval', async () => {
  const root = await makeInstance();
  const a = buildApproval({
    candidate_id: 'cand-' + '0'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    actor: 'a',
    now: NOW,
  });
  await writeApprovalFile(a, { instanceRoot: root });
  const r = await readApprovalFile(a.approval_id, { instanceRoot: root });
  assert.equal(r.ok, true);
  assert.equal(r.record.approval_id, a.approval_id);
});

test('[M-3] readCanonicalFile returns null body for an empty slot', async () => {
  const root = await makeInstance();
  const r = await readCanonicalFile('brand/context.md', { instanceRoot: root });
  assert.equal(r.ok, true);
  assert.equal(r.exists, false);
  assert.equal(r.body, null);
  assert.equal(r.content_identity, null);
});
