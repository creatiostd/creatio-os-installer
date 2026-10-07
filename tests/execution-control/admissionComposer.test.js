// P5-WU2 — Execution Control admission composer
// ============================================================================
// Acceptance evidence per protocol §6.4 P5-WU2: happy-path end-to-end,
// missing-admission, stale-evidence, wrong-client, missing-binding,
// duplicate-execution and adapter-failure. Runs against real modules
// (readiness, resolution, deliverableModel, the Runtime facade) on a
// tmpdir instance — no mocks of certified modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { admitAndExecute, ADMISSION_ERROR_CODES } from '../../src/execution-control/admission/admission-composer.js';
import { createWork, updateWork } from '../../src/product-operations/workModel.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { createDeliverable, listDeliverables } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { evaluateWorkReadiness } from '../../src/product-operations/readiness.js';
import { createCanonicalAuthorizationProvider } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { resolveResolution } from '../../src/resolution/coordinator.js';
import { runtimeKeyFromBuildRef } from '../../src/runtime/build-reference.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, '..', '..');
const CANONICAL_INTELLIGENCE_ROOT = join(REPO, 'studio', 'studio-intelligence');

async function freshInstance() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu2-'));
  await writeFile(join(instanceRoot, 'instance.json'), JSON.stringify({ schemaVersion: 1 }));
  const identity = buildClientIdentity({ client: { name: 'Acme Co' } });
  await writeClientIdentity(instanceRoot, identity);
  return { instanceRoot, clientSlug: identity.slug };
}

const emptyResolverRequest = { artifact_targets: [], context_requirements: [] };

function baseArgs({ instanceRoot, clientSlug, workId, authorizationProvider }) {
  return {
    instanceRoot,
    workId,
    clientSlug,
    resolverRequest: emptyResolverRequest,
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    ...(authorizationProvider ? { authorizationProvider } : {}),
  };
}

