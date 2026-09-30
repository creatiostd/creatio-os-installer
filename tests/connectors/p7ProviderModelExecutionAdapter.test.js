import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PROVIDER_EXECUTION_STATUSES,
  PROVIDER_FAILURE_CATEGORIES,
  serializePublicProviderExecutionRecord,
  validateProviderExecutionRecord,
  validateProviderInvocation,
  validateProviderModelBinding,
} from '../../platform-core/public/contracts/provider-execution.contract.js';
import {
  createProviderModelExecutionAdapter,
  createProviderModelGraderExecutor,
  providerExecutionFromError,
  ProviderExecutionAdapterError,
  unwrapProviderModelExecution,
} from '../../src/execution-control/evaluation/provider-model-execution-adapter.js';

const binding = Object.freeze({
  binding_ref: 'provider-binding://client-alpha/grader-primary',
  provider_ref: 'provider://provider-alpha',
  model_ref: 'model://provider-alpha/model-stable',
  adapter_ref: 'adapter://provider-model/v1',
  client_ref: 'client://alpha',
  environment: 'production',
  capability_ids: ['evaluation.grader.execute'],
});

const invocation = Object.freeze({
  invocation_ref: 'provider-invocation://grader/run-001',
  correlation_ref: 'correlation://evaluation/run-001',
  binding_ref: binding.binding_ref,
  provider_ref: binding.provider_ref,
  model_ref: binding.model_ref,
  client_ref: binding.client_ref,
  capability_id: 'evaluation.grader.execute',
  input_ref: 'evaluation-envelope://run-001/grader-001',
  idempotency_key: 'idempotency://provider/run-001/grader-001',
  attempt: 1,
  timeout_ms: 100,
});

function clock(values = ['2026-09-25T12:00:00.000Z', '2026-09-25T12:00:00.125Z']) {
  const queue = [...values];
  return () => queue.shift() ?? values.at(-1);
}

test('P7-WU3 provider contracts close status and failure vocabularies', () => {
  assert.deepEqual(PROVIDER_EXECUTION_STATUSES, ['succeeded', 'partial', 'failed']);
  assert.deepEqual(PROVIDER_FAILURE_CATEGORIES, [
    'timeout', 'malformed-response', 'refusal', 'rate-limit', 'partial-result', 'provider-error',
  ]);
  assert.deepEqual(validateProviderModelBinding(binding), { ok: true });
  assert.deepEqual(validateProviderInvocation(invocation, { binding }), { ok: true });
});

test('P7-WU3 requires exact provider, model, client, binding and capability identities', () => {
  const cases = [
    { ...invocation, provider_ref: 'provider://provider-beta' },
    { ...invocation, model_ref: 'model://provider-alpha/other' },
    { ...invocation, client_ref: 'client://beta' },
    { ...invocation, binding_ref: 'provider-binding://client-alpha/other' },
    { ...invocation, capability_id: 'evaluation.other.execute' },
  ];
  for (const candidate of cases) assert.equal(validateProviderInvocation(candidate, { binding }).ok, false);
});

test('P7-WU3 executes one explicit provider/model binding and records immutable operational provenance', async () => {
  let calls = 0;
  const adapter = createProviderModelExecutionAdapter({
    binding,
    now: clock(),
    transport: async ({ invocation: received, input, binding: receivedBinding }) => {
      calls += 1;
      assert.equal(Object.isFrozen(received), true);
      assert.equal(Object.isFrozen(input), true);
      assert.equal(Object.isFrozen(receivedBinding), true);
      return {
        status: 'succeeded',
        output: { verdict: 'PASS' },
        provider_request_ref: 'provider-request://provider-alpha/request-001',
        output_ref: 'provider-output://provider-alpha/output-001',
        usage: { input_units: 80, output_units: 20, total_units: 100 },
      };
    },
  });
  const outcome = await adapter.execute({ invocation, input: { bounded: true } });
  assert.equal(calls, 1);
  assert.deepEqual(outcome.output, { verdict: 'PASS' });
  assert.equal(outcome.execution.provider_ref, binding.provider_ref);
  assert.equal(outcome.execution.model_ref, binding.model_ref);
  assert.equal(outcome.execution.duration_ms, 125);
  assert.equal(outcome.execution.trust, 'untrusted-provider-output');
  assert.equal(Object.isFrozen(outcome.execution), true);
  assert.deepEqual(validateProviderExecutionRecord(outcome.execution), { ok: true });
  assert.doesNotThrow(() => serializePublicProviderExecutionRecord(outcome.execution));
  assert.equal(Object.hasOwn(outcome.execution, 'approved'), false);
  assert.equal(Object.hasOwn(outcome.execution, 'authority'), false);
});

