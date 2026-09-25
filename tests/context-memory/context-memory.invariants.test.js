import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import ContextMemoryContract, {
  CONTEXT_LAYER_ORDER,
  CONTEXT_RESOLUTION_STATUS,
  validateContextRequest,
  validateResolvedContext,
} from '../../platform-core/public/contracts/context-memory.contract.js';
import {
  CONTEXT_RESOLVER_ERROR_CODES,
  resolveContext,
} from '../../src/context-memory/context-resolver.js';

async function createClientInstance(t, slug) {
  const root = await mkdtemp(join(tmpdir(), `creatio-context-${slug}-`));
  t.after(async () => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'client-identity.json'), JSON.stringify({ slug }, null, 2) + '\n');
  return root;
}

async function writeContext(root, relativePath, body) {
  const fullPath = join(root, relativePath);
  const parent = fullPath.slice(0, fullPath.lastIndexOf('/'));
  if (parent) await mkdir(parent, { recursive: true });
  await writeFile(fullPath, body, 'utf8');
  return fullPath;
}

function contextSource(sourceRef, layerId, overrides = {}) {
  return {
    layer_id: layerId,
    source_ref: sourceRef,
    version_ref: 'v1',
    provenance: {
      observed_at: '2026-09-24T12:00:00.000Z',
      observer: 'test-suite',
      evidence_ref: `evidence:${sourceRef}`,
    },
    ...overrides,
  };
}

function declaredLayersFor(sources) {
  const layerSet = new Set(sources.map((source) => source.layer_id));
  return CONTEXT_LAYER_ORDER.filter((layer) => layerSet.has(layer));
}

function contextRequest(slug, sources, overrides = {}) {
  const defaultBudget = {
    max_layers: 6,
    max_items_per_layer: 8,
    max_total_items: 32,
    max_total_bytes: 64 * 1024,
  };
  return {
    request_id: 'request:test',
    client_slug: slug,
    task_ref: 'task:test',
    project_ref: 'project:test',
    agent_ref: 'context-memory.agent.yaml',
    declared_at: '2026-09-24T12:05:00.000Z',
    provenance_ref: 'evidence:request-test',
    declared_layers: declaredLayersFor(sources),
    sources,
    context_requirements: { purpose: 'phase-6-test' },
    budget: { ...defaultBudget, ...(overrides.budget ?? {}) },
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'budget')),
  };
}

function catalog(entries) {
  return Object.fromEntries(entries.map(([sourceRef, relativePath, layerId]) => [
    sourceRef,
    {
      relative_path: relativePath,
      ...(layerId ? { layer_id: layerId } : {}),
    },
  ]));
}

async function snapshotTree(root, relativePath = '') {
  const current = join(root, relativePath);
  const entries = await readdir(current, { withFileTypes: true });
  const snapshot = {};
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const childRelative = relativePath ? join(relativePath, entry.name) : entry.name;
    if (entry.isDirectory()) {
      Object.assign(snapshot, await snapshotTree(root, childRelative));
    } else if (entry.isSymbolicLink()) {
      snapshot[childRelative] = '<symlink>';
    } else {
      snapshot[childRelative] = await readFile(join(root, childRelative), 'utf8');
    }
  }
  return snapshot;
}

describe('context-memory contract freeze', () => {
  it('keeps canonical hierarchy and explicit precedence', () => {
    assert.deepEqual(
      ContextMemoryContract.source_identity.layer_order,
      ['platform-core', 'studio-intelligence', 'vertical', 'client-workspace', 'project', 'task'],
    );
    assert.equal(ContextMemoryContract.precedence.policy, 'explicit_reference_only');
    assert.equal(ContextMemoryContract.memory_lifecycle.auto_persist_rejected, true);
  });

  it('validates semantic ContextRequest and rejects physical/provider locators', () => {
    const source = contextSource('source:brief', 'project');
    assert.deepEqual(validateContextRequest(contextRequest('client-a', [source])), { ok: true });

    const invalid = contextRequest('client-a', [{ ...source, relative_path: 'context/brief.md' }]);
    const result = validateContextRequest(invalid);
    assert.equal(result.ok, false);
    assert.match(result.reason, /physical\/provider locator field relative_path/);
  });
});

