/**
 * Acceptance-gate.js — central deterministic ACCEPTED predicate.
 *
 * Single source of truth for whether a verdict of 'ACCEPT' is allowed to
 * become the terminal ACCEPTED state. Consumed by both the orchestrator
 * (scripts/ai-loop/orchestrator.js) and the loop controller
 * (src/lib/loopController.js) so no normal, resume, recovery, controller,
 * or verdict-processing path can reach ACCEPTED through a different route.
 *
 * Claude/Creator prose is never consulted here — only persisted, identity-
 * scoped artifacts (test-result.json evidence and the Critic's own review
 * artifact) are inputs.
 *
 * Contract:
 *   isAcceptanceEligible({ testGate, testEvidence, critic, identity })
 *     -> { eligible: boolean, reason: string }
 *
 *   testGate:  task.scope.testGate as configured by trusted task/operator
 *              config (or null/undefined when absent).
 *   testEvidence: persisted test-result.json content (or null).
 *   critic:    { verdict, runId, taskId, iteration, readOnlyValid }
 *              derived from the persisted codex-review.json artifact.
 *   identity:  { runId, taskId, iteration } — current authoritative identity.
 *
 * When testGate is absent or testGate.required !== true, only the TEST
 * EVIDENCE requirement is waived (backward compatibility: no test-evidence
 * gate is invented). Critic integrity — critic exists, verdict is ACCEPT,
 * identity matches, and the artifact is read-only-valid — is NEVER optional
 * and applies to every ACCEPT regardless of testGate presence.
 */

export const ACCEPTANCE_REJECTION_REASONS = Object.freeze({
  OPTIONAL_GATE_NOT_REQUIRED: 'OPTIONAL_GATE_NOT_REQUIRED',
  CRITIC_VERDICT_NOT_ACCEPT: 'CRITIC_VERDICT_NOT_ACCEPT',
  CRITIC_IDENTITY_MISMATCH: 'CRITIC_IDENTITY_MISMATCH',
  CRITIC_READ_ONLY_VIOLATION: 'CRITIC_READ_ONLY_VIOLATION',
  TEST_EVIDENCE_MISSING: 'TEST_EVIDENCE_MISSING',
  TEST_EVIDENCE_NOT_EXECUTED: 'TEST_EVIDENCE_NOT_EXECUTED',
  TEST_EVIDENCE_FAILED: 'TEST_EVIDENCE_FAILED',
  TEST_EVIDENCE_IDENTITY_MISMATCH: 'TEST_EVIDENCE_IDENTITY_MISMATCH',
  TEST_EVIDENCE_NO_COMMANDS: 'TEST_EVIDENCE_NO_COMMANDS',
  TEST_COMMAND_FAILED: 'TEST_COMMAND_FAILED',
  REQUIRED_GATE_SATISFIED: 'REQUIRED_GATE_SATISFIED',
});

/**
 * Central deterministic acceptance predicate.
 * Pure function — no I/O, no side effects.
 */
export function isAcceptanceEligible({ testGate, testEvidence, critic, identity } = {}) {
  const required = !!(testGate && testGate.required === true);
  const id = identity || {};

  // Critic integrity ALWAYS applies to every ACCEPT, regardless of whether a
  // trusted required test gate is configured. Only the TEST EVIDENCE
  // requirement below is optional when testGate.required !== true — an
  // absent/optional testGate must never be read as "bypass Critic integrity".
  if (!critic || critic.verdict !== 'ACCEPT') {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.CRITIC_VERDICT_NOT_ACCEPT };
  }

  if (critic.runId !== id.runId || critic.taskId !== id.taskId || critic.iteration !== id.iteration) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.CRITIC_IDENTITY_MISMATCH };
  }

  if (critic.readOnlyValid !== true) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.CRITIC_READ_ONLY_VIOLATION };
  }

  if (!required) {
    // Backward compatibility: no trusted required-gate configured — do not
    // invent a test-evidence requirement. Critic integrity above still
    // applies in full; only test-evidence checks below are skipped.
    return { eligible: true, reason: ACCEPTANCE_REJECTION_REASONS.OPTIONAL_GATE_NOT_REQUIRED };
  }

  if (!testEvidence) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.TEST_EVIDENCE_MISSING };
  }

  if (testEvidence.executed !== true) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.TEST_EVIDENCE_NOT_EXECUTED };
  }

  if (testEvidence.passed !== true) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.TEST_EVIDENCE_FAILED };
  }

  if (
    testEvidence.runId !== id.runId ||
    testEvidence.taskId !== id.taskId ||
    testEvidence.iteration !== id.iteration
  ) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.TEST_EVIDENCE_IDENTITY_MISMATCH };
  }

  if (!Array.isArray(testEvidence.commands) || testEvidence.commands.length === 0) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.TEST_EVIDENCE_NO_COMMANDS };
  }

  if (testEvidence.commands.some((c) => c.passed !== true)) {
    return { eligible: false, reason: ACCEPTANCE_REJECTION_REASONS.TEST_COMMAND_FAILED };
  }

  return { eligible: true, reason: ACCEPTANCE_REJECTION_REASONS.REQUIRED_GATE_SATISFIED };
}

/**
 * Deterministic, machine-readable snapshot of the acceptance gate state.
 * Used for state/audit exposure (status inspection), never for decisions
 * other than the predicate above.
 */
export function summarizeAcceptanceState({ testGate, testEvidence, critic, identity } = {}) {
  const required = !!(testGate && testGate.required === true);
  const id = identity || {};
  const executed = !!(testEvidence && testEvidence.executed === true);
  const passed = !!(testEvidence && testEvidence.passed === true);
  const commands = Array.isArray(testEvidence && testEvidence.commands)
    ? testEvidence.commands.map((c) => ({
        command: c.command ?? null,
        exitCode: typeof c.exitCode === 'number' ? c.exitCode : null,
        passed: c.passed === true,
      }))
    : [];

  const evidenceIdentityValid = !!(
    testEvidence &&
    testEvidence.runId === id.runId &&
    testEvidence.taskId === id.taskId &&
    testEvidence.iteration === id.iteration
  );

  const criticIdentityValid = !!(
    critic &&
    critic.runId === id.runId &&
    critic.taskId === id.taskId &&
    critic.iteration === id.iteration
  );

  const criticValid = !!(critic && criticIdentityValid && critic.readOnlyValid === true);

  const evaluation = isAcceptanceEligible({ testGate, testEvidence, critic, identity });

  return {
    required,
    executed,
    passed,
    commands,
    runId: id.runId ?? null,
    taskId: id.taskId ?? null,
    iteration: typeof id.iteration === 'number' ? id.iteration : null,
    evidenceValid: required ? evidenceIdentityValid : null,
    criticValid,
    eligible: evaluation.eligible,
    reason: evaluation.reason,
  };
}

export default { isAcceptanceEligible, summarizeAcceptanceState, ACCEPTANCE_REJECTION_REASONS };
