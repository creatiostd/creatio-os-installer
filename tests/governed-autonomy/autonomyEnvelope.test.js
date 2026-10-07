import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  AUTONOMY_ENVELOPE_DENIAL_CODES,
  AUTONOMY_ENVELOPE_ERROR_CODES,
  isCanonicalAutonomyEnvelope,
  isCanonicalAutonomyEnvelopeVerification,
  issueAutonomyEnvelope,
  verifyAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork } from '../../src/product-operations/workModel.js';

const NOW = '2026-09-28T16:00:00.000Z';
const BEFORE = '2026-09-28T15:00:00.000Z';
const AFTER = '2026-09-28T18:00:00.000Z';

async function fixture() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p9wu1-'));
  const identity = buildClientIdentity({ client: { name: 'P9 Client' }, now: () => NOW });
  await writeClientIdentity(instanceRoot, identity, { now: () => NOW });

  const work = await createWork(instanceRoot, { workId: 'p9-envelope-work', title: 'P9 envelope authority' });
  const deliverable = await createDeliverable(instanceRoot, {
    id: 'p9-envelope-deliverable',
    type: 'governance',
    state: 'draft',
    created_at: BEFORE,
    payload_ref: 'inline://p9-envelope-authority',
    workId: work.workId,
    content: 'grant bounded P9 autonomy envelope',
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(instanceRoot, {
    id: 'p9-envelope-review',
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'p9-autonomy-envelope-authority' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });

  const authority = await evaluateExecutionAuthorization({
    instanceRoot,
    workId: work.workId,
    protectedOperationRef: {
      operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
      scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
      deliverableId: deliverable.id,
      reviewRequired: true,
      humanRequired: true,
    },
    readinessProjection: Object.freeze({ schemaVersion: 1, workId: work.workId, status: 'READY' }),
    readinessRef: 'readiness:p9-envelope-work',
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
  assert.equal(authority.allowed, true);

  return {
    instanceRoot,
    client_id: identity.slug,
    work,
    deliverable,
    authority,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };
}

function envelopeDraft(clientId, overrides = {}) {
  return {
    envelope_id: 'autonomy-envelope-001',
    envelope_version: 1,
    client_id: clientId,
    permitted_capabilities: ['planning.read', 'execution.request'],
    permitted_actions: ['inspect', 'prepare-execution-request'],
    provider_constraints: [
      { provider: 'openai', models: ['gpt-5.6-sol'] },
      { provider: 'anthropic', models: ['claude-sonnet-5.6'] },
    ],
    side_effect_classes: ['read-only'],
    valid_from: BEFORE,
    expires_at: AFTER,
    usage_limits: { max_invocations: 12, max_total_tokens: 100000 },
    budget_limits: {
      max_monetary_cost: 25,
      currency: 'USD',
      pricing_evidence_ref: 'pricing:approved-2026-09-28',
    },
    stop_conditions: ['work-paused', 'work-cancelled', 'client-mismatch'],
    ...overrides,
  };
}

async function issueValid(fx, overrides = {}) {
  return issueAutonomyEnvelope({
    instanceRoot: fx.instanceRoot,
    client_id: fx.client_id,
    authority: fx.authority,
    envelope: envelopeDraft(fx.client_id, overrides),
    now: () => NOW,
  });
}

test('P9-WU1 issues an immutable canonical envelope from canonical human authority', async () => {
  const fx = await fixture();
  try {
    const envelope = await issueValid(fx);
    assert.equal(isCanonicalAutonomyEnvelope(envelope), true);
    assert.equal(envelope.client_id, fx.client_id);
    assert.equal(envelope.authority_provenance.kind, 'human');
    assert.equal(envelope.authority_provenance.authorization_evidence_ref, fx.authority.evidenceRef);
    assert.equal(Object.isFrozen(envelope), true);
    assert.equal(Object.isFrozen(envelope.provider_constraints), true);
    assert.equal(Object.isFrozen(envelope.provider_constraints[0].models), true);
    assert.throws(() => envelope.permitted_capabilities.push('expanded-capability'));

    const verification = await verifyAutonomyEnvelope({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      envelope,
      required: {
        capability: 'execution.request',
        action: 'prepare-execution-request',
        provider: 'openai',
        model: 'gpt-5.6-sol',
        side_effect_class: 'read-only',
      },
      now: () => NOW,
    });
    assert.equal(verification.verified, true);
    assert.equal(isCanonicalAutonomyEnvelopeVerification(verification), true);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU1 verification fails closed for missing, malformed, expired, and not-yet-valid envelopes', async () => {
  const fx = await fixture();
  try {
    const envelope = await issueValid(fx);
    const missing = await verifyAutonomyEnvelope({ instanceRoot: fx.instanceRoot, client_id: fx.client_id });
    assert.equal(missing.denialCode, AUTONOMY_ENVELOPE_DENIAL_CODES.MISSING_ENVELOPE);

    const malformed = await verifyAutonomyEnvelope({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: {} });
    assert.equal(malformed.denialCode, AUTONOMY_ENVELOPE_DENIAL_CODES.MALFORMED_ENVELOPE);

    const expired = await verifyAutonomyEnvelope({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      envelope,
      now: () => AFTER,
    });
    assert.equal(expired.denialCode, AUTONOMY_ENVELOPE_DENIAL_CODES.EXPIRED);

    const notYetValid = await verifyAutonomyEnvelope({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      envelope,
      now: () => '2026-09-28T14:59:59.000Z',
    });
    assert.equal(notYetValid.denialCode, AUTONOMY_ENVELOPE_DENIAL_CODES.NOT_YET_VALID);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU1 rejects fabricated, self-issued, and incorrectly scoped authority', async () => {
  const fx = await fixture();
  try {
    const fabricatedHuman = { ...fx.authority };
    await assert.rejects(
      () => issueAutonomyEnvelope({
        instanceRoot: fx.instanceRoot,
        client_id: fx.client_id,
        authority: fabricatedHuman,
        envelope: envelopeDraft(fx.client_id),
      }),
      { code: AUTONOMY_ENVELOPE_ERROR_CODES.FABRICATED_AUTHORITY },
    );

    await assert.rejects(
      () => issueAutonomyEnvelope({
        instanceRoot: fx.instanceRoot,
        client_id: fx.client_id,
        authority: { ...fx.authority, deciderKind: 'agent' },
        envelope: envelopeDraft(fx.client_id),
      }),
      { code: AUTONOMY_ENVELOPE_ERROR_CODES.SELF_ISSUED_AUTHORITY },
    );

    const otherDeliverable = await createDeliverable(fx.instanceRoot, {
      id: 'p9-other-deliverable',
      type: 'governance',
      state: 'draft',
      created_at: BEFORE,
      payload_ref: 'inline://other-authority',
      workId: fx.work.workId,
      content: 'other human authorization',
      origin: { kind: 'MANUAL' },
    });
    const otherReview = await createReview(fx.instanceRoot, {
      id: 'p9-other-review',
      deliverableId: otherDeliverable.id,
      deliverableContentIdentity: otherDeliverable.content_identity,
      deliverableRevision: otherDeliverable.revision,
      outcome: 'ACCEPT',
      criteria: [{ id: 'other-authority' }],
      findings: [],
      evaluator: { kind: 'human', ref: 'workspace-owner' },
    });
    const wrongScopeAuthority = await evaluateExecutionAuthorization({
      instanceRoot: fx.instanceRoot,
      workId: fx.work.workId,
      protectedOperationRef: {
        operationId: 'other-operation',
        scope: 'other-scope',
        deliverableId: otherDeliverable.id,
        reviewRequired: true,
        humanRequired: true,
      },
      readinessProjection: Object.freeze({ schemaVersion: 1, workId: fx.work.workId, status: 'READY' }),
      readinessRef: 'readiness:p9-other',
      reviewRef: otherReview.id,
      humanGateProvenanceRef: 'human-gate:workspace-owner',
      trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
    });
    assert.equal(wrongScopeAuthority.allowed, true);
    await assert.rejects(
      () => issueAutonomyEnvelope({
        instanceRoot: fx.instanceRoot,
        client_id: fx.client_id,
        authority: wrongScopeAuthority,
        envelope: envelopeDraft(fx.client_id),
      }),
      { code: AUTONOMY_ENVELOPE_ERROR_CODES.AUTHORITY_SCOPE_MISMATCH },
    );
  } finally {
    await fx.dispose();
  }
});

test('P9-WU1 binds issuance and verification to canonical client identity', async () => {
  const fx = await fixture();
  try {
    await assert.rejects(
      () => issueAutonomyEnvelope({
        instanceRoot: fx.instanceRoot,
        client_id: 'wrong-client',
        authority: fx.authority,
        envelope: envelopeDraft('wrong-client'),
      }),
      { code: AUTONOMY_ENVELOPE_ERROR_CODES.CLIENT_MISMATCH },
    );

    const envelope = await issueValid(fx);
    const wrongClient = await verifyAutonomyEnvelope({
      instanceRoot: fx.instanceRoot,
      client_id: 'wrong-client',
      envelope,
      now: () => NOW,
    });
    assert.equal(wrongClient.denialCode, AUTONOMY_ENVELOPE_DENIAL_CODES.CLIENT_MISMATCH);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU1 rejects capability, action, provider, model, and side-effect scope expansion', async () => {
  const fx = await fixture();
  try {
    const envelope = await issueValid(fx);
    const cases = [
      [{ capability: 'execution.unbounded' }, AUTONOMY_ENVELOPE_DENIAL_CODES.CAPABILITY_OUTSIDE_SCOPE],
      [{ action: 'publish' }, AUTONOMY_ENVELOPE_DENIAL_CODES.ACTION_OUTSIDE_SCOPE],
      [{ provider: 'unknown-provider' }, AUTONOMY_ENVELOPE_DENIAL_CODES.PROVIDER_OUTSIDE_SCOPE],
      [{ provider: 'openai', model: 'unknown-model' }, AUTONOMY_ENVELOPE_DENIAL_CODES.MODEL_OUTSIDE_SCOPE],
      [{ side_effect_class: 'protected-external-write' }, AUTONOMY_ENVELOPE_DENIAL_CODES.SIDE_EFFECT_OUTSIDE_SCOPE],
    ];
    for (const [required, denialCode] of cases) {
      const result = await verifyAutonomyEnvelope({
        instanceRoot: fx.instanceRoot,
        client_id: fx.client_id,
        envelope,
        required,
        now: () => NOW,
      });
      assert.equal(result.verified, false);
      assert.equal(result.denialCode, denialCode);
    }
  } finally {
    await fx.dispose();
  }
});

test('P9-WU1 rejects copied or expanded envelopes as non-canonical authority', async () => {
  const fx = await fixture();
  try {
    const envelope = await issueValid(fx);
    const expanded = {
      ...envelope,
      permitted_capabilities: [...envelope.permitted_capabilities, 'execution.unbounded'],
    };
    const verification = await verifyAutonomyEnvelope({
      instanceRoot: fx.instanceRoot,
      client_id: fx.client_id,
      envelope: expanded,
      now: () => NOW,
    });
    assert.equal(verification.verified, false);
    assert.equal(verification.denialCode, AUTONOMY_ENVELOPE_DENIAL_CODES.FABRICATED_ENVELOPE);
    assert.equal(isCanonicalAutonomyEnvelope(expanded), false);
  } finally {
    await fx.dispose();
  }
});

test('P9-WU1 represents limits without synthesizing monetary pricing evidence', async () => {
  const fx = await fixture();
  try {
    const envelope = await issueValid(fx, { budget_limits: undefined });
    assert.equal(envelope.budget_limits, null);
    assert.deepEqual(envelope.usage_limits, { max_invocations: 12, max_total_tokens: 100000 });

    await assert.rejects(
      () => issueValid(fx, {
        budget_limits: { max_monetary_cost: 25, currency: 'USD' },
      }),
      { code: AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE },
    );
  } finally {
    await fx.dispose();
  }
});
