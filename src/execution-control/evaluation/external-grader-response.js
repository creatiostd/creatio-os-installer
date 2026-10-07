import { createHash } from 'node:crypto';

const VERDICTS = new Set(['PASS', 'REVISE', 'BLOCK']);
const SEVERITY_MAP = Object.freeze({
  minor: 'minor',
  low: 'minor',
  medium: 'minor',
  major: 'major',
  high: 'major',
  blocking: 'blocking',
  critical: 'critical',
});

function invalid(message) {
  const error = new Error(message);
  error.code = 'CREATIO_OS_EXTERNAL_GRADER_RESPONSE_INVALID';
  return error;
}

function requireVerdict(value, field) {
  if (!VERDICTS.has(value)) throw invalid(`${field} must be PASS, REVISE, or BLOCK`);
  return value;
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) throw invalid(`${field} is required`);
  return value.trim();
}

function findingId(artifactRef, description, index) {
  const digest = createHash('sha256').update(`${artifactRef}\0${description}\0${index}`).digest('hex').slice(0, 20);
  return `external-finding-${digest}`;
}

export function normalizeExternalGraderResponse({ response, artifactRef }) {
  if (!response || typeof response !== 'object' || Array.isArray(response)) throw invalid('response must be an object');
  requireText(artifactRef, 'artifactRef');
  if (!Array.isArray(response.dimension_results) || !Array.isArray(response.findings) || !Array.isArray(response.gate_results)) {
    throw invalid('dimension_results, findings, and gate_results must be arrays');
  }
  const dimensionResults = response.dimension_results.map((item, index) => ({
    dimension_id: requireText(item?.dimension_id || item?.dimension, `dimension_results[${index}].dimension_id`),
    verdict: requireVerdict(item?.verdict, `dimension_results[${index}].verdict`),
    rationale: requireText(item?.rationale, `dimension_results[${index}].rationale`),
    evidence_refs: [artifactRef],
  }));
  const findings = response.findings.map((item, index) => {
    const description = requireText(item?.description || item?.summary, `findings[${index}].description`);
    const severity = SEVERITY_MAP[item?.severity];
    if (!severity) throw invalid(`findings[${index}].severity is unsupported`);
    return {
      finding_id: typeof item.finding_id === 'string' && item.finding_id.length > 0
        ? item.finding_id
        : findingId(artifactRef, description, index),
      severity,
      description,
      evidence_refs: [artifactRef],
      revision_guidance: requireText(item?.revision_guidance, `findings[${index}].revision_guidance`),
    };
  });
  const gateResults = response.gate_results.map((item, index) => ({
    gate_id: requireText(item?.gate_id, `gate_results[${index}].gate_id`),
    verdict: requireVerdict(item?.verdict, `gate_results[${index}].verdict`),
    evidence_refs: [artifactRef],
  }));
  const limitations = typeof response.limitations === 'string'
    ? [requireText(response.limitations, 'limitations')]
    : response.limitations;
  if (!Array.isArray(limitations) || limitations.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
    throw invalid('limitations must be a string or an array of non-empty strings');
  }
  return {
    dimension_results: dimensionResults,
    findings,
    gate_results: gateResults,
    verdict: requireVerdict(response.verdict, 'verdict'),
    limitations: limitations.map((item) => item.trim()),
  };
}
