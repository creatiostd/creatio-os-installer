// FAST-5B — Focused synthetic mechanism tests
import { describe, it, expect } from 'vitest';
import { buildExecutionContext } from '../../src/product-operations/exec-context/exec-context-builder.js';
import { resolveEngine, preventSilentHtmlFallback } from '../../src/product-operations/exec-router/engine-resolver.js';
import { preventSilentHtmlFallback as anti } from '../../src/product-operations/exec-router/anti-fallback.js';

describe('FAST-5B', () => {
  // A — real adapter health (reference, not fake live)
  it('A: adapter reports truthfully (no fake live engine claim)', async () => {
    const dynamic = await import('../../adapters/opensquad/opensquad.js');
    const health = dynamic.health();
    expect(health.state).toBe('available');
    expect(health.detail).toContain('no live engine');
  });
  // B — execution context projection (no governance contamination)
  it('B: execution payload excludes FAST/status/promotion', () => {
    const out = buildExecutionContext({ work: { id: 'w1', executionBrief: { objective: 'X', audience: 'Y' } }, capability: 'creative', executor: 'claude-code-html' });
    expect(out.executionContext).toBeDefined();
    expect(out.executionContext.objective).toBe('X');
    expect(out.controlPlaneStripped).toBe(true);
    expect(out.executionContext.status).toBeUndefined();
  });
  // C — engine selection: non-visual OK; visual blocked when only HTML
  it('C: engine resolver blocks unsuitable visual execution', () => {
    const r1 = resolveEngine({ deliverableCharacteristics: { visual: false } });
    expect(r1.blocked || false).toBe(false); // not blocked for nonvisual
    const r2 = resolveEngine({ deliverableCharacteristics: { visual: true }, visualJudgmentRequired: true });
    expect(r2.block || r2.selected).toContain('BLOCKED');
  });
  // D — anti-fallback prevents silent HTML
  it('D: anti-fallback prevents silent HTML selection', () => {
    const result = anti({ deliverableType: 'high-end-editorial-visual', visualJudgmentRequired: true, availableExecutors: ['CLAUDE_CODE', 'HTML_CSS'] });
    expect(result.allowed ? false : true).toBe(true);
    expect(result.block).toBe(true);
  });
  // E — creator/critic isolation
  it('E: critic context does not include creator defensive rationale', () => {
    const { buildCreatorContext, buildCriticContext } = await import('../../src/product-operations/exec-context/creator-critic-isolation.js');
    const critic = buildCriticContext({ result: 'X' }, { approved: true }, 'A');
    expect(critic.role).toBe('CRITIC');
    expect(critic.doesNotReceive).toContain('creatorRationale');
  });
  // G — FAST-5B regression: FAST-1/3 preserved
  it('G: FAST-1/3 gates preserved (imported from fast3-gate)', async () => {
    const f3 = await import('../../src/product-operations/fast3-gate.js');
    expect(f3.denyAgentQualitySelfApproval({ agentId: 'x', claim: 'final' }).allowed).toBe(false);
  });
});
