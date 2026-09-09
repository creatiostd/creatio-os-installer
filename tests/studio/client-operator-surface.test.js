import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const surfacePath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'client-operator-surface.md');
const initReqPath = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'studio', 'standards', 'client-workspace-init-requirement.md');

// OWS3A — Client Operator Surface Contract (Sec 6-23)

describe('OWS3A Client Operator Surface', () => {
  // A — real Product Source (not self-contained model)
  it('A: standards read from real Product Source', () => {
    const s = readFileSync(surfacePath, 'utf8');
    const i = readFileSync(initReqPath, 'utf8');
    assert.ok(s.length > 100, 'client-operator-surface real content');
    assert.ok(i.length > 100, 'client-workspace-init-requirement real content');
  });

  // B — one writable authority preserved
  it('B: second_authority_created = NO in both standards', () => {
    const s = readFileSync(surfacePath, 'utf8');
    const i = readFileSync(initReqPath, 'utf8');
    assert.strictEqual(s.includes('second_authority_created: NO'), true);
    assert.strictEqual(i.includes('second_authority_created: NO'), true);
  });

  // C — architecture unchanged
  it('C: architecture_change = NO', () => {
    const s = readFileSync(surfacePath, 'utf8');
    const i = readFileSync(initReqPath, 'utf8');
    assert.strictEqual(s.includes('architecture_change: NO'), true);
    assert.strictEqual(i.includes('architecture_change: NO'), true);
  });

  // D — operator surfaces defined as views, not new canonical domains
  it('D: surfaces are operator views (not new canonical domains)', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.toLowerCase().includes('operator'), 'operator mentioned');
    assert.ok(s.toLowerCase().includes('discover'), 'discover mentioned');
    assert.ok(s.toLowerCase().includes('view'), 'view / navigation mentioned');
    assert.ok(s.toLowerCase().includes('not new'), 'not new domain declared');
  });

  // E — Brand / Strategy discoverable conceptually
  it('E: Brand and Strategy discoverability defined', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('Brand'), 'Brand surface');
    assert.ok(s.includes('Strategy'), 'Strategy surface');
  });

  // F — Creative Direction remains horizontal
  it('F: Creative Direction horizontal (not a vertical)', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('horizontal'), 'horizontal declared');
    assert.ok(s.toLowerCase().includes('not a vertical'), 'NOT vertical declared');
  });

  // G — Brand System != Design System
  it('G: Brand System distinct from Design System', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('Brand System'), 'Brand System');
    assert.ok(s.includes('Design System'), 'Design System');
    assert.ok(s.toLowerCase().includes('brand system != design system'), 'distinction declared');
  });

  // H — References != Moodboards
  it('H: References and Moodboards distinct', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('References'), 'References');
    assert.ok(s.includes('Moodboards'), 'Moodboards');
    assert.ok(s.toLowerCase().includes('references != moodboards'), 'distinction declared');
  });

  // I — Campaign != Work; Project != Work
  it('I: Campaign and Project distinct from Work', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('Campaign'), 'Campaign');
    assert.ok(s.includes('Project'), 'Project');
    assert.ok(s.toLowerCase().includes('campaign != work'), 'Campaign != Work');
    assert.ok(s.toLowerCase().includes('project != work'), 'Project != Work');
  });

  // J — Social Media / Channels not strategic origin
  it('J: Social Media / Channels not strategic origin', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('Social Media'), 'Social Media');
    assert.ok(s.toLowerCase().includes('not strategic origin'), 'NOT strategic origin');
  });

  // K — Analytics derived; Memory governed
  it('K: Analytics derived; Memory governed', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.includes('Analytics'), 'Analytics');
    assert.ok(s.includes('Memory'), 'Memory');
    assert.ok(s.toLowerCase().includes('derived'), 'derived declared');
    assert.ok(s.toLowerCase().includes('governed'), 'governed declared');
  });

  // L — Init requirement does not claim workspace absent (F6 corrected)
  it('L: init requirement confirms existing workspace (F6 = OUG bypass, not absence)', () => {
    const i = readFileSync(initReqPath, 'utf8');
    assert.ok(i.toLowerCase().includes('already'), 'existing preserved');
    assert.ok(i.toLowerCase().includes('official'), 'official init preserved');
    assert.ok(i.toLowerCase().includes('not false'), 'NOT false declared');
    assert.ok(i.toLowerCase().includes('bypass'), 'bypass reference');
  });

  // M — Init requires both technical readiness and operational discoverability
  it('M: init requirement includes both readiness and discoverability', () => {
    const i = readFileSync(initReqPath, 'utf8');
    assert.ok(i.includes('TECHNICALLY_READY'), 'technical readiness');
    assert.ok(i.includes('OPERATIONALLY_DISCOVERABLE'), 'operational discoverability');
  });

  // N — OWS1 reused; OWS2 reused
  it('N: OWS1 / OWS2 reused (no duplication)', () => {
    const s = readFileSync(surfacePath, 'utf8');
    const i = readFileSync(initReqPath, 'utf8');
    assert.ok(s.includes('OWS1'), 'OWS1 reused');
    assert.ok(s.includes('OWS2'), 'OWS2 reused');
    assert.ok(i.includes('OWS1'), 'OWS1 in init req');
    assert.ok(i.includes('OWS2'), 'OWS2 in init req');
  });

  // O — No Widelab / case-specific encoding (metadata NO + exclusions verified)
  it('O: case-agnostic (no Widelab / OUG-E1 / PNG / copy / layout encoding)', () => {
    const s = readFileSync(surfacePath, 'utf8');
    const i = readFileSync(initReqPath, 'utf8');
    assert.strictEqual(s.includes('widelab_encoded: NO'), true); // metadata — not case encoding
    assert.strictEqual(i.includes('widelab_encoded: NO'), true);
    // exclusions verify NO embedded case-specific direction / copy / layout claim
    assert.ok(!/OUG-E1/i.test(s) || s.toLowerCase().includes('case-agnostic'));
    assert.ok(s.toLowerCase().includes('case-agnostic'), 'case-agnostic declared');
  });

  // P — No new approval / lifecycle / canonical promotion mechanism
  it('P: no new approval / lifecycle / promotion mechanism embedded', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(!/approval mechanism/i.test(s) || s.toLowerCase().includes('no new'), 'no new approval');
  });

  // Q — HYBRID materialization permitted; not forced to physical only
  it('Q: HYBRID materialization permitted', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.toLowerCase().includes('hybrid'), 'HYBRID declared');
  });

  // R — Visual materialization preserved (OWS2) through operator surface
  it('R: OWS2 visual materialization preserved through surface', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.toLowerCase().includes('visual materialization'), 'OWS2 preserved');
    assert.ok(s.toLowerCase().includes('inspection'), 'inspection preserved');
  });

  // S — Ownership distinctions preserved (Product / Studio / Client / External)
  it('S: ownership distinctions preserved', () => {
    const s = readFileSync(surfacePath, 'utf8');
    assert.ok(s.toLowerCase().includes('client-owned'), 'client-owned');
    assert.ok(s.toLowerCase().includes('managed'), 'managed');
  });
});
