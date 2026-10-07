import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createJob, correlateJobExecution, transitionJobStatus } from '../../src/agency-operations/jobControl.js';
import { getCostUsageForJob } from '../../src/agency-operations/operatorControl.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork, transitionWork } from '../../src/product-operations/workModel.js';
import { claimExecution, completeExecution, startExecutionAttempt } from '../../src/runtime/execution-journal.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  AUTONOMY_ENVELOPE_ERROR_CODES,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import { decideGovernedContinuation, GOVERNED_CONTINUATION_DECISIONS } from '../../src/governed-autonomy/governed-continuation.js';
import { evaluateResourceEnforcement, RESOURCE_ENFORCEMENT_OUTCOMES } from '../../src/governed-autonomy/resource-enforcement.js';

const NOW = '2026-09-28T16:30:00.000Z';
const BEFORE = '2026-09-28T15:30:00.000Z';
const AFTER = '2026-09-28T18:30:00.000Z';

async function fixture() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p9wu4-'));
  const identity = buildClientIdentity({ client: { name: 'P9 WU4 Client' }, now: () => NOW });
  await writeClientIdentity(instanceRoot, identity, { now: () => NOW });
  const intake = buildIntakeRunRecord({ started_at: NOW, finished_at: NOW, status: 'ok', declarations: [], results: [], summary: null, schema_version: 1, record_version: 1 });
  assert.equal(intake.ok, true);
  const historyDir = join(instanceRoot, 'intake', 'history');
  await mkdir(historyDir, { recursive: true });
  await writeFile(join(historyDir, deriveIntakeRunFilename(intake.record)), `${JSON.stringify(intake.record, null, 2)}\n`);
  let work = await createWork(instanceRoot, { workId: 'p9-wu4-work', title: 'P9 WU4' }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => NOW });
  let job = await createJob(instanceRoot, { job_id: 'p9-wu4-job', client_id: identity.slug, intake_run_id: intake.record.run_id, work_id: work.workId }, { now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => NOW });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });
  const fx = { instanceRoot, client_id: identity.slug, work, job, dispose: () => rm(instanceRoot, { recursive: true, force: true }) };

  const deliverable = await createDeliverable(instanceRoot, { id: 'p9-wu4-authority', type: 'governance', state: 'draft', created_at: BEFORE, payload_ref: 'inline://p9-wu4-authority', workId: work.workId, content: 'authorize envelope', origin: { kind: 'MANUAL' } });
  const review = await createReview(instanceRoot, { id: 'p9-wu4-authority-review', deliverableId: deliverable.id, deliverableContentIdentity: deliverable.content_identity, deliverableRevision: deliverable.revision, outcome: 'ACCEPT', criteria: [{ id: 'p9-wu4-authority' }], findings: [], evaluator: { kind: 'human', ref: 'workspace-owner' } });
  const protectedOperationRef = { operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION, scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE, deliverableId: deliverable.id, reviewRequired: true, humanRequired: true };
  fx.authority = await evaluateExecutionAuthorization({ instanceRoot, workId: work.workId, protectedOperationRef, readinessProjection: Object.freeze({ schemaVersion: 1, workId: work.workId, status: 'READY' }), readinessRef: 'readiness:p9-wu4', reviewRef: review.id, humanGateProvenanceRef: 'human-gate:workspace-owner', trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }) });
  assert.equal(fx.authority.allowed, true);
  return fx;
}

async function envelope(fx, { usage_limits, budget_limits, id = `env-${Math.random()}` } = {}) {
  return issueAutonomyEnvelope({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, authority: fx.authority, envelope: {
    envelope_id: id, envelope_version: 1, client_id: fx.client_id,
    permitted_capabilities: ['execution.continue'], permitted_actions: ['advance-step'],
    provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }], side_effect_classes: ['read-only'],
    valid_from: BEFORE, expires_at: AFTER, usage_limits, budget_limits, stop_conditions: ['operator-stop'],
  }, now: () => NOW });
}

