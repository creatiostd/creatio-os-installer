// FAST-1 Synthetic Test — Strategic Readiness + Human Decision Enforcement
// ============================================================================

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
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
  test('CASE 1: required strategic context incomplete → BLOCKED', () => {
    const res = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'Launch Q3 campaign' },
    });
    assert.strictEqual(res.ready, false);
    assert.strictEqual(res.status, 'BLOCKED');
    assert.ok(res.missing.includes('Audience'));
    assert.ok(res.missing.includes('Positioning'));
  });

  test('CASE 2: required strategic context complete → READY', () => {
    const res = evaluateStrategicReadiness({
      suppliedInputs: {
        Objective: 'Launch Q3 campaign',
        Audience: 'B2B decision makers',
        Positioning: 'Premium operational efficiency',
      },
    });
    assert.strictEqual(res.ready, true);
    assert.strictEqual(res.status, 'READY');
  });

  test('CASE 6: Work without strategic requirements → NOT artificially blocked', () => {
    const res = evaluateStrategicReadiness({
      requiredRequirements: [],
      suppliedInputs: {},
    });
    assert.strictEqual(res.ready, true);
    assert.strictEqual(res.status, 'READY');
  });
});

describe('FAST-1 F8 — Required Human Decision Enforcement', () => {
  test('CASE 3: required human decision PENDING → DENIED', () => {
    const strategic = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'X', Audience: 'Y', Positioning: 'Z' },
    });
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.PENDING });
    const auth = enforceOperationAuthorization({ strategicReadinessResult: strategic, humanDecisionRecord: decision });
    assert.strictEqual(auth.allowed, false);
    assert.ok(/PENDING/.test(auth.deniedReason));
  });

  test('CASE 4: valid human ACCEPTED decision → ALLOWED', () => {
    const strategic = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'X', Audience: 'Y', Positioning: 'Z' },
    });
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.ACCEPTED });
    const auth = enforceOperationAuthorization({ strategicReadinessResult: strategic, humanDecisionRecord: decision });
    assert.strictEqual(auth.allowed, true);
  });

  test('CASE 5: agent attempts self-approval of required decision → DENIED', () => {
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.PENDING });
    const result = denyAgentAutoApproval({ agentId: 'agent-01', decisionRecord: decision });
    assert.strictEqual(result.allowed, false);
    assert.strictEqual(result.code, STRATEGIC_READINESS_ERROR_CODES.AUTO_APPROVAL_DENIED);
  });

  test('CASE 2 downstream: readiness OK + accepted decision → protected operation ALLOWED', () => {
    const strategic = evaluateStrategicReadiness({
      suppliedInputs: { Objective: 'Launch', Audience: 'B2B', Positioning: 'Premium' },
    });
    assert.strictEqual(strategic.ready, true);
    const decision = createHumanDecisionRecord({ required: true, status: HUMAN_DECISION_STATES.ACCEPTED });
    const auth = enforceOperationAuthorization({ strategicReadinessResult: strategic, humanDecisionRecord: decision });
    assert.strictEqual(auth.allowed, true);
    assert.strictEqual(auth.deniedReason, undefined);
  });
});
