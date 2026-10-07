import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,mkdir,writeFile,symlink,rm,readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWork } from '../../src/product-operations/workModel.js';
import { prepareWorkPlan } from '../../src/agent-operations/planner.js';
import { buildOperationalPreflight } from '../../src/agent-operations/preflight.js';

async function fixture(t){const root=await mkdtemp(join(tmpdir(),'creatio-scoped-work-'));t.after(()=>rm(root,{recursive:true,force:true}));await writeFile(join(root,'client-identity.json'),JSON.stringify({slug:'fixture'}));await writeFile(join(root,'evidence.md'),'evidence');return root;}
const connector=root=>({id:'local-fs',client_id:'fixture',work_id:'work-a',root,paths:['evidence.md']});
const request={client_id:'fixture',work_id:'work-a'};
test('planning and connector preflight reject Work and identity symlink escapes',async t=>{
  const a=await fixture(t),b=await fixture(t);await createWork(b,{workId:'work-b',title:'Foreign work'});
  await mkdir(join(a,'domain','works'),{recursive:true});
  await symlink(join(b,'domain','works','work-b.json'),join(a,'domain','works','work-a.json'));
  await assert.rejects(prepareWorkPlan({root:a,request}),/escape/);
  const result=await buildOperationalPreflight({instanceRoot:a,connector:connector(a)});
  assert.equal(result.connector,null);assert.ok(result.issues.some(x=>x.includes('escape')));
  await rm(join(a,'client-identity.json'));await symlink(join(b,'client-identity.json'),join(a,'client-identity.json'));
  await assert.rejects(prepareWorkPlan({root:a,request}),/escape/);
});
test('Work filename cannot substitute another valid Work identity',async t=>{
  const root=await fixture(t);await createWork(root,{workId:'work-b',title:'Other work'});
  await writeFile(join(root,'domain','works','work-a.json'),await readFile(join(root,'domain','works','work-b.json')));
  await assert.rejects(prepareWorkPlan({root,request}),/Work identity mismatch/);
  const result=await buildOperationalPreflight({instanceRoot:root,connector:connector(root)});
  assert.equal(result.connector,null);assert.ok(result.issues.some(x=>x.includes('Work identity mismatch')));
});
