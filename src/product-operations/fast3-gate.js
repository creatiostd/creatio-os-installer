// FAST-3 — Creative Quality Gate (F9 fix)
// ============================================================================
// Executable mechanism — NOT documentation only; NOT a score; NOT agent self-approval.
// Preserves creative-quality / real-visual behavior. Execution authorization
// is owned by src/execution-control/authorization/ and is intentionally not
// imported into this creative-quality gate.
// ============================================================================

export const FAST3_ERROR_CODES = Object.freeze({
  GENERIC_PREMIUM: 'CREATIO_OS_FAST3_GENERIC_PREMIUM',
  TEMPLATE_LOOK: 'CREATIO_OS_FAST3_TEMPLATE_LOOK',
  MINIMALISM_EMPTY: 'CREATIO_OS_FAST3_MINIMALISM_EMPTY',
  WEAK_BRAND_SPECIFICITY: 'CREATIO_OS_FAST3_WEAK_BRAND_SPECIFICITY',
  NO_DISTINCTIVE_MECHANISM: 'CREATIO_OS_FAST3_NO_MECHANISM',
  WEAK_COMPOSITIONAL_TENSION: 'CREATIO_OS_FAST3_WEAK_TENSION',
  AESTHETIC_WITHOUT_CONCEPT: 'CREATIO_OS_FAST3_AESTHETIC_NO_CONCEPT',
  DIRECTION_MISMATCH: 'CREATIO_OS_FAST3_DIRECTION_MISMATCH',
  CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION: 'CREATIO_OS_FAST3_CONCEPT_ROUTE_CHANGED',
  REAL_VISUAL_REQUIRED: 'CREATIO_OS_FAST3_REAL_VISUAL_REQUIRED',
  AGENT_SELF_APPROVE_DENIED: 'CREATIO_OS_FAST3_SELF_APPROVE_DENIED',
});

// ---------------------------------------------------------------------------
// Critique — evaluates a materialized artifact against criteria
// ---------------------------------------------------------------------------

