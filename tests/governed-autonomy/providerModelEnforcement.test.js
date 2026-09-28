import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createJob, correlateJobExecution, transitionJobStatus } from '../../src/agency-operations/jobControl.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import {
  GOVERNED_CONTINUATION_DECISIONS,
  GOVERNED_CONTINUATION_REASON_CODES,
  decideGovernedContinuation,
} from '../../src/governed-autonomy/governed-continuation.js';
import {
  PROVIDER_MODEL_ENFORCEMENT_OUTCOMES,
  PROVIDER_MODEL_ENFORCEMENT_REASON_CODES,
  evaluateProviderModelEnforcement,
} from '../../src/governed-autonomy/provider-model-enforcement.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork, transitionWork } from '../../src/product-operations/workModel.js';
import {
  claimExecution,
  readExecutionRecord,
  recordExecutionFailure,
  startExecutionAttempt,
} from '../../src/runtime/execution-journal.js';

const NOW = '2026-09-28T16:30:00.000Z';
const BEFORE = '2026-09-28T15:30:00.000Z';
const AFTER = '2026-09-28T18:30:00.000Z';

async function fixture() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p9wu5-'));
  const identity = buildClientIdentity({ client: { name: 'P9 WU5 Client' }, now: () => NOW });
  await writeClientIdentity(instanceRoot, identity, { now: () => NOW });
  const intake = buildIntakeRunRecord({ started_at: NOW, finished_at: NOW, status: 'ok', declarations: [], results: [], summary: null, schema_version: 1, record_version: 1 });
  assert.equal(intake.ok, true);
  const historyDir = join(instanceRoot, 'intake', 'history');
  await mkdir(historyDir, { recursive: true });
  await writeFile(join(historyDir, deriveIntakeRunFilename(intake.record)), `${JSON.stringify(intake.record, null, 2)}\n`);

  let work = await createWork(instanceRoot, { workId: 'p9-wu5-work', title: 'P9 WU5' }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => NOW });
  let job = await createJob(instanceRoot, { job_id: 'p9-wu5-job', client_id: identity.slug, intake_run_id: intake.record.run_id, work_id: work.workId }, { now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });

  const deliverable = await createDeliverable(instanceRoot, { id: 'p9-wu5-authority', type: 'governance', state: 'draft', created_at: BEFORE, payload_ref: 'inline://p9-wu5-authority', workId: work.workId, content: 'authorize envelope', origin: { kind: 'MANUAL' } });
  const review = await createReview(instanceRoot, { id: 'p9-wu5-authority-review', deliverableId: deliverable.id, deliverableContentIdentity: deliverable.content_identity, deliverableRevision: deliverable.revision, outcome: 'ACCEPT', criteria: [{ id: 'p9-wu5-authority' }], findings: [], evaluator: { kind: 'human', ref: 'workspace-owner' } });
  const protectedOperationRef = { operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION, scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE, deliverableId: deliverable.id, reviewRequired: true, humanRequired: true };
  const authority = await evaluateExecutionAuthorization({ instanceRoot, workId: work.workId, protectedOperationRef, readinessProjection: Object.freeze({ schemaVersion: 1, workId: work.workId, status: 'READY' }), readinessRef: 'readiness:p9-wu5', reviewRef: review.id, humanGateProvenanceRef: 'human-gate:workspace-owner', trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }) });
  assert.equal(authority.allowed, true);

  const envelope = await issueAutonomyEnvelope({ instanceRoot, client_id: identity.slug, authority, envelope: {
    envelope_id: 'p9-wu5-envelope', envelope_version: 1, client_id: identity.slug,
    permitted_capabilities: ['execution.continue'], permitted_actions: ['advance-step'],
    provider_constraints: [
      { provider: 'openai', models: ['gpt-5.6-sol', 'gpt-5.6-luna'] },
      { provider: 'anthropic', models: ['claude-sonnet'] },
    ],
    side_effect_classes: ['read-only'], valid_from: BEFORE, expires_at: AFTER,
    usage_limits: { max_invocations: 100 }, stop_conditions: ['operator-stop'],
  }, now: () => NOW });

  const claim = await claimExecution({ instanceRoot, request: {
    interface_version: 'test/v1', execution_identity: { execution_id: 'exec-p9-wu5', build_ref: 'build:p9-wu5', work_id: work.workId, work_revision: work.revision },
    client_identity: { client_slug: identity.slug }, admission_proof: { authorization_evidence_ref: 'auth:p9-wu5', admission_marker: 'admit:p9-wu5', correlation_key: 'corr:p9-wu5' },
    execution_binding: { executor: 'test-executor', adapter: null }, session_requirement: { session_correlation: 'session:p9-wu5' }, retry_correlation: { idempotency_key: 'idem:p9-wu5' },
  }, now: () => NOW });
  job = await correlateJobExecution(instanceRoot, job.job_id, claim.record.execution_id, { client_id: identity.slug, now: () => NOW });

  return { instanceRoot, client_id: identity.slug, work, job, execution: claim.record, envelope, dispose: () => rm(instanceRoot, { recursive: true, force: true }) };
}

