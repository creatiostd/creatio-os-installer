import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const exec=promisify(execFile);
const root=fileURLToPath(new URL('../../',import.meta.url));
const cli=fileURLToPath(new URL('../../bin/creatio-os.js',import.meta.url));
test('CLI exposes source inventory as machine-readable JSON',async()=>{
  const {stdout}=await exec(process.execPath,[cli,'agents','inventory','--mode','source','--root',root]);
  const r=JSON.parse(stdout);assert.equal(r.mode,'source');assert.ok(r.entries.length > 15);assert.equal(r.execution_authorized,false);
});
test('CLI cannot infer a source catalog when an instance is selected',async()=>{
  await assert.rejects(exec(process.execPath,[cli,'agents','inventory','--root','/private/tmp']),error=>error.code === 1 && /manifest|record/i.test(error.stderr));
});

test('documented plan, evaluation and economics commands produce bounded reports',async()=>{
  const call=async(command,name,options=[])=>JSON.parse((await exec(process.execPath,[cli,'agents',command,...options,'--input',join(root,'examples','agent-operations',name)])).stdout);
  const plan=await call('plan','work-plan.json',['--mode','source','--root',root]);
  assert.deepEqual(plan.waves,[['design'],['review']]);assert.equal(plan.execution_authorized,false);
  assert.equal((await call('evaluate','trials.json')).comparison.status,'inconclusive');
  const economics=await call('economics','economics.json');
  assert.ok(Math.abs(economics.minimum_price-1000)<0.00001);assert.equal(economics.price_committed,false);
});

test('pending delivery exits 2 with a JSON decision brief and malformed input exits 1',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'creatio-cli-delivery-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,'report.md'),'# Draft\n');
  const input=join(dir,'delivery.json');
  await writeFile(input,JSON.stringify({client_id:'example',work_id:'work',required_paths:['report.md'],artifacts:[{path:'report.md'}],checks:[{id:'review',status:'pending'}]}));
  await assert.rejects(exec(process.execPath,[cli,'agents','delivery','--root',dir,'--input',input]),error=>error.code === 2 && JSON.parse(error.stdout).human_decision === 'pending');
  await writeFile(input,'{');
  await assert.rejects(exec(process.execPath,[cli,'agents','delivery','--root',dir,'--input',input]),error=>error.code === 1);
});
