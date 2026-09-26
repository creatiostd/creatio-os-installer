import { randomUUID } from 'node:crypto';

export const PROVIDER_MODEL_EXECUTION_RESULT_KIND = 'creatio-provider-model-execution/v1';

export const PROVIDER_MODEL_EXECUTION_STATUSES = Object.freeze({
  SUCCEEDED: 'SUCCEEDED',
  TIMED_OUT: 'TIMED_OUT',
  MALFORMED_RESPONSE: 'MALFORMED_RESPONSE',
  REFUSED: 'REFUSED',
  RATE_LIMITED: 'RATE_LIMITED',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
});

export const PROVIDER_MODEL_EXECUTION_ERROR_CODES = Object.freeze({
  INVALID: 'CREATIO_OS_PROVIDER_MODEL_EXECUTION_INVALID',
});

const RETRYABLE_KINDS = new Set(['timeout', 'rate_limit', 'provider_failure']);
const KNOWN_TRANSPORT_STATUSES = new Set([
  'success',
  'timeout',
  'malformed_response',
  'refusal',
  'rate_limit',
  'partial',
  'provider_failure',
]);
const SECRET_VALUE_PATTERNS = Object.freeze([
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}={0,2}\b/i,
  /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
]);

function adapterError(message) {
  const error = new Error(message);
  error.code = PROVIDER_MODEL_EXECUTION_ERROR_CODES.INVALID;
  return error;
}

function containsRecognizableSecret(value) {
  return typeof value === 'string'
    && SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value));
}

function requireText(value, field) {
  if (
    typeof value !== 'string'
    || value.trim().length === 0
    || value.length > 256
    || containsRecognizableSecret(value)
  ) {
    throw adapterError(`${field} must be a non-empty string up to 256 characters`);
  }
  return value.trim();
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return null;
  const aliases = {
    input_tokens: ['input_tokens', 'inputTokens', 'prompt_tokens', 'promptTokens'],
    output_tokens: ['output_tokens', 'outputTokens', 'completion_tokens', 'completionTokens'],
    total_tokens: ['total_tokens', 'totalTokens'],
    cached_input_tokens: ['cached_input_tokens', 'cachedInputTokens'],
    reasoning_tokens: ['reasoning_tokens', 'reasoningTokens'],
  };
  const normalized = {};
  for (const [target, keys] of Object.entries(aliases)) {
    const value = keys.map((key) => usage[key]).find((candidate) => Number.isFinite(candidate) && candidate >= 0);
    if (value !== undefined) normalized[target] = value;
  }
  return Object.keys(normalized).length > 0 ? normalized : null;
}

function safeProviderCode(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) return null;
  if (containsRecognizableSecret(value)) return null;
  return /^[A-Za-z0-9_.:-]+$/.test(value) ? value : null;
}

function safeResponseRef(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (containsRecognizableSecret(value)) return null;
  return value;
}

function failureProvenance(kind, source = {}) {
  const httpStatus = Number.isInteger(source.status) ? source.status : Number.isInteger(source.statusCode) ? source.statusCode : null;
  const providerCode = safeProviderCode(source.code);
  const providerResponseRef = safeResponseRef(source.response_ref || source.responseRef);
  return {
    kind,
    ...(httpStatus !== null ? { http_status: httpStatus } : {}),
    ...(providerCode ? { provider_code: providerCode } : {}),
    ...(providerResponseRef ? { provider_response_ref: providerResponseRef } : {}),
  };
}

function classifyThrown(cause) {
  const explicit = cause?.providerFailureKind || cause?.kind;
  if (explicit === 'timeout' || cause?.name === 'AbortError' || ['ETIMEDOUT', 'TIMEOUT'].includes(cause?.code)) return 'timeout';
  if (explicit === 'rate_limit' || cause?.status === 429 || cause?.statusCode === 429 || cause?.code === 'RATE_LIMIT') return 'rate_limit';
  if (explicit === 'refusal') return 'refusal';
  if (explicit === 'partial') return 'partial';
  if (explicit === 'malformed_response') return 'malformed_response';
  return 'provider_failure';
}

