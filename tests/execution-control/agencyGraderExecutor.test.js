import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadEvaluationDefinition, startEvaluationDryRun } from '../../src/product-operations/agencyEvaluationHarness.js';
import { openEvaluationRun } from '../../src/product-operations/agencyEvaluationRun.js';
import {
  executeAssignedGrader,
  GRADER_EXECUTION_ERROR_CODES,
  recordHumanReview,
} from '../../src/execution-control/evaluation/grader-executor.js';
import {
  createProviderModelExecutionAdapter,
  createProviderModelGraderExecutor,
} from '../../src/execution-control/evaluation/provider-model-execution-adapter.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const intelligenceRoot = join(root, 'studio', 'studio-intelligence');

async function context() {
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-grader-exec-'));
  await startEvaluationDryRun({
    instanceRoot,
    intelligenceRoot,
    taskId: 'gt-brand-strategy-001',
    runId: 'run-grader-boundary-001',
    creatorIdentityRef: 'creator-execution-001',
    now: () => '2026-09-22T10:00:00.000Z',
  });
  const run = await openEvaluationRun({
    instanceRoot,
    intelligenceRoot,
    runId: 'run-grader-boundary-001',
    now: () => '2026-09-22T10:01:00.000Z',
  });
  const definition = await loadEvaluationDefinition(intelligenceRoot, 'gt-brand-strategy-001');
  return { instanceRoot, run, definition };
}

