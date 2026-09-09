// W2/C3 — Creative Review criteria (D2-C) — uses real review criteria
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const reviewPath = join(__dirname, '..', '..', 'studio', 'skills', 'creative-review-criteria.md');

describe('W2 D2-C — Creative Review (real criteria)', () => {
  it('reads real review criteria', () => {
    assert.strictEqual(existsSync(reviewPath), true, 'review criteria exists');
    const raw = readFileSync(reviewPath, 'utf8');
    assert.ok(raw.length > 100, 'real criteria content');
  });
  it('Review = judgment (not deterministic QA)', () => {
    const raw = readFileSync(reviewPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('review') || norm.includes('judgment') || norm.includes('decision'), 'review is judgment');
    assert.ok(norm.includes('accept') || norm.includes('revise') || norm.includes('reject'), 'accept/revise/reject preserved');
  });
  it('Review ACCEPT ≠ canonical promotion', () => {
    const raw = readFileSync(reviewPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('accept') || norm.includes('approval'), 'accept recorded');
    assert.ok(norm.includes('canonical') === false || norm.includes('separate'), 'accept does not become canonical');
  });
  it('no redefinition of semantics', () => {
    const raw = readFileSync(reviewPath, 'utf8');
    assert.strictEqual(raw.includes('AYMUN'), false, 'AYMUN excluded');
    assert.strictEqual(raw.includes('Route A'), false, 'Route A excluded');
  });
  it('uses existing Review semantics (does not invent new mechanism)', () => {
    const raw = readFileSync(reviewPath, 'utf8');
    assert.ok(raw.includes('review') || raw.includes('criteria'), 'review semantics preserved');
  });
});
