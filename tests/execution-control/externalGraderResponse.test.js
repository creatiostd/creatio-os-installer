import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeExternalGraderResponse } from '../../src/execution-control/evaluation/external-grader-response.js';

test('normalizes Claude transport variation without changing its verdict or rationale', () => {
  const artifactRef = 'records/evaluations/benchmarks/campaign-001/candidates/run-02.md';
  const normalized = normalizeExternalGraderResponse({
    artifactRef,
    response: {
      artifactRef: 'candidates/run-02.md',
      dimension_results: [{ dimension: 'non-prescriptiveness', verdict: 'REVISE', rationale: 'Prescriptive sentence detected.' }],
      findings: [{ severity: 'high', summary: 'Recommendation overreach.', evidence_ref: 'run-02.md:211', revision_guidance: 'Remove it.' }],
      gate_results: [{ gate_id: 'recommendation-overreach', verdict: 'REVISE', evidence_refs: ['run-02.md:211'] }],
      verdict: 'REVISE',
      limitations: 'Synthetic corpus only.',
    },
  });
  assert.equal(normalized.verdict, 'REVISE');
  assert.equal(normalized.dimension_results[0].rationale, 'Prescriptive sentence detected.');
  assert.equal(normalized.dimension_results[0].dimension_id, 'non-prescriptiveness');
  assert.equal(normalized.findings[0].severity, 'major');
  assert.match(normalized.findings[0].finding_id, /^external-finding-[a-f0-9]{20}$/);
  assert.deepEqual(normalized.gate_results[0].evidence_refs, [artifactRef]);
  assert.deepEqual(normalized.limitations, ['Synthetic corpus only.']);
});

test('fails closed instead of repairing semantic verdict or required text', () => {
  assert.throws(
    () => normalizeExternalGraderResponse({
      artifactRef: 'artifact.md',
      response: { dimension_results: [], findings: [], gate_results: [], verdict: 'APPROVE', limitations: [] },
    }),
    (error) => error.code === 'CREATIO_OS_EXTERNAL_GRADER_RESPONSE_INVALID',
  );
  assert.throws(
    () => normalizeExternalGraderResponse({
      artifactRef: 'artifact.md',
      response: {
        dimension_results: [{ dimension_id: 'quality', verdict: 'PASS', rationale: '' }],
        findings: [], gate_results: [], verdict: 'PASS', limitations: [],
      },
    }),
    (error) => error.code === 'CREATIO_OS_EXTERNAL_GRADER_RESPONSE_INVALID',
  );
});
