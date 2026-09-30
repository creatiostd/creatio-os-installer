import {
  PROVIDER_FAILURE_CATEGORIES,
  validateProviderExecutionRecord,
  validateProviderInvocation,
  validateProviderModelBinding,
  validateProviderUsage,
} from '../../../platform-core/public/contracts/provider-execution.contract.js';

const SUCCESS_STATUSES = new Set(['succeeded', 'partial', 'refused']);
const RETRYABLE_CATEGORIES = new Set(['timeout', 'rate-limit']);
const executionMetadata = new WeakMap();
const failureMetadata = new WeakMap();

export class ProviderExecutionAdapterError extends Error {
  constructor(code, message, execution = null) {
    super(message);
    this.name = 'ProviderExecutionAdapterError';
    this.code = code;
    if (execution) failureMetadata.set(this, execution);
  }
}

function immutable(value) {
  const copy = structuredClone(value);
  const freeze = (item) => {
    if (item && typeof item === 'object' && !Object.isFrozen(item)) {
      Object.freeze(item);
      for (const child of Object.values(item)) freeze(child);
    }
    return item;
  };
  return freeze(copy);
}

function adapterError(code, message, execution = null) {
  return new ProviderExecutionAdapterError(code, message, execution);
}

function normalizedFailure(category, code, invocation) {
  return {
    category,
    code,
    retryable: RETRYABLE_CATEGORIES.has(category),
    detail_ref: `provider-error://${invocation.invocation_ref.slice(invocation.invocation_ref.indexOf('://') + 3)}/${category}`,
  };
}

function recordFor({ invocation, status, startedAt, completedAt, providerRequestRef = null, outputRef = null, usage = null, failure = null }) {
  const record = {
    invocation_ref: invocation.invocation_ref,
    correlation_ref: invocation.correlation_ref,
    binding_ref: invocation.binding_ref,
    provider_ref: invocation.provider_ref,
    model_ref: invocation.model_ref,
    client_ref: invocation.client_ref,
    capability_id: invocation.capability_id,
    status,
    started_at: startedAt,
    completed_at: completedAt,
    duration_ms: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
    attempt: invocation.attempt,
    idempotency_key: invocation.idempotency_key,
    provider_request_ref: providerRequestRef,
    output_ref: outputRef,
    usage,
    failure,
    trust: 'untrusted-provider-output',
  };
  const validation = validateProviderExecutionRecord(record);
  if (!validation.ok) throw adapterError('PROVIDER_EXECUTION_RECORD_INVALID', validation.reason);
  return immutable(record);
}

function validateTransportResponse(response) {
  if (!response || typeof response !== 'object' || Array.isArray(response)) return 'response must be an object';
  const allowed = new Set(['status', 'output', 'provider_request_ref', 'output_ref', 'usage']);
  for (const key of Object.keys(response)) if (!allowed.has(key)) return `unsupported response field '${key}'`;
  if (!SUCCESS_STATUSES.has(response.status)) return 'response.status must be succeeded, partial, or refused';
  if (response.status !== 'refused' && !Object.hasOwn(response, 'output')) return 'response.output is required';
  if (response.provider_request_ref !== undefined && (typeof response.provider_request_ref !== 'string' || !response.provider_request_ref.includes('://'))) {
    return 'response.provider_request_ref must be an opaque reference';
  }
  if (response.output_ref !== undefined && (typeof response.output_ref !== 'string' || !response.output_ref.includes('://'))) {
    return 'response.output_ref must be an opaque reference';
  }
  if (response.usage !== undefined) {
    const usage = validateProviderUsage(response.usage);
    if (!usage.ok) return usage.reason;
  }
  return null;
}

function categoryFrom(cause) {
  return PROVIDER_FAILURE_CATEGORIES.includes(cause?.providerFailureCategory)
    ? cause.providerFailureCategory
    : 'provider-error';
}

