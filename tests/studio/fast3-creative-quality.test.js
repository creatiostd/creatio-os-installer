// FAST-3 Synthetic Tests — Creative Quality Mechanism (F9 fix)
// Must FAIL if mechanism removed (not text-only assertions)

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  critiqueVisualExecution,
  refineExecution,
  requireRealVisualInspection,
  evaluateCreativeReview,
  evaluateQA,
  denyAgentQualitySelfApproval,
  FAST3_ERROR_CODES,
} from '../../src/product-operations/fast3-gate.js';

describe('FAST-3 — Creative Quality Mechanism', () => {
  test('CASE A: generic execution → not eligible without revise', () => {
    const c = critiqueVisualExecution({
      artifactStatus: 'rendered',
      observations: { templateLike: true, genericPremium: true, noDistinctiveMechanism: true, weakTension: true },
    });
    assert.strictEqual(c.hasSevereTriggers, true);
    assert.strictEqual(c.recommendation, 'REVISE_BEFORE_HUMAN');
    assert.ok(c.actionable.length > 0);
  });

  test('CASE B: actionable critique contains all fields', () => {
    const c = critiqueVisualExecution({
      artifactStatus: 'rendered',
      observations: { weakTension: true },
    });
    assert.ok(c.actionable.length > 0);
    const first = c.actionable[0];
    assert.ok(first.problem);
    assert.ok(first.reason);
    assert.ok(first.refinement);
    assert.ok(first.preserve);
  });

  test('CASE C: concept change without decision → refinement denied', () => {
    const c = critiqueVisualExecution({ conceptPresent: false, selectedRoutePresent: true, directionObserved: true });
    const r = refineExecution({ critiqueResult: c, conceptAllowedToChange: false, routeAllowedToChange: false });
    assert.strictEqual(r.refined, false);
    assert.strictEqual(r.code, FAST3_ERROR_CODES.CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION);
  });

  test('CASE D: iterative refinement preserves concept and route', () => {
    const c = critiqueVisualExecution({ artifactStatus: 'rendered', observations: { weakTension: true } });
    const r = refineExecution({ critiqueResult: c, conceptAllowedToChange: true, routeAllowedToChange: true });
    assert.strictEqual(r.refined, true);
    assert.strictEqual(r.preservedConcept, true);
    assert.strictEqual(r.preservedRoute, true);
    assert.ok(r.versionLink.includes('v2-from-'));
  });

  test('CASE E: candidate without human inspection → not HUMAN_ACCEPTED', () => {
    const inspection = requireRealVisualInspection({ artifactStatus: 'rendered', inspectionDone: false });
    assert.strictEqual(inspection.required, true);
    assert.strictEqual(inspection.allowed, true);
  });

  test('CASE F: review evaluates judgment; QA validates completeness', () => {
    const rev = evaluateCreativeReview({ strategyAligned: true, conceptIntact: true, originalDistinctive: true });
    assert.strictEqual(rev.reviewType, 'CREATIVE_REVIEW');
    assert.strictEqual(rev.overall, 'ACCEPT');

    const qa = evaluateQA({ dimensions: [{ ok: true }], spelling: true, export: true });
    assert.strictEqual(qa.qaType, 'QA');
    assert.strictEqual(qa.passed, true);
    assert.strictEqual(qa.reviewType, undefined);
  });

  test('CASE F-export: evaluateQA public export false produces EXPORT_FAIL', () => {
    const qa = evaluateQA({ dimensions: [{ ok: true }], spelling: true, export: false });
    assert.strictEqual(qa.passed, false);
    assert.ok(qa.failures.includes('EXPORT_FAIL'));
  });

  test('CASE G: non-visual work not artificially blocked', () => {
    const inspection = requireRealVisualInspection({ artifactStatus: 'markdown_report', inspectionDone: true });
    assert.strictEqual(inspection.required, false);
  });

  test('CASE H: PNG/Markdown/report does not satisfy visual judgment when needed', () => {
    const inspection = requireRealVisualInspection({ artifactStatus: 'markdown_report', inspectionDone: false });
    assert.strictEqual(inspection.allowed, false);
  });

  test('Agent cannot auto-approve quality final', () => {
    const r = denyAgentQualitySelfApproval({ agentId: 'agent-01', claim: 'quality final' });
    assert.strictEqual(r.allowed, false);
    assert.strictEqual(r.code, FAST3_ERROR_CODES.AGENT_SELF_APPROVE_DENIED);
  });
});
