// FAST-5B — Execution Context Builder (projection, not new authority)
// Separates control plane from execution context — does NOT replace canonical work.
export function buildExecutionContext({ work, capability, executor = 'claude-code-html', allowedFields = [] }) {
  // Only export fields relevant to execution; strip governance / promotion / audit / git / authorization prose
  const clean = {};
  // Minimal projection from work — never include FAST status / promotion / canonical state / audit
  const proj = work?.executionBrief || work?.creativeBrief || work?.concept || {};
  const fieldsToCarry = allowedFields.length ? allowedFields : ['objective','audience','approvedConcept','approvedRoute','creativeDirection','executionBrief','assets','constraints'];
  for (const k of fieldsToCarry) if (proj[k] !== undefined) clean[k] = proj[k];
  return { executionContext: clean, executorSelected: executor, controlPlaneStripped: true, provenanceFrom: work?.id || 'unknown' };
}