async function execution(fx, id, providerExecution = null) {
  const claim = await claimExecution({ instanceRoot: fx.instanceRoot, request: {
    interface_version: 'test/v1', execution_identity: { execution_id: id, build_ref: `build:${id}`, work_id: fx.work.workId, work_revision: fx.work.revision },
    client_identity: { client_slug: fx.client_id }, admission_proof: { authorization_evidence_ref: `auth:${id}`, admission_marker: `admit:${id}`, correlation_key: `corr:${id}` },
    execution_binding: { executor: 'test-executor', adapter: null }, session_requirement: { session_correlation: `session:${id}` }, retry_correlation: { idempotency_key: `idem:${id}` },
  }, now: () => NOW });
  await correlateJobExecution(fx.instanceRoot, fx.job.job_id, id, { client_id: fx.client_id, now: () => NOW });
  if (providerExecution) {
    await startExecutionAttempt({ instanceRoot: fx.instanceRoot, executionId: id, now: () => NOW });
    await completeExecution({ instanceRoot: fx.instanceRoot, executionId: id, resultSnapshot: { providerExecution }, now: () => NOW });
  }
  return claim.record;
}

function provider(ref, { input = 10, output = 5, attempts = 1, duration = 50, monetary, pricing } = {}) {
  return { provider: 'openai', model: 'gpt-5.6-sol', invocation_ref: ref, duration_ms: duration, attempts,
    usage: { input_tokens: input, output_tokens: output, total_tokens: input + output },
    ...(monetary === undefined ? {} : { monetary_cost: monetary, pricing_evidence: pricing }) };
}

async function evalResource(fx, env) {
  return evaluateResourceEnforcement({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: env, job_id: fx.job.job_id, now: () => NOW });
}

test('P9-WU4 distinguishes no limit, within, reached and exceeded using authoritative usage', async () => {
  const fx = await fixture();
  try {
    await execution(fx, 'usage-a', provider('inv-a', { input: 20, output: 10 }));
    assert.equal((await evalResource(fx, await envelope(fx, { id: 'none' }))).outcome, RESOURCE_ENFORCEMENT_OUTCOMES.WITHIN_LIMITS);
    assert.equal((await evalResource(fx, await envelope(fx, { id: 'within', usage_limits: { max_invocations: 2, max_total_tokens: 31 } }))).outcome, RESOURCE_ENFORCEMENT_OUTCOMES.WITHIN_LIMITS);
    assert.equal((await evalResource(fx, await envelope(fx, { id: 'reached', usage_limits: { max_invocations: 1 } }))).outcome, RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_REACHED);
    assert.equal((await evalResource(fx, await envelope(fx, { id: 'exceeded', usage_limits: { max_total_tokens: 29 } }))).outcome, RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_EXCEEDED);
  } finally { await fx.dispose(); }
});

test('P9-WU4 enforces invocation, token, runtime/provider attempt and elapsed limits; zero invocations are known zero', async () => {
  const fx = await fixture();
  try {
    let result = await evalResource(fx, await envelope(fx, { id: 'zero', usage_limits: { max_total_tokens: 1, max_provider_attempts: 1, max_elapsed_ms: 1 } }));
    assert.equal(result.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.WITHIN_LIMITS);
    await execution(fx, 'usage-b', provider('inv-b', { input: 40, output: 10, attempts: 2, duration: 75 }));
    result = await evalResource(fx, await envelope(fx, { id: 'all-limits', usage_limits: { max_invocations: 1, max_input_tokens: 40, max_output_tokens: 10, max_total_tokens: 50, max_runtime_attempts: 1, max_provider_attempts: 2, max_elapsed_ms: 75 } }));
    assert.equal(result.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.LIMIT_REACHED);
    assert.equal(result.checks.every(({ state }) => state === 'REACHED'), true);
  } finally { await fx.dispose(); }
});

