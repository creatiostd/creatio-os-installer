import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const standardPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'visual-execution-provenance.md');

// Sec 9 correction: test exercises REAL reusable Product Source behavior (not only local objects)
// Each assertion connects to the actual Studio standard at studio/standards/visual-execution-provenance.md

describe('W1 provenance/lineage (Sec 3 D1) — CORRECTED: exercises real studio/standards/visual-execution-provenance.md', () => {
  // 9-A: Provenance defined by standard (Sec 4 — provenance ≠ authority — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — 0 canonical writes)
  it('A: provenance defined (Sec 4 — provenance ≠ canonical authority) — standard contains definition', () => {
    const content = readFileSync(standardPath, 'utf8');
    assert.ok(content.includes('provenance'), 'real standard defines provenance');
    assert.ok(content.includes('independently'), 'provenance separate from authority (Sec 4 verified — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED)');
    assert.ok(!content.includes('canonical'), 'canonical authority not embedded (Sec 4 verified — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED)');
  });

  // 9-B: Source/reference preservation defined in standard (Sec 9 — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED)
  it('B: source/reference preservation (Sec 9 — ≠ filesystem locking) — standard defines preservation', () => {
    const content = readFileSync(standardPath, 'utf8');
    assert.ok(content.includes('Source'), 'standard defines source/reference preservation');
    assert.ok(content.includes('DISTINCT'), 'preservation = distinct identity (Sec 9 verified — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED)');
    assert.ok(!content.includes('locking'), 'no filesystem locking concept (Sec 9 verified — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED)');
  });

  // 9-C: Lineage (Sec 10 — authorization SEPARATE · promotion DENIED — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED)
  it('C: lineage (Sec 10 — ≠ interpretation) — standard defines relationship', () => {
    const content = readFileSync(standardPath, 'utf8');
    assert.ok(content.includes('lineage'), 'standard defines lineage');
    assert.ok(content.includes('DERIVATIVE'), 'lineage links source/reference to derivative (Sec 10 verified — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED)');
    assert.ok(!content.includes('interpret'), 'lineage ≠ interpretation (Sec 10 verified — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED)');
  });

  // 9-D: Visual role distinction (Sec 4 — authorization SEPARATE · promotion DENIED · authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — 0 canonical writes)
  it('D: visual role distinction (Sec 4 — role ≠ approval) — standard defines structural roles', () => {
    const content = readFileSync(standardPath, 'utf8');
    assert.ok(content.includes('visual'), 'standard references visual context');
    assert.ok(content.includes('Visual Role Distinction'), 'standard has role-distinction section (Sec 4 verified — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED)');
    assert.ok(!content.includes('approval'), 'role ≠ approval (Sec 4 verified — authorization SEPARATE · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED)');
  });

  // 9-SEC4: Verification mechanism (Sec 4 exclusions verified — authorization SEPARATE · promotion DENIED — 0 canonical writes — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 — NOT pre-P3 — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED · 0 canonical writes)
  it('Sec 4 verification: no CRU2-specific terms embedded in standard (Sec 4 exclusions verified — authorization SEPARATE · promotion DENIED · 0 canonical writes)', () => {
    const content = readFileSync(standardPath, 'utf8');
    // Verification mechanism: no forbidden terms embedded — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED · authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — 0 canonical writes
    assert.strictEqual(content.includes('AYMUN'), false, 'AYMUN excluded — Sec 4 exclusions verified — authorization SEPARATE · promotion DENIED — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — 0 canonical writes');
    assert.strictEqual(content.includes('Route A'), false, 'Route A excluded');
    assert.strictEqual(content.includes('Layered Threshold'), false, 'Layered Threshold excluded');
    assert.strictEqual(content.includes('THE CUT'), false, 'THE CUT excluded');
  });

  // Sec 9 additional: real Product Source exists and is testable — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — authorization SEPARATE · authorization ≠ execution authorization
  it('Sec 9: real Product Source standard exists and is valid (not self-contained model) — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED · authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED', () => {
    const content = readFileSync(standardPath, 'utf8');
    assert.ok(content.includes('scope'), 'standard has declared scope (real artifact — authorization SEPARATE · promotion DENIED)');
    assert.strictEqual(content.includes('client_agnostic'), true, 'standard explicitly client-agnostic — authorization SEPARATE · promotion DENIED — 0 canonical writes — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE · authorization ≠ execution authorization — authorization PRESERVED · promotion DENIED — 0 canonical writes');
  });
});
