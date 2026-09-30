// P7-WU4 — Competitive research/source-acquisition domain contract

import { validateConnectorProvenance } from './connector.contract.js';

export const COMPETITIVE_RESEARCH_CAPABILITY_ID = 'competitive.research.acquire';
export const COMPETITIVE_RESEARCH_SCOPES = Object.freeze(['research.public-source.read']);
export const COMPETITIVE_SOURCE_KINDS = Object.freeze([
  'web-page', 'news', 'social-public', 'ad-library', 'public-registry',
]);
export const COMPETITIVE_RESEARCH_COVERAGE = Object.freeze(['fulfilled', 'partial', 'empty']);
export const COMPETITIVE_RESEARCH_FAILURE_CATEGORIES = Object.freeze([
  'invalid-request', 'permission-denied', 'binding-unavailable',
  'credential-unavailable', 'timeout', 'rate-limit', 'source-unavailable',
  'malformed-response', 'partial-data', 'provider-error',
]);
export const COMPETITIVE_RESEARCH_PERMISSION_MATRIX = Object.freeze({
  capability_id: COMPETITIVE_RESEARCH_CAPABILITY_ID,
  side_effect_class: 'read-only',
  authorization_required: true,
  allowed_scopes: COMPETITIVE_RESEARCH_SCOPES,
  forbidden_effects: Object.freeze([
    'publication', 'spending', 'destructive', 'canonical-memory-write',
    'competitor-interaction', 'private-account-access',
  ]),
});

const REF = /^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9._~:/-]+$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const REQUEST_KEYS = new Set([
  'research_ref', 'client_ref', 'competitor_refs', 'question_ids', 'source_kinds',
  'max_sources', 'freshness_after', 'scopes', 'live_research', 'provenance',
]);
const RESULT_KEYS = new Set([
  'research_ref', 'client_ref', 'question_ids', 'source_set_ref', 'source_refs',
  'source_kinds', 'coverage', 'acquisition_mode', 'live_research', 'provenance',
]);
const fail = (reason) => ({ ok: false, reason });
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const ref = (value) => typeof value === 'string' && REF.test(value) && !value.startsWith('file://');
const id = (value) => typeof value === 'string' && ID.test(value);

function shape(value, label, keys) {
  if (!object(value)) return fail(`${label} must be an object`);
  for (const key of Object.keys(value)) if (!keys.has(key)) return fail(`${label} contains unsupported field '${key}'`);
  return { ok: true };
}

function uniqueArray(value, label, validator, { allowEmpty = false } = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0) || new Set(value).size !== value.length) {
    return fail(`${label} must be a${allowEmpty ? '' : ' non-empty'} unique array`);
  }
  if (value.some((item) => !validator(item))) return fail(`${label} contains an invalid value`);
  return { ok: true };
}

export function validateCompetitiveResearchRequest(request) {
  const shaped = shape(request, 'competitive research request', REQUEST_KEYS);
  if (!shaped.ok) return shaped;
  for (const field of ['research_ref', 'client_ref']) if (!ref(request[field])) return fail(`competitive research request.${field} must be a safe opaque reference`);
  for (const [field, validator] of [['competitor_refs', ref], ['question_ids', id]]) {
    const checked = uniqueArray(request[field], `competitive research request.${field}`, validator);
    if (!checked.ok) return checked;
  }
  const kinds = uniqueArray(request.source_kinds, 'competitive research request.source_kinds', (item) => COMPETITIVE_SOURCE_KINDS.includes(item));
  if (!kinds.ok) return kinds;
  const scopes = uniqueArray(request.scopes, 'competitive research request.scopes', (item) => COMPETITIVE_RESEARCH_SCOPES.includes(item));
  if (!scopes.ok) return scopes;
  if (!Number.isInteger(request.max_sources) || request.max_sources < 1 || request.max_sources > 100) return fail('competitive research request.max_sources must be an integer from 1 to 100');
  if (typeof request.freshness_after !== 'string' || Number.isNaN(Date.parse(request.freshness_after))) return fail('competitive research request.freshness_after must be an ISO-8601 timestamp');
  if (request.live_research !== true) return fail('competitive research request.live_research must be explicitly true');
  const provenance = validateConnectorProvenance(request.provenance);
  return provenance.ok ? { ok: true } : fail(`competitive research provenance invalid: ${provenance.reason}`);
}

export function validateCompetitiveResearchResult(result) {
  const shaped = shape(result, 'competitive research result', RESULT_KEYS);
  if (!shaped.ok) return shaped;
  for (const field of ['research_ref', 'client_ref', 'source_set_ref']) if (!ref(result[field])) return fail(`competitive research result.${field} must be a safe opaque reference`);
  const questions = uniqueArray(result.question_ids, 'competitive research result.question_ids', id);
  if (!questions.ok) return questions;
  const sources = uniqueArray(result.source_refs, 'competitive research result.source_refs', ref, { allowEmpty: result.coverage === 'empty' });
  if (!sources.ok) return sources;
  const kinds = uniqueArray(result.source_kinds, 'competitive research result.source_kinds', (item) => COMPETITIVE_SOURCE_KINDS.includes(item), { allowEmpty: result.coverage === 'empty' });
  if (!kinds.ok) return kinds;
  if (!COMPETITIVE_RESEARCH_COVERAGE.includes(result.coverage)) return fail('competitive research result.coverage is invalid');
  if (result.coverage === 'empty' && (result.source_refs.length !== 0 || result.source_kinds.length !== 0)) return fail('empty competitive research result cannot contain sources');
  if (result.acquisition_mode !== 'provider-connector' || result.live_research !== true) return fail('competitive research result must identify live provider acquisition');
  const provenance = validateConnectorProvenance(result.provenance);
  return provenance.ok ? { ok: true } : fail(`competitive research provenance invalid: ${provenance.reason}`);
}