function pair(provider = 'openai', model = 'gpt-5.6-sol') {
  return { provider, model };
}

async function evaluate(fx, requested = pair(), overrides = {}) {
  return evaluateProviderModelEnforcement({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: fx.envelope, execution_id: fx.execution.execution_id, requested, now: () => NOW, ...overrides });
}

async function seedRetryEvidence(fx, provider = 'openai', model = 'gpt-5.6-sol') {
  await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId: fx.execution.execution_id, now: () => NOW });
  await recordExecutionFailure({
    instanceRoot: fx.instanceRoot,
    executionId: fx.execution.execution_id,
    failure: { failure_code: 'PROVIDER_FAILURE', stage: 'provider' },
    retryable: true,
    resultSnapshot: { providerExecution: { provider, model, invocation_ref: 'inv-wu5', attempts: 1 } },
    now: () => NOW,
  });
}

test('P9-WU5 allows only an explicit provider/model pair inside the canonical envelope', async () => {
  const fx = await fixture();
  try {
    const result = await evaluate(fx);
    assert.equal(result.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.ALLOWED);
    assert.equal(result.reason_code, PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.ALLOWED);
    assert.equal(result.authority_granted, false);
    assert.equal(Object.isFrozen(result), true);
    assert.equal(Object.isFrozen(result.evidence), true);
  } finally { await fx.dispose(); }
});

