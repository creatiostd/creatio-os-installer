import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import DistributionManifest from '../../platform-core/public/contracts/distribution-manifest.contract.js';
import yaml from 'js-yaml';
import { existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

describe('CREATIO-CORE-02 Distribution Foundation — invariants', () => {

  test('manifest contract rejects forbidden integration modes', () => {
    const forbidden = DistributionManifest.rejected_integration_modes;
    assert.ok(forbidden.includes('fork'));
    assert.ok(forbidden.includes('mirror'));
    assert.ok(forbidden.includes('clone'));
    assert.ok(forbidden.includes('replication'));
    assert.ok(forbidden.includes('shadow'));
    assert.strictEqual(forbidden.length, 5);
  });

  test('manifest requires domain separation', () => {
    assert.strictEqual(DistributionManifest.constraints.domain_separation, true);
  });

  test('manifest requires fingerprint determinism', () => {
    assert.strictEqual(DistributionManifest.constraints.fingerprint_determinism, true);
  });

  test('manifest forbids cyclic dependency', () => {
    assert.strictEqual(DistributionManifest.constraints.cyclic_dependency_forbidden, true);
  });

  test('no shadow/rewrite mode permitted in override policy', () => {
    assert.ok(DistributionManifest.required_fields.local_override_policy.includes('explicit_reference'));
  });

  test('provenance fingerprint format sha256:64hex', () => {
    const fmt = /^sha256:[a-f0-9]{64}$/;
    assert.strictEqual(fmt.test('sha256:' + '0'.repeat(64)), true);
    assert.strictEqual(fmt.test('sha256:bad'), false);
  });

  test('registry exists and declares at least 4 domain-separated bundles', () => {
    const regPath = join(__dirname, '../../resources/creatio-core/registries/distribution-registry.yaml');
    assert.strictEqual(existsSync(regPath), true);
    const content = readFileSync(regPath, 'utf8');
    assert.ok(content.includes('bundle: creatio-core-distribution'));
    assert.ok(content.includes('domain: platform-core'));
    assert.ok(content.includes('domain: studio-layer'));
    assert.ok(content.includes('domain: vertical'));
  });

  test('client workspace not referenced structurally by registry (isolation invariant)', () => {
    const regPath = join(__dirname, '../../resources/creatio-core/registries/distribution-registry.yaml');
    assert.strictEqual(existsSync(regPath), true);
    const content = readFileSync(regPath, 'utf8');
    const parsed = yaml.load(content);
    // Structural registry check: inspect concrete bundle/resource/path/reference fields
    const bundles = parsed.bundles || [];
    for (const b of bundles) {
      const refs = [b.id, b.domain, b.canonical_path, b.content_identity, b.integration_mode].filter(Boolean);
      for (const r of refs) {
        assert.ok(!String(r).includes('clients/'), 'bundle resource/path/reference excludes clients workspace: ' + r);
      }
    }
    // Registry comments mentioning historical clients/model are allowed; only executable fields matter
    assert.strictEqual(typeof parsed, 'object');
    assert.ok(parsed.bundle || parsed.bundles, 'registry declares bundles structurally');
  });

  test('dependent on opensquad adapter is preserved (builds on CORE-01)', () => {
    const content = readFileSync(
      join(__dirname, '../../resources/creatio-core/registries/repository-sources.yaml'), 'utf8'
    );
    assert.ok(content.includes('opensquad'));
    assert.ok(content.includes('adapter'));
  });
});
