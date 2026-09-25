// Phase 6 / P6-WU4 — Execution Context binding acceptance.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  buildExecutionContextBinding,
  EXECUTION_CONTEXT_BINDING_ERROR_CODES,
} from '../../src/context-memory/execution-context-binding.js';
import { resolveContext } from '../../src/context-memory/context-resolver.js';
import { admitAndExecute, ADMISSION_ERROR_CODES } from '../../src/execution-control/admission/admission-composer.js';
import { createCanonicalAuthorizationProvider } from '../../src/execution-control/authorization/authorization-evaluator.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { createDeliverable } from '../../src/product-operations/deliverableModel.js';
import { createReview } from '../../src/product-operations/reviewModel.js';
import { createWork } from '../../src/product-operations/workModel.js';

async function freshInstance() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p6wu4-'));
  await writeFile(join(instanceRoot, 'instance.json'), JSON.stringify({ schemaVersion: 1 }));
  const identity = buildClientIdentity({ client: { name: 'Phase Six Client' } });
  await writeClientIdentity(instanceRoot, identity);
  await mkdir(join(instanceRoot, 'context-sources'), { recursive: true });
  return { instanceRoot, clientSlug: identity.slug };
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function resolvedTaskContext(instanceRoot, clientSlug, content = 'Strategy: premium regional authority.') {
  await writeFile(join(instanceRoot, 'context-sources', 'task-brief.md'), content, 'utf8');
  return resolveContext({
    instanceRoot,
    request: {
      request_id: 'ctx-request-001',
      client_slug: clientSlug,
      task_ref: 'task:campaign-launch',
      project_ref: 'project:campaign',
      agent_ref: 'agent:strategy',
      declared_at: '2026-09-24T15:00:00.000Z',
      provenance_ref: 'operator:workspace-owner',
      declared_layers: ['task'],
      sources: [{
        layer_id: 'task',
        source_ref: 'task-brief',
        version_ref: 'v1',
        semantic_key: 'brief',
        provenance: {
          observed_at: '2026-09-24T15:00:00.000Z',
          observer: 'workspace-owner',
          evidence_ref: 'evidence:task-brief',
        },
      }],
      context_requirements: { purpose: 'execution' },
      budget: {
        max_layers: 1,
        max_items_per_layer: 2,
        max_total_items: 2,
        max_total_bytes: 4096,
      },
    },
    sourceCatalog: {
      'task-brief': {
        layer_id: 'task',
        relative_path: 'context-sources/task-brief.md',
      },
    },
  });
}