test('P7-WU3 normalizes partial result without presenting it as success or approved truth', async () => {
  const adapter = createProviderModelExecutionAdapter({
    binding,
    now: clock(),
    transport: async () => ({
      status: 'partial',
      output: { incomplete: true },
      provider_request_ref: 'provider-request://provider-alpha/request-partial',
      output_ref: 'provider-output://provider-alpha/output-partial',
      usage: { input_units: 50, output_units: 5, total_units: 55 },
    }),
  });
  const outcome = await adapter.execute({ invocation, input: { bounded: true } });
  assert.equal(outcome.execution.status, 'partial');
  assert.deepEqual(outcome.execution.failure, {
    category: 'partial-result',
    code: 'PROVIDER_PARTIAL_RESULT',
    retryable: false,
    detail_ref: 'provider-error://grader/run-001/partial-result',
  });
});

test('P7-WU3 normalizes refusal, rate limit, malformed response and generic provider failure', async () => {
  const cases = [
    [async () => ({ status: 'refused' }), 'PROVIDER_REFUSED', 'refusal', false],
    [async () => { const error = new Error('429 with provider detail'); error.providerFailureCategory = 'rate-limit'; throw error; }, 'PROVIDER_RATE_LIMITED', 'rate-limit', true],
    [async () => ({ status: 'succeeded' }), 'PROVIDER_RESPONSE_MALFORMED', 'malformed-response', false],
    [async () => { throw new Error('provider internals'); }, 'PROVIDER_EXECUTION_FAILED', 'provider-error', false],
  ];
  for (const [transport, code, category, retryable] of cases) {
    const adapter = createProviderModelExecutionAdapter({ binding, transport, now: clock() });
    await assert.rejects(
      adapter.execute({ invocation, input: {} }),
      (error) => {
        assert.equal(error instanceof ProviderExecutionAdapterError, true);
        assert.equal(error.code, code);
        const record = providerExecutionFromError(error);
        assert.equal(record.status, 'failed');
        assert.equal(record.failure.category, category);
        assert.equal(record.failure.retryable, retryable);
        assert.equal(error.message.includes('provider internals'), false);
        assert.deepEqual(validateProviderExecutionRecord(record), { ok: true });
        return true;
      },
    );
  }
});

test('P7-WU3 normalizes timeout and performs no implicit retry or fallback', async () => {
  let calls = 0;
  const adapter = createProviderModelExecutionAdapter({
    binding,
    now: clock(),
    transport: async () => { calls += 1; return new Promise(() => {}); },
  });
  await assert.rejects(
    adapter.execute({ invocation: { ...invocation, timeout_ms: 5 }, input: {} }),
    (error) => {
      const record = providerExecutionFromError(error);
      assert.equal(error.code, 'PROVIDER_TIMEOUT');
      assert.equal(record.failure.category, 'timeout');
      assert.equal(record.failure.retryable, true);
      return true;
    },
  );
  assert.equal(calls, 1);
  assert.equal(typeof adapter.retry, 'undefined');
  assert.equal(typeof adapter.fallback, 'undefined');
});

test('P7-WU3 grader bridge authenticates adapter metadata and preserves raw injected executors', async () => {
  const adapter = createProviderModelExecutionAdapter({
    binding,
    now: clock(),
    transport: async ({ input }) => ({ status: 'succeeded', output: { echoed: input.runId } }),
  });
  const executor = createProviderModelGraderExecutor({ adapter, invocationFor: () => invocation });
  const wrapped = await executor(Object.freeze({ runId: 'run-001' }));
  const recognized = unwrapProviderModelExecution(wrapped);
  assert.deepEqual(recognized.response, { echoed: 'run-001' });
  assert.equal(recognized.execution.provider_ref, binding.provider_ref);

  const spoofed = unwrapProviderModelExecution({
    response: { verdict: 'PASS' },
    execution: { provider_ref: 'provider://hostile' },
  });
  assert.equal(spoofed.execution, null);
  assert.deepEqual(spoofed.response, {
    response: { verdict: 'PASS' },
    execution: { provider_ref: 'provider://hostile' },
  });
});

test('P7-WU3 public records reject secret fields, physical locators and business-authority claims', () => {
  const valid = {
    invocation_ref: invocation.invocation_ref,
    correlation_ref: invocation.correlation_ref,
    binding_ref: invocation.binding_ref,
    provider_ref: invocation.provider_ref,
    model_ref: invocation.model_ref,
    client_ref: invocation.client_ref,
    capability_id: invocation.capability_id,
    status: 'succeeded',
    started_at: '2026-09-25T12:00:00.000Z',
    completed_at: '2026-09-25T12:00:00.125Z',
    duration_ms: 125,
    attempt: 1,
    idempotency_key: invocation.idempotency_key,
    provider_request_ref: null,
    output_ref: null,
    usage: null,
    failure: null,
    trust: 'untrusted-provider-output',
  };
  for (const candidate of [
    { ...valid, api_key: 'forbidden' },
    { ...valid, provider_request_ref: 'file:///tmp/provider-result' },
    { ...valid, approved: true },
    { ...valid, trust: 'approved-truth' },
  ]) assert.equal(validateProviderExecutionRecord(candidate).ok, false);
});
