# HANDOFF-7-TO-8-001 — Tool and Connector Plane to Agency Operations Control Plane

Status: **ACCEPTED BY WORKSPACE OWNER — Phase 8 entry approved**

```yaml
handoff_id: HANDOFF-7-TO-8-001
source_phase: 7
destination_phase: 8
source_surface: codex-desktop
source_provider: native
source_branch: feat/agency-phase3
source_commit: 886e5ec
phase7_implementation_commit: 9911363
phase6_continuity_commit: 886e5ec
validated_at: "2026-09-28"
verdict: PASS_WITH_RECORDED_LIMITATIONS

connector_contract:
  status: PASS
  evidence:
    - connector selection requires an explicit binding_id
    - connector and capability mismatches fail closed
    - connector health is separate and missing or unavailable health fails closed
    - side-effect class is inspectable before execution
    - protected side effects require declared authorization
    - normalized outputs remain reference-only and explicitly untrusted
    - provider fallback and capability discovery fallback are absent

credential_boundary:
  status: PASS
  evidence:
    - credential references are opaque credref references
    - credential scope is bound to client, connector, environment, and capability
    - wrong-client, wrong-connector, wrong-environment, and wrong-capability use fails closed
    - recognizable secret material is rejected from credential references and scope metadata
    - validation errors do not echo rejected sensitive values

provider_adapter:
  status: PASS
  evidence:
    - provider and model identity are explicit
    - invocation correlation, timing, attempts, usage, and failure provenance are normalized
    - timeout, malformed response, refusal, rate limit, partial result, and provider failure are distinct outcomes
    - retries are opt-in, bounded, and require explicit idempotency support
    - provider failure provenance drops recognizable secret material
    - provider output receives no business, approval, publication, spending, or canonical-promotion authority

authority_and_memory:
  status: PASS
  evidence:
    - connector resolution grants no authority
    - protected side effects remain governed by upstream authorization and policy evidence
    - provider partial or failed execution fails closed in grader execution
    - connector results are untrusted evidence
    - Context and Institutional Memory retain explicit reviewed/accepted promotion boundaries
    - no connector or provider path promotes Context or Memory automatically

connector_inventory:
  - id: documents-primary
    classification: declared
    scope: focused-test-fixture-only
    production_approved: false
  - id: local-fs
    classification: structurally-ready
    scope: legacy bounded filesystem adapter; not registered or bound through the Phase 7 connector registry
    production_approved: false
  - id: opensquad
    classification: structurally-ready
    scope: legacy compatibility adapter; not registered or bound through the Phase 7 connector registry
    production_approved: false
  - id: provider-model-execution-adapter
    classification: validated
    scope: provider/model execution adapter; not a domain connector
    production_approved: false

validation:
  git_diff_check: PASS
  secret_pattern_scan: PASS
  targeted_phase7_and_authority_matrix: "84 tests, 84 pass, 0 fail"
  full_regression: "2455 tests, 2454 pass, 1 fail, 0 skip"
  sole_full_regression_failure: "tests/product-operations/po8RealUseReadiness.test.js A1 requires main or cru1-prep-corrective; current branch feat/agency-phase3"
  new_regressions: none

open_limitations:
  - PO8 A1 remains an environment/branch integration gate and was not weakened or bypassed
  - no connector is production-approved
  - no live domain connector, provider account, credential material, publication binding, spending binding, or destructive binding is installed
  - local-fs and opensquad predate the Phase 7 registry and are not represented as Phase 7 bound connectors
  - connector install, update, disable, and rollback lifecycle is not implemented
  - Phase 8 must fail closed for any external capability without an explicit validated binding and credential scope

human_acceptance:
  decision: APPROVED
  accepted_by: workspace-owner
  accepted_at: "2026-09-28"
  required_before_phase8: true

ready_for_phase8_contract_consumption: true
ready_for_live_external_side_effects: false
next_safe_action: begin P8 Job Control while preserving all recorded Phase 7 limitations and fail-closed boundaries
```

## Closure boundary

This handoff closes the provider-neutral connector-plane foundation only. It
does not certify a live external provider or domain connector. Phase 8 may
consume the explicit binding, credential-reference, normalized execution, and
provenance contracts after human acceptance, but it must continue to fail
closed whenever a concrete connector is absent, unbound, unhealthy, outside
credential scope, or not authorized for a protected side effect.

No Phase 8 implementation was started while producing this record.
