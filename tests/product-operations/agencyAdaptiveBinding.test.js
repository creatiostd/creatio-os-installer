import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ADAPTIVE_BINDING_ERROR_CODES,
  createAdaptiveBinding,
  getAdaptiveBindingLifecycle,
  getAdaptiveLoopBindingStatus,
  revokeAdaptiveBinding,
  verifyAdaptiveBinding,
} from '../../src/product-operations/agencyAdaptiveBinding.js';

const here = dirname(fileURLToPath(import.meta.url));
const intelligenceRoot = join(here, '..', '..', 'studio', 'studio-intelligence');

async function tempInstance() {
  return mkdtemp(join(tmpdir(), 'creatio-adaptive-binding-'));
}

test('competitive loop becomes bound only after every requirement has an available binding', async () => {
  const instanceRoot = await tempInstance();
  await createAdaptiveBinding({
    instanceRoot,
    intelligenceRoot,
    bindingId: 'competitive-research-binding-001',
    loopId: 'competitive-intelligence-loop-v1',
    requirementRefs: ['research-tool-binding-or-manual-capture-path'],
    bindingKind: 'research',
    mode: 'connector',
    toolRef: 'tool://web-research',
    adapterRef: 'adapter://research/default',
    connectorRef: 'connector://workspace/research',
    scope: ['public-web'],
    createdBy: 'operator:test',
  });
  await verifyAdaptiveBinding({
    instanceRoot,
    bindingId: 'competitive-research-binding-001',
    verdict: 'AVAILABLE',
    checkedBy: 'operator:test',
    evidenceRef: 'health://research/check-001',
  });
  let status = await getAdaptiveLoopBindingStatus({ instanceRoot, intelligenceRoot, loopId: 'competitive-intelligence-loop-v1' });
  assert.equal(status.bound, false);
  assert.deepEqual(status.unsatisfiedRequirements, ['client-instance-write-destination']);

  await createAdaptiveBinding({
    instanceRoot,
    intelligenceRoot,
    bindingId: 'competitive-destination-binding-001',
    loopId: 'competitive-intelligence-loop-v1',
    requirementRefs: ['client-instance-write-destination'],
    bindingKind: 'destination',
    mode: 'filesystem',
    destinationRef: 'instance://domain/project-intelligence/competitive',
    scope: ['competitive-corpus', 'competitive-brief'],
    createdBy: 'operator:test',
  });
  await verifyAdaptiveBinding({
    instanceRoot,
    bindingId: 'competitive-destination-binding-001',
    verdict: 'AVAILABLE',
    checkedBy: 'operator:test',
    evidenceRef: 'health://filesystem/check-001',
  });
  status = await getAdaptiveLoopBindingStatus({ instanceRoot, intelligenceRoot, loopId: 'competitive-intelligence-loop-v1' });
  assert.equal(status.status, 'BOUND');
  assert.equal(status.bound, true);
  assert.deepEqual(status.unsatisfiedRequirements, []);
});

test('binding records reject credential material and unknown requirements', async () => {
  const instanceRoot = await tempInstance();
  await assert.rejects(
    createAdaptiveBinding({
      instanceRoot,
      intelligenceRoot,
      bindingId: 'unsafe-binding-001',
      loopId: 'competitive-intelligence-loop-v1',
      requirementRefs: ['research-tool-binding-or-manual-capture-path'],
      bindingKind: 'research',
      mode: 'connector',
      toolRef: 'tool://web-research',
      adapterRef: 'adapter://research/default',
      connectorRef: 'connector://workspace/research',
      createdBy: 'operator:test',
      apiKey: 'forbidden',
    }),
    (error) => error.code === ADAPTIVE_BINDING_ERROR_CODES.INVALID && /credential/.test(error.message),
  );
  await assert.rejects(
    createAdaptiveBinding({
      instanceRoot,
      intelligenceRoot,
      bindingId: 'unknown-requirement-001',
      loopId: 'competitive-intelligence-loop-v1',
      requirementRefs: ['unknown-binding'],
      bindingKind: 'manual-capture',
      mode: 'manual',
      destinationRef: 'instance://domain/project-intelligence/competitive',
      createdBy: 'operator:test',
    }),
    (error) => error.code === ADAPTIVE_BINDING_ERROR_CODES.INVALID,
  );
});

