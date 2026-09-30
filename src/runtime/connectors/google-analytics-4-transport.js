// P7-WU4 — Google Analytics 4 Data API transport
// Provider payloads stay inside this adapter. The caller supplies the HTTP
// invocation and row persistence boundaries; credentials are never returned.

const PROPERTY_PATTERN = /^[0-9]+$/;
const SAFE_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
const GRANULARITY_DIMENSION = Object.freeze({
  hour: 'dateHour',
  day: 'date',
  week: 'yearWeek',
  month: 'yearMonth',
});

function adapterError(code, message) {
  return Object.assign(new Error(message), { code });
}

function dateOnly(value, { exclusiveEnd = false } = {}) {
  const date = new Date(value);
  if (exclusiveEnd) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function createGoogleAnalytics4Transport({ propertyId, metricMap, invoke, storeRows }) {
  if (!PROPERTY_PATTERN.test(String(propertyId || ''))) throw adapterError('MEASUREMENT_BINDING_INVALID', 'GA4 propertyId must be numeric');
  if (!metricMap || typeof metricMap !== 'object') throw adapterError('MEASUREMENT_BINDING_INVALID', 'GA4 metricMap is required');
  if (typeof invoke !== 'function' || typeof storeRows !== 'function') throw adapterError('MEASUREMENT_TRANSPORT_REQUIRED', 'GA4 invoke and storeRows functions are required');

  return async function googleAnalytics4Transport({ credential, query, binding }) {
    const accessToken = credential?.access_token;
    if (typeof accessToken !== 'string' || accessToken.length === 0) throw adapterError('CREDENTIAL_RUNTIME_FAILURE', 'GA4 access token is unavailable');
    const providerMetrics = query.metric_ids.map((metricId) => metricMap[metricId]);
    if (providerMetrics.some((name) => !SAFE_NAME.test(String(name || '')))) {
      throw adapterError('MEASUREMENT_QUERY_INVALID', 'GA4 metric mapping is missing or invalid');
    }
    const dimension = GRANULARITY_DIMENSION[query.granularity];
    const response = await invoke({
      method: 'POST',
      url: `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: {
        dateRanges: [{
          startDate: dateOnly(query.window_start),
          endDate: dateOnly(query.window_end, { exclusiveEnd: true }),
        }],
        dimensions: [{ name: dimension }],
        metrics: providerMetrics.map((name) => ({ name })),
        keepEmptyRows: false,
      },
    });
    if (!response || !Array.isArray(response.rows) || !Array.isArray(response.metricHeaders)) {
      throw adapterError('MEASUREMENT_MALFORMED_RESPONSE', 'GA4 response is not a report table');
    }
    const stored = await storeRows({
      provider: 'google-analytics-4',
      binding_ref: binding.binding_id,
      query_ref: query.query_ref,
      rows: response.rows,
      schema: { dimensions: response.dimensionHeaders || [], metrics: response.metricHeaders },
    });
    if (!stored?.rows_ref || !stored?.evidence_ref) throw adapterError('MEASUREMENT_MALFORMED_RESPONSE', 'GA4 row persistence evidence is incomplete');
    const returned = new Set(response.metricHeaders.map((header) => header?.name));
    const returnedMetricIds = query.metric_ids.filter((metricId) => returned.has(metricMap[metricId]));
    return {
      coverage: returnedMetricIds.length === query.metric_ids.length ? 'complete' : 'partial',
      metric_ids: returnedMetricIds,
      window_start: query.window_start,
      window_end: query.window_end,
      rows_ref: stored.rows_ref,
      evidence_ref: stored.evidence_ref,
      ...(stored.fingerprint ? { fingerprint: stored.fingerprint } : {}),
    };
  };
}
