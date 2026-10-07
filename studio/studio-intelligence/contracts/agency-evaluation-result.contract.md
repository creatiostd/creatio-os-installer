# Agency Evaluation Result Contract V1

## Purpose

Define the durable evidence emitted by one grader evaluating one artifact set
for one Golden Task or bounded Service execution. Results are append-only
observations and never modify the evaluation profile that produced them.

## Required identity

- `result_id`: unique result identity;
- `run_id`: execution identity shared by results from the same benchmark run;
- `task_id`: Golden Task or bounded task identity;
- `subject_type`: `service` or `adaptive-loop`;
- exactly one governed subject identity: `service_id` for a Service or `loop_id`
  for an adaptive loop; the other identity is null;
- `profile_version`: evaluation profile version or registry schema version;
- `grader_id` and `grader_type`;
- `creator_identity_ref`: opaque execution identity used to verify separation;
- `grader_identity_ref`: opaque execution identity of the actual evaluator;
- `evaluated_artifact_refs`: exact artifact versions inspected;
- `started_at` and `completed_at`.

## Required evaluation content

- `dimension_results`: one result per assigned dimension;
- `findings`: observable issues with severity, evidence, and revision guidance;
- `gate_results`: explicit result for every applicable gate;
- `verdict`: `PASS`, `REVISE`, `BLOCK`, or `NOT_EVALUATED`;
- `limitations`: missing evidence, inspection limits, and uncertainty;
- `human_decision_refs`: references only; never inferred acceptance.

A result with `grader_type: human` additionally requires
`human_review_attestation` containing the reviewer reference, review timestamp,
and rationale. Other grader types must not fabricate this attestation.

Each dimension result records `dimension_id`, `verdict`, `rationale`, and
`evidence_refs`. A numeric score is optional diagnostic metadata. It has no
authority to override a finding, gate, verdict, or human decision.

## Integrity rules

- result identity must bind task, run, profile, grader, and artifact versions;
- `subject_type`, subject identity, and `profile_version` must match the opened
  run and current governed definition;
- a result verdict cannot be less severe than any submitted dimension or gate
  verdict;
- a specialist critic cannot share the Creator execution identity;
- missing required evidence produces `NOT_EVALUATED` or a declared failing
  gate, never a guessed result;
- every `BLOCK` or `REVISE` finding contains actionable guidance unless action
  would itself be unsafe;
- results are immutable after completion; corrections create a superseding
  result linked through `supersedes_result_id`;
- provider telemetry may be attached outside the canonical result but cannot
  become a quality dimension or authority signal.

## Boundary

An Evaluation Result is evidence. It does not constitute human acceptance,
canonical promotion, publication authorization, or proof of business impact.
