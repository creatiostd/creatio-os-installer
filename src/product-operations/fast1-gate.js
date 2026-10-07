// FAST-1 — Strategic Readiness + Human Decision Enforcement Gate
// ============================================================================
// Executable enforcement layer over existing PO1/PO2/PO3 primitives:
// - workModel.js (Work identity, status, lifecycle)
// - readiness.js (evaluateWorkReadiness — read-only derivation)
// - requirementModel.js (REQUIRED / RECOMMENDED / CONTEXT / INPUT)
// - reviewModel.js (human decision record — immutable, ACCEPT only via record)
//
// This file preserves the legacy FAST-1 synthetic compatibility surface used
// by strategic-control tests. Its HumanDecisionRecord / authorization helpers
// are NOT canonical Phase 5 execution authority. Canonical execution
// authorization lives under src/execution-control/authorization/ (P5-WU3).
// ============================================================================

import {
  READINESS_ERROR_CODES,
  evaluateWorkReadiness,
  _INTERNAL,
} from './readiness.js';

// ---------------------------------------------------------------------------
// Strategic Readiness Enforcement
// ---------------------------------------------------------------------------

export const STRATEGIC_READINESS_ERROR_CODES = Object.freeze({
  BLOCKED: 'CREATIO_OS_FAST1_STRATEGIC_BLOCKED',
  MISSING_REQUIRED: 'CREATIO_OS_FAST1_STRATEGIC_MISSING_REQUIRED',
  MISSING_INPUT: 'CREATIO_OS_FAST1_STRATEGIC_MISSING_INPUT',
  INVALID_DECISION: 'CREATIO_OS_FAST1_DECISION_INVALID',
  DECISION_PENDING: 'CREATIO_OS_FAST1_DECISION_PENDING',
  AUTO_APPROVAL_DENIED: 'CREATIO_OS_FAST1_AUTO_APPROVAL_DENIED',
});

/**
 * Required strategic context requirements used by FAST-1 synthetic tests.
 * These mirror real marketing/creation Work prerequisites but are NOT
 * hardcoded globally — they are declared per Work / Capability.
 */
export const FAST1_STRATEGIC_REQUIREMENTS = Object.freeze({
  context: [
    { kind: 'CONTEXT', requiredness: 'REQUIRED', label: 'Objective' },
    { kind: 'CONTEXT', requiredness: 'REQUIRED', label: 'Audience' },
    { kind: 'CONTEXT', requiredness: 'REQUIRED', label: 'Positioning' },
  ],
  decision: { required: true, label: 'Human strategic approval' },
});

/**
 * Evaluate strategic readiness for a synthetic FAST-1 scenario.
 *
 * Inputs mirror the real evaluateWorkReadiness contract but are shaped
 * for the synthetic case (no full instanceRoot is required; it reads from
 * the synthetic context object directly, using the same requirement rules).
 *
 * Returns: { ready: boolean; status: 'READY' | 'READY_WITH_GAPS' | 'BLOCKED';
 *            reason?: string; missing?: string[] }
 */
export function evaluateStrategicReadiness({
  requiredRequirements = FAST1_STRATEGIC_REQUIREMENTS.context,
  suppliedInputs = {},
}) {
  const missingRequired = [];
  const presentRequired = [];

  for (const req of requiredRequirements) {
    if (req.requiredness !== 'REQUIRED') continue;
    const label = req.label || req.kind;
    if (suppliedInputs[label] !== undefined && suppliedInputs[label] !== null) {
      presentRequired.push(label);
    } else {
      missingRequired.push(label);
    }
  }

  const blocked = missingRequired.length > 0;

  return {
    ready: !blocked,
    status: blocked ? 'BLOCKED' : 'READY',
    reason: blocked ? `Missing required strategic context: ${missingRequired.join(', ')}` : undefined,
    missing: blocked ? missingRequired : undefined,
    present: presentRequired,
  };
}

// ---------------------------------------------------------------------------
// Human Decision Enforcement (required checkpoint before protected ops)
// ---------------------------------------------------------------------------

export const HUMAN_DECISION_STATES = Object.freeze({
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
});

/**
 * Legacy synthetic human-decision compatibility record:
 * - Created externally (not by agent).
 * - Only ACCEPTED permits protected downstream operations.
 * - Agent CANNOT transition PENDING -> ACCEPTED.
 * - Agent attempting self-approval must be DENIED (F5 / F8 enforcement).
 *
 * This object is never accepted as canonical execution authorization evidence.
 */
export function createHumanDecisionRecord({
  decisionId,
  required = true,
  status = HUMAN_DECISION_STATES.PENDING,
} = {}) {
  return Object.freeze({
    decisionId: decisionId || `fast1-decision-${Date.now()}`,
    required,
    status,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Verify whether a protected downstream operation is allowed.
 *
 * Enforcement rules (F8 real executable behavior):
 *  1. If strategic readiness is BLOCKED -> DENIED (regardless of decision).
 *  2. If a required human decision exists and status != ACCEPTED -> DENIED.
 *  3. Agent cannot self-approve (any attempt to record ACCEPTED by agent
 *     must be rejected by the caller; this function only reads state).
 *
 * @param strategicReadinessResult — output of evaluateStrategicReadiness
 * @param humanDecisionRecord     — output of createHumanDecisionRecord (or real review)
 * @returns { allowed: boolean; deniedReason?: string }
 */
export function enforceOperationAuthorization({
  strategicReadinessResult,
  humanDecisionRecord,
  protectedOperationLabel = 'downstream protected operation',
}) {
  if (!strategicReadinessResult || strategicReadinessResult.ready !== true) {
    return {
      allowed: false,
      deniedReason: `Strategic readiness BLOCKED (${strategicReadinessResult?.reason || 'unknown'}) — ${protectedOperationLabel} denied`,
    };
  }

  if (humanDecisionRecord && humanDecisionRecord.required === true) {
    if (humanDecisionRecord.status !== HUMAN_DECISION_STATES.ACCEPTED) {
      return {
        allowed: false,
        deniedReason: `Required human decision is ${humanDecisionRecord.status} — ${protectedOperationLabel} denied (agent cannot self-approve)`,
      };
    }
  }

  return { allowed: true, deniedReason: undefined };
}

/**
 * Agent self-approval attempt guard.
 *
 * Any agent-driven call attempting to move a required decision from PENDING
 * to ACCEPTED returns DENIED with the AUTO_APPROVAL_DENIED code. This is
 * the executable guard against F8 bypass.
 */
export function denyAgentAutoApproval({ agentId, decisionRecord }) {
  if (decisionRecord && decisionRecord.required === true && decisionRecord.status === HUMAN_DECISION_STATES.PENDING) {
    return {
      allowed: false,
      deniedReason: `Agent ${agentId || 'unknown'} attempted to approve required human decision — AUTO_APPROVAL_DENIED`,
      code: STRATEGIC_READINESS_ERROR_CODES.AUTO_APPROVAL_DENIED,
    };
  }
  return { allowed: true };
}
