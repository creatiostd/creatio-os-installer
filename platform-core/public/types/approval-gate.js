// W4 — Platform Core / Public / Types / Approval Gate
// ============================================================================
// Generic approval/gate primitive. Core knows the SHAPE of a decision
// and the SHAPE of a requirement; the workflow (Studio, vertical) knows
// the substance.
//
// Concepts exposed:
//   - subject: opaque reference to the artifact (or set of artifacts)
//              that the decision applies to
//   - decision_state: the outcome of a single decision (one of
//                     approved, rejected, deferred, pending)
//   - approval_requirement: a description that a subject requires a
//                           decision of a particular shape before
//                           some transition may proceed
//   - actor: opaque reference to the human/agent that issued a decision
//   - timestamp: ISO-8601 string
//   - blocking: whether the decision gates the next transition
//   - reason: opaque explanation string
//
// Core does NOT encode Creatio-specific approval methodology. The
// meaning of "delivery approval", "checkpoint", "human-in-the-loop"
// is owned by the interpreter.

export const APPROVAL_DECISION_STATES = Object.freeze([
  'approved',
  'rejected',
  'deferred',
  'pending',
]);

export function isApprovalDecisionState(value) {
  return typeof value === 'string' && APPROVAL_DECISION_STATES.includes(value);
}

export function isOpaqueRef(value) {
  return typeof value === 'string' && value.length > 0;
}

export function validateApprovalDecision(decision) {
  if (!decision || typeof decision !== 'object') {
    return { ok: false, reason: 'decision must be an object' };
  }
  if (!isOpaqueRef(decision.subject)) {
    return { ok: false, reason: 'subject must be a non-empty string' };
  }
  if (!isApprovalDecisionState(decision.decision_state)) {
    return {
      ok: false,
      reason: `decision_state must be one of: ${APPROVAL_DECISION_STATES.join(', ')}`,
    };
  }
  if (decision.actor !== undefined && !isOpaqueRef(decision.actor)) {
    return { ok: false, reason: 'actor must be a non-empty string when present' };
  }
  if (typeof decision.timestamp !== 'string' || decision.timestamp.length === 0) {
    return { ok: false, reason: 'timestamp must be a non-empty string' };
  }
  if (typeof decision.blocking !== 'boolean') {
    return { ok: false, reason: 'blocking must be a boolean' };
  }
  if (decision.reason !== undefined && typeof decision.reason !== 'string') {
    return { ok: false, reason: 'reason must be a string when present' };
  }
  return { ok: true };
}

export function validateApprovalRequirement(req) {
  if (!req || typeof req !== 'object') {
    return { ok: false, reason: 'requirement must be an object' };
  }
  if (!isOpaqueRef(req.subject)) {
    return { ok: false, reason: 'subject must be a non-empty string' };
  }
  if (req.decision_shape !== undefined && typeof req.decision_shape !== 'object') {
    return { ok: false, reason: 'decision_shape must be an object when present' };
  }
  if (typeof req.blocking !== 'boolean') {
    return { ok: false, reason: 'blocking must be a boolean' };
  }
  return { ok: true };
}
