import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const standardPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'human-visual-inspection.md');
const checkpointPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'human-checkpoint-always.md');
const provenancePath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'visual-execution-provenance.md');

// W3 / D3 — Human Visual Inspection (reduced scope) — tests must exercise REAL Product Source

describe('W3 Human Visual Inspection (Sec 4-26 D3 reduced)', () => {
  // A — Standard exists and defines inspection (not self-contained model)
  it('A: standard defines human visual inspection', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('Human Visual Inspection'), 'standard defines Human Visual Inspection');
    assert.ok(c.includes('inspection'), 'inspection concept present');
    assert.ok(c.toLowerCase().includes('target') || c.toLowerCase().includes('visual material'), 'inspection target or visual material defined');
    assert.ok(c.toLowerCase().includes('inspection result'), 'inspection result bounded');
  });

  // B — Reuses W1 provenance/lineage (not duplicating D1)
  it('B: W1 provenance/lineage reused (not duplicated)', () => {
    const std = readFileSync(standardPath, 'utf8');
    assert.ok(std.includes('Provenance') || std.includes('provenance'), 'provenance referenced');
    assert.ok(std.includes('lineage') || std.toLowerCase().includes('lineage'), 'lineage referenced');
    const w1 = readFileSync(provenancePath, 'utf8');
    assert.ok(w1.includes('Visual Role Distinction'), 'W1 provenance standard intact');
  });

  // C — Inspection is human-authority dependent (not automatic)
  it('C: human judgment preserved — not automatic', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('human'), 'human authority preserved');
    assert.ok(!c.includes('automatic approval'), 'no automatic approval');
  });

  // D — Inspection is bounded; does NOT become approval or canonical promotion
  it('D: inspection ≠ approval / canonical promotion', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('promotion DENIED'), 'promotion denied embedded');
    assert.strictEqual(c.includes('canonical promotion'), false, 'canonical promotion not embedded in standard body');
  });

  // E — Distinct from Creative Review (Sec 5 exclusion mechanism)
  it('E: inspection ≠ Creative Review', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('review'), 'distinction from Review mentioned');
  });

  // F — Distinct from Creative QA (Sec 6 exclusion mechanism)
  it('F: inspection ≠ Creative QA', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('qa'), 'distinction from QA mentioned');
  });

  // G — Inspection does NOT redefine Review outcomes (ACCEPT/REVISE/REJECT)
  it('G: does not redefine Review outcomes', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.strictEqual(c.includes('ACCEPT'), false, 'no new approval contract');
    assert.strictEqual(c.includes('REVISE'), false, 'no new review contract');
    assert.strictEqual(c.includes('REJECT'), false, 'no new review contract');
  });

  // H — Inspection does NOT redefine QA outcomes (PASS/WARNING/FAIL/NOT_APPLICABLE)
  it('H: does not redefine QA outcomes', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.strictEqual(c.includes('PASS'), false, 'no new QA PASS');
    assert.strictEqual(c.includes('FAIL'), false, 'no new QA FAIL');
  });

  // I — Reuses existing durable record (not new authority)
  it('I: durable record reused (not new authority)', () => {
    const cp = readFileSync(checkpointPath, 'utf8');
    assert.ok(cp.includes('Human Visual Inspection'), 'checkpoint references inspection');
    assert.strictEqual(cp.includes('new approval'), false, 'no new approval authority');
  });

  // J — Real Product Source standard is valid (not self-contained test model)
  it('J: standard is real artifact (scope declared)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.includes('scope'), 'scope declared');
    assert.ok(c.includes('binding'), 'binding declared');
  });

  // K — W2 responsibilities referenced; W2 not broken
  it('K: W2 product responsibilities intact (no modification)', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.strictEqual(c.includes('visual exploratory'), false, 'does not redefine W2 scope');
    assert.ok(c.toLowerCase().includes('review'), 'distinction from Review present'); assert.strictEqual(c.toLowerCase().includes('review replaces inspection'), false, 'no review replacement claim');
  });

  // SEC 4 exclusions: exclusions verified (not implemented) — semântica: texto declara separação
  it('Sec 4 exclusions: exclusions verified — no mechanism implemented', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('exclusions verified') || c.toLowerCase().includes('no cru2'), 'standard verifies CRU2 exclusion (Sec 4)');
    assert.strictEqual(c.toLowerCase().includes('cru2 mechanism implemented'), false, 'no CRU2 mechanism implemented');
    assert.strictEqual(c.toLowerCase().includes('route a mechanism'), false, 'Route A mechanism not implemented');
  });

  // SEC 9 exclusions: inspection separated from reporting/semantic framework (Sec 9 verified)
  it('Sec 9 exclusions: reporting/semantic-drift framework excluded — not implemented', () => {
    const c = readFileSync(standardPath, 'utf8');
    assert.ok(c.toLowerCase().includes('inspection') && (c.toLowerCase().includes('inspection ≠') || c.toLowerCase().includes('not a reporting')), 'standard separates inspection from framework (Sec 9)');
    assert.strictEqual(c.toLowerCase().includes('reporting framework implemented'), false, 'reporting framework not implemented');
  });
});
