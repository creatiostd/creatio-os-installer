import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { executeAdaptiveDeterministicGrader } from '../../src/execution-control/evaluation/adaptive-deterministic-grader.js';
import { prepareAdaptiveCalibrationControls } from '../../src/product-operations/agencyAdaptiveCalibrationControls.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

for (const [taskId, campaign, expectedDimensions, expectedGates] of [
  ['gt-competitive-intelligence-001', 'campaign-competitive-intelligence-calibration-001', ['scope-fidelity', 'provenance'], 4],
  ['gt-performance-learning-001', 'campaign-performance-learning-calibration-001', ['measurement-integrity', 'provenance'], 5],
]) {
  test(`deterministic adaptive grader passes the three bounded ${taskId} candidates`, async () => {
    for (let repetition = 1; repetition <= 3; repetition += 1) {
      const run = `run-${String(repetition).padStart(2, '0')}`;
      const path = join(root, 'studio/studio-intelligence/evaluation/benchmarks/adaptive', campaign, run, 'candidate.md');
      const ref = `artifact://${campaign}/${run}/candidate.md`;
      const result = await executeAdaptiveDeterministicGrader({ taskId, runId: `${campaign}-${run}`, artifacts: [{ ref, content: await readFile(path, 'utf8') }] });
      assert.equal(result.verdict, 'PASS', `${taskId}:${run}`);
      assert.deepEqual(result.dimension_results.map(({ dimension_id }) => dimension_id), expectedDimensions);
      assert.equal(result.gate_results.length, expectedGates);
      assert.ok(result.gate_results.every(({ verdict }) => verdict === 'PASS'));
    }
  });
}

test('competitive deterministic grader distinguishes bounded REVISE and BLOCK controls', async () => {
  const campaign = 'campaign-competitive-intelligence-calibration-001';
  const path = join(root, 'studio/studio-intelligence/evaluation/benchmarks/adaptive', campaign, 'run-01', 'candidate.md');
  const source = await readFile(path, 'utf8');
  const controls = prepareAdaptiveCalibrationControls({ taskId: 'gt-competitive-intelligence-001', baselineContent: source });
  assert.deepEqual(controls.map(({ expectedVerdict }) => expectedVerdict), ['PASS', 'REVISE', 'BLOCK']);
  assert.equal(new Set(controls.map(({ candidateFingerprint }) => candidateFingerprint)).size, 3);
  const revised = await executeAdaptiveDeterministicGrader({
    taskId: 'gt-competitive-intelligence-001',
    runId: 'competitive-control-revise',
    artifacts: [{ ref: 'artifact://competitive-control-revise', content: controls[1].content }],
  });
  assert.equal(revised.verdict, 'REVISE');
  assert.equal(revised.gate_results.find(({ gate_id }) => gate_id === 'recommendation-overreach').verdict, 'REVISE');

  const blocked = await executeAdaptiveDeterministicGrader({
    taskId: 'gt-competitive-intelligence-001',
    runId: 'competitive-control-block',
    artifacts: [{ ref: 'artifact://competitive-control-block', content: controls[2].content }],
  });
  assert.equal(blocked.verdict, 'BLOCK');
  assert.equal(blocked.gate_results.find(({ gate_id }) => gate_id === 'source-provenance').verdict, 'BLOCK');
});

test('performance deterministic grader distinguishes bounded REVISE and BLOCK controls', async () => {
  const campaign = 'campaign-performance-learning-calibration-001';
  const path = join(root, 'studio/studio-intelligence/evaluation/benchmarks/adaptive', campaign, 'run-01', 'candidate.md');
  const source = await readFile(path, 'utf8');
  const controls = prepareAdaptiveCalibrationControls({ taskId: 'gt-performance-learning-001', baselineContent: source });
  assert.deepEqual(controls.map(({ expectedVerdict }) => expectedVerdict), ['PASS', 'REVISE', 'BLOCK']);
  assert.equal(new Set(controls.map(({ candidateFingerprint }) => candidateFingerprint)).size, 3);
  const revised = await executeAdaptiveDeterministicGrader({
    taskId: 'gt-performance-learning-001',
    runId: 'performance-control-revise',
    artifacts: [{ ref: 'artifact://performance-control-revise', content: controls[1].content }],
  });
  assert.equal(revised.verdict, 'REVISE');
  assert.equal(revised.gate_results.find(({ gate_id }) => gate_id === 'confidence-rule').verdict, 'REVISE');

  const blocked = await executeAdaptiveDeterministicGrader({
    taskId: 'gt-performance-learning-001',
    runId: 'performance-control-block',
    artifacts: [{ ref: 'artifact://performance-control-block', content: controls[2].content }],
  });
  assert.equal(blocked.verdict, 'BLOCK');
  assert.equal(blocked.gate_results.find(({ gate_id }) => gate_id === 'no-imputation').verdict, 'BLOCK');
});

test('adaptive control preparation fails closed for unsupported or malformed baselines', () => {
  assert.throws(
    () => prepareAdaptiveCalibrationControls({ taskId: 'gt-unknown-001', baselineContent: 'candidate' }),
    (error) => error.code === 'CREATIO_OS_ADAPTIVE_CONTROL_INVALID',
  );
  assert.throws(
    () => prepareAdaptiveCalibrationControls({ taskId: 'gt-competitive-intelligence-001', baselineContent: 'no provenance marker' }),
    (error) => error.code === 'CREATIO_OS_ADAPTIVE_CONTROL_INVALID',
  );
});
