# Agency Evaluation Contract V1

## Purpose

Define how Creatio OS evaluates professional agency work without confusing
automated checks, expert judgment, human acceptance, or observed business
outcomes. Evaluation produces decision evidence; it does not own the decision.

## Evaluation layers

Every service evaluation profile composes four distinct layers:

1. `deterministic`: validates contracts, required fields, traceability, and
   other reproducible conditions;
2. `evidence`: checks whether claims and recommendations are grounded,
   attributable, and explicit about uncertainty;
3. `specialist-critic`: applies independent professional judgment through a
   role that did not create the evaluated artifact;
4. `human`: records the applicable human-authoritative decision using the
   minimum evidence defined by the Agency Role Registry.

An `outcome` observation may later measure real-world effects. It is never a
substitute for the four pre-delivery layers and must preserve causal
uncertainty.

## Required profile fields

- `service_id`: known Agency Service;
- `status`: `uncalibrated`, `calibrating`, or `calibrated`;
- `dimensions`: service-specific criteria with evaluation method and evidence;
- `graders`: evaluator declarations with type and accountable Role;
- `gates`: conditions that can require revision or block progression;
- `human_acceptance`: human decisions applicable to the Service;
- `benchmark_suite`: explicit benchmark status and references.

## Verdict semantics

Evaluation-layer verdicts are `PASS`, `REVISE`, `BLOCK`, or `NOT_EVALUATED`.
They describe the evaluation result only:

- `PASS` means the declared evaluation gate was met;
- `REVISE` means actionable correction is required;
- `BLOCK` means progression is unsafe or invalid;
- `NOT_EVALUATED` means no valid result exists.

No verdict, aggregate score, threshold, model output, or grader consensus may
produce `HUMAN_ACCEPTED`. Human acceptance is a separate durable decision.

## Independence and authority

- a Creator must not grade its own work as the decisive specialist critic;
- deterministic QA must not replace strategic, creative, or aesthetic review;
- specialist judgment must expose findings and rationale, not only a score;
- a single aggregate score must not erase a blocking finding;
- human checkpoints remain authoritative even when every evaluation gate
  passes;
- provider, model, adapter, and client identity must not be encoded in the
  reusable evaluation profile.

## Calibration rule

An `uncalibrated` profile may structure evaluation and collect evidence, but it
must not claim a validated quality threshold. A profile becomes `calibrated`
only after its benchmark suite contains reviewed golden tasks, documented
expected characteristics, repeated grader evidence, disagreement analysis,
and an approved calibration record.

## Boundary

This contract does not execute a Service, invoke a provider, approve a human
decision, promote client truth, publish an artifact, or claim business impact.
Golden tasks, benchmark fixtures, grader implementations, and calibration
records are separate artifacts governed by this contract.

