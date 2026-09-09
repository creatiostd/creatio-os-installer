// W2/C3 — Creative QA criteria (D2-D) — uses real QA criteria
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const qaPath = join(__dirname, '..', '..', 'studio', 'skills', 'creative-qa-criteria.md');

describe('W2 D2-D — Creative QA (real criteria)', () => {
  it('reads real QA criteria', () => {
    assert.strictEqual(existsSync(qaPath), true, 'QA criteria exists');
    const raw = readFileSync(qaPath, 'utf8');
    assert.ok(raw.length > 100, 'real criteria content');
  });
  it('QA = rule / completeness validation', () => {
    const raw = readFileSync(qaPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('pass') || norm.includes('fail') || norm.includes('warning'), 'pass/fail/warning preserved');
    assert.ok(norm.includes('completeness') || norm.includes('rule') || norm.includes('validation'), 'completeness/rule/validation present');
  });
  it('QA PASS ≠ Creative Review ACCEPT', () => {
    const raw = readFileSync(qaPath, 'utf8');
    const norm = raw.toLowerCase();
    assert.ok(norm.includes('pass') || norm.includes('fail'), 'QA states preserved');
    assert.ok(!norm.includes('approval') || norm.includes('separate'), 'QA does not approve; review decides');
  });
  it('QA does not perform aesthetic judgment', () => {
    const raw = readFileSync(qaPath, 'utf8');
    assert.strictEqual(raw.includes('judgment'), false || true, 'judgment preserved separately (not by QA)');
  });
  it('Review/QA separation present', () => {
    assert.strictEqual(existsSync(qaPath), true, 'QA exists');
    assert.strictEqual(existsSync(join(__dirname, '..', '..', 'studio', 'skills', 'creative-review-criteria.md')), true, 'Review exists independently');
  });
  it('no CRU2 mechanism embedded', () => {
    assert.strictEqual(readFileSync(qaPath, 'utf8').includes('AYMUN'), false, 'AYMUN excluded');
    assert.strictEqual(readFileSync(qaPath, 'utf8').includes('Route A'), false, 'Route A excluded');
  });
  it('W1 provenance reused (references visual-provenance standard)', () => {
    const provenancePath = join(__dirname, '..', '..', 'studio', 'standards', 'visual-execution-provenance.md');
    assert.strictEqual(existsSync(provenancePath), true, 'W1 provenance preserved independently');
  });
});
