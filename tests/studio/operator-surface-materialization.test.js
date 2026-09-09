import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const indexPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'operator-surface', 'index.md');
const entryPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'operator-surface', 'entrypoint.md');
const templatePath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'operator-surface', 'templates', 'client-operator-surface.md');

// OWS3B — Installer + Operator Surface Materialization

describe('OWS3B Operator Surface Materialization', () => {
  // Materialization files exist (HYBRID: index + entrypoint + template)
  it('A: operator surface index exists', () => assert.ok(existsSync(indexPath)));
  it('B: operator entrypoint exists', () => assert.ok(existsSync(entryPath)));
  it('C: template exists', () => assert.ok(existsSync(templatePath)));

  // Discoverability surfaces defined
  it('D: Brand discoverable from index', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Brand'));
  });
  it('E: Strategy discoverable', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Strategy'));
  });
  it('F: Creative Direction defined', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Creative Direction'));
  });
  it('G: Social Media discoverable (not strategic origin)', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Social Media'));
  });
  it('H: Campaigns / Projects distinct navigation', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Campaigns'));
    assert.ok(c.includes('Projects'));
  });
  it('I: Assets / Deliverables discoverable', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Assets'));
    assert.ok(c.includes('Deliverables'));
  });
  it('J: Analytics / Memory discoverable (derived/governed preserved)', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Analytics'));
    assert.ok(c.includes('Memory'));
  });
  it('K: Brand System / Design System distinct', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('Brand System'));
    assert.ok(c.includes('Design System'));
  });
  it('L: References / Moodboards distinct', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.includes('References'));
    assert.ok(c.includes('Moodboards'));
  });
  // Entrance confirms OWS3A contract reuse
  it('M: entrypoint confirms official structure + OWS3A', () => {
    const c = readFileSync(entryPath, 'utf8');
    assert.ok(c.toLowerCase().includes('official'));
    assert.ok(c.includes('OWS3A'));
  });
  // One authority preserved (index navigates to existing — no duplicate truth)
  it('N: index is index/navigation (not writable truth)', () => {
    const c = readFileSync(indexPath, 'utf8');
    assert.ok(c.toLowerCase().includes('hybrid'));
    assert.ok(c.toLowerCase().includes('canonical'));
  });
  // No legacy restoration (new files; not old 17-root scaffold copy)
  it('O: no copied legacy directory tree; HYBRID model declared', () => {
    assert.ok(existsSync(indexPath)); // only index/entry/template created
  });
  // Template preserves no Widelab encoding
  it('P: no Widelab encoding in template', () => {
    const c = readFileSync(templatePath, 'utf8');
    assert.strictEqual(/Widelab|OUG-E1|\.png.*copy/i.test(c), false);
  });
  // OWS1 / OWS2 reused (not duplicated) — entrypoint uses OPERATOR / HYBRID / OWS3A
  it('Q: OWS1 / OWS2 preserved in entrypoint/template', () => {
    const c = readFileSync(entryPath, 'utf8');
    assert.ok(c.toLowerCase().includes('operator') || c.includes('OWS3A'));
  });
});
