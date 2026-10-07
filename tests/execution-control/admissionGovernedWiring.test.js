import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ADMISSION_ERROR_CODES,
  admitAndExecute,
} from '../../src/execution-control/admission/admission-composer.js';
import {
  createJob,
  getJob,
  transitionJobStatus,
} from '../../src/agency-operations/jobControl.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../src/governed-autonomy/autonomy-envelope.js';
import { listAutonomyAuditRecordsForJob } from '../../src/governed-autonomy/autonomy-audit-store.js';
import { evaluateExecutionAuthorization } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../src/intake/intakeHistory.js';
import { createDeliverable, listDeliverables } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork, transitionWork } from '../../src/product-operations/workModel.js';
import { readExecutionRecord } from '../../src/runtime/execution-journal.js';

const BEFORE = '2026-09-29T10:00:00.000Z';
const NOW = '2026-09-29T12:00:00.000Z';
const AFTER = '2026-09-29T14:00:00.000Z';

async function canonicalAuthorization(fx, {
  operationId,
  scope,
  deliverableId,
}) {
  const deliverable = await createDeliverable(fx.instanceRoot, {
    id: deliverableId,
    type: 'governance',
    state: 'draft',
    created_at: BEFORE,
    payload_ref: `inline://${deliverableId}`,
    workId: fx.work.workId,
    content: `authorize ${operationId}`,
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(fx.instanceRoot, {
    id: `${deliverableId}-review`,
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: `${deliverableId}-criterion` }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const protectedOperationRef = {
    operationId,
    scope,
    deliverableId: deliverable.id,
    reviewRequired: true,
    humanRequired: true,
  };
  const authorization = await evaluateExecutionAuthorization({
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    protectedOperationRef,
    readinessProjection: Object.freeze({
      schemaVersion: 1,
      workId: fx.work.workId,
      status: 'READY',
    }),
    readinessRef: `readiness:${deliverableId}`,
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
  assert.equal(authorization.allowed, true);
  return authorization;
}

async function fixture({
  name = 'P9 WU4 Wiring Client',
  envelopeOverrides = {},
} = {}) {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p9wu4-wiring-'));
  await writeFile(join(instanceRoot, 'instance.json'), JSON.stringify({ schemaVersion: 1 }));
  const identity = buildClientIdentity({ client: { name }, now: () => BEFORE });
  await writeClientIdentity(instanceRoot, identity, { now: () => BEFORE });

  const intakeBuild = buildIntakeRunRecord({
    started_at: BEFORE,
    finished_at: BEFORE,
    status: 'ok',
    declarations: [],
    results: [],
    summary: null,
    schema_version: 1,
    record_version: 1,
  });
  assert.equal(intakeBuild.ok, true);
  const historyDir = join(instanceRoot, 'intake', 'history');
  await mkdir(historyDir, { recursive: true });
  await writeFile(
    join(historyDir, deriveIntakeRunFilename(intakeBuild.record)),
    `${JSON.stringify(intakeBuild.record, null, 2)}\n`,
    'utf8',
  );

  let work = await createWork(instanceRoot, { title: 'Governed production execution' }, { now: () => BEFORE });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => BEFORE });

  let job = await createJob(instanceRoot, {
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => BEFORE });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => BEFORE });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => NOW });

  const fx = {
    instanceRoot,
    clientSlug: identity.slug,
    work,
    job,
    dispose: () => rm(instanceRoot, { recursive: true, force: true }),
  };

  fx.admissionAuthorization = await canonicalAuthorization(fx, {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId: 'p9-wu4-admission-authority',
  });
  const envelopeAuthority = await canonicalAuthorization(fx, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: 'p9-wu4-envelope-authority',
  });
  fx.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: envelopeAuthority,
    envelope: {
      envelope_id: 'p9-wu4-production-envelope',
      envelope_version: 1,
      client_id: identity.slug,
      permitted_capabilities: ['execution.continue'],
      permitted_actions: ['advance-step'],
      provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }],
      side_effect_classes: ['read-only'],
      valid_from: BEFORE,
      expires_at: AFTER,
      usage_limits: { max_invocations: 10, max_total_tokens: 10000 },
      stop_conditions: ['operator-stop'],
      ...envelopeOverrides,
    },
    now: NOW,
  });
  return fx;
}

function requested() {
  return {
    capability: 'execution.continue',
    action: 'advance-step',
    provider: 'openai',
    model: 'gpt-5.6-sol',
    side_effect_class: 'read-only',
  };
}

function admissionArgs(fx, governedAutonomy = undefined) {
  return {
    instanceRoot: fx.instanceRoot,
    workId: fx.work.workId,
    clientSlug: fx.clientSlug,
    resolverRequest: { artifact_targets: [], context_requirements: [] },
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    authorizationProvider: async () => fx.admissionAuthorization,
    now: NOW,
    ...(governedAutonomy === undefined ? {} : { governedAutonomy }),
  };
}

