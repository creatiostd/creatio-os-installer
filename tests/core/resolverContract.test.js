// W11 — tests/core/resolverContract.test.js
// ============================================================================
// Tests for the public Core Resolver contract. These tests prove the
// SHAPE of request/result, the closed failure surface, and the
// non-interpretation of opaque kinds/context_refs.
// ============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  RESOLVER_STATUS,
  RESOLVER_FAILURE_CODES,
  isResolverStatus,
  isResolverFailureCode,
  isArtifactTarget,
  isContextRequirement,
  validateResolverRequest,
  validateResolverResult,
  isBuildRef,
} from '../../platform-core/public/contracts/resolver/resolver-contract.contract.js';

test('W11 [C-1] RESOLVER_STATUS is the closed set {ok, blocked, missing}', () => {
  assert.deepEqual([...RESOLVER_STATUS], ['ok', 'blocked', 'missing']);
});

test('W11 [C-2] RESOLVER_FAILURE_CODES is closed: MISSING, UNGOVERNED, DRIFTED, CONFLICT, INVALID_REQUEST', () => {
  assert.deepEqual(
    [...RESOLVER_FAILURE_CODES].sort(),
    ['CONFLICT', 'DRIFTED', 'INVALID_REQUEST', 'MISSING', 'UNGOVERNED'],
  );
});

test('W11 [C-3] isResolverStatus accepts only closed members', () => {
  assert.equal(isResolverStatus('ok'), true);
  assert.equal(isResolverStatus('blocked'), true);
  assert.equal(isResolverStatus('missing'), true);
  assert.equal(isResolverStatus('ready'), false);
  assert.equal(isResolverStatus(''), false);
  assert.equal(isResolverStatus(null), false);
});

test('W11 [C-4] isResolverFailureCode accepts only closed members', () => {
  assert.equal(isResolverFailureCode('MISSING'), true);
  assert.equal(isResolverFailureCode('UNGOVERNED'), true);
  assert.equal(isResolverFailureCode('DRIFTED'), true);
  assert.equal(isResolverFailureCode('INVALID_REQUEST'), true);
  assert.equal(isResolverFailureCode('monthly-content-planning'), false);
  assert.equal(isResolverFailureCode('creative-director'), false);
  assert.equal(isResolverFailureCode('instagram'), false);
});

test('W11 [C-5] isArtifactTarget requires non-empty kind; version is optional', () => {
  assert.equal(isArtifactTarget({ kind: 'blueprint' }), true);
  assert.equal(isArtifactTarget({ kind: 'blueprint', version: '1.0.0' }), true);
  assert.equal(isArtifactTarget({}), false);
  assert.equal(isArtifactTarget({ kind: '' }), false);
  assert.equal(isArtifactTarget({ kind: 'blueprint', version: 1 }), false);
});

test('W11 [C-6] isContextRequirement requires non-empty context_ref and blocking boolean', () => {
  assert.equal(isContextRequirement({ context_ref: 'a', blocking: true }), true);
  assert.equal(
    isContextRequirement({ context_ref: 'a', required_state: 'approved', blocking: true }),
    true,
  );
  assert.equal(isContextRequirement({ context_ref: '', blocking: true }), false);
  assert.equal(isContextRequirement({ context_ref: 'a' }), false);
  assert.equal(isContextRequirement({ context_ref: 'a', blocking: 'yes' }), false);
});

test('W11 [C-7] validateResolverRequest: closed fields, valid shapes pass', () => {
  const r = validateResolverRequest({
    artifact_targets: [{ kind: 'blueprint' }],
    context_requirements: [{ context_ref: 'brand/voice.md', blocking: true }],
  });
  assert.deepEqual(r, { ok: true });
});