async function canonicalAuthorization(instanceRoot, work) {
  const deliverable = await createDeliverable(instanceRoot, {
    id: 'p6wu4-auth-seed',
    type: 'creative',
    state: 'draft',
    created_at: '2026-09-24T15:00:00.000Z',
    payload_ref: 'inline://p6wu4-auth-seed',
    workId: work.workId,
    content: 'approved execution seed',
    origin: { kind: 'MANUAL' },
  });
  const review = await createReview(instanceRoot, {
    id: 'p6wu4-auth-review',
    deliverableId: deliverable.id,
    deliverableContentIdentity: deliverable.content_identity,
    deliverableRevision: deliverable.revision,
    outcome: 'ACCEPT',
    criteria: [{ id: 'execution-readiness' }],
    findings: [],
    evaluator: { kind: 'human', ref: 'workspace-owner' },
  });
  const humanGateProvenanceRef = 'human-gate:workspace-owner';
  return createCanonicalAuthorizationProvider({
    instanceRoot,
    protectedOperationRef: {
      operationId: 'execute-reviewed-deliverable',
      scope: 'phase6-context-execution',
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
}

test('P6-WU4 binds READY ResolvedContext deterministically as immutable semantic execution input', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const resolvedContext = await resolvedTaskContext(instanceRoot, clientSlug);
    const first = buildExecutionContextBinding({ resolvedContext, clientSlug });
    const second = buildExecutionContextBinding({ resolvedContext, clientSlug });

    assert.equal(first.binding_id, second.binding_id);
    assert.equal(first.client_slug, clientSlug);
    assert.equal(first.resolution_id, resolvedContext.resolution_id);
    assert.equal(first.selected.length, 1);
    assert.equal(first.selected[0].content, 'Strategy: premium regional authority.');
    assert.equal(first.constraints.read_only, true);
    assert.equal(first.constraints.do_not_authorize, true);
    assert.equal(first.constraints.do_not_promote_memory, true);
    assert.equal(Object.isFrozen(first), true);
    assert.equal(Object.isFrozen(first.selected[0]), true);
    const publicJson = JSON.stringify(first);
    assert.equal(publicJson.includes(instanceRoot), false);
    assert.equal(publicJson.includes('relative_path'), false);
    assert.equal(publicJson.includes('provider_local_id'), false);
    assert.equal(publicJson.includes('fs_key'), false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6-WU4 fails closed on wrong client, stale, superseded, conflict, rejected/invalid context, locator leakage, and content tampering', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const ready = await resolvedTaskContext(instanceRoot, clientSlug);

    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: ready, clientSlug: 'other-client' }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.WRONG_CLIENT,
    );

    const stale = structuredClone(ready);
    stale.stale.push({ source_ref: 'old-source' });
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: stale, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.STALE,
    );

    const superseded = structuredClone(ready);
    superseded.superseded.push({ source_ref: 'old-source' });
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: superseded, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.SUPERSEDED,
    );

    const conflicted = structuredClone(ready);
    conflicted.conflicts.push({ semantic_key: 'brief' });
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: conflicted, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.CONFLICT,
    );

    const rejected = structuredClone(ready);
    rejected.rejected.push({ source_ref: 'rejected-source', reason: 'policy:rejected' });
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: rejected, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.REJECTED,
    );

    const invalid = structuredClone(ready);
    delete invalid.resolution_id;
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: invalid, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.EXECUTION_BINDING_INVALID,
    );

    const leaked = structuredClone(ready);
    leaked.included[0].provenance.file_path = '/tmp/other-client/secret.md';
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: leaked, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.LOCATOR_LEAK,
    );

    const tampered = structuredClone(ready);
    tampered.included[0].content = 'tampered after resolution';
    assert.throws(
      () => buildExecutionContextBinding({ resolvedContext: tampered, clientSlug }),
      (error) => error.code === EXECUTION_CONTEXT_BINDING_ERROR_CODES.CONTENT_IDENTITY_MISMATCH,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6-WU4 Admission carries binding read-only; identical replay is stable and changed context cannot silently replay', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const canonicalContextRoot = join(instanceRoot, 'domain', 'canonical-context');
    assert.equal(await pathExists(canonicalContextRoot), false);

    const work = await createWork(instanceRoot, { title: 'Phase 6 execution binding' });
    const authorizationProvider = await canonicalAuthorization(instanceRoot, work);
    const firstContext = await resolvedTaskContext(instanceRoot, clientSlug, 'Context version A');
    const args = {
      instanceRoot,
      workId: work.workId,
      clientSlug,
      resolverRequest: { artifact_targets: [], context_requirements: [] },
      resolvedContext: firstContext,
      routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
      executor: 'CLAUDE_CODE',
      authorizationProvider,
    };

    const first = await admitAndExecute(args);
    assert.equal(first.result.status, 'completed');
    assert.ok(first.result.provenance.context_binding_id?.startsWith('context-binding-'));
    assert.equal(first.result.provenance.context_resolution_id, firstContext.resolution_id);
    assert.equal(first.deliverable.metadata.context_binding_id, first.result.provenance.context_binding_id);

    const replay = await admitAndExecute(args);
    assert.equal(replay.execution_id, first.execution_id);
    assert.equal(replay.correlation_key, first.correlation_key);
    assert.equal(replay.result.provenance.context_binding_id, first.result.provenance.context_binding_id);

    const changedContext = await resolvedTaskContext(instanceRoot, clientSlug, 'Context version B');
    await assert.rejects(
      () => admitAndExecute({ ...args, resolvedContext: changedContext }),
      (error) => error.code === ADMISSION_ERROR_CODES.DUPLICATE_EXECUTION,
    );

    assert.equal(await pathExists(canonicalContextRoot), false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6-WU4 Admission maps invalid context to a bounded fail-closed admission error', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const work = await createWork(instanceRoot, { title: 'Blocked context' });
    const authorizationProvider = await canonicalAuthorization(instanceRoot, work);
    const resolvedContext = await resolvedTaskContext(instanceRoot, clientSlug);
    const stale = structuredClone(resolvedContext);
    stale.stale.push({ source_ref: 'stale-source' });

    await assert.rejects(
      () => admitAndExecute({
        instanceRoot,
        workId: work.workId,
        clientSlug,
        resolverRequest: { artifact_targets: [], context_requirements: [] },
        resolvedContext: stale,
        routing: { deliverableCharacteristics: {}, visualJudgmentRequired: false },
        executor: 'CLAUDE_CODE',
        authorizationProvider,
      }),
      (error) => (
        error.code === ADMISSION_ERROR_CODES.CONTEXT_BINDING_BLOCKED
        && error.detail?.contextErrorCode === EXECUTION_CONTEXT_BINDING_ERROR_CODES.STALE
      ),
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
