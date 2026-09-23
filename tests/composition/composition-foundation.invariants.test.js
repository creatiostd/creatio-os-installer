// Deterministic composition invariants — node:test compatible (CREATIO-CORE-03)
// ============================================================================
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'fs';
import yaml from 'js-yaml';

const CONTRACT = readFileSync('platform-core/public/contracts/resolution/resolution-composition.contract.js', 'utf8');
const REGISTRY_RAW = readFileSync('resources/creatio-core/registries/composition-registry.yaml', 'utf8');
const REGISTRY = yaml.load(REGISTRY_RAW);

test('contract exports identity + precedence + ordering', () => {
  assert.ok(CONTRACT.includes('resource_identity'));
  assert.ok(CONTRACT.includes('precedence'));
  assert.ok(CONTRACT.includes('deterministic_ordering'));
});

test('client isolation verified structurally (not by literal clients/ count)', () => {
  // Composition boundary: client-workspace is composition boundary
  assert.ok(CONTRACT.includes('client-workspace'), 'composition boundary includes client-workspace layer');
  // One isolated client workspace is represented by current client-context policy
  assert.strictEqual(REGISTRY.client_context_policy.isolation, true, 'client workspace isolated');
  // Client context is external/declarative rather than embedded
  assert.strictEqual(REGISTRY.client_context_policy.reference_only, true, 'client context declarative/external');
  assert.strictEqual(REGISTRY.client_context_policy.never_embedded, true, 'client context never embedded');
  // Explicit override semantics remain required
  assert.strictEqual(REGISTRY.client_context_policy.override_mechanism, 'explicit_reference_only', 'explicit override required');
  // Silent mutation rejected (contract + registry both declare)
  assert.ok(CONTRACT.includes('silent_mutation'), 'silent mutation rejected');
  assert.ok(CONTRACT.includes('silent_mutation_of_bundle_content'), 'bundle mutation rejected');
  // Registry entries must contain no concrete resource path pointing into client workspace (structural check)
  const entries = REGISTRY.composition_entries || [];
  for (const e of entries) {
    const refs = [e.source_ref, e.contract_ref, e.result_contract_ref, e.registry_path, e.canonical_path].filter(Boolean);
    for (const r of refs) {
      assert.ok(!String(r).includes('clients/'), 'ref must not point into clients: ' + r);
    }
  }
  // Client isolation provenance declared separately from embedded context
  assert.ok(CONTRACT.includes('client_isolation_provenance'), 'client isolation provenance declared separately');
});

test('inspectable resolved state + provenance + boundaries', () => {
  assert.ok(CONTRACT.includes('inspectable_resolved_state'));
  assert.ok(CONTRACT.includes('provenance_preserved'));
  assert.ok(CONTRACT.includes('composition_boundaries'));
});

test('rejected generic framework models', () => {
  assert.ok(CONTRACT.includes('generic_dependency_injection_container'));
  assert.ok(CONTRACT.includes('full_abstract_plugin_framework'));
});

test('registry contains layer entries and no clients/ refs', () => {
  assert.strictEqual(typeof REGISTRY, 'object');
  assert.ok(REGISTRY.composition !== undefined);
  const layerIds = (REGISTRY.layers_order || []).map(l => l.id);
  assert.ok(layerIds.includes('agent-system'), 'agent-system layer');
  assert.ok(layerIds.includes('studio-intelligence'), 'studio-intelligence layer');
  // Registry comments mentioning historical clients/ model are allowed; structural references must not point to clients/
  assert.ok(REGISTRY.client_context_policy, 'client_context_policy present');
});

test('resolution rules cover conflict + missing + ordering', () => {
  const rules = REGISTRY.resolution_rules_applied || [];
  const ruleNames = rules.map(r => r.name);
  assert.ok(ruleNames.includes('dependency_acyclic'), 'acyclic dependency');
  assert.ok(ruleNames.includes('missing_capability_handled'), 'missing capability');
  assert.ok(ruleNames.includes('inspectable_state'), 'inspectable state');
  assert.ok(ruleNames.includes('no_silent_mutation'), 'no silent mutation');
});
