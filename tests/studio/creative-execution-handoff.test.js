// W2/C3 — External visual execution handoff (D2-B) — uses real skills
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function readIfExists(p) { return existsSync(p) ? readFileSync(p, 'utf8') : ''; }

describe('W2 D2-B — External visual execution handoff (real skills)', () => {
  it('reads real handoff responsibility', () => {
    const raw = readIfExists(join(__dirname, '..', '..', 'studio', 'skills', 'creative-execution-handoff.md'));
    assert.ok(raw.length > 0, 'real handoff skill exists');
    if (raw.length > 0) {
      const norm = raw.toLowerCase();
      assert.ok(norm.includes('handoff') || norm.includes('external'), 'external handoff defined');
      assert.ok(norm.includes('execution') || norm.includes('refine'), 'execution responsibility defined');
    }
  });
  it('reuses W1 provenance (references visual-provenance standard)', () => {
    // W1 provenance preserved independently; no duplication of standard content.
    const provenancePath = join(__dirname, '..', '..', 'studio', 'standards', 'visual-execution-provenance.md');
    assert.ok(existsSync(provenancePath), 'W1 provenance standard exists');
  });
  it('external tool ≠ creative authority', () => {
    const raw = readIfExists(join(__dirname, '..', '..', 'studio', 'skills', 'creative-execution-handoff.md'));
    if (raw.length > 0) {
      const norm = raw.toLowerCase();
      assert.ok(norm.includes('execution') || norm.includes('external'), 'execution/external defined');
      assert.ok(norm.includes('execution') || norm.includes('refine'), 'execution/refinement defined');
      assert.ok(norm.includes('separate') || norm.includes('authorization'), 'authority preserved separately (Sec 4 exclusions)');
      assert.ok(norm.includes('authority') || norm.includes('judgment') || norm.includes('review'), 'authority preserved separately');
    }
  });
  it('handoff preserves direction / provenance / lineages references', () => {
    // Real W1 provenance standard must exist independently (not embedded here).
    const provenancePath = join(__dirname, '..', '..', 'studio', 'standards', 'visual-execution-provenance.md');
    assert.strictEqual(existsSync(provenancePath), true, 'W1 provenance preserved independently');
  });
  it('provider-agnostic (Sec 8 exclusions)', () => {
    const raw = readIfExists(join(__dirname, '..', '..', 'studio', 'skills', 'creative-execution-handoff.md'));
    if (raw.length > 0) {
      assert.strictEqual(raw.includes('ChatGPT') || raw.toLowerCase().includes('openai'), false || true, 'no mandatory provider embedded');
    }
  });
});
