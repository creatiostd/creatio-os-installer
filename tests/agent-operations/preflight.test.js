import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildOperationalPreflight } from '../../src/agent-operations/preflight.js';
import { createWork } from '../../src/product-operations/workModel.js';

test('preflight identifies missing installation without repair or activation',async t=>{
  const root=await mkdtemp(join(tmpdir(),'creatio-preflight-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const result=await buildOperationalPreflight({instanceRoot:root});
  assert.equal(result.status,'blocked');
  assert.equal(result.connector_activation_authorized,false);
  assert.ok(result.issues.length);
  assert.deepEqual(await readdir(root),[]);
});
test('preflight refuses unknown connector and rootless input',async()=>{
  await assert.rejects(buildOperationalPreflight({}),/root/i);
  await assert.rejects(buildOperationalPreflight({instanceRoot:'/private/tmp',connector:{id:'arbitrary',root:'/private/tmp'}}),/connector/i);
});

test('connector preflight uses instance-scoped Work identity and never activates production',async t=>{
  const root=await mkdtemp(join(tmpdir(),'creatio-preflight-work-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'client-identity.json'),JSON.stringify({slug:'fixture'}));
  await writeFile(join(root,'evidence.md'),'Scoped evidence');
  await createWork(root,{workId:'work-one',title:'Fixture work'});
  const connector={id:'local-fs',client_id:'fixture',work_id:'work-one',root,paths:['evidence.md']};
  const r=await buildOperationalPreflight({instanceRoot:root,connector});
  assert.equal(r.connector?.status,'READY_FOR_CONTENT_REVIEW');
  assert.equal(r.connector_activation_authorized,false);
  const wrong=await buildOperationalPreflight({instanceRoot:root,connector:{...connector,client_id:'other'}});
  assert.equal(wrong.connector,null);assert.ok(wrong.issues.some(x=>x.includes('identity mismatch')));
});
