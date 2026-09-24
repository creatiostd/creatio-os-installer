// P5-WU2 — Execution Control admission composer
// ============================================================================
// Acceptance evidence per protocol §6.4 P5-WU2: happy-path end-to-end,
// missing-admission, stale-evidence, wrong-client, missing-binding,
// duplicate-execution and adapter-failure. Runs against real modules
// (readiness, resolution, deliverableModel, the Runtime facade) on a
// tmpdir instance — no mocks of certified modules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { admitAndExecute, ADMISSION_ERROR_CODES } from '../../src/execution-control/admission/admission-composer.js';
import { createWork } from '../../src/product-operations/workModel.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { listDeliverables } from '../../src/product-operations/deliverableModel.js';

async function freshInstance() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu2-'));
  await writeFile(join(instanceRoot, 'instance.json'), JSON.stringify({ schemaVersion: 1 }));
  const identity = buildClientIdentity({ client: { name: 'Acme Co' } });
  await writeClientIdentity(instanceRoot, identity);
  return { instanceRoot, clientSlug: identity.slug };
}

function humanEvidence(evidenceRef, workRevision) {
  return async () => ({ evidenceRef, decision: 'APPROVED', deciderKind: 'human', workRevision });
}

const emptyResolverRequest = { artifact_targets: [], context_requirements: [] };

function baseArgs({ instanceRoot, clientSlug, workId, workRevision, evidenceRef = 'review-001' }) {
  return {
    instanceRoot,
    workId,
    clientSlug,
    resolverRequest: emptyResolverRequest,
    routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
    executor: 'CLAUDE_CODE',
    authorizationProvider: humanEvidence(evidenceRef, workRevision),
  };
}

test('P5-WU2 [happy path] admits and executes end-to-end, registers a RUNTIME_BUILD deliverable', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Campaign launch' });
    const out = await admitAndExecute(baseArgs({ instanceRoot, clientSlug, workId: work.workId, workRevision: work.revision }));

    assert.equal(out.result.status, 'completed');
    assert.equal(out.result.executor_bound, 'CLAUDE_CODE');
    assert.ok(out.execution_id.startsWith('exec-'));
    assert.ok(out.correlation_key.startsWith('adm-'));
    assert.notEqual(out.execution_id, out.correlation_key);
    assert.ok(out.deliverable);
    assert.equal(out.deliverable.origin.kind, 'RUNTIME_BUILD');
    assert.equal(out.deliverable.origin.buildRef, out.result.build_ref);
    assert.equal(out.deliverable.workId, work.workId);

    const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
    assert.equal(deliverables.length, 1);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [missing-admission] refuses when no authorization evidence is available', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'No evidence' });
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, workRevision: work.revision });
    args.authorizationProvider = async () => null;
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.MISSING_AUTHORIZATION,
    );

    // An agent-approved decision is refused the same way (agents cannot self-authorize).
    args.authorizationProvider = async () => ({ evidenceRef: 'agent-1', decision: 'APPROVED', deciderKind: 'agent', workRevision: work.revision });
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.AUTHORIZATION_NOT_HUMAN,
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
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, workRevision: work.revision + 1 });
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
    const args = baseArgs({ instanceRoot, clientSlug: 'someone-else', workId: work.workId, workRevision: work.revision });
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
  const intelligenceRoot = await mkdtemp(join(tmpdir(), 'creatio-p5wu2-intel-'));
  try {
    const work = await createWork(instanceRoot, { title: 'PL live metrics' });
    const loopId = 'loop-pl-001';
    // loadLoop (agencyAdaptiveBinding.js) reads a YAML registry at
    // <intelligenceRoot>/registry/agency-adaptive-intelligence-registry.yaml
    // with a `loops: [{loop_id, binding_requirements}]` shape. A loop with a
    // declared requirement and zero AVAILABLE bindings is UNBOUND by
    // construction — no binding fixture needs to be created for this test.
    const registryDir = join(intelligenceRoot, 'registry');
    await import('node:fs/promises').then(({ mkdir, writeFile: wf }) =>
      mkdir(registryDir, { recursive: true }).then(() =>
        wf(
          join(registryDir, 'agency-adaptive-intelligence-registry.yaml'),
          `loops:\n  - loop_id: ${loopId}\n    binding_requirements:\n      - performance-learning:live-metrics\n`,
        ),
      ),
    );

    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, workRevision: work.revision });
    args.adaptiveLoop = { loopId, intelligenceRoot };
    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.BINDING_UNBOUND,
    );

    const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
    assert.equal(deliverables.length, 0, 'Runtime is never invoked when the binding is UNBOUND');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
    await rm(intelligenceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [duplicate-execution] refuses a second admission for a build the Work already has', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Duplicate build' });
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, workRevision: work.revision });
    const first = await admitAndExecute(args);
    assert.equal(first.result.status, 'completed');

    await assert.rejects(
      () => admitAndExecute(args),
      (err) => err.code === ADMISSION_ERROR_CODES.DUPLICATE_EXECUTION,
    );

    const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
    assert.equal(deliverables.length, 1, 'the duplicate admission creates no second Deliverable');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P5-WU2 [adapter-failure] a non-ok resolution is refused at admission time, before Runtime, no Deliverable', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Unresolvable target' });
    const args = baseArgs({ instanceRoot, clientSlug, workId: work.workId, workRevision: work.revision });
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

    const deliverables = await listDeliverables(instanceRoot, { filters: { workId: work.workId } });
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
