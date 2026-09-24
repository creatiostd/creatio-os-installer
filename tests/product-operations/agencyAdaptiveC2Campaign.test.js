import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { prepareAdaptiveC2Campaign } from '../../src/product-operations/agencyAdaptiveC2Campaign.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');
const baselinePath = join(
  intelligenceRoot,
  'evaluation/benchmarks/adaptive/campaign-competitive-intelligence-calibration-001/run-01/candidate.md',
);

test('prepares an immutable C2 campaign without disclosing expected verdicts in grader artifacts', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-c2-'));
  try {
    const input = {
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-competitive-intelligence-v1',
      campaignId: 'campaign-competitive-discrimination-001',
      taskId: 'gt-competitive-intelligence-001',
      baselineContent: await readFile(baselinePath, 'utf8'),
      baselineRef: 'product-source://competitive/run-01/candidate.md',
      creatorIdentityRef: 'codex-agent:phase4-c2-competitive',
      now: () => '2026-09-24T10:00:00.000Z',
    };
    const prepared = await prepareAdaptiveC2Campaign(input);
    assert.equal(prepared.campaign.status, 'PLANNED');
    assert.deepEqual(prepared.preparation.candidates.map(({ expectedVerdict }) => expectedVerdict), ['PASS', 'REVISE', 'BLOCK']);
    assert.equal(new Set(prepared.preparation.candidates.map(({ candidateFingerprint }) => candidateFingerprint)).size, 3);
    for (const candidate of prepared.preparation.candidates) {
      const content = await readFile(join(instanceRoot, candidate.artifactRef), 'utf8');
      assert.ok(!content.includes(candidate.controlId));
      assert.ok(!content.includes(`expectedVerdict: ${candidate.expectedVerdict}`));
    }

    const retried = await prepareAdaptiveC2Campaign(input);
    assert.equal(retried.preparationStatus, 'REUSED');
    assert.deepEqual(retried.artifactRefsByRun, prepared.artifactRefsByRun);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
