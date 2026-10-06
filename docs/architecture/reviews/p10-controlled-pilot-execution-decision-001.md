# Phase 10 Controlled Pilot Execution Decision — Decision Package

Status: **APPROVED BY WORKSPACE OWNER — EXACT CONTROLLED PILOT EXECUTION AUTHORIZED**

```yaml
decision_id: P10-CONTROLLED-PILOT-EXECUTION-DECISION-001
phase: 10
checkpoint: P10-PILOT3
prepared_at: "2026-10-05"
decision_owner: workspace-owner
human_approval_recorded: true
decision: GO_CONTROLLED_PILOT_EXECUTION
approved_by: workspace-owner
approved_at: "2026-10-05"
approval_scope: exact-binding-only
source_checkpoint: P10-PILOT2
source_status: controlled-pilot-preflight-completed
preflight_record: docs/architecture/reviews/p10-controlled-pilot-preflight-verification-001.md
pilot_progression_decision: docs/architecture/reviews/p10-pilot-progression-decision-001.md

concrete_pilot_binding:
  client:
    client_id: creatio-studio
    name: Creatio Studio
    identity_source: client-identity.json
    identity_verified_on: "2026-10-05"
  work:
    work_id: p10-controlled-pilot-internal-strategy-brief-001
    title: Phase 10 controlled pilot — internal strategy brief
    materialized_before_approval: false
    scope: >-
      Execute one bounded, non-visual internal strategy/text work item through
      the existing governed execution path and produce only a local draft
      Runtime-backed Deliverable for verification.
    need: >-
      Prove that a real Creatio Studio client binding can traverse Work, Job,
      human authority, governed continuation, autonomy audit, resource
      enforcement, Execution Control admission, Runtime, and draft Deliverable
      creation while preserving the provider/model boundary without expanding
      production authority.
    objectives:
      - preserve exact creatio-studio client isolation
      - exercise the existing governed execution path once
      - produce only local draft output and durable audit evidence
      - verify interruption, stop, resource, and provider/model boundaries
      - preserve all permanent human gates and Phase 7 production flags
  execution_path:
    - create the exact Work above after explicit workspace-owner approval
    - bind a canonical intake record and Job to client_id/work_id
    - obtain canonical human authorization for the autonomy envelope
    - issue and verify the client/work-bound autonomy envelope
    - call Execution Control admitAndExecute with governedAutonomy enabled
    - require governed continuation plus persisted audit before Runtime
    - allow Runtime to produce only a local draft runtime-build Deliverable
  execution_binding:
    executor: CLAUDE_CODE
    adapter: null
    rationale: >-
      The current canonical router selects CLAUDE_CODE for non-visual strategy
      and text work. This routing identity does not itself grant provider,
      connector, publication, spending, or production authority.
  autonomy_envelope_policy:
    permitted_capabilities:
      - execution.continue
    permitted_actions:
      - advance-step
    provider_constraints:
      - provider: openai
        models:
          - gpt-5.6-sol
    provider_constraint_role: >-
      Required envelope constraint only. This local Runtime-only pilot does not
      request a provider/model pair and does not authorize or imply a live
      provider invocation.
    side_effect_classes:
      - local-draft-write
    validity_policy: maximum 120 minutes from canonical envelope issuance
    usage_limits:
      max_invocations: 1
      max_input_tokens: 12000
      max_output_tokens: 4000
      max_total_tokens: 16000
      max_runtime_attempts: 1
      max_provider_attempts: 1
      max_elapsed_ms: 120000
    stop_conditions:
      - operator-stop
      - any-external-side-effect-request
      - client-or-work-binding-drift
      - provider-or-model-mismatch
      - resource-limit-reached-or-exceeded
      - protected-operation-without-fresh-human-approval
  governed_continuation_request:
    capability: execution.continue
    action: advance-step
    side_effect_class: local-draft-write
    provider_included: false
    model_included: false
    rationale: >-
      Provider/model enforcement is conditional on an explicit requested
      provider or model. This pilot has adapter: null and is limited to a local
      Runtime-backed draft, so no provider/model identity is requested for the
      continuation decision.
  authority_boundaries:
    production_approval_granted: false
    live_external_side_effects_allowed: false
    connector_production_approval_change_allowed: false
    ready_for_live_external_side_effects_change_allowed: false
    publication_allowed: false
    spending_allowed: false
    destructive_external_action_allowed: false
    credential_scope_expansion_allowed: false
    automatic_provider_fallback_allowed: false
    same_inflight_mutation_automatic_retry_allowed: false
    automatic_pilot_promotion_allowed: false
    automatic_production_promotion_allowed: false
    protected_actions_remain_human_controlled: true
    self_approval_allowed: false
    runtime_may_grant_business_authority: false
    po8_a1_branch_gate_preserved: true

execution_state:
  work_created: false
  job_created: false
  autonomy_envelope_issued: false
  runtime_execution_started: false
  external_side_effect_executed: false

approval_effect_if_workspace_owner_says_GO:
  authorize_only: this exact client/work controlled-pilot execution
  does_not_authorize:
    - production approval
    - connector production enablement
    - live external side effects
    - publication
    - spending
    - destructive external actions
    - credential-scope expansion
    - provider/model fallback
    - automatic pilot or production promotion
```

## Decision requested

The workspace owner approved execution of **exactly this binding** on
2026-10-05. Approval applies only to `client_id: creatio-studio` and
`work_id: p10-controlled-pilot-internal-strategy-brief-001` inside the limits
above. The envelope retains a provider/model constraint because that field is
required by the envelope contract, but the governed-continuation request for
this local pilot omits provider/model and therefore does not authorize a live
provider invocation. Any change to client, Work, executor, provider/model
request, resource limits, side-effect class, or authority boundary requires a
new decision.

The proposed Work is intentionally non-visual and internal so the first
controlled pilot exercises the real governed path while keeping publication,
connectors, spending, destructive actions, credential changes, and production
promotion outside the authorized envelope.

## Execution gate

Workspace-owner approval is now recorded durably. No Work or Job for this
pilot has yet been created, no autonomy envelope has been issued, and Runtime
has not yet been called. Execution may proceed only for the exact approved
binding and authority limits above.
