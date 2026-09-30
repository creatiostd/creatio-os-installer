import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

import { validateProviderExecutionRecord } from '../../platform-core/public/contracts/provider-execution.contract.js';
import { createProviderModelExecutionAdapter } from '../../src/execution-control/evaluation/provider-model-execution-adapter.js';

const enabled = process.env.CREATIO_PROVIDER_INTEGRATION === '1';

test('P7-WU3 opt-in live provider transport contract', { skip: !enabled }, async () => {
  const modulePath = process.env.CREATIO_PROVIDER_TRANSPORT_MODULE;
  assert.ok(modulePath, 'CREATIO_PROVIDER_TRANSPORT_MODULE is required for the opt-in integration test');
  const module = await import(pathToFileURL(modulePath).href);
  assert.equal(typeof module.createTransport, 'function');
  assert.ok(module.binding && typeof module.binding === 'object');
  assert.ok(module.invocation && typeof module.invocation === 'object');

  const adapter = createProviderModelExecutionAdapter({
    binding: module.binding,
    transport: await module.createTransport(),
  });
  const outcome = await adapter.execute({
    invocation: module.invocation,
    input: Object.freeze({ contract_probe: 'p7-wu3' }),
  });
  assert.deepEqual(validateProviderExecutionRecord(outcome.execution), { ok: true });
  assert.equal(outcome.execution.trust, 'untrusted-provider-output');
});