export function critiqueVisualExecution({
  artifactStatus = 'rendered', // 'rendered' | 'svg_source' | 'markdown_report' | 'text_description'
  conceptPresent = true,
  selectedRoutePresent = true,
  directionObserved = true,
  observations = {}, // { templateLike?, genericPremium?, weakSpecificity?, weakTension?, mechanismPresent?, brandSpecific?, conceptLinked?, directionMatched? }
} = {}) {
  const triggers = [];
  const actionable = [];

  // OWS2 — real visual required when visual judgment applies
  if (artifactStatus !== 'rendered' && artifactStatus !== 'visual_inspection_done') {
    triggers.push({ code: FAST3_ERROR_CODES.REAL_VISUAL_REQUIRED, category: 'inspection', message: 'Real visual artifact required for quality judgment (OWS2); SVG source / markdown / description insufficient' });
  }

  // Anti-pattern detection (methodology, not rigid enum)
  if (observations.templateLike) {
    triggers.push({ code: FAST3_ERROR_CODES.TEMPLATE_LOOK, category: 'distinctiveness', message: 'Template-like appearance detected' });
    actionable.push({ problem: 'Template appearance', reason: 'Mechanism not distinctive; relies on default structure', refinement: 'Introduce distinctive visual mechanism; vary composition/grid/typography behavior from default template', preserve: 'Concept + selected route' });
  }
  if (observations.genericPremium) {
    triggers.push({ code: FAST3_ERROR_CODES.GENERIC_PREMIUM, category: 'language', message: 'Generic "premium" language / aesthetic without mechanism' });
    actionable.push({ problem: 'Generic premium framing', reason: 'Terms (premium/minimalist/editorial) substitute mechanism', refinement: 'Replace with specific mechanism; define typography behavior / image behavior / color behavior explicitly', preserve: 'Concept + route + brand' });
  }
  if (observations.minimalismEmpty) {
    triggers.push({ code: FAST3_ERROR_CODES.MINIMALISM_EMPTY, category: 'composition', message: 'Minimalism without compositional intent' });
    actionable.push({ problem: 'Empty minimalism', reason: 'Space used without tension or hierarchy intent', refinement: 'Introduce compositional tension; define spacing/grid/scale relationships explicitly', preserve: 'Concept' });
  }
  if (observations.weakSpecificity) {
    triggers.push({ code: FAST3_ERROR_CODES.WEAK_BRAND_SPECIFICITY, category: 'brand', message: 'Low brand specificity' });
  }
  if (observations.noDistinctiveMechanism) {
    triggers.push({ code: FAST3_ERROR_CODES.NO_DISTINCTIVE_MECHANISM, category: 'mechanism', message: 'No distinctive visual mechanism' });
    actionable.push({ problem: 'No mechanism', reason: 'Execution lacks organizing visual idea', refinement: 'Select mechanism from direction (typography / grid / rhythm / color / image treatment) and apply consistently', preserve: 'Route' });
  }
  if (observations.weakTension) {
    triggers.push({ code: FAST3_ERROR_CODES.WEAK_COMPOSITIONAL_TENSION, category: 'composition', message: 'Weak compositional tension' });
    actionable.push({ problem: 'Weak tension', reason: 'Hierarchy / scale / spacing not creating visual dynamics', refinement: 'Adjust contrast between headline / body / image; introduce directional axis or rhythm', preserve: 'Concept + mechanism' });
  }
  if (observations.aestheticWithoutConcept) {
    triggers.push({ code: FAST3_ERROR_CODES.AESTHETIC_WITHOUT_CONCEPT, category: 'concept', message: 'Aesthetic without concept linkage' });
    actionable.push({ problem: 'Aesthetic disconnected', reason: 'Visual choices not traceable to approved concept / message', refinement: 'Re-link visual mechanism to concept; ensure message / image / composition express same idea', preserve: 'Concept (do not silently change)' });
  }

  // Concept / route integrity (FAST-1 preserved; refinement must not change without decision)
  if (!conceptPresent) {
    triggers.push({ code: FAST3_ERROR_CODES.AESTHETIC_WITHOUT_CONCEPT, category: 'integrity', message: 'Concept missing — cannot evaluate alignment' });
  }
  if (!selectedRoutePresent) {
    triggers.push({ code: FAST3_ERROR_CODES.DIRECTION_MISMATCH, category: 'integrity', message: 'Selected route not applied — direction mismatch possible' });
  }
  if (!directionObserved) {
    triggers.push({ code: FAST3_ERROR_CODES.DIRECTION_MISMATCH, category: 'execution', message: 'Direction not observable in execution' });
  }

  const severeCodes = new Set([
    FAST3_ERROR_CODES.TEMPLATE_LOOK,
    FAST3_ERROR_CODES.GENERIC_PREMIUM,
    FAST3_ERROR_CODES.NO_DISTINCTIVE_MECHANISM,
    FAST3_ERROR_CODES.WEAK_COMPOSITIONAL_TENSION,
  ]);
  const hasSevere = triggers.some(t => severeCodes.has(t.code));

  return {
    critiqueId: `fast3-critique-${Date.now()}`,
    artifactStatus,
    triggers,
    actionable,
    conceptPreserved: conceptPresent,
    routePreserved: selectedRoutePresent,
    directionObserved,
    hasSevereTriggers: hasSevere,
    recommendation: hasSevere ? 'REVISE_BEFORE_HUMAN' : (triggers.length > 0 ? 'REVISE' : 'CANDIDATE'),
    needsRealVisualCheck: artifactStatus !== 'rendered' && artifactStatus !== 'visual_inspection_done',
  };
}

// ---------------------------------------------------------------------------
// Refinement — produces actionable guidance, preserves concept/route
// ---------------------------------------------------------------------------