const gateResults = () => [
  { gate_id: 'contract-completeness', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
  { gate_id: 'unsupported-claim', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
  { gate_id: 'professional-quality', verdict: 'PASS', evidence_refs: ['artifact://candidate'] },
];

test('executes a non-human grader through an immutable provider-neutral envelope', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    const reads = [];
    const outcome = await executeAssignedGrader({
      definition,
      run,
      graderId: 'brand-contract-check',
      resultId: 'result-boundary-001',
      graderIdentityRef: 'grader-execution-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async (ref) => { reads.push(ref); return 'bounded artifact content'; },
      executor: async (envelope) => {
        assert.equal(Object.isFrozen(envelope), true);
        assert.equal(Object.isFrozen(envelope.artifacts), true);
        assert.equal(Object.isFrozen(envelope.task), true);
        assert.equal(Object.hasOwn(envelope, 'instanceRoot'), false);
        assert.equal(Object.hasOwn(envelope, 'creatorRationale'), false);
        return {
          dimension_results: [
            { dimension_id: 'decision-clarity', verdict: 'PASS', rationale: 'Explicit.', evidence_refs: ['artifact://candidate'] },
            { dimension_id: 'provenance', verdict: 'PASS', rationale: 'Traceable.', evidence_refs: ['artifact://candidate'] },
          ],
          findings: [],
          gate_results: gateResults(),
          verdict: 'PASS',
          limitations: [],
        };
      },
      now: (() => { const values = ['2026-09-22T10:02:00.000Z', '2026-09-22T10:03:00.000Z']; return () => values.shift(); })(),
    });
    assert.deepEqual(reads, ['artifact://candidate']);
    assert.equal(outcome.execution.status, 'SUCCEEDED');
    assert.equal(outcome.result.run_id, run.runId);
    assert.equal(outcome.result.grader_id, 'brand-contract-check');
    assert.equal(outcome.result.creator_identity_ref, 'creator-execution-001');
    assert.equal(outcome.result.human_review_attestation, null);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('executor cannot override trusted run, grader, identity, or timestamp fields', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    const outcome = await executeAssignedGrader({
      definition,
      run,
      graderId: 'brand-evidence-review',
      resultId: 'result-boundary-002',
      graderIdentityRef: 'grader-execution-002',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'content',
      executor: async () => ({
        run_id: 'hostile-run',
        grader_id: 'brand-human-decision',
        human_decision_refs: ['direction'],
        dimension_results: [{ dimension_id: 'evidence-quality', verdict: 'PASS', rationale: 'Grounded.', evidence_refs: ['artifact://candidate'] }],
        findings: [],
        gate_results: gateResults(),
        verdict: 'PASS',
        limitations: [],
      }),
      now: () => '2026-09-22T10:04:00.000Z',
    });
    assert.equal(outcome.result.run_id, run.runId);
    assert.equal(outcome.result.grader_id, 'brand-evidence-review');
    assert.deepEqual(outcome.result.human_decision_refs, []);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('bounded provider/model adapter supplies authenticated execution provenance to grader execution', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    const binding = {
      binding_ref: 'provider-binding://client-alpha/grader-primary',
      provider_ref: 'provider://provider-alpha',
      model_ref: 'model://provider-alpha/model-stable',
      adapter_ref: 'adapter://provider-model/v1',
      client_ref: 'client://alpha',
      environment: 'production',
      capability_ids: ['evaluation.grader.execute'],
    };
    const adapter = createProviderModelExecutionAdapter({
      binding,
      transport: async () => ({
        status: 'succeeded',
        output: {
          dimension_results: [
            { dimension_id: 'decision-clarity', verdict: 'PASS', rationale: 'Explicit.', evidence_refs: ['artifact://candidate'] },
            { dimension_id: 'provenance', verdict: 'PASS', rationale: 'Traceable.', evidence_refs: ['artifact://candidate'] },
          ],
          findings: [],
          gate_results: gateResults(),
          verdict: 'PASS',
          limitations: [],
        },
        provider_request_ref: 'provider-request://provider-alpha/grader-001',
        output_ref: 'provider-output://provider-alpha/grader-001',
        usage: { input_units: 100, output_units: 50, total_units: 150 },
      }),
      now: (() => {
        const values = ['2026-09-22T10:02:00.000Z', '2026-09-22T10:02:00.125Z'];
        return () => values.shift() ?? '2026-09-22T10:02:00.125Z';
      })(),
    });
    const executor = createProviderModelGraderExecutor({
      adapter,
      invocationFor: (envelope) => ({
        invocation_ref: `provider-invocation://grader/${envelope.runId}`,
        correlation_ref: `correlation://evaluation/${envelope.runId}`,
        binding_ref: binding.binding_ref,
        provider_ref: binding.provider_ref,
        model_ref: binding.model_ref,
        client_ref: binding.client_ref,
        capability_id: 'evaluation.grader.execute',
        input_ref: `evaluation-envelope://${envelope.runId}/${envelope.grader.id}`,
        idempotency_key: `idempotency://provider/${envelope.runId}/${envelope.grader.id}`,
        attempt: 1,
        timeout_ms: envelope.timeoutMs,
      }),
    });
    const outcome = await executeAssignedGrader({
      definition,
      run,
      graderId: 'brand-contract-check',
      resultId: 'result-provider-adapter-001',
      graderIdentityRef: 'grader-provider-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'bounded artifact content',
      executor,
      now: () => '2026-09-22T10:03:00.000Z',
    });
    assert.equal(outcome.result.verdict, 'PASS');
    assert.equal(outcome.execution.status, 'SUCCEEDED');
    assert.equal(outcome.execution.provider.provider_ref, binding.provider_ref);
    assert.equal(outcome.execution.provider.model_ref, binding.model_ref);
    assert.equal(outcome.execution.provider.trust, 'untrusted-provider-output');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('timeout becomes explicit NOT_EVALUATED evidence rather than a silent pass', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    const outcome = await executeAssignedGrader({
      definition,
      run,
      graderId: 'brand-professional-review',
      resultId: 'result-timeout-001',
      graderIdentityRef: 'critic-execution-001',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'content',
      executor: async () => new Promise(() => {}),
      timeoutMs: 5,
      now: () => '2026-09-22T10:05:00.000Z',
    });
    assert.deepEqual(outcome.execution, { status: 'FAILED', failureKind: 'timeout' });
    assert.equal(outcome.result.verdict, 'NOT_EVALUATED');
    assert.ok(outcome.result.dimension_results.every(({ verdict }) => verdict === 'NOT_EVALUATED'));
    assert.ok(outcome.result.gate_results.every(({ verdict }) => verdict === 'NOT_EVALUATED'));
    assert.equal(outcome.result.findings[0].severity, 'blocking');
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('execution failure is captured while malformed successful response fails closed', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    const failed = await executeAssignedGrader({
      definition,
      run,
      graderId: 'brand-evidence-review',
      resultId: 'result-failure-001',
      graderIdentityRef: 'grader-execution-003',
      artifactRefs: ['artifact://candidate'],
      artifactReader: async () => 'content',
      executor: async () => { throw new Error('isolated executor unavailable'); },
      now: () => '2026-09-22T10:06:00.000Z',
    });
    assert.equal(failed.execution.status, 'FAILED');
    assert.equal(failed.result.verdict, 'NOT_EVALUATED');

    await assert.rejects(
      executeAssignedGrader({
        definition,
        run,
        graderId: 'brand-contract-check',
        resultId: 'result-malformed-001',
        graderIdentityRef: 'grader-execution-004',
        artifactRefs: ['artifact://candidate'],
        artifactReader: async () => 'content',
        executor: async () => ({ verdict: 'PASS' }),
      }),
      (error) => error.code === GRADER_EXECUTION_ERROR_CODES.INVALID_RESPONSE,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('automated boundary rejects human assignment and human intake rejects non-human assignment', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    await assert.rejects(
      executeAssignedGrader({
        definition,
        run,
        graderId: 'brand-human-decision',
        resultId: 'result-human-invalid-001',
        graderIdentityRef: 'machine-001',
        artifactRefs: ['artifact://candidate'],
        artifactReader: async () => 'content',
        executor: async () => ({}),
      }),
      (error) => error.code === GRADER_EXECUTION_ERROR_CODES.HUMAN_BOUNDARY,
    );
    assert.throws(
      () => recordHumanReview({ definition, run, graderId: 'brand-contract-check' }),
      (error) => error.code === GRADER_EXECUTION_ERROR_CODES.HUMAN_BOUNDARY,
    );
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('human review requires explicit attestation and remains decision evidence only', async () => {
  const { instanceRoot, run, definition } = await context();
  try {
    const result = recordHumanReview({
      definition,
      run,
      graderId: 'brand-human-decision',
      resultId: 'result-human-review-001',
      reviewerRef: 'human-reviewer-001',
      artifactRefs: ['artifact://candidate'],
      verdict: 'REVISE',
      gateResults: gateResults(),
      findings: [{
        finding_id: 'human-direction-001',
        severity: 'major',
        description: 'The direction needs a clearer strategic choice.',
        evidence_refs: ['artifact://candidate'],
        revision_guidance: 'Return with two materially distinct choices and tradeoffs.',
      }],
      humanDecisionRefs: ['direction'],
      rationale: 'Reviewed the complete decision package and requested revision.',
      reviewedAt: '2026-09-22T10:07:00.000Z',
    });
    assert.equal(result.grader_type, 'human');
    assert.equal(result.human_review_attestation.reviewer_ref, 'human-reviewer-001');
    assert.deepEqual(result.human_decision_refs, ['direction']);
    assert.equal(Object.hasOwn(result, 'humanAcceptanceGranted'), false);
  } finally {
    await rm(instanceRoot, { recursive: true, force: true });
  }
});

test('grader executor source contains no concrete provider identity', async () => {
  const source = (await readFile(join(root, 'src/execution-control/evaluation/grader-executor.js'), 'utf8')).toLowerCase();
  for (const forbidden of ['openai', 'anthropic', 'claude', 'codex', 'gemini', 'opensquad']) {
    assert.equal(source.includes(forbidden), false, forbidden);
  }
});
