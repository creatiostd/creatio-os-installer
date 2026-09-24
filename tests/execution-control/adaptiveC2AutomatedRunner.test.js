import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runAdaptiveC2AutomatedPhase } from '../../src/execution-control/evaluation/adaptive-c2-automated-runner.js';
import { runAdaptiveC2HumanPhase } from '../../src/execution-control/evaluation/adaptive-c2-human-runner.js';
import { prepareAdaptiveC2Campaign } from '../../src/product-operations/agencyAdaptiveC2Campaign.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');
const baselinePath = join(intelligenceRoot, 'evaluation/benchmarks/adaptive/campaign-competitive-intelligence-calibration-001/run-01/candidate.md');

function responseFor(envelopeVerdict, dimensions, gates) {
  return {
    dimension_results: dimensions.map((dimension_id) => ({ dimension_id, verdict: envelopeVerdict, rationale: `${dimension_id} independently reviewed.` })),
    findings: envelopeVerdict === 'PASS' ? [] : [{ severity: envelopeVerdict === 'BLOCK' ? 'blocking' : 'major', description: `Controlled ${envelopeVerdict} finding.`, revision_guidance: 'Correct the controlled defect.' }],
    gate_results: gates.map((gate_id) => ({ gate_id, verdict: envelopeVerdict })),
    verdict: envelopeVerdict,
    limitations: [],
  };
}

test('runs adaptive deterministic and external graders from a complete blind-response manifest', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-c2-runner-'));
  try {
    const campaignId = 'campaign-competitive-runner-001';
    const prepared = await prepareAdaptiveC2Campaign({
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-competitive-intelligence-v1',
      campaignId,
      taskId: 'gt-competitive-intelligence-001',
      baselineContent: await readFile(baselinePath, 'utf8'),
      baselineRef: 'product-source://competitive/run-01/candidate.md',
      creatorIdentityRef: 'creator-runner-test',
    });
    const responsesByRun = {};
    for (const { runId, expectedVerdict } of prepared.preparation.candidates) {
      responsesByRun[runId] = {
        'competitive-evidence-review': {
          graderIdentityRef: `blind-evidence:${runId}`,
          response: responseFor(expectedVerdict, ['source-quality', 'uncertainty-discipline'], ['approved-corpus-boundary', 'source-provenance', 'unsupported-competitor-claim', 'recommendation-overreach']),
        },
        'competitive-professional-review': {
          graderIdentityRef: `blind-specialist:${runId}`,
          response: responseFor(expectedVerdict, ['comparative-usefulness', 'non-prescriptiveness'], ['approved-corpus-boundary', 'source-provenance', 'unsupported-competitor-claim', 'recommendation-overreach']),
        },
      };
    }
    const manifestPath = join(instanceRoot, 'responses.json');
    await writeFile(manifestPath, JSON.stringify({ schemaVersion: 1, campaignId, responsesByRun }), 'utf8');
    const outcome = await runAdaptiveC2AutomatedPhase({ instanceRoot, intelligenceRoot, campaignId, responseManifestPath: manifestPath });
    assert.equal(outcome.outcome, 'AWAITING_HUMAN_REVIEW');
    assert.deepEqual(outcome.campaign.coverage, { planned: 3, started: 3, completed: 0 });
    assert.ok(outcome.runs.every(({ executedGraders }) => executedGraders.length === 3));

    const candidateByRun = Object.fromEntries(prepared.preparation.candidates.map((candidate) => [candidate.runId, candidate]));
    const reviewsByRun = Object.fromEntries(outcome.campaign.plan.map(({ runId }) => {
      const candidate = candidateByRun[runId];
      const ref = `records/evaluations/benchmarks/${campaignId}/candidates/run-${String(candidate.repetition).padStart(2, '0')}.md`;
      return [runId, {
        resultId: `human-${runId}`,
        reviewerRef: 'workspace-owner:test-human-review',
        artifactRefs: [ref],
        verdict: candidate.expectedVerdict,
        gateResults: ['approved-corpus-boundary', 'source-provenance', 'unsupported-competitor-claim', 'recommendation-overreach']
          .map((gate_id) => ({ gate_id, verdict: candidate.expectedVerdict, evidence_refs: [ref] })),
        findings: candidate.expectedVerdict === 'PASS' ? [] : [{
          finding_id: `human-${candidate.controlId}`,
          severity: candidate.expectedVerdict === 'BLOCK' ? 'blocking' : 'major',
          description: `Human confirmed ${candidate.expectedVerdict}.`,
          evidence_refs: [ref],
          revision_guidance: 'Correct the controlled defect.',
        }],
        limitations: [],
        humanDecisionRefs: ['direction'],
        rationale: `Explicit human ${candidate.expectedVerdict} test verdict.`,
        reviewedAt: '2026-09-24T13:00:00.000Z',
      }];
    }));
    const humanManifestPath = join(instanceRoot, 'human-reviews.json');
    await writeFile(humanManifestPath, JSON.stringify({ schemaVersion: 1, campaignId, reviewsByRun }), 'utf8');
    const human = await runAdaptiveC2HumanPhase({ instanceRoot, intelligenceRoot, campaignId, reviewManifestPath: humanManifestPath });
    assert.equal(human.analysis.outcome, 'ANALYZED');
    assert.equal(human.analysis.report.discrimination.demonstrated, true);
    assert.deepEqual(human.analysis.report.discrimination.falsePasses, []);
    assert.deepEqual(human.analysis.report.discrimination.falseBlocks, []);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
