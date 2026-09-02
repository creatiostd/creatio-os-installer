// W10 — tests/governance/governanceContracts.test.js
// ============================================================================
// Unit tests for the four W10 governance contracts:
//   - context-candidate.contract.js
//   - decision.contract.js
//   - approval.contract.js
//   - promotion-record.contract.js
//
// These are SHAPE + IDENTITY tests. No I/O, no fixtures.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTEXT_CANDIDATE_CONTRACT,
  CANDIDATE_STATES,
  CANDIDATE_EVIDENCE_KINDS,
  deriveCandidateId,
  isCandidateId,
  validateContextCandidate,
} from '../../platform-core/public/contracts/context-candidate.contract.js';

import {
  DECISION_CONTRACT,
  SUGGESTED_DECISION_TYPES,
  deriveDecisionId,
  isDecisionId,
  validateDecision,
} from '../../platform-core/public/contracts/decision.contract.js';

import {
  APPROVAL_CONTRACT,
  deriveApprovalId,
  isApprovalId,
  validateApproval,
} from '../../platform-core/public/contracts/approval.contract.js';

import {
  PROMOTION_RECORD_CONTRACT,
  derivePromotionId,
  isPromotionId,
  validatePromotionRecord,
} from '../../platform-core/public/contracts/promotion-record.contract.js';

// ---------------------------------------------------------------------------
// [A] CONTEXT CANDIDATE
// ---------------------------------------------------------------------------

test('[A] CONTEXT_CANDIDATE_CONTRACT exposes the W10 contract metadata', () => {
  assert.equal(CONTEXT_CANDIDATE_CONTRACT.id, 'context-candidate');
  assert.ok(CONTEXT_CANDIDATE_CONTRACT.version, 'version is required');
  assert.equal(typeof CONTEXT_CANDIDATE_CONTRACT.description, 'string');
});

test('[A] CANDIDATE_STATES are exactly the W4 lifecycle subset Core recognizes', () => {
  // Core only recognizes draft and proposed for candidates. Approved
  // is enforced by promotion; archived is a future migration step.
  assert.deepEqual([...CANDIDATE_STATES], ['draft', 'proposed']);
});

test('[A] CANDIDATE_EVIDENCE_KINDS cover the four evidence record types', () => {
  assert.deepEqual(
    [...CANDIDATE_EVIDENCE_KINDS].sort(),
    ['annotation', 'interpretation', 'observation', 'source_record'].sort()
  );
});

test('[A] deriveCandidateId is content-derived and deterministic', () => {
  const args = {
    target: 'brand/context.md',
    contentIdentity: 'sha256:'.padEnd(7 + 64, '0'),
    author: 'human:alice',
    version: 'v1',
    refs: [{ kind: 'annotation', id: 'ann-1' }],
  };
  const a = deriveCandidateId(args.target, args.contentIdentity, args.author, args.version, args.refs);
  const b = deriveCandidateId(args.target, args.contentIdentity, args.author, args.version, args.refs);
  assert.equal(a, b);
  assert.ok(isCandidateId(a));
  // Different author -> different id
  const c = deriveCandidateId(args.target, args.contentIdentity, 'human:bob', args.version, args.refs);
  assert.notEqual(a, c);
  // Different version -> different id
  const d = deriveCandidateId(args.target, args.contentIdentity, args.author, 'v2', args.refs);
  assert.notEqual(a, d);
});

test('[A] deriveCandidateId is INDEPENDENT of created_at (idempotency on retry)', () => {
  const args = {
    target: 'brand/context.md',
    contentIdentity: 'sha256:'.padEnd(7 + 64, 'a'),
    author: 'human:alice',
    version: 'v1',
    refs: null,
  };
  const id1 = deriveCandidateId(args.target, args.contentIdentity, args.author, args.version, args.refs);
  const id2 = deriveCandidateId(args.target, args.contentIdentity, args.author, args.version, args.refs);
  assert.equal(id1, id2, 'a retry with identical inputs MUST produce the same candidate_id');
});

test('[A] deriveCandidateId ref ordering is canonicalized (lexical order)', () => {
  const ci = 'sha256:'.padEnd(7 + 64, 'b');
  const refsA = [{ kind: 'annotation', id: 'ann-1' }, { kind: 'observation', id: 'obs-1' }];
  const refsB = [{ kind: 'observation', id: 'obs-1' }, { kind: 'annotation', id: 'ann-1' }];
  const idA = deriveCandidateId('brand/context.md', ci, 'human:a', 'v1', refsA);
  const idB = deriveCandidateId('brand/context.md', ci, 'human:a', 'v1', refsB);
  assert.equal(idA, idB, 'evidence_ref ordering MUST NOT affect identity');
});

