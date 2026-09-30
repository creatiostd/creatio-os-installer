import {
  COMPETITIVE_RESEARCH_CAPABILITY_ID,
  COMPETITIVE_RESEARCH_FAILURE_CATEGORIES,
  validateCompetitiveResearchRequest,
  validateCompetitiveResearchResult,
} from '../../../platform-core/public/contracts/competitive-research.contract.js';
import { validateConnectorError, validateConnectorResult } from '../../../platform-core/public/contracts/connector.contract.js';

export class CompetitiveResearchConnectorError extends Error {
  constructor(code, category, message, { retryable = false } = {}) {
    super(message);
    this.name = 'CompetitiveResearchConnectorError';
    this.code = code;
    this.category = category;
    this.retryable = retryable;
  }
}

function freeze(value) {
  const copy = structuredClone(value);
  const visit = (item) => {
    if (item && typeof item === 'object' && !Object.isFrozen(item)) {
      Object.freeze(item);
      Object.values(item).forEach(visit);
    }
    return item;
  };
  return visit(copy);
}
const failure = (code, category, message, options) => new CompetitiveResearchConnectorError(code, category, message, options);

function normalize(error) {
  if (error instanceof CompetitiveResearchConnectorError) return error;
  const code = String(error?.code || 'RESEARCH_PROVIDER_ERROR');
  if (code.startsWith('CONNECTOR_')) return failure(code, 'binding-unavailable', 'research connector binding is unavailable');
  if (code.startsWith('CREDENTIAL_')) return failure(code, 'credential-unavailable', 'research connector credential is unavailable');
  const known = {
    RESEARCH_TIMEOUT: ['timeout', true],
    RESEARCH_RATE_LIMIT: ['rate-limit', true],
    RESEARCH_SOURCE_UNAVAILABLE: ['source-unavailable', false],
    RESEARCH_PARTIAL_DATA: ['partial-data', false],
    RESEARCH_MALFORMED_RESPONSE: ['malformed-response', false],
  };
  if (known[code]) return failure(code, known[code][0], 'research provider returned normalized failure evidence', { retryable: known[code][1] });
  return failure('RESEARCH_PROVIDER_ERROR', 'provider-error', 'research provider failed; provider detail redacted');
}

export async function executeCompetitiveResearch({ request, research, registry, credentialResolver, transport, now = () => new Date().toISOString() } = {}) {
  const valid = validateCompetitiveResearchRequest(research);
  if (!valid.ok) throw failure('RESEARCH_REQUEST_INVALID', 'invalid-request', valid.reason);
  if (request?.capability_id !== COMPETITIVE_RESEARCH_CAPABILITY_ID) throw failure('RESEARCH_CAPABILITY_MISMATCH', 'permission-denied', 'research capability must be explicit');
  if (!request.authorization_ref) throw failure('RESEARCH_AUTHORIZATION_REQUIRED', 'permission-denied', 'research authorization is required');
  if (!request.credential_ref) throw failure('RESEARCH_CREDENTIAL_REQUIRED', 'credential-unavailable', 'research credential reference is required');
  if (request.client_ref !== research.client_ref) throw failure('RESEARCH_CLIENT_MISMATCH', 'permission-denied', 'research client does not match request client');
  if (!registry?.resolveRequest || !credentialResolver?.resolve || typeof transport !== 'function') throw failure('RESEARCH_RUNTIME_DEPENDENCY_MISSING', 'binding-unavailable', 'research runtime dependencies are required');
  try {
    const resolved = registry.resolveRequest(request);
    if (resolved.capability.side_effect_class !== 'read-only' || resolved.capability.authorization_required !== true) {
      throw failure('RESEARCH_PERMISSION_MATRIX_MISMATCH', 'permission-denied', 'research binding violates the permission matrix');
    }
    const lease = credentialResolver.resolve({
      credential_ref: request.credential_ref,
      client_ref: request.client_ref,
      connector_ref: request.connector_ref,
      environment: resolved.binding.environment,
      capability_id: request.capability_id,
      scopes: research.scopes,
    });
    const outcome = await lease.use(async (credential) => {
      try {
        return { ok: true, value: await transport({ credential, request: freeze(request), research: freeze(research), binding: freeze(resolved.binding) }) };
      } catch (error) {
        return { ok: false, code: String(error?.code || 'RESEARCH_PROVIDER_ERROR') };
      }
    });
    if (!outcome.ok) throw Object.assign(new Error('research transport failed'), { code: outcome.code });
    const raw = outcome.value;
    if (!raw || !['fulfilled', 'partial', 'empty'].includes(raw.coverage)) throw failure('RESEARCH_MALFORMED_RESPONSE', 'malformed-response', 'research coverage is invalid');
    const provenance = {
      observed_at: now(), observer_ref: resolved.binding.adapter_ref,
      evidence_ref: raw.evidence_ref, correlation_ref: request.request_id,
      ...(raw.fingerprint ? { fingerprint: raw.fingerprint } : {}),
    };
    const result = {
      research_ref: research.research_ref,
      client_ref: research.client_ref,
      question_ids: [...research.question_ids],
      source_set_ref: raw.source_set_ref,
      source_refs: [...raw.source_refs],
      source_kinds: [...raw.source_kinds],
      coverage: raw.coverage,
      acquisition_mode: 'provider-connector',
      live_research: true,
      provenance,
    };
    const resultValidation = validateCompetitiveResearchResult(result);
    if (!resultValidation.ok) throw failure('RESEARCH_MALFORMED_RESPONSE', 'malformed-response', resultValidation.reason);
    const connectorResult = {
      request_id: request.request_id, binding_ref: request.binding_ref,
      connector_ref: request.connector_ref, capability_id: request.capability_id,
      status: raw.coverage === 'fulfilled' ? 'succeeded' : 'partial',
      output_ref: raw.source_set_ref, provenance,
    };
    const connectorValidation = validateConnectorResult(connectorResult);
    if (!connectorValidation.ok) throw failure('RESEARCH_MALFORMED_RESPONSE', 'malformed-response', connectorValidation.reason);
    return freeze({ connector_result: connectorResult, research_result: result });
  } catch (error) {
    throw normalize(error);
  }
}

export function toCompetitiveResearchErrorRecord(error, request, now = () => new Date().toISOString()) {
  const normalized = normalize(error);
  if (!COMPETITIVE_RESEARCH_FAILURE_CATEGORIES.includes(normalized.category)) throw failure('RESEARCH_FAILURE_CATEGORY_INVALID', 'provider-error', 'research failure category is invalid');
  const suffix = request.request_id.split('://').at(-1);
  const record = {
    request_id: request.request_id, binding_ref: request.binding_ref,
    connector_ref: request.connector_ref, capability_id: request.capability_id,
    code: normalized.code, category: normalized.category, retryable: normalized.retryable,
    detail_ref: `error://competitive-research/${suffix}`,
    provenance: {
      observed_at: now(), observer_ref: 'runtime://connectors/competitive-research',
      evidence_ref: `evidence://competitive-research/errors/${suffix}`,
      correlation_ref: request.request_id,
    },
  };
  const valid = validateConnectorError(record);
  if (!valid.ok) throw failure('RESEARCH_ERROR_RECORD_INVALID', 'provider-error', valid.reason);
  return freeze(record);
}
