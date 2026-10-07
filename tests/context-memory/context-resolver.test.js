import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  resolveContext,
  CONTEXT_RESOLVER_ERROR_CODES,
} from '../../src/context-memory/context-resolver.js';
import { buildClientIdentity, writeClientIdentity } from '../../src/lib/clientIdentity.js';
import { contentAddress } from '../../platform-core/public/types/identity.js';

async function freshInstance(name = 'Phase Six Context Client') {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-p6-context-resolver-'));
  const identity = buildClientIdentity({ client: { name } });
  await writeClientIdentity(instanceRoot, identity);
  return { instanceRoot, clientSlug: identity.slug };
}

function provenance(evidenceRef) {
  return {
    observed_at: '2026-09-26T12:00:00.000Z',
    observer: 'workspace-owner',
    evidence_ref: evidenceRef,
    fingerprint: `fingerprint:${evidenceRef}`,
  };
}

function requestFor(clientSlug, sources, budget = {}) {
  return {
    request_id: 'context-request-p6-001',
    client_slug: clientSlug,
    task_ref: 'task:phase6-context',
    project_ref: 'project:phase6',
    agent_ref: 'agent:strategy',
    declared_at: '2026-09-26T12:00:00.000Z',
    provenance_ref: 'operator:workspace-owner',
    declared_layers: [...new Set(sources.map((source) => source.layer_id))],
    sources,
    context_requirements: { purpose: 'phase6-context-resolution' },
    budget: {
      max_layers: 6,
      max_items_per_layer: 10,
      max_total_items: 20,
      max_total_bytes: 10000,
      ...budget,
    },
  };
}

function source({ layerId, sourceRef, semanticKey, lifecycle }) {
  return {
    layer_id: layerId,
    source_ref: sourceRef,
    version_ref: 'v1',
    semantic_key: semanticKey,
    lifecycle,
    provenance: provenance(`evidence:${sourceRef}`),
  };
}

function catalogRetriever(catalog) {
  return async ({ clientSlug, layerId, sourceRef, versionRef }) => {
    const stored = catalog[sourceRef];
    if (!stored) return null;
    return {
      layer_id: layerId,
      source_ref: sourceRef,
      version_ref: versionRef,
      client_slug: stored.shared ? undefined : (stored.client_slug ?? clientSlug),
      content: stored.content,
      content_identity: contentAddress(stored.content),
      lifecycle: stored.lifecycle,
      newer_version_ref: stored.newer_version_ref,
      superseded_by_ref: stored.superseded_by_ref,
      freshness_reason: stored.freshness_reason,
      provenance: stored.provenance,
    };
  };
}