function governedArgs(fx, overrides = {}) {
  return {
    envelope: fx.envelope,
    job_id: fx.job.job_id,
    requested: requested(),
    ...overrides,
  };
}

async function runtimeBuilds(fx) {
  const deliverables = await listDeliverables(fx.instanceRoot, { filters: { workId: fx.work.workId } });
  return deliverables.filter((item) => item.origin?.kind === 'RUNTIME_BUILD');
}

async function assertNoRuntimeAttempt(fx) {
  assert.equal((await runtimeBuilds(fx)).length, 0);
  const job = await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.clientSlug });
  for (const correlation of job.execution_correlations) {
    const execution = await readExecutionRecord(fx.instanceRoot, correlation.execution_id);
    assert.equal(execution.attempts.length, 0);
    assert.equal(execution.phase, 'claimed');
  }
}

async function expectGovernedBlock(fx, governedAutonomy, argsOverrides = {}) {
  await assert.rejects(
    () => admitAndExecute({ ...admissionArgs(fx, governedAutonomy), ...argsOverrides }),
    (error) => error.code === ADMISSION_ERROR_CODES.GOVERNED_AUTONOMY_BLOCKED,
  );
  await assertNoRuntimeAttempt(fx);
}

test('P9-WU4 production wiring: governed ALLOW persists audit and reaches Runtime', async () => {
  const fx = await fixture();
  try {
    const out = await admitAndExecute(admissionArgs(fx, governedArgs(fx)));
    assert.equal(out.result.status, 'completed');
    assert.equal((await runtimeBuilds(fx)).length, 1);
    const audit = await listAutonomyAuditRecordsForJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.clientSlug });
    assert.ok(audit.some((record) => record.event_type === 'CONTINUATION_DECIDED' && record.outcome === 'CONTINUE'));
  } finally {
    await fx.dispose();
  }
});

test('P9-WU4 production wiring: BLOCK/STOP does not reach Runtime', async () => {
  const fx = await fixture();
  try {
    await expectGovernedBlock(fx, governedArgs(fx, { triggered_stop_conditions: ['operator-stop'] }));
  } finally {
    await fx.dispose();
  }
});

test('P9-WU4 production wiring: missing or stale autonomy envelope blocks', async () => {
  const missing = await fixture({ name: 'P9 Missing Envelope Client' });
  try {
    await expectGovernedBlock(missing, governedArgs(missing, { envelope: null }));
  } finally {
    await missing.dispose();
  }

  const stale = await fixture({ name: 'P9 Stale Envelope Client' });
  try {
    await expectGovernedBlock(stale, governedArgs(stale), { now: AFTER });
  } finally {
    await stale.dispose();
  }
});

test('P9-WU4 production wiring: resource limit violation blocks Runtime', async () => {
  const fx = await fixture({ envelopeOverrides: { usage_limits: { max_invocations: 0 } } });
  try {
    await expectGovernedBlock(fx, governedArgs(fx));
  } finally {
    await fx.dispose();
  }
});

test('P9-WU4 production wiring: provider/model enforcement failure blocks Runtime', async () => {
  const fx = await fixture();
  try {
    const providerWithoutModel = requested();
    delete providerWithoutModel.model;
    await expectGovernedBlock(fx, governedArgs(fx, { requested: providerWithoutModel }));
  } finally {
    await fx.dispose();
  }
});

test('P9-WU4 production wiring: interruption control blocks Runtime', async () => {
  const fx = await fixture();
  try {
    await expectGovernedBlock(fx, governedArgs(fx, { triggered_stop_conditions: ['operator-stop'] }));
  } finally {
    await fx.dispose();
  }
});

test('P9-WU4 production wiring: audit persistence is mandatory before Runtime', async () => {
  const fx = await fixture();
  try {
    const recordsDir = join(fx.instanceRoot, 'records');
    await mkdir(recordsDir, { recursive: true });
    await writeFile(join(recordsDir, 'governed-autonomy'), 'blocks audit directory creation\n', 'utf8');
    await expectGovernedBlock(fx, governedArgs(fx));
  } finally {
    await fx.dispose();
  }
});

test('P9-WU4 production wiring: cross-client autonomy envelope blocks Runtime', async () => {
  const fx = await fixture({ name: 'P9 Client Isolation A' });
  const other = await fixture({ name: 'P9 Client Isolation B' });
  try {
    await expectGovernedBlock(fx, governedArgs(fx, { envelope: other.envelope }));
  } finally {
    await fx.dispose();
    await other.dispose();
  }
});

test('P9-WU4 production wiring: existing non-autonomous admission path remains compatible', async () => {
  const fx = await fixture();
  try {
    const out = await admitAndExecute(admissionArgs(fx));
    assert.equal(out.result.status, 'completed');
    assert.equal((await runtimeBuilds(fx)).length, 1);
    const job = await getJob(fx.instanceRoot, fx.job.job_id, { client_id: fx.clientSlug });
    assert.equal(job.execution_correlations.length, 0, 'non-autonomous admission does not pre-claim/correlate governed execution');
  } finally {
    await fx.dispose();
  }
});
