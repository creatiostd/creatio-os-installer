import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createProviderModelExecutionAdapter,
  PROVIDER_MODEL_EXECUTION_ERROR_CODES,
  PROVIDER_MODEL_EXECUTION_STATUSES,
} from '../../src/execution-control/evaluation/provider-model-execution-adapter.js';

function clock(...values) {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

function adapter(overrides = {}) {
  return createProviderModelExecutionAdapter({
    provider: 'provider-a',
    model: 'model-a',
    invocationRefFactory: () => 'provider-invocation:test-001',
    clock: clock(1000, 1025),
    invoke: async () => ({ status: 'success', output: { verdict: 'PASS' } }),
    ...overrides,
  });
}

test('success preserves bounded provider/model correlation, timing, usage, and output', async () => {
  const calls = [];
  const execute = adapter({
    invoke: async (request) => {
      calls.push(request);
      return {
        status: 'success',
        output: { verdict: 'PASS', authorization: 'provider-must-not-own-authority' },
        usage: { inputTokens: 10, outputTokens: 4, ignored: 'not-public' },
        response_ref: 'provider-response:001',
      };
    },
  });
  const result = await execute({ runId: 'run-001', timeoutMs: 500 });

  assert.equal(result.status, PROVIDER_MODEL_EXECUTION_STATUSES.SUCCEEDED);
  assert.equal(result.execution.provider, 'provider-a');
  assert.equal(result.execution.model, 'model-a');
  assert.equal(result.execution.invocation_ref, 'provider-invocation:test-001');
  assert.equal(result.execution.duration_ms, 25);
  assert.deepEqual(result.execution.usage, { input_tokens: 10, output_tokens: 4 });
  assert.equal(result.execution.failure, null);
  assert.equal(calls[0].idempotency_key, 'provider-invocation:test-001');
  assert.equal(calls[0].input.runId, 'run-001');
  assert.equal(Object.hasOwn(result.execution, 'authorization'), false);
});

test('timeout is normalized with provider provenance and no raw error message', async () => {
  const execute = adapter({ timeoutMs: 5, invoke: async () => new Promise(() => {}) });
  const result = await execute({ runId: 'run-timeout' });
  assert.equal(result.status, PROVIDER_MODEL_EXECUTION_STATUSES.TIMED_OUT);
  assert.equal(result.execution.failure.kind, 'timeout');
  assert.equal(result.execution.provider, 'provider-a');
  assert.equal(Object.hasOwn(result.execution.failure, 'message'), false);
});

test('malformed transport and malformed normalized output fail closed', async () => {
  const missingStatus = await adapter({ invoke: async () => ({ output: { verdict: 'PASS' } }) })({});
  assert.equal(missingStatus.status, PROVIDER_MODEL_EXECUTION_STATUSES.MALFORMED_RESPONSE);

  const malformedOutput = await adapter({
    invoke: async () => ({ status: 'success', output: 'not-an-object' }),
  })({});
  assert.equal(malformedOutput.status, PROVIDER_MODEL_EXECUTION_STATUSES.MALFORMED_RESPONSE);
});

test('refusal, rate limit, partial result, and provider failure are distinct outcomes', async () => {
  const refusal = await adapter({ invoke: async () => ({ status: 'refusal', response_ref: 'provider-response:refusal' }) })({});
  assert.equal(refusal.status, PROVIDER_MODEL_EXECUTION_STATUSES.REFUSED);
  assert.equal(refusal.execution.failure.kind, 'refusal');

  const rateLimited = await adapter({ invoke: async () => { const error = new Error('sensitive provider text'); error.status = 429; error.code = 'RATE_LIMIT'; throw error; } })({});
  assert.equal(rateLimited.status, PROVIDER_MODEL_EXECUTION_STATUSES.RATE_LIMITED);
  assert.deepEqual(rateLimited.execution.failure, { kind: 'rate_limit', http_status: 429, provider_code: 'RATE_LIMIT' });

  const partial = await adapter({ invoke: async () => ({ status: 'partial', output: { verdict: 'PASS' }, response_ref: 'provider-response:partial' }) })({});
  assert.equal(partial.status, PROVIDER_MODEL_EXECUTION_STATUSES.PARTIAL);
  assert.deepEqual(partial.output, { verdict: 'PASS' });
  assert.equal(partial.execution.failure.kind, 'partial');

  const failed = await adapter({ invoke: async () => { throw new Error('upstream unavailable'); } })({});
  assert.equal(failed.status, PROVIDER_MODEL_EXECUTION_STATUSES.FAILED);
  assert.equal(failed.execution.failure.kind, 'provider_failure');
});

test('failure provenance drops recognizable secret material without echoing it', async () => {
  const sensitiveValue = ['sk', 'proj', 'abcdefghijklmnopqrstuvwx'].join('-');
  const refused = await adapter({
    invoke: async () => ({
      status: 'refusal',
      code: sensitiveValue,
      response_ref: `provider-response:${sensitiveValue}`,
    }),
  })({});

  assert.equal(refused.status, PROVIDER_MODEL_EXECUTION_STATUSES.REFUSED);
  assert.deepEqual(refused.execution.failure, { kind: 'refusal' });
  assert.equal(JSON.stringify(refused).includes(sensitiveValue), false);
});

test('provider, model, and invocation correlation reject recognizable secret material', async () => {
  const sensitiveValue = ['sk', 'proj', 'abcdefghijklmnopqrstuvwx'].join('-');
  assert.throws(
    () => adapter({ provider: sensitiveValue }),
    (error) => error.code === PROVIDER_MODEL_EXECUTION_ERROR_CODES.INVALID
      && !error.message.includes(sensitiveValue),
  );
  assert.throws(
    () => adapter({ model: sensitiveValue }),
    (error) => error.code === PROVIDER_MODEL_EXECUTION_ERROR_CODES.INVALID
      && !error.message.includes(sensitiveValue),
  );

  const execute = adapter({ invocationRefFactory: () => sensitiveValue });
  await assert.rejects(
    () => execute({}),
    (error) => error.code === PROVIDER_MODEL_EXECUTION_ERROR_CODES.INVALID
      && !error.message.includes(sensitiveValue),
  );
});

test('retries are opt-in, require idempotency, and reuse one correlation key', async () => {
  assert.throws(
    () => adapter({ retry: { maxAttempts: 2, retryOn: ['rate_limit'] } }),
    (error) => error.code === PROVIDER_MODEL_EXECUTION_ERROR_CODES.INVALID,
  );

  const calls = [];
  const execute = adapter({
    retry: { maxAttempts: 2, retryOn: ['rate_limit'], idempotencySupported: true },
    invoke: async (request) => {
      calls.push(request);
      if (calls.length === 1) return { status: 'rate_limit', statusCode: 429 };
      return { status: 'success', output: { verdict: 'PASS' } };
    },
  });
  const result = await execute({});
  assert.equal(result.status, PROVIDER_MODEL_EXECUTION_STATUSES.SUCCEEDED);
  assert.equal(result.execution.attempts, 2);
  assert.equal(calls[0].invocation_ref, calls[1].invocation_ref);
  assert.equal(calls[0].idempotency_key, calls[1].idempotency_key);
});
