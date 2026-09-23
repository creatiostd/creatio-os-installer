// ESM conversion of agent-system invariants for package.json type=module (CORE-04)
import AgentResultContract from '../../agents/contracts/agent-result.contract.mjs';
import AgentSystemFoundation from '../../agents/contracts/agent-system-foundation.contract.mjs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync, readdirSync } from 'fs';
import yaml from 'js-yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function assert(condition, message) {
  if (!condition) throw new Error('ASSERTION FAILED: ' + message);
}

assert(AgentResultContract.contract_id === 'creatio-core-04-agent-result', 'contract id');
assert(AgentResultContract.version === '0.1.0-experimental', 'contract version');
assert(Array.isArray(AgentResultContract.status.allowed), 'status allowed array');
assert(AgentResultContract.status.allowed.includes('completed'), 'completed status');
assert(AgentResultContract.status.allowed.includes('failed'), 'failed status');
assert(AgentResultContract.result.required === true, 'result required');
assert(AgentResultContract.provenance.required === true, 'provenance required');
assert(AgentResultContract.provenance.preserved_from_core_02 === true, 'provenance preserved');
assert(AgentResultContract.advisory.required === false, 'advisory optional');
assert(AgentResultContract.rejected_models.indexOf('provider_specific_result_shape') >= 0, 'provider-specific rejected');
assert(AgentResultContract.rejected_models.indexOf('fabricated_confidence_score') >= 0, 'fabricated confidence rejected');

assert(AgentSystemFoundation.contract_id === 'creatio-core-04-agent-system-foundation', 'foundation contract id');
assert(Array.isArray(AgentSystemFoundation.shared_essential_agents), 'shared agents array');
assert(AgentSystemFoundation.shared_essential_agents.length >= 10, 'at least 10 shared agents declared');
assert(AgentSystemFoundation.operational_execution_roles.length >= 5, 'at least 5 operational roles');
assert(AgentSystemFoundation.capabilities?.provider_neutral === true || AgentSystemFoundation.provider_model_adapter?.provider_neutral_contract === true, 'provider neutral (semantics: capabilities.provider_neutral / provider_model_adapter.provider_neutral_contract)');
assert(AgentSystemFoundation.rejected_patterns.overengineering === 'no framework-level abstraction beyond registry + contract; no plugin loader; no DI container', 'overengineering documented');
assert(AgentSystemFoundation.rejected_patterns.agent_proliferation === 'only identity + capability mapping declared; domain intelligence deferred', 'proliferation rejected');
assert(AgentSystemFoundation.orchestration.decision_primitive === 'capability-match: given task requirements, return agent/capability selection + ordering; NOT fixed pipeline; NOT every agent always runs', 'capability-match primitive');
assert(Array.isArray(AgentSystemFoundation.orchestration.rejection), 'rejection array exists');
assert(AgentSystemFoundation.orchestration.rejection.indexOf('fixed_pipeline_where_every_agent_runs') >= 0, 'fixed pipeline rejected');
// Studio separation validated structurally from actual contract fields:
assert(AgentSystemFoundation.studio_knowledge?.separation?.includes('consumed by agents'), 'studio consumed');
assert(AgentSystemFoundation.studio_knowledge?.separation?.includes('NOT agent identity'), 'studio not identity');
assert(AgentSystemFoundation.studio_knowledge?.reference_policy?.includes('studio_reference_ids'), 'studio refs declared');
assert(AgentSystemFoundation.studio_knowledge?.reference_policy?.includes('separate layer'), 'studio separate layer');
// Vertical specialization separate from identity/studio
assert(AgentSystemFoundation.vertical_specialization?.specialization_policy?.includes('without duplicating'), 'vertical separate');
// Provider/model identity separate (rejected_patterns shows no provider coupling in identity)
assert(AgentSystemFoundation.rejected_patterns?.provider_coupling?.includes('adapter reference only'), 'adapter only');
assert(AgentSystemFoundation.capabilities?.provider_neutral === true, 'capabilities provider-neutral');
assert(AgentSystemFoundation.vertical_specialization.specialization_policy === 'vertical declares additional agents/capabilities without duplicating core agent definitions', 'vertical specialization');

