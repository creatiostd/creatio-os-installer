import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createJob, transitionJobStatus } from '../../../src/agency-operations/jobControl.js';
import {
  AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
  AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
  issueAutonomyEnvelope,
} from '../../../src/governed-autonomy/autonomy-envelope.js';
import { evaluateExecutionAuthorization } from '../../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../../src/lib/clientIdentity.js';
import { buildIntakeRunRecord, deriveIntakeRunFilename } from '../../../src/intake/intakeHistory.js';
import { createDeliverable } from '../../../src/product-operations/deliverableModel.js';
import { createReview } from '../../../src/product-operations/reviewModel.js';
import { createWork, transitionWork } from '../../../src/product-operations/workModel.js';

const DEFAULT_BEFORE = '2026-09-29T10:00:00.000Z';
const DEFAULT_NOW = '2026-09-29T12:00:00.000Z';
const DEFAULT_AFTER = '2026-09-29T14:00:00.000Z';

async function canonicalAuthorization(context, { operationId, scope, deliverableId }) {
  const deliverable = await createDeliverable(context.instanceRoot, {
    id: deliverableId,
    type: 'governance',
    state: 'draft',
    created_at: context.before,
    payload_ref: `inline://${deliverableId}`,
    workId: context.work.workId,
    content: `authorize ${operationId}`,
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(context.instanceRoot, {
    id: `${deliverableId}-review`,
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: `${deliverableId}-criterion` }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  return evaluateExecutionAuthorization({
    instanceRoot: context.instanceRoot,
    workId: context.work.workId,
    protectedOperationRef: {
      operationId,
      scope,
      deliverableId: deliverable.id,
      reviewRequired: true,
      humanRequired: true,
    },
    readinessProjection: Object.freeze({
      schemaVersion: 1,
      workId: context.work.workId,
      status: 'READY',
    }),
    readinessRef: `readiness:${deliverableId}`,
    reviewRef: review.id,
    humanGateProvenanceRef: 'human-gate:workspace-owner',
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({ verified: true, provenanceRef }),
  });
}

export async function createGovernedLocalFsTestContext({
  clientName = 'Pilot Client',
  prefix = 'p10-local-fs-test',
  workId = null,
  before = DEFAULT_BEFORE,
  now = DEFAULT_NOW,
  after = DEFAULT_AFTER,
} = {}) {
  const instanceRoot = await mkdtemp(join(tmpdir(), `${prefix}-instance-`));
  await writeFile(join(instanceRoot, 'instance.json'), JSON.stringify({ schemaVersion: 1 }));

  const identity = buildClientIdentity({ client: { name: clientName }, now: () => before });
  await writeClientIdentity(instanceRoot, identity, { now: () => before });

  const intakeBuild = buildIntakeRunRecord({
    started_at: before,
    finished_at: before,
    status: 'ok',
    declarations: [],
    results: [],
    summary: null,
    schema_version: 1,
    record_version: 1,
  });
  if (!intakeBuild.ok) throw new Error('Failed to build governed local-fs test intake record');
  const historyDir = join(instanceRoot, 'intake', 'history');
  await mkdir(historyDir, { recursive: true });
  await writeFile(
    join(historyDir, deriveIntakeRunFilename(intakeBuild.record)),
    `${JSON.stringify(intakeBuild.record, null, 2)}\n`,
    'utf8',
  );

  let work = await createWork(instanceRoot, {
    title: `${prefix} governed local-fs`,
    ...(workId ? { workId } : {}),
  }, { now: () => before });
  work = await transitionWork(instanceRoot, work.workId, 'active', { now: () => before });
  let job = await createJob(instanceRoot, {
    client_id: identity.slug,
    intake_run_id: intakeBuild.record.run_id,
    work_id: work.workId,
  }, { now: () => before });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'scheduled', { client_id: identity.slug, now: () => before });
  job = await transitionJobStatus(instanceRoot, job.job_id, 'running', { client_id: identity.slug, now: () => now });

  const context = { instanceRoot, identity, work, job, before, now, after };
  context.prefix = prefix;
  context.invocationSequence = 0;
  context.evidenceRoot = join(
    instanceRoot,
    'records',
    'evidence',
    'connectors',
    'local-fs',
    identity.slug,
    work.workId,
  );
  context.admissionAuthorization = await canonicalAuthorization(context, {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId: `${prefix}-admission-authority`,
  });
  context.envelopeAuthority = await canonicalAuthorization(context, {
    operationId: AUTONOMY_ENVELOPE_AUTHORIZATION_OPERATION,
    scope: AUTONOMY_ENVELOPE_AUTHORIZATION_SCOPE,
    deliverableId: `${prefix}-envelope-authority`,
  });
  context.envelope = await issueAutonomyEnvelope({
    instanceRoot,
    client_id: identity.slug,
    authority: context.envelopeAuthority,
    envelope: {
      envelope_id: `${prefix}-production-envelope`,
      envelope_version: 1,
      client_id: identity.slug,
      permitted_capabilities: ['execution.continue'],
      permitted_actions: ['advance-step'],
      provider_constraints: [{ provider: 'openai', models: ['gpt-5.6-sol'] }],
      side_effect_classes: ['read-only'],
      valid_from: before,
      expires_at: after,
      usage_limits: { max_invocations: 1000, max_total_tokens: 1000000 },
      stop_conditions: ['operator-stop'],
    },
    now,
  });

  context.governedAutonomy = (overrides = {}) => ({
    envelope: context.envelope,
    job_id: context.job.job_id,
    requested: {
      capability: 'execution.continue',
      action: 'advance-step',
      provider: 'openai',
      model: 'gpt-5.6-sol',
      side_effect_class: 'read-only',
    },
    ...overrides,
  });
  context.admission = (governed = context.governedAutonomy()) => ({
    instanceRoot: context.instanceRoot,
    workId: context.work.workId,
    clientSlug: context.identity.slug,
    resolverRequest: { artifact_targets: [], context_requirements: [] },
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    authorizationProvider: async () => context.admissionAuthorization,
    governedAutonomy: governed,
    now,
  });
  context.dispose = async () => rm(instanceRoot, { recursive: true, force: true });
  return context;
}

export async function executeGovernedLocalFsRecord(module, context, connectorExecution) {
  const invocationSequence = context.invocationSequence + 1;
  context.invocationSequence = invocationSequence;
  let job = await createJob(context.instanceRoot, {
    client_id: context.identity.slug,
    intake_run_id: context.job.intake_ref.run_id,
    work_id: context.work.workId,
  }, { now: () => context.before });
  job = await transitionJobStatus(
    context.instanceRoot,
    job.job_id,
    'scheduled',
    { client_id: context.identity.slug, now: () => context.before },
  );
  job = await transitionJobStatus(
    context.instanceRoot,
    job.job_id,
    'running',
    { client_id: context.identity.slug, now: () => context.now },
  );
  const admissionAuthorization = await canonicalAuthorization(context, {
    operationId: 'execute-reviewed-deliverable',
    scope: 'phase5-production-execution',
    deliverableId: `${context.prefix}-admission-authority-${invocationSequence}`,
  });
  const governedAutonomy = {
    ...context.governedAutonomy(),
    job_id: job.job_id,
  };
  const admission = {
    instanceRoot: context.instanceRoot,
    workId: context.work.workId,
    clientSlug: context.identity.slug,
    resolverRequest: {
      artifact_targets: [],
      context_requirements: [],
      instance_parameters: { governed_replay: invocationSequence },
    },
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    authorizationProvider: async () => admissionAuthorization,
    governedAutonomy,
    now: context.now,
  };
  const { evidence_root: _callerEvidenceRoot, ...governedExecution } = connectorExecution;
  const result = await module.executeGovernedLocalFsRead({
    admission,
    connector_execution: governedExecution,
  });
  return result.connector_record;
}

export async function executeGovernedLocalFsRecordWithFreshContext(
  module,
  connectorExecution,
  options = {},
) {
  const context = await createGovernedLocalFsTestContext(options);
  try {
    return await executeGovernedLocalFsRecord(module, context, connectorExecution);
  } finally {
    await context.dispose();
  }
}