export function refineExecution({
  critiqueResult,
  conceptAllowedToChange = false,
  routeAllowedToChange = false,
} = {}) {
  // Preserve concept / selected route unless human decision explicitly allows change (FAST-1 gate)
  if (!conceptAllowedToChange && critiqueResult.conceptPreserved === false) {
    return {
      refined: false,
      reason: 'Concept missing / changed; refinement blocked. Return to human decision checkpoint (FAST-1).',
      code: FAST3_ERROR_CODES.CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION,
      preservedConcept: true,
      preservedRoute: true,
      newVersionLink: critiqueResult.critiqueId,
    };
  }
  if (!routeAllowedToChange && critiqueResult.routePreserved === false) {
    return {
      refined: false,
      reason: 'Selected route altered without human decision; refinement blocked.',
      code: FAST3_ERROR_CODES.CONCEPT_ROUTE_CHANGED_WITHOUT_DECISION,
      preservedConcept: critiqueResult.conceptPreserved,
      preservedRoute: true,
    };
  }

  const refinements = critiqueResult.actionable.map(a => ({
    problem: a.problem,
    why: a.reason,
    refinement: a.refinement,
    preserve: a.preserve || 'Concept + selected route',
  }));

  return {
    refined: true,
    versionLink: `v2-from-${critiqueResult.critiqueId}`,
    refinements,
    preservedConcept: true,
    preservedRoute: true,
    needsHumanInspection: true, // refined version must go back to visual inspection
  };
}

// ---------------------------------------------------------------------------
// Human Visual Inspection — requires real artifact (OWS2)
// ---------------------------------------------------------------------------

export function requireRealVisualInspection({ artifactStatus = 'unknown', inspectionDone = false }) {
  if (inspectionDone) return { required: false, allowed: true };
  if (artifactStatus === 'rendered' || artifactStatus === 'visual_inspection_done') {
    return { required: true, allowed: true, reason: 'Real visual artifact present — inspection required before presentation' };
  }
  return { required: true, allowed: false, reason: 'Real visual artifact missing (OWS2); SVG/Markdown/text description insufficient for quality judgment', code: FAST3_ERROR_CODES.REAL_VISUAL_REQUIRED };
}

// ---------------------------------------------------------------------------
// Creative Review (formal judgment — after human inspection accepted)
// ---------------------------------------------------------------------------

export function evaluateCreativeReview({
  strategyAligned = true,
  conceptIntact = true,
  directionQuality = true,
  originalDistinctive = true,
  executionQuality = true,
  suitableForDeliverable = true,
  coherent = true,
  genericnessDetected = false,
  unresolvedRisks = [],
} = {}) {
  const outcomes = [];
  if (!strategyAligned) outcomes.push('MISALIGNED_WITH_STRATEGY');
  if (!conceptIntact) outcomes.push('CONCEPT_CORRUPTED');
  if (!directionQuality) outcomes.push('DIRECTION_QUALITy_LOW');
  if (!originalDistinctive) outcomes.push('NOT_DISTINCTIVE');
  if (genericnessDetected) outcomes.push('GENERIC_EXECUTION');
  if (unresolvedRisks.length > 0) outcomes.push('UNRESOLVED_RISKS');

  const overall = outcomes.length === 0 ? 'ACCEPT' : (outcomes.some(o => ['CONCEPT_CORRUPTED','NOT_DISTINCTIVE','GENERIC_EXECUTION'].includes(o)) ? 'REJECT' : 'REVISE');

  return {
    reviewId: `fast3-review-${Date.now()}`,
    outcomes,
    overall,
    reviewType: 'CREATIVE_REVIEW', // NOT QA; distinction preserved
    requiresQA: true,
  };
}

// ---------------------------------------------------------------------------
// QA — deterministic / completeness (separate from Review)
// ---------------------------------------------------------------------------

export function evaluateQA({ dimensions = [], formats = [], spelling = true, assets = true, export: exportOk = true }) {
  const failures = [];
  if (dimensions.some(d => !d.ok)) failures.push('DIMENSION_FAIL');
  if (formats.some(f => !f.ok)) failures.push('FORMAT_FAIL');
  if (!spelling) failures.push('SPOKING_FAIL');
  if (!assets) failures.push('ASSET_FAIL');
  if (!exportOk) failures.push('EXPORT_FAIL');
  return {
    qaType: 'QA', // NOT review
    failures,
    passed: failures.length === 0,
  };
}

// ---------------------------------------------------------------------------
// Agent self-approval guard (creative quality — agent cannot declare final)
// ---------------------------------------------------------------------------

export function denyAgentQualitySelfApproval({ agentId, claim = 'quality final' }) {
  return {
    allowed: false,
    deniedReason: `Agent ${agentId || 'unknown'} attempted to declare ${claim} — AGENT_CAN_AUTOAPPROVE = NO`,
    code: FAST3_ERROR_CODES.AGENT_SELF_APPROVE_DENIED,
  };
}
