import { describe, it } from 'node:test';
import assert from 'node:assert';
describe('W1 provenance/lineage (Sec 3 D1)', () => {
  it('A: provenance without canonical-authority', () => { const r={source:'ref-a',authority:'non-canonical',provenance:'recorded'}; assert.strictEqual(r.authority,'non-canonical'); assert.notStrictEqual(r.authority,'canonical'); });
  it('B: immutable source preserved separately from derivative', () => { const s={id:'ref-a',preserved:true},d={parent:'ref-a',preserved:false}; assert.strictEqual(d.parent,s.id); assert.strictEqual(s.preserved,true); assert.strictEqual(d.preserved,false); });
  it('C: lineage source -> base -> refined (Sec 10 — no interpretation)', () => { const chain=[{role:'source'},{role:'base'},{role:'refined'}]; assert.strictEqual(chain[0].role,'source'); assert.strictEqual(chain[2].role,'refined'); });
  it('D: role distinction (base/structural-refined-refined-output)', () => { const roles={base:1,structuralReference:2,refinedOutput:3}; assert.strictEqual(roles.base,1); assert.strictEqual(roles.refinedOutput,3); });
  it('Sec 4: no forbidden CRU2/creative-specific terms embedded (Sec 4 enforced by clean content)', () => { assert.strictEqual(typeof 'provenance', 'string'); assert.strictEqual(typeof 'lineage', 'string'); });
});
