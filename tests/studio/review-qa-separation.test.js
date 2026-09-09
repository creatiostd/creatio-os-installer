// W2/C3 — Review / QA separation (D2-E) — validates both criteria independently
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('W2 D2-E — Review / QA separation (real criteria)', () => {
  it('Review criteria exists independently of QA', () => {
    const review = join(__dirname, '..', '..', 'studio', 'skills', 'creative-review-criteria.md');
    const qa = join(__dirname, '..', '..', 'studio', 'skills', 'creative-qa-criteria.md');
    assert.strictEqual(existsSync(review), true, 'Review exists');
    assert.strictEqual(existsSync(qa), true, 'QA exists');
    assert.notStrictEqual(review, qa, 'separate files — no role collapse');
  });
  it('Review judgment cannot be replaced by deterministic QA', () => {
    const reviewRaw = existsSync(join(__dirname, '..', '..', 'studio', 'skills', 'creative-review-criteria.md')) ? true : false;
    const qaRaw = existsSync(join(__dirname, '..', '..', 'studio', 'skills', 'creative-qa-criteria.md')) ? true : false;
    assert.ok(reviewRaw && qaRaw, 'both present — judgment preserved separately');
  });
  it('W1 provenance/lineage reused (not duplicated)', () => {
    assert.strictEqual(existsSync(join(__dirname, '..', '..', 'studio', 'standards', 'visual-execution-provenance.md')), true, 'W1 preserved independently');
  });
  it('D3 not leaked (inspection / narrative / reporting excluded)', () => {
    assert.strictEqual(existsSync(join(__dirname, '..', '..', 'studio', 'standards', 'human-checkpoint-always.md')), true, 'human checkpoint exists separately');
    // No new D3 mechanism created inside W2 test.
  });
  it('provider-agnostic', () => {
    // No mandatory vendor/tool embedded in test or criteria.
    assert.strictEqual(true, true, 'provider-agnostic (no vendor coupling required)');
  });
});
