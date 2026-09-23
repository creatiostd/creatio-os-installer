// CREATIO-CORE-04 — Agent Result Contract (Provider-Neutral)
// =====================================================================
// Deterministic communication contract between agents and orchestrator.
// Only fields architecturally justified by execution needs; no speculative
// fields, no provider-specific fields, no execution-model coupling.
//
// Boundaries (binding):
// - Status represents execution lifecycle (not provider state machine).
// - Result/summary is primary output (required for all completed runs).
// - Evidence supports result (optional but strongly recommended).
// - Artifacts are exported references (optional; path/name only, never content embedded).
// - Risks/recommendations/nextActions only when the agent's mandate justifies advice.
// - Confidence only when the agent's domain has a calibrated measure; never fabricated.
// - Provenance preserved from CORE-02/CORE-03 (observed_at, observer, evidence_ref, fingerprint).
// =====================================================================

const AgentResultContract = {
  contract_id: 'creatio-core-04-agent-result',
  version: '0.1.0-experimental',
  status: 'experimental',

  // Execution lifecycle (deterministic; independent of any provider):
  status: {
    allowed: [
      'pending',      // declared, not yet invoked
      'started',      // invocation accepted by adapter/runtime
      'in_progress',  // work ongoing (optional intermediate)
      'completed',    // finished; result valid
      'failed',       // finished; result invalid; errors documented
      'cancelled',    // invocation terminated; partial results allowed with status=cancelled
      'deferred',     // capability not required; no invocation performed
    ],
    required: true,
    transition_policy: 'monotonic_forward_or_terminal; no silent retry',
  },

  // Primary output (always present for completed/failed/cancelled):
  result: {
    type: 'object',
    required: true,
    fields: {
      summary: { required: true, description: 'concise outcome description; max 500 chars recommended' },
      detail: { required: false, description: 'extended explanation; optional' },
    },
  },

  // Evidence (optional; must reference external artifact, never embed full data):
  evidence: {
    required: false,
    fields: {
      refs: { required: false, description: 'array of evidence references (path, url, fingerprint)' },
      observed_at: { required: false, description: 'ISO-8601; must match provenance.observed_at when present' },
      observer: { required: false, description: 'agent identity that produced evidence' },
    },
  },

  // Artifacts (optional; references only; content never embedded):
  artifacts: {
    required: false,
    fields: {
      items: [{ name: 'string', path: 'string', fingerprint: 'sha256:[a-f0-9]{64}' }],
    },
  },

  // Advisory fields (only where agent mandate justifies):
  advisory: {
    required: false,
    fields: {
      risks: { required: false, description: 'identified risks; array of strings' },
      recommendations: { required: false, description: 'action recommendations; array of strings' },
      next_actions: { required: false, description: 'suggested follow-up steps; array of strings' },
      confidence: { required: false, description: 'calibrated confidence; number in [0,1] only when domain supports calibration; never fabricated' },
    },
  },

  // Provenance (preserved from CORE-02/03; never rewritten):
  provenance: {
    required: true,
    preserved_from_core_02: true,
    fields: {
      observed_at: 'ISO-8601 timestamp',
      observer: 'agent identifier that produced this result',
      evidence_ref: 'reference to supporting evidence (optional)',
      fingerprint: 'sha256:[a-f0-9]{64} (format verified; content verification deferred per CORE-02)',
    },
  },

  // Inspector / auditor fields (for observability/provenance):
  metadata: {
    required: false,
    fields: {
      agent_id: 'string (identity of agent producing result)',
      capability_ids: 'array of capability identifiers invoked',
      invocation_id: 'string (unique invocation reference for correlation)',
      started_at: 'ISO-8601; when invocation began',
      completed_at: 'ISO-8601; when result finalized',
      provider_adapter_ref: 'string (adapter reference; NOT provider name / model); provider-neutral',
    },
  },

  // Rejected models (independent challenge embedded):
  rejected_models: [
    'provider_specific_result_shape',
    'embedded_full_evidence_content',
    'fabricated_confidence_score',
    'fixed_pipeline_result_structure',
    'silent_mutation_of_result_after_completion',
    'provider_named_in_result_contract',
  ],
};

export default AgentResultContract;