test('W11 [C-8] validateResolverRequest: unknown field is rejected', () => {
  const r = validateResolverRequest({
    artifact_targets: [],
    context_requirements: [],
    monthly_content_planning: 'nope',
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /unknown field/);
});

test('W11 [C-9] validateResolverRequest: artifact_targets must be an array', () => {
  const r = validateResolverRequest({
    artifact_targets: 'blueprint',
    context_requirements: [],
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /artifact_targets/);
});

test('W11 [C-10] validateResolverRequest: context_requirements entries must be well-formed', () => {
  const r = validateResolverRequest({
    artifact_targets: [],
    context_requirements: [{ context_ref: '', blocking: true }],
  });
  assert.equal(r.ok, false);
});

test('W11 [C-11] validateResolverResult: status must be in the closed set', () => {
  const r = validateResolverResult({
    status: 'ready',
    build_ref: null,
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /status/);
});

test('W11 [C-12] validateResolverResult: build_ref must be a non-empty string', () => {
  const r = validateResolverResult({
    status: 'ok',
    build_ref: '',
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /build_ref/);
});

test('W11 [C-13] validateResolverResult: resolved_artifacts must be well-formed', () => {
  const r = validateResolverResult({
    status: 'ok',
    build_ref: 'sha256:abc',
    resolved_artifacts: [{ kind: 'blueprint' }],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
  });
  assert.equal(r.ok, false);
  assert.match(r.reason, /version/);
});

test('W11 [C-14] validateResolverResult: failure_code must be from the closed set when present', () => {
  const r = validateResolverResult({
    status: 'blocked',
    build_ref: null,
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
    failure_code: 'creative-director-missing',
  });
  assert.equal(r.ok, false);
});

test('W11 [C-15] isBuildRef accepts any non-empty string (opaque to Core)', () => {
  assert.equal(isBuildRef('sha256:abc'), true);
  assert.equal(isBuildRef('opaque-123'), true);
  assert.equal(isBuildRef(''), false);
  assert.equal(isBuildRef(null), false);
});

test('W11 [C-16] no domain terms in the contract module (BND-RES-1)', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const here = dirname(fileURLToPath(import.meta.url));
  const contract = await readFile(
    join(here, '..', '..', 'platform-core', 'public', 'contracts', 'resolver', 'resolver-contract.contract.js'),
    'utf-8',
  );
  const forbidden = [
    'monthly-content-planning',
    'creative-director',
    'content-strategist',
    'content-pillar',
    'instagram',
    'facebook',
    'linkedin',
    'opensquad',
    'claude',
    'openai',
    'anthropic',
  ];
  for (const term of forbidden) {
    assert.ok(
      !contract.includes(term),
      `resolver-contract.contract.js must not mention ${term}`,
    );
  }
});

// ---------------------------------------------------------------------------
// [C-17] build_ref must be null when status is not 'ok' (W11 §6-9).
// ---------------------------------------------------------------------------
test('W11 [C-17] validateResolverResult: build_ref must be null when status is not ok', () => {
  for (const status of ['blocked', 'missing']) {
    const r = validateResolverResult({
      status,
      build_ref: 'sha256:should-not-be-here',
      resolved_artifacts: [],
      unmet_requirements: [],
      unresolved_artifacts: [],
      conflicts: [],
    });
    assert.equal(r.ok, false, `build_ref must be null for status=${status}`);
    assert.match(r.reason, /build_ref/);
  }
  // null is accepted.
  const nullR = validateResolverResult({
    status: 'blocked',
    build_ref: null,
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
  });
  assert.equal(nullR.ok, true);
});

// ---------------------------------------------------------------------------
// [C-18] conflicts must be a well-formed array.
// ---------------------------------------------------------------------------
test('W11 [C-18] validateResolverResult: conflicts must be a well-formed array', () => {
  // Missing conflicts field: rejected.
  const r1 = validateResolverResult({
    status: 'ok',
    build_ref: 'sha256:abc',
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
  });
  assert.equal(r1.ok, false);
  assert.match(r1.reason, /conflicts/);
  // Empty array: ok.
  const r2 = validateResolverResult({
    status: 'ok',
    build_ref: 'sha256:abc',
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [],
  });
  assert.equal(r2.ok, true);
  // Well-formed entry: ok.
  const r3 = validateResolverResult({
    status: 'blocked',
    build_ref: null,
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [{ kind: 'blueprint', reason: 'CONFLICT: divergent' }],
  });
  assert.equal(r3.ok, true);
  // Bad entry: rejected.
  const r4 = validateResolverResult({
    status: 'blocked',
    build_ref: null,
    resolved_artifacts: [],
    unmet_requirements: [],
    unresolved_artifacts: [],
    conflicts: [{ kind: 'blueprint' }], // missing reason
  });
  assert.equal(r4.ok, false);
});
