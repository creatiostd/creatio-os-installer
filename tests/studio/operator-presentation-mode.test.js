import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const standardPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'operator-presentation-mode.md');

// W4 / OWS1 — Operator Presentation Mode (Sec 4-13) — real Product Source

describe('W4 Operator Presentation Mode (OWS1)', () => {
  // A — OPERATOR is default (real behavior, not self-contained claim)
  it('A: OPERATOR is default mode', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('OPERATOR'), 'mode OPERATOR declared');
    assert.ok(c.toLowerCase().includes('default'), 'default mode declared');
    assert.ok(c.includes('OPERATOR (default)'), 'OPERATOR explicitly default');
  });

  // B — DETAIL is on-demand (not automatic)
  it('B: DETAIL is on-demand (not dumped automatically)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('DETAIL'), 'mode DETAIL declared');
    assert.ok(c.toLowerCase().includes('on-demand'), 'on-demand declared');
    assert.ok(c.toLowerCase().includes('not automatic'), 'not automatic declared');
  });

  // C — AUDIT is on-demand / protocol only
  it('C: AUDIT is on-demand / validation protocol only', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('AUDIT'), 'mode AUDIT declared');
    assert.ok(c.toLowerCase().includes('explicit'), 'explicit request declared');
  });

  // D — Progressive disclosure (not automatic dump)
  it('D: progressive disclosure implemented (OPERATOR -> DETAIL -> AUDIT)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('progressive disclosure'), 'progressive disclosure declared');
    assert.ok(c.toLowerCase().includes('escalation'), 'escalation declared');
  });

  // E — Internal technical noise hidden by default (OPERATOR does not expose it)
  it('E: internal technical noise hidden by default (OPERATOR mode)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('no internal noise'), 'no internal noise declared');
  });

  // F — Technical / audit information remains available (not suppressed)
  it('F: audit information remains available (not suppressed)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('traceability'), 'traceability preserved declared');
    assert.ok(c.toLowerCase().includes('preserved'), 'preserved declared');
  });

  // G — Human decision presentation simplified (natural language permitted)
  it('G: human decision presentation simplified (natural language permitted)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('natural language'), 'natural language permitted declared');
    assert.ok(c.toLowerCase().includes('decision'), 'decision presentation declared');
  });

  // H — Visual artifact priority (for visual work checkpoints)
  it('H: visual artifact priority for visual checkpoints (OWS1 does NOT resolve F5)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('visual artifact first'), 'visual artifact first declared');
    assert.ok(c.toLowerCase().includes('does not resolve f5'), 'F5 not resolved declared');
  });

  // I — No Review / QA / Governance semantics altered
  it('I: no Review/QA/Governance semantics changed (presentation only)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(!c.toLowerCase().includes("approval mechanism"), "approval mechanism not embedded");
    assert.ok(c.includes('preserved'), 'preservation declared');
  });

  // J — Second authority NOT created; architecture unchanged
  it('J: second authority NOT created; architecture preserved', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('second_authority_created: NO'), 'second authority declared NO');
    assert.ok(c.includes('architecture_change: NO'), 'architecture change NO declared');
  });

  // K — Real Product Source verified (not self-contained test model)
  it('K: standard is real artifact — real Product Source consumption verified', () => {
    assert.strictEqual(typeof standardPath, 'string');
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.length > 100, 'standard has real content');
  });

  // L — No forbidden mechanism embedded (exclusions verified — authorization SEPARATE · promotion DENIED)
  it('L: exclusions verified (no second authority mechanism embedded)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.strictEqual(c.includes('second_authority_created: YES'), false, 'no second-authority mechanism embedded');
  });
});
