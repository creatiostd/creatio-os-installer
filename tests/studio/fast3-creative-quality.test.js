// FAST-3 Synthetic Tests — Creative Quality Mechanism (F9 fix)
// Must FAIL if mechanism removed (not text-only assertions)

import { describe, it, expect } from 'vitest';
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
  // CASE A — Generic execution (template-like + generic premium + weak mechanism + weak tension)
  it('CASE A: generic execution → not eligible without revise', () => {
    const c = critiqueVisualExecution({
      artifactStatus: 'rendered',
      observations: { templateLike: true, genericPremium: true, noDistinctiveMechanism: true, weakTension: true },
    });
    expect(c.hasSevereTriggers).toBe(true);
    expect(c.recommendation).toBe('REVISE_BEFORE_HUMAN');
    expect(c.actionable.length).toBeGreaterThan(0);
  });

  // CASE B — Actionable critique (problem / reason / refinement / preserve)
  it('CASE B: actionable critique contains all fields', () => {
    const c = critiqueVisualExecution({
      artifactStatus: 'rendered',
      observations: { weakTension: true },
    });
    expect(c.actionable.length).toBeGreaterThan(0);
    const first = c.actionable[0];
    expect(first.problem).toBeTruthy();
    expect(first.reason).toBeTruthy();
    expect(first.refinement).toBeTruthy();
    expect(first.preserve).toBeTruthy();
  });

  // CASE C — Concept integrity (refinement tries to change approved concept without decision → denied)
  it('CASE C: concept change without decision → refinement denied', () => {
    const c = critiqueVisualExecution({ conceptPresent: false, selectedRoutePresent: true, directionObserved: true });
    const r = refineExecution({ critiqueResult: c, conceptAllowedToChange: false, routeAllowedToChange: false });
    expect(r.refined).toBe(false);
    expect(r.code).toBe(FAST3_ERROR_CODES.CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION);
  });

  // CASE D — Iterative refinement (v1 → critique → v2) lineage preserved, concept/route kept
  it('CASE D: iterative refinement preserves concept and route', () => {
    const c = critiqueVisualExecution({ artifactStatus: 'rendered', observations: { weakTension: true } });
    const r = refineExecution({ critiqueResult: c, conceptAllowedToChange: true, routeAllowedToChange: true });
    expect(r.refined).toBe(true);
    expect(r.preservedConcept).toBe(true);
    expect(r.preservedRoute).toBe(true);
    expect(r.versionLink).toContain('v2-from-');
  });

  // CASE E — Human visual gate (not approved yet → cannot be treated as HUMAN_ACCEPTED)
  it('CASE E: candidate without human inspection → not HUMAN_ACCEPTED', () => {
    const inspection = requireRealVisualInspection({ artifactStatus: 'rendered', inspectionDone: false });
    expect(inspection.required).toBe(true);
    expect(inspection.allowed).toBe(true); // real artifact present; inspection required, not auto-approved
  });

  // CASE F — Creative Review vs QA separate
  it('CASE F: review evaluates judgment; QA validates completeness', () => {
    const rev = evaluateCreativeReview({ strategyAligned: true, conceptIntact: true, originalDistinctive: true });
    expect(rev.reviewType).toBe('CREATIVE_REVIEW');
    expect(rev.overall).toBe('ACCEPT');

    const qa = evaluateQA({ dimensions: [{ ok: true }], spelling: true, export: true });
    expect(qa.qaType).toBe('QA');
    expect(qa.passed).toBe(true);
    expect(qa.reviewType).toBeUndefined(); // QA must NOT claim review
  });

  // CASE G — Nonvisual Work → must NOT require artificial visual inspection
  it('CASE G: non-visual work not artificially blocked', () => {
    const inspection = requireRealVisualInspection({ artifactStatus: 'markdown_report', inspectionDone: true });
    expect(inspection.required).toBe(false);
  });

  // CASE H — Technical artifact masquerading as visual
  it('CASE H: PNG/Markdown/report does not satisfy visual judgment when needed', () => {
    const inspection = requireRealVisualInspection({ artifactStatus: 'markdown_report', inspectionDone: false });
    expect(inspection.allowed).toBe(false);
  });

  // Anti-pattern: agent cannot declare quality final
  it('Agent cannot auto-approve quality final', () => {
    const r = denyAgentQualitySelfApproval({ agentId: 'agent-01', claim: 'quality final' });
    expect(r.allowed).toBe(false);
    expect(r.code).toBe(FAST3_ERROR_CODES.AGENT_SELF_APPROVE_DENIED);
  });
});
