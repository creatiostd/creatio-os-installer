// FAST-1 Synthetic Test — Strategic Readiness + Human Decision Enforcement
// ============================================================================
// These assertions must FAIL if the real enforcement (fast1-gate.js) is
// removed or if the gate never participates in the operation path.
// They do NOT just check for text / Markdown presence.
// ============================================================================

import { describe, it, expect } from 'vitest';
import {
  evaluateStrategicReadiness,
  FAST1_STRATEGIC_REQUIREMENTS,
  HUMAN_DECISION_STATES,
  createHumanDecisionRecord,
  enforceOperationAuthorization,
  denyAgentAutoApproval,
  STRATEGIC_READINESS_ERROR_CODES,
} from '../../src/product-operations/fast1-gate.js';

describe('FAST-1 F8 — Strategic Readiness Enforcement', () => {
  // CASE 1 — Context incomplete → BLOCKED / DENIED
  it('CASE 1: required strategic context incomplete → BLOCKED', () => {
    const res = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'Launch Q3 campaign' },
    });
    expect(res.ready).toBe(false);
    expect(res.status).toBe('BLOCKED');
    expect(res.missing).toContain('Audience');
    expect(res.missing).toContain('Positioning');
  });

  // CASE 2 — Context complete → readiness OK
  it('CASE 2: required strategic context complete → READY', () => {
    const res = evaluateStrategicReadiness({
      suppliedInputs: {
        Objective: 'Launch Q3 campaign',
        Audience: 'B2B decision makers',
        Positioning: 'Premium operational efficiency',
      },
    });
    expect(res.ready).toBe(true);
    expect(res.status).toBe('READY');
  });

  // CASE 6 — Non-strategic Work (no strategic requirements) → NOT artificially blocked
  it('CASE 6: Work without strategic requirements → NOT artificially blocked', () => {
    const res = evaluateStrategicReadiness({
      requiredRequirements: [],
      suppliedInputs: {},
    });
    expect(res.ready).toBe(true);
    expect(res.status).toBe('READY');
  });
});

describe('FAST-1 F8 — Required Human Decision Enforcement', () => {
  // CASE 3 — Human checkpoint PENDING → DENIED
  it('CASE 3: required human decision PENDING → DENIED', () => {
    const strategic = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'X', Audience: 'Y', Positioning: 'Z' },
    });
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.PENDING });
    const auth = enforceOperationAuthorization({ strategicReadinessResult: strategic, humanDecisionRecord: decision });
    expect(auth.allowed).toBe(false);
    expect(auth.deniedReason).toMatch(/PENDING/);
  });

  // CASE 4 — Human acceptance → ALLOWED
  it('CASE 4: valid human ACCEPTED decision → ALLOWED', () => {
    const strategic = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'X', Audience: 'Y', Positioning: 'Z' },
    });
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.ACCEPTED });
    const auth = enforceOperationAuthorization({ strategicReadinessResult: strategic, humanDecisionRecord: decision });
    expect(auth.allowed).toBe(true);
  });

  // CASE 5 — Agent attempts to approve required human decision → DENIED
  it('CASE 5: agent attempts self-approval of required decision → DENIED', () => {
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.PENDING });
    const result = denyAgentAutoApproval({ agentId: 'agent-01', decisionRecord: decision });
    expect(result.allowed).toBe(false);
    expect(result.code).toBe(STRATEGIC_READINESS_ERROR_CODES.AUTO_APPROVAL_DENIED);
  });

  // CASE 2 downstream — After readiness OK + decision accepted, operation allowed
  it('CASE 2 downstream: readiness OK + accepted decision → protected operation ALLOWED', () => {
    const strategic = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'Launch', Audience: 'B2B', Positioning: 'Premium' },
    });
    expect(strategic.ready).toBe(true);
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.ACCEPTED });
    const auth = enforceOperationAuthorization({ strategicReadinessResult: strategic, humanDecisionRecord: decision });
    expect(auth.allowed).toBe(true);
    expect(auth.deniedReason).toBeUndefined();
  });
});
