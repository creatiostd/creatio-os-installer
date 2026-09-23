# Agency Golden Task Contract V1

## Purpose

Define controlled cases used to develop and calibrate Agency Evaluation
profiles. A Golden Task represents a professional problem with inspectable
inputs and expected characteristics; it is not a preferred prose answer.

## Required fields

- `task_id` and `service_id`;
- `status`: `drafted`, `human-reviewed`, or `calibration-approved`;
- `synthetic`: always `true` for repository-owned V1 cases;
- `brief`: bounded objective, audience, constraints, and required decisions;
- `input_evidence`: facts, sources, unknowns, and contradictions supplied to
  the executor;
- `required_outputs`: inspectable artifacts expected from the Service;
- `evaluation_dimensions`: references to the Service evaluation profile;
- `expected_characteristics`: properties a strong response should exhibit;
- `known_failure_modes`: errors a grader must detect;
- `human_review`: reviewer state and review record reference.

## Design rules

Golden Tasks must be difficult enough to distinguish shallow completion from
professional work. They must include ambiguity, tradeoffs, or uncertainty where
the Service requires judgment. They must not encode a real client, private
material, provider, model, or one exact answer as the target.

Expected characteristics and failure modes are observable evaluation anchors.
They must not prescribe wording or reward imitation of a reference artifact.

## Maturity and authority

- `drafted` cases may validate structure only;
- `human-reviewed` cases have an accountable human review record;
- `calibration-approved` cases may enter a calibrated benchmark suite after
  repeated evaluation and disagreement analysis.

No Golden Task status changes a Service decision, accepts an artifact, or
grants publication authority.

