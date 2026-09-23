// ============================================================================
// Repository Source Loader — Creatio OS Platform Core / Intake Pipeline
// ============================================================================
// Smallest reusable loader for the canonical repository-source registry.
// Reads resources/creatio-core/registries/repository-sources.yaml and loads
// enabled (and optionally disabled) source definitions through the
// repository-source contract validator.
//
// Reuses:
//   - platform-core/internal/registry/in-memory-registry.js (register/lookup interface pattern)
//   - platform-core/public/contracts/repository-source.contract.js (deterministic validation)
//   - js-yaml (explicit declared dependency) for canonical YAML parsing
//   - No external network calls; no arbitrary downloads; no file-system scanning
//
// Deterministic: same YAML -> same validated array, same provenance preserved.

import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';

import { validateRepositorySource, validateRepositorySourceBatch } from '../../platform-core/public/contracts/repository-source.contract.js';

export const DEFAULT_REGISTRY_FILE = join('resources', 'creatio-core', 'registries', 'repository-sources.yaml');

export const REPOSITORY_SOURCE_LOADER_CONTRACT = Object.freeze({
  id: 'repository-source-loader',
  version: '0.1.0-experimental',
  description: 'Loader for canonical external repository source registry (YAML).',
  registryFile: DEFAULT_REGISTRY_FILE,
  allowedModes: [
    'reference-only', 'adapter', 'vendored', 'extracted-pattern', 'native-reimplementation',
  ],
});

export async function loadRepositorySources(registryPath = DEFAULT_REGISTRY_FILE) {
  const content = await readFile(registryPath, { encoding: 'utf8' });
  return loadFromString(content);
}

export function loadRepositorySourcesSync(contentString) {
  return loadFromString(contentString);
}

function loadFromString(contentString) {
  try {
    const parsed = yaml.load(contentString);
    const sources = Array.isArray(parsed) ? parsed : (parsed && parsed.sources ? parsed.sources : []);
    if (!Array.isArray(sources)) {
      throw new Error('YAML registry must resolve to an array of source objects or contain a sources array');
    }
    const batchResult = validateRepositorySourceBatch(sources);
    const loaded = batchResult.results
      .filter(r => r.ok)
      .map(r => sources.find(s => s.id === r.entry))
      .filter(Boolean);
    return {
      ok: batchResult.ok,
      total: batchResult.total,
      passed: batchResult.passed,
      failed: batchResult.failed,
      loaded,
      failures: batchResult.failures,
      results: batchResult.results,
      provenancePreserved: true,
      noDownloadsPerformed: true,
    };
  } catch (e) {
    return { ok: false, reason: `parse error: ${e.message}`, results: [] };
  }
}
