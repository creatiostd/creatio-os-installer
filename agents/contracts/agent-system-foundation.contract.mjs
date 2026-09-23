// CREATIO-CORE-04 — Agent System Foundation (Provider-Neutral)
// =====================================================================
// Defines agent identity, capabilities, registry, orchestration primitives,
// and provider/model adapter boundary. Independent of Claude, Codex,
// OpenAI, Anthropic, or any multi-agent framework.
//
// Nine-boundary architecture (binding):
// 1. Agent identity      — identity + capability mapping
// 2. Capabilities        — declared capabilities (not implementations)
// 3. Input/context        — required context per agent
// 4. Output/result        — AgentResultContract (provider-neutral)
// 5. Registry/discovery   — agent-registry.yaml + capability registry
// 6. Orchestration        — Chief Orchestrator decision primitive
// 7. Provider/model/runtime adapter — adapter reference only; no provider name
// 8. Studio knowledge     — methodology/reference; not agent identity
// 9. Vertical specialization — vertical-requested agents without core duplication
// =====================================================================

const AgentSystemFoundation = {
  contract_id: 'creatio-core-04-agent-system-foundation',
  version: '0.1.0-experimental',
  status: 'experimental',
  depends_on: [
    'creatio-core-02-distribution-foundation',
    'creatio-core-03-resolution-composition-foundation',
  ],

  // Essential shared agents declared (not fully implemented):
  // Foundation defines identity + capability mapping only. Domain intelligence
  // deferred to future iterations.
  shared_essential_agents: [
    { id: 'chief-orchestrator', domain: 'agent-system', role: 'orchestration' },
    { id: 'context-memory', domain: 'agent-system', role: 'knowledge' },
    { id: 'research-evidence', domain: 'agent-system', role: 'evidence' },
    { id: 'market-intelligence', domain: 'agent-system', role: 'intelligence' },
    { id: 'strategy', domain: 'agent-system', role: 'strategy' },
    { id: 'opportunity', domain: 'agent-system', role: 'opportunity' },
    { id: 'creative-director', domain: 'agent-system', role: 'creative' },
    { id: 'contrarian-red-team', domain: 'agent-system', role: 'critical-analysis' },
    { id: 'experiment-performance', domain: 'agent-system', role: 'measurement' },
    { id: 'learning', domain: 'agent-system', role: 'learning' },
  ],

  // Operational execution roles (not fully implemented):
  operational_execution_roles: [
    { id: 'planner', role: 'execution-planning' },
    { id: 'implementer', role: 'execution-implementation' },
    { id: 'reviewer', role: 'execution-review' },
    { id: 'tester', role: 'execution-test' },
    { id: 'debugger', role: 'execution-debug' },
  ],

  identity_model: {
    agent_identity: 'agent_id + domain + capability_ids + version_ref',
    duplicate_identity_policy: 'fail_on_duplicate_agent_id_within_domain',
    identity_separation: 'agent identity is independent of provider adapter, runtime, and studio knowledge',
  },

  capabilities: {
    definition: 'declared capability identifiers per agent; not implementations',
    mapping_policy: 'agent -> [capability_ids]; capability -> [required_capabilities]',
    provider_neutral: true, // capabilities do not reference Claude, Codex, OpenAI, Anthropic, or framework
  },

  input_context: {
    declaration: 'each agent declares required context types (not full context implementation)',
    required_context_types: ['task_context', 'project_context', 'capability_context', 'evidence_context'],
    source_of_truth: 'agent definition file + registry declaration',
  },

  output_result: {
    contract_reference: 'agents/contracts/agent-result.contract.js',
    required_shape: ['status', 'result.summary', 'provenance'],
    optional_shape: ['evidence', 'artifacts', 'advisory', 'metadata'],
    provider_neutral: true,
  },

  registry_discovery: {
    agent_registry: 'resources/creatio-core/registries/agent-system-registry.yaml',
    capability_registry: 'resources/creatio-core/registries/agent-system-capabilities.yaml',
    loader_policy: 'explicit_declaration_only; no filesystem_scan_for_unregistered_agents; no_network_fetch',
  },

  orchestration: {
    chief_orchestrator_role: 'decision primitive (not autonomous super-agent)',
    decision_primitive: 'capability-match: given task requirements, return agent/capability selection + ordering; NOT fixed pipeline; NOT every agent always runs',
    primitives_defined: [
      'match_capabilities_to_task',
      'select_agent_for_capability',
      'build_execution_plan',
      'observe_execution_result',
      'handle_execution_failure',
    ],
    rejection: [
      'fixed_pipeline_where_every_agent_runs',
      'autonomous_super_agent_with_unbounded_decision',
      'provider_specific_orchestration',
    ],
  },

  provider_model_adapter: {
    adapter_boundary: 'provider adapter maps agent identity to execution; adapter reference only; provider/model names not embedded in agent identity, contract, or registry',
    adapter_reference_policy: 'adapter_ref is provider-neutral identifier (e.g., adapter/claude-default, adapter/codex-default); adapter maps to provider/model at execution time',
    provider_neutral_contract: true,
    rejected_models: [
      'agent_identity_contains_provider_name',
      'agent_contract_requires_specific_model_version',
      'adapter_embedded_in_agent_definition',
    ],
  },

  studio_knowledge: {
    separation: 'studio knowledge (skills, workflows, quality standards) is consumed by agents, NOT agent identity; studio is reference source, not agent definition',
    reference_policy: 'agent declares studio_reference_ids; studio definitions live in separate layer',
  },

  vertical_specialization: {
    specialization_policy: 'vertical declares additional agents/capabilities without duplicating core agent definitions',
    request_policy: 'vertical can reference shared agents or declare specialized agents extending shared identity model',
    isolation: 'vertical agent definitions do not embed into core registry; referenced by declaration',
  },

  determinism_integrity: {
    same_declaration_bytes_policy: 'same agent identity + capability mapping => same registry entry => same orchestration decision framework',
    no_randomness: true,
    no_external_download: true,
    provenance_preserved: true, // from CORE-02/03
  },

  // Rejected architecture patterns (embedded Codex challenge):
  rejected_patterns: {
    overengineering: 'no framework-level abstraction beyond registry + contract; no plugin loader; no DI container',
    agent_proliferation: 'only identity + capability mapping declared; domain intelligence deferred',
    weak_contract: 'AgentResultContract defines exact fields; advisory fields optional and justified by mandate',
    provider_coupling: 'agent identity independent of provider; adapter reference only; no Claude/Codex/OpenAI/Anthropic in contracts',
    ambiguous_responsibility: '9-boundary separation defined above; identity ≠ capability ≠ input ≠ output ≠ registry ≠ orchestration ≠ adapter ≠ studio ≠ vertical',
    fixed_orchestration: 'Chief Orchestrator is decision primitive; no fixed pipeline; no mandatory all-agent execution',
    inability_to_specialize: 'vertical specialization policy declared; studio separation declared; registry allows extension',
    poor_observability: 'AgentResultContract requires provenance; metadata includes invocation correlation; no silent mutation',
  },
};

export default AgentSystemFoundation;
