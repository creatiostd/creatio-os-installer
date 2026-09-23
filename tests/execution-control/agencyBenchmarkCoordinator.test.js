import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createBenchmarkCampaign, getBenchmarkCampaign } from '../../src/product-operations/agencyBenchmarkCampaign.js';
import {
  analyzeCoordinatedBenchmark,
  continueBenchmarkHumanPhase,
  coordinateBenchmarkAutomatedPhase,
} from '../../src/execution-control/evaluation/benchmark-coordinator.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

function executor({ vary = false } = {}) {
  return async (envelope) => {
    const revised = vary && envelope.grader.type === 'specialist-critic' && envelope.runId.endsWith('run-02');
    const verdict = revised ? 'REVISE' : 'PASS';
    const evidence = envelope.artifacts[0].ref;
    return {
      dimension_results: envelope.assignedDimensions.map(({ id }) => ({ dimension_id: id, verdict, rationale: `${id} inspected.`, evidence_refs: [evidence] })),
      findings: revised ? [{
        finding_id: 'repetition-variation-001',
        severity: 'major',
        description: 'This repetition produced a materially different professional judgment.',
        evidence_refs: [evidence],
        revision_guidance: 'Route the variation to human disagreement adjudication.',
      }] : [],
      gate_results: envelope.gates.map(({ id }) => ({ gate_id: id, verdict, evidence_refs: [evidence] })),
      verdict,
      limitations: [],
    };
  };
}

function executors(options) {
  const execute = executor(options);
  return { byType: { deterministic: execute, evidence: execute, 'specialist-critic': execute } };
}

function reviewsFor(campaign) {
  return Object.fromEntries(campaign.plan.map(({ runId }) => [runId, {
    resultId: `human-${runId}`,
    reviewerRef: 'benchmark-human-reviewer-001',
    artifactRefs: [`artifact://${runId}`],
    verdict: 'PASS',
    gateResults: [
      { gate_id: 'contract-completeness', verdict: 'PASS', evidence_refs: [`artifact://${runId}`] },
      { gate_id: 'unsupported-claim', verdict: 'PASS', evidence_refs: [`artifact://${runId}`] },
      { gate_id: 'professional-quality', verdict: 'PASS', evidence_refs: [`artifact://${runId}`] },
    ],
    findings: [],
    limitations: [],
    humanDecisionRefs: ['direction'],
    rationale: 'Explicit benchmark review recorded for this repetition.',
    reviewedAt: '2026-09-22T12:00:00.000Z',
  }]));
}

async function createCampaign(instanceRoot, campaignId = 'campaign-brand-001') {
  return createBenchmarkCampaign({
    instanceRoot,
    intelligenceRoot,
    suiteId: 'benchmark-brand-strategy-v1',
    campaignId,
    creatorIdentityRef: 'benchmark-creator-001',
    now: () => '2026-09-22T11:00:00.000Z',
  });
}

test('campaign materializes the suite minimum repetitions as structural runs', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-'));
  try {
    const campaign = await createCampaign(instanceRoot);
    assert.equal(campaign.status, 'PLANNED');
    assert.equal(campaign.minimumRunsPerTask, 3);
    assert.equal(campaign.plan.length, 3);
    assert.deepEqual(campaign.plan.map(({ repetition }) => repetition), [1, 2, 3]);
    assert.equal(campaign.calibrationEligible, false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('campaign-level executor preflight prevents partial execution', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-'));
  try {
    await createCampaign(instanceRoot);
    const configured = executors();
    delete configured.byType.evidence;
    const outcome = await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: 'campaign-brand-001',
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async () => 'artifact',
      executors: configured,
    });
    assert.equal(outcome.outcome, 'NEEDS_EXECUTOR');
    assert.equal(outcome.runs.length, 0);
    assert.equal((await getBenchmarkCampaign(instanceRoot, 'campaign-brand-001')).status, 'PLANNED');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('three repetitions move together through automated and explicit human phases', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-'));
  try {
    const campaign = await createCampaign(instanceRoot);
    const automated = await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async (ref) => `content for ${ref}`,
      executors: executors(),
    });
    assert.equal(automated.outcome, 'AWAITING_HUMAN_REVIEW');
    assert.equal(automated.runs.length, 3);
    assert.ok(automated.runs.every(({ executedGraders }) => executedGraders.length === 3));
    assert.equal(automated.campaign.coverage.started, 3);

    const missing = await continueBenchmarkHumanPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      reviewsByRun: {},
    });
    assert.equal(missing.outcome, 'NEEDS_HUMAN_REVIEW');
    assert.equal(missing.missingRunIds.length, 3);

    const human = await continueBenchmarkHumanPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      reviewsByRun: reviewsFor(campaign),
    });
    assert.equal(human.outcome, 'READY_FOR_ANALYSIS');
    assert.equal(human.campaign.coverage.completed, 3);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('stable repetitions produce coverage evidence but never claim calibration', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-'));
  try {
    const campaign = await createCampaign(instanceRoot);
    await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async () => 'artifact',
      executors: executors(),
    });
    await continueBenchmarkHumanPhase({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId, reviewsByRun: reviewsFor(campaign) });
    const analyzed = await analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId });
    assert.equal(analyzed.outcome, 'ANALYZED');
    assert.deepEqual(analyzed.report.coverage, { planned: 3, completed: 3, complete: true });
    assert.equal(analyzed.report.tasks[0].aggregateStable, true);
    assert.deepEqual(analyzed.report.disagreementCandidates, []);
    assert.equal(analyzed.report.calibrationEligible, false);
    assert.deepEqual(analyzed.report.unreviewedGoldenTasks, []);
    assert.equal(analyzed.report.calibrationBlockers.includes('golden-tasks-not-human-reviewed'), false);
    assert.ok(analyzed.report.calibrationBlockers.includes('human-calibration-record-not-approved'));
    assert.equal(analyzed.campaign.status, 'ANALYZED');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('variation across repetitions becomes an unclassified disagreement candidate', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-'));
  try {
    const campaign = await createCampaign(instanceRoot, 'campaign-brand-vary-001');
    await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async () => 'artifact',
      executors: executors({ vary: true }),
    });
    await continueBenchmarkHumanPhase({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId, reviewsByRun: reviewsFor(campaign) });
    const { report } = await analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId });
    assert.equal(report.tasks[0].aggregateStable, false);
    assert.ok(report.disagreementCandidates.some(({ scope }) => scope === 'aggregate-verdict'));
    assert.ok(report.disagreementCandidates.some(({ scope, graderId }) => scope === 'grader-verdict' && graderId === 'brand-professional-review'));
    assert.ok(report.disagreementCandidates.some(({ scope, graderId }) => scope === 'dimension-verdict' && graderId === 'brand-professional-review'));
    assert.ok(report.disagreementCandidates.some(({ scope, graderId }) => scope === 'gate-verdict' && graderId === 'brand-professional-review'));
    assert.ok(report.disagreementCandidates.every(({ classification }) => classification === 'PENDING_HUMAN_ADJUDICATION'));
    assert.equal(report.humanAdjudicationRequired, true);
    assert.equal(report.calibrationEligible, false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});