test('P6 Context Resolver resolves declared sources deterministically with client isolation and preserved provenance', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const platform = source({ layerId: 'platform-core', sourceRef: 'core-guidance', semanticKey: 'guidance' });
    const task = source({ layerId: 'task', sourceRef: 'task-brief', semanticKey: 'brief' });
    const request = requestFor(clientSlug, [task, platform]);
    const retrieve = catalogRetriever({
      'core-guidance': { content: 'Core guidance', shared: true, provenance: platform.provenance },
      'task-brief': { content: 'Client task brief', client_slug: clientSlug, provenance: task.provenance },
    });

    const first = await resolveContext({ request, instanceRoot, retrieve });
    const second = await resolveContext({ request, instanceRoot, retrieve });

    assert.equal(first.status, 'ready');
    assert.equal(first.resolution_id, second.resolution_id);
    assert.deepEqual(first.included.map((item) => item.source_ref), ['core-guidance', 'task-brief']);
    assert.deepEqual(first.included[0].provenance, platform.provenance);
    assert.deepEqual(first.included[1].provenance, task.provenance);
    assert.equal(first.provenance_preserved, true);
    assert.equal(first.constraints.does_not_authorize, true);
    assert.equal(first.constraints.does_not_change_readiness, true);
    assert.equal(JSON.stringify(first).includes(instanceRoot), false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Context Resolver fails closed when the request client does not match client-identity.json', async () => {
  const { instanceRoot } = await freshInstance();
  try {
    const task = source({ layerId: 'task', sourceRef: 'task-brief', semanticKey: 'brief' });
    const request = requestFor('another-client', [task]);
    await assert.rejects(
      () => resolveContext({ request, instanceRoot, retrieve: async () => null }),
      (error) => error.code === CONTEXT_RESOLVER_ERROR_CODES.WRONG_CLIENT,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Context Resolver blocks cross-client retrieval instead of including leaked content', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const task = source({ layerId: 'task', sourceRef: 'task-brief', semanticKey: 'brief' });
    const request = requestFor(clientSlug, [task]);
    const resolved = await resolveContext({
      request,
      instanceRoot,
      retrieve: async () => ({
        layer_id: task.layer_id,
        source_ref: task.source_ref,
        version_ref: task.version_ref,
        client_slug: 'other-client',
        content: 'must never cross boundary',
        provenance: task.provenance,
      }),
    });

    assert.equal(resolved.status, 'blocked');
    assert.equal(resolved.included.length, 0);
    assert.equal(resolved.rejected.length, 1);
    assert.equal(resolved.rejected[0].policy_ref, 'context-client-isolation');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Context Resolver rejects declared content identity or provenance tampering during retrieval', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const identityBound = source({ layerId: 'task', sourceRef: 'identity-bound', semanticKey: 'identity' });
    identityBound.content_identity = contentAddress('Expected immutable content');
    const provenanceBound = source({ layerId: 'project', sourceRef: 'provenance-bound', semanticKey: 'provenance' });
    const request = requestFor(clientSlug, [identityBound, provenanceBound]);

    const resolved = await resolveContext({
      request,
      instanceRoot,
      retrieve: async ({ layerId, sourceRef, versionRef }) => {
        if (sourceRef === identityBound.source_ref) {
          const content = 'Tampered content';
          return {
            layer_id: layerId,
            source_ref: sourceRef,
            version_ref: versionRef,
            client_slug: clientSlug,
            content,
            content_identity: contentAddress(content),
            provenance: identityBound.provenance,
          };
        }
        return {
          layer_id: layerId,
          source_ref: sourceRef,
          version_ref: versionRef,
          client_slug: clientSlug,
          content: 'Project context',
          content_identity: contentAddress('Project context'),
          provenance: provenance('evidence:tampered-provenance'),
        };
      },
    });

    assert.equal(resolved.status, 'blocked');
    assert.equal(resolved.included.length, 0);
    assert.deepEqual(
      new Set(resolved.rejected.map((item) => item.policy_ref)),
      new Set(['context-content-identity', 'context-provenance-preservation']),
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Context Resolver represents stale and superseded sources explicitly', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const staleSource = source({ layerId: 'platform-core', sourceRef: 'old-core', semanticKey: 'core', lifecycle: 'stale' });
    const supersededSource = source({ layerId: 'studio-intelligence', sourceRef: 'old-studio', semanticKey: 'studio', lifecycle: 'superseded' });
    const request = requestFor(clientSlug, [staleSource, supersededSource]);
    const resolved = await resolveContext({
      request,
      instanceRoot,
      retrieve: catalogRetriever({
        'old-core': {
          content: 'old core',
          shared: true,
          provenance: staleSource.provenance,
          lifecycle: 'stale',
          newer_version_ref: 'v2',
        },
        'old-studio': {
          content: 'old studio',
          shared: true,
          provenance: supersededSource.provenance,
          lifecycle: 'superseded',
          superseded_by_ref: 'new-studio',
        },
      }),
    });

    assert.equal(resolved.status, 'blocked');
    assert.equal(resolved.included.length, 0);
    assert.equal(resolved.stale[0].newer_version_ref, 'v2');
    assert.equal(resolved.superseded[0].superseded_by_ref, 'new-studio');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Context Resolver records every budget exclusion instead of silently truncating context', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const firstSource = source({ layerId: 'task', sourceRef: 'a-task', semanticKey: 'a' });
    const secondSource = source({ layerId: 'task', sourceRef: 'b-task', semanticKey: 'b' });
    const thirdSource = source({ layerId: 'project', sourceRef: 'c-project', semanticKey: 'c' });
    const request = requestFor(clientSlug, [secondSource, thirdSource, firstSource], {
      max_layers: 1,
      max_items_per_layer: 1,
      max_total_items: 1,
      max_total_bytes: 1000,
    });
    const retrieve = catalogRetriever({
      'a-task': { content: 'A', client_slug: clientSlug, provenance: firstSource.provenance },
      'b-task': { content: 'B', client_slug: clientSlug, provenance: secondSource.provenance },
      'c-project': { content: 'C', client_slug: clientSlug, provenance: thirdSource.provenance },
    });
    const resolved = await resolveContext({ request, instanceRoot, retrieve });

    assert.equal(resolved.status, 'ready');
    assert.equal(resolved.included.length, 1);
    assert.equal(resolved.excluded.length, 2);
    assert.equal(resolved.budget.accounting.excluded_by_budget, 2);
    assert.ok(resolved.excluded.every((item) => item.reason_excluded.startsWith('budget:')));
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('P6 Context Resolver blocks same-layer semantic conflicts rather than silently choosing', async () => {
  const { instanceRoot, clientSlug } = await freshInstance();
  try {
    const a = source({ layerId: 'task', sourceRef: 'a-brief', semanticKey: 'brief' });
    const b = source({ layerId: 'task', sourceRef: 'b-brief', semanticKey: 'brief' });
    const request = requestFor(clientSlug, [b, a]);
    const resolved = await resolveContext({
      request,
      instanceRoot,
      retrieve: catalogRetriever({
        'a-brief': { content: 'Brief A', client_slug: clientSlug, provenance: a.provenance },
        'b-brief': { content: 'Brief B', client_slug: clientSlug, provenance: b.provenance },
      }),
    });

    assert.equal(resolved.status, 'blocked');
    assert.equal(resolved.included.length, 0);
    assert.equal(resolved.conflicts.length, 1);
    assert.equal(resolved.conflicts[0].conflict_type, 'same_semantic_key_different_content');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
