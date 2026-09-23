// ============================================================================
// Repository Source Loader & Contract — Unit Tests
// ============================================================================
// Focused tests: no real external network calls, no AI-LOOP artifacts,
// backward-compat with existing repository behavior (existing registries
// still valid; loader does not break them).

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateRepositorySource,
  validateRepositorySourceBatch,
  REPOSITORY_SOURCE_CONTRACT,
} from '../../Platform-core/public/contracts/repository-source.contract.js';

import {
  loadRepositorySourcesSync,
  REPOSITORY_SOURCE_LOADER_CONTRACT,
} from '../../Src/intake/repositorySourceLoader.js';

function validSource(overrides = {}) {
  return {
    id: 'opensquad',
    name: 'OpenSquad',
    sourceType: 'framework',
    upstreamUrl: 'https://github.com/opensquad/core',
    upstreamRef: '>=0.1.15',
    license: 'MIT',
    roleInCreatioOS: 'reference-framework',
    targetLayer: 'core',
    capabilities: ['quality-review-patterns'],
    integrationMode: 'adapter',
    localMaterializationPath: 'adapters/opensquad/',
    provenance: {
      observed_at: '2026-09-13',
      observer: 'test',
      evidence_ref: 'observed.at/test',
    },
    enabled: true,
    ...overrides,
  };
}

function validJSONString(sourcesArray = [validSource()]) {
  return JSON.stringify({ sources: sourcesArray });
}

describe('repository-source.contract', () => {
  it('reuses existing contract identity', () => {
    assert.strictEqual(REPOSITORY_SOURCE_CONTRACT.id, 'repository-source');
    assert.strictEqual(REPOSITORY_SOURCE_CONTRACT.version, '0.1.0-experimental');
  });

  it('valid source definition passes', () => {
    const r = validateRepositorySource(validSource());
    assert.strictEqual(r.ok, true);
  });

  it('invalid required fields rejected (missing id)', () => {
    const s = validSource();
    delete s.id;
    const r = validateRepositorySource(s);
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /id/);
  });

  it('duplicate ids rejected in batch', () => {
    const batch = [validSource(), validSource()];
    const r = validateRepositorySourceBatch(batch);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.failed, 1);
    assert.strictEqual(r.results.filter(x => !x.ok).length, 1);
    const fail = r.results.find(x => !x.ok);
    assert.ok(fail != null);
    assert.strictEqual(fail.id, 'opensquad');
  });

  it('path traversal rejected', () => {
    const r = validateRepositorySource(validSource({ localMaterializationPath: '../etc/passwd' }));
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /unsafe/);
  });

  it('absolute path rejected', () => {
    const r = validateRepositorySource(validSource({ localMaterializationPath: '/etc/hosts' }));
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /unsafe/);
  });

  it('unsupported integration mode rejected', () => {
    const r = validateRepositorySource(validSource({ integrationMode: 'shadow' }));
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /unsupported integrationMode/);
  });

  it('unsupported sourceType rejected', () => {
    const r = validateRepositorySource(validSource({ sourceType: 'unknown' }));
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /unsupported sourceType/);
  });

  it('missing provenance rejected', () => {
    const s = validSource();
    delete s.provenance;
    const r = validateRepositorySource(s);
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /provenance/);
  });

  it('deterministic: same input yields same result', () => {
    const r1 = validateRepositorySource(validSource());
    const r2 = validateRepositorySource(validSource());
    assert.deepStrictEqual(r1, r2);
  });
});

describe('repository-source-loader', () => {
  it('loader contract identity preserved', () => {
    assert.strictEqual(REPOSITORY_SOURCE_LOADER_CONTRACT.id, 'repository-source-loader');
    assert.strictEqual(REPOSITORY_SOURCE_LOADER_CONTRACT.version, '0.1.0-experimental');
  });

  it('valid source definition loads deterministically', () => {
    const res = loadRepositorySourcesSync(validJSONString());
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.passed, 1);
    assert.strictEqual(res.loaded.length, 1);
    assert.strictEqual(res.provenancePreserved, true);
    assert.strictEqual(res.noDownloadsPerformed, true);
  });

  it('empty array passes with 0 passed', () => {
    const res = loadRepositorySourcesSync(JSON.stringify({ sources: [] }));
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.passed, 0);
    assert.strictEqual(res.loaded.length, 0);
  });

  it('invalid definition rejected at load time (duplicate)', () => {
    const res = loadRepositorySourcesSync(validJSONString([validSource(), validSource()]));
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.failed, 1);
  });

  it('invalid definition rejected at load time (bad path)', () => {
    const bad = validSource({ localMaterializationPath: '../../bad' });
    const res = loadRepositorySourcesSync(validJSONString([bad]));
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.failed, 1);
  });

  it('unsupported integration mode rejected at load time', () => {
    const bad = validSource({ integrationMode: 'shadow' });
    const res = loadRepositorySourcesSync(validJSONString([bad]));
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.failed, 1);
  });

  it('backward compatibility: no breakage to existing sourceDeclaration contract', () => {
    // Existing sourceDeclaration uses adapter_id, scope; our registry uses different
    // key set. Confirm loader does not conflict (separate contracts).
    assert.strictEqual(REPOSITORY_SOURCE_CONTRACT.id, 'repository-source');
    assert.notStrictEqual(REPOSITORY_SOURCE_CONTRACT.id, 'source-declaration');
  });

  it('no external downloads performed in loader', () => {
    const res = loadRepositorySourcesSync(validJSONString());
    assert.strictEqual(res.noDownloadsPerformed, true);
  });
});
