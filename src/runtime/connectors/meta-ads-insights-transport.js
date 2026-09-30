// P7-WU4 — Meta Ads Insights transport

const ACCOUNT_PATTERN = /^(act_)?[0-9]+$/;
const VERSION_PATTERN = /^v[0-9]+\.[0-9]+$/;
const SAFE_FIELD = /^[a-z][a-z0-9_]*$/;
const TIME_INCREMENT = Object.freeze({ day: '1', week: '7', month: 'monthly' });

function adapterError(code, message) {
  return Object.assign(new Error(message), { code });
}

function dateOnly(value, { exclusiveEnd = false } = {}) {
  const date = new Date(value);
  if (exclusiveEnd) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function createMetaAdsInsightsTransport({ adAccountId, apiVersion, metricMap, invoke, storeRows }) {
  if (!ACCOUNT_PATTERN.test(String(adAccountId || ''))) throw adapterError('MEASUREMENT_BINDING_INVALID', 'Meta adAccountId is invalid');
  if (!VERSION_PATTERN.test(String(apiVersion || ''))) throw adapterError('MEASUREMENT_BINDING_INVALID', 'Meta apiVersion must be explicit');
  if (!metricMap || typeof metricMap !== 'object') throw adapterError('MEASUREMENT_BINDING_INVALID', 'Meta metricMap is required');
  if (typeof invoke !== 'function' || typeof storeRows !== 'function') throw adapterError('MEASUREMENT_TRANSPORT_REQUIRED', 'Meta invoke and storeRows functions are required');
  const account = String(adAccountId).startsWith('act_') ? String(adAccountId) : `act_${adAccountId}`;

  return async function metaAdsInsightsTransport({ credential, query, binding }) {
    const accessToken = credential?.access_token;
    if (typeof accessToken !== 'string' || accessToken.length === 0) throw adapterError('CREDENTIAL_RUNTIME_FAILURE', 'Meta access token is unavailable');
    const fields = query.metric_ids.map((metricId) => metricMap[metricId]);
    if (fields.some((field) => !SAFE_FIELD.test(String(field || '')))) {
      throw adapterError('MEASUREMENT_QUERY_INVALID', 'Meta metric mapping is missing or invalid');
    }
    if (!TIME_INCREMENT[query.granularity]) {
      throw adapterError('MEASUREMENT_QUERY_INVALID', 'Meta Insights does not support this governed granularity');
    }
    const response = await invoke({
      method: 'GET',
      url: `https://graph.facebook.com/${apiVersion}/${account}/insights`,
      headers: { authorization: `Bearer ${accessToken}` },
      query: {
        fields: ['date_start', 'date_stop', ...fields].join(','),
        level: 'account',
        time_increment: TIME_INCREMENT[query.granularity],
        time_range: JSON.stringify({
          since: dateOnly(query.window_start),
          until: dateOnly(query.window_end, { exclusiveEnd: true }),
        }),
      },
    });
    if (!response || !Array.isArray(response.data)) throw adapterError('MEASUREMENT_MALFORMED_RESPONSE', 'Meta response has no Insights data array');
    if (response.paging?.next) throw adapterError('MEASUREMENT_PARTIAL_DATA', 'Meta response requires explicit pagination continuation');
    const stored = await storeRows({
      provider: 'meta-ads',
      binding_ref: binding.binding_id,
      query_ref: query.query_ref,
      rows: response.data,
      schema: { fields: ['date_start', 'date_stop', ...fields] },
    });
    if (!stored?.rows_ref || !stored?.evidence_ref) throw adapterError('MEASUREMENT_MALFORMED_RESPONSE', 'Meta row persistence evidence is incomplete');
    return {
      coverage: 'complete',
      metric_ids: [...query.metric_ids],
      window_start: query.window_start,
      window_end: query.window_end,
      rows_ref: stored.rows_ref,
      evidence_ref: stored.evidence_ref,
      ...(stored.fingerprint ? { fingerprint: stored.fingerprint } : {}),
    };
  };
}