async function canonicalAuthorization(instanceRoot, work, {
  deliverableId = 'authorization-seed',
  reviewId = 'authorization-review',
} = {}) {
  const deliverable = await createDeliverable(instanceRoot, {
    id: deliverableId,
    type: 'creative',
    state: 'draft',
    created_at: '2026-09-24T12:00:00.000Z',
    payload_ref: `inline://${deliverableId}`,
    workId: work.workId,
    content: `authorization-content:${deliverableId}`,
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(instanceRoot, {
    id: reviewId,
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'authorization-readiness' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const humanGateProvenanceRef = 'human-gate:workspace-owner';
  const provider = createCanonicalAuthorizationProvider({
    instanceRoot,
    protectedOperationRef: {
      operationId: 'execute-reviewed-deliverable',
      scope: 'phase5-production-execution',
      deliverableId: deliverable.id,
      reviewRequired: true,
      humanRequired: true,
    },
    readinessRef: `readiness:${work.workId}`,
    reviewRef: review.id,
    humanGateProvenanceRef,
    trustedHumanGateVerifier: async ({ provenanceRef }) => ({
      verified: provenanceRef === humanGateProvenanceRef,
      provenanceRef,
    }),
  });
  return { deliverable, review, provider };
}

async function runtimeDeliverables(instanceRoot, workId) {
  const deliverables = await listDeliverables(instanceRoot, { filters: { workId } });
  return deliverables.filter((deliverable) => deliverable.origin.kind === 'RUNTIME_BUILD');
}

test('P5-WU2 [happy path] admits and executes end-to-end, registers a RUNTIME_BUILD deliverable', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Campaign launch' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const out = await admitAndExecute(baseArgs({
      instanceRoot,
      clientSlug,
      workId: work.workId,
      authorizationProvider: authorization.provider,
    }));

    assert.equal(out.result.status, 'completed');
    assert.equal(out.result.materialization_status, 'materialized');
    assert.equal(out.result.executor_bound, 'CLAUDE_CODE');
    assert.ok(
      out.result.allowed_output_references.some(
        (ref) => ref.kind === 'runtime-materialized-build' && ref.build_ref === out.result.build_ref,
      ),
    );
    assert.equal(out.result.provenance.admission_marker, 'EXECUTION_CONTROL_ADMITTED_V1');
    const resultJson = JSON.stringify(out.result);
    assert.equal(resultJson.includes('"fs_key"'), false, 'Runtime facade must not expose fs_key');
    assert.equal(resultJson.includes(instanceRoot), false, 'Runtime facade must not expose instance physical paths');
    assert.equal(resultJson.includes('/runtime/materialized/'), false, 'Runtime facade must not expose materialized physical paths');
    assert.ok(out.execution_id.startsWith('exec-'));
    assert.ok(out.correlation_key.startsWith('adm-'));
    assert.notEqual(out.execution_id, out.correlation_key);
    assert.ok(out.deliverable);
    assert.equal(out.deliverable.origin.kind, 'RUNTIME_BUILD');
    assert.equal(out.deliverable.origin.buildRef, out.result.build_ref);
    assert.equal(out.deliverable.workId, work.workId);

    const deliverables = await runtimeDeliverables(instanceRoot, work.workId);
    assert.equal(deliverables.length, 1);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [missing-admission] refuses when no authorization evidence is available', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'No evidence' });
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId });
    args.authorizationProvider = async () => null;
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.MISSING_AUTHORIZATION,
    );

    // A fabricated provider result is refused before semantic decider checks.
    // Agents cannot self-authorize by imitating the visible result shape.
    args.authorizationProvider = async () => ({ evidenceRef: 'agent-1', decision: 'APPROVED', deciderKind: 'agent', workRevision: work.revision });
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.MISSING_AUTHORIZATION,
    );

    const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
    assert.equal(deliverables.length, 0, 'no Deliverable is created on a refused admission');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [stale-evidence] refuses when the evidence work revision does not match the current Work', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Stale evidence' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const readiness = await evaluateWorkReadiness({ instanceRoot, workId: work.workId });
    const issuedEvidence = await authorization.provider({ work, readiness });
    await updateWork(
      instanceRoot,
      work.workId,
      { title: 'Stale evidence after Work revision' },
      { expectedRevision: work.revision },
    );
    const args = baseArgs({
      instanceRoot,
      clientSlug,
      workId: work.workId,
      authorizationProvider: async () => issuedEvidence,
    });
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.STALE_EVIDENCE,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [wrong-client] refuses when clientSlug does not match client-identity.json', async () => {
  const { instanceRoot } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Wrong client' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const args = baseArgs({
      instanceRoot,
      clientSlug: 'someone-else',
      workId: work.workId,
      authorizationProvider: authorization.provider,
    });
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.WRONG_CLIENT,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [missing-binding] an UNBOUND adaptive loop fails closed before Runtime is invoked', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'PL live metrics' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, authorizationProvider: authorization.provider });
    args.adaptiveLoop = {
      loopId: 'performance-learning-loop-v1',
      intelligenceRoot: CANONICAL_INTELLIGENCE_ROOT,
    };
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.BINDING_UNBOUND,
    );

    const deliverables = await runtimeDeliverables(instanceRoot, work.workId);
    assert.equal(deliverables.length, 0, 'Runtime is never invoked when the binding is UNBOUND');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [executor-binding] refuses an executor that contradicts the canonical routing selection', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Wrong executor binding' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, authorizationProvider: authorization.provider });
    args.executor = 'HTML_CSS';
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.EXECUTOR_BINDING_MISMATCH,
    );

    const deliverables = await runtimeDeliverables(instanceRoot, work.workId);
    assert.equal(deliverables.length, 0);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU4 [idempotent replay] reuses the same execution and Deliverable for an identical admission', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Duplicate build' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, authorizationProvider: authorization.provider });
    const first = await admitAndExecute(args);
    assert.equal(first.result.status, 'completed');

    const replay = await admitAndExecute(args);
    assert.equal(replay.result.status, 'completed');
    assert.equal(replay.execution_id, first.execution_id);
    assert.equal(replay.correlation_key, first.correlation_key);
    assert.equal(replay.deliverable.id, first.deliverable.id);
    assert.equal(replay.deliverable.metadata.execution_id, first.execution_id);
    assert.equal(replay.deliverable.metadata.correlation_key, first.correlation_key);
    assert.equal(replay.deliverable.metadata.idempotency_key, first.deliverable.metadata.idempotency_key);

    const deliverables = await runtimeDeliverables(instanceRoot, work.workId);
    assert.equal(deliverables.length, 1, 'an identical replay reconciles exactly one RUNTIME_BUILD Deliverable');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [resolution-failure] a non-ok resolution is refused at admission time, before Runtime, no Deliverable', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Unresolvable target' });
    const authorization = await canonicalAuthorization(instanceRoot, work);
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, authorizationProvider: authorization.provider });
    // An artifact target with no installed version resolves to a non-ok
    // Resolver status. Per the composer's own fail-closed gate (D1: the
    // composer calls resolveResolution at admission time and never
    // manufactures build identity for a blocked/missing resolution), this
    // never reaches the Runtime facade — it is refused here as an
    // admission-time operational failure, not a Runtime materialize failure.
    args.resolverRequest = { artifact_targets: [{ kind: 'nonexistent-artifact-kind' }], context_requirements: [] };

    await assert.rejects(
      () => admitAndExecute(args),
      (err) => {
        assert.equal(err.code, ADMISSION_ERROR_CODES.RESOLUTION_NOT_MATERIALIZABLE);
        return true;
      },
    );

    const deliverables = await runtimeDeliverables(instanceRoot, work.workId);
    assert.equal(deliverables.length, 0);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [adapter-failure] operational adapter failure is shaped by Runtime and creates no Deliverable', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'OpenSquad operational failure' });
    const resolution = await resolveResolution(instanceRoot, emptyResolverRequest);
    assert.equal(resolution.status, 'ok');
    const fsKey = runtimeKeyFromBuildRef(resolution.build_ref);
    const materializedRoot = join(instanceRoot, 'runtime', 'materialized', fsKey);
    await mkdir(materializedRoot, { recursive: true });
    await writeFile(join(materializedRoot, 'opensquad'), 'blocking-file', 'utf-8');

    const authorization = await canonicalAuthorization(instanceRoot, work);
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, authorizationProvider: authorization.provider });
    args.adapter = 'opensquad';
    const out = await admitAndExecute(args);

    assert.equal(out.result.status, 'failed');
    assert.equal(out.result.materialization_status, 'not_materialized');
    assert.equal(out.result.adapter_bound, 'opensquad');
    assert.equal(out.result.failure.stage, 'materialize');
    assert.equal(out.result.provenance.failure_stage, 'materialize');
    assert.equal(out.deliverable, null);
    assert.equal(JSON.stringify(out.result).includes('"fs_key"'), false);
    assert.equal(JSON.stringify(out.result).includes(instanceRoot), false);

    const deliverables = await runtimeDeliverables(instanceRoot, work.workId);
    assert.equal(deliverables.length, 0);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [boundary] admitAndExecute is the module the WU1 boundary test allow-lists', () => {
  // The WU1 boundary test (tests/architecture/phase5ExecutionContractFreeze.test.js)
  // asserts that every caller of executeAdmittedRequest lives under
  // src/execution-control/. This composer is that caller; re-asserted
  // here as a locator so a future move is caught in this file too.
  assert.ok(admitAndExecute, 'admitAndExecute must be exported');
});
