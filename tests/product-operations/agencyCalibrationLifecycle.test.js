import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CALIBRATION_LIFECYCLE_ERROR_CODES,
  createCalibrationDraft,
  getCalibrationLifecycle,
  recordCalibrationDecision,
} from '../../src/product-operations/agencyCalibrationLifecycle.js';

const here = dirname(fileURLToPath(import.meta.url));
const intelligenceRoot = join(here, '..', '..', 'studio', 'studio-intelligence');
const campaignId = 'campaign-brand-calibration-001';
const suiteId = 'benchmark-brand-strategy-v1';
const taskId = 'gt-brand-strategy-001';
const graderIds = [
  'brand-contract-check',
  'brand-evidence-review',
  'brand-professional-review',
  'brand-human-decision',
];

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

async function fixture() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-calibration-lifecycle-'));
  const plan = [1, 2, 3].map((sequence) => ({
    runId: `${campaignId}-run-0${sequence}`,
    taskId,
    repetition: sequence,
    status: 'COMPLETE',
  }));
  const analysisRef = `records/evaluations/benchmarks/${campaignId}/analysis.json`;
  await writeJson(join(instanceRoot, 'records/evaluations/benchmarks', campaignId, 'campaign.json'), {
    schemaVersion: 1,
    campaignId,
    suiteId,
    serviceId: 'brand-strategy',
    status: 'ANALYZED',
    plan,
    coverage: { planned: 3, started: 3, completed: 3 },
    createdAt: '2026-09-01T10:00:00.000Z',
    analyzedAt: '2026-09-01T12:00:00.000Z',
    analysisRef,
  });
  await writeJson(join(instanceRoot, ...analysisRef.split('/')), {
    schemaVersion: 1,
    campaignId,
    suiteId,
    coverage: { planned: 3, completed: 3, complete: true },
    tasks: [{
      taskId,
      plannedRuns: 3,
      completedRuns: 3,
      aggregateVerdictDistribution: { PASS: 3 },
      aggregateStable: true,
      graderStability: graderIds.map((graderId) => ({ graderId, verdictDistribution: { PASS: 3 }, stable: true })),
      dimensionStability: [],
    }],
    disagreementCandidates: [],
    humanAdjudicationRequired: false,
    generatedAt: '2026-09-01T12:00:00.000Z',
  });
  for (const { runId } of plan) {
    await writeJson(join(instanceRoot, 'records/evaluations/runs', runId, 'results', `human-${runId}.json`), {
      grader_type: 'human',
      human_review_attestation: { reviewer_ref: 'human-calibration-reviewer-001' },
    });
  }
  return instanceRoot;
}

async function adaptiveFixture() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-adaptive-calibration-lifecycle-'));
  const adaptiveCampaignId = 'campaign-competitive-discrimination-001';
  const adaptiveTaskId = 'gt-competitive-intelligence-001';
  const plan = [1, 2, 3].map((sequence) => ({
    runId: `${adaptiveCampaignId}-run-0${sequence}`,
    taskId: adaptiveTaskId,
    repetition: sequence,
    status: 'COMPLETE',
  }));
  const analysisRef = `records/evaluations/benchmarks/${adaptiveCampaignId}/analysis.json`;
  await writeJson(join(instanceRoot, 'records/evaluations/benchmarks', adaptiveCampaignId, 'campaign.json'), {
    schemaVersion: 1,
    campaignId: adaptiveCampaignId,
    suiteId: 'benchmark-competitive-intelligence-v1',
    subjectType: 'adaptive-loop',
    subjectId: 'competitive-intelligence-loop-v1',
    serviceId: null,
    loopId: 'competitive-intelligence-loop-v1',
    status: 'ANALYZED',
    plan,
    coverage: { planned: 3, started: 3, completed: 3 },
    createdAt: '2026-09-03T10:00:00.000Z',
    analyzedAt: '2026-09-03T12:00:00.000Z',
    analysisRef,
  });
  await writeJson(join(instanceRoot, ...analysisRef.split('/')), {
    schemaVersion: 1,
    campaignId: adaptiveCampaignId,
    suiteId: 'benchmark-competitive-intelligence-v1',
    coverage: { planned: 3, completed: 3, complete: true },
    tasks: [{
      taskId: adaptiveTaskId,
      plannedRuns: 3,
      completedRuns: 3,
      aggregateVerdictDistribution: { PASS: 1, REVISE: 1, BLOCK: 1 },
      aggregateStable: true,
      graderStability: [
        'competitive-contract-check',
        'competitive-evidence-review',
        'competitive-professional-review',
        'competitive-human-decision',
      ].map((graderId) => ({ graderId, verdictDistribution: { PASS: 1, REVISE: 1, BLOCK: 1 }, stable: true })),
      dimensionStability: [],
    }],
    disagreementCandidates: [],
    humanAdjudicationRequired: false,
    discrimination: {
      required: true,
      demonstrated: true,
      expectedVerdictCoverage: { PASS: 1, REVISE: 1, BLOCK: 1 },
      observedVerdictCoverage: { PASS: 1, REVISE: 1, BLOCK: 1 },
      falsePasses: [],
      falseBlocks: [],
      failureModeDetection: [{
        failureMode: 'recommendation-overreach',
        detected: true,
        controlRefs: ['competitive-recommendation-overreach'],
        runRefs: [`${adaptiveCampaignId}-run-02`],
      }],
    },
    generatedAt: '2026-09-03T12:00:00.000Z',
  });
  for (const { runId } of plan) {
    await writeJson(join(instanceRoot, 'records/evaluations/runs', runId, 'results', `human-${runId}.json`), {
      grader_type: 'human',
      human_review_attestation: { reviewer_ref: 'human-adaptive-calibration-reviewer-001' },
    });
  }
  return { instanceRoot, campaignId: adaptiveCampaignId };
}