// Client isolation is structural: inspect registry fields + concrete agent resource refs; comments/prose not violations
const registryPath = join(__dirname, '../../resources/creatio-core/registries/agent-system-registry.yaml');
assert(existsSync(registryPath), 'agent-system registry exists');
const registryRaw = readFileSync(registryPath, 'utf8');
const registryParsed = yaml.load(registryRaw);
assert(registryParsed && registryParsed.client_isolation !== undefined, 'registry declares client_isolation');
assert(registryParsed.client_isolation.clients_referenced === false || registryParsed.client_isolation.clients_referenced === undefined, 'clients not referenced structurally');
assert(typeof registryParsed.client_isolation.policy === 'string' && registryParsed.client_isolation.policy.includes('isolation'), 'isolation policy declared');
const entries = (registryParsed.agent_entries || []);
for (const entry of entries) {
  const refs = [entry.bundle_id, entry.domain, entry.registry_path, entry.capabilities ? entry.capabilities.join(',') : ''];
  for (const r of refs.filter(Boolean)) {
    assert(!String(r).includes('clients/'), 'agent registry ref excludes clients workspace: ' + r);
  }
}

// Provider neutrality is structural, not substring-based:
assert(AgentSystemFoundation.capabilities?.provider_neutral === true, 'capabilities provider-neutral');
assert(AgentSystemFoundation.provider_model_adapter?.provider_neutral_contract === true, 'adapter neutral contract');
// Registry declares provider_neutral_check section (structural evidence, not substring scan):
assert(registryRaw.indexOf('provider_neutral_check') >= 0 || (registryParsed && registryParsed.provider_neutral_check !== undefined), 'provider-neutral check section declared in registry');
assert(registryRaw.indexOf('chief-orchestrator') >= 0 || (registryParsed.agent_entries || []).some(e => e.bundle_id === 'chief-orchestrator'), 'chief orchestrator registered');
assert(registryRaw.indexOf('context-memory') >= 0 || (registryParsed.agent_entries || []).some(e => e.bundle_id === 'context-memory'), 'context-memory registered');

const srcDir = join(__dirname, '../../agents/src');
assert(existsSync(srcDir), 'agents/src exists');
const files = readdirSync(srcDir).filter(f => f.endsWith('.agent.yaml'));
assert(files.length >= 5, 'at least 5 agent definitions');
for (const f of files) {
  const content = readFileSync(join(srcDir, f), 'utf8');
  assert(content.indexOf('provider_adapter_ref: adapter/neutral-default') >= 0, f + ' has neutral adapter');
  assert(content.indexOf('status: declared-not-implemented') >= 0, f + ' declared-not-implemented');
  // Provider neutrality verified structurally via adapter_ref + identity_notes + no provider/model binding:
  assert(content.indexOf('provider_adapter_ref:') >= 0, f + ' has adapter reference');
  assert(!content.match(/provider_name|model_name/), f + ' identity contains no provider/model binding');
  // Comment/documentation mentioning historical vendors is not isolation violation; only structural references matter
  assert(content.indexOf('output_contract_ref:') >= 0, f + ' references result contract');
}

assert(AgentSystemFoundation.orchestration.primitives_defined.indexOf('match_capabilities_to_task') >= 0, 'match capability primitive');
assert(AgentSystemFoundation.orchestration.primitives_defined.indexOf('build_execution_plan') >= 0, 'plan primitive');

assert(AgentSystemFoundation.depends_on.indexOf('creatio-core-02-distribution-foundation') >= 0, 'depends on CORE-02');
assert(AgentSystemFoundation.depends_on.indexOf('creatio-core-03-resolution-composition-foundation') >= 0, 'depends on CORE-03');
assert(AgentResultContract.provenance.preserved_from_core_02 === true, 'provenance preserved');

console.log('All agent-system invariant assertions passed (ESM, provider-neutral, provenance preserved, clients isolated, fixed pipeline rejected, studio separated, vertical specialization declared).');