function statusForKind(kind) {
  switch (kind) {
    case 'timeout': return PROVIDER_MODEL_EXECUTION_STATUSES.TIMED_OUT;
    case 'malformed_response': return PROVIDER_MODEL_EXECUTION_STATUSES.MALFORMED_RESPONSE;
    case 'refusal': return PROVIDER_MODEL_EXECUTION_STATUSES.REFUSED;
    case 'rate_limit': return PROVIDER_MODEL_EXECUTION_STATUSES.RATE_LIMITED;
    case 'partial': return PROVIDER_MODEL_EXECUTION_STATUSES.PARTIAL;
    default: return PROVIDER_MODEL_EXECUTION_STATUSES.FAILED;
  }
}

function validateRetryPolicy(retry) {
  const policy = retry || {};
  const maxAttempts = policy.maxAttempts ?? 1;
  const retryOn = policy.retryOn ?? [];
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
    throw adapterError('retry.maxAttempts must be an integer from 1 to 5');
  }
  if (!Array.isArray(retryOn) || retryOn.some((kind) => !RETRYABLE_KINDS.has(kind))) {
    throw adapterError('retry.retryOn may contain only timeout, rate_limit, and provider_failure');
  }
  if (maxAttempts > 1 && policy.idempotencySupported !== true) {
    throw adapterError('retries require explicit idempotencySupported=true');
  }
  return Object.freeze({ maxAttempts, retryOn: Object.freeze([...new Set(retryOn)]) });
}

async function invokeWithTimeout(invoke, request, timeoutMs) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => invoke({ ...request, signal: controller.signal })),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const error = new Error('provider invocation timed out');
          error.providerFailureKind = 'timeout';
          reject(error);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function normalizedExecution({ provider, model, invocationRef, startedAt, completedAt, durationMs, attempts, usage, failure }) {
  return Object.freeze({
    provider,
    model,
    invocation_ref: invocationRef,
    started_at: startedAt,
    completed_at: completedAt,
    duration_ms: durationMs,
    attempts,
    usage,
    failure,
  });
}

function result({ status, output = null, execution }) {
  return Object.freeze({
    kind: PROVIDER_MODEL_EXECUTION_RESULT_KIND,
    status,
    output,
    execution,
  });
}

export function isProviderModelExecutionResult(value) {
  return Boolean(value && typeof value === 'object' && value.kind === PROVIDER_MODEL_EXECUTION_RESULT_KIND);
}