test('P9-WU5 denies unauthorized provider, model, pair, missing identity, wrong client and expired authority', async () => {
  const fx = await fixture();
  try {
    for (const requested of [
      pair('google', 'gemini'),
      pair('openai', 'unknown-model'),
      pair('anthropic', 'gpt-5.6-sol'),
      { provider: 'openai' },
      { model: 'gpt-5.6-sol' },
    ]) {
      assert.equal((await evaluate(fx, requested)).outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
    }
    assert.equal((await evaluate(fx, pair(), { client_id: 'wrong-client' })).outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
    assert.equal((await evaluate(fx, pair(), { now: () => AFTER })).outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
  } finally { await fx.dispose(); }
});

test('P9-WU5 rejects copied/expanded or mutated provider authority', async () => {
  const fx = await fixture();
  try {
    const copied = { ...fx.envelope, provider_constraints: [...fx.envelope.provider_constraints, { provider: 'google', models: ['gemini'] }] };
    const result = await evaluateProviderModelEnforcement({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: copied, execution_id: fx.execution.execution_id, requested: pair('google', 'gemini'), now: () => NOW });
    assert.equal(result.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
    assert.equal(result.reason_code, PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.ENVELOPE_DENIED);
  } finally { await fx.dispose(); }
});

test('P9-WU5 preserves retry continuity for same pair and denies provider/model switches or silent fallback', async () => {
  const fx = await fixture();
  try {
    await seedRetryEvidence(fx);
    const same = await evaluate(fx, pair());
    assert.equal(same.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.ALLOWED);
    assert.equal(same.evidence.continuity.idempotency_key, 'idem:p9-wu5');

    const providerSwitch = await evaluate(fx, pair('anthropic', 'claude-sonnet'));
    assert.equal(providerSwitch.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
    assert.equal(providerSwitch.reason_code, PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.PROVIDER_SUBSTITUTION);

    const modelSwitch = await evaluate(fx, pair('openai', 'gpt-5.6-luna'));
    assert.equal(modelSwitch.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
    assert.equal(modelSwitch.reason_code, PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.MODEL_SUBSTITUTION);
  } finally { await fx.dispose(); }
});

test('P9-WU5 fails closed for conflicting provider/model evidence', async () => {
  const fx = await fixture();
  try {
    await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId: fx.execution.execution_id, now: () => NOW });
    await recordExecutionFailure({ instanceRoot: fx.instanceRoot, executionId: fx.execution.execution_id, failure: { failure_code: 'X' }, retryable: true,
      resultSnapshot: {
        providerExecution: { provider: 'openai', model: 'gpt-5.6-sol', invocation_ref: 'a', attempts: 1 },
        provider_execution: { provider: 'anthropic', model: 'claude-sonnet', invocation_ref: 'b', attempts: 1 },
      }, now: () => NOW });
    const result = await evaluate(fx);
    assert.equal(result.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.DENY);
    assert.equal(result.reason_code, PROVIDER_MODEL_ENFORCEMENT_REASON_CODES.EVIDENCE_CONFLICT);
  } finally { await fx.dispose(); }
});

test('P9-WU5 remains independent from budget authority and does not mutate source records or invoke providers', async () => {
  const fx = await fixture();
  try {
    const beforeExecution = await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id);
    const beforeEnvelope = JSON.stringify(fx.envelope);
    const result = await evaluate(fx);
    const afterExecution = await readExecutionRecord(fx.instanceRoot, fx.execution.execution_id);
    assert.equal(result.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.ALLOWED);
    assert.deepEqual(afterExecution, beforeExecution);
    assert.equal(JSON.stringify(fx.envelope), beforeEnvelope);
    assert.equal(Object.hasOwn(result, 'monetary_cost'), false);
  } finally { await fx.dispose(); }
});

test('P9-WU5 is a separate prerequisite for governed CONTINUE and Human Action cannot authorize another pair', async () => {
  const fx = await fixture();
  try {
    const allowed = await decideGovernedContinuation({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: fx.envelope, job_id: fx.job.job_id, execution_id: fx.execution.execution_id,
      requested: { capability: 'execution.continue', action: 'advance-step', provider: 'openai', model: 'gpt-5.6-sol', side_effect_class: 'read-only' }, now: () => NOW });
    assert.equal(allowed.decision, GOVERNED_CONTINUATION_DECISIONS.CONTINUE);
    assert.equal(allowed.evidence.provider_model_enforcement.outcome, PROVIDER_MODEL_ENFORCEMENT_OUTCOMES.ALLOWED);

    const denied = await decideGovernedContinuation({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: fx.envelope, job_id: fx.job.job_id, execution_id: fx.execution.execution_id,
      requested: { capability: 'execution.continue', action: 'advance-step', provider: 'google', model: 'gemini', side_effect_class: 'read-only' }, human_action_refs: ['human-action:complete'], now: () => NOW });
    assert.equal(denied.decision, GOVERNED_CONTINUATION_DECISIONS.DENY);
    assert.equal(denied.reason_code, GOVERNED_CONTINUATION_REASON_CODES.ENVELOPE_DENIED);
  } finally { await fx.dispose(); }
});
