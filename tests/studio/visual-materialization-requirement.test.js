import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const standardPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'visual-materialization-requirement.md');

// W4 / OWS2 — Visual Materialization Requirement (Sec 3-15) — real Product Source

describe('W4 Visual Materialization Requirement (OWS2)', () => {
  // A — technical artifact != real visual execution (semantic distinction)
  it('A: technical/status artifact distinct from real visual execution', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('technical/status'), 'technical/status mentioned');
    assert.ok(c.toLowerCase().includes('real visual execution'), 'real visual execution mentioned');
    assert.ok(c.toLowerCase().includes('not merely document'), 'not merely document declared');
  });

  // B — file extension alone does not determine semantic artifact type
  it('B: file extension alone does not determine artifact type', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('file extension'), 'file extension mentioned');
    assert.ok(c.toLowerCase().includes('never determines'), 'never determines declared');
  });

  // C — visual Work requires real inspectable visual artifact
  it('C: visual Work requires real inspectable artifact before inspection', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('visual judgment is required'), 'visual judgment condition declared');
    assert.ok(c.toLowerCase().includes('real visual artifact'), 'real visual artifact required declared');
  });

  // D — Human Visual Inspection cannot complete without real visual artifact when visual
  it('D: Human Visual Inspection blocked without real artifact (visual judgment required)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('cannot be completed'), 'inspection blocked declared');
    assert.ok(c.toLowerCase().includes('inspection'), 'inspection reused declared');
  });

  // E — Creative Review cannot rely only on technical/status artifacts
  it('E: Creative Review requires inspectable output when visual', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('creative review'), 'Creative Review preserved');
    assert.ok(c.toLowerCase().includes('inspectable output'), 'inspectable output required');
  });

  // F — non-visual Work unaffected
  it('F: non-visual Work is unaffected by visual materialization requirement', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('non-visual'), 'non-visual mentioned');
    assert.ok(c.toLowerCase().includes('does not apply'), 'does not apply declared');
  });

  // G — W1 provenance/lineage reused (not duplicated)
  it('G: W1 provenance/lineage reused (not duplicated)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('W1'), 'W1 referenced');
    assert.ok(c.toLowerCase().includes('reused'), 'reused declared');
    assert.ok(c.toLowerCase().includes('not duplicated'), 'not duplicated declared');
  });

  // H — W2 handoff/safety reused
  it('H: W2 handoff/safety responsibilities reused', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('W2'), 'W2 referenced');
    assert.ok(c.toLowerCase().includes('external visual execution'), 'external execution mentioned');
  });

  // I — W3 inspection reused, not redefined
  it('I: W3 Human Visual Inspection reused (not redefined)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('W3'), 'W3 referenced');
    assert.ok(c.toLowerCase().includes('inspection remains distinct'), 'inspection preserved');
  });

  // J — vendor/tool agnostic (no provider encoding)
  it('J: visual execution remains vendor/tool agnostic', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('vendor-agnostic'), 'vendor-agnostic declared');
    assert.ok(c.toLowerCase().includes('tool-agnostic'), 'tool-agnostic declared');
  });

  // K — no new approval / lifecycle / canonical authority
  it('K: no new approval / canonical / lifecycle authority created', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('no new approval'), 'no new approval declared');
    assert.ok(c.toLowerCase().includes('second authority'), 'second authority addressed');
  });

  // L — Widelab / case-specific semantics absent
  it('L: Widelab / case-specific semantics absent (case-agnostic)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(!/Widelab|OUG-E1|png.*copy|layout/i.test(c), 'no case-specific encoding');
    assert.ok(c.toLowerCase().includes('case-agnostic'), 'case-agnostic declared');
  });
});