test('binding kind and mode must be compatible with every claimed requirement', async () => {
  const instanceRoot = await tempInstance();
  await assert.rejects(
    createAdaptiveBinding({
      instanceRoot,
      intelligenceRoot,
      bindingId: 'fake-measure-manual-001',
      loopId: 'performance-learning-loop-v1',
      requirementRefs: ['measure-tool-binding'],
      bindingKind: 'manual-capture',
      mode: 'manual',
      destinationRef: 'instance://records/manual-metrics',
      createdBy: 'operator:test',
    }),
    (error) => error.code === ADAPTIVE_BINDING_ERROR_CODES.INVALID
      && error.detail.includes('measure-tool-binding'),
  );
  await assert.rejects(
    createAdaptiveBinding({
      instanceRoot,
      intelligenceRoot,
      bindingId: 'fake-destination-research-001',
      loopId: 'competitive-intelligence-loop-v1',
      requirementRefs: ['client-instance-write-destination'],
      bindingKind: 'research',
      mode: 'connector',
      toolRef: 'tool://research',
      adapterRef: 'adapter://research/default',
      connectorRef: 'connector://workspace/research',
      createdBy: 'operator:test',
    }),
    (error) => error.code === ADAPTIVE_BINDING_ERROR_CODES.INVALID
      && error.detail.includes('client-instance-write-destination'),
  );
});

test('revocation is append-only and removes requirement coverage', async () => {
  const instanceRoot = await tempInstance();
  await createAdaptiveBinding({
    instanceRoot,
    intelligenceRoot,
    bindingId: 'manual-competitive-binding-001',
    loopId: 'competitive-intelligence-loop-v1',
    requirementRefs: ['research-tool-binding-or-manual-capture-path'],
    bindingKind: 'manual-capture',
    mode: 'manual',
    destinationRef: 'instance://records/manual-captures',
    createdBy: 'operator:test',
  });
  await verifyAdaptiveBinding({
    instanceRoot,
    bindingId: 'manual-competitive-binding-001',
    verdict: 'AVAILABLE',
    checkedBy: 'operator:test',
    evidenceRef: 'health://manual/process-001',
  });
  await revokeAdaptiveBinding({
    instanceRoot,
    bindingId: 'manual-competitive-binding-001',
    revokedBy: 'operator:test',
    reason: 'The manual process is no longer maintained.',
  });
  const lifecycle = await getAdaptiveBindingLifecycle(instanceRoot, 'manual-competitive-binding-001');
  assert.equal(lifecycle.status, 'REVOKED');
  await assert.rejects(
    verifyAdaptiveBinding({
      instanceRoot,
      bindingId: 'manual-competitive-binding-001',
      verdict: 'AVAILABLE',
      checkedBy: 'operator:test',
      evidenceRef: 'health://manual/process-002',
    }),
    (error) => error.code === ADAPTIVE_BINDING_ERROR_CODES.REVOKED,
  );
});

test('unavailable verification never satisfies a performance requirement', async () => {
  const instanceRoot = await tempInstance();
  await createAdaptiveBinding({
    instanceRoot,
    intelligenceRoot,
    bindingId: 'performance-measure-binding-001',
    loopId: 'performance-learning-loop-v1',
    requirementRefs: ['measure-tool-binding'],
    bindingKind: 'measure',
    mode: 'connector',
    toolRef: 'tool://analytics',
    adapterRef: 'adapter://measure/default',
    connectorRef: 'connector://workspace/analytics',
    scope: ['web-analytics'],
    createdBy: 'operator:test',
  });
  await verifyAdaptiveBinding({
    instanceRoot,
    bindingId: 'performance-measure-binding-001',
    verdict: 'UNAVAILABLE',
    checkedBy: 'operator:test',
    evidenceRef: 'health://analytics/check-001',
  });
  const status = await getAdaptiveLoopBindingStatus({ instanceRoot, intelligenceRoot, loopId: 'performance-learning-loop-v1' });
  assert.ok(status.unsatisfiedRequirements.includes('measure-tool-binding'));
});
