import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Import under test uses relative path from this file's directory
import {
  loadRepositorySourcesSync,
} from '../../src/intake/repositorySourceLoader.js';

describe('canonical registry YAML load', () => {
  it('canonical YAML registry file is loadable in current repository environment', async () => {
    const { readFile } = await import('node:fs/promises');
    const yamlContent = await readFile('resources/creatio-core/registries/repository-sources.yaml', 'utf8');
    assert.ok(yamlContent.length > 0, 'canonical YAML file non-empty');
    assert.ok(yamlContent.includes('sources:'), 'contains sources array');
  });

  it('canonical YAML loads through loader and validates entries', async () => {
    const { loadRepositorySources } = await import('../../src/intake/repositorySourceLoader.js');
    const res = await loadRepositorySources('resources/creatio-core/registries/repository-sources.yaml');
    assert.strictEqual(res.ok, true, 'canonical registry loads ok');
    assert.ok(res.passed >= 1, 'at least one entry passes');
    assert.strictEqual(res.noDownloadsPerformed, true);
    assert.strictEqual(res.provenancePreserved, true);
  });

  it('duplicate ids still fail deterministically', () => {
    const res = loadRepositorySourcesSync(`sources:
      - id: dup
        name: Dup
        sourceType: library
        upstreamUrl: https://example.com
        upstreamRef: v1
        license: MIT
        roleInCreatioOS: test
        targetLayer: core
        capabilities: []
        integrationMode: adapter
        localMaterializationPath: adapters/dup/
        provenance:
          observed_at: "2026-09-13"
          observer: test
          evidence_ref: e
        enabled: true
      - id: dup
        name: Dup2
        sourceType: library
        upstreamUrl: https://example.com
        upstreamRef: v1
        license: MIT
        roleInCreatioOS: test
        targetLayer: core
        capabilities: []
        integrationMode: adapter
        localMaterializationPath: adapters/dup/
        provenance:
          observed_at: "2026-09-13"
          observer: test
          evidence_ref: e
        enabled: true`);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.failed, 1);
  });

  it('unsafe localMaterializationPath rejects', () => {
    const res = loadRepositorySourcesSync(`sources:\n  - id: badpath\n    name: B\n    sourceType: library\n    upstreamUrl: https://e.com\n    upstreamRef: v\n    license: MIT\n    roleInCreatioOS: t\n    targetLayer: core\n    capabilities: []\n    integrationMode: adapter\n    localMaterializationPath: ../secret\n    provenance:\n      observed_at: "2026-09-13"\n      observer: test\n      evidence_ref: e\n    enabled: true`);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.failed, 1);
  });

  it('unsupported integration mode rejects', () => {
    const res = loadRepositorySourcesSync(`sources:
      - id: badmode
        name: B
        sourceType: library
        upstreamUrl: https://e.com
        upstreamRef: v
        license: MIT
        roleInCreatioOS: t
        targetLayer: core
        capabilities: []
        integrationMode: shadow
        localMaterializationPath: x/
        provenance:
          observed_at: "2026-09-13"
          observer: test
          evidence_ref: e
        enabled: true`);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.failed, 1);
  });

  it('malformed source rejects', () => {
    const res = loadRepositorySourcesSync(`sources:
      - id: badfmt
        name: B
        sourceType: library
        upstreamUrl: https://e.com
        upstreamRef: v`);
    assert.strictEqual(res.ok, false);
  });

  it('no network/download operation occurs', async () => {
    const { loadRepositorySources } = await import('../../src/intake/repositorySourceLoader.js');
    const res = await loadRepositorySources('resources/creatio-core/registries/repository-sources.yaml');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.noDownloadsPerformed, true);
  });

  it('output ordering/result shape remains deterministic', async () => {
    const { loadRepositorySources } = await import('../../src/intake/repositorySourceLoader.js');
    const r1 = await loadRepositorySources('resources/creatio-core/registries/repository-sources.yaml');
    const r2 = await loadRepositorySources('resources/creatio-core/registries/repository-sources.yaml');
    assert.deepStrictEqual(r1.results.map(x => x.ok ? x.entry : x.id), r2.results.map(x => x.ok ? x.entry : x.id));
  });
});
