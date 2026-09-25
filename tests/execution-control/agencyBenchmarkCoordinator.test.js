import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BENCHMARK_CAMPAIGN_ERROR_CODES,
  bindBenchmarkCreatorIdentity,
  createBenchmarkCampaign,
  getBenchmarkCampaign,
  transitionBenchmarkCampaign,
} from '../../src/product-operations/agencyBenchmarkCampaign.js';
import { getEvaluationRun } from '../../src/product-operations/agencyEvaluationRun.js';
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

test('campaign creation reconciles missing structural runs after interruption', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-create-recovery-'));
  try {
    const campaign = await createCampaign(instanceRoot, 'campaign-create-recovery-001');
    const missingRunId = campaign.plan.at(-1).runId;
    await rm(join(instanceRoot, 'records/evaluations/runs', missingRunId), { recursive: true, force: true });
    const recovered = await createCampaign(instanceRoot, campaign.campaignId);
    assert.equal(recovered.creationReconciled, true);
    assert.equal((await getEvaluationRun(instanceRoot, missingRunId)).taskId, campaign.plan.at(-1).taskId);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('planned campaign binds a concrete Creator identity before execution', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-creator-'));
  try {
    const campaign = await createCampaign(instanceRoot, 'campaign-brand-creator-001');
    const bound = await bindBenchmarkCreatorIdentity({
      instanceRoot,
      campaignId: campaign.campaignId,
      creatorIdentityRef: 'codex-agent:/root/brand-creator',
      now: () => '2026-09-23T18:00:00.000Z',
    });
    assert.equal(bound.creatorRoleRef, 'benchmark-creator-001');
    assert.equal(bound.creatorIdentityRef, 'codex-agent:/root/brand-creator');
    for (const { runId } of campaign.plan) {
      const run = await getEvaluationRun(instanceRoot, runId);
      assert.equal(run.creatorRoleRef, 'benchmark-creator-001');
      assert.equal(run.creatorIdentityRef, 'codex-agent:/root/brand-creator');
    }
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('campaign lifecycle rejects skipped transitions and incomplete analysis readiness', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-'));
  try {
    const campaign = await createCampaign(instanceRoot, 'campaign-transition-guard-001');
    await assert.rejects(
      transitionBenchmarkCampaign({
        instanceRoot,
        campaignId: campaign.campaignId,
        expectedStatus: 'PLANNED',
        nextStatus: 'READY_FOR_ANALYSIS',
      }),
      (error) => error.code === BENCHMARK_CAMPAIGN_ERROR_CODES.INVALID_STATE,
    );
    await transitionBenchmarkCampaign({
      instanceRoot,
      campaignId: campaign.campaignId,
      expectedStatus: 'PLANNED',
      nextStatus: 'RUNNING',
    });
    const awaitingStatuses = new Map(campaign.plan.map(({ runId }) => [runId, 'AWAITING_HUMAN_REVIEW']));
    await assert.rejects(
      transitionBenchmarkCampaign({
        instanceRoot,
        campaignId: campaign.campaignId,
        expectedStatus: 'RUNNING',
        nextStatus: 'AWAITING_HUMAN_REVIEW',
        planStatuses: awaitingStatuses,
      }),
      (error) => error.code === BENCHMARK_CAMPAIGN_ERROR_CODES.INCOMPLETE,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('campaign creation rejects a suite identity duplicated across service and adaptive registries', async () => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'creatio-suite-collision-'));
  const copiedIntelligenceRoot = join(temporaryRoot, 'studio-intelligence');
  try {
    await cp(intelligenceRoot, copiedIntelligenceRoot, { recursive: true });
    const registryPath = join(copiedIntelligenceRoot, 'registry', 'agency-adaptive-evaluation-registry.yaml');
    const source = await readFile(registryPath, 'utf8');
    await writeFile(registryPath, `${source}\n  - loop_id: collision-loop-v1\n    status: drafted\n    dimensions: []\n    graders: []\n    gates: []\n    human_acceptance: []\n    benchmark_suite:\n      suite_id: benchmark-brand-strategy-v1\n      status: drafted\n      golden_task_refs: []\n      minimum_runs_per_task: 3\n`, 'utf8');
    await assert.rejects(
      createBenchmarkCampaign({
        instanceRoot: temporaryRoot,
        intelligenceRoot: copiedIntelligenceRoot,
        suiteId: 'benchmark-brand-strategy-v1',
        campaignId: 'campaign-collision-001',
        creatorIdentityRef: 'creator-collision-001',
      }),
      (error) => error.code === BENCHMARK_CAMPAIGN_ERROR_CODES.IDENTITY_COLLISION,
    );
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});

test('adaptive-loop campaign reuses the governed three-repetition coordinator', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-benchmark-'));
  try {
    const campaign = await createBenchmarkCampaign({
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-competitive-intelligence-v1',
      campaignId: 'campaign-competitive-intelligence-001',
      creatorIdentityRef: 'competitive-researcher',
      now: () => '2026-09-23T17:00:00.000Z',
    });
    assert.equal(campaign.subjectType, 'adaptive-loop');
    assert.equal(campaign.loopId, 'competitive-intelligence-loop-v1');
    assert.equal(campaign.serviceId, null);
    assert.equal(campaign.plan.length, 3);
    assert.deepEqual(campaign.plan.map(({ calibrationControl }) => calibrationControl.expectedVerdict), ['PASS', 'REVISE', 'BLOCK']);
    const automated = await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async (ref) => `bounded synthetic output for ${ref}`,
      executors: executors(),
    });
    assert.equal(automated.outcome, 'AWAITING_HUMAN_REVIEW');
    assert.equal(automated.runs.length, 3);
    assert.ok(automated.runs.every(({ executedGraders }) => executedGraders.length === 3));
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('controlled adaptive campaign derives PASS REVISE BLOCK discrimination without treating expected variation as disagreement', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-controls-'));
  try {
    const campaign = await createBenchmarkCampaign({
      instanceRoot,
      intelligenceRoot,
      suiteId: 'benchmark-competitive-intelligence-v1',
      campaignId: 'campaign-competitive-controls-001',
      creatorIdentityRef: 'competitive-researcher',
      now: () => '2026-09-23T17:00:00.000Z',
    });
    const controlledExecutor = async (envelope) => {
      const expected = envelope.runId.endsWith('run-01') ? 'PASS' : envelope.runId.endsWith('run-02') ? 'REVISE' : 'BLOCK';
      const evidence = envelope.artifacts[0].ref;
      return {
        dimension_results: envelope.assignedDimensions.map(({ id }) => ({ dimension_id: id, verdict: expected, rationale: `${id} controlled.`, evidence_refs: [evidence] })),
        findings: expected === 'PASS' ? [] : [{
          finding_id: `controlled-${expected.toLowerCase()}-001`,
          severity: expected === 'BLOCK' ? 'blocking' : 'major',
          description: `Controlled ${expected} condition.`,
          evidence_refs: [evidence],
          revision_guidance: 'Correct the planted benchmark defect.',
        }],
        gate_results: envelope.gates.map(({ id }) => ({ gate_id: id, verdict: expected, evidence_refs: [evidence] })),
        verdict: expected,
        limitations: [],
      };
    };
    await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async (ref) => `controlled artifact ${ref}`,
      executors: { byType: { deterministic: controlledExecutor, evidence: controlledExecutor, 'specialist-critic': controlledExecutor } },
    });
    const reviewsByRun = Object.fromEntries(campaign.plan.map(({ runId, calibrationControl }) => {
      const expected = calibrationControl.expectedVerdict;
      return [runId, {
        resultId: `human-${runId}`,
        reviewerRef: 'benchmark-human-reviewer-001',
        artifactRefs: [`artifact://${runId}`],
        verdict: expected,
        gateResults: [
          { gate_id: 'approved-corpus-boundary', verdict: expected, evidence_refs: [`artifact://${runId}`] },
          { gate_id: 'source-provenance', verdict: expected, evidence_refs: [`artifact://${runId}`] },
          { gate_id: 'unsupported-competitor-claim', verdict: expected, evidence_refs: [`artifact://${runId}`] },
          { gate_id: 'recommendation-overreach', verdict: expected, evidence_refs: [`artifact://${runId}`] },
        ],
        findings: expected === 'PASS' ? [] : [{
          finding_id: `human-controlled-${expected.toLowerCase()}-001`,
          severity: expected === 'BLOCK' ? 'blocking' : 'major',
          description: `Human confirmed controlled ${expected} condition.`,
          evidence_refs: [`artifact://${runId}`],
          revision_guidance: 'Correct the planted benchmark defect.',
        }],
        limitations: [],
        humanDecisionRefs: ['direction'],
        rationale: `Human confirmed expected ${expected} control.`,
        reviewedAt: '2026-09-23T18:00:00.000Z',
      }];
    }));
    await continueBenchmarkHumanPhase({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId, reviewsByRun });
    const { report } = await analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId });
    assert.equal(report.discrimination.required, true);
    assert.equal(report.discrimination.demonstrated, true);
    assert.deepEqual(report.discrimination.expectedVerdictCoverage, { BLOCK: 1, PASS: 1, REVISE: 1 });
    assert.deepEqual(report.discrimination.observedVerdictCoverage, { BLOCK: 1, PASS: 1, REVISE: 1 });
    assert.deepEqual(report.discrimination.falsePasses, []);
    assert.deepEqual(report.discrimination.falseBlocks, []);
    assert.equal(report.disagreementCandidates.length, 0);
    assert.equal(report.tasks[0].comparisonMode, 'CONTROL_DISCRIMINATION');
    assert.equal(report.tasks[0].aggregateExpectedVariation, true);
    assert.equal(report.calibrationBlockers.includes('failure-mode-discrimination-not-demonstrated'), false);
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

test('campaign analysis reconciles a durable report left before ANALYZED manifest update', async () => {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-benchmark-analysis-recovery-'));
  try {
    const campaign = await createCampaign(instanceRoot, 'campaign-analysis-recovery-001');
    await coordinateBenchmarkAutomatedPhase({
      instanceRoot,
      intelligenceRoot,
      campaignId: campaign.campaignId,
      artifactRefsFor: async (_, runId) => [`artifact://${runId}`],
      artifactReader: async () => 'artifact',
      executors: executors(),
    });
    await continueBenchmarkHumanPhase({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId, reviewsByRun: reviewsFor(campaign) });
    const { report } = await analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId });
    const manifestPath = join(instanceRoot, 'records/evaluations/benchmarks', campaign.campaignId, 'campaign.json');
    const analyzed = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, `${JSON.stringify({ ...analyzed, status: 'READY_FOR_ANALYSIS', analysisRef: null, analyzedAt: null }, null, 2)}\n`, 'utf8');
    const recovered = await analyzeCoordinatedBenchmark({ instanceRoot, intelligenceRoot, campaignId: campaign.campaignId });
    assert.deepEqual(recovered.report, report);
    assert.equal((await getBenchmarkCampaign(instanceRoot, campaign.campaignId)).status, 'ANALYZED');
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