export function createProviderModelExecutionAdapter({
  provider,
  model,
  invoke,
  normalizeOutput = (output) => output,
  timeoutMs = 30000,
  retry,
  invocationRefFactory = () => `provider-invocation:${randomUUID()}`,
  clock = () => Date.now(),
} = {}) {
  const providerId = requireText(provider, 'provider');
  const modelId = requireText(model, 'model');
  if (typeof invoke !== 'function' || typeof normalizeOutput !== 'function' || typeof invocationRefFactory !== 'function' || typeof clock !== 'function') {
    throw adapterError('invoke, normalizeOutput, invocationRefFactory, and clock must be functions');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) {
    throw adapterError('timeoutMs must be an integer from 1 to 300000');
  }
  const retryPolicy = validateRetryPolicy(retry);

  const executor = async (envelope) => {
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
      throw adapterError('execution envelope must be an object');
    }
    const invocationRef = requireText(invocationRefFactory({ provider: providerId, model: modelId, envelope }), 'invocation reference');
    const startedMs = clock();
    const effectiveTimeoutMs = Number.isInteger(envelope.timeoutMs) && envelope.timeoutMs > 0 ? Math.min(timeoutMs, envelope.timeoutMs) : timeoutMs;
    let attempts = 0;
    let finalUsage = null;

    while (attempts < retryPolicy.maxAttempts) {
      attempts += 1;
      let raw;
      try {
        raw = await invokeWithTimeout(invoke, {
          provider: providerId,
          model: modelId,
          invocation_ref: invocationRef,
          idempotency_key: invocationRef,
          attempt: attempts,
          input: envelope,
          timeout_ms: effectiveTimeoutMs,
        }, effectiveTimeoutMs);
      } catch (cause) {
        const kind = classifyThrown(cause);
        if (attempts < retryPolicy.maxAttempts && retryPolicy.retryOn.includes(kind)) continue;
        const completedMs = clock();
        return result({
          status: statusForKind(kind),
          execution: normalizedExecution({
            provider: providerId,
            model: modelId,
            invocationRef,
            startedAt: new Date(startedMs).toISOString(),
            completedAt: new Date(completedMs).toISOString(),
            durationMs: Math.max(0, completedMs - startedMs),
            attempts,
            usage: finalUsage,
            failure: failureProvenance(kind, cause),
          }),
        });
      }

      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        const completedMs = clock();
        return result({
          status: PROVIDER_MODEL_EXECUTION_STATUSES.MALFORMED_RESPONSE,
          execution: normalizedExecution({
            provider: providerId,
            model: modelId,
            invocationRef,
            startedAt: new Date(startedMs).toISOString(),
            completedAt: new Date(completedMs).toISOString(),
            durationMs: Math.max(0, completedMs - startedMs),
            attempts,
            usage: null,
            failure: failureProvenance('malformed_response'),
          }),
        });
      }

      const transportStatus = typeof raw.status === 'string' ? raw.status.toLowerCase() : null;
      if (!KNOWN_TRANSPORT_STATUSES.has(transportStatus)) {
        const completedMs = clock();
        return result({
          status: PROVIDER_MODEL_EXECUTION_STATUSES.MALFORMED_RESPONSE,
          execution: normalizedExecution({
            provider: providerId,
            model: modelId,
            invocationRef,
            startedAt: new Date(startedMs).toISOString(),
            completedAt: new Date(completedMs).toISOString(),
            durationMs: Math.max(0, completedMs - startedMs),
            attempts,
            usage: normalizeUsage(raw.usage),
            failure: failureProvenance('malformed_response', raw),
          }),
        });
      }

      finalUsage = normalizeUsage(raw.usage);
      if (transportStatus !== 'success' && transportStatus !== 'partial') {
        const kind = transportStatus;
        if (attempts < retryPolicy.maxAttempts && retryPolicy.retryOn.includes(kind)) continue;
        const completedMs = clock();
        return result({
          status: statusForKind(kind),
          execution: normalizedExecution({
            provider: providerId,
            model: modelId,
            invocationRef,
            startedAt: new Date(startedMs).toISOString(),
            completedAt: new Date(completedMs).toISOString(),
            durationMs: Math.max(0, completedMs - startedMs),
            attempts,
            usage: finalUsage,
            failure: failureProvenance(kind, raw),
          }),
        });
      }

      let output;
      try {
        output = await normalizeOutput(raw.output, { provider: providerId, model: modelId, envelope });
        if (!output || typeof output !== 'object' || Array.isArray(output)) throw new Error('normalized output must be an object');
      } catch {
        const completedMs = clock();
        return result({
          status: PROVIDER_MODEL_EXECUTION_STATUSES.MALFORMED_RESPONSE,
          execution: normalizedExecution({
            provider: providerId,
            model: modelId,
            invocationRef,
            startedAt: new Date(startedMs).toISOString(),
            completedAt: new Date(completedMs).toISOString(),
            durationMs: Math.max(0, completedMs - startedMs),
            attempts,
            usage: finalUsage,
            failure: failureProvenance('malformed_response', raw),
          }),
        });
      }

      const completedMs = clock();
      return result({
        status: transportStatus === 'partial' ? PROVIDER_MODEL_EXECUTION_STATUSES.PARTIAL : PROVIDER_MODEL_EXECUTION_STATUSES.SUCCEEDED,
        output,
        execution: normalizedExecution({
          provider: providerId,
          model: modelId,
          invocationRef,
          startedAt: new Date(startedMs).toISOString(),
          completedAt: new Date(completedMs).toISOString(),
          durationMs: Math.max(0, completedMs - startedMs),
          attempts,
          usage: finalUsage,
          failure: transportStatus === 'partial' ? failureProvenance('partial', raw) : null,
        }),
      });
    }

    throw adapterError('provider execution exhausted without a normalized result');
  };

  Object.defineProperty(executor, 'providerModelExecutionAdapter', { value: true });
  return executor;
}