const completeAnalysis = {
  failureModeDetection: [{ failure_mode: 'unsupported-claim', detected: true, evidence_refs: ['finding-001'] }],
  falsePasses: [],
  falseBlocks: [],
  limitations: ['Synthetic benchmark; production variance remains outside this calibration window.'],
  proposedChanges: [],
  unresolvedCriticalFalsePasses: [],
};

test('creates an append-only calibration draft bound to repeated evidence', async () => {
  const instanceRoot = await fixture();
  const draft = await createCalibrationDraft({
    instanceRoot,
    intelligenceRoot,
    suiteId,
    campaignId,
    calibrationId: 'calibration-brand-001',
    analysisInput: completeAnalysis,
    now: () => '2026-09-02T10:00:00.000Z',
  });
  assert.equal(draft.validation.readyForApproval, true);
  assert.deepEqual(draft.humanReviewerRefs, ['human-calibration-reviewer-001']);
  assert.match(draft.evidenceFingerprint, /^sha256:[a-f0-9]{64}$/);
  assert.ok(draft.evidenceRefs.includes('studio-intelligence/registry/agency-evaluation-registry.yaml'));
  assert.ok(!draft.evidenceRefs.includes('studio-intelligence/registry/agency-adaptive-evaluation-registry.yaml'));
  assert.equal(draft.automaticProfilePromotionPerformed, false);

  await assert.rejects(
    createCalibrationDraft({ instanceRoot, intelligenceRoot, suiteId, campaignId, calibrationId: 'calibration-brand-001', analysisInput: completeAnalysis }),
    (error) => error.code === CALIBRATION_LIFECYCLE_ERROR_CODES.ALREADY_EXISTS,
  );
});

test('adaptive calibration fingerprint binds only the adaptive authority registries', async () => {
  const { instanceRoot, campaignId: adaptiveCampaignId } = await adaptiveFixture();
  const draft = await createCalibrationDraft({
    instanceRoot,
    intelligenceRoot,
    suiteId: 'benchmark-competitive-intelligence-v1',
    campaignId: adaptiveCampaignId,
    calibrationId: 'calibration-competitive-discrimination-001',
    analysisInput: {
      limitations: ['Controlled synthetic discrimination does not establish production connector quality.'],
    },
    now: () => '2026-09-04T10:00:00.000Z',
  });
  assert.equal(draft.validation.readyForApproval, true);
  assert.ok(draft.evidenceRefs.includes('studio-intelligence/registry/agency-adaptive-intelligence-registry.yaml'));
  assert.ok(draft.evidenceRefs.includes('studio-intelligence/registry/agency-adaptive-evaluation-registry.yaml'));
  assert.ok(draft.evidenceRefs.includes('studio-intelligence/registry/agency-adaptive-golden-task-registry.yaml'));
  assert.ok(!draft.evidenceRefs.includes('studio-intelligence/registry/agency-evaluation-registry.yaml'));
});