test('P9-WU4 aggregates executions without double counting repeated canonical invocation evidence', async () => {
  const fx = await fixture();
  try {
    const shared = provider('same-invocation', { input: 12, output: 3, attempts: 1, duration: 20 });
    await execution(fx, 'usage-c1', shared);
    await execution(fx, 'usage-c2', shared);
    const projection = await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id });
    assert.equal(projection.aggregation.execution_count, 2);
    assert.equal(projection.aggregation.invocation_count, 1);
    assert.deepEqual(projection.aggregation.usage, { input_tokens: 12, output_tokens: 3, total_tokens: 15 });
  } finally { await fx.dispose(); }
});

test('P9-WU4 fails closed for wrong client, malformed limits and mutated/reset envelope authority', async () => {
  const fx = await fixture();
  try {
    const env = await envelope(fx, { id: 'bound', usage_limits: { max_invocations: 2 } });
    const wrong = await evaluateResourceEnforcement({ instanceRoot: fx.instanceRoot, client_id: 'wrong-client', envelope: env, job_id: fx.job.job_id, now: () => NOW });
    assert.equal(wrong.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.DENY);
    await assert.rejects(() => envelope(fx, { id: 'bad-limit', usage_limits: { max_invocations: -1 } }), (error) => error.code === AUTONOMY_ENVELOPE_ERROR_CODES.INVALID_ENVELOPE);
    const tampered = { ...env, usage_limits: { max_invocations: 999 } };
    const reset = await evalResource(fx, tampered);
    assert.equal(reset.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.DENY);
  } finally { await fx.dispose(); }
});

test('P9-WU4 enforces monetary budget only with complete matching pricing evidence', async () => {
  const fx = await fixture();
  try {
    const budget = { max_monetary_cost: 5, currency: 'USD', pricing_evidence_ref: 'pricing:approved' };
    await execution(fx, 'money-a', provider('money-inv-a', { monetary: 2.5, pricing: { ref: 'pricing:approved', currency: 'USD', complete: true } }));
    let result = await evalResource(fx, await envelope(fx, { id: 'money-valid', budget_limits: budget }));
    assert.equal(result.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.WITHIN_LIMITS);
    assert.equal(result.evidence.usage_projection.aggregation.monetary_cost, 2.5);

    const fxMissing = await fixture();
    try {
      await execution(fxMissing, 'money-missing', provider('money-inv-missing'));
      result = await evalResource(fxMissing, await envelope(fxMissing, { id: 'money-no-price', budget_limits: budget }));
      assert.equal(result.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.UNKNOWN_EVIDENCE);
      assert.equal(result.evidence.usage_projection.aggregation.monetary_cost, null);
    } finally { await fxMissing.dispose(); }

    await execution(fx, 'money-unpriced', provider('money-inv-unpriced'));
    result = await evalResource(fx, await envelope(fx, { id: 'money-partial', budget_limits: budget }));
    assert.equal(result.outcome, RESOURCE_ENFORCEMENT_OUTCOMES.UNKNOWN_EVIDENCE);
    assert.equal(result.evidence.usage_projection.aggregation.pricing_coverage, 'partial');
  } finally { await fx.dispose(); }
});

test('P9-WU4 blocks governed continuation at a reached limit without granting approval and leaves P8 records unchanged', async () => {
  const fx = await fixture();
  try {
    const active = await execution(fx, 'continue-active');
    await execution(fx, 'continue-usage', provider('continue-inv'));
    const env = await envelope(fx, { id: 'continue-limit', usage_limits: { max_invocations: 1 } });
    const before = JSON.stringify(await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id }));
    const decision = await decideGovernedContinuation({ instanceRoot: fx.instanceRoot, client_id: fx.client_id, envelope: env, job_id: fx.job.job_id, execution_id: active.execution_id,
      requested: { capability: 'execution.continue', action: 'advance-step', provider: 'openai', model: 'gpt-5.6-sol', side_effect_class: 'read-only' }, now: () => NOW });
    assert.equal(decision.decision, GOVERNED_CONTINUATION_DECISIONS.ESCALATE);
    assert.equal(decision.authority_granted, false);
    assert.equal(JSON.stringify(await getCostUsageForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.client_id })), before);
  } finally { await fx.dispose(); }
});
