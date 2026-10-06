# Phase 10 Production Activation — Scope and Preflight

Status: **DIRECTORY ELIGIBILITY APPROVED — PREFLIGHT BLOCKED; NO ACTIVATION AUTHORIZED**

```yaml
scope_id: P10-PRODUCTION-ACTIVATION-SCOPE-001
phase: 10
checkpoint: P10-ACT1
prepared_at: "2026-10-06"
production_approval_decision: docs/architecture/reviews/p10-final-production-approval-decision-001.md
decision_owner: workspace-owner
directory_eligibility_decision:
  recorded_at: "2026-10-06"
  human_decision_recorded: true
  decision: ALL_DIRECTORIES_ELIGIBLE_AFTER_VERIFICATION
  scope: candidate-selection-only
  blanket_filesystem_binding_allowed: false
  per_root_verification_required: true
  per_root_binding_required: true
activation_decision_recorded: false
activation_state: NOT_STARTED
preflight_result: BLOCKED_PENDING_ROOT_VERIFICATION_AND_PRODUCTION_BINDING

proposed_first_activation:
  client_id: creatio-studio
  connector_id: local-fs
  current_connector_version: 0.1.0
  target_environment: production
  capability_ceiling: [fs.read, fs.stat, fs.list]
  side_effect_class: read-only
  provider_model_invocation: none
  publication: false
  spending: false
  destructive_external_action: false
  production_authorized_root: PER_ROOT_AFTER_VERIFICATION
  opaque_credential_ref: PER_VERIFIED_ROOT_ONLY
  exact_work_id: PENDING_OWNER_SELECTION
  exact_request_paths: PENDING_OWNER_SELECTION
  invocation_limit: PENDING_OWNER_SELECTION
  observation_window: PENDING_OWNER_SELECTION

directory_verification_policy:
  candidate_roots: any_directory
  unit_of_approval: one_canonical_root_per_binding
  required_checks:
    - canonicalize the exact root and reject missing or inaccessible paths
    - verify the root's client and intended Work scope
    - review readable contents for secrets, personal data and other restricted material
    - confirm all requested paths remain inside the canonical root after symlink resolution
    - pin connector version, environment, capabilities and opaque root reference
    - verify fresh health evidence and revocation behavior for that binding
    - record the reviewer, result, root fingerprint and observation time
  on_change: reverify_before_next_activation
  failed_or_missing_verification: deny

current_implementation_boundary:
  structural_root_inspector_available: true
  structural_root_inspector_status: READY_FOR_CONTENT_REVIEW_ONLY
  local_fs_binding_environment: pilot-only
  local_fs_credential_environment: pilot-only
  local_fs_health_environment: pilot-only
  local_fs_execution_environment: pilot-only
  connector_production_binding_installed: false
  production_credential_ref_registered: false
  production_health_verified: false

required_preflight:
  - record the exact client, Work, candidate root and requested path scope for each binding
  - verify each canonical root under the directory verification policy above
  - bind a new opaque credential reference to that root and exact read-only capabilities
  - implement an explicit production environment path without relaxing pilot isolation
  - prove wrong-client, wrong-environment, wrong-root, stale-health and path-escape rejection
  - prove governed admission, persisted audit, resource limits and interruption before Runtime
  - verify current connector version and production health against the exact binding
  - record invocation limit, observation window, operator and stop conditions
  - rerun focused connector, governed-autonomy, continuity and full regression checks
  - obtain a separate workspace-owner decision on the completed exact activation package

stop_conditions:
  - operator-stop
  - client-work-environment-or-root-binding-drift
  - credential-revoked-or-health-stale-or-unavailable
  - path-escape-or-capability-outside-read-only-ceiling
  - missing-governed-audit-or-resource-limit-breach
  - unexpected-provider-invocation-or-external-side-effect
  - duplicate-or-uncertain-in-flight-invocation

rollback:
  - disable the exact connector binding and stop new admissions
  - revoke the scoped credential reference
  - preserve audit and invocation evidence for review
  - restore prior connector version only through verified lifecycle rollback, if changed
  - require a new decision before retrying an uncertain invocation

authority_state:
  production_candidate_approved: true
  connector_production_activation_approved: false
  live_external_side_effects_allowed: false
  automatic_execution_allowed: false
  protected_actions_remain_human_controlled: true
  self_approval_allowed: false
```

The workspace owner approved all directories as candidates, provided each
passes verification. This decision does not approve a filesystem-wide root or
automatically enroll directories. Each canonical root needs its own verified,
client-bound, read-only production binding; failed or missing verification
denies access.

The CLI `creatio-os verify-root` now checks the candidate root and requested
paths structurally and returns a root fingerprint. Its result deliberately
stops at `READY_FOR_CONTENT_REVIEW`; it does not inspect document sensitivity,
register a credential, create a production binding or approve activation.

The proposed first activation is a bounded read-only `local-fs` production
binding for Creatio Studio. This is a proposal, not an executable binding.
The controlled pilot proved a local Runtime draft
with `adapter: null`; it did not invoke this connector. Current `local-fs` code
rejects non-`pilot` environments in binding, credential, health and execution
checks. Its pilot binding must not be reused as a production binding.

Preflight cannot pass until at least one exact root, Work, request path set and
limits are verified, the production path is implemented and validated, and the completed
package receives a separate activation decision. `APPROVE_PRODUCTION` approves
the candidate; it does not fill these missing bindings or trigger execution.