test('records one human approval without automatically promoting a profile', async () => {
  const instanceRoot = await fixture();
  await createCalibrationDraft({ instanceRoot, intelligenceRoot, suiteId, campaignId, calibrationId: 'calibration-brand-002', analysisInput: completeAnalysis });
  const decision = await recordCalibrationDecision({
    instanceRoot,
    intelligenceRoot,
    calibrationId: 'calibration-brand-002',
    decision: {
      verdict: 'APPROVE',
      ownerRef: 'human-calibration-owner-001',
      decidedAt: '2026-09-02T12:00:00.000Z',
      rationale: 'Repeated evidence is stable and known failure modes were detected.',
    },
  });
  assert.equal(decision.profilePromotionCandidate, true);
  assert.equal(decision.automaticProfilePromotionPerformed, false);
  assert.equal((await getCalibrationLifecycle(instanceRoot, 'calibration-brand-002')).status, 'APPROVED');

  await assert.rejects(
    recordCalibrationDecision({ instanceRoot, intelligenceRoot, calibrationId: 'calibration-brand-002', decision: { verdict: 'REJECT', ownerRef: 'owner', decidedAt: 'now', rationale: 'duplicate' } }),
    (error) => error.code === CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID_STATE,
  );
});

test('blocks approval when required human calibration analysis is incomplete', async () => {
  const instanceRoot = await fixture();
  const draft = await createCalibrationDraft({ instanceRoot, intelligenceRoot, suiteId, campaignId, calibrationId: 'calibration-brand-003' });
  assert.equal(draft.validation.readyForApproval, false);
  assert.ok(draft.validation.blockers.includes('failure-mode-detection-not-documented'));
  assert.ok(draft.validation.blockers.includes('limitations-not-documented'));
  await assert.rejects(
    recordCalibrationDecision({
      instanceRoot,
      intelligenceRoot,
      calibrationId: 'calibration-brand-003',
      decision: { verdict: 'APPROVE', ownerRef: 'owner', decidedAt: '2026-09-02T12:00:00.000Z', rationale: 'Not sufficient.' },
    }),
    (error) => error.code === CALIBRATION_LIFECYCLE_ERROR_CODES.INVALID,
  );
});

test('stable PASS-only evidence cannot claim calibration without demonstrated failure detection', async () => {
  const instanceRoot = await fixture();
  const draft = await createCalibrationDraft({
    instanceRoot,
    intelligenceRoot,
    suiteId,
    campaignId,
    calibrationId: 'calibration-brand-no-negative-control-001',
    analysisInput: {
      ...completeAnalysis,
      failureModeDetection: [{ failure_mode: 'unsupported-claim', detected: false, rationale: 'No negative control exercised this failure.' }],
    },
  });
  assert.equal(draft.validation.readyForApproval, false);
  assert.ok(draft.validation.blockers.includes('failure-mode-detection-not-demonstrated'));
});

test('rejects a decision when bound campaign evidence changed after drafting', async () => {
  const instanceRoot = await fixture();
  await createCalibrationDraft({ instanceRoot, intelligenceRoot, suiteId, campaignId, calibrationId: 'calibration-brand-004', analysisInput: completeAnalysis });
  const analysisPath = join(instanceRoot, 'records/evaluations/benchmarks', campaignId, 'analysis.json');
  const analysis = JSON.parse(await readFile(analysisPath, 'utf8'));
  await writeJson(analysisPath, { ...analysis, generatedAt: '2026-09-03T12:00:00.000Z' });
  await assert.rejects(
    recordCalibrationDecision({
      instanceRoot,
      intelligenceRoot,
      calibrationId: 'calibration-brand-004',
      decision: { verdict: 'APPROVE', ownerRef: 'owner', decidedAt: '2026-09-03T13:00:00.000Z', rationale: 'Stale evidence must fail.' },
    }),
    (error) => error.code === CALIBRATION_LIFECYCLE_ERROR_CODES.STALE_EVIDENCE,
  );
});
