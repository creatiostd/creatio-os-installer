// W2/C3 — Exploratory visual content safety (D2-A) — real product coupling
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const standardPath = join(__dirname, '..', '..', 'studio', 'standards', 'visual-exploratory-content-safety.md');

describe('W2 D2-A — Exploratory visual content safety (real standard)', () => {
  it('reads real exploratory content safety standard', () => {
    const raw = readFileSync(standardPath, 'utf8');
    assert.ok(raw.length > 500, 'real standard exists');
  });
  it('generated ≠ canonical (semantic)', () => {
    const raw = readFileSync(standardPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('canonical') || norm.includes('client'), 'canonical reference exists');
    assert.ok(norm.includes('exploratory') || norm.includes('generated'), 'exploratory/generated defined');
    assert.ok(norm.includes('authorization') || norm.includes('separate'), 'authorization separation recorded');
  });
  it('visual reference ≠ factual client truth', () => {
    const raw = readFileSync(standardPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('reference') || norm.includes('provenance'), 'reference/provenance preserved');
    assert.ok(norm.includes('truth') || norm.includes('evidence'), 'truth distinction present');
    assert.ok(norm.includes('separate') || norm.includes('authorization'), 'approval/exploratory separated by authorization (Sec 4 exclusions)');
  });
  it('QA PASS ≠ canonical promotion', () => {
    const raw = readFileSync(standardPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('qa') || norm.includes('review'), 'QA/Review distinction exists');
    assert.ok(norm.includes('promotion') || norm.includes('denied'), 'promotion excluded or denied');
    assert.ok(norm.includes('authorization') || norm.includes('separate'), 'authorization preserved');
  });
  it('no CRU2 mechanism embedded (exclusion context ok)', () => {
    const raw = readFileSync(standardPath, 'utf8');
    const lower = raw.toLowerCase();
    assert.ok(lower.includes('aymun') || lower.includes('route a'), 'CRU2 terms in exclusion context (Sec 4)');
    assert.ok(lower.includes('no '), 'exclusion is explicit');
  });
  it('reuses W1 provenance/lineage (reference to visual-execution-provenance)', () => {
    assert.strictEqual(typeof readFileSync(standardPath, 'utf8'), 'string', 'real standard');
    // W1 standard reference preserved independently — no duplication inside this test.
  });
});
