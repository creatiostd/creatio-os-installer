import test from 'node:test';
import assert from 'node:assert/strict';
import { createInMemoryConnectorRegistry } from '../../platform-core/internal/registry/in-memory-connector-registry.js';
import { InMemoryRuntimeCredentialResolver } from '../../src/runtime/credential-reference-resolver.js';
import {
  COMPETITIVE_RESEARCH_CAPABILITY_ID,
  COMPETITIVE_RESEARCH_PERMISSION_MATRIX,
  validateCompetitiveResearchRequest,
} from '../../platform-core/public/contracts/competitive-research.contract.js';
import { executeCompetitiveResearch, toCompetitiveResearchErrorRecord } from '../../src/runtime/connectors/competitive-research-connector.js';

const provenance = (id) => ({ observed_at: '2026-09-25T14:00:00.000Z', observer_ref: 'operator://workspace-owner', evidence_ref: `evidence://research/${id}`, correlation_ref: `correlation://research/${id}` });
const binding = () => ({
  binding_id: 'binding://client-acme/competitive-research', connector_ref: 'connector://research/provider-primary',
  adapter_ref: 'adapter://research/provider-primary-v1', client_ref: 'client://acme', environment: 'production',
  capabilities: [{ capability_id: COMPETITIVE_RESEARCH_CAPABILITY_ID, side_effect_class: 'read-only', input_contract_ref: 'contract://research/request-v1', output_contract_ref: 'contract://research/result-v1', authorization_required: true }],
  provenance: provenance('binding'),
});
const request = (overrides = {}) => ({
  request_id: 'request://research/001', binding_ref: binding().binding_id, connector_ref: binding().connector_ref,
  client_ref: 'client://acme', capability_id: COMPETITIVE_RESEARCH_CAPABILITY_ID,
  credential_ref: 'credential://client-acme/research-primary', payload_ref: 'payload://research/001',
  authorization_ref: 'authorization://client-acme/research-001', idempotency_key: 'idempotency://research/001',
  provenance: provenance('request'), ...overrides,
});
const research = (overrides = {}) => ({
  research_ref: 'research://client-acme/competitive-001', client_ref: 'client://acme',
  competitor_refs: ['competitor://client-acme/alpha'], question_ids: ['positioning', 'offers'],
  source_kinds: ['web-page', 'news'], max_sources: 20, freshness_after: '2026-08-01T00:00:00.000Z',
  scopes: ['research.public-source.read'], live_research: true, provenance: provenance('research'), ...overrides,
});
function harness() {
  const selected = binding();
  const registry = createInMemoryConnectorRegistry([selected]);
  registry.recordHealth({ connector_ref: selected.connector_ref, state: 'available', observed_at: '2026-09-25T14:00:00.000Z', evidence_ref: 'health://research/provider-primary' });
  const credentialResolver = new InMemoryRuntimeCredentialResolver();
  credentialResolver.register({ reference: {
    credential_ref: request().credential_ref, client_ref: 'client://acme', connector_ref: selected.connector_ref,
    environment: 'production', capabilities: [COMPETITIVE_RESEARCH_CAPABILITY_ID], scopes: ['research.public-source.read'],
    state: 'active', provenance: provenance('credential'),
  }, material: { access_token: 'runtime-research-secret' } });
  return { registry, credentialResolver };
}

test('P7-WU4 freezes competitive research as authorized read-only public acquisition', () => {
  assert.equal(COMPETITIVE_RESEARCH_PERMISSION_MATRIX.side_effect_class, 'read-only');
  assert.equal(COMPETITIVE_RESEARCH_PERMISSION_MATRIX.authorization_required, true);
  assert.ok(COMPETITIVE_RESEARCH_PERMISSION_MATRIX.forbidden_effects.includes('competitor-interaction'));
});

test('P7-WU4 validates bounded explicit live research requests', () => {
  assert.deepEqual(validateCompetitiveResearchRequest(research()), { ok: true });
  assert.match(validateCompetitiveResearchRequest(research({ max_sources: 101 })).reason, /1 to 100/);
  assert.match(validateCompetitiveResearchRequest(research({ live_research: false })).reason, /explicitly true/);
});

test('P7-WU4 acquires one exact immutable source set without exposing credentials', async () => {
  const h = harness();
  let calls = 0;
  const output = await executeCompetitiveResearch({ ...h, request: request(), research: research(), now: () => '2026-09-25T14:05:00.000Z', transport: async ({ credential }) => {
    calls += 1;
    assert.equal(credential.access_token, 'runtime-research-secret');
    return { coverage: 'fulfilled', source_set_ref: 'corpus://client-acme/competitive-001', source_refs: ['source://web/alpha-home', 'source://news/alpha-launch'], source_kinds: ['web-page', 'news'], evidence_ref: 'evidence://research/acquisition-001', fingerprint: 'sha256:research001' };
  } });
  assert.equal(calls, 1);
  assert.equal(output.connector_result.status, 'succeeded');
  assert.equal(output.research_result.acquisition_mode, 'provider-connector');
  assert.equal(JSON.stringify(output).includes('runtime-research-secret'), false);
  assert.equal(Object.isFrozen(output.research_result), true);
});

test('P7-WU4 refuses unauthorized or cross-client research before transport', async () => {
  const h = harness();
  let calls = 0;
  const transport = async () => { calls += 1; };
  await assert.rejects(executeCompetitiveResearch({ ...h, request: request({ authorization_ref: null }), research: research(), transport }), (error) => error.category === 'permission-denied');
  await assert.rejects(executeCompetitiveResearch({ ...h, request: request(), research: research({ client_ref: 'client://other' }), transport }), (error) => error.code === 'RESEARCH_CLIENT_MISMATCH');
  assert.equal(calls, 0);
});

test('P7-WU4 preserves empty and partial evidence without claiming market completeness', async () => {
  for (const [coverage, sourceRefs, sourceKinds] of [['empty', [], []], ['partial', ['source://web/alpha-home'], ['web-page']]]) {
    const output = await executeCompetitiveResearch({ ...harness(), request: request(), research: research(), transport: async () => ({ coverage, source_set_ref: `corpus://client-acme/${coverage}`, source_refs: sourceRefs, source_kinds: sourceKinds, evidence_ref: `evidence://research/${coverage}` }) });
    assert.equal(output.connector_result.status, 'partial');
    assert.equal(output.research_result.coverage, coverage);
  }
});

test('P7-WU4 normalizes provider failures and redacts provider detail', async () => {
  await assert.rejects(executeCompetitiveResearch({ ...harness(), request: request(), research: research(), transport: async () => { throw Object.assign(new Error('secret upstream detail'), { code: 'RESEARCH_RATE_LIMIT' }); } }), (error) => error.category === 'rate-limit' && error.retryable && !error.message.includes('secret'));
  const record = toCompetitiveResearchErrorRecord(Object.assign(new Error('secret'), { code: 'RESEARCH_SOURCE_UNAVAILABLE' }), request());
  assert.equal(record.category, 'source-unavailable');
  assert.equal(JSON.stringify(record).includes('secret'), false);
});
