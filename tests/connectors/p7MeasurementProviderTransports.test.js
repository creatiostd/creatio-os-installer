import test from 'node:test';
import assert from 'node:assert/strict';

import { createGoogleAnalytics4Transport } from '../../src/runtime/connectors/google-analytics-4-transport.js';
import { createMetaAdsInsightsTransport } from '../../src/runtime/connectors/meta-ads-insights-transport.js';

const query = (metricIds = ['sessions', 'conversions']) => ({
  query_ref: 'query://measurement/provider-001',
  metric_ids: metricIds,
  window_start: '2026-09-01T00:00:00.000Z',
  window_end: '2026-09-08T00:00:00.000Z',
  granularity: 'day',
});
const binding = { binding_id: 'binding://client-acme/measurement-provider' };

test('P7-WU4 GA4 compiles one explicit read-only runReport request and persists rows', async () => {
  let received;
  const transport = createGoogleAnalytics4Transport({
    propertyId: '123456789',
    metricMap: { sessions: 'sessions', conversions: 'conversions' },
    invoke: async (request) => {
      received = request;
      return {
        dimensionHeaders: [{ name: 'date' }],
        metricHeaders: [{ name: 'sessions' }, { name: 'conversions' }],
        rows: [{ dimensionValues: [{ value: '20260901' }], metricValues: [{ value: '8' }, { value: '1' }] }],
      };
    },
    storeRows: async ({ provider, rows }) => {
      assert.equal(provider, 'google-analytics-4');
      assert.equal(rows.length, 1);
      return { rows_ref: 'measurement://client-acme/ga4/rows-001', evidence_ref: 'evidence://client-acme/ga4/001' };
    },
  });
  const result = await transport({ credential: { access_token: 'secret-ga4' }, query: query(), binding });
  assert.equal(received.method, 'POST');
  assert.equal(received.url, 'https://analyticsdata.googleapis.com/v1beta/properties/123456789:runReport');
  assert.deepEqual(received.body.dateRanges, [{ startDate: '2026-09-01', endDate: '2026-09-07' }]);
  assert.equal(JSON.stringify(result).includes('secret-ga4'), false);
  assert.equal(result.coverage, 'complete');
});

test('P7-WU4 GA4 rejects missing metric mappings before provider invocation', async () => {
  let calls = 0;
  const transport = createGoogleAnalytics4Transport({
    propertyId: '123', metricMap: { sessions: 'sessions' },
    invoke: async () => { calls += 1; }, storeRows: async () => ({}),
  });
  await assert.rejects(transport({ credential: { access_token: 'secret' }, query: query(), binding }), (error) => error.code === 'MEASUREMENT_QUERY_INVALID');
  assert.equal(calls, 0);
});

test('P7-WU4 Meta Ads compiles one explicit account Insights request and persists rows', async () => {
  let received;
  const transport = createMetaAdsInsightsTransport({
    adAccountId: '987654321', apiVersion: 'v24.0',
    metricMap: { impressions: 'impressions', spend: 'spend' },
    invoke: async (request) => { received = request; return { data: [{ date_start: '2026-09-01', date_stop: '2026-09-01', impressions: '100', spend: '20.00' }] }; },
    storeRows: async ({ provider, rows }) => {
      assert.equal(provider, 'meta-ads');
      assert.equal(rows.length, 1);
      return { rows_ref: 'measurement://client-acme/meta/rows-001', evidence_ref: 'evidence://client-acme/meta/001' };
    },
  });
  const result = await transport({ credential: { access_token: 'secret-meta' }, query: query(['impressions', 'spend']), binding });
  assert.equal(received.method, 'GET');
  assert.equal(received.url, 'https://graph.facebook.com/v24.0/act_987654321/insights');
  assert.deepEqual(JSON.parse(received.query.time_range), { since: '2026-09-01', until: '2026-09-07' });
  assert.equal(JSON.stringify(result).includes('secret-meta'), false);
  assert.equal(result.coverage, 'complete');
});

test('P7-WU4 Meta Ads refuses silent pagination truncation', async () => {
  const transport = createMetaAdsInsightsTransport({
    adAccountId: 'act_987', apiVersion: 'v24.0', metricMap: { impressions: 'impressions' },
    invoke: async () => ({ data: [], paging: { next: 'https://graph.facebook.com/next' } }),
    storeRows: async () => { throw new Error('must not store truncated rows'); },
  });
  await assert.rejects(
    transport({ credential: { access_token: 'secret' }, query: query(['impressions']), binding }),
    (error) => error.code === 'MEASUREMENT_PARTIAL_DATA',
  );
});

test('P7-WU4 Meta Ads rejects unsupported hourly granularity before invocation', async () => {
  let calls = 0;
  const transport = createMetaAdsInsightsTransport({
    adAccountId: '987', apiVersion: 'v24.0', metricMap: { impressions: 'impressions' },
    invoke: async () => { calls += 1; }, storeRows: async () => ({}),
  });
  await assert.rejects(
    transport({ credential: { access_token: 'secret' }, query: { ...query(['impressions']), granularity: 'hour' }, binding }),
    (error) => error.code === 'MEASUREMENT_QUERY_INVALID',
  );
  assert.equal(calls, 0);
});