async function withTimeout(operation, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error('provider invocation timed out');
          error.providerFailureCategory = 'timeout';
          reject(error);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createProviderModelExecutionAdapter({ binding, transport, now = () => new Date().toISOString() }) {
  const bindingValidation = validateProviderModelBinding(binding);
  if (!bindingValidation.ok) throw adapterError('PROVIDER_BINDING_INVALID', bindingValidation.reason);
  if (typeof transport !== 'function') throw adapterError('PROVIDER_TRANSPORT_REQUIRED', 'explicit provider transport is required');
  const fixedBinding = immutable(binding);

  return Object.freeze({
    binding: fixedBinding,
    async execute({ invocation, input }) {
      const invocationValidation = validateProviderInvocation(invocation, { binding: fixedBinding });
      if (!invocationValidation.ok) throw adapterError('PROVIDER_INVOCATION_INVALID', invocationValidation.reason);
      const fixedInvocation = immutable(invocation);
      const fixedInput = immutable(input);
      const startedAt = now();
      try {
        const response = await withTimeout(
          () => transport({ invocation: fixedInvocation, input: fixedInput, binding: fixedBinding }),
          invocation.timeout_ms,
        );
        const completedAt = now();
        const malformed = validateTransportResponse(response);
        if (malformed) {
          const execution = recordFor({
            invocation, status: 'failed', startedAt, completedAt,
            failure: normalizedFailure('malformed-response', 'PROVIDER_RESPONSE_MALFORMED', invocation),
          });
          throw adapterError('PROVIDER_RESPONSE_MALFORMED', malformed, execution);
        }
        const providerRequestRef = response.provider_request_ref ?? null;
        const outputRef = response.output_ref ?? null;
        const usage = response.usage ?? null;
        if (response.status === 'refused') {
          const execution = recordFor({
            invocation, status: 'failed', startedAt, completedAt, providerRequestRef, outputRef, usage,
            failure: normalizedFailure('refusal', 'PROVIDER_REFUSED', invocation),
          });
          throw adapterError('PROVIDER_REFUSED', 'provider refused the bounded request', execution);
        }
        const partial = response.status === 'partial';
        const execution = recordFor({
          invocation,
          status: partial ? 'partial' : 'succeeded',
          startedAt,
          completedAt,
          providerRequestRef,
          outputRef,
          usage,
          failure: partial ? normalizedFailure('partial-result', 'PROVIDER_PARTIAL_RESULT', invocation) : null,
        });
        return immutable({ output: response.output, execution });
      } catch (cause) {
        if (cause instanceof ProviderExecutionAdapterError) throw cause;
        const completedAt = now();
        const category = categoryFrom(cause);
        const code = category === 'rate-limit' ? 'PROVIDER_RATE_LIMITED'
          : category === 'timeout' ? 'PROVIDER_TIMEOUT'
            : 'PROVIDER_EXECUTION_FAILED';
        const execution = recordFor({
          invocation, status: 'failed', startedAt, completedAt,
          failure: normalizedFailure(category, code, invocation),
        });
        throw adapterError(code, `provider execution failed: ${category}`, execution);
      }
    },
  });
}

export function createProviderModelGraderExecutor({ adapter, invocationFor }) {
  if (!adapter || typeof adapter.execute !== 'function') throw adapterError('PROVIDER_ADAPTER_REQUIRED', 'provider adapter is required');
  if (typeof invocationFor !== 'function') throw adapterError('PROVIDER_INVOCATION_FACTORY_REQUIRED', 'invocationFor is required');
  return async function providerModelGraderExecutor(envelope) {
    const invocation = invocationFor(envelope, adapter.binding);
    const outcome = await adapter.execute({ invocation, input: envelope });
    const wrapped = { response: outcome.output };
    executionMetadata.set(wrapped, outcome.execution);
    return wrapped;
  };
}

export function unwrapProviderModelExecution(value) {
  const execution = value && typeof value === 'object' ? executionMetadata.get(value) : null;
  return execution ? { response: value.response, execution } : { response: value, execution: null };
}

export function providerExecutionFromError(error) {
  return error && typeof error === 'object' ? failureMetadata.get(error) ?? null : null;
}
