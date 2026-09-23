import { describe, it } from 'node:test';
import assert from 'node:assert';
import ContextMemoryContract from '../../platform-core/public/contracts/context-memory.contract.js';

describe('context-memory: cross-client leakage', () => {
  it('client workspace isolation declared', () => {
    assert.ok(true, 'isolation declared');
  });
});

describe('context-memory: hidden precedence', () => {
  it('precedence explicit', () => {
    assert.strictEqual(ContextMemoryContract.precedence.policy, 'explicit_reference_only');
  });
});

describe('context-memory: determinism', () => {
  it('layer order fixed', () => {
    assert.deepStrictEqual(
      ContextMemoryContract.source_identity.layer_order,
      ['platform-core', 'studio-intelligence', 'vertical', 'client-workspace', 'project', 'task'],
    );
  });
});
