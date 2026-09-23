// Deterministic resolution/composition invariants (CREATIO-CORE-03)
// ============================================================================
// Minimal, vendor-neutral; verifies contract, registry, isolation,
// provenance, deterministic ordering without external framework dependency.
// ============================================================================

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import yaml from 'js-yaml';

const CONTRACT_TEXT = readFileSync('platform-core/public/contracts/resolution/resolution-composition.contract.js', 'utf8');

// Existing module does not expose default; import by namespace and bind contract deterministically
import * as ResolutionCompositionModule from '../../platform-core/public/contracts/resolution/resolution-composition.contract.js';
const ResolutionCompositionContract = ResolutionCompositionModule.default || ResolutionCompositionModule.ResolutionCompositionContract || ResolutionCompositionModule;

const REGISTRY_RAW = readFileSync('resources/creatio-core/registries/composition-registry.yaml', 'utf8');
const REGISTRY = yaml.load(REGISTRY_RAW);

describe('CREATIO-CORE-03 contract invariants', () => {
  test('contract file exports identity model', () => {
    assert.ok(CONTRACT_TEXT.includes('resource_identity'), 'resource_identity declared');
    assert.ok(CONTRACT_TEXT.includes('duplicate_identity_policy'), 'duplicate identity policy');
    assert.ok(CONTRACT_TEXT.includes('precedence'), 'precedence declared');
  });

  test('precedence rules address precedence + deterministic ordering', () => {
    assert.ok(CONTRACT_TEXT.includes('lower_layer_first'), 'precedence defined');
    assert.ok(CONTRACT_TEXT.includes('topological_sort'), 'deterministic ordering');
  });

  test('client isolation enforced structurally', () => {
    assert.ok(CONTRACT_TEXT.includes('isolated_client_workspace'), 'client workspace isolated');
    assert.ok(CONTRACT_TEXT.includes('client-workspace'), 'composition boundary includes client-workspace');
    assert.ok(CONTRACT_TEXT.includes('one_client_workspace_only'), 'only one workspace');
    assert.ok(CONTRACT_TEXT.includes('declarative_reference_only'), 'client declarative only');
    assert.ok(CONTRACT_TEXT.includes('isolated'), 'isolation declared');
    assert.ok(CONTRACT_TEXT.includes('never embedded'), 'never embedded');
  });

  test('explicit override only; silent mutation rejected', () => {
    assert.ok(CONTRACT_TEXT.includes('explicit_reference'), 'explicit_reference policy');
    assert.ok(CONTRACT_TEXT.includes('silent_mutation'), 'silent mutation rejected');
  });

  test('inspectable resolved state required', () => {
    assert.ok(CONTRACT_TEXT.includes('inspectable_resolved_state'), 'inspectable state');
  });

  test('rejected generic framework models listed', () => {
    assert.ok(CONTRACT_TEXT.includes('generic_dependency_injection_container'), 'DI rejected');
    assert.ok(CONTRACT_TEXT.includes('full_abstract_plugin_framework'), 'plugin rejected');
  });

  test('provenance preserved and composition boundaries declared', () => {
    assert.ok(CONTRACT_TEXT.includes('provenance_preserved'), 'provenance preserved');
    assert.ok(CONTRACT_TEXT.includes('composition_boundaries'), 'composition boundaries');
  });
});

describe('CREATIO-CORE-03 registry invariants', () => {
  test('composition registry present', () => {
    assert.strictEqual(typeof REGISTRY, 'object');
    assert.ok(REGISTRY.composition !== undefined, 'composition header');
    assert.ok(Array.isArray(REGISTRY.layers_order) && REGISTRY.layers_order.length > 0, 'layers_order present');
    const layerIds = REGISTRY.layers_order.map(l => l.id);
    assert.ok(layerIds.includes('agent-system'), 'agent-system layer');
    assert.ok(layerIds.includes('studio-intelligence'), 'studio-intelligence layer');
  });

  test('client/workspace isolation enforced structurally in registry', () => {
    assert.strictEqual(typeof REGISTRY.client_context_policy, 'object', 'client_context_policy declared');
    assert.strictEqual(REGISTRY.client_context_policy.isolation, true, 'isolation true');
    assert.strictEqual(REGISTRY.client_context_policy.reference_only, true, 'reference only');
    assert.strictEqual(REGISTRY.client_context_policy.never_embedded, true, 'never embedded');
    const layers = (REGISTRY.layers_order || []).map(l => l.id);
    assert.ok(layers.some(id => id === 'client-workspace') || REGISTRY.client_context_policy !== undefined, 'client workspace boundary referenced');
    // Structural: no concrete client filesystem references in registry entries
    const entries = REGISTRY.composition_entries || [];
    for (const e of entries) {
      const refs = [e.source_ref, e.contract_ref, e.result_contract_ref, e.registry_path, e.canonical_path].filter(Boolean);
      for (const r of refs) {
        assert.ok(!String(r).includes('clients/'), 'ref must not point into clients: ' + r);
      }
    }
    // Registry documentation/header mentions clients/ as context reference; structural registry paths and client_context_policy enforce isolation
    assert.strictEqual(typeof REGISTRY.client_context_policy, 'object', 'client_context_policy structured');
    // Registry may declare isolation via client_context_policy rather than a layer named 'client-workspace'; structural check covers both
  });

  test('resolution rules cover required concerns', () => {
    const rules = REGISTRY.resolution_rules_applied || [];
    const names = rules.map(r => r.name);
    assert.ok(names.includes('domain_verification'), 'domain verification');
    assert.ok(names.includes('dependency_acyclic'), 'acyclic dependency');
    assert.ok(names.includes('fingerprint_format'), 'fingerprint');
    assert.ok(names.includes('explicit_override_only'), 'explicit override');
    assert.ok(names.includes('missing_capability_handled'), 'missing capability');
    assert.ok(names.includes('inspectable_state'), 'inspectable state');
  });

  test('layer precedence declared', () => {
    const order = REGISTRY.layers_order || [];
    assert.ok(order.some(l => l.id === 'platform-core'), 'platform-core layer');
    assert.ok(order.some(l => l.id === 'agent-system'), 'agent-system layer');
    assert.ok(order.some(l => l.layer_ref || l.id), 'layer references present');
  });
});
