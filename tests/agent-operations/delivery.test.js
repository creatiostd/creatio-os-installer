import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,symlink,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyDelivery } from '../../src/agent-operations/delivery.js';
const request=extra=>({client_id:'client-a',work_id:'work-a',required_paths:['report.md'],artifacts:[{path:'report.md'}],checks:[{id:'acceptance',status:'pending'}],...extra});
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'creatio-delivery-'));t.after(()=>rm(root,{recursive:true,force:true}));await writeFile(join(root,'report.md'),'# Evidence report\n');return root;}
test('delivery hashes real artifacts but retains pending acceptance',async t=>{
  const root=await fixture(t);const r=await verifyDelivery({root,request:request()});
  assert.equal(r.status,'needs-review');assert.match(r.artifacts[0].fingerprint,/^sha256:[a-f0-9]{64}$/);
  assert.equal(r.publication_authorized,false);
});
test('delivery fails missing files, required omissions and digest drift',async t=>{
  const root=await fixture(t);
  for(const change of [{artifacts:[{path:'missing.md'}]},{required_paths:['other.md']},{artifacts:[{path:'report.md',fingerprint:'sha256:'+'0'.repeat(64)}]}]){
    assert.equal((await verifyDelivery({root,request:request(change)})).status,'failed');
  }
});
test('delivery refuses traversal and symlink escapes',async t=>{
  const root=await fixture(t);const outside=await fixture(t);
  await symlink(join(outside,'report.md'),join(root,'link.md'));
  for(const path of ['../report.md','link.md']){
    await assert.rejects(verifyDelivery({root,request:request({artifacts:[{path}]})}),/escape/);
  }
});
test('passed checks need contained evidence and JSON must parse',async t=>{
  const root=await fixture(t);
  const checks=[{id:'acceptance',status:'passed',evidence_path:'missing.md'}];
  assert.equal((await verifyDelivery({root,request:request({checks})})).status,'failed');
  await writeFile(join(root,'bad.json'),'{');
  assert.equal((await verifyDelivery({root,request:request({artifacts:[{path:'bad.json'}]})})).status,'failed');
});
test('mechanically verified delivery remains draft with human decision pending',async t=>{
  const root=await fixture(t);await writeFile(join(root,'review.md'),'Reviewed report against scope.');
  const r=await verifyDelivery({root,request:request({checks:[{id:'acceptance',status:'passed',evidence_path:'review.md'}]})});
  assert.equal(r.status,'verified-for-review');assert.equal(r.human_decision,'pending');
});
