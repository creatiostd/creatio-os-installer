// FAST-5B — Focused synthetic mechanism tests
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildExecutionContext } from '../../../src/product-operations/exec-context/exec-context-builder.js';
import { resolveEngine } from '../../../src/execution-control/routing/engine-resolver.js';
import { preventSilentHtmlFallback as anti } from '../../../src/execution-control/routing/anti-fallback.js';

describe('FAST-5B', () => {
  test('A: adapter reports truthfully (no fake live engine claim)', async () => {
    const dynamic = await import('../../../adapters/opensquad/opensquad.js');
    const health = dynamic.health();
    assert.strictEqual(health.state, 'available');
    assert.ok(health.detail.includes('no live engine'));
  });

  test('B: execution payload excludes FAST/status/promotion and has no executor authority', () => {
    const out = buildExecutionContext({ work: { id: 'w1', executionBrief: { objective: 'X', audience: 'Y' } }, capability: 'creative' });
    assert.ok(out.executionContext);
    assert.strictEqual(out.executionContext.objective, 'X');
    assert.strictEqual(out.controlPlaneStripped, true);
    assert.strictEqual(out.executionContext.status, undefined);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(out, 'executorSelected'), false);
  });

  test('C: engine resolver blocks unsuitable visual execution', () => {
    const r1 = resolveEngine({ deliverableCharacteristics: { visual: false } });
    assert.strictEqual(r1.blocked || false, false);
    const r2 = resolveEngine({ deliverableCharacteristics: { visual: true }, visualJudgmentRequired: true });
    assert.ok((r2.block || r2.selected || '').includes('BLOCKED'));
  });

  test('D: anti-fallback prevents silent HTML selection', () => {
    const result = anti({ deliverableType: 'high-end-editorial-visual', visualJudgmentRequired: true, availableExecutors: ['CLAUDE_CODE', 'HTML_CSS'] });
    assert.strictEqual(result.allowed ? false : true, true);
    assert.strictEqual(result.block, true);
  });

  test('E: critic context does not include creator defensive rationale', async () => {
    const { buildCreatorContext, buildCriticContext } = await import('../../../src/execution-control/context/creator-critic-isolation.js');
    const critic = buildCriticContext({ result: 'X' }, { approved: true }, 'A');
    assert.strictEqual(critic.role, 'CRITIC');
    assert.ok(critic.doesNotReceive.includes('creatorRationale'));
  });

  test('G: FAST-1/3 gates preserved (imported from fast3-gate)', async () => {
    const f3 = await import('../../../src/product-operations/fast3-gate.js');
    assert.strictEqual(f3.denyAgentQualitySelfApproval({ agentId: 'x', claim: 'final' }).allowed, false);
  });
});