describe('context-memory resolver invariants', () => {
  it('returns immutable, inspectable ResolvedContext for explicit sources only', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/brand.md', 'brand truth');
    await writeContext(root, 'context/project.md', 'project truth');
    await writeContext(root, 'context/unrequested.md', 'must never be scanned');

    const sources = [
      contextSource('source:brand', 'client-workspace', { semantic_key: 'brand.positioning' }),
      contextSource('source:project', 'project', { semantic_key: 'project.goal' }),
    ];
    const result = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources),
      sourceCatalog: catalog([
        ['source:brand', 'context/brand.md', 'client-workspace'],
        ['source:project', 'context/project.md', 'project'],
        ['source:unrequested', 'context/unrequested.md', 'project'],
      ]),
    });

    assert.equal(result.status, CONTEXT_RESOLUTION_STATUS.READY);
    assert.equal(result.client_slug, 'client-a');
    assert.deepEqual(result.included.map((item) => item.source_ref), ['source:brand', 'source:project']);
    assert.deepEqual(validateResolvedContext(result), { ok: true });
    assert.equal(Object.isFrozen(result), true);
    assert.equal(Object.isFrozen(result.included), true);
    assert.equal(Object.isFrozen(result.included[0]), true);
  });

  it('fails closed when request slug differs from instance identity', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/a.md', 'A');
    const source = contextSource('source:a', 'project');

    await assert.rejects(
      resolveContext({
        instanceRoot: root,
        request: contextRequest('client-b', [source]),
        sourceCatalog: catalog([['source:a', 'context/a.md', 'project']]),
      }),
      (error) => error.code === CONTEXT_RESOLVER_ERROR_CODES.CLIENT_IDENTITY_MISMATCH,
    );
  });

  it('blocks lexical and physical cross-instance path escape', async (t) => {
    const parent = await mkdtemp(join(tmpdir(), 'creatio-context-isolation-'));
    t.after(async () => rm(parent, { recursive: true, force: true }));
    const clientA = join(parent, 'client-a');
    const clientB = join(parent, 'client-b');
    await mkdir(clientA);
    await mkdir(clientB);
    await writeFile(join(clientA, 'client-identity.json'), JSON.stringify({ slug: 'client-a' }));
    await writeFile(join(clientB, 'client-identity.json'), JSON.stringify({ slug: 'client-b' }));
    await writeFile(join(clientB, 'secret.md'), 'B secret');
    await symlink(join(clientB, 'secret.md'), join(clientA, 'linked-secret.md'));
    const source = contextSource('source:secret', 'project');

    for (const relativePath of ['../client-b/secret.md', 'linked-secret.md']) {
      await assert.rejects(
        resolveContext({
          instanceRoot: clientA,
          request: contextRequest('client-a', [source]),
          sourceCatalog: catalog([['source:secret', relativePath, 'project']]),
        }),
        (error) => error.code === CONTEXT_RESOLVER_ERROR_CODES.PATH_ESCAPE,
      );
    }
  });

  it('rejects absolute internal catalog locators', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    const absolutePath = await writeContext(root, 'context/a.md', 'A');
    const source = contextSource('source:a', 'project');

    await assert.rejects(
      resolveContext({
        instanceRoot: root,
        request: contextRequest('client-a', [source]),
        sourceCatalog: catalog([['source:a', absolutePath, 'project']]),
      }),
      (error) => error.code === CONTEXT_RESOLVER_ERROR_CODES.PATH_ESCAPE,
    );
  });

  it('is deterministic regardless of explicit request source order', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/a.md', 'A');
    await writeContext(root, 'context/b.md', 'B');
    const sourceA = contextSource('source:a', 'client-workspace', { semantic_key: 'a' });
    const sourceB = contextSource('source:b', 'project', { semantic_key: 'b' });
    const sourceCatalog = catalog([
      ['source:a', 'context/a.md', 'client-workspace'],
      ['source:b', 'context/b.md', 'project'],
    ]);

    const first = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', [sourceB, sourceA]),
      sourceCatalog,
    });
    const second = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', [sourceA, sourceB]),
      sourceCatalog,
    });

    assert.equal(first.resolution_id, second.resolution_id);
    assert.deepEqual(first, second);
  });

  it('enforces max_layers deterministically in canonical hierarchy order', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/core.md', 'core');
    await writeContext(root, 'context/task.md', 'task');
    const sources = [
      contextSource('source:core', 'platform-core'),
      contextSource('source:task', 'task'),
    ];
    const request = contextRequest('client-a', sources, { budget: { max_layers: 1 } });
    const result = await resolveContext({
      instanceRoot: root,
      request,
      sourceCatalog: catalog([
        ['source:core', 'context/core.md', 'platform-core'],
        ['source:task', 'context/task.md', 'task'],
      ]),
    });

    assert.deepEqual(result.included.map((item) => item.source_ref), ['source:core']);
    assert.deepEqual(result.excluded, [
      { layer_id: 'task', source_ref: 'source:task', reason_excluded: 'budget:max_layers' },
    ]);
  });

  it('enforces per-layer, total-item and total-byte hard budgets', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/a.md', 'aa');
    await writeContext(root, 'context/b.md', 'bb');
    await writeContext(root, 'context/c.md', 'cccc');
    const sources = [
      contextSource('source:a', 'project'),
      contextSource('source:b', 'project'),
      contextSource('source:c', 'task'),
    ];
    const sourceCatalog = catalog([
      ['source:a', 'context/a.md', 'project'],
      ['source:b', 'context/b.md', 'project'],
      ['source:c', 'context/c.md', 'task'],
    ]);

    const perLayer = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources, { budget: { max_items_per_layer: 1 } }),
      sourceCatalog,
    });
    assert.equal(perLayer.included.filter((item) => item.layer_id === 'project').length, 1);
    assert.ok(perLayer.excluded.some((item) => item.reason_excluded === 'budget:max_items_per_layer'));

    const totalItems = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources, { budget: { max_total_items: 1 } }),
      sourceCatalog,
    });
    assert.equal(totalItems.included.length, 1);
    assert.ok(totalItems.excluded.some((item) => item.reason_excluded === 'budget:max_total_items'));

    const totalBytes = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources, { budget: { max_total_bytes: 3 } }),
      sourceCatalog,
    });
    assert.equal(totalBytes.budget.accounting.selected_bytes, 2);
    assert.ok(totalBytes.excluded.some((item) => item.reason_excluded === 'budget:max_total_bytes'));
  });

  it('represents same-layer incompatible semantic facts as blocking conflict', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/a.md', 'claim A');
    await writeContext(root, 'context/b.md', 'claim B');
    const sources = [
      contextSource('source:a', 'project', { semantic_key: 'campaign.objective' }),
      contextSource('source:b', 'project', { semantic_key: 'campaign.objective' }),
    ];
    const result = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources),
      sourceCatalog: catalog([
        ['source:a', 'context/a.md', 'project'],
        ['source:b', 'context/b.md', 'project'],
      ]),
    });

    assert.equal(result.status, CONTEXT_RESOLUTION_STATUS.BLOCKED);
    assert.equal(result.conflicts.length, 1);
    assert.equal(result.included.length, 0);
    assert.equal(result.excluded.filter((item) => item.reason_excluded.startsWith('conflict:')).length, 2);
  });

  it('records explicit specialization and never silently hides either source', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/base.md', 'base rule');
    await writeContext(root, 'context/project.md', 'project specialization');
    const sources = [
      contextSource('source:base', 'platform-core', { semantic_key: 'tone' }),
      contextSource('source:project', 'project', {
        semantic_key: 'tone.project',
        specializes: {
          target_layer: 'platform-core',
          target_source_ref: 'source:base',
          reason: 'approved project specialization',
        },
      }),
    ];
    const result = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources),
      sourceCatalog: catalog([
        ['source:base', 'context/base.md', 'platform-core'],
        ['source:project', 'context/project.md', 'project'],
      ]),
    });

    assert.equal(result.status, CONTEXT_RESOLUTION_STATUS.READY);
    assert.equal(result.precedence_log.length, 1);
    assert.equal(result.precedence_log[0].target_source_ref, 'source:base');
    assert.deepEqual(result.included.map((item) => item.source_ref), ['source:base', 'source:project']);
  });

  it('blocks invalid specialization and excludes rejected source', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/project.md', 'invalid specialization');
    const source = contextSource('source:project', 'project', {
      specializes: {
        target_layer: 'platform-core',
        target_source_ref: 'source:missing',
        reason: 'invalid target',
      },
    });
    const result = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', [source]),
      sourceCatalog: catalog([['source:project', 'context/project.md', 'project']]),
    });

    assert.equal(result.status, CONTEXT_RESOLUTION_STATUS.BLOCKED);
    assert.equal(result.rejected.length, 1);
    assert.equal(result.included.length, 0);
    assert.equal(result.excluded[0].reason_excluded, 'policy:rejected');
  });

  it('represents stale and superseded sources without silently including them', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/stale.md', 'old observation');
    await writeContext(root, 'context/superseded.md', 'old promotion');
    const sources = [
      contextSource('source:stale', 'client-workspace', {
        lifecycle: 'stale',
        newer_source_ref: 'source:newer',
      }),
      contextSource('source:superseded', 'project', {
        lifecycle: 'superseded',
        superseded_by_ref: 'source:replacement',
      }),
    ];
    const result = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', sources),
      sourceCatalog: catalog([
        ['source:stale', 'context/stale.md', 'client-workspace'],
        ['source:superseded', 'context/superseded.md', 'project'],
      ]),
    });

    assert.equal(result.included.length, 0);
    assert.equal(result.stale.length, 1);
    assert.equal(result.superseded.length, 1);
    assert.match(result.provenance.source_identities[0].content_identity, /^sha256:/);
    assert.match(result.provenance.source_identities[1].content_identity, /^sha256:/);
  });

  it('does not expose physical paths or provider-local identifiers', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/a.md', 'safe content');
    const source = contextSource('source:a', 'project');
    const result = await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', [source]),
      sourceCatalog: catalog([['source:a', 'context/a.md', 'project']]),
    });
    const serialized = JSON.stringify(result);

    assert.equal(serialized.includes(root), false);
    for (const forbidden of ['relative_path', 'instanceRoot', 'instance_root', 'fs_path', 'provider_local_id']) {
      assert.equal(serialized.includes(forbidden), false, forbidden);
    }
  });

  it('performs no writes or canonical mutation during resolution', async (t) => {
    const root = await createClientInstance(t, 'client-a');
    await writeContext(root, 'context/a.md', 'A');
    const before = await snapshotTree(root);
    const source = contextSource('source:a', 'project');

    await resolveContext({
      instanceRoot: root,
      request: contextRequest('client-a', [source]),
      sourceCatalog: catalog([['source:a', 'context/a.md', 'project']]),
    });

    assert.deepEqual(await snapshotTree(root), before);
  });
});