test('[A] validateContextCandidate accepts a well-formed candidate', () => {
  const candidate = {
    candidate_id: 'cand-' + '0'.repeat(64),
    semantic_target: 'brand/context.md',
    content_identity: 'sha256:' + '1'.repeat(64),
    body: '# brand context',
    version: 'v1',
    author: 'human:alice',
    state: 'draft',
    evidence_refs: [{ kind: 'annotation', id: 'ann-1' }],
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateContextCandidate(candidate);
  assert.deepEqual(chk, { ok: true });
});

test('[A] validateContextCandidate rejects an unsupported state', () => {
  const candidate = {
    candidate_id: 'cand-' + '0'.repeat(64),
    semantic_target: 'brand/context.md',
    content_identity: 'sha256:' + '1'.repeat(64),
    body: '# brand',
    version: 'v1',
    author: 'human:alice',
    state: 'approved', // not in CANDIDATE_STATES
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateContextCandidate(candidate);
  assert.equal(chk.ok, false);
  assert.match(chk.reason, /state/);
});

test('[A] validateContextCandidate rejects an unsupported evidence kind', () => {
  const candidate = {
    candidate_id: 'cand-' + '0'.repeat(64),
    semantic_target: 'brand/context.md',
    content_identity: 'sha256:' + '1'.repeat(64),
    body: '# brand',
    version: 'v1',
    author: 'human:alice',
    state: 'draft',
    evidence_refs: [{ kind: 'unknown_kind', id: 'x' }],
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateContextCandidate(candidate);
  assert.equal(chk.ok, false);
  assert.match(chk.reason, /kind/);
});

test('[A] isCandidateId regex is the closed "cand-<64hex>" shape', () => {
  assert.equal(isCandidateId('cand-' + '0'.repeat(64)), true);
  assert.equal(isCandidateId('CAND-' + '0'.repeat(64)), false); // case
  assert.equal(isCandidateId('cand-' + 'g'.repeat(64)), false); // not hex
  assert.equal(isCandidateId('cand-' + '0'.repeat(63)), false); // short
  assert.equal(isCandidateId('cand-' + '0'.repeat(65)), false); // long
  assert.equal(isCandidateId('appr-' + '0'.repeat(64)), false); // wrong prefix
  assert.equal(isCandidateId(null), false);
  assert.equal(isCandidateId(42), false);
});

// ---------------------------------------------------------------------------
// [B] DECISION
// ---------------------------------------------------------------------------

test('[B] DECISION_CONTRACT exposes the W10 contract metadata', () => {
  assert.equal(DECISION_CONTRACT.id, 'decision');
  assert.ok(DECISION_CONTRACT.version);
  assert.equal(typeof DECISION_CONTRACT.description, 'string');
});

test('[B] SUGGESTED_DECISION_TYPES contains the W10 values but Core does not enforce them', () => {
  assert.deepEqual(
    [...SUGGESTED_DECISION_TYPES].sort(),
    ['approve', 'reject', 'request-change', 'supersede'].sort()
  );
});

test('[B] deriveDecisionId is content-derived, independent of created_at', () => {
  const id1 = deriveDecisionId('cand-x', 'human:a', 'approve', 'looks good');
  const id2 = deriveDecisionId('cand-x', 'human:a', 'approve', 'looks good');
  assert.equal(id1, id2);
  assert.ok(isDecisionId(id1));
  // Different actor -> different id
  const id3 = deriveDecisionId('cand-x', 'human:b', 'approve', 'looks good');
  assert.notEqual(id1, id3);
  // Different decision_type -> different id
  const id4 = deriveDecisionId('cand-x', 'human:a', 'reject', 'looks good');
  assert.notEqual(id1, id4);
});

test('[B] validateDecision accepts a well-formed decision', () => {
  const decision = {
    decision_id: 'dec-' + '0'.repeat(64),
    subject: 'cand-' + '1'.repeat(64),
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: 'looks good',
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateDecision(decision);
  assert.deepEqual(chk, { ok: true });
});

test('[B] validateDecision accepts a decision with rationale=null', () => {
  const decision = {
    decision_id: 'dec-' + '0'.repeat(64),
    subject: 'cand-' + '1'.repeat(64),
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: null,
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateDecision(decision);
  assert.deepEqual(chk, { ok: true });
});

test('[B] validateDecision rejects empty rationale (when present, must be non-empty)', () => {
  const decision = {
    decision_id: 'dec-' + '0'.repeat(64),
    subject: 'cand-' + '1'.repeat(64),
    actor: 'human:alice',
    decision_type: 'approve',
    rationale: '',
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateDecision(decision);
  assert.equal(chk.ok, false);
});

test('[B] isDecisionId is the closed "dec-<64hex>" shape', () => {
  assert.equal(isDecisionId('dec-' + '0'.repeat(64)), true);
  assert.equal(isDecisionId('DEC-' + '0'.repeat(64)), false);
  assert.equal(isDecisionId('dec-' + '0'.repeat(63)), false);
  assert.equal(isDecisionId('cand-' + '0'.repeat(64)), false);
  assert.equal(isDecisionId('dec-' + '0'.repeat(64) + 'x'), false);
});

// ---------------------------------------------------------------------------
// [C] APPROVAL (binds candidate_id + content_identity)
// ---------------------------------------------------------------------------

test('[C] APPROVAL_CONTRACT exposes the W10 contract metadata', () => {
  assert.equal(APPROVAL_CONTRACT.id, 'approval');
  assert.ok(APPROVAL_CONTRACT.version);
});

test('[C] deriveApprovalId is content-derived, independent of created_at', () => {
  const id1 = deriveApprovalId('cand-' + '0'.repeat(64), 'sha256:' + 'a'.repeat(64), 'human:a', 'promote');
  const id2 = deriveApprovalId('cand-' + '0'.repeat(64), 'sha256:' + 'a'.repeat(64), 'human:a', 'promote');
  assert.equal(id1, id2, 'a retry with identical inputs MUST produce the same approval_id');
  assert.ok(isApprovalId(id1));
});

test('[C] deriveApprovalId binds to BOTH candidate_id AND content_identity (stale-approval protection)', () => {
  const candId = 'cand-' + '0'.repeat(64);
  const idForCand = deriveApprovalId(candId, 'sha256:' + 'a'.repeat(64), 'human:a', null);
  // Same actor + same content_identity but different candidate_id -> different id
  const idForOtherCand = deriveApprovalId(
    'cand-' + '1'.repeat(64),
    'sha256:' + 'a'.repeat(64),
    'human:a',
    null
  );
  assert.notEqual(idForCand, idForOtherCand);
  // Same actor + same candidate_id but different content_identity -> different id
  const idForOtherContent = deriveApprovalId(candId, 'sha256:' + 'b'.repeat(64), 'human:a', null);
  assert.notEqual(idForCand, idForOtherContent);
});

test('[C] deriveApprovalId is distinct per actor (different actor -> distinct approval)', () => {
  const candId = 'cand-' + '0'.repeat(64);
  const ci = 'sha256:' + 'a'.repeat(64);
  const id1 = deriveApprovalId(candId, ci, 'human:alice', null);
  const id2 = deriveApprovalId(candId, ci, 'human:bob', null);
  assert.notEqual(id1, id2);
});

test('[C] validateApproval accepts a well-formed approval', () => {
  const approval = {
    approval_id: 'appr-' + '0'.repeat(64),
    candidate_id: 'cand-' + '1'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    actor: 'human:alice',
    scope: 'canonical-context-promotion',
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateApproval(approval);
  assert.deepEqual(chk, { ok: true });
});

test('[C] validateApproval accepts scope=null (Core does not require a scope)', () => {
  const approval = {
    approval_id: 'appr-' + '0'.repeat(64),
    candidate_id: 'cand-' + '1'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    actor: 'human:alice',
    scope: null,
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateApproval(approval);
  assert.deepEqual(chk, { ok: true });
});

test('[C] validateApproval rejects content_identity that is not sha256:<64hex>', () => {
  const approval = {
    approval_id: 'appr-' + '0'.repeat(64),
    candidate_id: 'cand-' + '1'.repeat(64),
    content_identity: 'not-a-sha',
    actor: 'human:alice',
    scope: null,
    created_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validateApproval(approval);
  assert.equal(chk.ok, false);
  assert.match(chk.reason, /content_identity/);
});

test('[C] isApprovalId is the closed "appr-<64hex>" shape', () => {
  assert.equal(isApprovalId('appr-' + '0'.repeat(64)), true);
  assert.equal(isApprovalId('APPR-' + '0'.repeat(64)), false);
  assert.equal(isApprovalId('appr-' + 'g'.repeat(64)), false);
  assert.equal(isApprovalId('cand-' + '0'.repeat(64)), false);
});

// ---------------------------------------------------------------------------
// [D] PROMOTION RECORD (promoted_at IS in the hash)
// ---------------------------------------------------------------------------

test('[D] PROMOTION_RECORD_CONTRACT exposes the W10 contract metadata', () => {
  assert.equal(PROMOTION_RECORD_CONTRACT.id, 'promotion-record');
  assert.ok(PROMOTION_RECORD_CONTRACT.version);
});

test('[D] derivePromotionId INCLUDES promoted_at in the hash (a real promotion is a dated event)', () => {
  const candId = 'cand-' + '0'.repeat(64);
  const ci = 'sha256:' + 'a'.repeat(64);
  const apprId = 'appr-' + '0'.repeat(64);
  const target = 'brand/context.md';
  const id1 = derivePromotionId(candId, ci, apprId, target, '2026-01-01T00:00:00Z');
  const id2 = derivePromotionId(candId, ci, apprId, target, '2026-01-01T00:00:00Z');
  assert.equal(id1, id2, 'same inputs (incl. timestamp) -> same id');
  // Different promoted_at -> different id
  const id3 = derivePromotionId(candId, ci, apprId, target, '2026-01-01T00:00:01Z');
  assert.notEqual(id1, id3);
  assert.ok(isPromotionId(id1));
});

test('[D] derivePromotionId changes if any binding input changes', () => {
  const candId = 'cand-' + '0'.repeat(64);
  const ci = 'sha256:' + 'a'.repeat(64);
  const apprId = 'appr-' + '0'.repeat(64);
  const now = '2026-01-01T00:00:00Z';
  const idBase = derivePromotionId(candId, ci, apprId, 'brand/context.md', now);
  // Different content_identity
  const idContent = derivePromotionId(candId, 'sha256:' + 'b'.repeat(64), apprId, 'brand/context.md', now);
  assert.notEqual(idBase, idContent);
  // Different candidate
  const idCand = derivePromotionId('cand-' + '1'.repeat(64), ci, apprId, 'brand/context.md', now);
  assert.notEqual(idBase, idCand);
  // Different approval
  const idAppr = derivePromotionId(candId, ci, 'appr-' + '1'.repeat(64), 'brand/context.md', now);
  assert.notEqual(idBase, idAppr);
  // Different target
  const idTarget = derivePromotionId(candId, ci, apprId, 'brand/positioning.md', now);
  assert.notEqual(idBase, idTarget);
});

test('[D] validatePromotionRecord accepts a well-formed promotion record with prior_content_identity', () => {
  const record = {
    promotion_id: 'promo-' + '0'.repeat(64),
    candidate_id: 'cand-' + '1'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    approval_id: 'appr-' + '1'.repeat(64),
    target: 'brand/context.md',
    prior_content_identity: 'sha256:' + 'b'.repeat(64),
    promoted_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validatePromotionRecord(record);
  assert.deepEqual(chk, { ok: true });
});

test('[D] validatePromotionRecord accepts a promotion record with prior_content_identity=null (first version)', () => {
  const record = {
    promotion_id: 'promo-' + '0'.repeat(64),
    candidate_id: 'cand-' + '1'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    approval_id: 'appr-' + '1'.repeat(64),
    target: 'brand/context.md',
    prior_content_identity: null,
    promoted_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validatePromotionRecord(record);
  assert.deepEqual(chk, { ok: true });
});

test('[D] validatePromotionRecord rejects prior_content_identity that is not sha256:<64hex> or null', () => {
  const record = {
    promotion_id: 'promo-' + '0'.repeat(64),
    candidate_id: 'cand-' + '1'.repeat(64),
    content_identity: 'sha256:' + 'a'.repeat(64),
    approval_id: 'appr-' + '1'.repeat(64),
    target: 'brand/context.md',
    prior_content_identity: 'not-a-sha',
    promoted_at: '2026-01-01T00:00:00Z',
    record_version: 1,
    schema_version: 1,
  };
  const chk = validatePromotionRecord(record);
  assert.equal(chk.ok, false);
  assert.match(chk.reason, /prior_content_identity/);
});

test('[D] isPromotionId is the closed "promo-<64hex>" shape', () => {
  assert.equal(isPromotionId('promo-' + '0'.repeat(64)), true);
  assert.equal(isPromotionId('PROMO-' + '0'.repeat(64)), false);
  assert.equal(isPromotionId('promo-' + 'g'.repeat(64)), false);
  assert.equal(isPromotionId('appr-' + '0'.repeat(64)), false);
});
